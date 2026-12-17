/**
 * @fileoverview Màn hình Garage Đa xe theo Số khung VIN & Theo dõi Tiến độ Lệnh Sửa chữa Trực tiếp (Live RO Tracker).
 */
import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, exportTable, fmtNum, fmtVnd } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import { useVinaPageExport } from '../vinacore-ui/index.js';

const EMPTY_VEH = {
  CustomerName: '',
  CustomerMobile: '',
  PlateNo: '',
  VIN: '',
  ModelCode: 'TUCSON',
  ModelName: 'Hyundai Tucson',
  YearModel: 2025,
  ColorName: 'Trắng Ngà',
  OdometerKm: 5000,
  DealerCode: 'HTC.HN01'
};

export default function GarageTrackerPage({ pickers, globalSearch, activeTab, onTabChange, onNavigate }) {
  const [tab, setLocalTab] = useState(activeTab || 'vehicles');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [vehicles, setVehicles] = useState([]);
  const [ros, setRos] = useState([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(EMPTY_VEH);
  const [editId, setEditId] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [trackKey, setTrackKey] = useState('');
  const [tracked, setTracked] = useState(null);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadVehicles = async () => {
    try {
      const term = q.trim() || (globalSearch || '').trim();
      const res = await apiGet(`/api/ops/garage?q=${encodeURIComponent(term)}`);
      setVehicles(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadRosForTracker = async () => {
    try {
      const res = await apiGet('/api/ops/repair-orders');
      const items = res.items || [];
      setRos(items);
      if (!tracked && items.length > 0) {
        await loadRoTracker(items[0].RONo);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadRoTracker = async (key) => {
    const k = (key || trackKey || '').trim();
    if (!k) return;
    try {
      const res = await apiGet(`/api/ops/ro-tracker/${encodeURIComponent(k)}`);
      setTracked(res);
      setTrackKey(res.ro?.RONo || k);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => {
    loadVehicles();
    if (tab === 'tracker') loadRosForTracker();
  }, [tab, globalSearch]);

  useVinaPageExport({
    title: tab === 'tracker' ? 'Tiến độ RO Trực tiếp (Live)' : 'Garage Đa xe (VIN)',
    onExportExcel: () => {
      if (tab === 'tracker') {
        const list = tracked?.ro ? [tracked.ro] : ros;
        return exportTable('xlsx', {
          title: 'Tiến độ Lệnh sửa chữa RO Trực tiếp (Live Tracker)',
          subtitle: `Tổng ${list.length} lệnh RO`,
          fileName: 'tien-do-ro-truc-tiep',
          columns: [
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'StatusCode', label: 'Mã TT' },
            { key: 'StatusName', label: 'Trạng thái' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'FeeStr', label: 'Phí KH', align: 'right' }
          ],
          rows: list.map(r => ({ ...r, FeeStr: fmtVnd(r.CustomerFee ?? r.Fee ?? 0) }))
        });
      }
      return exportTable('xlsx', {
        title: 'Danh sách Xe trong Garage Đa xe (VIN)',
        subtitle: `Tổng ${vehicles.length} xe`,
        fileName: 'garage-da-xe-vin',
        columns: [
          { key: 'CustomerName', label: 'Chủ xe' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'VIN', label: 'Số khung VIN' },
          { key: 'ModelName', label: 'Dòng xe' },
          { key: 'OdometerKm', label: 'Số KM', align: 'right' },
          { key: 'RecallText', label: 'Recall' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        rows: vehicles.map(v => ({ ...v, RecallText: v.RecallFlag ? 'Cảnh báo Recall' : 'An toàn' }))
      });
    },
    onExportPdf: () => {
      if (tab === 'tracker') {
        const list = tracked?.ro ? [tracked.ro] : ros;
        return exportTable('pdf', {
          title: 'TIẾN ĐỘ LỆNH SỬA CHỮA RO TRỰC TIẾP',
          subtitle: `Tổng ${list.length} lệnh sửa chữa`,
          fileName: 'tien-do-ro-truc-tiep',
          columns: [
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'StatusName', label: 'Trạng thái' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'FeeStr', label: 'Phí KH', align: 'right' }
          ],
          rows: list.map(r => ({ ...r, FeeStr: fmtVnd(r.CustomerFee ?? r.Fee ?? 0) }))
        });
      }
      return exportTable('pdf', {
        title: 'DANH SÁCH GARAGE ĐA XE (VIN)',
        subtitle: `Tổng ${vehicles.length} xe khách hàng`,
        fileName: 'garage-da-xe-vin',
        columns: [
          { key: 'CustomerName', label: 'Chủ xe' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'VIN', label: 'Số khung VIN' },
          { key: 'ModelName', label: 'Dòng xe' },
          { key: 'OdometerKm', label: 'KM', align: 'right' },
          { key: 'RecallText', label: 'Recall' }
        ],
        rows: vehicles.map(v => ({ ...v, RecallText: v.RecallFlag ? 'Cảnh báo' : 'An toàn' }))
      });
    }
  }, [tab, vehicles, ros, tracked]);

  const saveVehicle = async (e) => {
    e.preventDefault();
    setBusy(true); setFlash(null);
    try {
      const payload = { ...form, YearModel: Number(form.YearModel) || 2025, OdometerKm: Number(form.OdometerKm) || 0 };
      if (editId) {
        const r = await apiPut(`/api/ops/garage/${editId}`, payload);
        setFlash({ ok: true, msg: r.message || 'Đã cập nhật hồ sơ xe Garage' });
        setEditId(null);
      } else {
        const r = await apiPost('/api/ops/garage', payload);
        setFlash({ ok: true, msg: r.message || 'Đã thêm xe vào Garage' });
      }
      setForm(EMPTY_VEH);
      await loadVehicles();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const openTimeline = async (veh) => {
    try {
      const res = await apiGet(`/api/ops/garage/${encodeURIComponent(veh.VIN)}/timeline`);
      setTimeline(res);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const removeVehicle = async (v) => {
    try {
      await apiDelete(`/api/ops/garage/${v.Id}`);
      setFlash({ ok: true, msg: `Đã xóa xe ${v.PlateNo} khỏi Garage` });
      if (timeline?.vehicle?.Id === v.Id) setTimeline(null);
      await loadVehicles();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const advanceTrackedRo = async (nextCode) => {
    if (!tracked?.ro?.ROID) return;
    setBusy(true);
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(tracked.ro.ROID)}/advance`, nextCode ? { StatusCode: nextCode } : {});
      setFlash({ ok: true, msg: res.message });
      await loadRoTracker(tracked.ro.RONo);
      await loadRosForTracker();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Garage Xe Khách hàng (Multi-VIN) &amp; Tiến độ Sửa chữa Trực tiếp</h1>
          <div className="provenance">
            Quản lý hồ sơ nhiều xe trên cùng 1 chủ xe, cảnh báo triệu hồi kỹ thuật VIN Recall và theo dõi 6 công đoạn RO theo thời gian thực
          </div>
        </div>
        <div className="toolbar-group">
          <button type="button" className="btn sm" onClick={() => onNavigate('appointments')}>+ Đặt hẹn dịch vụ</button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'vehicles' ? 'active' : ''}`} onClick={() => setTab('vehicles')}>
          Garage Khách hàng Đa xe ({vehicles.length} VIN)
        </button>
        <button type="button" className={`tab ${tab === 'tracker' ? 'active' : ''}`} onClick={() => setTab('tracker')}>
          Theo dõi Tiến độ RO Trực tiếp (Live Tracker)
        </button>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost xs" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      {tab === 'vehicles' ? (
        <>
          <form className="card" onSubmit={saveVehicle}>
            <h2>{editId ? 'Cập nhật hồ sơ xe Garage' : 'Thêm xe vào Garage Khách hàng (Tự động kiểm tra Recall theo Model)'}</h2>
            <div className="grid">
              <div className="field"><label>Tên chủ xe *</label><input required value={form.CustomerName} onChange={e => setForm({ ...form, CustomerName: e.target.value })} placeholder="Nguyễn Văn An" /></div>
              <div className="field"><label>Số điện thoại</label><input value={form.CustomerMobile} onChange={e => setForm({ ...form, CustomerMobile: e.target.value })} placeholder="0912345678" /></div>
              <div className="field"><label>Biển số xe *</label><input required value={form.PlateNo} onChange={e => setForm({ ...form, PlateNo: e.target.value })} placeholder="30K-999.88" /></div>
              <div className="field"><label>Số khung VIN *</label><input required disabled={Boolean(editId)} value={form.VIN} onChange={e => setForm({ ...form, VIN: e.target.value })} placeholder="KMH..." /></div>
              <div className="field">
                <label>Dòng xe</label>
                <select value={form.ModelCode} onChange={e => setForm({ ...form, ModelCode: e.target.value, ModelName: `Hyundai ${e.target.value}` })}>
                  {(pickers?.models || [{ ModelCode: 'TUCSON' }, { ModelCode: 'SANTAFE' }, { ModelCode: 'IONIQ5' }, { ModelCode: 'CRETA' }, { ModelCode: 'ACCENT' }, { ModelCode: 'PALISADE' }]).map(m => (
                    <option key={m.ModelCode} value={m.ModelCode}>{m.ModelCode} — {m.ModelName || m.ModelCode}</option>
                  ))}
                </select>
              </div>
              <div className="field"><label>Số KM (Odometer)</label><input type="number" value={form.OdometerKm} onChange={e => setForm({ ...form, OdometerKm: e.target.value })} /></div>
              <div className="field"><label>Màu xe</label><input value={form.ColorName} onChange={e => setForm({ ...form, ColorName: e.target.value })} /></div>
              <div className="field">
                <label>Đại lý quản lý</label>
                <select value={form.DealerCode} onChange={e => setForm({ ...form, DealerCode: e.target.value })}>
                  {(pickers?.dealers || [{ DealerCode: 'HTC.HN01', DealerName: 'Hyundai Giải Phóng' }]).map(d => (
                    <option key={d.DealerCode} value={d.DealerCode}>{d.DealerCode} — {d.DealerName}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="toolbar" style={{ marginTop: 12 }}>
              <button type="submit" disabled={busy}>{editId ? 'Lưu thay đổi' : '+ Thêm xe vào Garage'}</button>
              {editId && <button type="button" className="ghost" onClick={() => { setEditId(null); setForm(EMPTY_VEH); }}>Hủy sửa</button>}
            </div>
          </form>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Danh sách Xe trong Garage ({vehicles.length})</h2>
              <div className="toolbar-group">
                <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && loadVehicles()} placeholder="Tìm biển số, VIN, SĐT, chủ xe..." style={{ minWidth: 230 }} />
                <button type="button" className="ghost sm" onClick={loadVehicles}>Tìm kiếm</button>
              </div>
            </div>
            <DataTable
              rows={vehicles}
              exportTitle="Danh sach Garage Da xe Khach hang (VIN)"
              onRowClick={openTimeline}
              columns={[
                {
                  key: 'CustomerName', label: 'Chủ xe & Số lượng xe',
                  render: v => (
                    <div>
                      <div style={{ fontWeight: 600 }}>{v.CustomerName} {v.ownerVehicleCount > 1 && <span className="badge info">{v.ownerVehicleCount} xe</span>}</div>
                      <div className="muted tnum">{v.CustomerMobile || '—'}</div>
                    </div>
                  )
                },
                { key: 'PlateNo', label: 'Biển số', render: v => <span className="pill mono">{v.PlateNo}</span> },
                { key: 'VIN', label: 'Số khung VIN', render: v => <span className="mono">{v.VIN}</span> },
                { key: 'ModelName', label: 'Dòng xe / Màu', render: v => <div><div>{v.ModelName || v.ModelCode}</div><div className="muted">{v.YearModel} · {v.ColorName}</div></div> },
                { key: 'OdometerKm', label: 'ODO / Nhắc BD', render: v => <div className="tnum"><div>{fmtNum(v.OdometerKm)} km</div><div className="muted">Nhắc: {v.NextMaintenanceDate || '—'}</div></div> },
                {
                  key: 'RecallFlag', label: 'Triệu hồi Recall',
                  render: v => v.RecallFlag ? <span className="badge err" title={v.RecallNote}>Cảnh báo Recall</span> : <span className="badge ok">An toàn</span>
                },
                { key: 'DealerCode', label: 'Đại lý / RO', render: v => <div><div>{v.DealerCode}</div><div className="muted">{v.roCount} RO · {v.appCount} Hẹn</div></div> }
              ]}
              renderActions={v => (
                <div className="toolbar-group">
                  <button type="button" className="ghost sm" onClick={() => { setEditId(v.Id); setForm({ ...v }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Sửa</button>
                  <button type="button" className="danger sm" onClick={() => removeVehicle(v)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      ) : (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Theo dõi Tiến độ Lệnh Sửa chữa Trực tiếp (Live RO Stepper)</h2>
            <div className="toolbar-group">
              <select value={trackKey} onChange={e => loadRoTracker(e.target.value)} style={{ width: 'auto', minWidth: 230 }}>
                {ros.length === 0 && <option value="">-- Chưa có lệnh sửa chữa (RO) --</option>}
                {ros.map(r => (
                  <option key={r.ROID} value={r.RONo}>{r.RONo} — {r.PlateNo} ({r.StatusName})</option>
                ))}
              </select>
              <input value={trackKey} onChange={e => setTrackKey(e.target.value)} placeholder="Hoặc nhập Số RO / Biển số..." style={{ width: 200 }} />
              <button type="button" className="btn sm" onClick={() => loadRoTracker(trackKey)}>Tra cứu Live</button>
            </div>
          </div>

          {tracked?.ro && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="kpi-grid">
                <div className="kpi"><div className="kpi-label">Lệnh sửa chữa / Biển số</div><div className="kpi-val mono">{tracked.ro.RONo}</div><div className="kpi-sub">{tracked.ro.PlateNo} · {tracked.ro.ModelName}</div></div>
                <div className="kpi"><div className="kpi-label">Khách hàng &amp; Cố vấn DV</div><div className="kpi-val" style={{ fontSize: 18 }}>{tracked.ro.CustomerName}</div><div className="kpi-sub">CVDV: {tracked.ro.Creator}</div></div>
                <div className="kpi"><div className="kpi-label">Tiến độ xưởng</div><div className="kpi-val" style={{ color: 'var(--brand)' }}>{tracked.ro.ProgressPct}%</div><div className="kpi-sub"><span className="badge info">{tracked.ro.StatusCode} · {tracked.ro.StatusName}</span></div></div>
                <div className="kpi"><div className="kpi-label">Tổng phí KH &amp; Điểm Loyalty</div><div className="kpi-val">{fmtVnd(tracked.ro.CustomerFee)}</div><div className="kpi-sub">Điểm RO: +{fmtNum(tracked.ro.LoyaltyPointsEarned)} điểm</div></div>
              </div>

              <div className="card" style={{ background: 'var(--surface-subtle)', marginBottom: 0 }}>
                <div className="card-header" style={{ marginBottom: 12 }}>
                  <b>Chuỗi 6 công đoạn sửa chữa tại Xưởng {tracked.dealer?.DealerName || tracked.ro.DealerCode}</b>
                  {tracked.ro.StatusCode !== 'PAID' ? (
                    <button type="button" className="ok sm" disabled={busy} onClick={() => advanceTrackedRo()}>
                      <Icon name="wrench" size={14} /> <span>Chuyển công đoạn tiếp theo →</span>
                    </button>
                  ) : (
                    <span className="badge ok">Đã hoàn tất &amp; tích điểm Loyalty</span>
                  )}
                </div>
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                  {(tracked.stages || []).map((st, idx) => (
                    <div
                      key={st.code}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: `1.5px solid ${st.active ? 'var(--brand)' : st.done ? 'var(--ok-border)' : 'var(--border)'}`,
                        background: st.active ? 'var(--brand-soft)' : st.done ? 'var(--ok-bg)' : '#fff'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="mono" style={{ fontWeight: 700, fontSize: 11 }}>{idx + 1}. {st.code}</span>
                        <span className={`badge ${st.active ? 'primary' : st.done ? 'ok' : 'secondary'}`}>
                          {st.active ? 'Đang thực hiện' : st.done ? 'Xong' : 'Chờ'}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700 }}>{st.label}</div>
                      <div className="muted tnum" style={{ fontSize: 11, marginTop: 4 }}>{st.time || 'Chưa cập nhật'}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <DetailDrawer
        open={Boolean(timeline)}
        onClose={() => setTimeline(null)}
        code={timeline?.vehicle?.VIN}
        title={timeline?.vehicle ? `${timeline.vehicle.PlateNo} — ${timeline.vehicle.ModelName}` : 'Hồ sơ Garage VIN'}
        subtitle={timeline?.vehicle ? `Chủ xe: ${timeline.vehicle.CustomerName} (${timeline.vehicle.CustomerMobile || '—'})` : ''}
        badges={timeline?.vehicle ? [
          { label: timeline.vehicle.RecallFlag ? 'Có cảnh báo Recall' : 'Không lỗi Recall', tone: timeline.vehicle.RecallFlag ? 'err' : 'ok' },
          { label: `${fmtNum(timeline.vehicle.OdometerKm)} km`, tone: 'info' }
        ] : []}
        sections={timeline ? [
          {
            title: 'Thông số xe & Nhắc bảo dưỡng',
            items: [
              { label: 'Số khung VIN', value: timeline.vehicle.VIN, mono: true },
              { label: 'Biển số', value: timeline.vehicle.PlateNo, mono: true },
              { label: 'Màu / Năm SX', value: `${timeline.vehicle.ColorName} · ${timeline.vehicle.YearModel}` },
              { label: 'Nhắc bảo dưỡng', value: `${timeline.vehicle.NextMaintenanceDate} / ${fmtNum(timeline.vehicle.NextMaintenanceKm)} km` },
              ...(timeline.vehicle.RecallNote ? [{ label: 'Chiến dịch triệu hồi', value: timeline.vehicle.RecallNote, full: true }] : [])
            ]
          },
          {
            title: `Xe khác cùng chủ sở hữu (${timeline.siblingVehicles?.length || 0})`,
            items: (timeline.siblingVehicles || []).map(s => ({ label: s.PlateNo, value: `${s.ModelName} (VIN: ${s.VIN})`, mono: true }))
          },
          {
            title: `Lịch sử Lệnh sửa chữa RO (${timeline.repairOrders?.length || 0})`,
            items: (timeline.repairOrders || []).map(r => ({ label: `${r.RONo} (${r.StatusName})`, value: `${fmtVnd(r.CustomerFee)} · ${r.CusRequest}` }))
          }
        ] : []}
      />
    </div>
  );
}
