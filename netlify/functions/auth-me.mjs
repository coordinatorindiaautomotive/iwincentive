import { getSession, makeClearSessionCookie } from './_lib/auth.mjs';
import { apiError, handleRouteError, json } from './_lib/http.mjs';
import { sbRest } from './_lib/supabase.mjs';

export default async function handler(req) {
  if (req.method !== 'GET') return apiError('Method not allowed', 405);

  try {
    const session = getSession(req);
    if (!session) {
      return apiError('Not authenticated.', 401);
    }

    if (session.role === 'guest') {
      return json({
        user: {
          id: 'USER',
          role: 'guest',
          displayName: 'User (Read-only)'
        }
      });
    }

    const rows = await sbRest(
      `app_users?user_id=eq.${encodeURIComponent(session.uid)}&select=user_id,role,display_name,is_active&limit=1`
    );
    const user = Array.isArray(rows) ? rows[0] : null;
    if (!user || !user.is_active) {
      return apiError('Account is inactive or removed.', 401, {
        'Set-Cookie': makeClearSessionCookie(req)
      });
    }

    return json({
      user: {
        id: user.user_id,
        role: user.role,
        displayName: user.display_name || user.user_id
      }
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
