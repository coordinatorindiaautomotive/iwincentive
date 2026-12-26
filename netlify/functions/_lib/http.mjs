export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

export function apiError(message, status = 400, extraHeaders = {}) {
  return json({ error: message }, status, extraHeaders);
}

export async function readJson(req) {
  const text = await req.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('Invalid JSON request body.', 400);
  }
}

export function checkHttps(req) {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function handleRouteError(err) {
  if (err instanceof HttpError) {
    return apiError(err.message, err.status);
  }
  console.error('[api error]', err);
  const msg = String(err?.message || '');
  if (
    msg.startsWith('Missing required environment variable:') ||
    msg.startsWith('AUTH_SECRET') ||
    msg.startsWith('SUPABASE_SERVICE_ROLE_KEY')
  ) {
    return apiError(msg, 500);
  }
  return apiError('Server error. Please check Netlify function logs.', 500);
}

export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
