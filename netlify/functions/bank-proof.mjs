import { requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError } from './_lib/http.mjs';
import { sbRest, sbStorageDownload } from './_lib/supabase.mjs';
import { safeFileName } from './_lib/validation.mjs';

export default async function handler(req) {
  if (req.method !== 'GET') return apiError('Method not allowed', 405);

  try {
    const auth = requireAuth(req, { adminOnly: true });
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const id = Number(url.searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return apiError('Invalid request ID.', 400);
    }

    const rows = await sbRest(
      `bank_requests?id=eq.${id}&select=proof_path,proof_name,proof_type&limit=1`
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || !row.proof_path) {
      return apiError('No proof document attached to this request.', 404);
    }

    const { buffer, contentType } = await sbStorageDownload(row.proof_path);
    const mime = row.proof_type || contentType;
    const filename = safeFileName(row.proof_name || 'bank_proof');

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `inline; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=60'
      }
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
