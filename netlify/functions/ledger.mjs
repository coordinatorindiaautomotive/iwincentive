import { requireAuth } from './_lib/auth.mjs';
import { apiError, handleRouteError, json, readJson } from './_lib/http.mjs';
import { sbRest, sbSelectAll, sbSelectPage, sbSelectParallel, sbTableMeta } from './_lib/supabase.mjs';
import { fromDbLedgerRow, toDbLedgerRow, toNum } from './_lib/validation.mjs';

const UPSERT_CHUNK = 500;

export default async function handler(req) {
  try {
    if (req.method === 'GET') {
      const auth = requireAuth(req, { allowGuest: true });
      if (auth.response) return auth.response;

      const url = new URL(req.url);
      if (url.searchParams.get('meta') === '1') {
        const meta = await sbTableMeta('ledger_rows', 'updated_at');
        return json(meta);
      }

      const query = 'select=month,month_key,party_code,party_name,sale_value,slab,disc_amt,incentive,transfer_amt,status,paid_date,holder_name,ac_no,ifsc&order=month_key.asc,party_code.asc';

      // Fast bootstrap: unique party list + month list (cached in app_meta, auto-invalidated by version)
      if (url.searchParams.get('bootstrap') === '1') {
        const meta = await sbTableMeta('ledger_rows', 'updated_at');
        if (meta.count === 0) {
          return json({ version: meta.version, totalRows: 0, parties: [], months: [] });
        }
        try {
          const cachedRows = await sbRest('app_meta?key=eq.ledger_bootstrap_cache&select=value&limit=1');
          const raw = Array.isArray(cachedRows) && cachedRows[0]?.value ? JSON.parse(cachedRows[0].value) : null;
          if (raw && raw.version === meta.version && Array.isArray(raw.parties) && Array.isArray(raw.months)) {
            return json(raw);
          }
        } catch { /* rebuild cache */ }

        const liteRows = await sbSelectParallel(
          'ledger_rows',
          'select=party_code,party_name,month,month_key&order=id.asc',
          meta.count,
          8
        );
        const partyMap = new Map();
        const monthMap = new Map();
        for (const r of liteRows) {
          const code = String(r.party_code || '').trim();
          const name = String(r.party_name || '').trim();
          if (code && (!partyMap.has(code) || (!partyMap.get(code) && name))) {
            partyMap.set(code, name || code);
          }
          const m = String(r.month || '').trim();
          if (m && !monthMap.has(m)) {
            monthMap.set(m, Number(r.month_key) || 0);
          }
        }
        const parties = [...partyMap.entries()]
          .map(([code, name]) => ({ code, name }))
          .sort((a, b) => a.code.localeCompare(b.code));
        const months = [...monthMap.entries()]
          .sort((a, b) => a[1] - b[1])
          .map(([m]) => m);

        const payload = { version: meta.version, totalRows: meta.count, parties, months };
        await sbRest('app_meta?on_conflict=key', {
          method: 'POST',
          body: {
            key: 'ledger_bootstrap_cache',
            value: JSON.stringify(payload),
            updated_at: new Date().toISOString()
          },
          prefer: 'resolution=merge-duplicates,return=minimal'
        }).catch(() => {});

        return json(payload);
      }

      // On-demand single-party load (~1-62 rows, instant)
      const partyCodeParam = String(url.searchParams.get('partyCode') || '').trim();
      if (partyCodeParam) {
        const dbRows = await sbSelectAll(
          'ledger_rows',
          `party_code=eq.${encodeURIComponent(partyCodeParam)}&${query}`
        );
        return json(dbRows.map(fromDbLedgerRow));
      }

      // On-demand single-month load (for payout reconciliation, ~800 rows)
      const monthParam = String(url.searchParams.get('month') || '').trim();
      if (monthParam) {
        const dbRows = await sbSelectAll(
          'ledger_rows',
          `month=eq.${encodeURIComponent(monthParam)}&${query}`
        );
        return json(dbRows.map(fromDbLedgerRow));
      }

      if (url.searchParams.has('limit')) {
        const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);
        const limit = Math.max(1, Math.min(5000, parseInt(url.searchParams.get('limit') || '5000', 10) || 5000));
        const page = await sbSelectPage('ledger_rows', query, offset, limit);
        return json({
          rows: page.rows.map(fromDbLedgerRow),
          nextOffset: page.nextOffset,
          hasMore: page.hasMore
        });
      }

      const dbRows = await sbSelectAll('ledger_rows', query);
      return json(dbRows.map(fromDbLedgerRow));
    }

    if (req.method === 'POST') {
      const auth = requireAuth(req, { adminOnly: true });
      if (auth.response) return auth.response;

      const body = await readJson(req);
      const rawRows = Array.isArray(body.rows) ? body.rows : [];
      const clearFirst = body.clearFirst === true;

      if (!rawRows.length && !clearFirst) {
        return apiError('No rows provided.', 400);
      }

      if (clearFirst) {
        await sbRest('ledger_rows?id=gt.0', {
          method: 'DELETE',
          prefer: 'return=minimal'
        });
      }

      // Deduplicate by (party_code, month) within payload to prevent Postgres ON CONFLICT error 21000
      const dedup = new Map();
      for (const r of rawRows) {
        const dbRow = toDbLedgerRow(r, auth.user.uid);
        if (!dbRow) continue;
        dedup.set(`${dbRow.party_code}\u0000${dbRow.month}`, dbRow);
      }
      const cleanRows = [...dedup.values()];

      for (let i = 0; i < cleanRows.length; i += UPSERT_CHUNK) {
        const chunk = cleanRows.slice(i, i + UPSERT_CHUNK);
        await sbRest('ledger_rows?on_conflict=party_code,month', {
          method: 'POST',
          body: chunk,
          prefer: 'resolution=merge-duplicates,return=minimal'
        });
      }

      if (body.reconciliation && typeof body.reconciliation === 'object') {
        const rec = body.reconciliation;
        await sbRest('reconciliation_logs', {
          method: 'POST',
          body: {
            month: String(rec.month || '').slice(0, 32),
            total_rows: Math.max(0, Math.round(toNum(rec.totalRows))),
            matched_rows: Math.max(0, Math.round(toNum(rec.matchedRows))),
            total_amount: toNum(rec.totalAmount),
            run_by: auth.user.uid
          },
          prefer: 'return=minimal'
        }).catch(() => {});
      }

      return json({ ok: true, saved: cleanRows.length, cleared: clearFirst });
    }

    return apiError('Method not allowed', 405);
  } catch (err) {
    return handleRouteError(err);
  }
}
