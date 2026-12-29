import { requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError, json, readJson } from './_lib/http.mjs';
import { sbRest, sbSelectAll } from './_lib/supabase.mjs';
import { AC_RE, IFSC_RE, MOBILE_RE, PAN_RE, normalizeMobile, normalizePan } from './_lib/validation.mjs';

const UPSERT_CHUNK = 500;
const cleanText = v => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const cleanNoWs = v => String(v ?? '').replace(/[\s\u00a0]+/g, '');

export default async function handler(req) {
  try {
    if (req.method === 'GET') {
      const auth = requireAuth(req, { allowGuest: true });
      if (auth.response) return auth.response;

      const rows = await sbSelectAll(
        'bank_accounts',
        'select=party_code,holder_name,ac_no,ifsc,pan_no,mobile_no,branch_info,updated_at&order=party_code.asc'
      );

      return json(
        rows.map(r => ({
          partyCode: r.party_code,
          name: r.holder_name,
          acNo: r.ac_no,
          ifsc: r.ifsc,
          panNo: r.pan_no || '',
          mobileNo: r.mobile_no || '',
          branchInfo: r.branch_info || '',
          updatedAt: r.updated_at
        }))
      );
    }

    if (req.method === 'POST') {
      const auth = requireAuth(req, { adminOnly: true });
      if (auth.response) return auth.response;

      const body = await readJson(req);
      const rawRows = Array.isArray(body.rows) ? body.rows : [];
      const clearFirst = body.clearFirst === true;

      if (!rawRows.length && !clearFirst) {
        return apiError('No bank rows provided.', 400);
      }

      const dedup = new Map();
      const skipped = [];
      for (const r of rawRows) {
        const partyCode = cleanNoWs(r.partyCode ?? r.party_code).toUpperCase();
        const holder = cleanText(r.name ?? r.holder_name ?? r.holderName);
        const rawAc = cleanNoWs(r.acNo ?? r.ac_no);
        const ifsc = cleanNoWs(r.ifsc).toUpperCase();
        const panNo = normalizePan(r.panNo ?? r.pan_no);
        const mobileNo = normalizeMobile(r.mobileNo ?? r.mobile_no);
        const branchInfo = cleanText(r.branchInfo ?? r.branch_info);

        const reasons = [];
        if (!partyCode) reasons.push('missing party code');
        if (!holder || holder === '-') reasons.push('missing holder name');
        if (!rawAc || rawAc === '-') reasons.push('missing account number');
        else if (/[eE]/.test(rawAc)) reasons.push('corrupted scientific-notation account');
        else if (!AC_RE.test(rawAc)) reasons.push('invalid account number');
        if (!ifsc || !IFSC_RE.test(ifsc)) reasons.push('invalid IFSC');

        if (reasons.length) {
          skipped.push({ partyCode: partyCode || '(blank)', reason: reasons.join(', ') });
          continue;
        }

        dedup.set(partyCode, {
          party_code: partyCode,
          holder_name: holder,
          ac_no: rawAc,
          ifsc,
          pan_no: PAN_RE.test(panNo) ? panNo : '',
          mobile_no: MOBILE_RE.test(mobileNo) ? mobileNo : '',
          branch_info: branchInfo,
          updated_by: auth.user.uid
        });
      }

      const cleanRows = [...dedup.values()];
      if (!cleanRows.length && !clearFirst) {
        return apiError('No valid bank rows found to import.', 400);
      }

      if (clearFirst) {
        await sbRest('bank_accounts?party_code=neq.__never__', {
          method: 'DELETE',
          prefer: 'return=minimal'
        });
      }

      for (let i = 0; i < cleanRows.length; i += UPSERT_CHUNK) {
        const chunk = cleanRows.slice(i, i + UPSERT_CHUNK);
        await sbRest('bank_accounts?on_conflict=party_code', {
          method: 'POST',
          body: chunk,
          prefer: 'resolution=merge-duplicates,return=minimal'
        });
      }

      return json({
        ok: true,
        saved: cleanRows.length,
        skipped: skipped.length,
        skippedSample: skipped.slice(0, 25),
        cleared: clearFirst
      });
    }

    return apiError('Method not allowed', 405);
  } catch (err) {
    return handleRouteError(err);
  }
}
