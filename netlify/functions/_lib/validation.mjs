export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const AC_RE = /^\d{9,18}$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const MOBILE_RE = /^[6-9]\d{9}$/;
export const USER_ID_RE = /^[A-Z0-9_.-]{3,32}$/;

export function normalizePan(v) {
  return String(v ?? '').replace(/[\s\u00a0]+/g, '').toUpperCase();
}

export function normalizeMobile(v) {
  const digits = String(v ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

const pad = n => String(n).padStart(2, '0');

export function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? '').replace(/[₹,%\s*]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export function serialToDate(n) {
  return new Date(Math.round((n - 25569) * 86400000));
}

export function toMonth(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = serialToDate(v);
    return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^([A-Za-z]{3,9})[\s\-/.']*(\d{2}|\d{4})$/);
  if (m) {
    const i = MONTHS.findIndex(x => x.toLowerCase() === m[1].slice(0, 3).toLowerCase());
    if (i >= 0) return `${MONTHS[i]} ${m[2].length === 2 ? '20' + m[2] : m[2]}`;
  }
  m = s.match(/^(\d{4})-(\d{1,2})(-\d{1,2})?$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  m = s.match(/^\d{1,2}[\-/](\d{1,2})[\-/](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${MONTHS[+m[1] - 1]} ${m[2]}`;
  return s;
}

export function monthKey(s) {
  const [m, y] = String(s || '').trim().split(/\s+/);
  const year = parseInt(y, 10) || 0;
  const idx = MONTHS.indexOf(m);
  if (!year || idx < 0) return 0;
  return year * 100 + idx + 1;
}

export function toDate(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = serialToDate(v);
    return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${pad(m[3])}-${pad(m[2])}-${m[1]}`;
  m = s.match(/^(\d{1,2})[\-/.](\d{1,2})[\-/.](\d{4})$/);
  if (m) return `${pad(m[1])}-${pad(m[2])}-${m[3]}`;
  return s || '-';
}

export function isPaidStatus(status) {
  return ['success', 'paid'].includes(String(status || '').trim().toLowerCase());
}

export function toDbLedgerRow(r, updatedBy) {
  const month = toMonth(r.month);
  const partyCode = String(r.partyCode ?? r.party_code ?? '').trim();
  if (!month || !partyCode) return null;
  return {
    month,
    month_key: monthKey(month),
    party_code: partyCode,
    party_name: String(r.partyName ?? r.party_name ?? '').trim(),
    sale_value: toNum(r.saleValue ?? r.sale_value),
    slab: toNum(r.slab),
    disc_amt: toNum(r.discAmt ?? r.disc_amt),
    incentive: toNum(r.incentive),
    transfer_amt: toNum(r.transferAmt ?? r.transfer_amt),
    status: String(r.status || '-').trim() || '-',
    paid_date: toDate(r.date ?? r.paid_date),
    holder_name: String(r.name ?? r.holder_name ?? '-').trim() || '-',
    ac_no: String(r.acNo ?? r.ac_no ?? '-').trim() || '-',
    ifsc: String(r.ifsc || '').trim().toUpperCase(),
    updated_by: updatedBy || null
  };
}

export function fromDbLedgerRow(r) {
  return {
    month: r.month,
    partyCode: r.party_code,
    partyName: r.party_name || '',
    saleValue: Number(r.sale_value) || 0,
    slab: Number(r.slab) || 0,
    discAmt: Number(r.disc_amt) || 0,
    incentive: Number(r.incentive) || 0,
    transferAmt: Number(r.transfer_amt) || 0,
    status: r.status || '-',
    date: r.paid_date || '-',
    name: r.holder_name || '-',
    acNo: r.ac_no || '-',
    ifsc: r.ifsc || ''
  };
}

export function detectProofMime(buffer) {
  if (!buffer || buffer.length < 8) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // PDF: %PDF-
  if (
    buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46 && buffer[4] === 0x2d
  ) {
    return { mime: 'application/pdf', ext: 'pdf' };
  }
  return null;
}

export function safeFileName(name) {
  return String(name || 'proof')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

export function safePartySegment(code) {
  return String(code || 'PARTY')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
}
