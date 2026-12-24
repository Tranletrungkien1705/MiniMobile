/**
 * @fileoverview Màn hình Tổng quan Điều hành Dịch vụ & Hội viên.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiPut, callGateway, exportTable, fmtNum, fmtVnd } from '../api';
import DetailDrawer from '../components/DetailDrawer';
import { VinaScene } from '../scene/VinaScene.jsx';
import { useVinaPageExport, VinaWorkflowMap } from '../vinacore-ui/index.js';

const loadScene = () => import('../scene/phonewall.js');
/** Mỗi điện thoại một phần việc; máy cuối là số lớn của trang. */
const PHONES = [
  { label: 'Lịch hẹn chờ xác nhận', unit: 'chờ xác nhận', to: 'appointments', of: (k) => k.appPending },
  { label: 'Xe đang ở xưởng', unit: 'xe đang sửa', to: 'service-ops:ro-crud', of: (k) => k.roInProgress },
  { label: 'Hồ sơ hội viên chờ duyệt', unit: 'hồ sơ chờ duyệt', to: 'memberships', of: (k) => k.regPending },
  { label: 'Điểm khách đang giữ', unit: 'điểm khả dụng', to: 'loyalty:cards', of: (k) => k.pointsAvailTotal },
  { label: 'Hợp đồng bán xe', unit: 'hợp đồng', to: 'sales-reports:deals', of: (k) => k.dealCount },
  { label: 'Bản ghi chờ đồng bộ', unit: 'bản ghi lệch', to: 'mobile:sync', of: (k, m) => m.syncConflicts },
  { label: 'Thiết bị đang hoạt động', unit: 'đang hoạt động', to: 'mobile:devices', of: (k, m) => m.devices }
];
const FLEET = [
  ['Đặt hàng đại lý', 'https://minidms-v2.onrender.com'], ['Kho phụ tùng', 'https://miniwms-iegk.onrender.com'], ['Showroom', 'https://minishowroom-b4f4.onrender.com'],
  ['Xưởng dịch vụ', 'https://miniservice-ev12.onrender.com'], ['Bảo hiểm xe', 'https://miniinsurance-n1vy.onrender.com'], ['Truy xuất nguồn gốc', 'https://minitrace-pfb4.onrender.com']
];
const Wait = () => <i className="pw-wait" aria-label="Đang tải" />;

const APP_STEPS = ['Chờ xác nhận', 'Đã xác nhận', 'Hoàn tất'];
const MEMBER_STEPS = ['Chờ duyệt', 'Đã duyệt', 'Đã chuyển DMS'];
const RO_STEPS = ['Tiếp nhận', 'Đang sửa', 'Sửa xong', 'Kiểm tra', 'Giao xe'];

function getAppStepIdx(status) {
  if (status === '2') return 1;
  if (status === '0') return 2;
  return 0;
}

function getMemberStepIdx(reg) {
  if (!reg) return 0;
  if (reg.FlagIsSyncDMS === '1') return 3;
  if (reg.ReqMemberRegisterStatus === 'FINISH') return 2;
  if (reg.ReqMemberRegisterStatus === 'APPROVE') return 1;
  return 0;
}

function getRoStepIdx(statusCode) {
  switch ((statusCode || '').toUpperCase()) {
    case 'FNS': return 5;
    case 'CEND': return 3;
    case 'RPRD': return 2;
    case 'INGA': return 1;
    default: return 0;
  }
}

/**
 * Trang chủ Dashboard tổng hợp KPI, biểu đồ SVG, danh sách chờ duyệt có Click-to-Detail và hệ sinh thái dịch vụ.
 * @param {object} props
 * @param {(pageId: string) => void} props.onNavigate Hàm chuyển phân hệ trong SPA
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ thanh trên
 * @returns {JSX.Element}
 */
export default function DashboardPage({ onNavigate, globalSearch, session }) {
  const [data, setData] = useState(null);
  const [platformMeta, setPlatformMeta] = useState({ devices: null, syncConflicts: null });
  const [failed, setFailed] = useState('');
  const [flash, setFlash] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [drawer, setDrawer] = useState(null); // { kind: 'app'|'reg'|'ro', row, detail }

  const load = useCallback(async () => {
    setFailed('');
    apiGet('/api/v1/mobile/devices').then(r => setPlatformMeta(m => ({ ...m, devices: r.activeCount ?? null }))).catch(() => setPlatformMeta(m => ({ ...m, devices: undefined })));
    apiGet('/api/v1/mobile/sync-conflicts').then(r => setPlatformMeta(m => ({ ...m, syncConflicts: r.openCount ?? null }))).catch(() => setPlatformMeta(m => ({ ...m, syncConflicts: undefined })));
    try { setData(await apiGet('/api/ops/dashboard')); } catch (e) { setFailed(e.message || 'máy chủ không trả lời'); }
  }, []);

  useEffect(() => { load(); }, [session?.authenticated]);

  const confirmApp = async (appNo) => {
    setActionBusy(true);
    try {
      await apiPut(`/api/AppointmentService/ServiceApp/${encodeURIComponent(appNo)}/confirm`);
      setFlash({ ok: true, msg: `Đã xác nhận lịch hẹn ${appNo}` });
      await load();
      if (drawer?.kind === 'app' && drawer.row?.AppNo === appNo) {
        setDrawer(prev => prev ? {
          ...prev,
          row: { ...prev.row, AppStatus: '2' },
          detail: prev.detail ? { ...prev.detail, AppStatus: '2' } : null
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const convertAppToRo = async (app) => {
    setActionBusy(true);
    try {
      const res = await apiPost(`/api/ops/appointments/${encodeURIComponent(app.AppNo)}/convert-ro`, {});
      setFlash({ ok: true, msg: res.message || `Đã chuyển lịch hẹn ${app.AppNo} sang Xưởng RO (${res.item?.RONo})` });
      setDrawer(null);
      await load();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const approveReg = async (codeSys) => {
    setActionBusy(true);
    try {
      const res = await callGateway('/api/Membership/ReqMemberRegisterUpdStatus', {
        Req_MemberRegister: { ReqMemberRegisterCodeSys: codeSys, ReqMemberRegisterStatus: 'APPROVE' }
      });
      if (!res?.Success) throw new Error(res?.Message || 'Lỗi duyệt hồ sơ');
      setFlash({ ok: true, msg: `Đã duyệt đăng ký hội viên ${codeSys}` });
      await load();
      if (drawer?.kind === 'reg' && drawer.row?.ReqMemberRegisterCodeSys === codeSys) {
        const fresh = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`).catch(() => null);
        setDrawer(prev => prev ? {
          ...prev,
          row: { ...prev.row, ReqMemberRegisterStatus: 'APPROVE' },
          detail: fresh || prev.detail
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const syncDms = async (codeSys) => {
    setActionBusy(true);
    try {
      await apiPost(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}/sync-dms`, {});
      setFlash({ ok: true, msg: `Đã cấp thẻ và đánh dấu chuyển DMS cho hồ sơ ${codeSys}` });
      await load();
      if (drawer?.kind === 'reg' && drawer.row?.ReqMemberRegisterCodeSys === codeSys) {
        const fresh = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`).catch(() => null);
        setDrawer(prev => prev ? {
          ...prev,
          row: { ...prev.row, FlagIsSyncDMS: '1' },
          detail: fresh || prev.detail
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const advanceRoStatus = async (roid, nextStatus) => {
    setActionBusy(true);
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(roid)}/advance`, { StatusCode: nextStatus });
      const item = res?.item || res;
      const statusCode = item?.StatusCode || nextStatus;
      const statusName = item?.StatusName || nextStatus;
      setFlash({ ok: true, msg: res?.message || `Lệnh sửa chữa #${roid} đã chuyển sang ${statusName}` });
      await load();
      if (drawer?.kind === 'ro' && drawer.row?.ROID === roid) {
        setDrawer(prev => prev ? {
          ...prev,
          row: { ...prev.row, ...(item || {}), StatusCode: statusCode, StatusName: statusName || prev.row.StatusName },
          detail: prev.detail ? { ...prev.detail, ...(item || {}), StatusCode: statusCode, StatusName: statusName || prev.detail.StatusName } : null
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const openAppDrawer = async (row) => {
    setDrawer({ kind: 'app', row, detail: row });
    try {
      const full = await apiGet(`/api/AppointmentService/ServiceApp/${encodeURIComponent(row.AppNo)}`);
      setDrawer(prev => prev?.kind === 'app' && prev.row?.AppNo === row.AppNo ? { ...prev, detail: full } : prev);
    } catch (err) { console.warn('[VinaCore]', err?.message || err); }
  };

  const openRegDrawer = async (row) => {
    setDrawer({ kind: 'reg', row, detail: { Req_MemberRegister: row } });
    try {
      const full = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(row.ReqMemberRegisterCodeSys)}`);
      setDrawer(prev => prev?.kind === 'reg' && prev.row?.ReqMemberRegisterCodeSys === row.ReqMemberRegisterCodeSys ? { ...prev, detail: full } : prev);
    } catch (err) { console.warn('[VinaCore]', err?.message || err); }
  };

  const openRoDrawer = async (row) => {
    setDrawer({ kind: 'ro', row, detail: row });
    try {
      const res = await apiGet(`/api/ops/repair-orders?q=${encodeURIComponent(row.RONo || row.ROID)}`);
      const match = (res.items || []).find(x => x.ROID === row.ROID) || res.items?.[0];
      if (match) {
        setDrawer(prev => prev?.kind === 'ro' && prev.row?.ROID === row.ROID ? { ...prev, detail: match } : prev);
      }
    } catch (err) { console.warn('[VinaCore]', err?.message || err); }
  };

  const k = data?.kpis || {};
  const q = (globalSearch || '').trim().toLowerCase();
  const pendingApps = (data?.pendingApps || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));
  const pendingRegs = (data?.pendingRegs || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));
  const recentRos = (data?.recentRos || []).filter(x => !q || JSON.stringify(x).toLowerCase().includes(q));

  useVinaPageExport({
    title: 'Tổng quan Điều hành Dịch vụ & Hội viên',
    onExportExcel: () => {
      const kpiRows = [
        { Metric: 'Lịch hẹn dịch vụ (Tổng / Chờ XN)', Value: `${fmtNum(k.appTotal)} (${fmtNum(k.appPending)} chờ)` },
        { Metric: 'Đăng ký hội viên (Tổng / Chờ duyệt)', Value: `${fmtNum(k.regTotal)} (${fmtNum(k.regPending)} chờ)` },
        { Metric: 'Lệnh sửa chữa RO (Tổng / Đang xử lý)', Value: `${fmtNum(k.roTotal)} (${fmtNum(k.roInProgress)} đang sửa)` },
        { Metric: 'Doanh thu RO', Value: fmtVnd(k.roRevenue) },
        { Metric: 'Thẻ hội viên & Điểm khả dụng', Value: `${fmtNum(k.cardCount)} thẻ · ${fmtNum(k.pointsAvailTotal)} điểm` },
        { Metric: 'Hợp đồng bán xe', Value: `${fmtNum(k.dealCount)} HĐ` }
      ];
      return exportTable('xlsx', {
        title: 'Tổng quan Điều hành Dịch vụ & Hội viên (KPI)',
        subtitle: `Lịch hẹn chờ: ${pendingApps.length} · Hội viên chờ: ${pendingRegs.length} · RO gần đây: ${recentRos.length}`,
        fileName: 'tong-quan-dieu-hanh-minimobile',
        columns: [
          { key: 'Metric', label: 'Chỉ số điều hành' },
          { key: 'Value', label: 'Giá trị hiện tại', align: 'right' }
        ],
        rows: kpiRows
      });
    },
    onExportPdf: () => {
      const cols = [
        { key: 'RONo', label: 'Số RO' },
        { key: 'CustomerName', label: 'Khách hàng' },
        { key: 'PlateNo', label: 'Biển số' },
        { key: 'ModelCode', label: 'Model' },
        { key: 'DealerCode', label: 'Đại lý' },
        { key: 'StatusName', label: 'Trạng thái' },
        { key: 'Fee', label: 'Phí KH', align: 'right' }
      ];
      return exportTable('pdf', {
        title: 'TỔNG QUAN ĐIỀU HÀNH DỊCH VỤ & HỘI VIÊN',
        subtitle: `Lịch hẹn: ${fmtNum(k.appTotal)} | Hội viên: ${fmtNum(k.regTotal)} | RO: ${fmtNum(k.roTotal)} | Doanh thu RO: ${fmtVnd(k.roRevenue)}`,
        fileName: 'tong-quan-dieu-hanh-minimobile',
        columns: cols,
        rows: recentRos.map(r => ({ ...r, Fee: fmtVnd(r.Fee) }))
      });
    }
  }, [k, pendingApps, pendingRegs, recentRos]);

  const ready = data?.kpis;
  const read = (p) => (p.to.startsWith('mobile:') || ready ? p.of(k, platformMeta) : null);
  const show = (v) => (v === undefined || (v === null && failed) ? '–' : v === null ? <Wait /> : fmtNum(v));
  const screens = useMemo(() => ({ screens: PHONES.map(p => { const v = p.to.startsWith('mobile:') || data?.kpis ? p.of(data?.kpis || {}, platformMeta) : null; return v == null ? null : { value: fmtNum(v), note: p.unit }; }) }), [data, platformMeta]);
  const items = PHONES.map(p => { const v = read(p); return { label: p.label, note: v == null ? '' : `${fmtNum(v)} ${p.unit}` }; });
  const ranks = (data?.cardRankBreakdown || []).map((x, n) => ({ ...x, tone: ['#6b4cae', '#b4823a', '#8b8f9d'][n] }));
  const rankTotal = ranks.reduce((n, x) => n + x.value, 0);

  const renderDrawer = () => {
    if (!drawer) return null;

    if (drawer.kind === 'app') {
      const d = drawer.detail || drawer.row || {};
      const st = d.AppStatus || '1';
      return (
        <DetailDrawer
          open
          onClose={() => setDrawer(null)}
          code={d.AppNo}
          title={d.CustomerName || 'Phiếu hẹn dịch vụ'}
          subtitle={`${d.PlateNo || '—'} · ${d.ModelCode || 'Hyundai'} · ${d.DealerCode || ''}`}
          badges={[
            {
              label: st === '2' ? 'Đã xác nhận' : st === '1' ? 'Chờ xác nhận' : 'Đã hủy',
              tone: st === '2' ? 'ok' : st === '1' ? 'warn' : 'err'
            }
          ]}
          stepper={{
            title: 'Tiến trình lịch hẹn dịch vụ',
            steps: st === '0' ? ['Chờ xác nhận', 'Đã xác nhận', 'Đã hủy'] : APP_STEPS,
            currentIdx: getAppStepIdx(st),
            canceled: st === '0'
          }}
          sections={[
            {
              title: 'Thông tin khách hàng',
              items: [
                { label: 'Tên khách hàng', value: d.CustomerName },
                { label: 'Số điện thoại', value: d.CustomerMobile, mono: true },
                { label: 'CCCD/CMND', value: d.CustomerIDCardNo, mono: true },
                { label: 'Nguồn đặt hẹn', value: d.Source || 'HYUNDAIME' },
                { label: 'Địa chỉ', value: d.CustomerAddress, full: true }
              ]
            },
            {
              title: 'Thông tin xe & Lịch hẹn',
              items: [
                { label: 'Biển số xe', value: d.PlateNo, mono: true },
                { label: 'Dòng xe / Hãng', value: `${d.TradeMarkCode || 'HYUNDAI'} · ${d.ModelCode || '—'}` },
                { label: 'Ngày giờ hẹn', value: d.AppDateTime, mono: true },
                { label: 'Khung giờ', value: d.AppTime, mono: true },
                { label: 'Cố vấn dịch vụ', value: d.CVDVName || d.CVDVCode },
                { label: 'Đại lý tiếp nhận', value: d.DealerCode, mono: true },
                { label: 'Yêu cầu dịch vụ', value: d.CusRequest, full: true }
              ]
            }
          ]}
          actions={
            <>
              {st === '1' && (
                <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => confirmApp(d.AppNo)}>
                  Xác nhận lịch hẹn
                </button>
              )}
              <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => convertAppToRo(d)}>
                Chuyển sang Xưởng RO
              </button>
              <button type="button" className="btn ghost sm" onClick={() => { setDrawer(null); onNavigate('appointments'); }}>
                Mở Đặt hẹn
              </button>
            </>
          }
        />
      );
    }

    if (drawer.kind === 'reg') {
      const reg = drawer.detail?.Req_MemberRegister || drawer.row || {};
      const st = reg.ReqMemberRegisterStatus || 'PENDING';
      const synced = reg.FlagIsSyncDMS === '1';
      return (
        <DetailDrawer
          open
          onClose={() => setDrawer(null)}
          code={reg.ReqMemberRegisterCodeSys}
          title={reg.CustomerName || 'Hồ sơ đăng ký hội viên'}
          subtitle={`${reg.CarNo || '—'} · ${reg.ModelName || 'Hyundai'} · Đại lý ${reg.DLCodeRegis || '—'}`}
          badges={[
            { label: st === 'FINISH' ? 'Hoàn tất' : st === 'APPROVE' ? 'Đã duyệt' : st === 'PENDING' ? 'Chờ duyệt' : st === 'CANCEL' ? 'Đã hủy' : st === 'REJECT' ? 'Từ chối' : st, tone: st === 'FINISH' ? 'ok' : st === 'APPROVE' ? 'info' : st === 'PENDING' ? 'warn' : 'err' },
            { label: synced ? 'Đã chuyển DMS' : 'Chưa chuyển DMS', tone: synced ? 'ok' : 'neutral' }
          ]}
          stepper={{
            title: 'Quy trình phê duyệt & Đồng bộ DMS',
            steps: MEMBER_STEPS,
            currentIdx: getMemberStepIdx(reg),
            canceled: st === 'CANCEL' || st === 'REJECT'
          }}
          sections={[
            {
              title: 'Hồ sơ hội viên',
              items: [
                { label: 'Khách hàng', value: reg.CustomerName },
                { label: 'Số điện thoại', value: reg.CustomerPhoneNo, mono: true },
                { label: 'Ngày sinh', value: reg.CustomerDateOfBirth, mono: true },
                { label: 'Giới tính', value: reg.GenderName || reg.GenderCode },
                { label: 'CCCD/MST', value: reg.CustomerIDNo, mono: true },
                { label: 'Email', value: reg.CustomerEmail },
                { label: 'Địa chỉ', value: [reg.CustomerAddress, reg.DistrictName, reg.ProvinceName].filter(Boolean).join(', '), full: true }
              ]
            },
            {
              title: 'Thông tin xe & Đại lý đăng ký',
              items: [
                { label: 'Biển số xe', value: reg.CarNo, mono: true },
                { label: 'Số khung (VIN)', value: reg.VIN, mono: true },
                { label: 'Hãng xe', value: reg.TradeMarkName },
                { label: 'Dòng xe', value: reg.ModelName },
                { label: 'Đại lý đăng ký', value: reg.DLCodeRegis, mono: true },
                { label: 'HV giới thiệu', value: reg.MemberNoIntro, mono: true },
                { label: 'Ghi chú', value: reg.Remark, full: true }
              ]
            }
          ]}
          actions={
            <>
              {st === 'PENDING' && (
                <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => approveReg(reg.ReqMemberRegisterCodeSys)}>
                  Duyệt đăng ký hội viên
                </button>
              )}
              {!synced && st !== 'REJECT' && st !== 'CANCEL' && (
                <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => syncDms(reg.ReqMemberRegisterCodeSys)}>
                  Đồng bộ DMS
                </button>
              )}
              <button type="button" className="btn ghost sm" onClick={() => { setDrawer(null); onNavigate('memberships'); }}>
                Mở hồ sơ đầy đủ
              </button>
            </>
          }
        />
      );
    }

    if (drawer.kind === 'ro') {
      const ro = drawer.detail || drawer.row || {};
      const fee = ro.CustomerFee ?? ro.Fee ?? 0;
      return (
        <DetailDrawer
          open
          onClose={() => setDrawer(null)}
          code={ro.RONo || `RO #${ro.ROID}`}
          title={ro.CustomerName || 'Lệnh sửa chữa'}
          subtitle={`${ro.PlateNo || '—'} · ${ro.ModelName || ro.ModelCode || 'Hyundai'} · ${ro.DealerCode || ''}`}
          badges={[
            { label: `${ro.StatusCode} · ${ro.StatusName || ''}`, tone: ro.StatusCode === 'FNS' ? 'ok' : 'info' }
          ]}
          stepper={{
            title: 'Tiến trình Xưởng dịch vụ',
            steps: RO_STEPS,
            currentIdx: getRoStepIdx(ro.StatusCode)
          }}
          sections={[
            {
              title: 'Xe & Khách hàng',
              items: [
                { label: 'Mã RO / ROID', value: `${ro.RONo} (#${ro.ROID})`, mono: true },
                { label: 'Khách hàng', value: ro.CustomerName },
                { label: 'SĐT', value: ro.CustomerMobile, mono: true },
                { label: 'Biển số', value: ro.PlateNo, mono: true },
                { label: 'Số khung (VIN)', value: ro.VIN, mono: true },
                { label: 'Số KM', value: ro.KM ? `${fmtNum(ro.KM)} km` : '—', mono: true },
                { label: 'Yêu cầu dịch vụ', value: ro.CusRequest, full: true }
              ]
            },
            {
              title: 'Cố vấn & Chi phí dự kiến',
              items: [
                { label: 'Cố vấn tiếp nhận', value: ro.Creator || ro.CreatorCode },
                { label: 'Đại lý xưởng', value: ro.DealerCode, mono: true },
                { label: 'Ngày nhắc bảo dưỡng', value: ro.ReminderMaintanceDate, mono: true },
                { label: 'Phí khách hàng (sau VAT)', value: fmtVnd(fee), mono: true }
              ]
            }
          ]}
          actions={
            <>
              {!['INGA', 'RPRD', 'CEND', 'FNS', 'PAID', 'VOIDED'].includes(ro.StatusCode) && (
                <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => advanceRoStatus(ro.ROID, 'INGA')}>
                  Chuyển Đang sửa
                </button>
              )}
              {!['FNS', 'PAID', 'VOIDED'].includes(ro.StatusCode) && (
                <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => advanceRoStatus(ro.ROID, 'FNS')}>
                  Hoàn tất &amp; Giao xe
                </button>
              )}
              <button type="button" className="btn ghost sm" onClick={() => { setDrawer(null); onNavigate('service-ops:ro-crud'); }}>
                Mở Xưởng RO
              </button>
            </>
          }
        />
      );
    }

    return null;
  };

  const mobilePipelineSteps = [
    {
      id: 'mob-b1',
      stepNo: 1,
      phase: 'input',
      title: 'Quản lý Thiết bị MDM & Tài khoản Sales',
      subtitle: 'Cấp phép iPad/iPhone Showroom, MDM Policy & đồng bộ tài khoản TVBH',
      role: 'Quản trị',
      count: platformMeta.devices ?? 0,
      countLabel: 'thiết bị',
      status: 'ok',
      route: 'mobile:devices'
    },
    {
      id: 'mob-b2',
      stepNo: 2,
      phase: 'input',
      title: 'Đồng bộ Bảng giá, 0% LPTB EV & Tồn kho',
      subtitle: 'Cập nhật giá niêm yết, ưu đãi 0% LPTB xe điện EV & tồn kho toàn quốc',
      role: 'Vận hành',
      count: k.carModelCount || 0,
      countLabel: 'dòng xe',
      status: 'ok',
      route: 'showroom:fees'
    },
    {
      id: 'mob-b3',
      stepNo: 3,
      phase: 'process',
      title: 'Check-in Hiện trường & Thu thập Lead',
      subtitle: 'Quét biển số tiếp nhận dịch vụ & thu thập Lead khách hàng ngoài showroom',
      role: 'TVBH',
      count: k.appPending || 0,
      countLabel: 'chờ xử lý',
      status: (k.appPending || 0) > 0 ? 'warn' : 'ok',
      route: 'mobile:gateway',
      passLabel: 'Bước 4 · Dự toán & Lái thử',
      passRoute: 'showroom:test-drive',
      failLabel: 'Quản lý Lịch hẹn',
      failRoute: 'appointments'
    },
    {
      id: 'mob-b4',
      stepNo: 4,
      phase: 'process',
      title: 'Dự toán Lăn bánh & Lái thử Mobile',
      subtitle: 'Tính chi phí lăn bánh theo tỉnh/TP, xoay 360° & đăng ký lái thử',
      role: 'TVBH',
      count: k.programActiveCount || 0,
      countLabel: 'ưu đãi',
      status: 'ok',
      route: 'showroom:test-drive'
    },
    {
      id: 'mob-b5',
      stepNo: 5,
      phase: 'approve',
      title: 'Gửi Yêu cầu Đặt cọc & Duyệt Trực tuyến',
      subtitle: 'Lập hợp đồng đặt cọc trên máy tính bảng & duyệt hồ sơ hội viên trực tuyến',
      role: 'TPKD',
      count: k.regPending || 0,
      countLabel: 'chờ duyệt',
      status: (k.regPending || 0) > 0 ? 'warn' : 'ok',
      route: 'sales-reports:deals',
      passLabel: 'Bước 6 · Đồng bộ DMS',
      passRoute: 'mobile:sync',
      failLabel: 'Xử lý Hồ sơ Hội viên',
      failRoute: 'memberships'
    },
    {
      id: 'mob-b6',
      stepNo: 6,
      phase: 'finance',
      title: 'Đồng bộ Đơn về DMS/Showroom',
      subtitle: 'Giải quyết xung đột hàng đợi ngoại tuyến & đồng bộ đơn hàng về DMS 3S',
      role: 'Điều phối',
      count: (platformMeta.syncConflicts || 0) + (k.regUnsynced || 0),
      countLabel: 'chờ đồng bộ',
      status: ((platformMeta.syncConflicts || 0) + (k.regUnsynced || 0)) > 0 ? 'warn' : 'ok',
      route: 'mobile:sync',
      passLabel: 'Bước 7 · Hiệu suất & KPI',
      passRoute: 'mobile:dealer-kpi',
      failLabel: 'Kiểm tra Xưởng RO',
      failRoute: 'service-ops:ro-crud'
    },
    {
      id: 'mob-b7',
      stepNo: 7,
      phase: 'done',
      title: 'Hiệu suất Bán hàng Hiện trường & Giám sát',
      subtitle: 'Theo dõi chỉ số di động đại lý, nhật ký sự cố & 14 báo cáo điều hành',
      role: 'Quản lý',
      count: k.dealCount || 0,
      countLabel: 'HĐ bán xe',
      status: 'ok',
      route: 'mobile:dealer-kpi'
    }
  ];

  const problem = failed ? <p className="pw-err" role="alert">Chưa tải được: {failed} <button type="button" onClick={load}>Thử lại</button></p> : null;

  return (
    <div className="pw" data-dash="tap-chi">
      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`} role="status">
          <span>{flash.msg}</span>
          <button type="button" className="btn ghost xs" aria-label="Đóng thông báo" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <section className="pw-cover">
        <header>
          <h1>Thiết bị đang hoạt động</h1>
          <p className="pw-big">{show(platformMeta.devices)}</p>
          <button type="button" className="pw-main" onClick={() => onNavigate('appointments')}>Xác nhận lịch hẹn</button>
        </header>
        <div className="pw-scene"><VinaScene load={loadScene} data={screens} items={items} onPick={n => onNavigate(PHONES[n].to)} label="Bảy điện thoại, mỗi máy một phần việc" /></div>
        <ul className="pw-index">
          {PHONES.slice(0, 6).map(p => <li key={p.label}><button type="button" onClick={() => onNavigate(p.to)}><b>{show(read(p))}</b><span>{p.label}</span></button></li>)}
        </ul>
      </section>
      {problem}

      <div className="pw-spread">
        <section className="pw-a">
          <header><h2>Khách đang chờ hẹn</h2><button type="button" onClick={() => onNavigate('appointments')}>Tất cả lịch hẹn</button></header>
          {!data && !failed ? <Wait /> : null}
          {data && !pendingApps.length ? <p className="pw-none">Đã xác nhận hết lịch hẹn.</p> : null}
          <ul className="pw-people">
            {pendingApps.slice(0, 5).map(a => (
              <li key={a.AppNo}>
                <button type="button" className="pw-open" onClick={() => openAppDrawer(a)}><strong>{a.CustomerName}</strong><span>{a.PlateNo} · {a.ModelCode}</span><time>{String(a.AppDateTime || '').slice(0, 16)}</time></button>
                <button type="button" className="pw-do" disabled={actionBusy} onClick={() => confirmApp(a.AppNo)}>Xác nhận</button>
              </li>
            ))}
          </ul>
        </section>
        <section className="pw-b">
          <header><h2>Hồ sơ hội viên</h2><button type="button" onClick={() => onNavigate('memberships')}>Tất cả hồ sơ</button></header>
          {!data && !failed ? <Wait /> : null}
          {data && !pendingRegs.length ? <p className="pw-none">Không còn hồ sơ chờ.</p> : null}
          <ul className="pw-people">
            {pendingRegs.slice(0, 5).map(x => (
              <li key={x.ReqMemberRegisterCodeSys}>
                <button type="button" className="pw-open" onClick={() => openRegDrawer(x)}><strong>{x.CustomerName}</strong><span>{x.CarNo} · {x.ModelName}</span></button>
                {x.ReqMemberRegisterStatus === 'PENDING'
                  ? <button type="button" className="pw-do" disabled={actionBusy} onClick={() => approveReg(x.ReqMemberRegisterCodeSys)}>Duyệt</button>
                  : <button type="button" className="pw-do" disabled={actionBusy} onClick={() => syncDms(x.ReqMemberRegisterCodeSys)}>Đồng bộ</button>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="pw-shop">
        <header><h2>Xe trong xưởng</h2><p>{ready ? <><strong>{fmtVnd(k.roRevenue)}</strong> doanh thu trên {fmtNum(k.roTotal)} lệnh</> : failed ? '' : <Wait />}</p></header>
        {data && !recentRos.length ? <p className="pw-none">Chưa có lệnh sửa chữa.</p> : null}
        <ul>
          {recentRos.map(x => {
            const step = x.StatusCode === 'PAID' ? 5 : getRoStepIdx(x.StatusCode);
            return (
              <li key={x.ROID}>
                <button type="button" onClick={() => openRoDrawer(x)}>
                  <strong>{x.PlateNo}</strong><span>{x.CustomerName} · {x.ModelCode}</span>
                  <span className="pw-steps" aria-hidden="true">{RO_STEPS.map((q, n) => <i key={q} className={n < step ? 'done' : n === step ? 'now' : ''} />)}</span>
                  <em>{x.StatusName}</em><b>{fmtVnd(x.Fee)}</b>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="pw-more" onClick={() => onNavigate('service-ops:ro-crud')}>Mở xưởng dịch vụ</button>
      </section>

      <section className="pw-cards">
        <h2>Thẻ hội viên</h2>
        <p className="pw-mid">{ready ? fmtNum(k.cardCount) : failed ? '–' : <Wait />}</p>
        <div>
          {rankTotal > 0 ? <div className="pw-bar" aria-hidden="true">{ranks.map(x => <i key={x.label} style={{ flexGrow: x.value, background: x.tone }} />)}</div> : null}
          <ul>{ranks.map(x => <li key={x.label}><i style={{ background: x.tone }} aria-hidden="true" />{x.label.replace(/ \(.*\)/, '')} <b>{fmtNum(x.value)}</b></li>)}</ul>
          <button type="button" className="pw-more" onClick={() => onNavigate('loyalty:cards')}>Mở danh sách thẻ</button>
        </div>
      </section>

      <VinaWorkflowMap title="Quy trình bán xe và dịch vụ trên di động" steps={mobilePipelineSteps} onSelectStep={(step) => step?.route && onNavigate(step.route)} />

      <nav className="pw-fleet" aria-label="Ứng dụng liên quan">
        {FLEET.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noreferrer">{name}</a>)}
      </nav>

      {renderDrawer()}
    </div>
  );
}
