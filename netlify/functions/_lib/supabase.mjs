import { getConfig } from './config.mjs';
import { HttpError } from './http.mjs';

function authHeaders(extra = {}) {
  const { serviceRoleKey } = getConfig();
  const headers = {
    apikey: serviceRoleKey,
    ...extra
  };
  // New opaque Supabase secret keys (sb_secret_...) must NOT be sent as Bearer JWTs.
  // Legacy service_role JWT keys (eyJ...) require both apikey and Authorization headers.
  if (!serviceRoleKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${serviceRoleKey}`;
  }
  return headers;
}

export async function sbRest(path, { method = 'GET', body = undefined, headers = {}, prefer = '' } = {}) {
  const { supabaseUrl } = getConfig();
  const reqHeaders = authHeaders({ ...headers });
  if (body !== undefined && !reqHeaders['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (prefer) {
    reqHeaders.Prefer = prefer;
  }

  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: reqHeaders,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = `Database error (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.message) message = parsed.message;
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new HttpError(message, res.status >= 500 ? 502 : res.status);
  }

  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text();
}

export async function sbTableMeta(table, orderCol = 'updated_at') {
  const { supabaseUrl } = getConfig();
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}?select=${orderCol}&order=${orderCol}.desc&limit=1`, {
    method: 'GET',
    headers: authHeaders({ Prefer: 'count=exact' })
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new HttpError(text.slice(0, 200) || `Database error (${res.status})`, res.status >= 500 ? 502 : res.status);
  }
  const cr = res.headers.get('content-range') || '';
  const m = cr.match(/\/(\d+)$/);
  const count = m ? Number(m[1]) : 0;
  const rows = await res.json().catch(() => []);
  const maxUpdatedAt = Array.isArray(rows) && rows[0]?.[orderCol] ? String(rows[0][orderCol]) : '';
  return { count, maxUpdatedAt, version: `${count}|${maxUpdatedAt}` };
}

export async function sbSelectParallel(table, queryString = '', totalCount = 0, concurrency = 8) {
  const pageSize = 1000;
  const sep = queryString ? `?${queryString}` : '';
  if (!totalCount || totalCount <= pageSize) {
    return sbSelectAll(table, queryString);
  }
  const offsets = [];
  for (let off = 0; off < totalCount; off += pageSize) offsets.push(off);
  const all = [];
  for (let i = 0; i < offsets.length; i += concurrency) {
    const slice = offsets.slice(i, i + concurrency);
    const batches = await Promise.all(
      slice.map(off =>
        sbRest(`${table}${sep}`, {
          headers: {
            Range: `${off}-${off + pageSize - 1}`,
            'Range-Unit': 'items'
          }
        })
      )
    );
    for (const batch of batches) {
      if (Array.isArray(batch) && batch.length > 0) all.push(...batch);
    }
  }
  return all;
}

export async function sbSelectAll(table, queryString = '') {
  const pageSize = 1000;
  let offset = 0;
  const all = [];
  const sep = queryString ? `?${queryString}` : '';

  while (true) {
    const batch = await sbRest(`${table}${sep}`, {
      headers: {
        Range: `${offset}-${offset + pageSize - 1}`,
        'Range-Unit': 'items'
      }
    });
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function sbSelectPage(table, queryString = '', offset = 0, limit = 5000) {
  const pageSize = 1000;
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.min(5000, Math.floor(limit)));
  const sep = queryString ? `?${queryString}` : '';
  const requests = [];
  for (let start = safeOffset; start < safeOffset + safeLimit; start += pageSize) {
    const end = Math.min(start + pageSize, safeOffset + safeLimit) - 1;
    requests.push(
      sbRest(`${table}${sep}`, {
        headers: {
          Range: `${start}-${end}`,
          'Range-Unit': 'items'
        }
      })
    );
  }
  const batches = await Promise.all(requests);
  const rows = [];
  let hasMore = batches.length > 0;
  for (const batch of batches) {
    if (!Array.isArray(batch) || batch.length === 0) {
      hasMore = false;
      break;
    }
    rows.push(...batch);
    if (batch.length < pageSize) {
      hasMore = false;
      break;
    }
  }
  return { rows, nextOffset: safeOffset + rows.length, hasMore };
}

export async function sbStorageUpload(objectPath, buffer, contentType) {
  const { supabaseUrl, storageBucket } = getConfig();
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${supabaseUrl}/storage/v1/object/${storageBucket}/${encodedPath}`, {
    method: 'POST',
    headers: authHeaders({
      'Content-Type': contentType,
      'x-upsert': 'false'
    }),
    body: buffer
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new HttpError(`Proof upload failed (${res.status}): ${text.slice(0, 160)}`, 502);
  }
  return objectPath;
}

export async function sbStorageDownload(objectPath) {
  const { supabaseUrl, storageBucket } = getConfig();
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${supabaseUrl}/storage/v1/object/${storageBucket}/${encodedPath}`, {
    method: 'GET',
    headers: authHeaders()
  });

  if (!res.ok) {
    throw new HttpError(res.status === 404 ? 'Proof file not found in storage.' : `Failed to load proof (${res.status}).`, res.status === 404 ? 404 : 502);
  }

  const arrayBuf = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    contentType: res.headers.get('content-type') || 'application/octet-stream'
  };
}

export async function sbStorageDelete(objectPath) {
  const { supabaseUrl, storageBucket } = getConfig();
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  await fetch(`${supabaseUrl}/storage/v1/object/${storageBucket}/${encodedPath}`, {
    method: 'DELETE',
    headers: authHeaders()
  }).catch(() => {});
}
