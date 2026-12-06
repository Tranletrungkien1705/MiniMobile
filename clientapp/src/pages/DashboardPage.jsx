import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, callGateway, fmtNum, fmtVnd, getSsoToken } from '../api';

export default function DashboardPage({ onNavigate, globalSearch }) {
  const [data, setData] = useState(null);
  const [homeBff, setHomeBff] = useState(null);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      const dash = await apiGet('/api/ops/dashboard');
      setData(dash);
      if (getSsoToken()) {
        try {
          const h = await apiGet('/api/home', true);
          setHomeBff(h);
        } catch {
          setHomeBff(null);
        }
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, []);

  const confirmApp = async (appNo) => {
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/confirm`);
      setFlash({ ok: true, msg: `Đã xác nhận lịch hẹn ${appNo} (AppStatus → 2)` });
      await load();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const approveReg = async (codeSys) => {
    try {
      const res = await callGateway('/api/Membership/ReqMemberRegisterUpdStatus', {
        Req_MemberRegister: { ReqMemberRegisterCodeSys: codeSys, ReqMemberRegisterStatus: 'APPROVE' }
      });
      if (!res?.Success) throw new Error(res?.Message || 'Lỗi duyệt');
      setFlash({ ok: true, msg: `Đã duyệt đăng ký ${codeSys} → APPROVE` });
      await load();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const syncDms = async (codeSys) => {
    try {
      await apiPost(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}/sync-dms`, {});
      setFlash({ ok: true, msg: `Đã đồng bộ DMS cho ${codeSys}` });
      await load();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const k = data?.kpis || {};
  const q = (globalSearch || '').trim().toLowerCase();
  const pendingApps = (data?.pendingApps || []).filter(x =>
    !q || JSON.stringify(x).toLowerCase().includes(q)
  );
  const pendingRegs = (data?.pendingRegs || []).filter(x =>
    !q || JSON.stringify(x).toLowerCase().includes(q)
  );
  const recentRos = (data?.recentRos || []).filter(x =>
    !q || JSON.stringify(x).toLowerCase().includes(q)
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Tổng quan vận hành MiniMobile (HyundaiMe &amp; DMS Mobile Ops)</h1>
          <div className="provenance">Số liệu trực tiếp từ 22 bảng SQLite (4 Controller / 23 actions) &amp; BFF MiniSSO</div>
        </div>
        <button type="button" className="ghost" onClick={load} disabled={busy}>
          {busy ? 'Đang làm mới...' : '↻ Làm mới KPI'}
        </button>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi" onClick={() => onNavigate('appointments')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Lịch hẹn dịch vụ (Ser_App)</div>
          <div className="kpi-val">{fmtNum(k.appTotal)}</div>
          <div className="kpi-sub">Chờ xác nhận: <b>{fmtNum(k.appPending)}</b> · Đã xác nhận: <b>{fmtNum(k.appConfirmed)}</b></div>
        </div>
        <div className="kpi" onClick={() => onNavigate('memberships')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Đăng ký hội viên HyundaiMe</div>
          <div className="kpi-val">{fmtNum(k.regTotal)}</div>
          <div className="kpi-sub">Chờ duyệt: <b>{fmtNum(k.regPending)}</b> · Chưa sync DMS: <b>{fmtNum(k.regUnsynced)}</b></div>
        </div>
        <div className="kpi" onClick={() => onNavigate('service-ops')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Lệnh sửa chữa (Ser_RO)</div>
          <div className="kpi-val">{fmtNum(k.roTotal)}</div>
          <div className="kpi-sub">Đang xử lý: <b>{fmtNum(k.roInProgress)}</b> · Doanh thu: <b>{fmtVnd(k.roRevenue)}</b></div>
        </div>
        <div className="kpi" onClick={() => onNavigate('loyalty')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Thẻ hội viên &amp; Điểm</div>
          <div className="kpi-val">{fmtNum(k.cardCount)} thẻ</div>
          <div className="kpi-sub">Tổng điểm khả dụng: <b>{fmtNum(k.pointsAvailTotal)}</b> điểm</div>
        </div>
        <div className="kpi" onClick={() => onNavigate('sales-reports')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Hợp đồng mua xe &amp; Chính sách</div>
          <div className="kpi-val">{fmtNum(k.dealCount)} HĐ</div>
          <div className="kpi-sub">Ưu đãi đang bật: <b>{fmtNum(k.programActiveCount)}</b> chương trình</div>
        </div>
        <div className="kpi" onClick={() => onNavigate('showroom')} style={{ cursor: 'pointer' }}>
          <div className="kpi-label">Xe &amp; Tin tức HTC</div>
          <div className="kpi-val">{fmtNum(k.carModelCount)} dòng xe</div>
          <div className="kpi-sub">Tin tức Web/Tablet: <b>{fmtNum(k.newsCount)}</b> bài viết</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>
            <span>Lịch hẹn chờ xác nhận (AppStatus = '1')</span>
            <button type="button" className="ghost sm" onClick={() => onNavigate('appointments')}>Mở toàn bộ →</button>
          </h2>
          {pendingApps.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13 }}>Không còn lịch hẹn nào đang chờ xác nhận.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Số phiếu</th><th>Khách hàng</th><th>Biển số</th><th>Ngày hẹn</th><th>Thao tác</th></tr>
                </thead>
                <tbody>
                  {pendingApps.map(a => (
                    <tr key={a.AppNo}>
                      <td><b>{a.AppNo}</b></td>
                      <td>{a.CustomerName}<br /><span style={{ color: 'var(--muted)', fontSize: 11 }}>{a.CustomerMobile}</span></td>
                      <td>{a.PlateNo}</td>
                      <td>{a.AppDateTime}</td>
                      <td>
                        <button type="button" className="ok sm" onClick={() => confirmApp(a.AppNo)}>Xác nhận → '2'</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2>
            <span>Đăng ký hội viên chờ duyệt / Đồng bộ DMS</span>
            <button type="button" className="ghost sm" onClick={() => onNavigate('memberships')}>Mở toàn bộ →</button>
          </h2>
          {pendingRegs.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13 }}>Tất cả hồ sơ đăng ký đã xử lý và đồng bộ DMS.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Mã hệ thống</th><th>Khách hàng</th><th>Trạng thái</th><th>DMS</th><th>Thao tác</th></tr>
                </thead>
                <tbody>
                  {pendingRegs.map(r => (
                    <tr key={r.ReqMemberRegisterCodeSys}>
                      <td><b>{r.ReqMemberRegisterCodeSys}</b></td>
                      <td>{r.CustomerName}<br /><span style={{ color: 'var(--muted)', fontSize: 11 }}>{r.CarNo}</span></td>
                      <td><span className={`badge ${r.ReqMemberRegisterStatus === 'APPROVE' ? 'info' : 'warn'}`}>{r.ReqMemberRegisterStatus}</span></td>
                      <td><span className={`badge ${r.FlagIsSyncDMS === '1' ? 'ok' : 'neutral'}`}>{r.FlagIsSyncDMS === '1' ? 'Đã sync' : 'Chưa sync'}</span></td>
                      <td style={{ display: 'flex', gap: 4 }}>
                        {r.ReqMemberRegisterStatus === 'PENDING' && (
                          <button type="button" className="secondary sm" onClick={() => approveReg(r.ReqMemberRegisterCodeSys)}>Duyệt</button>
                        )}
                        {r.FlagIsSyncDMS !== '1' && (
                          <button type="button" className="ok sm" onClick={() => syncDms(r.ReqMemberRegisterCodeSys)}>Sync DMS</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h2>
          <span>Lệnh sửa chữa gần nhất (Ser_RO)</span>
          <button type="button" className="ghost sm" onClick={() => onNavigate('service-ops')}>Quản lý RO →</button>
        </h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>ROID</th><th>Số RO</th><th>Khách hàng</th><th>Biển số</th><th>Model</th><th>Đại lý</th><th>Trạng thái</th><th>Phí KH</th></tr>
            </thead>
            <tbody>
              {recentRos.map(r => (
                <tr key={r.ROID}>
                  <td>{r.ROID}</td>
                  <td><b>{r.RONo}</b></td>
                  <td>{r.CustomerName}</td>
                  <td>{r.PlateNo}</td>
                  <td>{r.ModelCode}</td>
                  <td>{r.DealerCode}</td>
                  <td><span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span></td>
                  <td>{fmtVnd(r.Fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Hệ sinh thái Fleet BFF {homeBff ? `(${homeBff.greeting})` : '(Chế độ Gateway nội bộ)'}</h2>
        {homeBff?.widgets && (
          <div className="kpi-grid" style={{ marginBottom: 12 }}>
            {homeBff.widgets.map((w, idx) => (
              <div className="kpi" key={idx}>
                <div className="kpi-label">{w.title}</div>
                <div className="kpi-val">{w.value}</div>
                <div className="kpi-sub">{w.unit || (w.live ? 'Trực tiếp' : 'BFF')}</div>
              </div>
            ))}
          </div>
        )}
        <div className="module-tiles">
          {(homeBff?.modules || [
            { name: 'Đơn hàng (MiniDMS)', url: 'https://minidms.onrender.com', icon: '🛒' },
            { name: 'Kho (MiniWMS)', url: 'https://miniwms.onrender.com', icon: '🗄️' },
            { name: 'Bán xe (Showroom)', url: 'https://minishowroom.onrender.com', icon: '🚗' },
            { name: 'Dịch vụ (MiniService)', url: 'https://miniservice-hytf.onrender.com', icon: '🔧' },
            { name: 'Bảo hiểm', url: 'https://miniinsurance.onrender.com', icon: '🛡️' },
            { name: 'Truy xuất', url: 'https://minitrace.onrender.com', icon: '🔗' }
          ]).map((m, i) => (
            <a key={i} className="module-tile" href={m.url} target="_blank" rel="noreferrer">
              <span style={{ fontSize: 22 }}>{typeof m.icon === 'string' && m.icon.length <= 3 ? m.icon : '📱'}</span>
              <span>{m.name}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
