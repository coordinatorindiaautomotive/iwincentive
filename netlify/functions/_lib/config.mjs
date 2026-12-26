export function getEnv(name, fallback = undefined) {
  const value = process.env[name];
  if (value !== undefined && value !== '') return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable: ${name}`);
}

export function getConfig() {
  const supabaseUrl = getEnv('SUPABASE_URL').trim().replace(/\/+$/, '');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY').trim();
  const authSecret = getEnv('AUTH_SECRET').trim();

  if (serviceRoleKey.startsWith('sb_publishable_')) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is a publishable key (sb_publishable_...). Replace it with the secret key (sb_secret_...) or legacy service_role key.');
  }
  if (serviceRoleKey.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(serviceRoleKey.split('.')[1], 'base64url').toString('utf8'));
      if (payload?.role === 'anon') {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY is set to the legacy "anon" key. Replace it with the "service_role" key (or new sb_secret_... key).');
      }
    } catch (err) {
      if (err.message?.startsWith('SUPABASE_SERVICE_ROLE_KEY')) throw err;
    }
  }
  if (authSecret.length < 16) {
    throw new Error('AUTH_SECRET must be at least 16 characters long.');
  }
  return {
    supabaseUrl,
    serviceRoleKey,
    authSecret,
    storageBucket: getEnv('STORAGE_BUCKET', 'bank-proofs'),
    sessionTtlSeconds: Number(getEnv('SESSION_TTL_SECONDS', '604800')) || 604800,
    maxProofBytes: 3 * 1024 * 1024
  };
}
