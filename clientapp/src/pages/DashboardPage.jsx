/**
 * @fileoverview Màn hình Tổng quan Điều hành Dịch vụ & Hội viên.
 */
import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, callGateway, exportTable, fmtNum, fmtVnd } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { EnterpriseBarChart, EnterpriseDonutChart, Icon } from '../components/EnterprisePrimitives';
import { useVinaPageExport, VinaWorkflowMap } from '../vinacore-ui/index.js';

const APP_STEPS = ['Chờ xác nhận', 'Đã xác nhận', 'Hoàn tất'];
const MEMBER_STEPS = ['Chờ duyệt', 'Đã duyệt', 'Đã đồng bộ DMS'];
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
  const [platformMeta, setPlatformMeta] = useState({ devices: 0, syncConflicts: 0 });
  const [homeBff, setHomeBff] = useState(null);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [drawer, setDrawer] = useState(null); // { kind: 'app'|'reg'|'ro', row, detail }

  const load = async () => {
    setBusy(true);
    try {
      const [dashRes, devRes, syncRes] = await Promise.allSettled([
        apiGet('/api/ops/dashboard'),
        apiGet('/api/v1/mobile/devices'),
        apiGet('/api/v1/mobile/sync-conflicts')
      ]);
      if (dashRes.status === 'fulfilled') {
        setData(dashRes.value);
      } else {
        throw dashRes.reason;
      }
      setPlatformMeta({
        devices: devRes.status === 'fulfilled' ? (devRes.value?.activeCount ?? (devRes.value?.items?.length || 0)) : 0,
        syncConflicts: syncRes.status === 'fulfilled' ? (syncRes.value?.openCount ?? 0) : 0
      });
      if (session?.authenticated) {
        try {
          const h = await apiGet('/api/home');
          setHomeBff(h);
        } catch {
          setHomeBff(null);
        }
      } else {
        setHomeBff(null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setBusy(false);
    }
  };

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
      setFlash({ ok: true, msg: `Đã đồng bộ DMS cho hồ sơ ${codeSys}` });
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

  const barData = data?.opsVolumeSeries || [
    { label: 'Hẹn chờ XN', value: k.appPending || 0, color: '#d97706' },
    { label: 'Hẹn đã XN', value: k.appConfirmed || 0, color: '#002c5f' },
    { label: 'RO đang sửa', value: k.roInProgress || 0, color: '#0284c7' },
    { label: 'RO giao xe', value: k.roFinished || 0, color: '#059669' },
    { label: 'HĐ bán xe', value: k.dealCount || 0, color: '#38bdf8' },
    { label: 'ĐK Hội viên', value: k.regTotal || 0, color: '#6366f1' }
  ];

  const donutData = data?.cardRankBreakdown || [
    { label: 'Bạch Kim (Platinum)', value: 0, color: '#002c5f' },
    { label: 'Vàng (Gold)', value: 0, color: '#d97706' },
    { label: 'Bạc (Silver)', value: 0, color: '#64748b' }
  ];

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
            { label: synced ? 'Đã đồng bộ DMS' : 'Chưa đồng bộ DMS', tone: synced ? 'ok' : 'neutral' }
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
      count: platformMeta.devices,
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Tổng quan Điều hành Dịch vụ &amp; Hội viên</h1>
          <div className="provenance">
            Theo dõi trực tiếp lịch hẹn dịch vụ, phê duyệt hội viên, lệnh sửa chữa xưởng, Garage đa xe VIN và chiến dịch Push
          </div>
        </div>
        <div className="toolbar-group">
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('garage:vehicles')}>Garage Xe (VIN) &amp; RO Live</button>
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('push:campaigns')}>Chiến dịch Push</button>
          <button type="button" className="btn ghost sm" onClick={load} disabled={busy}>
            <Icon name="chart" size={15} />
            <span>{busy ? 'Đang làm mới...' : 'Làm mới KPI'}</span>
          </button>
        </div>
      </div>

      <VinaWorkflowMap
        title="Quy trình Field Mobile & Bán xe EV (7 Bước Đầu – Cuối)"
        subtitle="Từ Quản trị thiết bị MDM → Đồng bộ giá & 0% LPTB EV → Check-in hiện trường → Dự toán & Lái thử → Đặt cọc Online → Đồng bộ DMS → Telemetry & KPI."
        steps={mobilePipelineSteps}
        activeStepId="mob-b3"
        onSelectStep={(step) => step?.route && onNavigate(step.route)}
      />

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="btn ghost xs" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      {/* Executive KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi" onClick={() => onNavigate('appointments')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Lịch hẹn dịch vụ</span>
            <span className="kpi-icon"><Icon name="calendar" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.appTotal)}</div>
          <div className="kpi-sub">
            <span>Chờ XN: <b>{fmtNum(k.appPending)}</b></span>
            <span className="delta-up">Đã XN: {fmtNum(k.appConfirmed)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('memberships')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Đăng ký hội viên</span>
            <span className="kpi-icon"><Icon name="users" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.regTotal)}</div>
          <div className="kpi-sub">
            <span>Chờ duyệt: <b>{fmtNum(k.regPending)}</b></span>
            <span className="badge warning">Chưa sync DMS: {fmtNum(k.regUnsynced)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('service-ops')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Lệnh sửa chữa (RO)</span>
            <span className="kpi-icon"><Icon name="wrench" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.roTotal)}</div>
          <div className="kpi-sub">
            <span>Đang xử lý: <b>{fmtNum(k.roInProgress)}</b></span>
            <span className="delta-up">{fmtVnd(k.roRevenue)}</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('loyalty')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Thẻ hội viên &amp; Điểm thưởng</span>
            <span className="kpi-icon"><Icon name="award" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.cardCount)} thẻ</div>
          <div className="kpi-sub">
            <span>Khả dụng: <b>{fmtNum(k.pointsAvailTotal)}</b> điểm</span>
            <span className="badge info">{fmtNum(k.txCount)} GD</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('sales-reports')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Hợp đồng bán xe &amp; Chính sách</span>
            <span className="kpi-icon"><Icon name="finance" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.dealCount)} HĐ</div>
          <div className="kpi-sub">
            <span>Ưu đãi đang bật: <b>{fmtNum(k.programActiveCount)}</b> CT</span>
            <span className="badge primary">14 Báo cáo</span>
          </div>
        </div>

        <div className="kpi" onClick={() => onNavigate('showroom')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top">
            <span className="kpi-label">Showroom Xe &amp; Tin tức</span>
            <span className="kpi-icon"><Icon name="car" size={17} /></span>
          </div>
          <div className="kpi-val">{fmtNum(k.carModelCount)} dòng xe</div>
          <div className="kpi-sub">
            <span>Tin Web/Tablet: <b>{fmtNum(k.newsCount)}</b> bài</span>
            <span className="badge primary">Ảnh 360°</span>
          </div>
        </div>
      </div>

      {/* Showroom Visual Gallery Strip */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Trưng bày Dòng xe Showroom (Hình ảnh trực quan &amp; 360°)</h2>
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('showroom:360')}>Mở Thư viện Ảnh &amp; Tải ảnh lên →</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          {[
            { code: 'IONIQ5', name: 'Hyundai IONIQ 5', sub: 'Thuần điện BEV · 0% LPTB' },
            { code: 'SANTAFE', name: 'Hyundai Santa Fe', sub: 'SUV 7 chỗ · Hybrid / Xăng' },
            { code: 'TUCSON', name: 'Hyundai Tucson', sub: 'SUV Cỡ C · Smartstream' },
            { code: 'CRETA', name: 'Hyundai Creta', sub: 'SUV Đô thị B-SUV' }
          ].map(car => (
            <div
              key={car.code}
              onClick={() => onNavigate('showroom:360')}
              style={{ cursor: 'pointer', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', background: '#fff', transition: 'transform .14s' }}
            >
              <img
                src={`/api/v1/media/car-svg/${car.code}?angle=30`}
                alt={car.name}
                style={{ width: '100%', height: 128, objectFit: 'cover', display: 'block', background: '#001d3d' }}
              />
              <div style={{ padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--brand)' }}>{car.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{car.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Section */}
      <div className="charts-grid">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Khối lượng Lịch hẹn dịch vụ &amp; Lệnh sửa chữa</h2>
            <span className="badge primary">Dữ liệu thực</span>
          </div>
          <EnterpriseBarChart data={barData} height={220} />
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Phân bổ hạng thẻ hội viên</h2>
            <button type="button" className="btn ghost xs" onClick={() => onNavigate('loyalty')}>Chi tiết →</button>
          </div>
          <EnterpriseDonutChart slices={donutData} size={172} totalLabel="Tổng số thẻ" />
        </div>
      </div>

      {/* Pending Approvals */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Lịch hẹn chờ xác nhận ({pendingApps.length})</h2>
            <button type="button" className="btn ghost sm" onClick={() => onNavigate('appointments')}>Mở toàn bộ →</button>
          </div>
          <DataTable
            rows={pendingApps}
            pageSize={6}
            emptyText="Không còn lịch hẹn nào đang chờ xác nhận."
            onRowClick={openAppDrawer}
            columns={[
              { key: 'AppNo', label: 'Số phiếu', render: a => <b className="mono">{a.AppNo}</b> },
              {
                key: 'CustomerName',
                label: 'Khách hàng',
                render: a => (
                  <div>
                    <div>{a.CustomerName}</div>
                    <div className="muted tnum">{a.CustomerMobile}</div>
                  </div>
                )
              },
              { key: 'PlateNo', label: 'Biển số', render: a => <span className="pill">{a.PlateNo}</span> },
              { key: 'AppDateTime', label: 'Ngày hẹn', render: a => <span className="tnum">{a.AppDateTime}</span> }
            ]}
            renderActions={a => (
              <button type="button" className="btn ok sm" onClick={() => confirmApp(a.AppNo)}>Xác nhận</button>
            )}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Đăng ký hội viên chờ duyệt ({pendingRegs.length})</h2>
            <button type="button" className="btn ghost sm" onClick={() => onNavigate('memberships')}>Mở toàn bộ →</button>
          </div>
          <DataTable
            rows={pendingRegs}
            pageSize={6}
            emptyText="Tất cả hồ sơ đăng ký đã xử lý và đồng bộ DMS."
            onRowClick={openRegDrawer}
            columns={[
              { key: 'ReqMemberRegisterCodeSys', label: 'Mã hồ sơ', render: r => <b className="mono">{r.ReqMemberRegisterCodeSys}</b> },
              {
                key: 'CustomerName',
                label: 'Khách hàng',
                render: r => (
                  <div>
                    <div>{r.CustomerName}</div>
                    <div className="muted tnum">{r.CarNo}</div>
                  </div>
                )
              },
              {
                key: 'ReqMemberRegisterStatus',
                label: 'Trạng thái',
                render: r => (
                  <span className={`badge ${r.ReqMemberRegisterStatus === 'APPROVE' ? 'info' : r.ReqMemberRegisterStatus === 'FINISH' ? 'success' : 'warning'}`}>
                    {r.ReqMemberRegisterStatus}
                  </span>
                )
              },
              {
                key: 'FlagIsSyncDMS',
                label: 'DMS',
                render: r => (
                  <span className={`badge ${r.FlagIsSyncDMS === '1' ? 'success' : 'secondary'}`}>
                    {r.FlagIsSyncDMS === '1' ? 'Đã đồng bộ' : 'Chưa đồng bộ'}
                  </span>
                )
              }
            ]}
            renderActions={r => (
              <div className="toolbar-group">
                {r.ReqMemberRegisterStatus === 'PENDING' && (
                  <button type="button" className="btn secondary sm" onClick={() => approveReg(r.ReqMemberRegisterCodeSys)}>Duyệt</button>
                )}
                {r.FlagIsSyncDMS !== '1' && r.ReqMemberRegisterStatus !== 'REJECT' && r.ReqMemberRegisterStatus !== 'CANCEL' && (
                  <button type="button" className="btn ok sm" onClick={() => syncDms(r.ReqMemberRegisterCodeSys)}>Đồng bộ DMS</button>
                )}
              </div>
            )}
          />
        </div>
      </div>

      {/* Recent Repair Orders */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Lệnh sửa chữa gần đây ({recentRos.length})</h2>
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('service-ops:ro-crud')}>Quản lý RO →</button>
        </div>
        <DataTable
          rows={recentRos}
          pageSize={6}
          emptyText="Chưa có lệnh sửa chữa nào."
          onRowClick={openRoDrawer}
          columns={[
            { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
            { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
            { key: 'ModelCode', label: 'Model' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'StatusCode', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'success' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
            { key: 'Fee', label: 'Phí KH', align: 'right', render: r => <b>{fmtVnd(r.Fee)}</b> }
          ]}
        />
      </div>

      {/* Fleet Ecosystem */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            Hệ sinh thái Dịch vụ &amp; Vận hành Hyundai {homeBff ? `(${homeBff.greeting})` : ''}
          </h2>
          <button type="button" className="btn ghost sm" onClick={() => onNavigate('sso-gateway')}>
            <Icon name="settings" size={14} />
            <span>Trạng thái kết nối</span>
          </button>
        </div>
        {homeBff?.widgets && (
          <div className="kpi-grid" style={{ marginBottom: 14 }}>
            {homeBff.widgets.map((w, idx) => (
              <div className="kpi" key={idx}>
                <div className="kpi-label">{w.title}</div>
                <div className="kpi-val">{w.value}</div>
                <div className="kpi-sub">{w.unit || (w.live ? 'Trực tiếp' : 'Tổng hợp')}</div>
              </div>
            ))}
          </div>
        )}
        <div className="module-tiles">
          {(homeBff?.modules || [
            { name: 'Đặt hàng đại lý (DMS)', url: 'https://minidms.onrender.com', icon: 'order' },
            { name: 'Kho phụ tùng (WMS)', url: 'https://miniwms.onrender.com', icon: 'warehouse' },
            { name: 'Bán xe (Showroom)', url: 'https://minishowroom.onrender.com', icon: 'car' },
            { name: 'Xưởng dịch vụ', url: 'https://miniservice-hytf.onrender.com', icon: 'wrench' },
            { name: 'Bảo hiểm xe', url: 'https://miniinsurance.onrender.com', icon: 'shield' },
            { name: 'Truy xuất nguồn gốc', url: 'https://minitrace.onrender.com', icon: 'qr' }
          ]).map((m, i) => (
            <a key={i} className="module-tile" href={m.url} target="_blank" rel="noreferrer">
              <Icon name={typeof m.icon === 'string' ? m.icon : 'layers'} size={22} />
              <span>{m.name}</span>
            </a>
          ))}
        </div>
      </div>

      {renderDrawer()}
    </div>
  );
}
