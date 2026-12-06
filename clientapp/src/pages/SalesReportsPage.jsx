/**
 * @fileoverview Màn hình Quản lý Hợp đồng mua xe (Dls_DealCustomer) & 14 API Báo cáo DMS/Loyalty (HTCReportController).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import PickerModal from '../components/PickerModal';

const REPORT_ENDPOINTS = [
  { key: 'GetCustomersBoughtCar', label: '1. KH mua xe', wrap: 'Customers', mode: 'range' },
  { key: 'GetCustomersUsedService', label: '2. KH làm DV', wrap: 'Ser_Customer', mode: 'range' },
  { key: 'GetServiceReminders', label: '3. Nhắc bảo dưỡng', wrap: 'ServiceReminders', mode: 'singleDate' },
  { key: 'GetMembershipCards', label: '4. Thẻ hội viên', wrap: 'MembershipCards', mode: 'range' },
  { key: 'GetMembershipRanks', label: '5. Hạng thẻ', wrap: 'MstCardType', mode: 'noCount' },
  { key: 'GetPointsHistory', label: '6. Lịch sử điểm', wrap: 'PointsHistory', mode: 'range' },
  { key: 'GetUsedBenefitsHistory', label: '7. Lịch sử ưu đãi', wrap: 'UsedBenefitsHistory', mode: 'range' },
  { key: 'GetBenefits', label: '8. Chính sách ưu đãi', wrap: 'Benefits', mode: 'range' },
  { key: 'GetSerRoService', label: '9. Trạng thái RO', wrap: 'SerRoService', mode: 'range' },
  { key: 'GetUpgradeCardConditions', label: '10. ĐK nâng hạng', wrap: 'MembershipMembers', mode: 'member' },
  { key: 'GetMemberDiscountTransactions', label: '11. GD chiết khấu', wrap: 'MemberDiscountTransactions', mode: 'member' },
  { key: 'GetMstRankPolicy', label: '12. Chính sách hạng', wrap: 'MstRankPolicy', mode: 'range' },
  { key: 'GetExpirationPoints', label: '13. Điểm sắp hết hạn', wrap: 'ExpirationPoints', mode: 'range' },
  { key: 'GetCardRankExpect', label: '14. Dự báo hạng thẻ', wrap: 'CardRankExpect', mode: 'range' }
];

const EMPTY_DEAL = {
  CustomerName: '',
  CustomerMobile: '',
  CustomerIDCardNo: '',
  CustomerAddress: '',
  PlateNo: '',
  VIN: '',
  ModelCode: 'TUCSON',
  ModelName: 'Hyundai Tucson 2.0 Đặc biệt',
  DealerCode: 'HTC.HN01',
  DealDate: '2026-10-01'
};

/**
 * Trang quản lý hợp đồng bán xe và bộ chạy kiểm thử 14/14 endpoint HTCReportController.
 * @param {object} props
 * @param {object} props.pickers Danh mục dòng xe và đại lý
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
export default function SalesReportsPage({ pickers, globalSearch, activeTab, onTabChange }) {
  const [tab, setLocalTab] = useState(activeTab || 'deals');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [deals, setDeals] = useState([]);
  const [dealForm, setDealForm] = useState(EMPTY_DEAL);
  const [editingId, setEditingId] = useState(null);
  const [pickerType, setPickerType] = useState('');
  const [flash, setFlash] = useState(null);

  // 14 Endpoint runner
  const [selectedEp, setSelectedEp] = useState(REPORT_ENDPOINTS[0]);
  const [fromDate, setFromDate] = useState('2026-01-01 00:00:00');
  const [toDate, setToDate] = useState('2026-12-31 23:59:59');
  const [count, setCount] = useState(0);
  const [memberNo, setMemberNo] = useState('');
  const [repRows, setRepRows] = useState([]);
  const [repCount, setRepCount] = useState(0);

  const loadDeals = async () => {
    try {
      const res = await apiGet(`/api/ops/deals?q=${encodeURIComponent(globalSearch || '')}`);
      setDeals(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadDeals(); }, [globalSearch]);

  const submitDeal = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiPut(`/api/ops/deals/${editingId}`, dealForm);
        setFlash({ ok: true, msg: `Đã cập nhật hợp đồng #${editingId}` });
        setEditingId(null);
      } else {
        const res = await apiPost('/api/ops/deals', dealForm);
        setFlash({ ok: true, msg: `Đã tạo hợp đồng bán xe ${res.item?.DealNo}` });
      }
      setDealForm(EMPTY_DEAL);
      await loadDeals();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const deleteDeal = async (id) => {
    try {
      await apiDelete(`/api/ops/deals/${id}`);
      setFlash({ ok: true, msg: `Đã xóa hợp đồng #${id}` });
      await loadDeals();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const runReport = async (ep = selectedEp) => {
    try {
      const body = {};
      if (ep.mode === 'singleDate') {
        body.Date = fromDate;
        body.Count = Number(count || 0);
      } else if (ep.mode === 'noCount') {
        body.FromDate = fromDate;
        body.ToDate = toDate;
      } else {
        body.FromDate = fromDate;
        body.ToDate = toDate;
        body.Count = Number(count || 0);
        if (ep.mode === 'member') body.MemberNo = memberNo;
      }
      const res = await callGateway(`/api/HTCReport/${ep.key}`, body);
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      const box = res[ep.wrap] || {};
      setRepCount(box.ItemCount ?? 0);
      setRepRows(box.Items || []);
      setFlash({ ok: true, msg: `${ep.key}: Message=0 | ItemCount=${box.ItemCount ?? 0}` });
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => {
    if (tab === 'reports14') runReport(selectedEp);
  }, [tab, selectedEp]);

  const pickerConfig = useMemo(() => {
    if (pickerType === 'model') {
      return {
        title: 'Chọn Dòng xe bán (ModelCode)',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'ModelName', label: 'Tên dòng xe' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        onPick: r => setDealForm(f => ({ ...f, ModelCode: r.ModelCode, ModelName: r.ModelName }))
      };
    }
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý bán xe (DealerCode)',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' }
        ],
        onPick: r => setDealForm(f => ({ ...f, DealerCode: r.DealerCode }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  const dynamicCols = useMemo(() => {
    if (!repRows.length) return [];
    return Object.keys(repRows[0]).map(k => ({ key: k, label: k }));
  }, [repRows]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Bán hàng &amp; 14 Báo cáo DMS/Loyalty — port 1:1 HTCReportController.cs — Dls_DealCustomer</h1>
          <div className="provenance">Quản lý hợp đồng bán xe (Dls_DealCustomer) · Bộ tra cứu 14/14 actions POST /api/HTCReport/*</div>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'deals' ? 'active' : ''}`} onClick={() => setTab('deals')}>
          1. Khách hàng mua xe (Dls_DealCustomer CRUD)
        </button>
        <button type="button" className={`tab ${tab === 'reports14' ? 'active' : ''}`} onClick={() => setTab('reports14')}>
          2. 14 Báo cáo DMS/Loyalty (HTCReportController)
        </button>
      </div>

      {tab === 'deals' && (
        <>
          <form className="card" onSubmit={submitDeal}>
            <h2>
              <span>{editingId ? `Sửa hợp đồng #${editingId}` : 'Ghi nhận Khách hàng mua xe mới (Dls_DealCustomer)'}</span>
              {editingId && <button type="button" className="ghost sm" onClick={() => { setEditingId(null); setDealForm(EMPTY_DEAL); }}>Hủy sửa</button>}
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={dealForm.CustomerName} onChange={e => setDealForm({ ...dealForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>SĐT</label><input value={dealForm.CustomerMobile} onChange={e => setDealForm({ ...dealForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>CMND/CCCD</label><input value={dealForm.CustomerIDCardNo} onChange={e => setDealForm({ ...dealForm, CustomerIDCardNo: e.target.value })} /></div>
              <div className="field"><label>Địa chỉ</label><input value={dealForm.CustomerAddress} onChange={e => setDealForm({ ...dealForm, CustomerAddress: e.target.value })} /></div>
              <div className="field"><label>Biển số</label><input value={dealForm.PlateNo} onChange={e => setDealForm({ ...dealForm, PlateNo: e.target.value })} /></div>
              <div className="field"><label>VIN</label><input value={dealForm.VIN} onChange={e => setDealForm({ ...dealForm, VIN: e.target.value })} /></div>
              <div className="field">
                <label>Model xe *</label>
                <div className="field-row">
                  <input required value={dealForm.ModelCode} onChange={e => setDealForm({ ...dealForm, ModelCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
                </div>
              </div>
              <div className="field">
                <label>Đại lý bán xe</label>
                <div className="field-row">
                  <input value={dealForm.DealerCode} onChange={e => setDealForm({ ...dealForm, DealerCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
                </div>
              </div>
              <div className="field"><label>Ngày giao dịch</label><input value={dealForm.DealDate} onChange={e => setDealForm({ ...dealForm, DealDate: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit">{editingId ? 'Lưu cập nhật HĐ' : '+ Lưu Hợp đồng mua xe'}</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Khách hàng mua xe ({deals.length})</h2>
            <DataTable
              rows={deals}
              pageSize={8}
              columns={[
                { key: 'DealNo', label: 'Số HĐ', render: r => <b>{r.DealNo}</b> },
                { key: 'CustomerCode', label: 'Mã KH' },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'CustomerMobile', label: 'SĐT' },
                { key: 'PlateNo', label: 'Biển số' },
                { key: 'VIN', label: 'VIN' },
                { key: 'ModelName', label: 'Dòng xe' },
                { key: 'DealDate', label: 'Ngày bán' },
                { key: 'DealerCode', label: 'Đại lý' }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  <button type="button" className="ghost sm" onClick={() => { setEditingId(r.Id); setDealForm(r); }}>Sửa</button>
                  <button type="button" className="danger sm" onClick={() => deleteDeal(r.Id)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'reports14' && (
        <div className="card">
          <h2>14 Endpoints POST /api/HTCReport/* (ItemCount={repCount})</h2>
          <div className="tabs">
            {REPORT_ENDPOINTS.map(ep => (
              <button
                key={ep.key}
                type="button"
                className={`tab ${selectedEp.key === ep.key ? 'active' : ''}`}
                onClick={() => {
                  if (ep.mode === 'singleDate') setFromDate('2026-09-29 23:59:59');
                  else if (fromDate === '2026-09-29 23:59:59') setFromDate('2026-01-01 00:00:00');
                  setSelectedEp(ep);
                }}
              >
                {ep.label}
              </button>
            ))}
          </div>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field"><label>{selectedEp.mode === 'singleDate' ? 'Date' : 'FromDate'}</label><input value={fromDate} onChange={e => setFromDate(e.target.value)} /></div>
            {selectedEp.mode !== 'singleDate' && (
              <div className="field"><label>ToDate</label><input value={toDate} onChange={e => setToDate(e.target.value)} /></div>
            )}
            {selectedEp.mode !== 'noCount' && (
              <div className="field"><label>Count (0 = Max)</label><input type="number" value={count} onChange={e => setCount(e.target.value)} /></div>
            )}
            {selectedEp.mode === 'member' && (
              <div className="field"><label>MemberNo</label><input value={memberNo} onChange={e => setMemberNo(e.target.value)} placeholder="VD: MEM20260001" /></div>
            )}
          </div>
          <div className="toolbar">
            <button type="button" onClick={() => runReport(selectedEp)}>Chạy /api/HTCReport/{selectedEp.key}</button>
            <span className="badge ok">ItemCount: {repCount} · Rows: {repRows.length}</span>
          </div>
          <DataTable rows={repRows} columns={dynamicCols} pageSize={8} />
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
    </div>
  );
}
