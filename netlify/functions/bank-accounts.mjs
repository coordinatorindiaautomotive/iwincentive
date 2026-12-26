import { requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError, json } from './_lib/http.mjs';
import { sbSelectAll } from './_lib/supabase.mjs';

export default async function handler(req) {
  if (req.method !== 'GET') return apiError('Method not allowed', 405);

  try {
    const auth = requireAuth(req);
    if (auth.response) return auth.response;

    const rows = await sbSelectAll(
      'bank_accounts',
      'select=party_code,holder_name,ac_no,ifsc,branch_info,updated_at&order=party_code.asc'
    );

    return json(
      rows.map(r => ({
        partyCode: r.party_code,
        name: r.holder_name,
        acNo: r.ac_no,
        ifsc: r.ifsc,
        branchInfo: r.branch_info || '',
        updatedAt: r.updated_at
      }))
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
