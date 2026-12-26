import { hashPassword, requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError, json, readJson } from './_lib/http.mjs';
import { sbRest } from './_lib/supabase.mjs';
import { USER_ID_RE } from './_lib/validation.mjs';

function mapUser(u) {
  return {
    id: u.user_id,
    role: u.role,
    displayName: u.display_name || u.user_id,
    isActive: Boolean(u.is_active),
    lastLoginAt: u.last_login_at || null,
    createdAt: u.created_at
  };
}

export default async function handler(req) {
  try {
    const auth = requireAuth(req, { adminOnly: true });
    if (auth.response) return auth.response;

    if (req.method === 'GET') {
      const rows = await sbRest(
        'app_users?select=user_id,role,display_name,is_active,last_login_at,created_at&order=role.asc,user_id.asc'
      );
      return json((Array.isArray(rows) ? rows : []).map(mapUser));
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const userId = String(body.userId || '').trim().toUpperCase();
      const displayName = String(body.displayName || '').trim().slice(0, 80);
      const role = body.role === 'admin' ? 'admin' : 'branch';
      const password = String(body.password || '');

      if (!USER_ID_RE.test(userId)) {
        return apiError('User ID must be 3-32 characters (letters, digits, _, ., -).', 400);
      }
      if (password.length < 6) {
        return apiError('Password must be at least 6 characters.', 400);
      }

      const existing = await sbRest(
        `app_users?user_id=eq.${encodeURIComponent(userId)}&select=user_id&limit=1`
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return apiError('A user with this ID already exists.', 409);
      }

      const inserted = await sbRest('app_users', {
        method: 'POST',
        body: {
          user_id: userId,
          password_hash: hashPassword(password),
          role,
          display_name: displayName || userId,
          is_active: true
        },
        prefer: 'return=representation'
      });
      const row = Array.isArray(inserted) ? inserted[0] : inserted;
      return json({ ok: true, user: mapUser(row) }, 201);
    }

    if (req.method === 'PATCH') {
      const body = await readJson(req);
      const userId = String(body.userId || '').trim().toUpperCase();
      if (!USER_ID_RE.test(userId)) {
        return apiError('Invalid user ID.', 400);
      }

      const patch = {};
      if (body.displayName !== undefined) {
        patch.display_name = String(body.displayName || '').trim().slice(0, 80) || userId;
      }
      if (body.role !== undefined) {
        if (!['admin', 'branch'].includes(body.role)) {
          return apiError('Invalid role.', 400);
        }
        if (userId === auth.user.uid && body.role !== 'admin') {
          return apiError('You cannot remove your own admin role.', 400);
        }
        patch.role = body.role;
      }
      if (body.isActive !== undefined) {
        if (userId === auth.user.uid && !body.isActive) {
          return apiError('You cannot deactivate your own account.', 400);
        }
        patch.is_active = Boolean(body.isActive);
      }
      if (body.password !== undefined && body.password !== '') {
        if (String(body.password).length < 6) {
          return apiError('New password must be at least 6 characters.', 400);
        }
        patch.password_hash = hashPassword(body.password);
      }

      if (!Object.keys(patch).length) {
        return apiError('No changes provided.', 400);
      }

      const updated = await sbRest(`app_users?user_id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: patch,
        prefer: 'return=representation'
      });
      const row = Array.isArray(updated) ? updated[0] : null;
      if (!row) return apiError('User not found.', 404);
      return json({ ok: true, user: mapUser(row) });
    }

    return apiError('Method not allowed', 405);
  } catch (err) {
    return handleRouteError(err);
  }
}
