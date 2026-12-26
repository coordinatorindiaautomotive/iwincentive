import { makeClearSessionCookie } from './_lib/auth.mjs';
import { apiError, json } from './_lib/http.mjs';

export default async function handler(req) {
  if (req.method !== 'POST') return apiError('Method not allowed', 405);
  return json({ ok: true }, 200, { 'Set-Cookie': makeClearSessionCookie(req) });
}
