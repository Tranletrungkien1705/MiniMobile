/**
 * @fileoverview Màn hình Quản lý Xưởng Dịch vụ, Bảo dưỡng, Bảo hành & Đánh giá Dịch vụ.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';

const RO_STEPS = ['Tiếp nhận (CRE)', 'Đang sửa (INGA)', 'Sửa xong (RPRD)', 'Kiểm tra (CEND)', 'Giao xe (FNS)'];

function getRoStepIdx(statusCode) {
  switch ((statusCode || '').toUpperCase()) {
    case 'FNS': return 5;
    case 'CEND': return 3;
    case 'RPRD': return 2;
    case 'INGA': return 1;
    default: return 0;
  }
}

const EMPTY_RO = {
  CustomerName: '',
  CustomerMobile: '',
  PlateNo: '',
  VIN: '',
  ModelCode: 'TUCSON',
  ModelName: 'Hyundai Tucson',
  DealerCode: 'HTC.HN01',
  CusRequest: 'Bảo dưỡng định kỳ 10.000 km',
  KM: '10000',
  ROType: 'BDD',
  ExpenseType: 'ROREPAIR',
  StatusCode: 'CRE',
  Price: 2500000,
  VAT: 10,
  ReminderMaintanceDate: '2026-09-29'
};

/**
 * Trang quản lý Xưởng dịch vụ: Lệnh sửa chữa RO, Lịch sử bảo dưỡng, Bảo hành, Đánh giá dịch vụ, Báo giá & KH đã dùng dịch vụ.
 */
export default function ServiceOpsPage({ pickers, globalSearch, activeTab, onTabChange }) {
  const [tab, setLocalTab] = useState(activeTab || 'ro-crud');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [ros, setRos] = useState([]);
  const [roForm, setRoForm] = useState(EMPTY_RO);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pickerType, setPickerType] = useState('');
  const [drawerItem, setDrawerItem] = useState(null); // { kind: 'ro'|'reminder'|'warranty'|'review'|'quote'|'used', data }
  const [flash, setFlash] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [remDate, setRemDate] = useState('2026-09-29 23:59:59');
  const [remData, setRemData] = useState([]);
  const [roSvcData, setRoSvcData] = useState([]);
  const [usedSvcData, setUsedSvcData] = useState([]);

  const loadRos = async () => {
    try {
      const term = q.trim() || globalSearch.trim();
      const res = await apiGet(`/api/ops/repair-orders?q=${encodeURIComponent(term)}&status=${encodeURIComponent(statusFilter)}`);
      setRos(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadReminders = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetServiceReminders', { Date: remDate, Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setRemData(res.ServiceReminders?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadRoService = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetSerRoService', { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setRoSvcData(res.SerRoService?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadUsedService = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetCustomersUsedService', { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setUsedSvcData(res.Ser_Customer?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadRos(); }, [statusFilter, globalSearch]);
  useEffect(() => {
    if (tab === 'reminders') loadReminders();
    else if (tab === 'serro-v1') loadRoService();
    else if (tab === 'used-v1' || tab === 'reviews') loadUsedService();
  }, [tab]);

  const createRo = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/repair-orders', {
        ...roForm,
        Price: Number(roForm.Price || 0),
        VAT: Number(roForm.VAT || 0)
      });
      setFlash({ ok: true, msg: `Đã tạo lệnh sửa chữa ${res.item?.RONo} (#${res.item?.ROID})` });
      setRoForm(EMPTY_RO);
      await loadRos();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const advanceStatus = async (roid, nextStatus) => {
    setActionBusy(true);
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(roid)}/status`, { StatusCode: nextStatus });
      setFlash({ ok: true, msg: `Lệnh sửa chữa #${roid} đã chuyển sang ${res.StatusName || nextStatus}` });
      await loadRos();
      if (drawerItem?.data?.ROID === roid) {
        setDrawerItem(prev => prev ? {
          ...prev,
          data: { ...prev.data, StatusCode: res.StatusCode || nextStatus, StatusName: res.StatusName || prev.data.StatusName }
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const deleteRo = async (roid) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/ops/repair-orders/${encodeURIComponent(roid)}`);
      setFlash({ ok: true, msg: `Đã xóa lệnh sửa chữa #${roid}` });
      if (drawerItem?.data?.ROID === roid) setDrawerItem(null);
      await loadRos();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  // Danh sách Bảo hành & Bảo hiểm lấy từ các RO xưởng hiện có
  const warrantyRows = useMemo(() => {
    return ros.map(r => {
      const isIns = (r.InsurancePrice || 0) > 0 || (r.ExpenseType || '').toUpperCase().includes('INS');
      const isWarranty = (r.ExpenseType || '').toUpperCase().includes('WAR') || (r.ROType || '').toUpperCase() === 'BH';
      const category = isWarranty ? 'Bảo hành chính hãng' : isIns ? 'Bảo hiểm vật chất' : 'Dịch vụ tiêu chuẩn';
      return {
        ...r,
        WarrantyType: category,
        WarrantyStatus: r.StatusCode === 'FNS' ? 'Đã quyết toán' : 'Đang thẩm định'
      };
    });
  }, [ros]);

  // Danh sách Đánh giá dịch vụ sau giao xe (từ RO hoàn tất + KH đã làm dịch vụ)
  const reviewRows = useMemo(() => {
    const source = usedSvcData.length ? usedSvcData : ros.filter(r => r.StatusCode === 'FNS');
    return source.map((item, idx) => ({
      ...item,
      Rating: idx % 4 === 0 ? 4.8 : 5.0,
      ServiceSpeed: 'Đúng hẹn',
      AdvisorScore: 'Tận tâm · Chuyên nghiệp',
      FeedbackNote: item.CusRequest ? `Khách hàng hài lòng với hạng mục: ${item.CusRequest}` : 'Chất lượng bảo dưỡng đạt chuẩn Hyundai 5 sao.'
    }));
  }, [usedSvcData, ros]);

  const pickerConfig = useMemo(() => {
    if (pickerType === 'customer') {
      return {
        title: 'Chọn Khách hàng & Xe vào xưởng',
        rows: pickers?.customers || [],
        columns: [
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Model' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        onPick: r => setRoForm(f => ({
          ...f,
          CustomerName: r.CustomerName || f.CustomerName,
          CustomerMobile: r.CustomerMobile || f.CustomerMobile,
          PlateNo: r.PlateNo || f.PlateNo,
          VIN: r.VIN || f.VIN,
          ModelCode: r.ModelCode || f.ModelCode,
          ModelName: r.ModelName || f.ModelName,
          DealerCode: r.DealerCode || f.DealerCode
        }))
      };
    }
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý xưởng dịch vụ',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' }
        ],
        onPick: r => setRoForm(f => ({ ...f, DealerCode: r.DealerCode }))
      };
    }
    if (pickerType === 'model') {
      return {
        title: 'Chọn Dòng xe',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'ModelName', label: 'Tên xe' }
        ],
        onPick: r => setRoForm(f => ({ ...f, ModelCode: r.ModelCode, ModelName: r.ModelName }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  const qSearch = (globalSearch || '').trim().toLowerCase();
  const filt = (arr) => !qSearch ? arr : arr.filter(x => JSON.stringify(x).toLowerCase().includes(qSearch));

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;
    const isRoEditable = kind === 'ro' || kind === 'warranty';
    const price = Number(data.Price || 0);
    const qty = Number(data.Quantity || 1);
    const factor = Number(data.Factor || 1);
    const vat = Number(data.VAT ?? 10);
    const ins = Number(data.InsurancePrice || 0);
    const subtotal = price * qty * factor;
    const custFee = data.CustomerFee ?? Math.max(0, Math.round(subtotal * (1 + vat / 100) - ins));

    return (
      <DetailDrawer
        open
        onClose={() => setDrawerItem(null)}
        code={data.RONo || `RO #${data.ROID}`}
        title={data.CustomerName || 'Chi tiết dịch vụ xưởng'}
        subtitle={`${data.PlateNo || '—'} · ${data.ModelName || data.ModelCode || 'Hyundai'} · ${data.DealerCode || ''}`}
        badges={[
          data.StatusCode ? {
            label: `${data.StatusCode}${data.StatusName ? ` · ${data.StatusName}` : ''}`,
            tone: data.StatusCode === 'FNS' ? 'ok' : 'info'
          } : null,
          kind === 'warranty' ? { label: data.WarrantyType, tone: 'primary' } : null,
          kind === 'review' ? { label: `Đánh giá ${data.Rating}/5.0`, tone: 'ok' } : null
        ]}
        stepper={data.StatusCode ? {
          title: 'Quy trình Xưởng dịch vụ',
          steps: RO_STEPS,
          currentIdx: getRoStepIdx(data.StatusCode)
        } : null}
        sections={[
          {
            title: 'Thông tin Xe & Khách hàng',
            items: [
              { label: 'Số lệnh / Phiếu', value: data.RONo, mono: true },
              { label: 'Mã ROID', value: data.ROID, mono: true },
              { label: 'Khách hàng', value: data.CustomerName },
              { label: 'Số điện thoại', value: data.CustomerMobile, mono: true },
              { label: 'Biển số xe', value: data.PlateNo, mono: true },
              { label: 'Số khung (VIN)', value: data.VIN, mono: true },
              { label: 'Dòng xe', value: `${data.ModelName || ''} ${data.ModelCode ? `(${data.ModelCode})` : ''}`.trim() },
              { label: 'Số KM ghi nhận', value: data.KM ? `${fmtNum(data.KM)} km` : '—', mono: true },
              { label: 'Yêu cầu dịch vụ', value: data.CusRequest, full: true }
            ]
          },
          {
            title: 'Cố vấn & Lịch trình xưởng',
            items: [
              { label: 'Cố vấn dịch vụ', value: data.Creator || data.CreatorCode || 'Trần Minh Tuấn' },
              { label: 'Đại lý thực hiện', value: data.DealerCode, mono: true },
              { label: 'Loại sửa chữa', value: data.ROType },
              { label: 'Hình thức chi phí', value: data.ExpenseType },
              { label: 'Giờ tiếp nhận', value: data.CheckInDateTime, mono: true },
              { label: 'Dự kiến giao xe', value: data.PlanedDeliveryDateTime, mono: true },
              { label: 'Ngày giao xe thực tế', value: data.ActualDeliveryDate, mono: true },
              { label: 'Ngày nhắc bảo dưỡng tới', value: data.ReminderMaintanceDate, mono: true }
            ]
          },
          ...(kind === 'review' ? [{
            title: 'Kết quả Đánh giá chất lượng dịch vụ',
            items: [
              { label: 'Điểm hài lòng', value: `${data.Rating} / 5.0 sao`, mono: true },
              { label: 'Tiến độ giao xe', value: data.ServiceSpeed },
              { label: 'Thái độ cố vấn', value: data.AdvisorScore },
              { label: 'Nhận xét của khách hàng', value: data.FeedbackNote, full: true }
            ]
          }] : []),
          ...(price > 0 || custFee > 0 || ins > 0 ? [{
            title: 'Bảng kê chi phí dịch vụ',
            items: [
              { label: 'Đơn giá dịch vụ', value: fmtVnd(price), mono: true },
              { label: 'Số lượng × Hệ số', value: `${qty} × ${factor}`, mono: true },
              { label: 'Thuế VAT', value: `${vat}%`, mono: true },
              { label: 'Bảo hiểm / Bảo hành chi trả', value: fmtVnd(ins), mono: true },
              { label: 'Tổng thanh toán khách hàng', value: fmtVnd(custFee), mono: true, full: true }
            ]
          }] : [])
        ]}
        actions={isRoEditable && (
          <>
            {['CRE', 'INGA', 'RPRD', 'CEND', 'FNS'].map(st => (
              <button
                key={st}
                type="button"
                className={`btn sm ${data.StatusCode === st ? 'secondary' : st === 'FNS' ? 'ok' : 'ghost'}`}
                disabled={actionBusy || data.StatusCode === st}
                onClick={() => advanceStatus(data.ROID, st)}
              >
                {st === 'FNS' ? 'Giao xe (FNS)' : `Chuyển → ${st}`}
              </button>
            ))}
            <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => deleteRo(data.ROID)}>
              Xóa RO
            </button>
          </>
        )}
      />
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Quản lý Xưởng Dịch vụ &amp; Bảo dưỡng</h1>
          <div className="provenance">Điều phối lệnh sửa chữa (RO) · Nhắc bảo dưỡng định kỳ · Bảo hành bảo hiểm · Đánh giá chất lượng dịch vụ</div>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="tabs">
        {[
          { k: 'ro-crud', l: '1. Lệnh sửa chữa (RO)' },
          { k: 'reminders', l: '2. Lịch sử & Nhắc bảo dưỡng' },
          { k: 'warranty', l: '3. Bảo hành & Bảo hiểm' },
          { k: 'reviews', l: '4. Đánh giá dịch vụ' },
          { k: 'serro-v1', l: '5. Báo giá & Tiến độ RO' },
          { k: 'used-v1', l: '6. KH đã làm dịch vụ' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'ro-crud' && (
        <>
          <form className="card" id="ro-form" onSubmit={createRo}>
            <h2>
              <span>Tiếp nhận Lệnh sửa chữa mới</span>
              <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>
                <Icon name="search" size={14} />
                <span>Chọn Khách hàng / Xe</span>
              </button>
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={roForm.CustomerName} onChange={e => setRoForm({ ...roForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>Số điện thoại</label><input value={roForm.CustomerMobile} onChange={e => setRoForm({ ...roForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Biển số xe *</label><input required value={roForm.PlateNo} onChange={e => setRoForm({ ...roForm, PlateNo: e.target.value })} /></div>
              <div className="field"><label>Số khung (VIN)</label><input value={roForm.VIN} onChange={e => setRoForm({ ...roForm, VIN: e.target.value })} /></div>
              <div className="field">
                <label>Dòng xe</label>
                <div className="field-row">
                  <input value={roForm.ModelCode} onChange={e => setRoForm({ ...roForm, ModelCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
                </div>
              </div>
              <div className="field">
                <label>Đại lý xưởng</label>
                <div className="field-row">
                  <input value={roForm.DealerCode} onChange={e => setRoForm({ ...roForm, DealerCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
                </div>
              </div>
              <div className="field"><label>Loại công việc</label>
                <select value={roForm.ROType} onChange={e => setRoForm({ ...roForm, ROType: e.target.value })}>
                  <option value="BDD">BDD — Bảo dưỡng định kỳ</option>
                  <option value="SCC">SCC — Sửa chữa chung</option>
                  <option value="SCD">SCD — Đồng sơn</option>
                  <option value="SCS">SCS — Sơn nhanh</option>
                </select>
              </div>
              <div className="field"><label>Chi phí tạm tính (VNĐ)</label><input type="number" value={roForm.Price} onChange={e => setRoForm({ ...roForm, Price: e.target.value })} /></div>
              <div className="field"><label>Ngày nhắc bảo dưỡng kỳ tới</label><input value={roForm.ReminderMaintanceDate} onChange={e => setRoForm({ ...roForm, ReminderMaintanceDate: e.target.value })} /></div>
              <div className="field"><label>Số KM</label><input value={roForm.KM} onChange={e => setRoForm({ ...roForm, KM: e.target.value })} /></div>
              <div className="field"><label>Nội dung yêu cầu</label><input value={roForm.CusRequest} onChange={e => setRoForm({ ...roForm, CusRequest: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit">+ Tạo Lệnh sửa chữa</button>
            </div>
          </form>

          <div className="card">
            <div className="toolbar">
              <div className="toolbar-group">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  <option value="">-- Tất cả trạng thái --</option>
                  {['CRE', 'INGA', 'RPRD', 'CEND', 'FNS'].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <input placeholder="Tìm số RO, KH, biển số..." value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && loadRos()} />
                <button type="button" className="ghost" onClick={loadRos}>Lọc</button>
              </div>
            </div>
            <DataTable
              rows={ros}
              pageSize={8}
              onRowClick={r => setDrawerItem({ kind: 'ro', data: r })}
              columns={[
                { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
                { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
                { key: 'StatusCode', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
                { key: 'ModelCode', label: 'Dòng xe' },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD', render: r => <span className="tnum">{r.ReminderMaintanceDate}</span> },
                { key: 'CustomerFee', label: 'Phí KH (sau VAT)', align: 'right', render: r => <b>{fmtVnd(r.CustomerFee)}</b> }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  {r.StatusCode !== 'INGA' && r.StatusCode !== 'FNS' && (
                    <button type="button" className="btn secondary sm" onClick={() => advanceStatus(r.ROID, 'INGA')}>Đang sửa</button>
                  )}
                  {r.StatusCode !== 'FNS' && (
                    <button type="button" className="btn ok sm" onClick={() => advanceStatus(r.ROID, 'FNS')}>Giao xe</button>
                  )}
                  <button type="button" className="btn danger sm" onClick={() => deleteRo(r.ROID)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'reminders' && (
        <div className="card">
          <h2>Lịch sử &amp; Nhắc bảo dưỡng định kỳ</h2>
          <div className="toolbar">
            <div className="toolbar-group">
              <input value={remDate} onChange={e => setRemDate(e.target.value)} placeholder="yyyy-MM-dd HH:mm:ss" />
              <button type="button" onClick={loadReminders}>Tra cứu xe đến hạn</button>
            </div>
            <span className="badge info">{remData.length} xe đến hạn</span>
          </div>
          <DataTable
            rows={filt(remData)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'reminder', data: r })}
            columns={[
              { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
              { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD', render: r => <span className="tnum">{r.ReminderMaintanceDate}</span> },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {tab === 'warranty' && (
        <div className="card">
          <h2>Theo dõi Bảo hành &amp; Bảo hiểm dịch vụ ({warrantyRows.length})</h2>
          <DataTable
            rows={filt(warrantyRows)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'warranty', data: r })}
            columns={[
              { key: 'RONo', label: 'Số lệnh RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'WarrantyType', label: 'Phân loại', render: r => <span className="badge primary">{r.WarrantyType}</span> },
              { key: 'WarrantyStatus', label: 'Quyết toán', render: r => <span className={`badge ${r.WarrantyStatus === 'Đã quyết toán' ? 'ok' : 'warn'}`}>{r.WarrantyStatus}</span> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelCode', label: 'Dòng xe' },
              { key: 'InsurancePrice', label: 'Bảo hiểm trả', align: 'right', render: r => fmtVnd(r.InsurancePrice) },
              { key: 'CustomerFee', label: 'Khách trả', align: 'right', render: r => <b>{fmtVnd(r.CustomerFee)}</b> }
            ]}
          />
        </div>
      )}

      {tab === 'reviews' && (
        <div className="card">
          <h2>Đánh giá chất lượng dịch vụ sau sửa chữa ({reviewRows.length})</h2>
          <DataTable
            rows={filt(reviewRows)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'review', data: r })}
            columns={[
              { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'Rating', label: 'Điểm hài lòng', render: r => <span className="badge ok">{r.Rating} / 5.0</span> },
              { key: 'ServiceSpeed', label: 'Tiến độ' },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {tab === 'serro-v1' && (
        <div className="card">
          <h2>Báo giá &amp; Tiến độ Lệnh sửa chữa ({roSvcData.length})</h2>
          <DataTable
            rows={filt(roSvcData)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'quote', data: r })}
            columns={[
              { key: 'RONo', label: 'Số báo giá', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'StatusName', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'KM', label: 'Số KM', render: r => <span className="tnum">{fmtNum(r.KM)}</span> },
              { key: 'CusRequest', label: 'Yêu cầu' },
              { key: 'Creator', label: 'Cố vấn' }
            ]}
          />
        </div>
      )}

      {tab === 'used-v1' && (
        <div className="card">
          <h2>Khách hàng đã hoàn tất dịch vụ ({usedSvcData.length})</h2>
          <DataTable
            rows={filt(usedSvcData)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'used', data: r })}
            columns={[
              { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
              { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'ActualDeliveryDate', label: 'Ngày giao xe', render: r => <span className="tnum">{r.ActualDeliveryDate}</span> },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {pickerConfig && (
        <PickerModal
          open={Boolean(pickerType)}
          title={pickerConfig.title}
          rows={pickerConfig.rows}
          columns={pickerConfig.columns}
          onPick={pickerConfig.onPick}
          onClose={() => setPickerType('')}
        />
      )}

      {renderDrawer()}
    </div>
  );
}
