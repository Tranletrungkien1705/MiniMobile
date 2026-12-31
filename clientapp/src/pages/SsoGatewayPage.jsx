/**
 * @fileoverview Màn hình Cấu hình Kết nối DMS, Phiên MiniSSO OIDC Tập trung và Nhật ký Trạng thái Dịch vụ.
 */
import React, { useEffect, useState } from 'react';
import { apiGet, exportTable, getGatewayCreds, saveGatewayCreds } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import { useVinaPageExport } from '../vinacore-ui/index.js';
import './sso-gateway-workspace.css';

export default function SsoGatewayPage({ session, onLogout }) {
  const [gw, setGw] = useState(getGatewayCreds);
  const [me, setMe] = useState(null);
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [drawerLog, setDrawerLog] = useState(null);
  const [probing, setProbing] = useState(false);
  const [flash, setFlash] = useState(null);
  const [showPw, setShowPw] = useState(false);

  const probeGatewayLogs = async () => {
    setProbing(true);
    const targets = [
      { Id: 'LOG-01', Service: 'Kiểm tra sức khỏe hệ thống', Endpoint: '/healthz', Method: 'GET' },
      { Id: 'LOG-02', Service: 'Tổng hợp KPI điều hành', Endpoint: '/api/ops/dashboard', Method: 'GET' },
      { Id: 'LOG-03', Service: 'Danh mục đại lý & dòng xe', Endpoint: '/api/ops/pickers', Method: 'GET' },
      { Id: 'LOG-04', Service: 'Dịch vụ lịch hẹn khách hàng', Endpoint: '/api/AppointmentService/ServiceApps', Method: 'GET' },
      { Id: 'LOG-05', Service: 'Dịch vụ hồ sơ hội viên', Endpoint: '/api/Membership/ReqMemberRegister', Method: 'GET' }
    ];
    const results = [];
    for (const t of targets) {
      const started = performance.now();
      try {
        const res = await fetch(t.Endpoint, { credentials: 'include' });
        const ms = Math.round(performance.now() - started);
        results.push({
          ...t,
          StatusCode: res.status,
          Status: res.ok ? 'Hoạt động bình thường' : 'Cảnh báo',
          LatencyMs: ms,
          CheckedAt: new Date().toLocaleTimeString('vi-VN')
        });
        if (t.Endpoint === '/healthz') setHealth(res.ok ? 'ok' : 'err');
      } catch (err) {
        results.push({
          ...t,
          StatusCode: 0,
          Status: 'Mất kết nối',
          LatencyMs: Math.round(performance.now() - started),
          CheckedAt: new Date().toLocaleTimeString('vi-VN'),
          Error: err.message
        });
      }
    }
    setLogs(results);
    setProbing(false);
  };

  useEffect(() => {
    probeGatewayLogs();
    if (session?.authenticated) {
      apiGet('/api/me').then(setMe).catch(() => setMe(null));
    } else {
      setMe(null);
    }
  }, [session?.authenticated]);

  const exportCols = [
    { key: 'Id', label: 'Mã log' },
    { key: 'Service', label: 'Dịch vụ' },
    { key: 'Method', label: 'Phương thức' },
    { key: 'Endpoint', label: 'Đường dẫn' },
    { key: 'StatusCode', label: 'Mã HTTP', align: 'right' },
    { key: 'Status', label: 'Tình trạng' },
    { key: 'LatencyMs', label: 'Độ trễ (ms)', align: 'right' },
    { key: 'CheckedAt', label: 'Thời điểm' }
  ];

  useVinaPageExport({
    title: 'Cấu hình Kết nối DMS & Nhật ký Dịch vụ SSO',
    onExportExcel: () => exportTable('xlsx', {
      title: 'Nhật ký Kết nối & Trạng thái Dịch vụ DMS / MiniSSO',
      subtitle: `Tổng ${logs.length} điểm kiểm tra · Trạng thái: ${health === 'ok' ? 'Ổn định' : 'Đang kiểm tra'}`,
      fileName: 'cau-hinh-ket-noi-sso-gateway',
      columns: exportCols,
      rows: logs
    }),
    onExportPdf: () => exportTable('pdf', {
      title: 'NHẬT KÝ KẾT NỐI DMS & PHIÊN MINISSO OIDC',
      subtitle: `Tổng ${logs.length} dịch vụ kiểm tra`,
      fileName: 'cau-hinh-ket-noi-sso-gateway',
      columns: exportCols,
      rows: logs
    })
  }, [logs, health]);

  const saveGw = (e) => {
    e.preventDefault();
    saveGatewayCreds(gw.GwUserCode.trim(), gw.GwPassword);
    setFlash({ ok: true, msg: 'Đã lưu cấu hình tài khoản kết nối DMS' });
  };

  const ssoAuthority = (session?.ssoAuthority || 'https://minisso-pw2f.onrender.com').replace(/\/$/, '');
  const returnTo = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/';
  const ssoLoginUrl = `/api/auth/sso/login?returnTo=${encodeURIComponent(returnTo)}`;
  const activeUser = me || (session?.authenticated ? session : null);

  return (
    <div className="mm-gateway-workspace">
      <div className="page-header mm-gateway-head">
        <div>
          <h1>Cấu hình Kết nối &amp; Đăng nhập MiniSSO</h1>
          <div className="provenance">Quản lý thông tin xác thực đồng bộ DMS, phiên đăng nhập tập trung OAuth2 / OIDC PKCE và nhật ký dịch vụ</div>
        </div>
      </div>

      {flash && (
        <div className={`flash mm-gateway-flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="grid-2 mm-gateway-board">
        <form className="card mm-gateway-card mm-gateway-settings" onSubmit={saveGw}>
          <h2>Xác thực kết nối DMS</h2>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Mã tài khoản kết nối</label>
            <input value={gw.GwUserCode} onChange={e => setGw({ ...gw, GwUserCode: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Mật khẩu kết nối (để trống nếu dùng cấu hình máy chủ)</label>
            <div className="mm-gateway-password" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input style={{ flex: 1, minWidth: 0 }} type={showPw ? 'text' : 'password'} value={gw.GwPassword} placeholder="Tùy chọn ghi đè cấu hình máy chủ" onChange={e => setGw({ ...gw, GwPassword: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} title={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{showPw ? '🙈 Ẩn' : '👁 Hiện'}</button>
            </div>
          </div>
          <div className="toolbar mm-gateway-settings-actions">
            <button type="submit" className="btn mm-gateway-save">Lưu cấu hình kết nối</button>
            <span className={`badge ${health === 'ok' ? 'ok' : 'warn'}`}>
              Trạng thái hệ thống: {health === 'ok' ? 'Ổn định' : 'Đang kiểm tra'}
            </span>
          </div>
        </form>

        <div className="card mm-gateway-card mm-gateway-account">
          <h2>Phiên Đăng nhập Tập trung MiniSSO (OAuth2 / OIDC PKCE)</h2>
          {activeUser ? (
            <div className="mm-gateway-session" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>Đang đăng nhập: <b>{activeUser.name || activeUser.email}</b> ({activeUser.email || activeUser.sub})</div>
              <div>Tổ chức (Tenant): <span className="badge info">{activeUser.tenant || 'vinacore-fleet'}</span></div>
              <div>Vai trò: <b>{(activeUser.roles || []).join(', ') || 'User'}</b></div>
              <div className="toolbar-group mm-gateway-auth-actions" style={{ marginTop: 6 }}>
                <button type="button" className="danger" onClick={onLogout}>Đăng xuất SSO</button>
                <a className="btn ghost sm" href={`${ssoAuthority}/privacy-consent`} target="_blank" rel="noreferrer">
                  Quản lý Đồng thuận NĐ 13/2023 →
                </a>
              </div>
            </div>
          ) : (
            <div className="mm-gateway-session" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="muted" style={{ margin: 0 }}>
                Đăng nhập một lần qua cổng <b>MiniSSO</b> chuẩn OAuth2 Authorization Code + PKCE cho toàn bộ hệ sinh thái VinaCore.
              </p>
              <div className="toolbar-group mm-gateway-auth-actions" style={{ marginTop: 4 }}>
                <a className="btn" href={ssoLoginUrl}>
                  <Icon name="shield" size={14} />
                  <span>Đăng nhập tập trung qua MiniSSO</span>
                </a>
                <a className="btn ghost sm" href={`${ssoAuthority}/register`} target="_blank" rel="noreferrer">
                  Đăng ký tài khoản mới (Lần đầu)
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card mm-gateway-log">
        <div className="card-header mm-gateway-log-header">
          <h2 className="card-title">Nhật ký kết nối &amp; Trạng thái dịch vụ ({logs.length})</h2>
          <button type="button" className="btn secondary sm" disabled={probing} onClick={probeGatewayLogs}>
            <Icon name="shield" size={14} />
            <span>{probing ? 'Đang kiểm tra...' : 'Kiểm tra lại kết nối'}</span>
          </button>
        </div>
        <DataTable
          rows={logs}
          onRowClick={setDrawerLog}
          columns={[
            { key: 'Id', label: 'Mã log', render: r => <b className="mono">{r.Id}</b> },
            { key: 'Service', label: 'Dịch vụ' },
            { key: 'Method', label: 'Phương thức', render: r => <span className="pill mono">{r.Method}</span> },
            { key: 'StatusCode', label: 'Mã HTTP', render: r => <span className={`badge ${r.StatusCode >= 200 && r.StatusCode < 300 ? 'ok' : 'err'}`}>{r.StatusCode}</span> },
            { key: 'Status', label: 'Tình trạng' },
            { key: 'LatencyMs', label: 'Độ trễ', align: 'right', render: r => <span className="tnum">{r.LatencyMs} ms</span> },
            { key: 'CheckedAt', label: 'Thời điểm', render: r => <span className="tnum">{r.CheckedAt}</span> }
          ]}
        />
      </div>

      <DetailDrawer
        open={Boolean(drawerLog)}
        onClose={() => setDrawerLog(null)}
        code={drawerLog?.Id}
        title={drawerLog?.Service || 'Chi tiết nhật ký kết nối'}
        subtitle={`Kiểm tra lúc ${drawerLog?.CheckedAt || ''}`}
        badges={drawerLog ? [
          { label: `HTTP ${drawerLog.StatusCode}`, tone: drawerLog.StatusCode >= 200 && drawerLog.StatusCode < 300 ? 'ok' : 'err' },
          { label: `${drawerLog.LatencyMs} ms`, tone: 'info' }
        ] : []}
        sections={drawerLog ? [
          {
            title: 'Thông số kiểm tra kết nối',
            items: [
              { label: 'Mã nhật ký', value: drawerLog.Id, mono: true },
              { label: 'Tên dịch vụ', value: drawerLog.Service },
              { label: 'Phương thức', value: drawerLog.Method, mono: true },
              { label: 'Đường dẫn dịch vụ', value: drawerLog.Endpoint, mono: true },
              { label: 'Trạng thái phản hồi', value: drawerLog.Status },
              { label: 'Thời gian phản hồi', value: `${drawerLog.LatencyMs} ms`, mono: true },
              { label: 'Thời điểm ghi nhận', value: drawerLog.CheckedAt, mono: true },
              ...(drawerLog.Error ? [{ label: 'Chi tiết lỗi', value: drawerLog.Error, full: true }] : [])
            ]
          }
        ] : []}
        actions={
          <button type="button" className="btn secondary sm" disabled={probing} onClick={probeGatewayLogs}>
            Kiểm tra lại tất cả
          </button>
        }
      />
    </div>
  );
}
