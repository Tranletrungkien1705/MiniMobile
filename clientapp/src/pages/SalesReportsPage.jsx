/**
 * @fileoverview Màn hình Quản lý Hợp đồng Bán xe & Báo cáo Vận hành DMS/Loyalty.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import PickerModal from '../components/PickerModal';

const REPORT_ENDPOINTS = [
  { key: 'GetCustomersBoughtCar', label: '1. KH mua xe', wrap: 'Customers', mode: 'range' },
  { key: 'GetCustomersUsedService', label: '2. KH làm dịch vụ', wrap: 'Ser_Customer', mode: 'range' },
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
 * Trang quản lý hợp đồng bán xe và tra cứu 14 báo cáo DMS/Loyalty.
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
  const [drawerItem, setDrawerItem] = useState(null); // { kind: 'deal'|'report', data }
  const [flash, setFlash] = useState(null);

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
      if (drawerItem?.kind === 'deal' && drawerItem.data?.Id === id) setDrawerItem(null);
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
        title: 'Chọn Dòng xe bán',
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
        title: 'Chọn Đại lý bán xe',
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
    return Object.keys(repRows[0]).slice(0, 8).map(k => ({ key: k, label: k }));
  }, [repRows]);

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;

    if (kind === 'deal') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.DealNo}
          title={data.CustomerName || 'Hợp đồng bán xe'}
          subtitle={`${data.ModelName || data.ModelCode || 'Hyundai'} · ${data.PlateNo || 'Chưa bấm biển'} · ${data.DealerCode || ''}`}
          badges={[
            { label: 'Đã bàn giao', tone: 'ok' },
            { label: data.TradeMarkCode || 'HYUNDAI', tone: 'primary' }
          ]}
          sections={[
            {
              title: 'Thông tin Khách hàng',
              items: [
                { label: 'Mã khách hàng', value: data.CustomerCode, mono: true },
                { label: 'Họ tên khách hàng', value: data.CustomerName },
                { label: 'Số điện thoại', value: data.CustomerMobile, mono: true },
                { label: 'CMND/CCCD', value: data.CustomerIDCardNo, mono: true },
                { label: 'Địa chỉ', value: data.CustomerAddress, full: true }
              ]
            },
            {
              title: 'Thông tin Xe & Hợp đồng',
              items: [
                { label: 'Số hợp đồng', value: data.DealNo, mono: true },
                { label: 'Ngày hợp đồng', value: data.DealDate, mono: true },
                { label: 'Dòng xe', value: `${data.ModelName || ''} (${data.ModelCode || ''})`.trim() },
                { label: 'Biển số', value: data.PlateNo, mono: true },
                { label: 'Số khung (VIN)', value: data.VIN, mono: true },
                { label: 'Đại lý bán xe', value: data.DealerCode, mono: true }
              ]
            }
          ]}
          actions={
            <>
              <button
                type="button"
                className="btn secondary sm"
                onClick={() => {
                  setEditingId(data.Id);
                  setDealForm(data);
                  setDrawerItem(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Sửa hợp đồng
              </button>
              <button type="button" className="btn danger sm" onClick={() => deleteDeal(data.Id)}>
                Xóa hợp đồng
              </button>
            </>
          }
        />
      );
    }

    const entries = Object.entries(data || {});
    return (
      <DetailDrawer
        open
        onClose={() => setDrawerItem(null)}
        code={data.AppNo || data.RONo || data.CardNo || data.MemberNo || data.ProgramCode || data.DealNo || 'Báo cáo'}
        title={data.CustomerName || data.MemberName || data.ProgramName || data.CardTypeName || selectedEp.label}
        subtitle={`Chi tiết bản ghi từ ${selectedEp.label}`}
        badges={[{ label: selectedEp.label, tone: 'primary' }]}
        sections={[
          {
            title: 'Thông tin bản ghi báo cáo',
            items: entries.map(([k, v]) => ({
              label: k,
              value: v !== null && v !== undefined && v !== '' ? (Array.isArray(v) ? `${v.length} mục` : String(v)) : '—',
              mono: typeof v === 'number' || /Code|No|ID|VIN|Date|Time|Amount|Price|Point/i.test(k)
            }))
          }
        ]}
      />
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Hợp đồng Bán xe &amp; Báo cáo Điều hành</h1>
          <div className="provenance">Quản lý hợp đồng giao xe khách hàng và bộ 14 báo cáo điều hành DMS &amp; Loyalty</div>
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
          1. Hợp đồng bán xe ({deals.length})
        </button>
        <button type="button" className={`tab ${tab === 'reports14' ? 'active' : ''}`} onClick={() => setTab('reports14')}>
          2. 14 Báo cáo DMS &amp; Loyalty
        </button>
      </div>

      {tab === 'deals' && (
        <>
          <form className="card" onSubmit={submitDeal}>
            <h2>
              <span>{editingId ? `Cập nhật hợp đồng #${editingId}` : 'Ghi nhận Hợp đồng bán xe mới'}</span>
              {editingId && <button type="button" className="ghost sm" onClick={() => { setEditingId(null); setDealForm(EMPTY_DEAL); }}>Hủy sửa</button>}
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={dealForm.CustomerName} onChange={e => setDealForm({ ...dealForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>Số điện thoại</label><input value={dealForm.CustomerMobile} onChange={e => setDealForm({ ...dealForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>CMND/CCCD</label><input value={dealForm.CustomerIDCardNo} onChange={e => setDealForm({ ...dealForm, CustomerIDCardNo: e.target.value })} /></div>
              <div className="field"><label>Địa chỉ</label><input value={dealForm.CustomerAddress} onChange={e => setDealForm({ ...dealForm, CustomerAddress: e.target.value })} /></div>
              <div className="field"><label>Biển số</label><input value={dealForm.PlateNo} onChange={e => setDealForm({ ...dealForm, PlateNo: e.target.value })} /></div>
              <div className="field"><label>Số khung (VIN)</label><input value={dealForm.VIN} onChange={e => setDealForm({ ...dealForm, VIN: e.target.value })} /></div>
              <div className="field">
                <label>Dòng xe *</label>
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
              <button type="submit">{editingId ? 'Lưu cập nhật HĐ' : '+ Lưu Hợp đồng bán xe'}</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Hợp đồng bán xe ({deals.length})</h2>
            <DataTable
              rows={deals}
              pageSize={8}
              onRowClick={r => setDrawerItem({ kind: 'deal', data: r })}
              columns={[
                { key: 'DealNo', label: 'Số HĐ', render: r => <b className="mono">{r.DealNo}</b> },
                { key: 'CustomerCode', label: 'Mã KH', render: r => <span className="mono">{r.CustomerCode}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo || '—'}</span> },
                { key: 'VIN', label: 'VIN', render: r => <span className="mono">{r.VIN || '—'}</span> },
                { key: 'ModelName', label: 'Dòng xe' },
                { key: 'DealDate', label: 'Ngày bán', render: r => <span className="tnum">{r.DealDate}</span> },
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
          <h2>Báo cáo Tổng hợp ({selectedEp.label} · {repCount} bản ghi)</h2>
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
            <div className="field"><label>{selectedEp.mode === 'singleDate' ? 'Ngày tra cứu' : 'Từ ngày'}</label><input value={fromDate} onChange={e => setFromDate(e.target.value)} /></div>
            {selectedEp.mode !== 'singleDate' && (
              <div className="field"><label>Đến ngày</label><input value={toDate} onChange={e => setToDate(e.target.value)} /></div>
            )}
            {selectedEp.mode !== 'noCount' && (
              <div className="field"><label>Số dòng tối đa (0 = tất cả)</label><input type="number" value={count} onChange={e => setCount(e.target.value)} /></div>
            )}
            {selectedEp.mode === 'member' && (
              <div className="field"><label>Mã hội viên</label><input value={memberNo} onChange={e => setMemberNo(e.target.value)} placeholder="VD: MEM20260001" /></div>
            )}
          </div>
          <div className="toolbar">
            <button type="button" onClick={() => runReport(selectedEp)}>Xem báo cáo {selectedEp.label}</button>
            <span className="badge ok">Tổng bản ghi: {repCount}</span>
          </div>
          <DataTable
            rows={repRows}
            columns={dynamicCols}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: 'report', data: r })}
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
