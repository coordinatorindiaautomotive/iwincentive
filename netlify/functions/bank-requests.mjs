import crypto from 'node:crypto';
import { maskAcNo, requireAuth } from './_lib/auth.mjs';
import { getConfig } from './_lib/config.mjs';
import { apiError, handleRouteError, json, readJson } from './_lib/http.mjs';
import { sbRest, sbSelectAll, sbStorageDelete, sbStorageUpload } from './_lib/supabase.mjs';
import {
  AC_RE,
  IFSC_RE,
  MOBILE_RE,
  PAN_RE,
  detectProofMime,
  isPaidStatus,
  normalizeMobile,
  normalizePan,
  safeFileName,
  safePartySegment
} from './_lib/validation.mjs';

function mapRequestRow(r, { maskAccount = false } = {}) {
  return {
    id: Number(r.id),
    type: r.type,
    partyCode: r.party_code,
    user: r.requested_by,
    holder: r.holder_name,
    acNo: maskAccount ? maskAcNo(r.ac_no) : r.ac_no,
    ifsc: r.ifsc,
    panNo: r.pan_no || '',
    mobileNo: r.mobile_no || '',
    branchInfo: r.branch_info || '',
    proofName: maskAccount ? '' : (r.proof_name || ''),
    proofType: maskAccount ? '' : (r.proof_type || ''),
    proofSize: maskAccount ? 0 : (Number(r.proof_size) || 0),
    hasProof: maskAccount ? false : Boolean(r.proof_path),
    status: r.status,
    reviewNote: r.review_note || '',
    reviewedBy: r.reviewed_by || '',
    reviewedAt: r.reviewed_at || null,
    createdAt: r.created_at
  };
}

export default async function handler(req) {
  try {
    if (req.method === 'GET') {
      const auth = requireAuth(req, { allowGuest: true });
      if (auth.response) return auth.response;

      if (auth.user.role === 'guest') {
        const url = new URL(req.url);
        const partyCode = String(url.searchParams.get('partyCode') || '').trim().toUpperCase();
        if (!partyCode) return json([]);
        const rows = await sbRest(
          `bank_requests?party_code=eq.${encodeURIComponent(partyCode)}&select=id,type,party_code,requested_by,holder_name,ac_no,ifsc,pan_no,mobile_no,branch_info,status,review_note,reviewed_by,reviewed_at,created_at&order=created_at.desc&limit=20`
        );
        return json((Array.isArray(rows) ? rows : []).map(r => mapRequestRow(r, { maskAccount: true })));
      }

      const rows = await sbSelectAll(
        'bank_requests',
        'select=id,type,party_code,requested_by,holder_name,ac_no,ifsc,pan_no,mobile_no,branch_info,proof_name,proof_type,proof_size,proof_path,status,review_note,reviewed_by,reviewed_at,created_at&order=created_at.desc'
      );
      return json(rows.map(r => mapRequestRow(r)));
    }

    if (req.method === 'POST') {
      const auth = requireAuth(req, { allowGuest: true });
      if (auth.response) return auth.response;

      const body = await readJson(req);
      const isGuest = auth.user.role === 'guest';
      const requesterName = String(body.requesterName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (isGuest && requesterName.length < 2) {
        return apiError('Please enter your name or branch name.', 400);
      }
      const requestedBy = isGuest ? `USER: ${requesterName.toUpperCase()}` : auth.user.uid;
      const partyCode = String(body.partyCode || '').trim().toUpperCase();
      const holder = String(body.holder || '').trim().toUpperCase();
      const acNo = String(body.acNo || '').trim();
      const ifsc = String(body.ifsc || '').trim().toUpperCase();
      const panNo = normalizePan(body.panNo ?? body.pan_no);
      const mobileNo = normalizeMobile(body.mobileNo ?? body.mobile_no);
      const branchInfo = String(body.branchInfo || '').trim().slice(0, 200);
      const proofName = safeFileName(body.proofName || 'proof');
      const rawProof = String(body.proofData || '');

      if (!partyCode) return apiError('Party code is required.', 400);
      if (!holder || holder.length < 2 || holder.length > 150) {
        return apiError('Please enter a valid account holder name.', 400);
      }
      if (!AC_RE.test(acNo)) {
        return apiError('Account number must be 9 to 18 digits without spaces.', 400);
      }
      if (!IFSC_RE.test(ifsc)) {
        return apiError('Invalid IFSC code format (e.g. HDFC0000054).', 400);
      }
      if (!PAN_RE.test(panNo)) {
        return apiError('Invalid PAN card number format (e.g. ABCDE1234F).', 400);
      }
      if (!MOBILE_RE.test(mobileNo)) {
        return apiError('Please enter a valid 10-digit mobile number.', 400);
      }
      if (!rawProof) {
        return apiError('Please attach a cancelled cheque or passbook copy.', 400);
      }

      // Check existing pending request for this party
      const existingPending = await sbRest(
        `bank_requests?party_code=eq.${encodeURIComponent(partyCode)}&status=eq.Pending&select=id&limit=1`
      );
      if (Array.isArray(existingPending) && existingPending.length > 0) {
        return apiError('This party already has a bank request awaiting approval.', 409);
      }

      // Decode proof and verify real file signature (magic bytes)
      const base64Part = rawProof.includes(',') ? rawProof.split(',').slice(1).join(',') : rawProof;
      const buffer = Buffer.from(base64Part, 'base64');
      const { maxProofBytes } = getConfig();
      if (!buffer.length || buffer.length > maxProofBytes) {
        return apiError('Proof file must be between 1 byte and 3 MB.', 400);
      }
      const detected = detectProofMime(buffer);
      if (!detected) {
        return apiError('Only genuine JPG, PNG, or PDF files are accepted.', 400);
      }

      // Determine ADD vs UPDATE from existing approved bank account or ledger row
      const [existingBank, ledgerBank] = await Promise.all([
        sbRest(`bank_accounts?party_code=eq.${encodeURIComponent(partyCode)}&select=party_code&limit=1`),
        sbRest(`ledger_rows?party_code=eq.${encodeURIComponent(partyCode)}&ac_no=neq.-&select=ac_no&limit=1`)
      ]);
      const hasExisting =
        (Array.isArray(existingBank) && existingBank.length > 0) ||
        (Array.isArray(ledgerBank) && ledgerBank.length > 0);
      const type = hasExisting ? 'UPDATE' : 'ADD';

      const objectPath = `${safePartySegment(partyCode)}/${Date.now()}-${crypto.randomUUID()}.${detected.ext}`;
      await sbStorageUpload(objectPath, buffer, detected.mime);

      try {
        const inserted = await sbRest('bank_requests', {
          method: 'POST',
          body: {
            type,
            party_code: partyCode,
            requested_by: requestedBy,
            holder_name: holder,
            ac_no: acNo,
            ifsc,
            pan_no: panNo,
            mobile_no: mobileNo,
            branch_info: branchInfo,
            proof_name: proofName,
            proof_type: detected.mime,
            proof_size: buffer.length,
            proof_path: objectPath,
            status: 'Pending'
          },
          prefer: 'return=representation'
        });
        const row = Array.isArray(inserted) ? inserted[0] : inserted;
        return json({ ok: true, request: mapRequestRow(row, { maskAccount: isGuest }) }, 201);
      } catch (dbErr) {
        await sbStorageDelete(objectPath);
        throw dbErr;
      }
    }

    if (req.method === 'PATCH') {
      const auth = requireAuth(req, { adminOnly: true });
      if (auth.response) return auth.response;

      const body = await readJson(req);
      const id = Number(body.id);
      const decision = String(body.decision || '').trim();
      const note = String(body.note || '').trim().slice(0, 500);

      if (!Number.isInteger(id) || id <= 0) {
        return apiError('Invalid request ID.', 400);
      }
      if (!['Approved', 'Rejected'].includes(decision)) {
        return apiError('Decision must be Approved or Rejected.', 400);
      }

      // Transition Pending -> Approved/Rejected atomically via status filter
      const updated = await sbRest(`bank_requests?id=eq.${id}&status=eq.Pending`, {
        method: 'PATCH',
        body: {
          status: decision,
          review_note: note,
          reviewed_by: auth.user.uid,
          reviewed_at: new Date().toISOString()
        },
        prefer: 'return=representation'
      });

      const reqRow = Array.isArray(updated) ? updated[0] : null;
      if (!reqRow) {
        return apiError('Request not found or already processed.', 409);
      }

      let updatedLedgerCount = 0;
      if (decision === 'Approved') {
        await sbRest('bank_accounts?on_conflict=party_code', {
          method: 'POST',
          body: {
            party_code: reqRow.party_code,
            holder_name: reqRow.holder_name,
            ac_no: reqRow.ac_no,
            ifsc: reqRow.ifsc,
            pan_no: reqRow.pan_no || '',
            mobile_no: reqRow.mobile_no || '',
            branch_info: reqRow.branch_info || '',
            updated_by: auth.user.uid
          },
          prefer: 'resolution=merge-duplicates,return=minimal'
        });

        // Update only unpaid rows (case-insensitive check keeps paid history untouched)
        const partyRows = await sbRest(
          `ledger_rows?party_code=eq.${encodeURIComponent(reqRow.party_code)}&select=id,status`
        );
        const unpaidIds = (Array.isArray(partyRows) ? partyRows : [])
          .filter(r => !isPaidStatus(r.status))
          .map(r => r.id);

        if (unpaidIds.length > 0) {
          await sbRest(`ledger_rows?id=in.(${unpaidIds.join(',')})`, {
            method: 'PATCH',
            body: {
              holder_name: reqRow.holder_name,
              ac_no: reqRow.ac_no,
              ifsc: reqRow.ifsc,
              updated_by: auth.user.uid
            },
            prefer: 'return=minimal'
          });
          updatedLedgerCount = unpaidIds.length;
        }
      }

      return json({
        ok: true,
        request: mapRequestRow(reqRow),
        updatedRows: updatedLedgerCount
      });
    }

    return apiError('Method not allowed', 405);
  } catch (err) {
    return handleRouteError(err);
  }
}
