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

export async function apiGet(url, withAuth = false) {
  const headers = {};
  if (withAuth) {
    const t = getSsoToken();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  const res = await fetch(url, { headers });
  return parseResp(res);
}

export async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return parseResp(res);
}

export async function apiPut(url, body) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return parseResp(res);
}

export async function apiDelete(url) {
  const res = await fetch(url, { method: 'DELETE' });
  return parseResp(res);
}

export async function callGateway(url, payload = {}) {
  const gw = getGatewayCreds();
  if (gw.GwUserCode && gw.GwPassword) {
    return apiPost(url, { ...gw, ...payload });
  }
  return apiPost('/api/ops/gw-proxy', { path: url, payload });
}

export async function ssoLogin(email, password) {
  const data = await apiPost('/api/auth/login', { email, password });
  if (!data?.access_token) throw new Error(data?.error_description || data?.error || 'Không nhận được access_token');
  setSsoToken(data.access_token);
  return data.access_token;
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

export const exportMobileExcelUrl = () => '/api/v1/export/mobile.xlsx';
export const exportMobilePdfUrl = () => '/api/v1/export/mobile.pdf';

export async function exportTable(format, { title, subtitle, fileName, columns, rows }) {
  const ext = format === 'pdf' ? 'pdf' : 'xlsx';
  const res = await fetch(`/api/v1/export/table.${ext}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      subtitle,
      fileName,
      columns: (columns || []).map(c => ({ key: c.key, label: c.label, align: c.align || '' })),
      rows: rows || []
    })
  });
  if (!res.ok) throw new Error(`Xuất ${ext.toUpperCase()} thất bại (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (ext === 'pdf') {
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } else {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName || 'MiniMobile-Bang'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
