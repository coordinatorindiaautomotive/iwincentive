import { sbRest } from './_lib/supabase.mjs';

// Runs automatically EVERY DAY at 06:00 UTC (11:30 AM IST) so the Supabase
// free-tier database never auto-pauses (no manual click or human action required).
export const config = {
  schedule: '0 6 * * *'
};

async function pingOnce() {
  const now = new Date().toISOString();
  // Real read + write activity on public.app_meta
  await sbRest('app_meta?key=eq.last_keepalive&select=key,value&limit=1');
  await sbRest('app_meta?on_conflict=key', {
    method: 'POST',
    body: { key: 'last_keepalive', value: now, updated_at: now },
    prefer: 'resolution=merge-duplicates,return=minimal'
  });
  return now;
}

export default async function handler() {
  const maxAttempts = 3;
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const now = await pingOnce();
      console.log('[scheduled-keepalive] ok', now, `(attempt ${attempt})`);
      return new Response(JSON.stringify({ ok: true, timestamp: now, attempt }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (err) {
      lastErr = err;
      console.error(`[scheduled-keepalive] attempt ${attempt} failed`, err?.message || err);
      if (attempt < maxAttempts) {
        await new Promise(r => setTimeout(r, 1500 * attempt));
      }
    }
  }
  return new Response(JSON.stringify({ ok: false, error: String(lastErr?.message || lastErr) }), {
    status: 500,
    headers: { 'Content-Type': 'application/json' }
  });
}
