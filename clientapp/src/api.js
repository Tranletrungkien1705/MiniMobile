// Tầng gọi API chuẩn cho MiniMobile React 18 SPA
const GW_KEY = 'mm_gw_creds';
const SSO_TOKEN_KEY = 'mm_token';

export function getGatewayCreds() {
  try {
    const raw = localStorage.getItem(GW_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.GwUserCode) return { GwUserCode: parsed.GwUserCode, GwPassword: parsed.GwPassword || '' };
    }
  } catch (e) {
    console.debug('Gateway prefs unavailable:', e);
  }
  return { GwUserCode: 'HTC.TV.MobileApp.API', GwPassword: '' };
}

export function saveGatewayCreds(GwUserCode, GwPassword) {
  localStorage.setItem(GW_KEY, JSON.stringify({ GwUserCode, GwPassword }));
}

export function getSsoToken() {
  return localStorage.getItem(SSO_TOKEN_KEY) || '';
}

export function setSsoToken(token) {
  if (token) localStorage.setItem(SSO_TOKEN_KEY, token);
  else localStorage.removeItem(SSO_TOKEN_KEY);
}

async function parseResp(res) {
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.error || data?.message || data?.Message || data?.error_description || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export async function apiGet(url, withAuth = false, options = undefined) {
  const headers = {};
  if (withAuth) {
    const t = getSsoToken();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  const res = await fetch(url, { credentials: 'include', headers, ...(options?.cache === 'no-store' ? { cache: 'no-store' } : {}) });
  return parseResp(res);
}

export async function apiPost(url, body, options = undefined) {
  const galleryRead = options?.galleryRead === true && (url === '/api/HtcHmobile/Get360Images' ||
    (url === '/api/ops/gw-proxy' && body?.path === '/api/HtcHmobile/Get360Images'));
  const res = await fetch(url, {
    credentials: 'include',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...(galleryRead ? { signal: options.signal, cache: 'no-store', redirect: 'error', _vcRefreshRetried: true } : {})
  });
  return parseResp(res);
}

export async function apiPut(url, body) {
  const res = await fetch(url, {
    credentials: 'include',
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return parseResp(res);
}

export async function apiDelete(url) {
  const res = await fetch(url, { credentials: 'include', method: 'DELETE' });
  return parseResp(res);
}

export async function callGateway(url, payload = {}, options = undefined) {
  const gw = getGatewayCreds();
  // The showroom catalog is a semantically read-only POST; its caller opts into abort/no replay.
  const transport = url === '/api/HtcHmobile/Get360Images' && options?.signal
    ? { signal: options.signal, galleryRead: true } : undefined;
  if (gw.GwUserCode && gw.GwPassword) {
    return apiPost(url, { ...gw, ...payload }, transport);
  }
  return apiPost('/api/ops/gw-proxy', { path: url, payload }, transport);
}

export async function getAuthSession() {
  return apiGet('/api/auth/session');
}

export async function authLogout() {
  setSsoToken('');
  return apiPost('/api/auth/logout', {});
}

export function fmtNum(n) {
  if (n === null || n === undefined || n === '') return '0';
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString('vi-VN') : String(n);
}

export function fmtVnd(n) {
  if (n === null || n === undefined || n === '') return '0 đ';
  const v = Number(n);
  return Number.isFinite(v) ? `${v.toLocaleString('vi-VN')} đ` : String(n);
}

export function stripHtmlErr(msg) {
  if (!msg) return '';
  return String(msg).replace(/<br\s*\/?>/gi, ' | ').replace(/<[^>]+>/g, '');
}

export function slugifyFileName(text) {
  return String(text || 'minimobile-bao-cao')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'minimobile-bao-cao';
}

export async function downloadBinaryUrl(url, fallbackName) {
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`Tải file thất bại (${res.status})`);
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

export async function exportTable(format, { title, subtitle, fileName, columns, rows }, options = undefined) {
  const isCurrent = options?.isCurrent;
  if (isCurrent && !isCurrent()) return;
  const ext = format === 'pdf' ? 'pdf' : 'xlsx';
  const baseName = slugifyFileName(fileName || title);
  const res = await fetch(`/api/v1/export/table.${ext}`, {
    credentials: 'include',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(isCurrent ? { _vcRefreshRetried: true, redirect: 'error' } : {}),
    body: JSON.stringify({
      title,
      subtitle,
      fileName: `${baseName}.${ext}`,
      columns: (columns || []).map(c => ({ key: c.key, label: c.label, align: c.align || '' })),
      rows: rows || []
    })
  });
  if (isCurrent && !isCurrent()) return;
  if (!res.ok) throw new Error(`Xuất ${ext.toUpperCase()} thất bại (${res.status})`);
  const blob = await res.blob();
  if (isCurrent && !isCurrent()) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
