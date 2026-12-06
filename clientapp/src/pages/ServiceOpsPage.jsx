/**
 * @fileoverview Màn hình Quản lý Lệnh sửa chữa & Nhắc bảo dưỡng (port 1:1 HTCReportController.cs — Ser_RO).
 * Hỗ trợ CRUD lệnh sửa chữa, tiến trình WorkflowStepper 5 bước (CRE -> INGA -> RPRD -> CEND -> FNS),
 * tra cứu GetServiceReminders, GetSerRoService và GetCustomersUsedService.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import { WorkflowStepper } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';

const RO_STEPS = ['Tiếp nhận (CRE)', 'Đang sửa (INGA)', 'Sửa xong (RPRD)', 'Kiểm tra (CEND)', 'Giao xe (FNS)'];

/**
 * Quy đổi mã trạng thái Ser_RO sang chỉ số bước trên WorkflowStepper.
 * @param {string} statusCode Mã trạng thái RO (CRE, PRT, HRO, INGA, RPRD, CEND, FNS)
 * @returns {number} Chỉ số bước hiện tại
 */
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
 * Trang quản lý Lệnh sửa chữa (Ser_RO) và các báo cáo dịch vụ xưởng.
 * @param {object} props
 * @param {object} props.pickers Danh mục dữ liệu chọn nhanh
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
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
  const [detailRo, setDetailRo] = useState(null);
  const [flash, setFlash] = useState(null);

  // 1:1 Service Reminders / SerRoService / UsedService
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
    else if (tab === 'used-v1') loadUsedService();
  }, [tab]);

  const createRo = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/repair-orders', {
        ...roForm,
        Price: Number(roForm.Price || 0),
        VAT: Number(roForm.VAT || 0)
      });
      setFlash({ ok: true, msg: `Đã tạo lệnh sửa chữa ${res.item?.RONo} (ROID=${res.item?.ROID})` });
      setRoForm(EMPTY_RO);
      await loadRos();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const advanceStatus = async (roid, nextStatus) => {
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(roid)}/status`, { StatusCode: nextStatus });
      setFlash({ ok: true, msg: `ROID ${roid} đã chuyển sang ${nextStatus}` });
      await loadRos();
      if (detailRo?.ROID === roid) {
        setDetailRo(prev => prev ? { ...prev, StatusCode: res.StatusCode || nextStatus, StatusName: res.StatusName || prev.StatusName } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const deleteRo = async (roid) => {
    try {
      await apiDelete(`/api/ops/repair-orders/${encodeURIComponent(roid)}`);
      setFlash({ ok: true, msg: `Đã xóa ROID ${roid}` });
      await loadRos();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Lệnh sửa chữa &amp; Nhắc bảo dưỡng — port 1:1 HTCReportController.cs — Ser_RO</h1>
          <div className="provenance">Quản lý RO (CRE → INGA → RPRD → CEND → FNS) · GetServiceReminders (14 cột) · GetSerRoService (25 cột) · GetCustomersUsedService (18 cột)</div>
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
          { k: 'ro-crud', l: '1. Quản lý Lệnh sửa chữa (Ser_RO)' },
          { k: 'reminders', l: '2. Nhắc bảo dưỡng (GetServiceReminders)' },
          { k: 'serro-v1', l: '3. Báo giá & Tiến độ RO (GetSerRoService)' },
          { k: 'used-v1', l: '4. KH đã làm dịch vụ (GetCustomersUsedService)' }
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
              <span>Tiếp nhận Lệnh sửa chữa mới (Ser_RO)</span>
              <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>🔍 Chọn Khách hàng / Xe</button>
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={roForm.CustomerName} onChange={e => setRoForm({ ...roForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>SĐT</label><input value={roForm.CustomerMobile} onChange={e => setRoForm({ ...roForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Biển số xe *</label><input required value={roForm.PlateNo} onChange={e => setRoForm({ ...roForm, PlateNo: e.target.value })} /></div>
              <div className="field"><label>Số khung (VIN)</label><input value={roForm.VIN} onChange={e => setRoForm({ ...roForm, VIN: e.target.value })} /></div>
              <div className="field">
                <label>Model xe</label>
                <div className="field-row">
                  <input value={roForm.ModelCode} onChange={e => setRoForm({ ...roForm, ModelCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
                </div>
              </div>
              <div className="field">
                <label>Đại lý</label>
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
              <button type="submit">+ Tạo Lệnh sửa chữa (Ser_RO)</button>
            </div>
          </form>

          <div className="card">
            <div className="toolbar">
              <div className="toolbar-group">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  <option value="">-- Tất cả trạng thái --</option>
                  {['CRE', 'INGA', 'RPRD', 'CEND', 'FNS'].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <input placeholder="Tìm RO, KH, biển số..." value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && loadRos()} />
                <button type="button" className="ghost" onClick={loadRos}>Lọc</button>
              </div>
            </div>
            <DataTable
              rows={ros}
              pageSize={8}
              columns={[
                { key: 'ROID', label: 'ROID' },
                { key: 'RONo', label: 'Số RO', render: r => <b>{r.RONo}</b> },
                { key: 'StatusCode', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PlateNo', label: 'Biển số' },
                { key: 'ModelCode', label: 'Model' },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD' },
                { key: 'CustomerFee', label: 'Phí KH (sau VAT)', render: r => fmtVnd(r.CustomerFee) }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  <button type="button" className="btn ghost sm" onClick={() => setDetailRo(r)}>Tiến trình</button>
                  {r.StatusCode !== 'INGA' && r.StatusCode !== 'FNS' && (
                    <button type="button" className="btn secondary sm" onClick={() => advanceStatus(r.ROID, 'INGA')}>Đang sửa</button>
                  )}
                  {r.StatusCode !== 'FNS' && (
                    <button type="button" className="btn ok sm" onClick={() => advanceStatus(r.ROID, 'FNS')}>Giao xe (FNS)</button>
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
          <h2>Nhắc bảo dưỡng — POST /api/HTCReport/GetServiceReminders (14 cột, Max(ROID) mỗi xe/đại lý)</h2>
          <div className="toolbar">
            <div className="toolbar-group">
              <input value={remDate} onChange={e => setRemDate(e.target.value)} placeholder="yyyy-MM-dd HH:mm:ss" />
              <button type="button" onClick={loadReminders}>Tra cứu GetServiceReminders</button>
            </div>
            <span className="badge info">{remData.length} xe đến hạn</span>
          </div>
          <DataTable
            rows={remData}
            pageSize={8}
            columns={[
              { key: 'ROID', label: 'ROID' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT' },
              { key: 'PlateNo', label: 'Biển số' },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD' },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {tab === 'serro-v1' && (
        <div className="card">
          <h2>Báo giá &amp; Tiến độ RO — POST /api/HTCReport/GetSerRoService (tiền tố BG-, 25 cột)</h2>
          <DataTable
            rows={roSvcData}
            pageSize={8}
            columns={[
              { key: 'RONo', label: 'Số báo giá (BG-)', render: r => <b>{r.RONo}</b> },
              { key: 'StatusName', label: 'Trạng thái VN', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'PlateNo', label: 'Biển số' },
              { key: 'ModelName', label: 'Model' },
              { key: 'KM', label: 'Số KM' },
              { key: 'CusRequest', label: 'Yêu cầu' },
              { key: 'Creator', label: 'Người lập' }
            ]}
          />
        </div>
      )}

      {tab === 'used-v1' && (
        <div className="card">
          <h2>Khách hàng đã làm dịch vụ — POST /api/HTCReport/GetCustomersUsedService (FNS &amp; IsReRepair='0')</h2>
          <DataTable
            rows={usedSvcData}
            pageSize={8}
            columns={[
              { key: 'ROID', label: 'ROID' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT' },
              { key: 'PlateNo', label: 'Biển số' },
              { key: 'ModelName', label: 'Model' },
              { key: 'ActualDeliveryDate', label: 'Ngày giao xe' },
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

      {detailRo && (
        <div className="modal-bg" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && setDetailRo(null)}>
          <div className="modal wide">
            <div className="modal-head">
              <h3>Chi tiết &amp; Tiến trình Lệnh sửa chữa {detailRo.RONo} (ROID #{detailRo.ROID})</h3>
              <button type="button" className="btn ghost sm" onClick={() => setDetailRo(null)}>Đóng</button>
            </div>
            <div className="modal-body">
              <div className="subgrid-card" style={{ marginTop: 0, marginBottom: 14 }}>
                <div className="toolbar" style={{ marginBottom: 4 }}>
                  <b style={{ color: 'var(--brand)', fontSize: 13 }}>Quy trình xưởng dịch vụ (Ser_RO Workflow)</b>
                  <span className={`badge ${detailRo.StatusCode === 'FNS' ? 'success' : 'info'}`}>
                    {detailRo.StatusCode} · {detailRo.StatusName}
                  </span>
                </div>
                <WorkflowStepper steps={RO_STEPS} currentIdx={getRoStepIdx(detailRo.StatusCode)} />
                <div className="toolbar-group">
                  {['CRE', 'INGA', 'RPRD', 'CEND', 'FNS'].map(st => (
                    <button
                      key={st}
                      type="button"
                      className={`btn sm ${detailRo.StatusCode === st ? 'primary' : st === 'FNS' ? 'ok' : 'ghost'}`}
                      disabled={detailRo.StatusCode === st}
                      onClick={() => advanceStatus(detailRo.ROID, st)}
                    >
                      Chuyển → {st}
                    </button>
                  ))}
                </div>
              </div>
              <div className="detail-grid">
                {[
                  ['Số RO', detailRo.RONo],
                  ['Khách hàng', detailRo.CustomerName],
                  ['SĐT', detailRo.CustomerMobile],
                  ['Biển số', detailRo.PlateNo],
                  ['VIN', detailRo.VIN],
                  ['Dòng xe', `${detailRo.ModelCode} (${detailRo.ModelName || ''})`],
                  ['Đại lý', detailRo.DealerCode],
                  ['Số KM', detailRo.KM],
                  ['Ngày nhắc BD', detailRo.ReminderMaintanceDate],
                  ['Yêu cầu KH', detailRo.CusRequest],
                  ['Phí KH (sau VAT)', fmtVnd(detailRo.CustomerFee)],
                  ['Cố vấn / Người lập', detailRo.Creator]
                ].map(([k, v]) => (
                  <div className="detail-item" key={k}>
                    <div className="k">{k}</div>
                    <div className="v">{v !== null && v !== undefined && v !== '' ? String(v) : '—'}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
