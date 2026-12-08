/**
 * @fileoverview Màn hình Cấu hình Kết nối DMS, Đăng nhập SSO và Nhật ký Trạng thái Dịch vụ.
 */
import React, { useEffect, useState } from 'react';
import { apiGet, getGatewayCreds, getSsoToken, saveGatewayCreds, setSsoToken, ssoLogin } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import { VinaConsentCheckbox, submitVinaConsent } from '../vinacore-ui/components/VinaConsentCheckbox.jsx';

/**
 * Trang cấu hình thông tin xác thực kết nối DMS, đăng nhập SSO và theo dõi nhật ký dịch vụ.
 */
export default function SsoGatewayPage({ onSsoChange }) {
  const [gw, setGw] = useState(getGatewayCreds);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [me, setMe] = useState(null);
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [drawerLog, setDrawerLog] = useState(null);
  const [probing, setProbing] = useState(false);
  const [flash, setFlash] = useState(null);
  const [consentTier1, setConsentTier1] = useState(false);
  const [consentTier2, setConsentTier2] = useState(true);
  const [consentErr, setConsentErr] = useState(false);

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
        const res = await fetch(t.Endpoint);
        const ms = Math.round(performance.now() - started);
        results.push({
          ...t,
          StatusCode: res.status,
          Status: res.ok ? 'Hoạt động bình thường' : 'Cảnh báo',
          LatencyMs: ms,
          CheckedAt: new Date().toLocaleTimeString('vi-VN')
        });
        if (t.Endpoint === '/healthz') {
          setHealth(res.ok ? 'ok' : 'err');
        }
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

  const loadStatus = async () => {
    await probeGatewayLogs();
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
    setFlash({ ok: true, msg: 'Đã lưu cấu hình tài khoản kết nối DMS' });
  };

  const doSsoLogin = async (e) => {
    e.preventDefault();
    if (!consentTier1) {
      setConsentErr(true);
      setFlash({ ok: false, msg: 'Cần xác nhận đồng ý Mức 1 (NĐ 13/2023/NĐ-CP) trước khi đăng nhập SSO.' });
      return;
    }
    try {
      await ssoLogin(email.trim(), password);
      const m = await apiGet('/api/me', true);
      await submitVinaConsent('', {
        userId: m.sub || email.trim(),
        email: m.email || email.trim(),
        fullName: m.name || email.trim(),
        role: (m.roles && m.roles[0]) || 'CSKH Mobile',
        systemCode: 'MiniMobile',
        consentProfileAndLogin: consentTier1,
        consentPreferencesAndAiHistory: consentTier2
      }).catch(() => {});
      setMe(m);
      onSsoChange?.(m);
      setFlash({ ok: true, msg: `Đăng nhập SSO thành công (${m.name || m.sub})` });
    } catch (err) {
      setFlash({ ok: false, msg: `Đăng nhập SSO: ${err.message}` });
    }
  };

  const logoutSso = () => {
    setSsoToken('');
    setMe(null);
    onSsoChange?.(null);
    setFlash({ ok: true, msg: 'Đã đăng xuất phiên SSO' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Cấu hình Kết nối &amp; Đăng nhập SSO</h1>
          <div className="provenance">Quản lý thông tin xác thực đồng bộ DMS, phiên đăng nhập tập trung SSO và nhật ký kết nối dịch vụ</div>
        </div>
        <div className="toolbar-group">
          <a className="btn ghost sm" href="/api/v1/export/mobile.xlsx">Xuất Excel (.xlsx)</a>
          <a className="btn ghost sm" href="/api/v1/export/mobile.pdf" target="_blank" rel="noreferrer">In / Tải PDF</a>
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
          <h2>Xác thực kết nối DMS</h2>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Mã tài khoản kết nối</label>
            <input value={gw.GwUserCode} onChange={e => setGw({ ...gw, GwUserCode: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Mật khẩu kết nối (để trống nếu dùng cấu hình máy chủ)</label>
            <input type="password" value={gw.GwPassword} placeholder="Tùy chọn ghi đè cấu hình máy chủ" onChange={e => setGw({ ...gw, GwPassword: e.target.value })} />
          </div>
          <div className="toolbar">
            <button type="submit">Lưu cấu hình kết nối</button>
            <span className={`badge ${health === 'ok' ? 'ok' : 'warn'}`}>
              Trạng thái hệ thống: {health === 'ok' ? 'Ổn định' : 'Đang kiểm tra'}
            </span>
          </div>
        </form>

        <div className="card">
          <h2>Phiên đăng nhập SSO Tập trung</h2>
          {me ? (
            <div>
              <p>Đang đăng nhập: <b>{me.name}</b> ({me.email || me.sub})</p>
              <p>Tổ chức: <b>{me.tenant || '—'}</b> · Quyền: {(me.roles || []).join(', ') || 'user'}</p>
              <button type="button" className="danger" onClick={logoutSso}>Đăng xuất SSO</button>
            </div>
          ) : (
            <form onSubmit={doSsoLogin}>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Email đăng nhập</label>
                <input value={email} onChange={e => setEmail(e.target.value)} placeholder="ten.nhanvien@hyundai.vn" />
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Mật khẩu</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Nhập mật khẩu SSO" />
              </div>
              <div style={{ marginBottom: 12 }}>
                <VinaConsentCheckbox
                  consentProfileAndLogin={consentTier1}
                  consentPreferencesAndAiHistory={consentTier2}
                  onChangeTier1={(v) => { setConsentTier1(v); if (v) setConsentErr(false); }}
                  onChangeTier2={setConsentTier2}
                  showError={consentErr}
                />
              </div>
              <button type="submit" disabled={!consentTier1}>Đăng nhập SSO</button>
            </form>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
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
