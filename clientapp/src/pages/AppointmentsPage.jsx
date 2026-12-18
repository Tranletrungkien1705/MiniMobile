/**
 * @fileoverview Màn hình Quản lý Đặt hẹn Dịch vụ cho Hyundai Me · Mobile Ops.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, exportTable, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';
import { useVinaPageExport } from '../vinacore-ui/index.js';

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

function getAppStepIdx(st) {
  if (st === '2') return 1;
  if (st === '0' || st === '3') return 2;
  return 0;
}

/**
 * Trang quản lý lịch hẹn dịch vụ: tạo mới, xem chi tiết trên Drawer, xác nhận, sửa, hủy, xóa và tra cứu lịch đã duyệt.
 * @param {object} props
 * @param {object} props.pickers Danh mục chọn nhanh đại lý, dòng xe, khách hàng, cố vấn
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ thanh tìm kiếm chung
 * @returns {JSX.Element}
 */
export default function AppointmentsPage({ pickers, globalSearch, onNavigate }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingAppNo, setEditingAppNo] = useState('');
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [pickerType, setPickerType] = useState('');
  const [detailRow, setDetailRow] = useState(null);

  // Tra cứu lịch hẹn đã xác nhận theo khoảng thời gian
  const [showConfirmedPanel, setShowConfirmedPanel] = useState(false);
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

  useVinaPageExport({
    title: 'Đặt hẹn Dịch vụ Khách hàng',
    onExportExcel: () => exportTable('xlsx', {
      title: 'Danh sách Lịch hẹn Dịch vụ Khách hàng',
      subtitle: `Tổng ${items.length} lịch hẹn`,
      fileName: 'dat-hen-dich-vu-minimobile',
      columns: [
        { key: 'AppNo', label: 'Số phiếu' },
        { key: 'AppStatusLabel', label: 'Trạng thái' },
        { key: 'CustomerName', label: 'Khách hàng' },
        { key: 'CustomerMobile', label: 'SĐT' },
        { key: 'PlateNo', label: 'Biển số' },
        { key: 'ModelCode', label: 'Dòng xe' },
        { key: 'AppDateTime', label: 'Ngày hẹn' },
        { key: 'AppTime', label: 'Giờ' },
        { key: 'DealerCode', label: 'Đại lý' },
        { key: 'CusRequest', label: 'Yêu cầu dịch vụ' }
      ],
      rows: items.map(r => ({
        ...r,
        AppStatusLabel: r.AppStatus === '3' ? 'Đã vào RO' : r.AppStatus === '2' ? 'Đã xác nhận' : r.AppStatus === '1' ? 'Chờ xác nhận' : 'Đã hủy'
      }))
    }),
    onExportPdf: () => exportTable('pdf', {
      title: 'DANH SÁCH ĐẶT HẸN DỊCH VỤ KHÁCH HÀNG',
      subtitle: `Tổng ${items.length} phiếu hẹn`,
      fileName: 'dat-hen-dich-vu-minimobile',
      columns: [
        { key: 'AppNo', label: 'Số phiếu' },
        { key: 'CustomerName', label: 'Khách hàng' },
        { key: 'PlateNo', label: 'Biển số' },
        { key: 'ModelCode', label: 'Dòng xe' },
        { key: 'AppDateTime', label: 'Ngày hẹn' },
        { key: 'DealerCode', label: 'Đại lý' },
        { key: 'AppStatusLabel', label: 'Trạng thái' }
      ],
      rows: items.map(r => ({
        ...r,
        AppStatusLabel: r.AppStatus === '3' ? 'Đã vào RO' : r.AppStatus === '2' ? 'Đã xác nhận' : r.AppStatus === '1' ? 'Chờ xác nhận' : 'Đã hủy'
      }))
    })
  }, [items]);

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
        setFlash({ ok: true, msg: `Tạo thành công lịch hẹn ${appNo} (Chờ xác nhận)` });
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
    setActionBusy(true);
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/confirm`);
      setFlash({ ok: true, msg: `Đã xác nhận lịch hẹn ${appNo}` });
      await loadList();
      if (detailRow?.AppNo === appNo) {
        setDetailRow(prev => prev ? { ...prev, AppStatus: '2' } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const cancelApp = async (appNo) => {
    setActionBusy(true);
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/cancel`);
      setFlash({ ok: true, msg: `Đã hủy lịch hẹn ${appNo}` });
      await loadList();
      if (detailRow?.AppNo === appNo) {
        setDetailRow(prev => prev ? { ...prev, AppStatus: '0' } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const removeApp = async (appNo) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}`);
      setFlash({ ok: true, msg: `Đã xóa lịch hẹn ${appNo}` });
      if (detailRow?.AppNo === appNo) setDetailRow(null);
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const convertToRo = async (app) => {
    setActionBusy(true);
    try {
      const res = await apiPost(`/api/ops/appointments/${encodeURIComponent(app.AppNo)}/convert-ro`, {});
      setFlash({ ok: true, msg: res.message || `Đã chuyển phiếu ${app.AppNo} sang Xưởng RO (${res.item?.RONo})` });
      setDetailRow(null);
      await loadList();
      onNavigate?.('garage:tracker');
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const openDetail = async (rowOrAppNo) => {
    const appNo = typeof rowOrAppNo === 'string' ? rowOrAppNo : rowOrAppNo?.AppNo;
    if (typeof rowOrAppNo === 'object' && rowOrAppNo) {
      setDetailRow(rowOrAppNo);
    }
    try {
      const row = await apiGet(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}`);
      setDetailRow(row);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const startEdit = (row) => {
    setDetailRow(null);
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

  const runConfirmedLookup = async () => {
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

  const statusBadge = (st, convertedRoNo) => {
    if (st === '3') return <span className="badge info">3 · Đã vào RO ({convertedRoNo || 'RO'})</span>;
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
          { key: 'ModelCode', label: 'Dòng xe' },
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
        title: 'Chọn Đại lý Hyundai',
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
        title: 'Chọn Dòng xe Hyundai',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã dòng xe' },
          { key: 'ModelName', label: 'Tên dòng xe' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        onPick: (r) => setForm(f => ({ ...f, strModelCode: r.ModelCode }))
      };
    }
    if (pickerType === 'cvdv') {
      return {
        title: 'Chọn Cố vấn dịch vụ (CVDV)',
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

  const currentSt = detailRow?.AppStatus || '1';
  const cvdvMatched = (pickers?.cvdvs || []).find(c => c.CVDVCode === detailRow?.CVDVCode);
  const dealerMatched = (pickers?.dealers || []).find(d => d.DealerCode === detailRow?.DealerCode);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Quản lý Đặt hẹn Dịch vụ</h1>
          <div className="provenance">Tiếp nhận lịch hẹn khách hàng · Xác nhận lịch hẹn · Phân công cố vấn dịch vụ &amp; Chuyển sang xưởng RO</div>
        </div>
        <div className="toolbar-group">
          <button type="button" className="ghost sm" onClick={() => setShowConfirmedPanel(v => !v)}>
            {showConfirmedPanel ? 'Ẩn tra cứu lịch đã xác nhận' : 'Tra cứu lịch hẹn đã xác nhận'}
          </button>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <form className="card" id="app-form" onSubmit={submitForm}>
        <h2>
          <span>{editingAppNo ? `Cập nhật phiếu hẹn ${editingAppNo}` : '1. Tạo lịch hẹn dịch vụ mới'}</span>
          <div className="toolbar-group">
            <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>
              <Icon name="search" size={14} />
              <span>Chọn nhanh Khách hàng / Xe</span>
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
            <label>Tên khách hàng *</label>
            <input required value={form.strCustomerName} onChange={e => setForm({ ...form, strCustomerName: e.target.value })} placeholder="VD: Phạm Văn Hùng" />
          </div>
          <div className="field">
            <label>Số điện thoại *</label>
            <input required value={form.strCustomerMobile} onChange={e => setForm({ ...form, strCustomerMobile: e.target.value })} placeholder="VD: 0911223344" />
          </div>
          <div className="field">
            <label>Số CCCD/CMND</label>
            <input value={form.strCustomerIDCardNo} onChange={e => setForm({ ...form, strCustomerIDCardNo: e.target.value })} placeholder="VD: 001089004455" />
          </div>
          <div className="field">
            <label>Địa chỉ *</label>
            <input required value={form.strCustomerAddress} onChange={e => setForm({ ...form, strCustomerAddress: e.target.value })} placeholder="VD: 25 Lê Văn Lương, Hà Nội" />
          </div>
          <div className="field">
            <label>Biển số xe *</label>
            <input required value={form.strPlateNo} onChange={e => setForm({ ...form, strPlateNo: e.target.value })} placeholder="VD: 30K-888.99" />
          </div>
          <div className="field">
            <label>Hiệu xe *</label>
            <input required value={form.strTradeMarkCode} onChange={e => setForm({ ...form, strTradeMarkCode: e.target.value })} />
          </div>
          <div className="field">
            <label>Dòng xe</label>
            <div className="field-row">
              <input value={form.strModelCode} onChange={e => setForm({ ...form, strModelCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Đại lý tiếp nhận *</label>
            <div className="field-row">
              <input required value={form.strDealerCode} onChange={e => setForm({ ...form, strDealerCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Ngày giờ hẹn *</label>
            <input required value={form.strAppDateTime} onChange={e => setForm({ ...form, strAppDateTime: e.target.value })} />
          </div>
          <div className="field">
            <label>Khung giờ hẹn *</label>
            <input required value={form.strAppTime} onChange={e => setForm({ ...form, strAppTime: e.target.value })} placeholder="09:30" />
          </div>
          <div className="field">
            <label>Cố vấn dịch vụ (CVDV)</label>
            <div className="field-row">
              <input value={form.strCVDVCode} onChange={e => setForm({ ...form, strCVDVCode: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('cvdv')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Yêu cầu dịch vụ *</label>
            <input required value={form.strCusRequest} onChange={e => setForm({ ...form, strCusRequest: e.target.value })} placeholder="VD: Bảo dưỡng định kỳ 20.000 km" />
          </div>
        </div>

        <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
          <button type="submit" disabled={busy}>
            {busy ? 'Đang xử lý...' : editingAppNo ? 'Lưu cập nhật lịch hẹn' : '+ Tạo lịch hẹn mới'}
          </button>
        </div>
      </form>

      {showConfirmedPanel && (
        <div className="card">
          <h2>Tra cứu Lịch hẹn đã xác nhận theo khoảng thời gian</h2>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="field"><label>Từ ngày</label><input value={v1From} onChange={e => setV1From(e.target.value)} /></div>
            <div className="field"><label>Đến ngày</label><input value={v1To} onChange={e => setV1To(e.target.value)} /></div>
            <div className="field"><label>Giới hạn bản ghi (0 = tất cả)</label><input type="number" value={v1Count} onChange={e => setV1Count(e.target.value)} /></div>
          </div>
          <button type="button" className="secondary" onClick={runConfirmedLookup}>Tra cứu danh sách đã xác nhận</button>
          {v1Result && (
            <div style={{ marginTop: 10 }}>
              <div className="badge ok" style={{ marginBottom: 8 }}>Số lượng: {v1Result.ItemCount} lịch hẹn</div>
              <DataTable
                rows={v1Result.Items || []}
                pageSize={5}
                onRowClick={openDetail}
                columns={[
                  { key: 'AppNo', label: 'Số phiếu', render: r => <b className="mono">{r.AppNo}</b> },
                  { key: 'CustomerName', label: 'Khách hàng' },
                  { key: 'PlateNo', label: 'Biển số' },
                  { key: 'ModelCode', label: 'Dòng xe' },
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
              { val: '3', label: '3 · Đã vào RO' },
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
          onRowClick={openDetail}
          columns={[
            { key: 'AppNo', label: 'Số phiếu', render: r => <b className="mono">{r.AppNo}</b> },
            { key: 'AppStatus', label: 'Trạng thái', render: r => statusBadge(r.AppStatus, r.ConvertedRONo) },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile || '—'}</span> },
            { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
            { key: 'ModelCode', label: 'Dòng xe' },
            { key: 'AppDateTime', label: 'Ngày hẹn', render: r => <span className="tnum">{r.AppDateTime}</span> },
            { key: 'AppTime', label: 'Giờ', render: r => <span className="tnum">{r.AppTime}</span> },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'CusRequest', label: 'Yêu cầu' }
          ]}
          renderActions={r => (
            <div className="toolbar-group">
              {r.AppStatus === '1' && (
                <button type="button" className="ok sm" onClick={() => confirmApp(r.AppNo)}>Xác nhận</button>
              )}
              <button type="button" className="ghost sm" onClick={() => startEdit(r)}>Sửa</button>
              {r.AppStatus !== '0' && r.AppStatus !== '3' && (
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

      <DetailDrawer
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        code={detailRow?.AppNo}
        title={detailRow?.CustomerName || 'Chi tiết lịch hẹn'}
        subtitle={`${detailRow?.PlateNo || '—'} · ${detailRow?.ModelCode || 'Hyundai'} · ${detailRow?.AppDateTime || ''}`}
        badges={detailRow ? [
          {
            label: currentSt === '3'
              ? (detailRow.ConvertedRONo ? `Đã vào RO (${detailRow.ConvertedRONo})` : 'Đã vào RO')
              : currentSt === '2' ? 'Đã xác nhận' : currentSt === '1' ? 'Chờ xác nhận' : 'Đã hủy',
            tone: currentSt === '3' ? 'primary' : currentSt === '2' ? 'ok' : currentSt === '1' ? 'warn' : 'err'
          },
          detailRow.Source ? { label: detailRow.Source, tone: 'primary' } : null
        ] : []}
        stepper={detailRow ? {
          title: 'Tiến trình xác nhận lịch hẹn',
          steps: ['1. Chờ xác nhận', '2. Đã xác nhận', currentSt === '0' ? 'Đã hủy' : currentSt === '3' ? 'Đã vào RO' : 'Hoàn tất'],
          currentIdx: getAppStepIdx(currentSt),
          canceled: currentSt === '0'
        } : null}
        sections={detailRow ? [
          {
            title: 'Thông tin khách hàng',
            items: [
              { label: 'Họ tên khách hàng', value: detailRow.CustomerName },
              { label: 'Số điện thoại', value: detailRow.CustomerMobile, mono: true },
              { label: 'CCCD/CMND', value: detailRow.CustomerIDCardNo, mono: true },
              { label: 'Mã khách hàng', value: detailRow.CustomerCode, mono: true },
              { label: 'Địa chỉ', value: detailRow.CustomerAddress, full: true }
            ]
          },
          {
            title: 'Thông tin xe & Lịch hẹn',
            items: [
              { label: 'Biển số xe', value: detailRow.PlateNo, mono: true },
              { label: 'Dòng xe / Hãng', value: `${detailRow.TradeMarkCode || 'HYUNDAI'} · ${detailRow.ModelName || detailRow.ModelCode || '—'}` },
              { label: 'Số khung (VIN)', value: detailRow.VIN, mono: true },
              { label: 'Ngày giờ hẹn', value: detailRow.AppDateTime, mono: true },
              { label: 'Khung giờ', value: detailRow.AppTime, mono: true },
              { label: 'Ngày tạo phiếu', value: detailRow.CreateDateTime, mono: true },
              { label: 'Nội dung yêu cầu', value: detailRow.CusRequest, full: true }
            ]
          },
          {
            title: 'Cố vấn & Đại lý tiếp nhận',
            items: [
              { label: 'Mã cố vấn (CVDV)', value: detailRow.CVDVCode, mono: true },
              { label: 'Tên cố vấn dịch vụ', value: cvdvMatched?.CVDVName || detailRow.CVDVName || detailRow.CVDVCode },
              { label: 'Chuyên môn cố vấn', value: cvdvMatched?.Specialty },
              { label: 'Đại lý tiếp nhận', value: dealerMatched ? `${dealerMatched.DealerName} (${detailRow.DealerCode})` : detailRow.DealerCode }
            ]
          }
        ] : []}
        actions={detailRow && (
          <>
            {currentSt === '1' && (
              <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => confirmApp(detailRow.AppNo)}>
                Xác nhận
              </button>
            )}
            {currentSt !== '0' && currentSt !== '3' && (
              <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => convertToRo(detailRow)}>
                Chuyển sang Xưởng RO
              </button>
            )}
            <button type="button" className="btn ghost sm" onClick={() => startEdit(detailRow)}>
              Sửa
            </button>
            {currentSt !== '0' && currentSt !== '3' && (
              <button type="button" className="btn warning sm" disabled={actionBusy} onClick={() => cancelApp(detailRow.AppNo)}>
                Hủy lịch
              </button>
            )}
            <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => removeApp(detailRow.AppNo)}>
              Xóa
            </button>
          </>
        )}
      />
    </div>
  );
}
