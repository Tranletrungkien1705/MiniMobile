/**
 * @fileoverview Màn hình Đặt hẹn dịch vụ (port 1:1 AppointmentServiceController.cs — Ser_App).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPut, callGateway, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import PickerModal from '../components/PickerModal';

const EMPTY_FORM = {
  strCustomerName: '',
  strCustomerMobile: '',
  strCustomerIDCardNo: '',
  strCustomerAddress: '',
  strPlateNo: '',
  strTradeMarkCode: 'HYUNDAI',
  strModelCode: 'TUCSON',
  strAppDateTime: '2026-10-15 09:30:00',
  strAppTime: '09:30',
  strCusRequest: '',
  strCVDVCode: 'CVDV01',
  strDealerCode: 'HTC.HN01'
};

/**
 * Trang quản lý lịch hẹn dịch vụ: tạo mới, xác nhận ('1' -> '2'), sửa, hủy, xóa và kiểm tra ServiceApp_Get.
 * @param {object} props
 * @param {object} props.pickers Danh mục chọn nhanh đại lý, dòng xe, khách hàng, CVDV
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
export default function AppointmentsPage({ pickers, globalSearch }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingAppNo, setEditingAppNo] = useState('');
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);

  // Popup picker & detail modals
  const [pickerType, setPickerType] = useState('');
  const [detailRow, setDetailRow] = useState(null);

  // 1:1 ServiceApp_Get (AppStatus='2' only) verification panel
  const [showV1Panel, setShowV1Panel] = useState(false);
  const [v1From, setV1From] = useState('2026-01-01 00:00:00');
  const [v1To, setV1To] = useState('2026-12-31 23:59:59');
  const [v1Count, setV1Count] = useState(0);
  const [v1Result, setV1Result] = useState(null);

  const loadList = async () => {
    try {
      const q = localSearch.trim() || globalSearch.trim();
      const res = await apiGet(`/api/AppointmentService/ServiceApps?q=${encodeURIComponent(q)}&status=${encodeURIComponent(statusFilter)}`);
      setItems(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadList(); }, [statusFilter, globalSearch]);

  const submitForm = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFlash(null);
    try {
      if (editingAppNo) {
        await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(editingAppNo)}`, form);
        setFlash({ ok: true, msg: `Đã cập nhật lịch hẹn ${editingAppNo}` });
        setEditingAppNo('');
        setForm(EMPTY_FORM);
      } else {
        const res = await callGateway('/api/AppointmentService/CreateServiceApp', form);
        if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
        const appNo = res.CreateServiceApp?.AppNo;
        setFlash({ ok: true, msg: `Tạo thành công lịch hẹn ${appNo} (AppStatus='1' chờ xác nhận)` });
        setForm(EMPTY_FORM);
      }
      await loadList();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const confirmApp = async (appNo) => {
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/confirm`);
      setFlash({ ok: true, msg: `Đã xác nhận lịch hẹn ${appNo} (AppStatus → '2')` });
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const cancelApp = async (appNo) => {
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/cancel`);
      setFlash({ ok: true, msg: `Đã hủy lịch hẹn ${appNo} (AppStatus → '0')` });
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const removeApp = async (appNo) => {
    try {
      await apiDelete(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}`);
      setFlash({ ok: true, msg: `Đã xóa lịch hẹn ${appNo}` });
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const openDetail = async (appNo) => {
    try {
      const row = await apiGet(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}`);
      setDetailRow(row);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const startEdit = (row) => {
    setEditingAppNo(row.AppNo);
    setForm({
      strCustomerName: row.CustomerName || '',
      strCustomerMobile: row.CustomerMobile || '',
      strCustomerIDCardNo: row.CustomerIDCardNo || '',
      strCustomerAddress: row.CustomerAddress || '',
      strPlateNo: row.PlateNo || '',
      strTradeMarkCode: row.TradeMarkCode || 'HYUNDAI',
      strModelCode: row.ModelCode || '',
      strAppDateTime: row.AppDateTime || '',
      strAppTime: row.AppTime || '',
      strCusRequest: row.CusRequest || '',
      strCVDVCode: row.CVDVCode || '',
      strDealerCode: row.DealerCode || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runV1Get = async () => {
    try {
      const res = await callGateway('/api/AppointmentService/ServiceApp_Get', {
        FromDate: v1From, ToDate: v1To, Count: Number(v1Count || 0)
      });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setV1Result(res.Customers);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const statusBadge = (st) => {
    if (st === '2') return <span className="badge ok">2 · Đã xác nhận</span>;
    if (st === '1') return <span className="badge warn">1 · Chờ xác nhận</span>;
    return <span className="badge err">0 · Đã hủy</span>;
  };

  const pickerConfig = useMemo(() => {
    if (pickerType === 'customer') {
      return {
        title: 'Chọn Khách hàng & Xe có sẵn',
        rows: pickers?.customers || [],
        columns: [
          { key: 'CustomerCode', label: 'Mã KH' },
          { key: 'CustomerName', label: 'Tên khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Model' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        onPick: (r) => setForm(f => ({
          ...f,
          strCustomerName: r.CustomerName || f.strCustomerName,
          strCustomerMobile: r.CustomerMobile || f.strCustomerMobile,
          strCustomerIDCardNo: r.CustomerIDCardNo || f.strCustomerIDCardNo,
          strCustomerAddress: r.CustomerAddress || f.strCustomerAddress,
          strPlateNo: r.PlateNo || f.strPlateNo,
          strTradeMarkCode: r.TradeMarkCode || 'HYUNDAI',
          strModelCode: r.ModelCode || f.strModelCode,
          strDealerCode: r.DealerCode || f.strDealerCode
        }))
      };
    }
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý Hyundai (DealerCode)',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' },
          { key: 'ProvinceName', label: 'Tỉnh/TP' }
        ],
        onPick: (r) => setForm(f => ({ ...f, strDealerCode: r.DealerCode }))
      };
    }
    if (pickerType === 'model') {
      return {
        title: 'Chọn Dòng xe Hyundai (ModelCode)',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'ModelName', label: 'Tên dòng xe' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        onPick: (r) => setForm(f => ({ ...f, strModelCode: r.ModelCode }))
      };
    }
    if (pickerType === 'cvdv') {
      return {
        title: 'Chọn Cố vấn dịch vụ (CVDVCode)',
        rows: pickers?.cvdvs || [],
        columns: [
          { key: 'CVDVCode', label: 'Mã CVDV' },
          { key: 'CVDVName', label: 'Tên CVDV' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'Specialty', label: 'Chuyên môn' }
        ],
        onPick: (r) => setForm(f => ({ ...f, strCVDVCode: r.CVDVCode }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Đặt hẹn dịch vụ — port 1:1 AppointmentServiceController.cs — Ser_App</h1>
          <div className="provenance">CreateServiceApp (12 trường input, AppStatus='1') · ServiceApp_Get (AppStatus='2') · Xác nhận / Sửa / Hủy / Xóa</div>
        </div>
        <button type="button" className="ghost" onClick={() => setShowV1Panel(v => !v)}>
          {showV1Panel ? 'Ẩn API 1:1 ServiceApp_Get' : 'Kiểm tra API 1:1 ServiceApp_Get'}
        </button>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <form className="card" id="app-form" onSubmit={submitForm}>
        <h2>
          <span>{editingAppNo ? `Cập nhật phiếu hẹn ${editingAppNo}` : '1. Tạo lịch hẹn dịch vụ mới (CreateServiceApp)'}</span>
          <div className="toolbar-group">
            <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>
              🔍 Chọn nhanh Khách hàng / Xe
            </button>
            {editingAppNo && (
              <button type="button" className="ghost sm" onClick={() => { setEditingAppNo(''); setForm(EMPTY_FORM); }}>
                Hủy sửa
              </button>
            )}
          </div>
        </h2>

        <div className="form-grid">
          <div className="field">
            <label>Tên khách hàng (strCustomerName) *</label>
            <input required value={form.strCustomerName} onChange={e => setForm({ ...form, strCustomerName: e.target.value })} placeholder="VD: Phạm Văn Hùng" />
          </div>
          <div className="field">
            <label>Số điện thoại (strCustomerMobile) *</label>
            <input required value={form.strCustomerMobile} onChange={e => setForm({ ...form, strCustomerMobile: e.target.value })} placeholder="VD: 0911223344" />
          </div>
          <div className="field">
            <label>CMND/CCCD (strCustomerIDCardNo)</label>
            <input value={form.strCustomerIDCardNo} onChange={e => setForm({ ...form, strCustomerIDCardNo: e.target.value })} placeholder="VD: 001089004455" />
          </div>
          <div className="field">
            <label>Địa chỉ (strCustomerAddress) *</label>
            <input required value={form.strCustomerAddress} onChange={e => setForm({ ...form, strCustomerAddress: e.target.value })} placeholder="VD: 25 Lê Văn Lương, Hà Nội" />
          </div>
          <div className="field">
            <label>Biển số xe (strPlateNo) *</label>
            <input required value={form.strPlateNo} onChange={e => setForm({ ...form, strPlateNo: e.target.value })} placeholder="VD: 30K-888.99" />
          </div>
          <div className="field">
            <label>Hiệu xe (strTradeMarkCode) *</label>
            <input required value={form.strTradeMarkCode} onChange={e => setForm({ ...form, strTradeMarkCode: e.target.value })} />
          </div>
          <div className="field">
            <label>Model xe (strModelCode)</label>
            <div className="field-row">
              <input value={form.strModelCode} onChange={e => setForm({ ...form, strModelCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Mã đại lý (strDealerCode) *</label>
            <div className="field-row">
              <input required value={form.strDealerCode} onChange={e => setForm({ ...form, strDealerCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Ngày giờ hẹn (strAppDateTime) *</label>
            <input required value={form.strAppDateTime} onChange={e => setForm({ ...form, strAppDateTime: e.target.value })} />
          </div>
          <div className="field">
            <label>Khung giờ hẹn (strAppTime) *</label>
            <input required value={form.strAppTime} onChange={e => setForm({ ...form, strAppTime: e.target.value })} placeholder="09:30" />
          </div>
          <div className="field">
            <label>Mã CVDV (strCVDVCode)</label>
            <div className="field-row">
              <input value={form.strCVDVCode} onChange={e => setForm({ ...form, strCVDVCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('cvdv')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Yêu cầu dịch vụ (strCusRequest) *</label>
            <input required value={form.strCusRequest} onChange={e => setForm({ ...form, strCusRequest: e.target.value })} placeholder="VD: Bảo dưỡng định kỳ 20.000 km" />
          </div>
        </div>

        <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
          <button type="submit" disabled={busy}>
            {busy ? 'Đang xử lý...' : editingAppNo ? 'Lưu cập nhật lịch hẹn' : '+ Tạo lịch hẹn (CreateServiceApp)'}
          </button>
        </div>
      </form>

      {showV1Panel && (
        <div className="card">
          <h2>Kiểm tra hợp đồng 1:1 — POST /api/AppointmentService/ServiceApp_Get (chỉ trả AppStatus='2')</h2>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="field"><label>FromDate</label><input value={v1From} onChange={e => setV1From(e.target.value)} /></div>
            <div className="field"><label>ToDate</label><input value={v1To} onChange={e => setV1To(e.target.value)} /></div>
            <div className="field"><label>Count (0 = Max)</label><input type="number" value={v1Count} onChange={e => setV1Count(e.target.value)} /></div>
          </div>
          <button type="button" className="secondary" onClick={runV1Get}>Gọi ServiceApp_Get</button>
          {v1Result && (
            <div style={{ marginTop: 10 }}>
              <div className="badge ok" style={{ marginBottom: 8 }}>ItemCount (sau cắt trang): {v1Result.ItemCount}</div>
              <DataTable
                rows={v1Result.Items || []}
                pageSize={5}
                columns={[
                  { key: 'AppNo', label: 'AppNo' },
                  { key: 'CustomerName', label: 'Khách hàng' },
                  { key: 'PlateNo', label: 'Biển số' },
                  { key: 'ModelCode', label: 'Model' },
                  { key: 'AppDateTime', label: 'Ngày hẹn' },
                  { key: 'DealerCode', label: 'Đại lý' },
                  { key: 'CVDVName', label: 'CVDV' },
                  { key: 'LogLUDTime', label: 'Cập nhật' }
                ]}
              />
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2>2. Danh sách lịch hẹn dịch vụ ({items.length} phiếu)</h2>
        <div className="toolbar">
          <div className="tabs" style={{ marginBottom: 0 }}>
            {[
              { val: '', label: 'Tất cả' },
              { val: '1', label: '1 · Chờ xác nhận' },
              { val: '2', label: '2 · Đã xác nhận' },
              { val: '0', label: '0 · Đã hủy' }
            ].map(t => (
              <button
                key={t.val}
                type="button"
                className={`tab ${statusFilter === t.val ? 'active' : ''}`}
                onClick={() => setStatusFilter(t.val)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="toolbar-group">
            <input
              placeholder="Tìm số phiếu, tên KH, SĐT, biển số..."
              value={localSearch}
              onChange={e => setLocalSearch(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && loadList()}
              style={{ minWidth: 230 }}
            />
            <button type="button" className="ghost" onClick={loadList}>Lọc</button>
          </div>
        </div>

        <DataTable
          rows={items}
          pageSize={8}
          columns={[
            { key: 'AppNo', label: 'Số phiếu (AppNo)', render: r => <b>{r.AppNo}</b> },
            { key: 'AppStatus', label: 'Trạng thái', render: r => statusBadge(r.AppStatus) },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelCode', label: 'Model' },
            { key: 'AppDateTime', label: 'Ngày hẹn' },
            { key: 'AppTime', label: 'Giờ' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'CusRequest', label: 'Yêu cầu' }
          ]}
          renderActions={r => (
            <div className="toolbar-group">
              {r.AppStatus === '1' && (
                <button type="button" className="ok sm" onClick={() => confirmApp(r.AppNo)}>Xác nhận</button>
              )}
              <button type="button" className="ghost sm" onClick={() => openDetail(r.AppNo)}>Chi tiết</button>
              <button type="button" className="ghost sm" onClick={() => startEdit(r)}>Sửa</button>
              {r.AppStatus !== '0' && (
                <button type="button" className="ghost sm" onClick={() => cancelApp(r.AppNo)}>Hủy</button>
              )}
              <button type="button" className="danger sm" onClick={() => removeApp(r.AppNo)}>Xóa</button>
            </div>
          )}
        />
      </div>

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

      {detailRow && (
        <div className="modal-bg" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && setDetailRow(null)}>
          <div className="modal">
            <div className="modal-head">
              <h3>Chi tiết lịch hẹn {detailRow.AppNo}</h3>
              <button type="button" className="ghost sm" onClick={() => setDetailRow(null)}>Đóng</button>
            </div>
            <div className="modal-body">
              <div className="detail-grid">
                {Object.entries(detailRow).map(([k, v]) => (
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
