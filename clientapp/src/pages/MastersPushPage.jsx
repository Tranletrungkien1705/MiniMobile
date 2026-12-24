/**
 * @fileoverview Màn hình Phân tích Chiến dịch Push/Zalo ZNS & Danh mục Master Data (Đại lý 3S, CVDV, Hạng thẻ).
 */
import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost, exportTable, fmtNum, fmtVnd } from '../api';
import DataTable from '../components/DataTable';
import { EnterpriseBarChart } from '../components/EnterprisePrimitives';
import { useVinaPageExport } from '../vinacore-ui/index.js';

export default function MastersPushPage({ activeTab, onTabChange }) {
  const [tab, setLocalTab] = useState(activeTab || 'campaigns');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [campData, setCampData] = useState({ summary: {}, items: [] });
  const [dealers, setDealers] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [cardTypes, setCardTypes] = useState([]);
  const [provinces, setProvinces] = useState([]);
  const [services, setServices] = useState([]);
  const [parts, setParts] = useState([]);
  const [paramsList, setParamsList] = useState([]);
  const [recalls, setRecalls] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [flash, setFlash] = useState(null);
  const [q, setQ] = useState('');

  const [campForm, setCampForm] = useState({ CampaignCode: '', Title: '', Channel: 'PUSH', TargetSegment: 'DUE_MAINTENANCE', BodyPreview: '' });
  const [dealerForm, setDealerForm] = useState({ Id: 0, DealerCode: '', DealerName: '', DealerType: '3S', ProvinceName: 'Hà Nội', Phone: '', ServiceBaysCount: 12, SlotsPerHour: 4, FlagActive: '1' });
  const [advForm, setAdvForm] = useState({ Id: 0, AdvisorCode: '', FullName: '', DealerCode: 'HTC.HN01', RoleType: 'CVDV', Specialty: '', Phone: '', CertificationLevel: 'Hyundai Expert', MaxDailyAppointments: 12, FlagActive: '1' });
  const [ctForm, setCtForm] = useState({ Id: 0, CardType: '', CardTypeName: '' });
  const [provForm, setProvForm] = useState({ Id: 0, ProvinceCode: '', ProvinceName: '', RegionCode: 'NORTH', StampDutyRate: 10, RegistrationFee: 1000000, FlagActive: '1' });
  const [svForm, setSvForm] = useState({ Id: 0, SerID: '', ServiceName: '', ROType: 'BDD', ModelCode: 'ALL', StandardHours: 1.5, LaborUnitPrice: 450000, VatRate: 10, FlagActive: '1' });
  const [partForm, setPartForm] = useState({ Id: 0, PartID: '', PartName: '', PartGroup: 'Dầu nhớt', Unit: 'Cái', UnitPrice: 350000, MinStockThreshold: 10, FlagActive: '1' });
  const [paramForm, setParamForm] = useState({ ParamCode: '', ParamGroup: 'LOYALTY', ParamValue: '', Description: '', FlagActive: '1' });
  const [recallForm, setRecallForm] = useState({ Id: 0, CampaignCode: '', Title: '', ModelCode: 'SANTAFE', FixDescription: '', StartDate: '2026-10-01', FlagActive: '1' });

  const load = async () => {
    try {
      const [c, d, a, ct, pv, sv, pt, prm, rc, aud] = await Promise.all([
        apiGet('/api/ops/campaigns'),
        apiGet('/api/ops/masters/dealers'),
        apiGet('/api/ops/masters/advisors'),
        apiGet('/api/ops/masters/card-types'),
        apiGet('/api/v1/masters/provinces'),
        apiGet('/api/v1/masters/services'),
        apiGet('/api/v1/masters/parts'),
        apiGet('/api/v1/masters/params'),
        apiGet('/api/v1/masters/recalls'),
        apiGet('/api/v1/masters/audit-logs')
      ]);
      setCampData(c);
      setDealers(d.items || []);
      setAdvisors(a.items || []);
      setCardTypes(ct.items || []);
      setProvinces(pv.items || []);
      setServices(sv.items || []);
      setParts(pt.items || []);
      setParamsList(prm.items || []);
      setRecalls(rc.items || []);
      setAuditLogs(aud.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };
  useEffect(() => { load(); }, []);

  const createCampaign = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/ops/campaigns', campForm);
      setFlash({ ok: true, msg: r.message });
      setCampForm({ CampaignCode: '', Title: '', Channel: 'PUSH', TargetSegment: 'DUE_MAINTENANCE', BodyPreview: '' });
      await load();
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const dispatchCampaign = async (id) => {
    try {
      const r = await apiPost(`/api/ops/campaigns/${id}/send`, {});
      setFlash({ ok: true, msg: r.message });
      await load();
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const saveDealer = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/ops/masters/dealers', { ...dealerForm, ServiceBaysCount: Number(dealerForm.ServiceBaysCount) || 12, SlotsPerHour: Number(dealerForm.SlotsPerHour) || 4 });
      setFlash({ ok: true, msg: r.message });
      setDealerForm({ Id: 0, DealerCode: '', DealerName: '', DealerType: '3S', ProvinceName: 'Hà Nội', Phone: '', ServiceBaysCount: 12, SlotsPerHour: 4, FlagActive: '1' });
      await load();
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const saveAdvisor = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/ops/masters/advisors', { ...advForm, MaxDailyAppointments: Number(advForm.MaxDailyAppointments) || 12 });
      setFlash({ ok: true, msg: r.message });
      setAdvForm({ Id: 0, AdvisorCode: '', FullName: '', DealerCode: 'HTC.HN01', RoleType: 'CVDV', Specialty: '', Phone: '', CertificationLevel: 'Hyundai Expert', MaxDailyAppointments: 12, FlagActive: '1' });
      await load();
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const saveCardType = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/ops/masters/card-types', ctForm);
      setFlash({ ok: true, msg: r.message });
      setCtForm({ Id: 0, CardType: '', CardTypeName: '' });
      await load();
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const s = campData.summary || {};

  useVinaPageExport({
    title: tab === 'dealers' ? 'Master Đại lý 3S & Xưởng'
      : tab === 'advisors' ? 'Master Cố vấn Dịch vụ (CVDV)'
      : tab === 'card-types' ? 'Master Hạng thẻ Loyalty'
      : tab === 'provinces' ? 'Master Tỉnh/TP & LPTB'
      : tab === 'services' ? 'Master Dịch vụ Chuẩn'
      : tab === 'parts' ? 'Master Phụ tùng Chuẩn'
      : tab === 'params' ? 'Master Tham số Hệ thống'
      : tab === 'recalls' ? 'Master Chiến dịch Recall VIN'
      : tab === 'audit' ? 'Nhật ký Kiểm toán Hệ thống'
      : 'Chiến dịch Push & Zalo ZNS',
    onExportExcel: () => {
      const specs = {
        dealers: { title: 'Master Đại lý 3S & Xưởng Dịch vụ', fileName: 'master-dai-ly-3s', rows: dealers, columns: [{ key: 'DealerCode', label: 'Mã ĐL' }, { key: 'DealerName', label: 'Tên Đại lý' }, { key: 'DealerType', label: 'Loại' }, { key: 'ProvinceName', label: 'Tỉnh/TP' }, { key: 'Phone', label: 'SĐT' }, { key: 'ServiceBaysCount', label: 'Khoang sửa', align: 'right' }] },
        advisors: { title: 'Master Cố vấn Dịch vụ (CVDV)', fileName: 'master-co-van-dich-vu', rows: advisors, columns: [{ key: 'AdvisorCode', label: 'Mã CVDV' }, { key: 'FullName', label: 'Họ và tên' }, { key: 'DealerCode', label: 'Đại lý' }, { key: 'RoleType', label: 'Vai trò' }, { key: 'Specialty', label: 'Chuyên môn' }, { key: 'CertificationLevel', label: 'Chứng chỉ' }] },
        'card-types': { title: 'Master Hạng thẻ Loyalty', fileName: 'master-hang-the-loyalty', rows: cardTypes, columns: [{ key: 'CardType', label: 'Mã hạng thẻ' }, { key: 'CardTypeName', label: 'Tên hạng thẻ' }, { key: 'LogLUDateTime', label: 'Cập nhật cuối' }] },
        provinces: { title: 'Master Tỉnh/TP & Lệ phí Trước bạ', fileName: 'master-tinh-thanh-lptb', rows: provinces, columns: [{ key: 'ProvinceCode', label: 'Mã' }, { key: 'ProvinceName', label: 'Tên Tỉnh/TP' }, { key: 'RegionCode', label: 'Miền' }, { key: 'StampDutyRate', label: 'Trước bạ (%)', align: 'right' }, { key: 'RegistrationFee', label: 'Phí biển số', align: 'right' }] },
        services: { title: 'Master Danh mục Công việc Dịch vụ', fileName: 'master-dich-vu-chuan', rows: services, columns: [{ key: 'SerID', label: 'Mã DV' }, { key: 'ServiceName', label: 'Tên dịch vụ' }, { key: 'ROType', label: 'Loại RO' }, { key: 'ModelCode', label: 'Dòng xe' }, { key: 'StandardHours', label: 'Giờ chuẩn', align: 'right' }, { key: 'LaborUnitPrice', label: 'Đơn giá', align: 'right' }] },
        parts: { title: 'Master Danh mục Phụ tùng Chuẩn', fileName: 'master-phu-tung-chuan', rows: parts, columns: [{ key: 'PartID', label: 'Mã PT' }, { key: 'PartName', label: 'Tên phụ tùng' }, { key: 'PartGroup', label: 'Nhóm' }, { key: 'Unit', label: 'ĐVT' }, { key: 'UnitPrice', label: 'Đơn giá', align: 'right' }, { key: 'MinStockThreshold', label: 'Min Stock', align: 'right' }] },
        params: { title: 'Master Tham số Hệ thống', fileName: 'master-tham-so-he-thong', rows: paramsList, columns: [{ key: 'ParamCode', label: 'Mã tham số' }, { key: 'ParamGroup', label: 'Nhóm' }, { key: 'ParamValue', label: 'Giá trị' }, { key: 'Description', label: 'Mô tả' }] },
        recalls: { title: 'Master Chiến dịch Triệu hồi VIN (Recall)', fileName: 'master-chien-dich-recall', rows: recalls, columns: [{ key: 'CampaignCode', label: 'Mã Recall' }, { key: 'ModelCode', label: 'Dòng xe' }, { key: 'Title', label: 'Tiêu đề' }, { key: 'FixDescription', label: 'Phương án xử lý' }, { key: 'StartDate', label: 'Ngày bắt đầu' }] },
        audit: { title: 'Nhật ký Kiểm toán Hệ thống (Audit Log)', fileName: 'nhat-ky-kiem-toan-audit', rows: auditLogs, columns: [{ key: 'CreatedAt', label: 'Thời điểm' }, { key: 'Actor', label: 'Người thực hiện' }, { key: 'Action', label: 'Hành động' }, { key: 'EntityType', label: 'Bảng' }, { key: 'EntityKey', label: 'Khóa' }, { key: 'Summary', label: 'Chi tiết' }] },
        campaigns: { title: 'Chiến dịch Push Marketing & Zalo ZNS', fileName: 'chien-dich-push-zalo-zns', rows: campData.items || [], columns: [{ key: 'CampaignCode', label: 'Mã CD' }, { key: 'Title', label: 'Tiêu đề' }, { key: 'Channel', label: 'Kênh' }, { key: 'TargetSegment', label: 'Phân khúc' }, { key: 'SentCount', label: 'Khách nhận', align: 'right' }, { key: 'OpenedCount', label: 'Đã mở', align: 'right' }, { key: 'BookedCount', label: 'Đặt hẹn', align: 'right' }, { key: 'Status', label: 'Trạng thái' }] }
      };
      const cur = specs[tab] || specs.campaigns;
      return exportTable('xlsx', { ...cur, subtitle: `Tổng ${(cur.rows || []).length} bản ghi` });
    },
    onExportPdf: () => {
      const specs = {
        dealers: { title: 'MASTER ĐẠI LÝ 3S & XƯỞNG', fileName: 'master-dai-ly-3s', rows: dealers, columns: [{ key: 'DealerCode', label: 'Mã ĐL' }, { key: 'DealerName', label: 'Tên Đại lý' }, { key: 'ProvinceName', label: 'Tỉnh/TP' }, { key: 'Phone', label: 'SĐT' }, { key: 'ServiceBaysCount', label: 'Khoang', align: 'right' }] },
        advisors: { title: 'MASTER CỐ VẤN DỊCH VỤ (CVDV)', fileName: 'master-co-van-dich-vu', rows: advisors, columns: [{ key: 'AdvisorCode', label: 'Mã CVDV' }, { key: 'FullName', label: 'Họ và tên' }, { key: 'DealerCode', label: 'Đại lý' }, { key: 'Specialty', label: 'Chuyên môn' }, { key: 'CertificationLevel', label: 'Chứng chỉ' }] },
        'card-types': { title: 'MASTER HẠNG THẺ LOYALTY', fileName: 'master-hang-the-loyalty', rows: cardTypes, columns: [{ key: 'CardType', label: 'Mã hạng thẻ' }, { key: 'CardTypeName', label: 'Tên hạng thẻ' }, { key: 'LogLUDateTime', label: 'Cập nhật cuối' }] },
        provinces: { title: 'MASTER TỈNH/TP & LỆ PHÍ TRƯỚC BẠ', fileName: 'master-tinh-thanh-lptb', rows: provinces.map(p => ({ ...p, FeeStr: fmtVnd(p.RegistrationFee) })), columns: [{ key: 'ProvinceCode', label: 'Mã' }, { key: 'ProvinceName', label: 'Tên Tỉnh/TP' }, { key: 'RegionCode', label: 'Miền' }, { key: 'StampDutyRate', label: 'LPTB %', align: 'right' }, { key: 'FeeStr', label: 'Phí biển số', align: 'right' }] },
        services: { title: 'MASTER DỊCH VỤ CHUẨN', fileName: 'master-dich-vu-chuan', rows: services.map(x => ({ ...x, PriceStr: fmtVnd(x.LaborUnitPrice) })), columns: [{ key: 'SerID', label: 'Mã DV' }, { key: 'ServiceName', label: 'Tên dịch vụ' }, { key: 'ROType', label: 'Loại' }, { key: 'StandardHours', label: 'Giờ', align: 'right' }, { key: 'PriceStr', label: 'Đơn giá', align: 'right' }] },
        parts: { title: 'MASTER PHỤ TÙNG CHUẨN', fileName: 'master-phu-tung-chuan', rows: parts.map(x => ({ ...x, PriceStr: fmtVnd(x.UnitPrice) })), columns: [{ key: 'PartID', label: 'Mã PT' }, { key: 'PartName', label: 'Tên phụ tùng' }, { key: 'PartGroup', label: 'Nhóm' }, { key: 'Unit', label: 'ĐVT' }, { key: 'PriceStr', label: 'Đơn giá', align: 'right' }] },
        params: { title: 'MASTER THAM SỐ HỆ THỐNG', fileName: 'master-tham-so-he-thong', rows: paramsList, columns: [{ key: 'ParamCode', label: 'Mã tham số' }, { key: 'ParamGroup', label: 'Nhóm' }, { key: 'ParamValue', label: 'Giá trị' }, { key: 'Description', label: 'Mô tả' }] },
        recalls: { title: 'MASTER CHIẾN DỊCH RECALL VIN', fileName: 'master-chien-dich-recall', rows: recalls, columns: [{ key: 'CampaignCode', label: 'Mã Recall' }, { key: 'ModelCode', label: 'Dòng xe' }, { key: 'Title', label: 'Tiêu đề' }, { key: 'StartDate', label: 'Bắt đầu' }] },
        audit: { title: 'NHẬT KÝ KIỂM TOÁN HỆ THỐNG', fileName: 'nhat-ky-kiem-toan-audit', rows: auditLogs, columns: [{ key: 'CreatedAt', label: 'Thời điểm' }, { key: 'Actor', label: 'Người TH' }, { key: 'Action', label: 'Hành động' }, { key: 'EntityKey', label: 'Khóa' }, { key: 'Summary', label: 'Chi tiết' }] },
        campaigns: { title: 'CHIẾN DỊCH PUSH & ZALO ZNS', fileName: 'chien-dich-push-zalo-zns', rows: campData.items || [], columns: [{ key: 'CampaignCode', label: 'Mã CD' }, { key: 'Title', label: 'Tiêu đề' }, { key: 'Channel', label: 'Kênh' }, { key: 'SentCount', label: 'Khách nhận', align: 'right' }, { key: 'BookedCount', label: 'Đặt hẹn', align: 'right' }, { key: 'Status', label: 'Trạng thái' }] }
      };
      const cur = specs[tab] || specs.campaigns;
      return exportTable('pdf', { ...cur, subtitle: `Tổng ${(cur.rows || []).length} bản ghi` });
    }
  }, [tab, campData, dealers, advisors, cardTypes, provinces, services, parts, paramsList, recalls, auditLogs]);
  const chartData = (campData.items || []).map(c => ({ label: c.CampaignCode.replace('CMP-2026-', ''), value: c.BookedCount, color: c.Status === 'SENT' ? '#002c5f' : '#94a3b8' }));
  const filterFn = (list, fields) => {
    const term = q.trim().toLowerCase();
    if (!term) return list;
    return list.filter(x => fields.some(f => String(x[f] || '').toLowerCase().includes(term)));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Push Marketing Analytics &amp; Danh mục Master Cốt lõi</h1>
          <div className="provenance">Phân tích hiệu quả chiến dịch Push/Zalo ZNS và quản trị CRUD trực tiếp danh mục Đại lý 3S, CVDV, Hạng thẻ</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'campaigns' ? 'active' : ''}`} onClick={() => setTab('campaigns')}>Chiến dịch Push ({campData.items.length})</button>
        <button type="button" className={`tab ${tab === 'dealers' ? 'active' : ''}`} onClick={() => setTab('dealers')}>Đại lý 3S ({dealers.length})</button>
        <button type="button" className={`tab ${tab === 'advisors' ? 'active' : ''}`} onClick={() => setTab('advisors')}>CVDV &amp; KTV ({advisors.length})</button>
        <button type="button" className={`tab ${tab === 'card-types' ? 'active' : ''}`} onClick={() => setTab('card-types')}>Hạng thẻ ({cardTypes.length})</button>
        <button type="button" className={`tab ${tab === 'provinces' ? 'active' : ''}`} onClick={() => setTab('provinces')}>Tỉnh/TP ({provinces.length})</button>
        <button type="button" className={`tab ${tab === 'services' ? 'active' : ''}`} onClick={() => setTab('services')}>Dịch vụ ({services.length})</button>
        <button type="button" className={`tab ${tab === 'parts' ? 'active' : ''}`} onClick={() => setTab('parts')}>Phụ tùng ({parts.length})</button>
        <button type="button" className={`tab ${tab === 'params' ? 'active' : ''}`} onClick={() => setTab('params')}>Tham số ({paramsList.length})</button>
        <button type="button" className={`tab ${tab === 'recalls' ? 'active' : ''}`} onClick={() => setTab('recalls')}>Triệu hồi ({recalls.length})</button>
        <button type="button" className={`tab ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>Audit Log ({auditLogs.length})</button>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost xs" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      {tab === 'campaigns' && (
        <>
          <div className="kpi-grid">
            <div className="kpi"><div className="kpi-label">Tổng tin Push / Zalo đã gửi</div><div className="kpi-val">{fmtNum(s.totalSent)}</div><div className="kpi-sub">{s.totalCampaigns || 0} chiến dịch</div></div>
            <div className="kpi"><div className="kpi-label">Lượt mở xem thông báo</div><div className="kpi-val" style={{ color: 'var(--brand)' }}>{fmtNum(s.totalOpened)}</div><div className="kpi-sub">Open Rate: <b>{s.openRate || 0}%</b></div></div>
            <div className="kpi"><div className="kpi-label">Lịch hẹn chuyển đổi từ Push</div><div className="kpi-val" style={{ color: 'var(--ok)' }}>{fmtNum(s.totalBooked)}</div><div className="kpi-sub">Conversion Rate: <b>{s.convRate || 0}%</b></div></div>
          </div>

          <div className="charts-grid">
            <form className="card" onSubmit={createCampaign}>
              <h2>Tạo chiến dịch Push Notification / Zalo ZNS</h2>
              <div className="grid">
                <div className="field"><label>Mã chiến dịch</label><input value={campForm.CampaignCode} onChange={e => setCampForm({ ...campForm, CampaignCode: e.target.value })} placeholder="Tự sinh nếu trống" /></div>
                <div className="field"><label>Kênh gửi</label><select value={campForm.Channel} onChange={e => setCampForm({ ...campForm, Channel: e.target.value })}><option value="PUSH">App Push Notification</option><option value="ZALO_ZNS">Zalo ZNS</option><option value="SMS">SMS Brandname</option></select></div>
                <div className="field"><label>Nhóm mục tiêu</label><select value={campForm.TargetSegment} onChange={e => setCampForm({ ...campForm, TargetSegment: e.target.value })}><option value="DUE_MAINTENANCE">Khách sắp đến hạn BD</option><option value="PLATINUM">Hội viên Platinum</option><option value="RECALL">Xe thuộc diện Recall</option><option value="ALL">Toàn bộ hội viên</option></select></div>
              </div>
              <div className="field" style={{ marginTop: 10 }}><label>Tiêu đề thông báo *</label><input required value={campForm.Title} onChange={e => setCampForm({ ...campForm, Title: e.target.value })} placeholder="VD: Nhắc bảo dưỡng định kỳ tháng & tặng voucher..." /></div>
              <div className="field" style={{ marginTop: 10 }}><label>Nội dung tin nhắn</label><input value={campForm.BodyPreview} onChange={e => setCampForm({ ...campForm, BodyPreview: e.target.value })} placeholder="Kính mời Quý khách đặt hẹn..." /></div>
              <div className="toolbar" style={{ marginTop: 12 }}><button type="submit">+ Lưu chiến dịch (Nháp)</button></div>
            </form>

            <div className="card">
              <div className="card-header"><h2 className="card-title">Lịch hẹn chuyển đổi theo chiến dịch</h2></div>
              <EnterpriseBarChart data={chartData} height={210} />
            </div>
          </div>

          <div className="card">
            <DataTable
              rows={campData.items}
              exportTitle="Bao cao Chien dich Push & Zalo ZNS"
              columns={[
                { key: 'CampaignCode', label: 'Mã CD', render: c => <b className="mono">{c.CampaignCode}</b> },
                { key: 'Title', label: 'Tiêu đề chiến dịch' },
                { key: 'Channel', label: 'Kênh', render: c => <span className="pill">{c.Channel}</span> },
                { key: 'TargetSegment', label: 'Phân khúc' },
                { key: 'SentCount', label: 'Khách nhận', align: 'right', render: c => fmtNum(c.SentCount) },
                { key: 'OpenedCount', label: 'Đã mở', align: 'right', render: c => fmtNum(c.OpenedCount) },
                { key: 'BookedCount', label: 'Đặt hẹn', align: 'right', render: c => <b>{fmtNum(c.BookedCount)}</b> },
                { key: 'ConversionRatePct', label: 'Tỷ lệ CĐ', align: 'right', render: c => `${c.ConversionRatePct}%` },
                { key: 'Status', label: 'Trạng thái', render: c => <span className={`badge ${c.Status === 'SENT' ? 'ok' : 'warn'}`}>{{ DRAFT: 'Nháp', SCHEDULED: 'Đã hẹn', QUEUED: 'Chờ gửi', SENT: 'Đã gửi' }[c.Status] || c.Status}</span> }
              ]}
              renderActions={c => (
                <div className="toolbar-group">
                  {c.Status !== 'SENT' && c.Status !== 'QUEUED' && <button type="button" className="ok sm" onClick={() => dispatchCampaign(c.Id)}>Đưa vào hàng chờ</button>}
                  <button type="button" className="danger sm" onClick={async () => { await apiDelete(`/api/ops/campaigns/${c.Id}`); await load(); }}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'dealers' && (
        <div className="card">
          <form onSubmit={saveDealer} style={{ marginBottom: 16 }}>
            <h2>{dealerForm.Id ? `Cập nhật Đại lý ${dealerForm.DealerCode}` : 'Thêm Đại lý Hyundai 3S'}</h2>
            <div className="grid">
              <div className="field"><label>Mã đại lý *</label><input required disabled={Boolean(dealerForm.Id)} value={dealerForm.DealerCode} onChange={e => setDealerForm({ ...dealerForm, DealerCode: e.target.value })} placeholder="HTC.HN03" /></div>
              <div className="field"><label>Tên đại lý *</label><input required value={dealerForm.DealerName} onChange={e => setDealerForm({ ...dealerForm, DealerName: e.target.value })} /></div>
              <div className="field"><label>Tỉnh/TP</label><input value={dealerForm.ProvinceName} onChange={e => setDealerForm({ ...dealerForm, ProvinceName: e.target.value })} /></div>
              <div className="field"><label>Hotline</label><input value={dealerForm.Phone} onChange={e => setDealerForm({ ...dealerForm, Phone: e.target.value })} /></div>
              <div className="field"><label>Số khoang sửa</label><input type="number" value={dealerForm.ServiceBaysCount} onChange={e => setDealerForm({ ...dealerForm, ServiceBaysCount: e.target.value })} /></div>
              <div className="field"><label>Công suất hẹn/giờ</label><input type="number" value={dealerForm.SlotsPerHour} onChange={e => setDealerForm({ ...dealerForm, SlotsPerHour: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}>
              <button type="submit">{dealerForm.Id ? 'Cập nhật Đại lý' : '+ Thêm Đại lý'}</button>
              {dealerForm.Id > 0 && <button type="button" className="ghost" onClick={() => setDealerForm({ Id: 0, DealerCode: '', DealerName: '', DealerType: '3S', ProvinceName: 'Hà Nội', Phone: '', ServiceBaysCount: 12, SlotsPerHour: 4, FlagActive: '1' })}>Hủy</button>}
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Lọc nhanh đại lý..." style={{ maxWidth: 240, marginLeft: 'auto' }} />
            </div>
          </form>
          <DataTable
            rows={filterFn(dealers, ['DealerCode', 'DealerName', 'ProvinceName'])}
            exportTitle="Danh muc Master Dai ly 3S"
            columns={[
              { key: 'DealerCode', label: 'Mã ĐL', render: d => <b className="mono">{d.DealerCode}</b> },
              { key: 'DealerName', label: 'Tên Đại lý' },
              { key: 'DealerType', label: 'Loại' },
              { key: 'ProvinceName', label: 'Tỉnh/TP' },
              { key: 'Phone', label: 'Điện thoại' },
              { key: 'ServiceBaysCount', label: 'Khoang sửa', align: 'right' },
              { key: 'SlotsPerHour', label: 'Slot/giờ', align: 'right' }
            ]}
            renderActions={d => (
              <div className="toolbar-group">
                <button type="button" className="ghost sm" onClick={() => setDealerForm({ ...d })}>Sửa</button>
                <button type="button" className="danger sm" onClick={async () => { await apiDelete(`/api/ops/masters/dealers/${d.Id}`); await load(); }}>Xóa</button>
              </div>
            )}
          />
        </div>
      )}

      {tab === 'advisors' && (
        <div className="card">
          <form onSubmit={saveAdvisor} style={{ marginBottom: 16 }}>
            <h2>{advForm.Id ? `Cập nhật CVDV ${advForm.AdvisorCode}` : 'Thêm Cố vấn Dịch vụ / KTV Trưởng'}</h2>
            <div className="grid">
              <div className="field"><label>Mã CVDV *</label><input required disabled={Boolean(advForm.Id)} value={advForm.AdvisorCode} onChange={e => setAdvForm({ ...advForm, AdvisorCode: e.target.value })} placeholder="CVDV05" /></div>
              <div className="field"><label>Họ và tên *</label><input required value={advForm.FullName} onChange={e => setAdvForm({ ...advForm, FullName: e.target.value })} /></div>
              <div className="field"><label>Đại lý</label><select value={advForm.DealerCode} onChange={e => setAdvForm({ ...advForm, DealerCode: e.target.value })}>{(dealers?.length ? dealers : [{ DealerCode: 'HTC.HN01', DealerName: 'Hyundai Giải Phóng' }]).map(d => <option key={d.DealerCode} value={d.DealerCode}>{d.DealerCode} — {d.DealerName}</option>)}</select></div>
              <div className="field"><label>Chuyên môn</label><input value={advForm.Specialty} onChange={e => setAdvForm({ ...advForm, Specialty: e.target.value })} /></div>
              <div className="field"><label>Chứng chỉ Hyundai</label><input value={advForm.CertificationLevel} onChange={e => setAdvForm({ ...advForm, CertificationLevel: e.target.value })} /></div>
              <div className="field"><label>Số hẹn tối đa/ngày</label><input type="number" value={advForm.MaxDailyAppointments} onChange={e => setAdvForm({ ...advForm, MaxDailyAppointments: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}>
              <button type="submit">{advForm.Id ? 'Cập nhật CVDV' : '+ Thêm CVDV'}</button>
              {advForm.Id > 0 && <button type="button" className="ghost" onClick={() => setAdvForm({ Id: 0, AdvisorCode: '', FullName: '', DealerCode: 'HTC.HN01', RoleType: 'CVDV', Specialty: '', Phone: '', CertificationLevel: 'Hyundai Expert', MaxDailyAppointments: 12, FlagActive: '1' })}>Hủy</button>}
            </div>
          </form>
          <DataTable
            rows={filterFn(advisors, ['AdvisorCode', 'FullName', 'DealerCode', 'Specialty'])}
            exportTitle="Danh muc Co van Dich vu CVDV"
            columns={[
              { key: 'AdvisorCode', label: 'Mã CVDV', render: a => <b className="mono">{a.AdvisorCode}</b> },
              { key: 'FullName', label: 'Họ và tên' },
              { key: 'DealerCode', label: 'Đại lý' },
              { key: 'RoleType', label: 'Vai trò' },
              { key: 'Specialty', label: 'Chuyên môn' },
              { key: 'CertificationLevel', label: 'Chứng chỉ' },
              { key: 'MaxDailyAppointments', label: 'Hẹn max/ngày', align: 'right' }
            ]}
            renderActions={a => (
              <div className="toolbar-group">
                <button type="button" className="ghost sm" onClick={() => setAdvForm({ ...a })}>Sửa</button>
                <button type="button" className="danger sm" onClick={async () => { await apiDelete(`/api/ops/masters/advisors/${a.Id}`); await load(); }}>Xóa</button>
              </div>
            )}
          />
        </div>
      )}

      {tab === 'card-types' && (
        <div className="card">
          <form onSubmit={saveCardType} style={{ marginBottom: 16 }}>
            <h2>{ctForm.Id ? `Cập nhật Hạng thẻ ${ctForm.CardType}` : 'Quản lý Danh mục Hạng thẻ Loyalty'}</h2>
            <div className="grid">
              <div className="field"><label>Mã hạng thẻ *</label><input required disabled={Boolean(ctForm.Id)} value={ctForm.CardType} onChange={e => setCtForm({ ...ctForm, CardType: e.target.value })} placeholder="DIAMOND" /></div>
              <div className="field"><label>Tên hạng thẻ *</label><input required value={ctForm.CardTypeName} onChange={e => setCtForm({ ...ctForm, CardTypeName: e.target.value })} placeholder="Hạng Kim Cương" /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}>
              <button type="submit">{ctForm.Id ? 'Cập nhật Hạng thẻ' : '+ Thêm Hạng thẻ'}</button>
              {ctForm.Id > 0 && <button type="button" className="ghost" onClick={() => setCtForm({ Id: 0, CardType: '', CardTypeName: '' })}>Hủy</button>}
            </div>
          </form>
          <DataTable
            rows={cardTypes}
            exportTitle="Danh muc Hang the Loyalty"
            columns={[
              { key: 'CardType', label: 'Mã Hạng thẻ', render: x => <b className="mono">{x.CardType}</b> },
              { key: 'CardTypeName', label: 'Tên Hạng thẻ' },
              { key: 'LogLUDateTime', label: 'Cập nhật cuối' }
            ]}
            renderActions={x => (
              <button type="button" className="ghost sm" onClick={() => setCtForm({ ...x })}>Sửa</button>
            )}
          />
        </div>
      )}

      {tab === 'provinces' && (
        <div className="card">
          <form onSubmit={async (e) => { e.preventDefault(); try { const r = await apiPost('/api/v1/masters/provinces', { ...provForm, StampDutyRate: Number(provForm.StampDutyRate), RegistrationFee: Number(provForm.RegistrationFee) }); setFlash({ ok: true, msg: r.message }); setProvForm({ Id: 0, ProvinceCode: '', ProvinceName: '', RegionCode: 'NORTH', StampDutyRate: 10, RegistrationFee: 1000000, FlagActive: '1' }); await load(); } catch (err) { setFlash({ ok: false, msg: err.message }); } }} style={{ marginBottom: 16 }}>
            <h2>Master Địa giới Hành chính &amp; Lệ phí trước bạ</h2>
            <div className="grid">
              <div className="field"><label>Mã tỉnh *</label><input required disabled={Boolean(provForm.Id)} value={provForm.ProvinceCode} onChange={e => setProvForm({ ...provForm, ProvinceCode: e.target.value })} /></div>
              <div className="field"><label>Tên tỉnh/TP *</label><input required value={provForm.ProvinceName} onChange={e => setProvForm({ ...provForm, ProvinceName: e.target.value })} /></div>
              <div className="field"><label>Vùng</label><select value={provForm.RegionCode} onChange={e => setProvForm({ ...provForm, RegionCode: e.target.value })}><option value="NORTH">NORTH</option><option value="CENTRAL">CENTRAL</option><option value="SOUTH">SOUTH</option></select></div>
              <div className="field"><label>LPTB (%)</label><input type="number" value={provForm.StampDutyRate} onChange={e => setProvForm({ ...provForm, StampDutyRate: e.target.value })} /></div>
              <div className="field"><label>Phí biển số (VNĐ)</label><input type="number" value={provForm.RegistrationFee} onChange={e => setProvForm({ ...provForm, RegistrationFee: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}><button type="submit">{provForm.Id ? 'Cập nhật Tỉnh' : '+ Thêm Tỉnh/TP'}</button></div>
          </form>
          <DataTable
            rows={filterFn(provinces, ['ProvinceCode', 'ProvinceName'])}
            exportTitle="Master Tinh Thanh LPTB"
            columns={[
              { key: 'ProvinceCode', label: 'Mã', render: x => <b className="mono">{x.ProvinceCode}</b> },
              { key: 'ProvinceName', label: 'Tên Tỉnh / Thành phố' },
              { key: 'RegionCode', label: 'Miền' },
              { key: 'StampDutyRate', label: 'Trước bạ (%)', align: 'right', render: x => `${x.StampDutyRate}%` },
              { key: 'RegistrationFee', label: 'Phí biển số', align: 'right', render: x => fmtVnd(x.RegistrationFee) },
              { key: 'LegacyProvinceCode', label: 'Mã cũ' }
            ]}
            renderActions={x => <button type="button" className="ghost sm" onClick={() => setProvForm({ ...x })}>Sửa</button>}
          />
        </div>
      )}

      {tab === 'services' && (
        <div className="card">
          <form onSubmit={async (e) => { e.preventDefault(); try { const r = await apiPost('/api/v1/masters/services', { ...svForm, StandardHours: Number(svForm.StandardHours), LaborUnitPrice: Number(svForm.LaborUnitPrice) }); setFlash({ ok: true, msg: r.message }); setSvForm({ Id: 0, SerID: '', ServiceName: '', ROType: 'BDD', ModelCode: 'ALL', StandardHours: 1.5, LaborUnitPrice: 450000, VatRate: 10, FlagActive: '1' }); await load(); } catch (err) { setFlash({ ok: false, msg: err.message }); } }} style={{ marginBottom: 16 }}>
            <h2>Master Danh mục Công việc Dịch vụ Chuẩn</h2>
            <div className="grid">
              <div className="field"><label>Mã DV *</label><input required disabled={Boolean(svForm.Id)} value={svForm.SerID} onChange={e => setSvForm({ ...svForm, SerID: e.target.value })} /></div>
              <div className="field"><label>Tên dịch vụ *</label><input required value={svForm.ServiceName} onChange={e => setSvForm({ ...svForm, ServiceName: e.target.value })} /></div>
              <div className="field"><label>Loại RO</label><select value={svForm.ROType} onChange={e => setSvForm({ ...svForm, ROType: e.target.value })}><option value="BDD">BDD</option><option value="SCC">SCC</option><option value="SCD">SCD</option></select></div>
              <div className="field"><label>Giờ công chuẩn</label><input type="number" step="0.1" value={svForm.StandardHours} onChange={e => setSvForm({ ...svForm, StandardHours: e.target.value })} /></div>
              <div className="field"><label>Đơn giá công</label><input type="number" value={svForm.LaborUnitPrice} onChange={e => setSvForm({ ...svForm, LaborUnitPrice: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}><button type="submit">{svForm.Id ? 'Cập nhật Dịch vụ' : '+ Thêm Dịch vụ'}</button></div>
          </form>
          <DataTable
            rows={filterFn(services, ['SerID', 'ServiceName', 'ROType'])}
            exportTitle="Master Danh muc Dich vu"
            columns={[
              { key: 'SerID', label: 'Mã DV', render: x => <b className="mono">{x.SerID}</b> },
              { key: 'ServiceName', label: 'Tên công việc dịch vụ' },
              { key: 'ROType', label: 'Loại RO' },
              { key: 'ModelCode', label: 'Dòng xe' },
              { key: 'StandardHours', label: 'Giờ chuẩn', align: 'right' },
              { key: 'LaborUnitPrice', label: 'Đơn giá', align: 'right', render: x => fmtVnd(x.LaborUnitPrice) }
            ]}
            renderActions={x => <button type="button" className="ghost sm" onClick={() => setSvForm({ ...x })}>Sửa</button>}
          />
        </div>
      )}

      {tab === 'parts' && (
        <div className="card">
          <form onSubmit={async (e) => { e.preventDefault(); try { const r = await apiPost('/api/v1/masters/parts', { ...partForm, UnitPrice: Number(partForm.UnitPrice), MinStockThreshold: Number(partForm.MinStockThreshold) }); setFlash({ ok: true, msg: r.message }); setPartForm({ Id: 0, PartID: '', PartName: '', PartGroup: 'Dầu nhớt', Unit: 'Cái', UnitPrice: 350000, MinStockThreshold: 10, FlagActive: '1' }); await load(); } catch (err) { setFlash({ ok: false, msg: err.message }); } }} style={{ marginBottom: 16 }}>
            <h2>Master Danh mục Phụ tùng Chuẩn</h2>
            <div className="grid">
              <div className="field"><label>Mã PT *</label><input required disabled={Boolean(partForm.Id)} value={partForm.PartID} onChange={e => setPartForm({ ...partForm, PartID: e.target.value })} /></div>
              <div className="field"><label>Tên phụ tùng *</label><input required value={partForm.PartName} onChange={e => setPartForm({ ...partForm, PartName: e.target.value })} /></div>
              <div className="field"><label>Nhóm hàng</label><input value={partForm.PartGroup} onChange={e => setPartForm({ ...partForm, PartGroup: e.target.value })} /></div>
              <div className="field"><label>Đơn giá</label><input type="number" value={partForm.UnitPrice} onChange={e => setPartForm({ ...partForm, UnitPrice: e.target.value })} /></div>
              <div className="field"><label>Tồn tối thiểu</label><input type="number" value={partForm.MinStockThreshold} onChange={e => setPartForm({ ...partForm, MinStockThreshold: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}><button type="submit">{partForm.Id ? 'Cập nhật Phụ tùng' : '+ Thêm Phụ tùng'}</button></div>
          </form>
          <DataTable
            rows={filterFn(parts, ['PartID', 'PartName', 'PartGroup'])}
            exportTitle="Master Danh muc Phu tung"
            columns={[
              { key: 'PartID', label: 'Mã PT', render: x => <b className="mono">{x.PartID}</b> },
              { key: 'PartName', label: 'Tên phụ tùng' },
              { key: 'PartGroup', label: 'Nhóm' },
              { key: 'Unit', label: 'ĐVT' },
              { key: 'UnitPrice', label: 'Đơn giá', align: 'right', render: x => fmtVnd(x.UnitPrice) },
              { key: 'MinStockThreshold', label: 'Min Stock', align: 'right' }
            ]}
            renderActions={x => <button type="button" className="ghost sm" onClick={() => setPartForm({ ...x })}>Sửa</button>}
          />
        </div>
      )}

      {tab === 'params' && (
        <div className="card">
          <form onSubmit={async (e) => { e.preventDefault(); try { const r = await apiPost('/api/v1/masters/params', paramForm); setFlash({ ok: true, msg: r.message }); setParamForm({ ParamCode: '', ParamGroup: 'LOYALTY', ParamValue: '', Description: '', FlagActive: '1' }); await load(); } catch (err) { setFlash({ ok: false, msg: err.message }); } }} style={{ marginBottom: 16 }}>
            <h2>Master Tham số Hệ thống (Mst_Param · UNITPOINTTOMONEY)</h2>
            <div className="grid">
              <div className="field"><label>ParamCode *</label><input required value={paramForm.ParamCode} onChange={e => setParamForm({ ...paramForm, ParamCode: e.target.value })} placeholder="UNITPOINTTOMONEY" /></div>
              <div className="field"><label>ParamValue *</label><input required value={paramForm.ParamValue} onChange={e => setParamForm({ ...paramForm, ParamValue: e.target.value })} placeholder="1000" /></div>
              <div className="field"><label>Nhóm</label><input value={paramForm.ParamGroup} onChange={e => setParamForm({ ...paramForm, ParamGroup: e.target.value })} /></div>
              <div className="field"><label>Mô tả</label><input value={paramForm.Description} onChange={e => setParamForm({ ...paramForm, Description: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}><button type="submit">Lưu Tham số</button></div>
          </form>
          <DataTable
            rows={paramsList}
            exportTitle="Master Tham so He thong"
            columns={[
              { key: 'ParamCode', label: 'Mã tham số', render: x => <b className="mono">{x.ParamCode}</b> },
              { key: 'ParamGroup', label: 'Phân nhóm' },
              { key: 'ParamValue', label: 'Giá trị', render: x => <b className="mono">{x.ParamValue}</b> },
              { key: 'Description', label: 'Mô tả' }
            ]}
            renderActions={x => <button type="button" className="ghost sm" onClick={() => setParamForm({ ...x })}>Sửa</button>}
          />
        </div>
      )}

      {tab === 'recalls' && (
        <div className="card">
          <form onSubmit={async (e) => { e.preventDefault(); try { const r = await apiPost('/api/v1/masters/recalls', recallForm); setFlash({ ok: true, msg: r.message }); setRecallForm({ Id: 0, CampaignCode: '', Title: '', ModelCode: 'SANTAFE', FixDescription: '', StartDate: '2026-10-01', FlagActive: '1' }); await load(); } catch (err) { setFlash({ ok: false, msg: err.message }); } }} style={{ marginBottom: 16 }}>
            <h2>Master Chiến dịch Triệu hồi Kỹ thuật VIN</h2>
            <div className="grid">
              <div className="field"><label>Mã chiến dịch *</label><input required disabled={Boolean(recallForm.Id)} value={recallForm.CampaignCode} onChange={e => setRecallForm({ ...recallForm, CampaignCode: e.target.value })} /></div>
              <div className="field"><label>Tiêu đề *</label><input required value={recallForm.Title} onChange={e => setRecallForm({ ...recallForm, Title: e.target.value })} /></div>
              <div className="field"><label>Dòng xe *</label><input required value={recallForm.ModelCode} onChange={e => setRecallForm({ ...recallForm, ModelCode: e.target.value })} /></div>
              <div className="field"><label>Phương án xử lý</label><input value={recallForm.FixDescription} onChange={e => setRecallForm({ ...recallForm, FixDescription: e.target.value })} /></div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}><button type="submit">{recallForm.Id ? 'Cập nhật Recall' : '+ Thêm Chiến dịch Recall'}</button></div>
          </form>
          <DataTable
            rows={recalls}
            exportTitle="Master Chien dich Trieu hoi Recall"
            columns={[
              { key: 'CampaignCode', label: 'Mã Recall', render: x => <b className="mono">{x.CampaignCode}</b> },
              { key: 'ModelCode', label: 'Dòng xe' },
              { key: 'Title', label: 'Tiêu đề chiến dịch' },
              { key: 'FixDescription', label: 'Mô tả khắc phục' },
              { key: 'StartDate', label: 'Bắt đầu' }
            ]}
            renderActions={x => <button type="button" className="ghost sm" onClick={() => setRecallForm({ ...x })}>Sửa</button>}
          />
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <h2>Nhật ký Kiểm toán &amp; Thao tác Nhạy cảm (Sys_AuditLog: {auditLogs.length})</h2>
          <DataTable
            rows={auditLogs}
            exportTitle="Nhat ky Kiem toan He thong AuditLog"
            columns={[
              { key: 'CreatedAt', label: 'Thời điểm', render: x => <span className="tnum">{x.CreatedAt}</span> },
              { key: 'Actor', label: 'Người thực hiện' },
              { key: 'Action', label: 'Hành động', render: x => <span className="pill">{x.Action}</span> },
              { key: 'EntityType', label: 'Bảng' },
              { key: 'EntityKey', label: 'Khóa', render: x => <b className="mono">{x.EntityKey}</b> },
              { key: 'Summary', label: 'Chi tiết' }
            ]}
          />
        </div>
      )}
    </div>
  );
}
