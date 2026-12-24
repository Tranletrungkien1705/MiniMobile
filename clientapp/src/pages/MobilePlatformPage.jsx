/**
 * @fileoverview Mobile Platform Enterprise: Field Gateway, Device MDM, Offline Sync Conflicts, App Rollout & Crash Telemetry, Dealer Mobile KPI Console.
 */
import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, exportTable, fmtNum, fmtVnd } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { EnterpriseBarChart } from '../components/EnterprisePrimitives';
import { useVinaPageExport } from '../vinacore-ui/index.js';

export default function MobilePlatformPage({ activeTab, onTabChange }) {
  const [tab, setLocalTab] = useState(activeTab || 'gateway');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [flash, setFlash] = useState(null);
  const [drawerItem, setDrawerItem] = useState(null);

  const [gwData, setGwData] = useState({ summary: {}, items: [] });
  const [checkinForm, setCheckinForm] = useState({ PlateNo: '30G-123.45', DealerCode: 'HTC.HN01', DeviceId: 'DEV-HN01-IP15-01', AdvisorCode: 'CVDV01', OdometerKm: 19200 });
  const [captureForm, setCaptureForm] = useState({ CustomerName: '', CustomerMobile: '', ModelCode: 'IONIQ5', DealerCode: 'HTC.HCM01', DeviceId: 'DEV-HN01-IPAD-02', IdempotencyKey: '' });

  const [devData, setDevData] = useState({ activeCount: 0, items: [] });
  const [devForm, setDevForm] = useState({ DeviceId: '', UserCode: '', DealerCode: 'HTC.HN01', Platform: 'IOS', OsVersion: 'iOS 18.2', AppVersion: '4.8.2', DeviceModel: 'iPhone 16 Pro' });
  const [outboxItems, setOutboxItems] = useState([]);

  const [syncData, setSyncData] = useState({ openCount: 0, items: [] });
  const [syncForm, setSyncForm] = useState({ DeviceId: 'DEV-HN01-IP15-01', EntityName: 'Ser_RO', RecordKey: 'RO-HN01-260919', ClientVersion: 2, ServerVersion: 3, ClientPayloadJson: '{"StatusCode":"INGA","KM":"25200"}', ServerPayloadJson: '{"StatusCode":"CEND","KM":"25250"}' });

  const [releases, setReleases] = useState([]);
  const [relForm, setRelForm] = useState({ Platform: 'IOS', VersionName: '', BuildNumber: 4910, RolloutPercent: 25, ReleaseStage: 'BETA', ForceUpdateFlag: false, ReleaseNotes: '' });
  const [telemetry, setTelemetry] = useState({ summary: {}, items: [] });

  const [dealerKpis, setDealerKpis] = useState([]);

  const loadTab = async (t) => {
    try {
      if (t === 'gateway') {
        const res = await apiGet('/api/v1/mobile-gateway/logs');
        setGwData(res);
      } else if (t === 'devices') {
        const [dRes, oRes] = await Promise.all([apiGet('/api/v1/mobile/devices'), apiGet('/api/v1/mobile/outbox')]);
        setDevData(dRes);
        setOutboxItems(oRes.items || []);
      } else if (t === 'sync') {
        const res = await apiGet('/api/v1/mobile/sync-conflicts');
        setSyncData(res);
      } else if (t === 'releases') {
        const [rRes, tRes] = await Promise.all([apiGet('/api/v1/mobile/releases'), apiGet('/api/v1/mobile/telemetry')]);
        setReleases(rRes.items || []);
        setTelemetry(tRes);
      } else if (t === 'dealer-kpi') {
        const res = await apiGet('/api/v1/mobile/dealer-kpi-console');
        setDealerKpis(res.items || []);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadTab(tab); }, [tab]);

  useVinaPageExport({
    title: tab === 'devices'
      ? 'Device MDM & Outbox'
      : tab === 'sync'
        ? 'Offline Sync Conflict Queue'
        : tab === 'releases'
          ? 'App Rollout & Crash Telemetry'
          : tab === 'dealer-kpi'
            ? 'Dealer Mobile KPI Console'
            : 'Field Mobile API Gateway',
    onExportExcel: () => {
      if (tab === 'devices') {
        return exportTable('xlsx', {
          title: 'Danh bạ Thiết bị MDM & Push Tokens',
          subtitle: `${devData.activeCount} thiết bị Active · Outbox: ${outboxItems.length}`,
          fileName: 'thiet-bi-mdm-va-outbox',
          columns: [
            { key: 'DeviceId', label: 'Device ID' },
            { key: 'Platform', label: 'HĐH' },
            { key: 'DeviceModel', label: 'Thiết bị' },
            { key: 'UserCode', label: 'Người dùng' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'AppVersion', label: 'Phiên bản' },
            { key: 'MdmStatus', label: 'MDM' },
            { key: 'LastSeenAt', label: 'Hoạt động cuối' }
          ],
          rows: devData.items || []
        });
      }
      if (tab === 'sync') {
        return exportTable('xlsx', {
          title: 'Hàng đợi Xung đột Đồng bộ Ngoại tuyến (Offline Sync Queue)',
          subtitle: `Tổng ${syncData.items?.length || 0} bản ghi · Đang mở: ${syncData.openCount || 0}`,
          fileName: 'hang-doi-xung-dot-offline-sync',
          columns: [
            { key: 'ConflictCode', label: 'Mã XĐ' },
            { key: 'EntityName', label: 'Bảng dữ liệu' },
            { key: 'RecordKey', label: 'Khóa bản ghi' },
            { key: 'DeviceId', label: 'Thiết bị' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'ConflictStatus', label: 'Trạng thái' }
          ],
          rows: syncData.items || []
        });
      }
      if (tab === 'releases') {
        return exportTable('xlsx', {
          title: 'Quản trị Phát hành App & Telemetry',
          subtitle: `Sự cố đang mở: ${ts.openCrashes || 0} · Bản phát hành: ${releases.length}`,
          fileName: 'app-rollout-va-telemetry',
          columns: [
            { key: 'Platform', label: 'HĐH' },
            { key: 'VersionName', label: 'Version' },
            { key: 'BuildNumber', label: 'Build #', align: 'right' },
            { key: 'RolloutPercent', label: 'Rollout %', align: 'right' },
            { key: 'ReleaseStage', label: 'Giai đoạn' },
            { key: 'ReleaseNotes', label: 'Ghi chú' }
          ],
          rows: releases
        });
      }
      if (tab === 'dealer-kpi') {
        return exportTable('xlsx', {
          title: 'Bảng điều hành KPI Mobile theo Đại lý 3S',
          subtitle: `Tổng ${dealerKpis.length} đại lý`,
          fileName: 'dealer-mobile-kpi-console',
          columns: [
            { key: 'DealerCode', label: 'Mã ĐL' },
            { key: 'DealerName', label: 'Đại lý 3S' },
            { key: 'ActiveDevices', label: 'Thiết bị Active', align: 'right' },
            { key: 'MobileBookings', label: 'Lịch hẹn', align: 'right' },
            { key: 'ShowUpPct', label: 'Show-up %', align: 'right' },
            { key: 'RepairOrders', label: 'Số RO', align: 'right' },
            { key: 'RoRevenueVnd', label: 'Doanh thu RO (VNĐ)', align: 'right' },
            { key: 'AvgCsat', label: 'CSAT', align: 'right' }
          ],
          rows: dealerKpis
        });
      }
      return exportTable('xlsx', {
        title: 'Nhật ký Truy vết Field Mobile API Gateway',
        subtitle: `Tổng giao dịch: ${gs.totalCalls || gwData.items?.length || 0}`,
        fileName: 'field-mobile-api-gateway',
        columns: [
          { key: 'TraceId', label: 'Trace ID' },
          { key: 'Endpoint', label: 'Endpoint' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'DeviceId', label: 'Thiết bị' },
          { key: 'HttpStatus', label: 'HTTP', align: 'right' },
          { key: 'LatencyMs', label: 'Độ trễ (ms)', align: 'right' },
          { key: 'PayloadSummary', label: 'Nội dung' },
          { key: 'CalledAt', label: 'Thời điểm' }
        ],
        rows: gwData.items || []
      });
    },
    onExportPdf: () => {
      if (tab === 'devices') {
        return exportTable('pdf', {
          title: 'DANH BẠ THIẾT BỊ MDM & OUTBOX',
          subtitle: `Active: ${devData.activeCount} · Outbox: ${outboxItems.length}`,
          fileName: 'thiet-bi-mdm-va-outbox',
          columns: [
            { key: 'DeviceId', label: 'Device ID' },
            { key: 'Platform', label: 'HĐH' },
            { key: 'DeviceModel', label: 'Thiết bị' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'AppVersion', label: 'Ver' },
            { key: 'MdmStatus', label: 'MDM' }
          ],
          rows: devData.items || []
        });
      }
      if (tab === 'sync') {
        return exportTable('pdf', {
          title: 'HÀNG ĐỢI XUNG ĐỘT ĐỒNG BỘ OFFLINE',
          subtitle: `Đang mở: ${syncData.openCount || 0}`,
          fileName: 'hang-doi-xung-dot-offline-sync',
          columns: [
            { key: 'ConflictCode', label: 'Mã XĐ' },
            { key: 'EntityName', label: 'Bảng' },
            { key: 'RecordKey', label: 'Khóa bản ghi' },
            { key: 'DeviceId', label: 'Thiết bị' },
            { key: 'ConflictStatus', label: 'Trạng thái' }
          ],
          rows: syncData.items || []
        });
      }
      if (tab === 'releases') {
        return exportTable('pdf', {
          title: 'PHÁT HÀNH ỨNG DỤNG & TELEMETRY CRASH',
          subtitle: `Sự cố đang mở: ${ts.openCrashes || 0} · Bản phát hành: ${releases.length}`,
          fileName: 'app-rollout-va-telemetry',
          columns: [
            { key: 'Platform', label: 'HĐH' },
            { key: 'VersionName', label: 'Version' },
            { key: 'RolloutPercent', label: 'Rollout %', align: 'right' },
            { key: 'ReleaseStage', label: 'Giai đoạn' },
            { key: 'ReleaseNotes', label: 'Ghi chú' }
          ],
          rows: releases
        });
      }
      if (tab === 'dealer-kpi') {
        return exportTable('pdf', {
          title: 'DEALER MOBILE KPI CONSOLE',
          subtitle: `Tổng ${dealerKpis.length} đại lý 3S`,
          fileName: 'dealer-mobile-kpi-console',
          columns: [
            { key: 'DealerCode', label: 'Mã ĐL' },
            { key: 'DealerName', label: 'Đại lý 3S' },
            { key: 'ActiveDevices', label: 'MDM', align: 'right' },
            { key: 'MobileBookings', label: 'Hẹn', align: 'right' },
            { key: 'RepairOrders', label: 'RO', align: 'right' },
            { key: 'RoRevenueStr', label: 'Doanh thu RO', align: 'right' },
            { key: 'AvgCsat', label: 'CSAT', align: 'right' }
          ],
          rows: dealerKpis.map(d => ({ ...d, RoRevenueStr: fmtVnd(d.RoRevenueVnd) }))
        });
      }
      return exportTable('pdf', {
        title: 'NHẬT KÝ FIELD MOBILE API GATEWAY',
        subtitle: `Tổng giao dịch: ${gs.totalCalls || gwData.items?.length || 0}`,
        fileName: 'field-mobile-api-gateway',
        columns: [
          { key: 'TraceId', label: 'Trace ID' },
          { key: 'Endpoint', label: 'Endpoint' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'HttpStatus', label: 'HTTP', align: 'right' },
          { key: 'LatencyMs', label: 'Latency (ms)', align: 'right' },
          { key: 'CalledAt', label: 'Thời điểm' }
        ],
        rows: gwData.items || []
      });
    }
  }, [tab, gwData, devData, outboxItems, syncData, releases, telemetry, dealerKpis]);

  const submitCheckin = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/mobile-gateway/field-checkin', { ...checkinForm, OdometerKm: Number(checkinForm.OdometerKm) || 0 });
      setFlash({ ok: true, msg: `${r.message}${r.matchedAppointment ? ` · Khớp hẹn ${r.matchedAppointment}` : ''}${r.recallWarning ? ` · CẢNH BÁO RECALL: ${r.recallWarning}` : ''}` });
      await loadTab('gateway');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const submitCapture = async (e) => {
    e.preventDefault();
    try {
      const key = captureForm.IdempotencyKey || `IDEM-${Date.now()}`;
      const r = await apiPost('/api/v1/mobile-gateway/field-capture', { ...captureForm, IdempotencyKey: key });
      setFlash({ ok: true, msg: r.message });
      setCaptureForm({ CustomerName: '', CustomerMobile: '', ModelCode: 'IONIQ5', DealerCode: 'HTC.HCM01', DeviceId: 'DEV-HN01-IPAD-02', IdempotencyKey: '' });
      await loadTab('gateway');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const registerDevice = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/mobile/devices', devForm);
      setFlash({ ok: true, msg: r.message });
      setDevForm({ DeviceId: '', UserCode: '', DealerCode: 'HTC.HN01', Platform: 'IOS', OsVersion: 'iOS 18.2', AppVersion: '4.8.2', DeviceModel: 'iPhone 16 Pro' });
      await loadTab('devices');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const changeMdm = async (id, MdmStatus) => {
    try {
      const r = await apiPut(`/api/v1/mobile/devices/${id}/mdm-status`, { MdmStatus });
      setFlash({ ok: true, msg: r.message });
      await loadTab('devices');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const createSyncConflict = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/mobile/sync-conflicts', { ...syncForm, ClientVersion: Number(syncForm.ClientVersion), ServerVersion: Number(syncForm.ServerVersion) });
      setFlash({ ok: true, msg: r.message });
      await loadTab('sync');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const resolveConflict = async (id, Resolution) => {
    try {
      const r = await apiPost(`/api/v1/mobile/sync-conflicts/${id}/resolve`, { Resolution, ResolvedBy: 'Admin HQ' });
      setFlash({ ok: true, msg: r.message });
      if (drawerItem?.data?.Id === id) setDrawerItem(null);
      await loadTab('sync');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const createRelease = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/mobile/releases', { ...relForm, BuildNumber: Number(relForm.BuildNumber), RolloutPercent: Number(relForm.RolloutPercent) });
      setFlash({ ok: true, msg: r.message });
      setRelForm({ Platform: 'IOS', VersionName: '', BuildNumber: 4910, RolloutPercent: 25, ReleaseStage: 'BETA', ForceUpdateFlag: false, ReleaseNotes: '' });
      await loadTab('releases');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const promoteRelease = async (rel, nextPct, nextStage) => {
    try {
      const r = await apiPut(`/api/v1/mobile/releases/${rel.Id}`, { RolloutPercent: nextPct, ReleaseStage: nextStage });
      setFlash({ ok: true, msg: r.message });
      await loadTab('releases');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const toggleForceUpdate = async (rel) => {
    try {
      const r = await apiPut(`/api/v1/mobile/releases/${rel.Id}`, { ForceUpdateFlag: !rel.ForceUpdateFlag });
      setFlash({ ok: true, msg: r.message });
      await loadTab('releases');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const gs = gwData.summary || {};
  const ts = telemetry.summary || {};
  const dealerChart = dealerKpis.map(d => ({
    label: d.DealerCode.replace('HTC.', ''),
    value: Math.round((d.RoRevenueVnd || 0) / 1000000),
    color: '#002c5f'
  }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Nền tảng Di động Hyundai Me</h1>
          <div className="provenance">Cổng kết nối hiện trường · Quản lý thiết bị &amp; Hộp thư gửi · Hàng đợi đồng bộ ngoại tuyến · Phát hành &amp; Nhật ký sự cố · Chỉ số di động đại lý</div>
        </div>
      </div>

      <div className="tabs">
        {[
          { k: 'gateway', l: '1. Cổng kết nối di động' },
          { k: 'devices', l: '2. Quản lý thiết bị & Hộp thư gửi' },
          { k: 'sync', l: `3. Hàng đợi đồng bộ ngoại tuyến (${syncData.openCount || 0})` },
          { k: 'releases', l: '4. Phát hành ứng dụng & Sự cố' },
          { k: 'dealer-kpi', l: '5. Bảng chỉ số di động đại lý' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.l}</button>
        ))}
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost xs" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      {tab === 'gateway' && (
        <>
          <div className="kpi-grid">
            <div className="kpi"><div className="kpi-label">Tổng giao dịch Gateway</div><div className="kpi-val">{fmtNum(gs.totalCalls)}</div></div>
            <div className="kpi"><div className="kpi-label">Độ trễ trung bình</div><div className="kpi-val">{gs.avgLatencyMs || 0} ms</div></div>
            <div className="kpi"><div className="kpi-label">Tỷ lệ phản hồi HTTP 2xx</div><div className="kpi-val" style={{ color: 'var(--ok)' }}>{gs.successRatePct || 100}%</div></div>
          </div>

          <div className="grid-2">
            <form className="card" onSubmit={submitCheckin}>
              <h2>Tiếp nhận Xe Thực địa (Service Field Check-in)</h2>
              <div className="form-grid">
                <div className="field"><label>Biển số xe *</label><input required value={checkinForm.PlateNo} onChange={e => setCheckinForm({ ...checkinForm, PlateNo: e.target.value })} /></div>
                <div className="field"><label>Đại lý</label><input value={checkinForm.DealerCode} onChange={e => setCheckinForm({ ...checkinForm, DealerCode: e.target.value })} /></div>
                <div className="field"><label>DeviceId MDM</label><input value={checkinForm.DeviceId} onChange={e => setCheckinForm({ ...checkinForm, DeviceId: e.target.value })} /></div>
                <div className="field"><label>Số ODO (km)</label><input type="number" value={checkinForm.OdometerKm} onChange={e => setCheckinForm({ ...checkinForm, OdometerKm: e.target.value })} /></div>
              </div>
              <div style={{ marginTop: 12 }}><button type="submit">Gửi Field Check-in qua Gateway</button></div>
            </form>

            <form className="card" onSubmit={submitCapture}>
              <h2>Thu nhận Lead Bán xe Thực địa (Idempotent Sales Capture)</h2>
              <div className="form-grid">
                <div className="field"><label>Tên khách hàng *</label><input required value={captureForm.CustomerName} onChange={e => setCaptureForm({ ...captureForm, CustomerName: e.target.value })} /></div>
                <div className="field"><label>Số điện thoại</label><input value={captureForm.CustomerMobile} onChange={e => setCaptureForm({ ...captureForm, CustomerMobile: e.target.value })} /></div>
                <div className="field"><label>Dòng xe quan tâm</label><input value={captureForm.ModelCode} onChange={e => setCaptureForm({ ...captureForm, ModelCode: e.target.value })} /></div>
                <div className="field"><label>Idempotency-Key</label><input value={captureForm.IdempotencyKey} onChange={e => setCaptureForm({ ...captureForm, IdempotencyKey: e.target.value })} placeholder="Tự sinh nếu bỏ trống" /></div>
              </div>
              <div style={{ marginTop: 12 }}><button type="submit">+ Ghi nhận Field Lead</button></div>
            </form>
          </div>

          <div className="card">
            <h2>Nhật ký Truy vết API Gateway ({gwData.items.length})</h2>
            <DataTable
              rows={gwData.items}
              exportTitle="Nhat ky Mobile API Gateway"
              columns={[
                { key: 'TraceId', label: 'Trace ID', render: x => <b className="mono">{x.TraceId}</b> },
                { key: 'Endpoint', label: 'Endpoint', render: x => <span className="mono">{x.Endpoint}</span> },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'DeviceId', label: 'Thiết bị', render: x => <span className="mono">{x.DeviceId || '—'}</span> },
                { key: 'HttpStatus', label: 'HTTP', render: x => <span className={`badge ${x.HttpStatus < 400 ? 'ok' : 'err'}`}>{x.HttpStatus}</span> },
                { key: 'LatencyMs', label: 'Độ trễ (ms)', align: 'right' },
                { key: 'PayloadSummary', label: 'Nội dung' },
                { key: 'CalledAt', label: 'Thời điểm' }
              ]}
            />
          </div>
        </>
      )}

      {tab === 'devices' && (
        <>
          <form className="card" onSubmit={registerDevice}>
            <h2>Đăng ký Thiết bị &amp; Cấp Token MDM mới ({devData.activeCount} Active)</h2>
            <div className="form-grid">
              <div className="field"><label>DeviceId *</label><input required value={devForm.DeviceId} onChange={e => setDevForm({ ...devForm, DeviceId: e.target.value })} placeholder="DEV-HN01-IP16-09" /></div>
              <div className="field"><label>User / CVDV</label><input value={devForm.UserCode} onChange={e => setDevForm({ ...devForm, UserCode: e.target.value })} placeholder="CVDV01" /></div>
              <div className="field"><label>Đại lý</label><input value={devForm.DealerCode} onChange={e => setDevForm({ ...devForm, DealerCode: e.target.value })} /></div>
              <div className="field"><label>Nền tảng</label><select value={devForm.Platform} onChange={e => setDevForm({ ...devForm, Platform: e.target.value })}><option value="IOS">iOS</option><option value="ANDROID">Android</option><option value="IPADOS">iPadOS</option></select></div>
              <div className="field"><label>Mẫu máy</label><input value={devForm.DeviceModel} onChange={e => setDevForm({ ...devForm, DeviceModel: e.target.value })} /></div>
              <div className="field"><label>App Version</label><input value={devForm.AppVersion} onChange={e => setDevForm({ ...devForm, AppVersion: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Đăng ký Thiết bị MDM</button></div>
          </form>

          <div className="card">
            <h2>Danh bạ Thiết bị MDM &amp; Push Tokens ({devData.items.length})</h2>
            <DataTable
              rows={devData.items}
              exportTitle="Danh ba Thiet bi MDM"
              columns={[
                { key: 'DeviceId', label: 'Device ID', render: d => <b className="mono">{d.DeviceId}</b> },
                { key: 'Platform', label: 'HĐH', render: d => <span className="pill">{d.Platform}</span> },
                { key: 'DeviceModel', label: 'Thiết bị' },
                { key: 'UserCode', label: 'Người dùng' },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'AppVersion', label: 'Phiên bản', render: d => <span className="mono">{d.AppVersion}</span> },
                { key: 'MdmStatus', label: 'MDM', render: d => <span className={`badge ${d.MdmStatus === 'ACTIVE' ? 'ok' : d.MdmStatus === 'LOCKED' ? 'warn' : 'err'}`}>{d.MdmStatus}</span> },
                { key: 'LastSeenAt', label: 'Hoạt động cuối' }
              ]}
              renderActions={d => (
                <div className="toolbar-group">
                  <button type="button" className="ghost sm" onClick={async () => { const r = await apiPost(`/api/v1/mobile/devices/${d.Id}/heartbeat`, {}); setFlash({ ok: true, msg: r.message }); await loadTab('devices'); }}>Ping</button>
                  {d.MdmStatus !== 'LOCKED' ? (
                    <button type="button" className="warn sm" onClick={() => changeMdm(d.Id, 'LOCKED')}>Khóa</button>
                  ) : (
                    <button type="button" className="ok sm" onClick={() => changeMdm(d.Id, 'ACTIVE')}>Mở khóa</button>
                  )}
                  <button type="button" className="danger sm" onClick={async () => { await apiDelete(`/api/v1/mobile/devices/${d.Id}`); await loadTab('devices'); }}>Gỡ</button>
                </div>
              )}
            />
          </div>

          <div className="card">
            <h2>Hàng đợi Webhook / Push Outbox ({outboxItems.length})</h2>
            <DataTable
              rows={outboxItems}
              exportTitle="Hang doi Webhook Push Outbox"
              columns={[
                { key: 'EventCode', label: 'Mã sự kiện', render: o => <b className="mono">{o.EventCode}</b> },
                { key: 'EventType', label: 'Loại sự kiện' },
                { key: 'TargetChannel', label: 'Kênh đẩy', render: o => <span className="pill">{o.TargetChannel}</span> },
                { key: 'TargetKey', label: 'Đối tượng', render: o => <span className="mono">{o.TargetKey}</span> },
                { key: 'RetryCount', label: 'Retry', align: 'right' },
                { key: 'Status', label: 'Trạng thái', render: o => <span className={`badge ${o.Status === 'SENT' ? 'ok' : 'warn'}`}>{o.Status}</span> }
              ]}
              renderActions={o => o.Status !== 'SENT' && (
                <button type="button" className="ok sm" onClick={async () => { const r = await apiPost(`/api/v1/mobile/outbox/${o.Id}/dispatch`, {}); setFlash({ ok: true, msg: r.message }); await loadTab('devices'); }}>Đánh dấu đã gửi</button>
              )}
            />
          </div>
        </>
      )}

      {tab === 'sync' && (
        <>
          <form className="card" onSubmit={createSyncConflict}>
            <h2>Mô phỏng / Ghi nhận Xung đột Đồng bộ Ngoại tuyến (Offline Sync Queue)</h2>
            <div className="form-grid">
              <div className="field"><label>DeviceId *</label><input required value={syncForm.DeviceId} onChange={e => setSyncForm({ ...syncForm, DeviceId: e.target.value })} /></div>
              <div className="field"><label>Thực thể</label><select value={syncForm.EntityName} onChange={e => setSyncForm({ ...syncForm, EntityName: e.target.value })}><option value="Ser_RO">Ser_RO</option><option value="Ser_App">Ser_App</option><option value="Cust_VehicleGarage">Cust_VehicleGarage</option><option value="Crm_Quotation">Crm_Quotation</option></select></div>
              <div className="field"><label>Mã chứng từ *</label><input required value={syncForm.RecordKey} onChange={e => setSyncForm({ ...syncForm, RecordKey: e.target.value })} /></div>
              <div className="field"><label>Client Payload JSON</label><input value={syncForm.ClientPayloadJson} onChange={e => setSyncForm({ ...syncForm, ClientPayloadJson: e.target.value })} /></div>
              <div className="field"><label>Server Payload JSON</label><input value={syncForm.ServerPayloadJson} onChange={e => setSyncForm({ ...syncForm, ServerPayloadJson: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Ghi nhận Xung đột Offline</button></div>
          </form>

          <div className="card">
            <h2>Danh sách Xung đột Đồng bộ ({syncData.items.length} · {syncData.openCount} OPEN)</h2>
            <DataTable
              rows={syncData.items}
              onRowClick={r => setDrawerItem({ kind: 'sync', data: r })}
              exportTitle="Hang doi Xung dot Dong bo Offline"
              columns={[
                { key: 'ConflictCode', label: 'Mã XĐ', render: s => <b className="mono">{s.ConflictCode}</b> },
                { key: 'EntityName', label: 'Bảng dữ liệu' },
                { key: 'RecordKey', label: 'Khóa bản ghi', render: s => <span className="mono">{s.RecordKey}</span> },
                { key: 'DeviceId', label: 'Thiết bị', render: s => <span className="mono">{s.DeviceId}</span> },
                { key: 'ClientVersion', label: 'Ver (C/S)', render: s => `v${s.ClientVersion} vs v${s.ServerVersion}` },
                { key: 'ConflictStatus', label: 'Trạng thái', render: s => <span className={`badge ${s.ConflictStatus === 'OPEN' ? 'warn' : 'ok'}`}>{s.ConflictStatus}</span> }
              ]}
              renderActions={s => s.ConflictStatus === 'OPEN' && (
                <div className="toolbar-group">
                  <button type="button" className="secondary sm" onClick={() => resolveConflict(s.Id, 'RESOLVED_SERVER')}>Giữ Server</button>
                  <button type="button" className="ok sm" onClick={() => resolveConflict(s.Id, 'MERGED')}>Hợp nhất</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'releases' && (
        <>
          <div className="kpi-grid">
            <div className="kpi"><div className="kpi-label">Sự kiện đã ghi nhận</div><div className="kpi-val">{fmtNum(ts.totalEvents)}</div></div>
            <div className="kpi"><div className="kpi-label">Sự cố đang mở</div><div className="kpi-val" style={{ color: 'var(--warn)' }}>{fmtNum(ts.openCrashes)}</div></div>
            <div className="kpi"><div className="kpi-label">Độ trễ Telemetry TB</div><div className="kpi-val">{ts.avgLatencyMs || 0} ms</div></div>
          </div>

          <form className="card" onSubmit={createRelease}>
            <h2>Phát hành Phiên bản Ứng dụng Hyundai Me mới (Staged Rollout)</h2>
            <div className="form-grid">
              <div className="field"><label>Nền tảng</label><select value={relForm.Platform} onChange={e => setRelForm({ ...relForm, Platform: e.target.value })}><option value="IOS">iOS</option><option value="ANDROID">Android</option><option value="IPADOS">iPadOS</option></select></div>
              <div className="field"><label>Số phiên bản *</label><input required value={relForm.VersionName} onChange={e => setRelForm({ ...relForm, VersionName: e.target.value })} placeholder="4.9.1" /></div>
              <div className="field"><label>Build #</label><input type="number" value={relForm.BuildNumber} onChange={e => setRelForm({ ...relForm, BuildNumber: e.target.value })} /></div>
              <div className="field"><label>Rollout (%)</label><input type="number" min="1" max="100" value={relForm.RolloutPercent} onChange={e => setRelForm({ ...relForm, RolloutPercent: e.target.value })} /></div>
              <div className="field"><label>Ghi chú phát hành</label><input value={relForm.ReleaseNotes} onChange={e => setRelForm({ ...relForm, ReleaseNotes: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Tạo bản phát hành Mobile</button></div>
          </form>

          <div className="card">
            <h2>Quản trị Triển khai Phiên bản App ({releases.length})</h2>
            <DataTable
              rows={releases}
              exportTitle="Quan tri Phat hanh Phien ban App"
              columns={[
                { key: 'Platform', label: 'HĐH', render: r => <span className="pill">{r.Platform}</span> },
                { key: 'VersionName', label: 'Version', render: r => <b className="mono">v{r.VersionName} (#{r.BuildNumber})</b> },
                { key: 'RolloutPercent', label: 'Rollout %', align: 'right', render: r => <b>{r.RolloutPercent}%</b> },
                { key: 'ReleaseStage', label: 'Giai đoạn', render: r => <span className={`badge ${r.ReleaseStage === 'PROD_100' ? 'ok' : r.ReleaseStage === 'PAUSED' ? 'err' : 'info'}`}>{r.ReleaseStage}</span> },
                { key: 'ForceUpdateFlag', label: 'Ép cập nhật', render: r => r.ForceUpdateFlag ? <span className="badge warn">Bắt buộc</span> : 'Tùy chọn' },
                { key: 'ReleaseNotes', label: 'Ghi chú' }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  {r.RolloutPercent < 100 && <button type="button" className="ok sm" onClick={() => promoteRelease(r, 100, 'PROD_100')}>100% Prod</button>}
                  <button type="button" className="ghost sm" onClick={() => toggleForceUpdate(r)}>{r.ForceUpdateFlag ? 'Bỏ ép' : 'Ép nâng cấp'}</button>
                </div>
              )}
            />
          </div>

          <div className="card">
            <h2>Phân tích Crash &amp; Hiệu năng Telemetry ({telemetry.items.length})</h2>
            <DataTable
              rows={telemetry.items}
              exportTitle="Phan tich Crash Telemetry Mobile"
              columns={[
                { key: 'EventCode', label: 'Mã sự cố', render: t => <b className="mono">{t.EventCode}</b> },
                { key: 'Platform', label: 'HĐH' },
                { key: 'AppVersion', label: 'Ver' },
                { key: 'ScreenName', label: 'Màn hình', render: t => <span className="mono">{t.ScreenName}</span> },
                { key: 'ErrorSummary', label: 'Chi tiết lỗi' },
                { key: 'Occurrences', label: 'Số lần', align: 'right' },
                { key: 'LatencyMs', label: 'Latency (ms)', align: 'right' },
                { key: 'Status', label: 'Trạng thái', render: t => <span className={`badge ${t.Status === 'RESOLVED' ? 'ok' : 'warn'}`}>{t.Status}</span> }
              ]}
              renderActions={t => t.Status !== 'RESOLVED' && (
                <button type="button" className="ok sm" onClick={async () => { const r = await apiPost(`/api/v1/mobile/telemetry/${t.Id}/resolve`, {}); setFlash({ ok: true, msg: r.message }); await loadTab('releases'); }}>Đóng lỗi</button>
              )}
            />
          </div>
        </>
      )}

      {tab === 'dealer-kpi' && (
        <>
          <div className="card">
            <div className="card-header"><h2 className="card-title">Doanh thu Xưởng theo Đại lý (triệu VNĐ)</h2></div>
            <EnterpriseBarChart data={dealerChart} height={220} />
          </div>
          <div className="card">
            <h2>Bảng điều hành KPI Mobile theo Đại lý 3S ({dealerKpis.length})</h2>
            <DataTable
              rows={dealerKpis}
              exportTitle="Dealer Mobile KPI Console"
              columns={[
                { key: 'DealerCode', label: 'Mã ĐL', render: d => <b className="mono">{d.DealerCode}</b> },
                { key: 'DealerName', label: 'Đại lý 3S' },
                { key: 'ActiveDevices', label: 'Thiết bị MDM', align: 'right', render: d => `${d.ActiveDevices}/${d.TotalDevices}` },
                { key: 'MobileBookings', label: 'Lịch hẹn', align: 'right' },
                { key: 'ShowUpPct', label: 'Show-up %', align: 'right', render: d => (d.ShowUpPct == null ? 'Chưa có' : `${d.ShowUpPct}%`) },
                { key: 'RepairOrders', label: 'Số RO', align: 'right' },
                { key: 'RoRevenueVnd', label: 'Doanh thu RO', align: 'right', render: d => <b>{fmtVnd(d.RoRevenueVnd)}</b> },
                { key: 'AvgCsat', label: 'CSAT', align: 'right', render: d => (d.AvgCsat == null ? 'Chưa có' : <span className="badge ok">{d.AvgCsat} ★</span>) },
                { key: 'OpenVocTickets', label: 'VOC Mở', align: 'right' },
                { key: 'OpenSyncConflicts', label: 'Sync Lỗi', align: 'right' }
              ]}
            />
          </div>
        </>
      )}

      {drawerItem?.kind === 'sync' && (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={drawerItem.data.ConflictCode}
          title={`Xung đột ${drawerItem.data.EntityName} (${drawerItem.data.RecordKey})`}
          subtitle={`Thiết bị ${drawerItem.data.DeviceId} · Đại lý ${drawerItem.data.DealerCode}`}
          badges={[{ label: drawerItem.data.ConflictStatus, tone: drawerItem.data.ConflictStatus === 'OPEN' ? 'warn' : 'ok' }]}
          sections={[
            {
              title: 'So sánh Dữ liệu Client vs Server',
              items: [
                { label: 'Client Version', value: `v${drawerItem.data.ClientVersion}`, mono: true },
                { label: 'Server Version', value: `v${drawerItem.data.ServerVersion}`, mono: true },
                { label: 'Client Payload JSON', value: drawerItem.data.ClientPayloadJson, mono: true, full: true },
                { label: 'Server Payload JSON', value: drawerItem.data.ServerPayloadJson, mono: true, full: true }
              ]
            }
          ]}
          actions={drawerItem.data.ConflictStatus === 'OPEN' && (
            <>
              <button type="button" className="btn ghost sm" onClick={() => resolveConflict(drawerItem.data.Id, 'RESOLVED_CLIENT')}>Chọn bản Client</button>
              <button type="button" className="btn secondary sm" onClick={() => resolveConflict(drawerItem.data.Id, 'RESOLVED_SERVER')}>Giữ bản Server</button>
              <button type="button" className="btn ok sm" onClick={() => resolveConflict(drawerItem.data.Id, 'MERGED')}>Hợp nhất (Merge)</button>
            </>
          )}
        />
      )}
    </div>
  );
}
