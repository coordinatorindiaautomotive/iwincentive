import { requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError, json } from './_lib/http.mjs';
import { sbRest } from './_lib/supabase.mjs';

export default async function handler(req) {
  if (req.method !== 'GET') return apiError('Method not allowed', 405);

  try {
    const auth = requireAuth(req, { adminOnly: true });
    if (auth.response) return auth.response;

    const rows = await sbRest(
      'reconciliation_logs?select=id,month,total_rows,matched_rows,total_amount,run_by,created_at&order=created_at.desc&limit=50'
    );
    return json(
      (Array.isArray(rows) ? rows : []).map(r => ({
        id: Number(r.id),
        month: r.month,
        totalRows: Number(r.total_rows) || 0,
        matchedRows: Number(r.matched_rows) || 0,
        totalAmount: Number(r.total_amount) || 0,
        runBy: r.run_by,
        createdAt: r.created_at
      }))
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
