/**
 * @fileoverview Màn hình Cấu hình Gateway API (CheckGatewayAuthentication_OS), MiniSSO RS256 và cổng WebAPI Home/Index.cshtml.
 */
import React, { useEffect, useState } from 'react';
import { apiGet, getGatewayCreds, getSsoToken, saveGatewayCreds, setSsoToken, ssoLogin } from '../api';

/**
 * Trang cấu hình thông tin xác thực Gateway, đăng nhập MiniSSO và truy cập nhanh Swagger / HTML 1:1.
 * @param {object} props
 * @param {(user: object|null) => void} [props.onSsoChange] Callback cập nhật trạng thái người dùng SSO lên App Shell
 * @returns {JSX.Element}
 */
export default function SsoGatewayPage({ onSsoChange }) {
  const [gw, setGw] = useState(getGatewayCreds);
  const [email, setEmail] = useState('admin@minisso.dev');
  const [password, setPassword] = useState('Admin@123');
  const [me, setMe] = useState(null);
  const [health, setHealth] = useState(null);
  const [flash, setFlash] = useState(null);

  const loadStatus = async () => {
    try {
      const res = await fetch('/healthz');
      setHealth(await res.text());
    } catch {
      setHealth('err');
    }
    if (getSsoToken()) {
      try {
        const m = await apiGet('/api/me', true);
        setMe(m);
      } catch {
        setMe(null);
      }
    }
  };

  useEffect(() => { loadStatus(); }, []);

  const saveGw = (e) => {
    e.preventDefault();
    saveGatewayCreds(gw.GwUserCode.trim(), gw.GwPassword);
    setFlash({ ok: true, msg: 'Đã lưu cấu hình Gateway API Credentials' });
  };

  const doSsoLogin = async (e) => {
    e.preventDefault();
    try {
      await ssoLogin(email.trim(), password);
      const m = await apiGet('/api/me', true);
      setMe(m);
      onSsoChange?.(m);
      setFlash({ ok: true, msg: `Đăng nhập MiniSSO thành công (${m.name || m.sub})` });
    } catch (err) {
      setFlash({ ok: false, msg: `MiniSSO: ${err.message}` });
    }
  };

  const logoutSso = () => {
    setSsoToken('');
    setMe(null);
    onSsoChange?.(null);
    setFlash({ ok: true, msg: 'Đã đăng xuất phiên MiniSSO' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Cấu hình Gateway API &amp; MiniSSO BFF</h1>
          <div className="provenance">Program.cs (/healthz, /api/auth/login, /api/me, /api/home) · Swagger /swagger · Trang 1:1 HTML gốc</div>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="grid-2">
        <form className="card" onSubmit={saveGw}>
          <h2>Xác thực Gateway 1:1 (CheckGatewayAuthentication_OS)</h2>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>GwUserCode (không phân biệt hoa/thường)</label>
            <input value={gw.GwUserCode} onChange={e => setGw({ ...gw, GwUserCode: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label>GwPassword (có phân biệt hoa/thường)</label>
            <input value={gw.GwPassword} onChange={e => setGw({ ...gw, GwPassword: e.target.value })} />
          </div>
          <div className="toolbar">
            <button type="submit">Lưu Gateway Credentials</button>
            <span className={`badge ${health === 'ok' ? 'ok' : 'warn'}`}>/healthz: {health || '...'}</span>
          </div>
        </form>

        <div className="card">
          <h2>Phiên MiniSSO RS256 (/api/auth/login · /api/me)</h2>
          {me ? (
            <div>
              <p>Đang đăng nhập: <b>{me.name}</b> ({me.email || me.sub})</p>
              <p>Tổ chức: <b>{me.tenant || '—'}</b> · Quyền: {(me.roles || []).join(', ') || 'user'}</p>
              <button type="button" className="danger" onClick={logoutSso}>Đăng xuất MiniSSO</button>
            </div>
          ) : (
            <form onSubmit={doSsoLogin}>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Email SSO</label>
                <input value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Mật khẩu SSO</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} />
              </div>
              <button type="submit">Đăng nhập MiniSSO</button>
            </form>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Liên kết tài liệu API &amp; Màn hình kiểm thử 1:1 gốc</h2>
        <div className="toolbar-group">
          <a className="module-tile" style={{ padding: '10px 14px' }} href="/swagger" target="_blank" rel="noreferrer">📘 Swagger OpenAPI</a>
          <a className="module-tile" style={{ padding: '10px 14px' }} href="/serviceapp.html" target="_blank" rel="noreferrer">serviceapp.html</a>
          <a className="module-tile" style={{ padding: '10px 14px' }} href="/membership-register.html" target="_blank" rel="noreferrer">membership-register.html</a>
          <a className="module-tile" style={{ padding: '10px 14px' }} href="/htcreport.html" target="_blank" rel="noreferrer">htcreport.html</a>
          <a className="module-tile" style={{ padding: '10px 14px' }} href="/htchmobile.html" target="_blank" rel="noreferrer">htchmobile.html</a>
        </div>
      </div>
    </div>
  );
}
