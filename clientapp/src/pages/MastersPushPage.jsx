/**
 * @fileoverview Màn hình Phân tích Chiến dịch Push/Zalo ZNS & Danh mục Master Data (Đại lý 3S, CVDV, Hạng thẻ).
 */
import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost, fmtNum } from '../api';
import DataTable from '../components/DataTable';
import { EnterpriseBarChart } from '../components/EnterprisePrimitives';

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
  const [flash, setFlash] = useState(null);
  const [q, setQ] = useState('');

  const [campForm, setCampForm] = useState({ CampaignCode: '', Title: '', Channel: 'PUSH', TargetSegment: 'DUE_MAINTENANCE', BodyPreview: '' });
  const [dealerForm, setDealerForm] = useState({ Id: 0, DealerCode: '', DealerName: '', DealerType: '3S', ProvinceName: 'Hà Nội', Phone: '', ServiceBaysCount: 12, SlotsPerHour: 4, FlagActive: '1' });
  const [advForm, setAdvForm] = useState({ Id: 0, AdvisorCode: '', FullName: '', DealerCode: 'HTC.HN01', RoleType: 'CVDV', Specialty: '', Phone: '', CertificationLevel: 'Hyundai Expert', MaxDailyAppointments: 12, FlagActive: '1' });
  const [ctForm, setCtForm] = useState({ Id: 0, CardType: '', CardTypeName: '' });

  const load = async () => {
    try {
      const [c, d, a, ct] = await Promise.all([
        apiGet('/api/ops/campaigns'),
        apiGet('/api/ops/masters/dealers'),
        apiGet('/api/ops/masters/advisors'),
        apiGet('/api/ops/masters/card-types')
      ]);
      setCampData(c);
      setDealers(d.items || []);
      setAdvisors(a.items || []);
      setCardTypes(ct.items || []);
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
        <div className="toolbar-group">
          <a className="btn ghost sm" href="/api/v1/export/mobile.xlsx">Xuất Excel (.xlsx)</a>
          <a className="btn ghost sm" href="/api/v1/export/mobile.pdf" target="_blank" rel="noreferrer">In / Tải PDF</a>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'campaigns' ? 'active' : ''}`} onClick={() => setTab('campaigns')}>Chiến dịch Push &amp; Analytics ({campData.items.length})</button>
        <button type="button" className={`tab ${tab === 'dealers' ? 'active' : ''}`} onClick={() => setTab('dealers')}>Master Đại lý 3S ({dealers.length})</button>
        <button type="button" className={`tab ${tab === 'advisors' ? 'active' : ''}`} onClick={() => setTab('advisors')}>Master Cố vấn DV ({advisors.length})</button>
        <button type="button" className={`tab ${tab === 'card-types' ? 'active' : ''}`} onClick={() => setTab('card-types')}>Master Hạng thẻ ({cardTypes.length})</button>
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
              <div className="toolbar" style={{ marginTop: 12 }}><button type="submit">+ Lưu chiến dịch (Draft)</button></div>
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
                { key: 'SentCount', label: 'Đã gửi', align: 'right', render: c => fmtNum(c.SentCount) },
                { key: 'OpenedCount', label: 'Đã mở', align: 'right', render: c => fmtNum(c.OpenedCount) },
                { key: 'BookedCount', label: 'Đặt hẹn', align: 'right', render: c => <b>{fmtNum(c.BookedCount)}</b> },
                { key: 'ConversionRatePct', label: 'Tỷ lệ CĐ', align: 'right', render: c => `${c.ConversionRatePct}%` },
                { key: 'Status', label: 'Trạng thái', render: c => <span className={`badge ${c.Status === 'SENT' ? 'ok' : 'warn'}`}>{c.Status}</span> }
              ]}
              renderActions={c => (
                <div className="toolbar-group">
                  {c.Status !== 'SENT' && <button type="button" className="ok sm" onClick={() => dispatchCampaign(c.Id)}>Phát tin</button>}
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
              <div className="field"><label>Đại lý</label><select value={advForm.DealerCode} onChange={e => setAdvForm({ ...advForm, DealerCode: e.target.value })}>{dealers.map(d => <option key={d.DealerCode} value={d.DealerCode}>{d.DealerCode} — {d.DealerName}</option>)}</select></div>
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
            <h2>{ctForm.Id ? `Cập nhật Hạng thẻ ${ctForm.CardType}` : 'Quản lý Danh mục Hạng thẻ Loyalty (Mst_CardType)'}</h2>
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
    </div>
  );
}
