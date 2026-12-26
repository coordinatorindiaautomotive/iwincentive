import { sbRest } from './_lib/supabase.mjs';

// Automatically pings Supabase every 3 days so the free-tier database does not auto-pause.
export const config = {
  schedule: '0 6 */3 * *'
};

export default async function handler() {
  const now = new Date().toISOString();
  try {
    await sbRest('app_meta?on_conflict=key', {
      method: 'POST',
      body: { key: 'last_keepalive', value: now, updated_at: now },
      prefer: 'resolution=merge-duplicates,return=minimal'
    });
    console.log('[scheduled-keepalive] ok', now);
  } catch (err) {
    console.error('[scheduled-keepalive] failed', err);
  }
}
