export function getEnv(name, fallback = undefined) {
  const value = process.env[name];
  if (value !== undefined && value !== '') return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable: ${name}`);
}

export function getConfig() {
  const supabaseUrl = getEnv('SUPABASE_URL').replace(/\/+$/, '');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  const authSecret = getEnv('AUTH_SECRET');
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
