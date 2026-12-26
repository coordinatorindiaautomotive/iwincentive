import { apiError, handleRouteError, json } from './_lib/http.mjs';
import { sbRest } from './_lib/supabase.mjs';

export default async function handler(req) {
  if (req.method !== 'GET') return apiError('Method not allowed', 405);

  try {
    const now = new Date().toISOString();
    await sbRest('app_meta?on_conflict=key', {
      method: 'POST',
      body: { key: 'last_keepalive', value: now, updated_at: now },
      prefer: 'resolution=merge-duplicates,return=minimal'
    });
    return json({ ok: true, timestamp: now });
  } catch (err) {
    return handleRouteError(err);
  }
}
