/**
 * @fileoverview Màn hình Tổng quan Điều hành (Dashboard) cho Hyundai Me · Mobile Ops.
 * Port 1:1 trang cổng Home/Index.cshtml của ERP.HTCMobile.Web kết hợp KPI điều hành trực tiếp,
 * biểu đồ khối lượng lịch hẹn & RO, biểu đồ phân bổ hạng thẻ, hàng đợi phê duyệt và BFF Fleet.
 */
import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, callGateway, fmtNum, fmtVnd, getSsoToken } from '../api';
import { EnterpriseBarChart, EnterpriseDonutChart, Icon } from '../components/EnterprisePrimitives';

/**
 * Trang chủ Dashboard tổng hợp KPI, biểu đồ SVG, danh sách chờ duyệt và trạng thái Gateway WebAPI.
 * @param {object} props
 * @param {(pageId: string) => void} props.onNavigate Hàm chuyển phân hệ trong SPA
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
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
  const pendingApps = (data?.pendingApps || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));
  const pendingRegs = (data?.pendingRegs || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));
  const recentRos = (data?.recentRos || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));

  const barData = data?.opsVolumeSeries || [
    { label: 'Hẹn chờ XN', value: k.appPending || 0, color: '#d97706' },
    { label: 'Hẹn đã XN', value: k.appConfirmed || 0, color: '#002c5f' },
    { label: 'RO đang sửa', value: k.roInProgress || 0, color: '#0284c7' },
    { label: 'RO giao xe', value: k.roFinished || 0, color: '#059669' },
    { label: 'HĐ bán xe', value: k.dealCount || 0, color: '#38bdf8' },
    { label: 'ĐK Hội viên', value: k.regTotal || 0, color: '#6366f1' }
  ];

  const donutData = data?.cardRankBreakdown || [
    { label: 'Bạch Kim (Platinum)', value: 0, color: '#002c5f' },
    { label: 'Vàng (Gold)', value: 0, color: '#d97706' },
    { label: 'Bạc (Silver)', value: 0, color: '#64748b' }
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Tổng quan điều hành Hyundai Me · Mobile Ops — port 1:1 Home/Index.cshtml — WebAPI Gateway</h1>
          <div className="provenance">
            Số liệu trực tiếp từ 23 bảng CSDL (4 Controller / 23 actions ERP.HTCMobile.Web) &amp; BFF MiniSSO
          </div>
        </div>
        <button type="button" className="btn ghost" onClick={load} disabled={busy}>
          <Icon name="chart" size={15} />
          <span>{busy ? 'Đang làm mới...' : 'Làm mới KPI'}</span>
        </button>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="btn ghost xs" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      {/* Executive KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi" onClick={() => onNavigate('appointments')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Lịch hẹn dịch vụ (Ser_App)</span>
            <span className="kpi-icon"><Icon name="calendar" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.appTotal)}</div>
          <div className="kpi-sub">
            <span>Chờ XN: <b>{fmtNum(k.appPending)}</b></span>
            <span className="delta-up">Đã XN: {fmtNum(k.appConfirmed)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('memberships')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Đăng ký hội viên HyundaiMe</span>
            <span className="kpi-icon"><Icon name="users" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.regTotal)}</div>
          <div className="kpi-sub">
            <span>Chờ duyệt: <b>{fmtNum(k.regPending)}</b></span>
            <span className="badge warning">Chưa sync DMS: {fmtNum(k.regUnsynced)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('service-ops')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Lệnh sửa chữa (Ser_RO)</span>
            <span className="kpi-icon"><Icon name="wrench" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.roTotal)}</div>
          <div className="kpi-sub">
            <span>Đang xử lý: <b>{fmtNum(k.roInProgress)}</b></span>
            <span className="delta-up">{fmtVnd(k.roRevenue)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('loyalty')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Thẻ hội viên &amp; Điểm thưởng</span>
            <span className="kpi-icon"><Icon name="award" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.cardCount)} thẻ</div>
          <div className="kpi-sub">
            <span>Khả dụng: <b>{fmtNum(k.pointsAvailTotal)}</b> điểm</span>
            <span className="badge info">{fmtNum(k.txCount)} GD</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('sales-reports')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Hợp đồng bán xe &amp; Chính sách</span>
            <span className="kpi-icon"><Icon name="finance" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.dealCount)} HĐ</div>
          <div className="kpi-sub">
            <span>Ưu đãi đang bật: <b>{fmtNum(k.programActiveCount)}</b> CT</span>
            <span className="badge primary">14 Báo cáo</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('showroom')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Showroom Xe &amp; Tin tức HTC</span>
            <span className="kpi-icon"><Icon name="car" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.carModelCount)} dòng xe</div>
          <div className="kpi-sub">
            <span>Tin Web/Tablet: <b>{fmtNum(k.newsCount)}</b> bài</span>
            <span className="badge primary">Ảnh 360°</span>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="charts-grid">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Khối lượng Lịch hẹn dịch vụ &amp; Lệnh sửa chữa (Ser_App / Ser_RO)</h2>
            <span className="badge primary">Dữ liệu thực</span>
          </div>
          <EnterpriseBarChart data={barData} height={220} />
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Phân bổ hạng thẻ hội viên (Crd_Card)</h2>
            <button type="button" className="btn ghost xs" onClick={() => onNavigate('loyalty')}>Chi tiết →</button>
          </div>
          <EnterpriseDonutChart slices={donutData} size={172} totalLabel="Tổng số thẻ" />
        </div>
      </div>

      {/* Pending Approvals */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Lịch hẹn chờ xác nhận (AppStatus = '1')</h2>
            <button type="button" className="btn ghost sm" onClick={() => onNavigate('appointments')}>Mở toàn bộ →</button>
          </div>
          {pendingApps.length === 0 ? (
            <div className="muted">Không còn lịch hẹn nào đang chờ xác nhận.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Số phiếu</th><th>Khách hàng</th><th>Biển số</th><th>Ngày hẹn</th><th>Thao tác</th></tr>
                </thead>
                <tbody>
                  {pendingApps.map(a => (
                    <tr key={a.AppNo}>
                      <td><b className="mono">{a.AppNo}</b></td>
                      <td>{a.CustomerName}<br /><span className="muted">{a.CustomerMobile}</span></td>
                      <td><span className="pill">{a.PlateNo}</span></td>
                      <td>{a.AppDateTime}</td>
                      <td>
                        <button type="button" className="btn ok sm" onClick={() => confirmApp(a.AppNo)}>Xác nhận → '2'</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Đăng ký hội viên chờ duyệt / Đồng bộ DMS</h2>
            <button type="button" className="btn ghost sm" onClick={() => onNavigate('memberships')}>Mở toàn bộ →</button>
          </div>
          {pendingRegs.length === 0 ? (
            <div className="muted">Tất cả hồ sơ đăng ký đã xử lý và đồng bộ DMS.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Mã hệ thống</th><th>Khách hàng</th><th>Trạng thái</th><th>DMS</th><th>Thao tác</th></tr>
                </thead>
                <tbody>
                  {pendingRegs.map(r => (
                    <tr key={r.ReqMemberRegisterCodeSys}>
                      <td><b className="mono">{r.ReqMemberRegisterCodeSys}</b></td>
                      <td>{r.CustomerName}<br /><span className="muted">{r.CarNo}</span></td>
                      <td>
                        <span className={`badge ${r.ReqMemberRegisterStatus === 'APPROVE' ? 'info' : r.ReqMemberRegisterStatus === 'FINISH' ? 'success' : 'warning'}`}>
                          {r.ReqMemberRegisterStatus}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${r.FlagIsSyncDMS === '1' ? 'success' : 'secondary'}`}>
                          {r.FlagIsSyncDMS === '1' ? 'Đã sync' : 'Chưa sync'}
                        </span>
                      </td>
                      <td>
                        <div className="toolbar-group">
                          {r.ReqMemberRegisterStatus === 'PENDING' && (
                            <button type="button" className="btn secondary sm" onClick={() => approveReg(r.ReqMemberRegisterCodeSys)}>Duyệt</button>
                          )}
                          {r.FlagIsSyncDMS !== '1' && (
                            <button type="button" className="btn ok sm" onClick={() => syncDms(r.ReqMemberRegisterCodeSys)}>Sync DMS</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent Repair Orders */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Lệnh sửa chữa gần nhất (Ser_RO)</h2>
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('service-ops')}>Quản lý RO →</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>ROID</th><th>Số RO</th><th>Khách hàng</th><th>Biển số</th><th>Model</th><th>Đại lý</th><th>Trạng thái</th><th className="right">Phí KH</th></tr>
            </thead>
            <tbody>
              {recentRos.map(r => (
                <tr key={r.ROID}>
                  <td className="mono">{r.ROID}</td>
                  <td><b className="mono">{r.RONo}</b></td>
                  <td>{r.CustomerName}</td>
                  <td><span className="pill">{r.PlateNo}</span></td>
                  <td>{r.ModelCode}</td>
                  <td>{r.DealerCode}</td>
                  <td><span className={`badge ${r.StatusCode === 'FNS' ? 'success' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span></td>
                  <td className="right tnum"><b>{fmtVnd(r.Fee)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gateway API Portal & Fleet Ecosystem (port 1:1 Home/Index.cshtml) */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            Cổng WebAPI &amp; Hệ sinh thái Fleet {homeBff ? `(${homeBff.greeting})` : '(Gateway nội bộ)'}
          </h2>
          <a className="btn ghost sm" href="/swagger" target="_blank" rel="noreferrer">
            <Icon name="layers" size={14} />
            <span>Mở Swagger OpenAPI</span>
          </a>
        </div>
        {homeBff?.widgets && (
          <div className="kpi-grid" style={{ marginBottom: 14 }}>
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
            { name: 'Đơn hàng (MiniDMS)', url: 'https://minidms.onrender.com', icon: 'order' },
            { name: 'Kho (MiniWMS)', url: 'https://miniwms.onrender.com', icon: 'warehouse' },
            { name: 'Bán xe (Showroom)', url: 'https://minishowroom.onrender.com', icon: 'car' },
            { name: 'Dịch vụ (MiniService)', url: 'https://miniservice-hytf.onrender.com', icon: 'wrench' },
            { name: 'Bảo hiểm', url: 'https://miniinsurance.onrender.com', icon: 'shield' },
            { name: 'Truy xuất', url: 'https://minitrace.onrender.com', icon: 'qr' }
          ]).map((m, i) => (
            <a key={i} className="module-tile" href={m.url} target="_blank" rel="noreferrer">
              <Icon name={typeof m.icon === 'string' ? m.icon : 'layers'} size={22} />
              <span>{m.name}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
