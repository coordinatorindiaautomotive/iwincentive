import { createSessionToken, makeSessionCookie, verifyPassword } from './_lib/auth.mjs';
import { apiError, handleRouteError, json, readJson } from './_lib/http.mjs';
import { sbRest } from './_lib/supabase.mjs';

export default async function handler(req) {
  if (req.method !== 'POST') return apiError('Method not allowed', 405);

  try {
    const body = await readJson(req);

    // Direct read-only User view (no password; account numbers masked server-side)
    if (body.mode === 'guest') {
      const token = createSessionToken({ uid: 'USER', role: 'guest' });
      return json(
        {
          user: {
            id: 'USER',
            role: 'guest',
            displayName: 'User (Read-only)'
          }
        },
        200,
        { 'Set-Cookie': makeSessionCookie(token, req) }
      );
    }

    const userId = String(body.userId || '').trim().toUpperCase();
    const password = String(body.password || '');

    if (!userId || !password) {
      return apiError('Please enter both User ID and password.', 400);
    }

    const rows = await sbRest(
      `app_users?user_id=eq.${encodeURIComponent(userId)}&select=user_id,password_hash,role,display_name,is_active&limit=1`
    );
    const user = Array.isArray(rows) ? rows[0] : null;

    if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
      return apiError('User ID or password is incorrect.', 401);
    }

    // Update last login timestamp (non-blocking failure)
    await sbRest(`app_users?user_id=eq.${encodeURIComponent(user.user_id)}`, {
      method: 'PATCH',
      body: { last_login_at: new Date().toISOString() },
      prefer: 'return=minimal'
    }).catch(() => {});

    const token = createSessionToken({ uid: user.user_id, role: user.role });
    return json(
      {
        user: {
          id: user.user_id,
          role: user.role,
          displayName: user.display_name || user.user_id
        }
      },
      200,
      { 'Set-Cookie': makeSessionCookie(token, req) }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
