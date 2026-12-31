/**
 * @fileoverview Bộ trang chi tiết toàn màn hình (Wave 4E Full-Page 1440px) cho Hyundai Me · MiniMobile:
 *  - /service-ops/ro/:roNo      (4 tabs: Hạng mục RO, Báo giá Phát sinh Supplements, QC Checklist, Bảo hành & CSAT/VOC)
 *  - /membership/:reqNo         (3 tabs: Thông tin Hội viên & Xe, Ảnh CCCD & Giấy tờ KYC có Click-to-Zoom, Thẩm định & Đồng bộ DMS)
 *  - /loyalty/members/:memberNo (4 tabs: Thẻ & Hạng, Lô điểm FEFO, Lịch sử Tích/Tiêu điểm, Điều chỉnh & Ưu đãi)
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, exportTable, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import DataTable from '../components/DataTable';
import { Icon, WorkflowStepper } from '../components/EnterprisePrimitives';
import { useVinaPageExport } from '../vinacore-ui/index.js';

const DETAIL_PATHS = {
  'service-ro': /^\/service-ops\/ro\/([^/]+)\/?$/i,
  membership: /^\/membership\/([^/]+)\/?$/i
};

export function decodeDetailSegment(segment) {
  if (typeof segment !== 'string') return null;
  try {
    const value = decodeURIComponent(segment);
    return value && value === value.trim() && !/[/\\\u0000-\u001f\u007f]/.test(value) && value !== '.' && value !== '..' ? value : null;
  } catch { return null; }
}

export function detailScreenKey(kind, value) {
  return 'mobile-detail:' + kind + ':' + value;
}

function detailPathMatches(kind, value, pathname) {
  const match = pathname.match(DETAIL_PATHS[kind]);
  return !!match && decodeDetailSegment(match[1]) === value;
}

function validNativeCode(value) {
  return typeof value === 'string' && !!value && value === value.trim();
}

function exactCode(a, b) {
  return validNativeCode(a) && validNativeCode(b) && a.toLowerCase() === b.toLowerCase();
}

function uniqueRo(items, code) {
  if (!Array.isArray(items)) throw new Error('Phản hồi danh sách RO không hợp lệ.');
  const matches = items.filter(x => exactCode(x?.RONo, code) || exactCode(x?.ROID, code));
  if (matches.length !== 1 || !validNativeCode(matches[0].ROID) || !validNativeCode(matches[0].RONo)) throw new Error('Không xác định được đúng một lệnh sửa chữa.');
  return matches[0];
}

function sameRo(row, ro) {
  return exactCode(row?.ROID, ro.ROID) && (!row.RONo || exactCode(row.RONo, ro.RONo));
}

function exactRoContext(ctx, ro) {
  if (!ctx || !Array.isArray(ctx.details) || !Array.isArray(ctx.supplements) ||
      !ctx.details.every(x => sameRo(x, ro)) || !ctx.supplements.every(x => sameRo(x, ro)) ||
      (ctx.qc !== null && !sameRo(ctx.qc, ro))) {
    throw new Error('Chi tiết RO không khớp hồ sơ đã chọn.');
  }
  return ctx;
}

function relatedRoRows(response, ro) {
  if (!Array.isArray(response?.items)) throw new Error('Phản hồi dữ liệu liên quan không hợp lệ.');
  const owned = response.items.filter(x => exactCode(x?.ROID, ro.ROID));
  if (!owned.every(x => sameRo(x, ro))) throw new Error('Dữ liệu liên quan không khớp mã RO.');
  return owned;
}

function exactMembership(detail, code) {
  if (!exactCode(detail?.Req_MemberRegister?.ReqMemberRegisterCodeSys, code)) throw new Error('Hồ sơ hội viên trả về không khớp mã đã chọn.');
  for (const key of ['Lst_Req_MemberRegisterIDAttachFile', 'Lst_Req_MemberRegisterVehicleAttachFile', 'Lst_Req_MemberRegisterAttachFile']) {
    if (!Array.isArray(detail[key]) || !detail[key].every(f => exactCode(f?.ReqMemberRegisterCodeSys, code))) {
      throw new Error('Tệp hồ sơ hội viên không khớp mã đã chọn.');
    }
  }
  return detail;
}

const detailGet = url => apiGet(url, false, { cache: 'no-store' });

// One mounted route owner and one current load generation. A→B→A never revives A's old callback.
function useDetailOwner(kind, value) {
  const mounted = useRef(false);
  const epoch = useRef(0);
  const settled = useRef(0);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; settled.current = 0; epoch.current++; };
  }, [kind, value]);
  const live = useCallback(() => mounted.current && detailPathMatches(kind, value, window.location.pathname), [kind, value]);
  const begin = useCallback(() => { settled.current = 0; return ++epoch.current; }, []);
  const current = useCallback(n => live() && n === epoch.current, [live]);
  const settle = useCallback(n => { if (current(n)) { settled.current = n; return true; } return false; }, [current]);
  const ready = useCallback(n => current(n) && settled.current === n && n !== 0, [current]);
  return useMemo(() => ({ live, begin, current, settle, ready, epoch }), [live, begin, current, settle, ready]);
}

const RO_STEPS = ['Tiếp nhận (CRE)', 'Đang sửa (INGA)', 'Sửa xong (RPRD)', 'Kiểm tra (CEND)', 'Giao xe (FNS)', 'Đã thanh toán (PAID)'];

function getRoStepIdx(statusCode) {
  switch ((statusCode || '').toUpperCase()) {
    case 'PAID': return 5;
    case 'FNS': return 4;
    case 'CEND': return 3;
    case 'RPRD': return 2;
    case 'INGA': return 1;
    default: return 0;
  }
}

const RO_NEXT_STEP = {
  CRE: { next: 'INGA', label: 'Chuyển Đang sửa (INGA)', cls: 'secondary' },
  PRT: { next: 'INGA', label: 'Chuyển Đang sửa (INGA)', cls: 'secondary' },
  HRO: { next: 'INGA', label: 'Chuyển Đang sửa (INGA)', cls: 'secondary' },
  INGA: { next: 'RPRD', label: 'Hoàn tất sửa (RPRD)', cls: 'secondary' },
  RPRD: { next: 'CEND', label: 'Chuyển Kiểm tra QC (CEND)', cls: 'secondary' },
  CEND: { next: 'FNS', label: 'Giao xe khách (FNS)', cls: 'ok' },
  FNS: { next: 'PAID', label: 'Xác nhận Thanh toán (PAID)', cls: 'ok' }
};

const WARRANTY_STATUS_LABEL = {
  PENDING: { label: 'Chờ thẩm định', tone: 'warn' },
  APPROVED: { label: 'Đã duyệt', tone: 'info' },
  SETTLED: { label: 'Đã quyết toán', tone: 'ok' },
  REJECTED: { label: 'Từ chối', tone: 'err' }
};

const MEMBER_STEPS = ['Chờ duyệt', 'Đã duyệt', 'Hoàn tất', 'Đã chuyển DMS'];

function getMemberStepIdx(reg) {
  if (!reg) return 0;
  if (reg.FlagIsSyncDMS === '1') return 3;
  if (reg.ReqMemberRegisterStatus === 'CANCEL' || reg.ReqMemberRegisterStatus === 'REJECT') return 2;
  if (reg.ReqMemberRegisterStatus === 'FINISH') return 2;
  if (reg.ReqMemberRegisterStatus === 'APPROVE') return 1;
  return 0;
}

function makeKycPreviewSvg(file, groupLabel) {
  const safeName = String(file?.FileName || 'Tai-lieu-KYC').replace(/[<>&"]/g, '');
  const safePath = String(file?.FilePath || '').replace(/[<>&"]/g, '');
  const safeType = String(file?.FileType || 'IMAGE').replace(/[<>&"]/g, '');
  const isCccd = /cccd|cmnd|id/i.test(`${groupLabel} ${safeName}`);
  const accent = isCccd ? '#0284c7' : '#0f766e';
  const bg = isCccd ? '#eff6ff' : '#ecfdf5';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <rect width="640" height="400" rx="18" fill="${bg}" stroke="${accent}" stroke-width="3"/>
    <rect x="24" y="24" width="592" height="58" rx="10" fill="${accent}"/>
    <text x="44" y="60" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#ffffff">${isCccd ? 'GIẤY TỜ TÙY THÂN · CCCD / KYC' : 'HỒ SƠ PHƯƠNG TIỆN · ĐĂNG KÝ XE'}</text>
    <rect x="40" y="106" width="136" height="168" rx="10" fill="#ffffff" stroke="${accent}" stroke-width="2" stroke-dasharray="6 4"/>
    <circle cx="108" cy="166" r="28" fill="${accent}" opacity="0.22"/>
    <rect x="68" y="206" width="80" height="44" rx="14" fill="${accent}" opacity="0.22"/>
    <text x="200" y="136" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="#475569">NHÓM TÀI LIỆU: ${groupLabel}</text>
    <text x="200" y="172" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="800" fill="#0f172a">${safeName.slice(0, 34)}</text>
    <text x="200" y="206" font-family="Consolas, monospace" font-size="14" fill="#334155">Định dạng: ${safeType}</text>
    <text x="200" y="236" font-family="Consolas, monospace" font-size="13" fill="#64748b">${safePath.slice(0, 44)}</text>
    <rect x="200" y="262" width="190" height="32" rx="16" fill="#dcfce7" stroke="#16a34a"/>
    <text x="220" y="283" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#15803d">✓ Đã đính kèm hồ sơ KYC</text>
    <text x="40" y="366" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#64748b">Hyundai Me · MiniMobile KYC Viewer · Nhấp để phóng to đối chiếu</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* ============================================================================
 * 1. FULL-PAGE SERVICE RO WORKSPACE: /service-ops/ro/:roNo
 * ============================================================================ */
export function ServiceRoDetailPage({ roNo, onBack, onNavigate }) {
  const decodedRoNo = roNo;
  const owner = useDetailOwner('service-ro', decodedRoNo);
  const activeEpoch = owner.epoch.current;
  const [tab, setTab] = useState('items');
  const [ro, setRo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);

  const [workCtx, setWorkCtx] = useState({ details: [], supplements: [], qc: null });
  const [warrantyClaims, setWarrantyClaims] = useState([]);
  const [csatReviews, setCsatReviews] = useState([]);
  const [vocTickets, setVocTickets] = useState([]);

  const [detForm, setDetForm] = useState({ LineType: 'LABOR', ItemCode: 'SV-PM10K', ItemName: 'Bảo dưỡng định kỳ 10.000 km', Qty: 1, UnitPrice: 450000 });
  const [supForm, setSupForm] = useState({ Description: '', Amount: 850000 });
  const [qcForm, setQcForm] = useState({
    TorqueCheckOk: true,
    TirePressureOk: true,
    EngineBayCleanOk: true,
    NoDtcFaultOk: true,
    InspectorName: 'KTV Trưởng QC',
    QcResult: 'PASS',
    Note: 'Đạt đầy đủ 4 tiêu chí QC xuất xưởng'
  });
  const [claimForm, setClaimForm] = useState({ ClaimType: 'WARRANTY', IssueDescription: '', ClaimAmount: 2500000 });
  const [csatForm, setCsatForm] = useState({ Rating: 5.0, ServiceSpeed: 'Đúng hẹn', AdvisorScore: 'Tận tâm · Chuyên nghiệp', FeedbackNote: '' });

  const loadAll = useCallback(async () => {
    if (!owner.live()) return;
    const n = owner.begin();
    setLoading(true);
    setRo(null);
    setWorkCtx({ details: [], supplements: [], qc: null });
    setWarrantyClaims([]);
    setCsatReviews([]);
    setVocTickets([]);
    try {
      const rosRes = await detailGet(`/api/ops/repair-orders?q=${encodeURIComponent(decodedRoNo)}`);
      if (!owner.current(n)) return;
      const found = uniqueRo(rosRes?.items, decodedRoNo);
      const [rawCtx, warRes, csatRes, vocRes] = await Promise.all([
        detailGet(`/api/v1/workshop/ro/${encodeURIComponent(found.ROID)}/details`),
        detailGet(`/api/ops/warranty-claims?q=${encodeURIComponent(found.RONo)}`),
        detailGet(`/api/ops/csat-reviews?q=${encodeURIComponent(found.RONo)}`),
        detailGet('/api/v1/workshop/voc-tickets')
      ]);
      if (!owner.current(n)) return;
      const ctx = exactRoContext(rawCtx, found);
      const claims = relatedRoRows(warRes, found);
      const reviews = relatedRoRows(csatRes, found);
      const tickets = relatedRoRows(vocRes, found);
      if (!owner.settle(n)) return;
      setRo(found);
      setWorkCtx(ctx);
      setWarrantyClaims(claims);
      setCsatReviews(reviews);
      setVocTickets(tickets);
      if (ctx.qc) {
        setQcForm({
          TorqueCheckOk: Boolean(ctx.qc.TorqueCheckOk ?? true),
          TirePressureOk: Boolean(ctx.qc.TirePressureOk ?? true),
          EngineBayCleanOk: Boolean(ctx.qc.EngineBayCleanOk ?? true),
          NoDtcFaultOk: Boolean(ctx.qc.NoDtcFaultOk ?? true),
          InspectorName: ctx.qc.InspectorName || 'KTV Trưởng QC',
          QcResult: ctx.qc.QcResult || 'PASS',
          Note: ctx.qc.Note || ''
        });
      }
    } catch (e) {
      if (owner.current(n)) setFlash({ ok: false, msg: e.message || 'Không tải được hồ sơ Lệnh sửa chữa.' });
    } finally {
      if (owner.current(n)) setLoading(false);
    }
  }, [decodedRoNo, owner]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const roSupplements = workCtx.supplements || [];
  const roWarranty = warrantyClaims;
  const roReviews = csatReviews;
  const roVoc = vocTickets;

  const detailsTotal = useMemo(() => (workCtx.details || []).reduce((s, d) => s + Number(d.LineTotal || 0), 0), [workCtx.details]);
  const supplementsTotal = useMemo(() => roSupplements.reduce((s, x) => s + Number(x.Amount || 0), 0), [roSupplements]);

  useVinaPageExport(
    ro && !loading && owner.ready(activeEpoch) ? {
      screenKey: detailScreenKey('service-ro', decodedRoNo),
      title: `Hồ sơ Lệnh sửa chữa ${ro.RONo}`,
      onExportExcel: () => exportTable('xlsx', {
        title: `Chi tiết Lệnh sửa chữa ${ro.RONo} — ${ro.CustomerName}`,
        subtitle: `Biển số ${ro.PlateNo} · Đại lý ${ro.DealerCode} · Trạng thái ${ro.StatusCode}`,
        fileName: `ro-${ro.RONo}`,
        columns: [
          { key: 'LineType', label: 'Loại' },
          { key: 'ItemCode', label: 'Mã hạng mục' },
          { key: 'ItemName', label: 'Tên công việc / Phụ tùng' },
          { key: 'Qty', label: 'SL', align: 'right' },
          { key: 'UnitPrice', label: 'Đơn giá', align: 'right' },
          { key: 'LineTotal', label: 'Thành tiền', align: 'right' }
        ],
        rows: (workCtx.details || []).length > 0 ? workCtx.details : [{ LineType: 'RO', ItemCode: ro.RONo, ItemName: ro.CusRequest || 'Dịch vụ xưởng', Qty: 1, UnitPrice: ro.Price || 0, LineTotal: ro.CustomerFee || ro.Price || 0 }]
      }, { isCurrent: () => owner.ready(activeEpoch) }),
      onExportPdf: () => exportTable('pdf', {
        title: `LỆNH SỬA CHỮA XƯỞNG 3S — ${ro.RONo}`,
        subtitle: `KH: ${ro.CustomerName} · Biển số: ${ro.PlateNo} · VIN: ${ro.VIN || '—'}`,
        fileName: `ro-${ro.RONo}`,
        columns: [
          { key: 'LineType', label: 'Loại' },
          { key: 'ItemName', label: 'Hạng mục công việc / Phụ tùng' },
          { key: 'Qty', label: 'SL', align: 'right' },
          { key: 'LineTotalStr', label: 'Thành tiền', align: 'right' }
        ],
        rows: ((workCtx.details || []).length > 0 ? workCtx.details : [{ LineType: 'RO', ItemName: ro.CusRequest || 'Dịch vụ xưởng', Qty: 1, LineTotal: ro.CustomerFee || ro.Price || 0 }])
          .map(d => ({ ...d, LineTotalStr: fmtVnd(d.LineTotal) }))
      }, { isCurrent: () => owner.ready(activeEpoch) })
    } : null,
    [ro, workCtx.details, loading, activeEpoch, owner]
  );

  const advanceStatus = async (nextStatus) => {
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(ro.ROID)}/advance`, { StatusCode: nextStatus });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: res.message || `Đã chuyển ${ro.RONo} sang ${nextStatus}` });
      await loadAll();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const addDetailLine = async (e) => {
    e.preventDefault();
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(ro.ROID)}/details`, {
        ...detForm,
        Qty: Number(detForm.Qty || 1),
        UnitPrice: Number(detForm.UnitPrice || 0),
        VatRate: 10
      });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message || 'Đã thêm hạng mục RO' });
      setDetForm({ LineType: 'LABOR', ItemCode: 'SV-PM10K', ItemName: '', Qty: 1, UnitPrice: 450000 });
      await loadAll();
    } catch (e2) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e2.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const addSupplement = async (e) => {
    e.preventDefault();
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(ro.ROID)}/supplements`, {
        Description: supForm.Description,
        Amount: Number(supForm.Amount || 0)
      });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message || 'Đã gửi phiếu phát sinh báo giá' });
      setSupForm({ Description: '', Amount: 850000 });
      await loadAll();
    } catch (e2) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e2.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const decideSupplement = async (id, decision) => {
    if (!ro || busy || !owner.ready(activeEpoch) || !roSupplements.some(x => x.Id === id)) return;
    setBusy(true);
    try {
      const r = await apiPost(`/api/v1/workshop/supplements/${id}/decision`, { Decision: decision });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message });
      await loadAll();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const submitQc = async (e) => {
    e.preventDefault();
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const allPass = qcForm.TorqueCheckOk && qcForm.TirePressureOk && qcForm.EngineBayCleanOk && qcForm.NoDtcFaultOk;
      const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(ro.ROID)}/qc`, {
        ...qcForm,
        QcResult: allPass ? qcForm.QcResult : 'FAIL'
      });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message || 'Đã lưu Biên bản nghiệm thu QC' });
      await loadAll();
    } catch (e2) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e2.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const createClaim = async (e) => {
    e.preventDefault();
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const r = await apiPost('/api/ops/warranty-claims', {
        RONo: ro.RONo,
        ClaimType: claimForm.ClaimType,
        IssueDescription: claimForm.IssueDescription,
        ClaimAmount: Number(claimForm.ClaimAmount || 0)
      });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message || `Đã tạo hồ sơ ${r.item?.ClaimNo}` });
      setClaimForm({ ClaimType: 'WARRANTY', IssueDescription: '', ClaimAmount: 2500000 });
      await loadAll();
    } catch (e2) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e2.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const createCsat = async (e) => {
    e.preventDefault();
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const r = await apiPost('/api/ops/csat-reviews', {
        RONo: ro.RONo,
        Rating: Number(csatForm.Rating || 5.0),
        ServiceSpeed: csatForm.ServiceSpeed,
        AdvisorScore: csatForm.AdvisorScore,
        FeedbackNote: csatForm.FeedbackNote
      });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message || 'Đã ghi nhận đánh giá CSAT' });
      setCsatForm({ Rating: 5.0, ServiceSpeed: 'Đúng hẹn', AdvisorScore: 'Tận tâm · Chuyên nghiệp', FeedbackNote: '' });
      await loadAll();
    } catch (e2) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e2.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const voidRo = async () => {
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    const reason = window.prompt('Nhập lý do hủy (Void) lệnh RO:', 'Khách đổi lịch bảo dưỡng');
    if (!reason || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(ro.ROID)}/void`, { Reason: reason });
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: r.message });
      await loadAll();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const deleteRo = async () => {
    if (!ro || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/ops/repair-orders/${encodeURIComponent(ro.ROID)}`);
      if (!owner.ready(activeEpoch)) return;
      onBack?.();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
      if (owner.live()) setBusy(false);
    }
  };

  if (loading || !owner.live()) {
    return <div className="card"><div className="muted">Đang tải hồ sơ Lệnh sửa chữa {decodedRoNo}...</div></div>;
  }

  if (!ro || !owner.ready(activeEpoch)) {
    return (
      <div className="card">
        <h2>Không tìm thấy Lệnh sửa chữa {decodedRoNo}</h2>
        <p role="status">{flash?.ok === false ? flash.msg : 'Chưa xác minh được hồ sơ.'}</p>
        <button type="button" className="secondary" onClick={() => { setFlash(null); loadAll(); }}>Thử lại</button>
        <button type="button" className="ghost" onClick={onBack}>← Quay lại danh sách RO</button>
      </div>
    );
  }

  const nextTransition = RO_NEXT_STEP[(ro.StatusCode || '').toUpperCase()];
  const custFee = Number(ro.CustomerFee ?? ro.Price ?? 0);

  return (
    <div className="fp-page">
      <div className="fp-header card">
        <div className="fp-header-top">
          <div className="fp-header-left">
            <button type="button" className="ghost sm" onClick={onBack}>← Danh sách RO</button>
            <span className="detail-code-pill">{ro.RONo}</span>
            <span className="pill">ROID #{ro.ROID}</span>
            <span className={`badge ${ro.StatusCode === 'PAID' || ro.StatusCode === 'FNS' ? 'ok' : 'info'}`}>
              {ro.StatusCode} · {ro.StatusName || 'Đang xử lý'}
            </span>
          </div>
          <div className="toolbar-group">
            {nextTransition && (
              <button type="button" className={`btn ${nextTransition.cls} sm`} disabled={busy} onClick={() => advanceStatus(nextTransition.next)}>
                {nextTransition.label}
              </button>
            )}
            {ro.StatusCode !== 'PAID' && nextTransition?.next !== 'PAID' && (
              <button type="button" className="btn ok sm" disabled={busy} onClick={() => advanceStatus('PAID')}>
                Thanh toán (PAID)
              </button>
            )}
            {ro.StatusCode !== 'PAID' && (
              <button type="button" className="btn warn sm" disabled={busy} onClick={voidRo}>
                Hủy (Void) RO
              </button>
            )}
            <button type="button" className="btn danger sm" disabled={busy} onClick={deleteRo}>
              Xóa RO
            </button>
          </div>
        </div>
        <div className="fp-title-row">
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>{ro.CustomerName} — {ro.PlateNo}</h1>
            <div className="provenance">
              {ro.ModelName || ro.ModelCode} · VIN: <span className="mono">{ro.VIN || '—'}</span> · Đại lý: <b>{ro.DealerCode}</b> · Cố vấn: <b>{ro.Creator || 'Trần Minh Tuấn'}</b>
            </div>
          </div>
        </div>
        <div className="detail-stepper-card" style={{ marginTop: 12 }}>
          <WorkflowStepper steps={RO_STEPS} currentIdx={getRoStepIdx(ro.StatusCode)} />
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="fp-kpi-grid">
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Phí khách hàng (sau VAT)</span>
          <strong className="fp-kpi-val tnum">{fmtVnd(custFee)}</strong>
          <span className="muted">VAT {ro.VAT ?? 10}% · BH chi trả {fmtVnd(ro.InsurancePrice || 0)}</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Hạng mục Công &amp; Phụ tùng</span>
          <strong className="fp-kpi-val tnum">{(workCtx.details || []).length} dòng</strong>
          <span className="muted">Tổng hạng mục: {fmtVnd(detailsTotal)}</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Báo giá Phát sinh (Supplements)</span>
          <strong className="fp-kpi-val tnum">{roSupplements.length} phiếu</strong>
          <span className="muted">Tổng phát sinh: {fmtVnd(supplementsTotal)}</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Nghiệm thu QC &amp; CSAT</span>
          <strong className="fp-kpi-val">{workCtx.qc ? `QC ${workCtx.qc.QcResult || 'PASS'}` : 'Chưa ký QC'}</strong>
          <span className="muted">{roWarranty.length} BH · {roReviews.length} CSAT · {roVoc.length} VOC</span>
        </div>
      </div>

      <div className="tabs">
        {[
          { k: 'items', l: `1. Hạng mục RO (${(workCtx.details || []).length})` },
          { k: 'supplements', l: `2. Báo giá Phát sinh Supplements (${roSupplements.length})` },
          { k: 'qc', l: `3. QC Checklist ${workCtx.qc ? '✓' : ''}` },
          { k: 'warranty-voc', l: `4. Bảo hành & CSAT/VOC (${roWarranty.length + roReviews.length + roVoc.length})` }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'items' && (
        <>
          <div className="grid-2">
            <div className="card">
              <h2>Thông tin Xe &amp; Khách hàng</h2>
              <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div className="detail-kv"><div className="detail-kv-label">Khách hàng</div><div className="detail-kv-val">{ro.CustomerName}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Số điện thoại</div><div className="detail-kv-val mono">{ro.CustomerMobile || '—'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Biển số xe</div><div className="detail-kv-val mono">{ro.PlateNo || '—'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Số khung (VIN)</div><div className="detail-kv-val mono">{ro.VIN || '—'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Dòng xe</div><div className="detail-kv-val">{ro.ModelName || ro.ModelCode}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Số KM ghi nhận</div><div className="detail-kv-val mono">{ro.KM ? `${fmtNum(ro.KM)} km` : '—'}</div></div>
                <div className="detail-kv full"><div className="detail-kv-label">Yêu cầu dịch vụ</div><div className="detail-kv-val">{ro.CusRequest || '—'}</div></div>
              </div>
            </div>
            <div className="card">
              <h2>Cố vấn &amp; Lịch trình Xưởng</h2>
              <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div className="detail-kv"><div className="detail-kv-label">Cố vấn dịch vụ</div><div className="detail-kv-val">{ro.Creator || 'Trần Minh Tuấn'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Đại lý thực hiện</div><div className="detail-kv-val mono">{ro.DealerCode}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Loại sửa chữa</div><div className="detail-kv-val">{ro.ROType || 'BDD'} · {ro.ExpenseType || 'ROREPAIR'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Giờ tiếp nhận</div><div className="detail-kv-val mono">{ro.CheckInDateTime || '—'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Dự kiến giao xe</div><div className="detail-kv-val mono">{ro.PlanedDeliveryDateTime || '—'}</div></div>
                <div className="detail-kv"><div className="detail-kv-label">Ngày nhắc BD kỳ tới</div><div className="detail-kv-val mono">{ro.ReminderMaintanceDate || '—'}</div></div>
                <div className="detail-kv full"><div className="detail-kv-label">Tổng thanh toán dự kiến</div><div className="detail-kv-val mono" style={{ color: 'var(--brand)' }}>{fmtVnd(custFee)}</div></div>
              </div>
            </div>
          </div>

          <form className="card" onSubmit={addDetailLine}>
            <h2>+ Thêm Hạng mục Công việc / Phụ tùng vào {ro.RONo}</h2>
            <div className="form-grid">
              <div className="field">
                <label>Loại hạng mục</label>
                <select value={detForm.LineType} onChange={e => setDetForm({ ...detForm, LineType: e.target.value })}>
                  <option value="LABOR">LABOR — Công kỹ thuật</option>
                  <option value="PART">PART — Phụ tùng thay thế</option>
                  <option value="SUBLET">SUBLET — Gia công ngoài</option>
                </select>
              </div>
              <div className="field"><label>Mã hạng mục</label><input value={detForm.ItemCode} onChange={e => setDetForm({ ...detForm, ItemCode: e.target.value })} placeholder="VD: PT-OIL-5W30" /></div>
              <div className="field"><label>Tên công việc / Phụ tùng *</label><input required value={detForm.ItemName} onChange={e => setDetForm({ ...detForm, ItemName: e.target.value })} placeholder="VD: Thay lọc dầu động cơ chính hãng" /></div>
              <div className="field"><label>Số lượng</label><input type="number" min="1" value={detForm.Qty} onChange={e => setDetForm({ ...detForm, Qty: e.target.value })} /></div>
              <div className="field"><label>Đơn giá (VNĐ)</label><input type="number" min="0" step="10000" value={detForm.UnitPrice} onChange={e => setDetForm({ ...detForm, UnitPrice: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit" disabled={busy}>+ Thêm dòng hạng mục</button>
            </div>
          </form>

          <div className="card">
            <h2>Bảng kê Chi tiết Công việc &amp; Phụ tùng ({(workCtx.details || []).length} dòng)</h2>
            <DataTable
              rows={workCtx.details || []}
              noRowDetail
              emptyText="Chưa có dòng công việc/phụ tùng nào được ghi nhận cho lệnh RO này."
              columns={[
                { key: 'LineType', label: 'Loại', render: d => <span className="pill">{d.LineType}</span> },
                { key: 'ItemCode', label: 'Mã HM', render: d => <span className="mono">{d.ItemCode || '—'}</span> },
                { key: 'ItemName', label: 'Tên hạng mục / Phụ tùng' },
                { key: 'Qty', label: 'Số lượng', align: 'right', render: d => fmtNum(d.Qty) },
                { key: 'UnitPrice', label: 'Đơn giá', align: 'right', render: d => fmtVnd(d.UnitPrice) },
                { key: 'LineTotal', label: 'Thành tiền', align: 'right', render: d => <b>{fmtVnd(d.LineTotal)}</b> }
              ]}
            />
          </div>
        </>
      )}

      {tab === 'supplements' && (
        <>
          <form className="card" onSubmit={addSupplement}>
            <h2>+ Lập Báo giá Phát sinh (Supplement) gửi Khách hàng phê duyệt</h2>
            <div className="form-grid">
              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Mô tả hạng mục phát sinh *</label>
                <input required value={supForm.Description} onChange={e => setSupForm({ ...supForm, Description: e.target.value })} placeholder="VD: Má phanh trước mòn > 80%, đề xuất thay bộ má phanh chính hãng" />
              </div>
              <div className="field">
                <label>Dự toán phát sinh (VNĐ) *</label>
                <input type="number" min="0" step="50000" required value={supForm.Amount} onChange={e => setSupForm({ ...supForm, Amount: e.target.value })} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit" className="warn" disabled={busy}>+ Gửi phiếu phát sinh cho Khách hàng</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Phiếu Phát sinh của {ro.RONo} ({roSupplements.length})</h2>
            <DataTable
              rows={roSupplements}
              noRowDetail
              emptyText="Không có báo giá phát sinh nào cho lệnh sửa chữa này."
              columns={[
                { key: 'SupplementNo', label: 'Số phiếu', render: s => <b className="mono">{s.SupplementNo}</b> },
                { key: 'Description', label: 'Nội dung phát sinh' },
                { key: 'Amount', label: 'Số tiền', align: 'right', render: s => <b>{fmtVnd(s.Amount)}</b> },
                { key: 'ApprovalStatus', label: 'Trạng thái duyệt', render: s => <span className={`badge ${s.ApprovalStatus === 'APPROVED' ? 'ok' : s.ApprovalStatus === 'REJECTED' ? 'err' : 'warn'}`}>{s.ApprovalStatus === 'APPROVED' ? 'KH Đã duyệt' : s.ApprovalStatus === 'REJECTED' ? 'KH Từ chối' : 'Chờ KH duyệt'}</span> },
                { key: 'CreatedAt', label: 'Thời điểm lập', render: s => <span className="tnum">{s.CreatedAt || '—'}</span> }
              ]}
              renderActions={s => s.ApprovalStatus === 'PENDING' && (
                <div className="toolbar-group">
                  <button type="button" className="ok sm" disabled={busy} onClick={() => decideSupplement(s.Id, 'APPROVED')}>KH Duyệt</button>
                  <button type="button" className="danger sm" disabled={busy} onClick={() => decideSupplement(s.Id, 'REJECTED')}>Từ chối</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'qc' && (
        <form className="card" onSubmit={submitQc}>
          <h2>
            <span>Biên bản Kiểm tra Chất lượng Xuất xưởng (QC Checklist · CEND)</span>
            {workCtx.qc && <span className={`badge ${workCtx.qc.QcResult === 'PASS' ? 'ok' : 'err'}`}>Đã ký QC: {workCtx.qc.QcResult}</span>}
          </h2>
          <div className="provenance" style={{ marginBottom: 14 }}>
            Kiểm tra đầy đủ 4 hạng mục an toàn trước khi chuyển lệnh RO sang CEND (Kiểm tra xong) và giao xe cho khách hàng.
          </div>
          <div className="grid-2" style={{ marginBottom: 16 }}>
            {[
              { k: 'TorqueCheckOk', title: '1. Kiểm tra lực xiết bulông gầm & 4 bánh xe', desc: 'Đạt đúng tiêu chuẩn lực xiết (Nm) và đánh dấu sơn kiểm chứng' },
              { k: 'TirePressureOk', title: '2. Kiểm tra áp suất lốp & lốp dự phòng', desc: 'Bơm chuẩn thông số nhà sản xuất, kiểm tra độ mòn hoa lốp' },
              { k: 'EngineBayCleanOk', title: '3. Vệ sinh khoang máy & mức dung dịch', desc: 'Dầu máy, nước làm mát, dầu phanh, nước rửa kính đủ tiêu chuẩn' },
              { k: 'NoDtcFaultOk', title: '4. Quét chẩn đoán điện tử GDS (0 mã lỗi DTC)', desc: 'Không còn mã lỗi ECU/ABS/Airbag, reset nhắc bảo dưỡng kỳ tiếp theo' }
            ].map(item => (
              <label key={item.k} className={`qc-check-card ${qcForm[item.k] ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={Boolean(qcForm[item.k])}
                  onChange={e => setQcForm({ ...qcForm, [item.k]: e.target.checked })}
                />
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text)' }}>{item.title}</div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{item.desc}</div>
                </div>
              </label>
            ))}
          </div>
          <div className="form-grid">
            <div className="field"><label>Kỹ thuật viên Trưởng QC</label><input value={qcForm.InspectorName} onChange={e => setQcForm({ ...qcForm, InspectorName: e.target.value })} required /></div>
            <div className="field">
              <label>Kết luận QC</label>
              <select value={qcForm.QcResult} onChange={e => setQcForm({ ...qcForm, QcResult: e.target.value })}>
                <option value="PASS">PASS — Đạt chuẩn xuất xưởng (Chuyển CEND)</option>
                <option value="FAIL">FAIL — Yêu cầu KTV kiểm tra lại</option>
              </select>
            </div>
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <label>Ghi chú biên bản QC</label>
              <input value={qcForm.Note} onChange={e => setQcForm({ ...qcForm, Note: e.target.value })} placeholder="Ghi nhận chạy thử đường dài, không tiếng kêu lạ..." />
            </div>
          </div>
          <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
            <button type="submit" className="ok" disabled={busy}>✓ Ký &amp; Lưu Biên bản Nghiệm thu QC</button>
          </div>
        </form>
      )}

      {tab === 'warranty-voc' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="grid-2">
            <form className="card" onSubmit={createClaim}>
              <h2>+ Tạo hồ sơ Bảo hành / Bảo hiểm cho {ro.RONo}</h2>
              <div className="form-grid">
                <div className="field">
                  <label>Phân loại</label>
                  <select value={claimForm.ClaimType} onChange={e => setClaimForm({ ...claimForm, ClaimType: e.target.value })}>
                    <option value="WARRANTY">Bảo hành chính hãng</option>
                    <option value="INSURANCE">Bảo hiểm vật chất</option>
                  </select>
                </div>
                <div className="field"><label>Giá trị đề nghị (VNĐ)</label><input type="number" min="0" value={claimForm.ClaimAmount} onChange={e => setClaimForm({ ...claimForm, ClaimAmount: e.target.value })} /></div>
                <div className="field" style={{ gridColumn: 'span 2' }}><label>Mô tả hạng mục *</label><input required value={claimForm.IssueDescription} onChange={e => setClaimForm({ ...claimForm, IssueDescription: e.target.value })} placeholder="VD: Thay cảm biến TPMS lỗi từ nhà sản xuất" /></div>
              </div>
              <div style={{ marginTop: 10 }}><button type="submit" disabled={busy}>+ Lưu hồ sơ Bảo hành</button></div>
            </form>

            <form className="card" onSubmit={createCsat}>
              <h2>+ Ghi nhận Đánh giá CSAT (Tự mở VOC nếu ≤ 3.0★)</h2>
              <div className="form-grid">
                <div className="field"><label>Điểm hài lòng (1.0 - 5.0)</label><input type="number" step="0.1" min="1" max="5" required value={csatForm.Rating} onChange={e => setCsatForm({ ...csatForm, Rating: e.target.value })} /></div>
                <div className="field">
                  <label>Tiến độ giao xe</label>
                  <select value={csatForm.ServiceSpeed} onChange={e => setCsatForm({ ...csatForm, ServiceSpeed: e.target.value })}>
                    <option value="Nhanh chóng">Nhanh chóng</option>
                    <option value="Đúng hẹn">Đúng hẹn</option>
                    <option value="Chậm trễ">Chậm trễ</option>
                  </select>
                </div>
                <div className="field" style={{ gridColumn: 'span 2' }}><label>Nhận xét khách hàng</label><input value={csatForm.FeedbackNote} onChange={e => setCsatForm({ ...csatForm, FeedbackNote: e.target.value })} placeholder="Nhận xét về thái độ CVDV & chất lượng xưởng..." /></div>
              </div>
              <div style={{ marginTop: 10 }}><button type="submit" disabled={busy}>+ Lưu đánh giá CSAT</button></div>
            </form>
          </div>

          <div className="card">
            <h2>Hồ sơ Bảo hành &amp; Bảo hiểm liên kết ({roWarranty.length})</h2>
            <DataTable
              rows={roWarranty}
              noRowDetail
              emptyText="Chưa có hồ sơ bảo hành / bảo hiểm nào cho RO này."
              columns={[
                { key: 'ClaimNo', label: 'Số hồ sơ', render: w => <b className="mono">{w.ClaimNo}</b> },
                { key: 'ClaimType', label: 'Phân loại', render: w => <span className="badge primary">{w.ClaimType === 'INSURANCE' ? 'Bảo hiểm vật chất' : 'Bảo hành chính hãng'}</span> },
                { key: 'IssueDescription', label: 'Nội dung yêu cầu' },
                { key: 'ClaimAmount', label: 'Đề nghị', align: 'right', render: w => fmtVnd(w.ClaimAmount) },
                { key: 'ApprovedAmount', label: 'Đã duyệt', align: 'right', render: w => <b>{fmtVnd(w.ApprovedAmount)}</b> },
                { key: 'Status', label: 'Trạng thái', render: w => { const m = WARRANTY_STATUS_LABEL[w.Status] || { label: w.Status, tone: 'neutral' }; return <span className={`badge ${m.tone}`}>{m.label}</span>; } }
              ]}
              renderActions={w => (
                <div className="toolbar-group">
                  {w.Status === 'PENDING' && <button type="button" className="secondary sm" onClick={async () => { if (busy || !owner.ready(activeEpoch) || !roWarranty.some(x => x.Id === w.Id)) return; const r = await apiPut(`/api/ops/warranty-claims/${w.Id}/status`, { Status: 'APPROVED' }); if (!owner.ready(activeEpoch)) return; setFlash({ ok: true, msg: r.message }); await loadAll(); }}>Duyệt</button>}
                  {(w.Status === 'PENDING' || w.Status === 'APPROVED') && <button type="button" className="ok sm" onClick={async () => { if (busy || !owner.ready(activeEpoch) || !roWarranty.some(x => x.Id === w.Id)) return; const r = await apiPut(`/api/ops/warranty-claims/${w.Id}/status`, { Status: 'SETTLED' }); if (!owner.ready(activeEpoch)) return; setFlash({ ok: true, msg: r.message }); await loadAll(); }}>Quyết toán</button>}
                </div>
              )}
            />
          </div>

          <div className="grid-2">
            <div className="card">
              <h2>Đánh giá CSAT của {ro.RONo} ({roReviews.length})</h2>
              <DataTable
                rows={roReviews}
                noRowDetail
                emptyText="Chưa có đánh giá CSAT nào cho RO này."
                columns={[
                  { key: 'ReviewNo', label: 'Mã phiếu', render: r => <b className="mono">{r.ReviewNo}</b> },
                  { key: 'Rating', label: 'Điểm', render: r => <span className={`badge ${Number(r.Rating) >= 4.5 ? 'ok' : 'warn'}`}>{Number(r.Rating).toFixed(1)} ★</span> },
                  { key: 'ServiceSpeed', label: 'Tiến độ' },
                  { key: 'FeedbackNote', label: 'Nhận xét' }
                ]}
              />
            </div>
            <div className="card">
              <h2>Ticket Khiếu nại VOC SLA 4h ({roVoc.length})</h2>
              <DataTable
                rows={roVoc}
                noRowDetail
                emptyText="Không có ticket khiếu nại VOC nào cho RO này."
                columns={[
                  { key: 'TicketNo', label: 'Mã VOC', render: v => <b className="mono">{v.TicketNo}</b> },
                  { key: 'Rating', label: 'Sao', render: v => <span className="badge err">{v.Rating} ★</span> },
                  { key: 'SlaDueAt', label: 'Hạn SLA' },
                  { key: 'Status', label: 'Trạng thái', render: v => <span className={`badge ${v.Status === 'RESOLVED' ? 'ok' : 'warn'}`}>{v.Status}</span> }
                ]}
                renderActions={v => v.Status !== 'RESOLVED' && (
                  <button type="button" className="ok sm" onClick={async () => {
                    if (busy || !owner.ready(activeEpoch) || !roVoc.some(x => x.Id === v.Id)) return;
                    const note = window.prompt('Nhập phương án xử lý hoàn tất VOC:', 'Đã liên hệ chăm sóc & tặng voucher bảo dưỡng 500k');
                    if (!note || !owner.ready(activeEpoch)) return;
                    const r = await apiPost(`/api/v1/workshop/voc-tickets/${v.Id}/resolve`, { ResolutionNote: note });
                    if (!owner.ready(activeEpoch)) return;
                    setFlash({ ok: true, msg: r.message });
                    await loadAll();
                  }}>Đóng VOC</button>
                )}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. FULL-PAGE MEMBERSHIP KYC WORKSPACE: /membership/:reqNo
 * ============================================================================ */
export function MembershipDetailPage({ reqNo, pickers, onBack, onOpenMember }) {
  const decodedReqNo = reqNo;
  const owner = useDetailOwner('membership', decodedReqNo);
  const activeEpoch = owner.epoch.current;
  const [tab, setTab] = useState('info');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);

  // Lightbox click-to-zoom state
  const [zoomFile, setZoomFile] = useState(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomRotate, setZoomRotate] = useState(0);

  // KYC Audit checklist state
  const [kycChecks, setKycChecks] = useState({
    idMatchesName: true,
    vinMatchesReg: true,
    nd13ConsentOk: true,
    dealerVerified: true
  });

  const loadDetail = useCallback(async () => {
    if (!owner.live()) return;
    const n = owner.begin();
    setLoading(true);
    setDetail(null);
    setZoomFile(null);
    try {
      const res = await detailGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(decodedReqNo)}`);
      if (!owner.current(n)) return;
      const verified = exactMembership(res, decodedReqNo);
      if (owner.settle(n)) setDetail(verified);
    } catch (e) {
      if (owner.current(n)) setFlash({ ok: false, msg: e.message || 'Không tải được hồ sơ đăng ký hội viên.' });
    } finally {
      if (owner.current(n)) setLoading(false);
    }
  }, [decodedReqNo, owner]);

  useEffect(() => { loadDetail(); }, [loadDetail]);

  const reg = detail?.Req_MemberRegister || null;
  const regStatus = reg?.ReqMemberRegisterStatus || 'PENDING';
  const regSynced = reg?.FlagIsSyncDMS === '1';
  const dealerInfo = (pickers?.dealers || []).find(d => d.DealerCode === reg?.DLCodeRegis);

  const attachGroups = useMemo(() => detail ? [
    { key: 'id', label: 'Ảnh CCCD / CMND', list: detail.Lst_Req_MemberRegisterIDAttachFile || [] },
    { key: 'veh', label: 'Giấy tờ xe (Đăng ký xe)', list: detail.Lst_Req_MemberRegisterVehicleAttachFile || [] },
    { key: 'oth', label: 'Tệp KYC bổ sung khác', list: detail.Lst_Req_MemberRegisterAttachFile || [] }
  ] : [], [detail]);

  const totalFiles = attachGroups.reduce((s, g) => s + g.list.length, 0);

  useVinaPageExport(
    reg && !loading && owner.ready(activeEpoch) ? {
      screenKey: detailScreenKey('membership', decodedReqNo),
      title: `Hồ sơ Đăng ký Hội viên ${reg.ReqMemberRegisterCodeSys}`,
      onExportExcel: () => exportTable('xlsx', {
        title: `Hồ sơ KYC Hội viên ${reg.ReqMemberRegisterCodeSys}`,
        subtitle: `${reg.CustomerName} · ${reg.CarNo || '—'} · ${reg.ReqMemberRegisterStatus}`,
        fileName: `ho-so-hoi-vien-${reg.ReqMemberRegisterCodeSys}`,
        columns: [
          { key: 'Field', label: 'Trường thông tin' },
          { key: 'Value', label: 'Giá trị' }
        ],
        rows: [
          { Field: 'Mã hồ sơ', Value: reg.ReqMemberRegisterCodeSys },
          { Field: 'Trạng thái', Value: reg.ReqMemberRegisterStatus },
          { Field: 'Khách hàng', Value: reg.CustomerName },
          { Field: 'SĐT', Value: reg.CustomerPhoneNo },
          { Field: 'CCCD/MST', Value: reg.CustomerIDNo },
          { Field: 'Biển số', Value: reg.CarNo },
          { Field: 'VIN', Value: reg.VIN },
          { Field: 'Dòng xe', Value: reg.ModelName },
          { Field: 'Đại lý', Value: reg.DLCodeRegis },
          { Field: 'Mã HV DMS', Value: reg.MemberNo || 'Chưa sync' }
        ]
      }, { isCurrent: () => owner.ready(activeEpoch) }),
      onExportPdf: () => exportTable('pdf', {
        title: `HỒ SƠ THẨM ĐỊNH HỘI VIÊN — ${reg.ReqMemberRegisterCodeSys}`,
        subtitle: `Khách hàng: ${reg.CustomerName} · Biển số: ${reg.CarNo || '—'}`,
        fileName: `ho-so-hoi-vien-${reg.ReqMemberRegisterCodeSys}`,
        columns: [
          { key: 'Field', label: 'Hạng mục thẩm định' },
          { key: 'Value', label: 'Thông tin kê khai' }
        ],
        rows: [
          { Field: 'Mã hồ sơ', Value: reg.ReqMemberRegisterCodeSys },
          { Field: 'Trạng thái / DMS', Value: `${reg.ReqMemberRegisterStatus} · ${regSynced ? 'Đã chuyển DMS' : 'Chưa đồng bộ'}` },
          { Field: 'Họ tên / SĐT', Value: `${reg.CustomerName} · ${reg.CustomerPhoneNo}` },
          { Field: 'CCCD / CMND', Value: reg.CustomerIDNo || '—' },
          { Field: 'Biển số / VIN', Value: `${reg.CarNo || '—'} · ${reg.VIN || '—'}` },
          { Field: 'Dòng xe / Đại lý', Value: `${reg.ModelName || '—'} · ${reg.DLCodeRegis || '—'}` }
        ]
      }, { isCurrent: () => owner.ready(activeEpoch) })
    } : null,
    [reg, regSynced, loading, activeEpoch, owner]
  );

  const updStatus = async (status) => {
    if (!reg || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const res = await callGateway('/api/Membership/ReqMemberRegisterUpdStatus', {
        Req_MemberRegister: { ReqMemberRegisterCodeSys: reg.ReqMemberRegisterCodeSys, ReqMemberRegisterStatus: status }
      });
      if (!res?.Success) throw new Error(res?.Message || 'Cập nhật trạng thái thất bại');
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: `Hồ sơ ${reg.ReqMemberRegisterCodeSys} → ${status}` });
      await loadDetail();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const syncDms = async () => {
    if (!reg || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      const res = await apiPost(`/api/Membership/ReqMemberRegister/${encodeURIComponent(reg.ReqMemberRegisterCodeSys)}/sync-dms`, {});
      const cardInfo = res?.card?.CardNo ? ` · Thẻ ${res.card.CardNo} (${res.card.MemberNo})` : '';
      if (!owner.ready(activeEpoch)) return;
      setFlash({ ok: true, msg: `Đã cấp thẻ và đánh dấu chuyển DMS${cardInfo}` });
      await loadDetail();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
    } finally {
      if (owner.live()) setBusy(false);
    }
  };

  const removeReg = async () => {
    if (!reg || busy || !owner.ready(activeEpoch)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/Membership/ReqMemberRegister/${encodeURIComponent(reg.ReqMemberRegisterCodeSys)}`);
      if (!owner.ready(activeEpoch)) return;
      onBack?.();
    } catch (e) {
      if (!owner.live()) return;
      setFlash({ ok: false, msg: e.message });
      if (owner.live()) setBusy(false);
    }
  };

  const openLightbox = (file, groupLabel) => {
    if (!owner.ready(activeEpoch) || !exactCode(file?.ReqMemberRegisterCodeSys, decodedReqNo)) return;
    setZoomScale(1);
    setZoomRotate(0);
    setZoomFile({ ...file, groupLabel, previewSrc: makeKycPreviewSvg(file, groupLabel) });
  };

  if (loading || !owner.live()) {
    return <div className="card"><div className="muted">Đang tải hồ sơ đăng ký hội viên {decodedReqNo}...</div></div>;
  }

  if (!reg || !owner.ready(activeEpoch)) {
    return (
      <div className="card">
        <h2>Không tìm thấy hồ sơ {decodedReqNo}</h2>
        <p role="status">{flash?.ok === false ? flash.msg : 'Chưa xác minh được hồ sơ.'}</p>
        <button type="button" className="secondary" onClick={() => { setFlash(null); loadDetail(); }}>Thử lại</button>
        <button type="button" className="ghost" onClick={onBack}>← Quay lại danh sách hồ sơ</button>
      </div>
    );
  }

  return (
    <div className="fp-page">
      <div className="fp-header card">
        <div className="fp-header-top">
          <div className="fp-header-left">
            <button type="button" className="ghost sm" onClick={onBack}>← Danh sách Hội viên</button>
            <span className="detail-code-pill">{reg.ReqMemberRegisterCodeSys}</span>
            <span className={`badge ${regStatus === 'FINISH' ? 'ok' : regStatus === 'APPROVE' ? 'info' : regStatus === 'PENDING' ? 'warn' : 'err'}`}>
              {regStatus}
            </span>
            <span className={`badge ${regSynced ? 'ok' : 'neutral'}`}>
              {regSynced ? `Đã chuyển DMS${reg.MemberNo ? ` (${reg.MemberNo})` : ''}` : 'Chưa chuyển DMS'}
            </span>
          </div>
          <div className="toolbar-group">
            {regStatus === 'PENDING' && (
              <button type="button" className="btn secondary sm" disabled={busy} onClick={() => updStatus('APPROVE')}>Duyệt hồ sơ</button>
            )}
            {regStatus === 'APPROVE' && (
              <button type="button" className="btn ok sm" disabled={busy} onClick={() => updStatus('FINISH')}>Hoàn tất</button>
            )}
            {!regSynced && regStatus !== 'REJECT' && regStatus !== 'CANCEL' && (
              <button type="button" className="btn ok sm" disabled={busy} onClick={syncDms}>Đồng bộ DMS &amp; Cấp thẻ</button>
            )}
            {regSynced && reg.MemberNo && onOpenMember && (
              <button type="button" className="btn secondary sm" onClick={() => onOpenMember(reg.MemberNo)}>
                Mở Hồ sơ Loyalty ({reg.MemberNo}) →
              </button>
            )}
            {regStatus !== 'CANCEL' && regStatus !== 'REJECT' && regStatus !== 'FINISH' && (
              <button type="button" className="btn danger sm" disabled={busy} onClick={() => updStatus('REJECT')}>Từ chối</button>
            )}
            <button type="button" className="btn ghost sm" disabled={busy} onClick={removeReg}>Xóa</button>
          </div>
        </div>
        <div className="fp-title-row">
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>{reg.CustomerName} — {reg.CarNo || 'Chưa có biển số'}</h1>
            <div className="provenance">
              SĐT: <span className="mono">{reg.CustomerPhoneNo || '—'}</span> · CCCD: <span className="mono">{reg.CustomerIDNo || '—'}</span> · {reg.ModelName || 'Hyundai'} · Đại lý: <b>{dealerInfo ? `${dealerInfo.DealerName} (${reg.DLCodeRegis})` : reg.DLCodeRegis}</b>
            </div>
          </div>
        </div>
        <div className="detail-stepper-card" style={{ marginTop: 12 }}>
          <WorkflowStepper
            steps={regStatus === 'CANCEL' || regStatus === 'REJECT' ? ['Chờ duyệt', 'Đã duyệt', 'Đã từ chối'] : MEMBER_STEPS}
            currentIdx={getMemberStepIdx(reg)}
            canceled={regStatus === 'CANCEL' || regStatus === 'REJECT'}
          />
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
          { k: 'info', l: '1. Thông tin Hội viên & Xe' },
          { k: 'kyc', l: `2. Ảnh CCCD & Giấy tờ KYC (${totalFiles} tệp)` },
          { k: 'dms', l: '3. Thẩm định & Đồng bộ DMS' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <div className="grid-2">
          <div className="card">
            <h2>Hồ sơ Cá nhân Hội viên</h2>
            <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
              <div className="detail-kv"><div className="detail-kv-label">Họ tên khách hàng</div><div className="detail-kv-val">{reg.CustomerName}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số điện thoại</div><div className="detail-kv-val mono">{reg.CustomerPhoneNo || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Ngày sinh</div><div className="detail-kv-val mono">{reg.CustomerDateOfBirth || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Giới tính</div><div className="detail-kv-val">{reg.GenderName || reg.GenderCode || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số CCCD / MST</div><div className="detail-kv-val mono">{reg.CustomerIDNo || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Email</div><div className="detail-kv-val">{reg.CustomerEmail || '—'}</div></div>
              <div className="detail-kv full"><div className="detail-kv-label">Địa chỉ liên hệ</div><div className="detail-kv-val">{[reg.CustomerAddress, reg.DistrictName, reg.ProvinceName].filter(Boolean).join(', ') || '—'}</div></div>
            </div>
          </div>

          <div className="card">
            <h2>Thông tin Phương tiện &amp; Đại lý tiếp nhận</h2>
            <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
              <div className="detail-kv"><div className="detail-kv-label">Biển số xe</div><div className="detail-kv-val mono">{reg.CarNo || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số khung (VIN)</div><div className="detail-kv-val mono">{reg.VIN || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Thương hiệu</div><div className="detail-kv-val">{reg.TradeMarkName || 'HYUNDAI'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Dòng xe</div><div className="detail-kv-val">{reg.ModelName || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Đại lý đăng ký</div><div className="detail-kv-val">{dealerInfo ? `${dealerInfo.DealerName} (${reg.DLCodeRegis})` : reg.DLCodeRegis}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Hội viên giới thiệu</div><div className="detail-kv-val mono">{reg.MemberNoIntro || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Mã hội viên DMS</div><div className="detail-kv-val mono">{reg.MemberNo || 'Chưa cấp'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số thẻ Loyalty</div><div className="detail-kv-val mono">{reg.CardNo || 'Chưa cấp'}</div></div>
              <div className="detail-kv full"><div className="detail-kv-label">Ghi chú hồ sơ</div><div className="detail-kv-val">{reg.Remark || '—'}</div></div>
            </div>
          </div>
        </div>
      )}

      {tab === 'kyc' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {attachGroups.map(g => (
            <div key={g.key} className="card">
              <h2>
                <span>{g.label} ({g.list.length} tệp)</span>
                <span className="provenance">Nhấp trực tiếp vào ảnh/tài liệu để phóng to đối chiếu KYC (Click-to-Zoom)</span>
              </h2>
              {g.list.length === 0 ? (
                <div className="muted" style={{ padding: '14px 0' }}>Chưa có tệp đính kèm trong nhóm này.</div>
              ) : (
                <div className="kyc-gallery-grid">
                  {g.list.map((f, idx) => {
                    const fallbackSrc = makeKycPreviewSvg(f, g.label);
                    const isRealImgUrl = /^https?:\/\/|^data:image\//i.test(f.FilePath || '');
                    return (
                      <div key={idx} className="kyc-card" role="button" tabIndex={0} onClick={() => openLightbox(f, g.label)} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && openLightbox(f, g.label)}>
                        <div className="kyc-thumb-wrap">
                          <img
                            src={isRealImgUrl ? f.FilePath : fallbackSrc}
                            alt={f.FileName || g.label}
                            onError={e => { e.currentTarget.src = fallbackSrc; }}
                            className="kyc-thumb"
                          />
                          <span className="kyc-zoom-badge">🔍 Phóng to</span>
                        </div>
                        <div className="kyc-meta">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13 }}>{f.FileName || `Tệp #${idx + 1}`}</strong>
                            <span className="pill">{f.FileType || 'IMAGE'}</span>
                          </div>
                          <div className="mono muted" style={{ fontSize: 11.5, marginTop: 4, overflowWrap: 'anywhere' }}>{f.FilePath || '—'}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'dms' && (
        <div className="grid-2">
          <div className="card">
            <h2>Bảng kiểm Thẩm định KYC trước khi Phê duyệt</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {[
                { k: 'idMatchesName', label: `Đối chiếu CCCD (${reg.CustomerIDNo || '—'}) khớp họ tên ${reg.CustomerName}` },
                { k: 'vinMatchesReg', label: `Đối chiếu Đăng ký xe khớp Biển số ${reg.CarNo || '—'} & VIN ${reg.VIN || '—'}` },
                { k: 'nd13ConsentOk', label: 'Khách hàng đã xác nhận đồng thuận NĐ 13/2023/NĐ-CP (Mức 1)' },
                { k: 'dealerVerified', label: `Đại lý tiếp nhận ${reg.DLCodeRegis} xác thực thông tin bàn giao` }
              ].map(item => (
                <label key={item.k} className={`qc-check-card ${kycChecks[item.k] ? 'checked' : ''}`}>
                  <input type="checkbox" checked={kycChecks[item.k]} onChange={e => setKycChecks({ ...kycChecks, [item.k]: e.target.checked })} />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <div className="toolbar-group">
              {regStatus === 'PENDING' && (
                <button type="button" className="secondary" disabled={busy} onClick={() => updStatus('APPROVE')}>✓ Phê duyệt (APPROVE)</button>
              )}
              {regStatus === 'APPROVE' && (
                <button type="button" className="ok" disabled={busy} onClick={() => updStatus('FINISH')}>✓ Hoàn tất (FINISH)</button>
              )}
              {regStatus !== 'CANCEL' && regStatus !== 'REJECT' && regStatus !== 'FINISH' && (
                <button type="button" className="danger" disabled={busy} onClick={() => updStatus('REJECT')}>✕ Từ chối (REJECT)</button>
              )}
            </div>
          </div>

          <div className="card">
            <h2>Trạng thái Đồng bộ DMS &amp; Phát hành Thẻ Loyalty</h2>
            <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
              <div className="detail-kv"><div className="detail-kv-label">Trạng thái Sync DMS</div><div className="detail-kv-val">{regSynced ? 'Đã đồng bộ (FlagIsSyncDMS = 1)' : 'Chưa đồng bộ (0)'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Ngày gửi yêu cầu</div><div className="detail-kv-val mono">{reg.CreateDateTime || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Mã Hội viên (MemberNo)</div><div className="detail-kv-val mono">{reg.MemberNo || 'Chưa phát hành'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số thẻ (CardNo)</div><div className="detail-kv-val mono">{reg.CardNo || 'Chưa phát hành'}</div></div>
            </div>
            <div className="toolbar-group">
              {!regSynced ? (
                regStatus !== 'REJECT' && regStatus !== 'CANCEL' && (
                  <button type="button" className="ok" disabled={busy} onClick={syncDms}>⟳ Đồng bộ DMS &amp; Cấp thẻ Hội viên ngay</button>
                )
              ) : (
                <button type="button" className="secondary" onClick={() => { if (owner.ready(activeEpoch)) onOpenMember?.(reg.MemberNo); }}>
                  Mở Hồ sơ Hội viên {reg.MemberNo} →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {zoomFile && (
        <ModalBackdrop className="modal-bg" onClose={() => setZoomFile(null)} ariaLabel="Phóng to ảnh tài liệu KYC">
          <div className="modal" style={{ maxWidth: 960, width: '94vw' }}>
            <div className="modal-head">
              <div>
                <h3 style={{ margin: 0 }}>{zoomFile.FileName}</h3>
                <div className="muted" style={{ fontSize: 12 }}>{zoomFile.groupLabel} · {zoomFile.FilePath}</div>
              </div>
              <div className="toolbar-group">
                <button type="button" className="ghost sm" onClick={() => setZoomScale(s => Math.max(0.75, +(s - 0.25).toFixed(2)))}>− Thu nhỏ</button>
                <span className="pill tnum">{Math.round(zoomScale * 100)}%</span>
                <button type="button" className="ghost sm" onClick={() => setZoomScale(s => Math.min(2.5, +(s + 0.25).toFixed(2)))}>+ Phóng to</button>
                <button type="button" className="ghost sm" onClick={() => setZoomRotate(r => (r + 90) % 360)}>↻ Xoay 90°</button>
                <button type="button" className="ghost sm" onClick={() => setZoomFile(null)}>Đóng</button>
              </div>
            </div>
            <div className="modal-body kyc-lightbox-stage">
              <img
                src={/^https?:\/\/|^data:image\//i.test(zoomFile.FilePath || '') ? zoomFile.FilePath : zoomFile.previewSrc}
                onError={e => { e.currentTarget.src = zoomFile.previewSrc; }}
                alt={zoomFile.FileName}
                style={{
                  transform: `scale(${zoomScale}) rotate(${zoomRotate}deg)`,
                  transition: 'transform 0.2s ease',
                  maxWidth: '100%',
                  maxHeight: '66vh',
                  borderRadius: 10
                }}
              />
            </div>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. FULL-PAGE LOYALTY MEMBER 360 WORKSPACE: /loyalty/members/:memberNo
 * ============================================================================ */
export function LoyaltyMemberDetailPage({ memberNo, pickers, onBack }) {
  const decodedKey = decodeURIComponent(memberNo || '');
  const [tab, setTab] = useState('card');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);

  const [card, setCard] = useState(null);
  const [pointLots, setPointLots] = useState([]);
  const [expPoints, setExpPoints] = useState([]);
  const [pointsHistory, setPointsHistory] = useState([]);
  const [adjustReqs, setAdjustReqs] = useState([]);
  const [usedBenefits, setUsedBenefits] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [benefits, setBenefits] = useState([]);
  const [upgradeCond, setUpgradeCond] = useState(null);
  const [rankExpect, setRankExpect] = useState(null);
  const [rankPolicies, setRankPolicies] = useState([]);

  // Inline workspace forms (replacing cramped modals!)
  const [addPts, setAddPts] = useState(200);
  const [redeemPts, setRedeemPts] = useState(100);
  const [redeemRef, setRedeemRef] = useState('');
  const [adjPts, setAdjPts] = useState(200);
  const [adjReason, setAdjReason] = useState('Bù điểm sự kiện khách hàng thân thiết');
  const [useBen, setUseBen] = useState({ ProgramCode: '', QtyUsed: 1, RefNo: '', DealerCode: 'HTC.HN01' });

  const range = useMemo(() => ({ FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 }), []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cardsRes, lotsRes, expRes, histRes, adjRes, usedRes, benRes, upRes, expRankRes, polRes] = await Promise.all([
        callGateway('/api/HTCReport/GetMembershipCards', range),
        apiGet('/api/v1/loyalty/point-lots').catch(() => ({ items: [] })),
        callGateway('/api/HTCReport/GetExpirationPoints', range).catch(() => ({ ExpirationPoints: { Items: [] } })),
        callGateway('/api/HTCReport/GetPointsHistory', range).catch(() => ({ PointsHistory: { Items: [] } })),
        apiGet('/api/v1/loyalty/point-adjust').catch(() => ({ items: [] })),
        callGateway('/api/HTCReport/GetUsedBenefitsHistory', range).catch(() => ({ UsedBenefitsHistory: { Items: [] } })),
        callGateway('/api/HTCReport/GetBenefits', range).catch(() => ({ Benefits: { Items: [] } })),
        callGateway('/api/HTCReport/GetUpgradeCardConditions', range).catch(() => ({ MembershipMembers: { Items: [] } })),
        callGateway('/api/HTCReport/GetCardRankExpect', range).catch(() => ({ CardRankExpect: { Items: [] } })),
        callGateway('/api/HTCReport/GetMstRankPolicy', range).catch(() => ({ MstRankPolicy: { Items: [] } }))
      ]);

      const allCards = cardsRes?.MembershipCards?.Items || [];
      const found = allCards.find(
        c => String(c.MemberNo || '').toLowerCase() === decodedKey.toLowerCase() || String(c.CardNo || '').toLowerCase() === decodedKey.toLowerCase()
      ) || allCards[0] || null;
      setCard(found);

      const mNo = String(found?.MemberNo || decodedKey).toLowerCase();
      const cNo = String(found?.CardNo || '').toLowerCase();
      const matchMember = (x) =>
        (x.MemberNo && String(x.MemberNo).toLowerCase() === mNo) ||
        (x.CardNo && cNo && String(x.CardNo).toLowerCase() === cNo) ||
        (x.CustomerName && found?.CustomerName && String(x.CustomerName).toLowerCase() === String(found.CustomerName).toLowerCase());

      setPointLots((lotsRes.items || []).filter(matchMember));
      setExpPoints((expRes?.ExpirationPoints?.Items || []).filter(matchMember));
      setPointsHistory((histRes?.PointsHistory?.Items || []).filter(matchMember));
      setAdjustReqs((adjRes.items || []).filter(matchMember));
      setUsedBenefits((usedRes?.UsedBenefitsHistory?.Items || []).filter(matchMember));
      setBenefits(benRes?.Benefits?.Items || []);
      setUpgradeCond((upRes?.MembershipMembers?.Items || []).find(matchMember) || null);
      setRankExpect((expRankRes?.CardRankExpect?.Items || []).find(matchMember) || null);
      setRankPolicies(polRes?.MstRankPolicy?.Items || []);

      if (found?.MemberNo) {
        const dcRes = await callGateway('/api/HTCReport/GetMemberDiscountTransactions', { ...range, MemberNo: found.MemberNo }).catch(() => ({ MemberDiscountTransactions: { Items: [] } }));
        setDiscounts(dcRes?.MemberDiscountTransactions?.Items || []);
        setUseBen(prev => ({ ...prev, DealerCode: found.DealerCode || prev.DealerCode }));
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message || 'Không tải được hồ sơ hội viên Loyalty.' });
    } finally {
      setLoading(false);
    }
  }, [decodedKey, range]);

  useEffect(() => { loadAll(); }, [loadAll]);

  useVinaPageExport(
    card ? {
      title: `Hồ sơ Hội viên ${card.MemberNo} — ${card.CustomerName}`,
      onExportExcel: () => exportTable('xlsx', {
        title: `Lịch sử Tích/Tiêu điểm Hội viên ${card.MemberNo}`,
        subtitle: `Thẻ ${card.CardNo} · Hạng ${card.CardTypeName || card.CardType} · Điểm khả dụng ${fmtNum(card.PointAvail ?? card.PointsInThePeriod)}`,
        fileName: `loyalty-${card.MemberNo}`,
        columns: [
          { key: 'AutoId', label: 'Mã GD' },
          { key: 'RefCode', label: 'Tham chiếu' },
          { key: 'DealPointType', label: 'Loại GD' },
          { key: 'PointChTotal', label: 'Điểm +/-', align: 'right' },
          { key: 'AmountChTotal', label: 'Giá trị (VNĐ)', align: 'right' },
          { key: 'CreateDateTime', label: 'Thời điểm' }
        ],
        rows: pointsHistory
      }),
      onExportPdf: () => exportTable('pdf', {
        title: `SAO KÊ ĐIỂM HỘI VIÊN — ${card.MemberNo}`,
        subtitle: `Chủ thẻ: ${card.CustomerName} · Thẻ: ${card.CardNo} · Hạng: ${card.CardTypeName || card.CardType}`,
        fileName: `loyalty-${card.MemberNo}`,
        columns: [
          { key: 'AutoId', label: 'Mã GD' },
          { key: 'DealPointType', label: 'Loại' },
          { key: 'RefCode', label: 'Tham chiếu' },
          { key: 'PointChTotal', label: 'Điểm +/-', align: 'right' },
          { key: 'AmountStr', label: 'Quy đổi', align: 'right' }
        ],
        rows: pointsHistory.map(p => ({ ...p, AmountStr: fmtVnd(p.AmountChTotal) }))
      })
    } : null,
    [card, pointsHistory]
  );

  const handleAddPoints = async (e) => {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    try {
      const pts = Number(addPts || 0);
      await apiPut(`/api/ops/cards/${encodeURIComponent(card.CardNo)}/add-points`, {
        Points: pts,
        DealPointType: 'SERVICE',
        AmountRef: pts * 10000
      });
      setFlash({ ok: true, msg: `Đã cộng +${fmtNum(pts)} điểm vào thẻ ${card.CardNo}` });
      await loadAll();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemPoints = async (e) => {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    try {
      const pts = Number(redeemPts || 0);
      const res = await apiPut(`/api/ops/cards/${encodeURIComponent(card.CardNo)}/redeem-points`, {
        Points: pts,
        RefCode: redeemRef.trim() || undefined,
        DealerCode: card.DealerCode,
        AmountValue: pts * 1000
      });
      setFlash({ ok: true, msg: res.message || `Đã tiêu ${fmtNum(pts)} điểm theo FEFO từ thẻ ${card.CardNo}` });
      setRedeemRef('');
      await loadAll();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdjust = async (e) => {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    try {
      const r = await apiPost('/api/v1/loyalty/point-adjust', {
        CardNo: card.CardNo,
        PointsDelta: Number(adjPts || 0),
        Reason: adjReason
      });
      setFlash({ ok: true, msg: r.message || 'Đã lập phiếu điều chỉnh điểm chờ duyệt 2 cấp' });
      await loadAll();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleUseBenefit = async (e) => {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    try {
      const r = await apiPost('/api/ops/benefits/use', {
        CardNo: card.CardNo,
        ProgramCode: useBen.ProgramCode,
        QtyUsed: Number(useBen.QtyUsed || 1),
        RefNo: useBen.RefNo,
        DealerCode: useBen.DealerCode || card.DealerCode || 'HTC.HN01'
      });
      setFlash({ ok: true, msg: r.message || 'Đã ghi nhận sử dụng ưu đãi cho hội viên' });
      setUseBen(prev => ({ ...prev, ProgramCode: '', RefNo: '' }));
      await loadAll();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !card) {
    return <div className="card"><div className="muted">Đang tải hồ sơ Hội viên {decodedKey}...</div></div>;
  }

  if (!card) {
    return (
      <div className="card">
        <h2>Không tìm thấy hội viên {decodedKey}</h2>
        <button type="button" className="ghost" onClick={onBack}>← Quay lại danh sách Loyalty</button>
      </div>
    );
  }

  const ptsAvail = Number(card.PointAvail ?? card.PointsInThePeriod ?? 0);
  const ptsTarget = Number(upgradeCond?.MaxPointsInThePeriod || 2000);
  const visitsAvail = Number(upgradeCond?.QtyVisitAvail ?? card.QtyVisitAvail ?? 0);
  const visitsTarget = Number(upgradeCond?.MaxServicesInThePeriod || 4);
  const ptsPct = Math.min(100, Math.round((ptsAvail / Math.max(1, ptsTarget)) * 100));
  const visitsPct = Math.min(100, Math.round((visitsAvail / Math.max(1, visitsTarget)) * 100));

  return (
    <div className="fp-page">
      <div className="fp-header card">
        <div className="fp-header-top">
          <div className="fp-header-left">
            <button type="button" className="ghost sm" onClick={onBack}>← Danh sách Hội viên</button>
            <span className="detail-code-pill">{card.MemberNo}</span>
            <span className="pill mono">{card.CardNo}</span>
            <span className="badge primary">{card.CardTypeName || card.CardType}</span>
            <span className={`badge ${card.CardStatus === 'ACTIVE' ? 'ok' : 'warn'}`}>{card.CardStatus || 'ACTIVE'}</span>
          </div>
          <div className="toolbar-group">
            <button type="button" className="btn secondary sm" onClick={() => setTab('history')}>+ Cộng / Tiêu điểm</button>
            <button type="button" className="btn ok sm" onClick={() => setTab('adjust')}>Điều chỉnh &amp; Ưu đãi</button>
            <button type="button" className="btn danger sm" disabled={busy} onClick={async () => {
              try {
                await apiDelete(`/api/ops/cards/${encodeURIComponent(card.CardNo)}`);
                onBack?.();
              } catch (e) { setFlash({ ok: false, msg: e.message }); }
            }}>Xóa thẻ</button>
          </div>
        </div>
        <div className="fp-title-row">
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>{card.CustomerName} — {card.PlateNo || 'Chưa gắn biển số'}</h1>
            <div className="provenance">
              SĐT: <span className="mono">{card.CustomerMobile || '—'}</span> · Dòng xe: <b>{card.ModelName || card.ModelCode || 'Hyundai'}</b> · VIN: <span className="mono">{card.VIN || '—'}</span> · Đại lý: <b>{card.DealerCode}</b>
            </div>
          </div>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <div className="fp-kpi-grid">
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Điểm khả dụng</span>
          <strong className="fp-kpi-val tnum" style={{ color: 'var(--brand)' }}>{fmtNum(ptsAvail)} điểm</strong>
          <span className="muted">Tổng tích lũy: {fmtNum(card.PointTotal ?? ptsAvail)} điểm</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Số dư &amp; Chi tiêu</span>
          <strong className="fp-kpi-val tnum">{fmtVnd(card.Balance)}</strong>
          <span className="muted">Tổng chi tiêu: {fmtVnd(card.TotalAmountMember)}</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Lô điểm FEFO đang mở</span>
          <strong className="fp-kpi-val tnum">{pointLots.length} lô</strong>
          <span className="muted">{expPoints.length} bản ghi sắp hết hạn</span>
        </div>
        <div className="fp-kpi-card">
          <span className="fp-kpi-label">Dự báo Hạng kỳ tới</span>
          <strong className="fp-kpi-val">{rankExpect?.CardTypeUseExpect || card.CardType}</strong>
          <span className="muted">Biến động: {rankExpect?.RankActionType || 'KEEP'} · {visitsAvail} lượt DV</span>
        </div>
      </div>

      <div className="tabs">
        {[
          { k: 'card', l: '1. Thẻ & Hạng' },
          { k: 'fefo', l: `2. Lô điểm FEFO (${pointLots.length})` },
          { k: 'history', l: `3. Lịch sử Tích/Tiêu điểm (${pointsHistory.length})` },
          { k: 'adjust', l: `4. Điều chỉnh & Ưu đãi (${adjustReqs.length + usedBenefits.length})` }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'card' && (
        <div className="grid-2">
          <div className="card">
            <h2>Thông tin Thẻ &amp; Chủ thẻ</h2>
            <div className="detail-kv-grid" style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
              <div className="detail-kv"><div className="detail-kv-label">Mã hội viên</div><div className="detail-kv-val mono">{card.MemberNo}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số thẻ</div><div className="detail-kv-val mono">{card.CardNo}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Hạng thẻ</div><div className="detail-kv-val">{card.CardTypeName || card.CardType}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Nguồn phát hành</div><div className="detail-kv-val">{card.CardSourceCode || 'HYUNDAIME'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Ngày hiệu lực</div><div className="detail-kv-val mono">{card.EffDateStart || card.RegistrationDate || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Ngày hết hạn</div><div className="detail-kv-val mono">{card.EffDateEnd || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Biển số xe</div><div className="detail-kv-val mono">{card.PlateNo || '—'}</div></div>
              <div className="detail-kv"><div className="detail-kv-label">Số khung VIN</div><div className="detail-kv-val mono">{card.VIN || '—'}</div></div>
              <div className="detail-kv full"><div className="detail-kv-label">Địa chỉ chủ thẻ</div><div className="detail-kv-val">{card.CustomerAddress || '—'}</div></div>
            </div>
          </div>

          <div className="card">
            <h2>Tiến độ Xét hạng &amp; Chính sách Nâng hạng</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <span>Điểm xét hạng trong kỳ</span>
                  <strong className="tnum">{fmtNum(ptsAvail)} / {fmtNum(ptsTarget)} điểm ({ptsPct}%)</strong>
                </div>
                <div className="fp-progress"><div className="fp-progress-bar" style={{ width: `${ptsPct}%` }} /></div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <span>Lượt dịch vụ xưởng trong kỳ</span>
                  <strong className="tnum">{visitsAvail} / {visitsTarget} lượt ({visitsPct}%)</strong>
                </div>
                <div className="fp-progress"><div className="fp-progress-bar ok" style={{ width: `${visitsPct}%` }} /></div>
              </div>
            </div>
            <h3 style={{ fontSize: 14, marginBottom: 8 }}>Chính sách Hạng thẻ Hệ thống</h3>
            <DataTable
              rows={rankPolicies}
              noRowDetail
              columns={[
                { key: 'RankPolicyCode', label: 'Mã CS', render: r => <span className="mono">{r.RankPolicyCode}</span> },
                { key: 'CardType', label: 'Hạng' },
                { key: 'PointUpBegin', label: 'Điểm lên', align: 'right' },
                { key: 'QtyVisitUpBegin', label: 'Lượt lên', align: 'right' },
                { key: 'PointKeepBegin', label: 'Giữ hạng', align: 'right' }
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'fefo' && (
        <div className="grid-2">
          <div className="card">
            <h2>Lô điểm theo Hạn sử dụng FEFO ({pointLots.length})</h2>
            <DataTable
              rows={pointLots}
              noRowDetail
              emptyText="Chưa có lô điểm FEFO riêng cho thẻ này."
              columns={[
                { key: 'LotCode', label: 'Mã lô', render: l => <b className="mono">{l.LotCode}</b> },
                { key: 'EarnedPoints', label: 'Tích ban đầu', align: 'right', render: l => fmtNum(l.EarnedPoints) },
                { key: 'RemainingPoints', label: 'Còn lại', align: 'right', render: l => <b>{fmtNum(l.RemainingPoints)}</b> },
                { key: 'ExpiresAt', label: 'Ngày hết hạn', render: l => <span className="tnum">{l.ExpiresAt}</span> },
                { key: 'Status', label: 'Trạng thái', render: l => <span className={`badge ${l.Status === 'ACTIVE' ? 'ok' : 'warn'}`}>{l.Status}</span> }
              ]}
            />
          </div>
          <div className="card">
            <h2>Cảnh báo Điểm sắp hết hạn ({expPoints.length})</h2>
            <DataTable
              rows={expPoints}
              noRowDetail
              emptyText="Không có điểm sắp hết hạn cho hội viên này."
              columns={[
                { key: 'CardNo', label: 'Số thẻ', render: r => <span className="mono">{r.CardNo}</span> },
                { key: 'PointAvail', label: 'Điểm sắp hết hạn', align: 'right', render: r => <b style={{ color: '#b45309' }}>{fmtNum(r.PointAvail)}</b> },
                { key: 'AmountChTotal', label: 'Giá trị quy đổi', align: 'right', render: r => fmtVnd(r.AmountChTotal) },
                { key: 'PointExpiryDTime', label: 'Thời điểm hết hạn', render: r => <span className="tnum">{r.PointExpiryDTime || r.EffDateEnd || '—'}</span> }
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'history' && (
        <>
          <div className="grid-2">
            <form className="card" onSubmit={handleAddPoints}>
              <h2>+ Cộng điểm trực tiếp vào thẻ {card.CardNo}</h2>
              <div className="form-grid">
                <div className="field">
                  <label>Số điểm cộng thêm *</label>
                  <input type="number" min="1" required value={addPts} onChange={e => setAddPts(e.target.value)} />
                </div>
                <div className="field">
                  <label>Giá trị quy chiếu (tự tính)</label>
                  <input disabled value={fmtVnd(Number(addPts || 0) * 10000)} />
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <button type="submit" className="secondary" disabled={busy}>+ Xác nhận Cộng điểm</button>
              </div>
            </form>

            <form className="card" onSubmit={handleRedeemPoints}>
              <h2>− Tiêu điểm (Redeem FEFO) từ thẻ {card.CardNo}</h2>
              <div className="form-grid">
                <div className="field">
                  <label>Số điểm tiêu (Khả dụng: {fmtNum(ptsAvail)}) *</label>
                  <input type="number" min="1" required value={redeemPts} onChange={e => setRedeemPts(e.target.value)} />
                </div>
                <div className="field">
                  <label>Chứng từ / Lý do quy đổi</label>
                  <input value={redeemRef} onChange={e => setRedeemRef(e.target.value)} placeholder="VD: Đổi voucher bảo dưỡng / RO-..." />
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <button type="submit" disabled={busy}>Xác nhận Tiêu điểm (FEFO)</button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Sao kê Biến động Điểm Thưởng ({pointsHistory.length} giao dịch)</h2>
            <DataTable
              rows={pointsHistory}
              noRowDetail
              emptyText="Chưa có giao dịch tích/tiêu điểm nào."
              columns={[
                { key: 'AutoId', label: 'Mã GD', render: r => <span className="mono">{r.AutoId}</span> },
                { key: 'RefCode', label: 'Tham chiếu', render: r => <span className="mono">{r.RefCode || '—'}</span> },
                { key: 'DealPointType', label: 'Loại GD', render: r => <span className="pill">{r.DealPointType}</span> },
                { key: 'PointChTotal', label: 'Điểm +/-', align: 'right', render: r => <b style={{ color: Number(r.PointChTotal) >= 0 ? '#15803d' : '#b91c1c' }}>{Number(r.PointChTotal) >= 0 ? '+' : ''}{fmtNum(r.PointChTotal)}</b> },
                { key: 'AmountChTotal', label: 'Quy đổi (VNĐ)', align: 'right', render: r => fmtVnd(r.AmountChTotal) },
                { key: 'CreateDateTime', label: 'Ngày ghi nhận', render: r => <span className="tnum">{r.CreateDateTime || r.LogLUDateTime || '—'}</span> }
              ]}
              renderActions={r => r.PointChTotal > 0 && r.DealPointType !== 'POINT_REVERSAL' && (
                <button type="button" className="warn sm" disabled={busy} onClick={async () => {
                  try {
                    const res = await apiPost(`/api/v1/loyalty/points/reverse/${encodeURIComponent(r.AutoId)}`, {});
                    setFlash({ ok: true, msg: res.message });
                    await loadAll();
                  } catch (err) { setFlash({ ok: false, msg: err.message }); }
                }}>Đảo điểm</button>
              )}
            />
          </div>
        </>
      )}

      {tab === 'adjust' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="grid-2">
            <form className="card" onSubmit={handleCreateAdjust}>
              <h2>+ Lập Phiếu Điều chỉnh Điểm (Duyệt 2 cấp Maker-Checker)</h2>
              <div className="form-grid">
                <div className="field"><label>Điểm điều chỉnh (+/-) *</label><input type="number" required value={adjPts} onChange={e => setAdjPts(e.target.value)} /></div>
                <div className="field" style={{ gridColumn: 'span 2' }}><label>Lý do điều chỉnh *</label><input required value={adjReason} onChange={e => setAdjReason(e.target.value)} /></div>
              </div>
              <div style={{ marginTop: 12 }}><button type="submit" disabled={busy}>+ Trình phiếu điều chỉnh</button></div>
            </form>

            <form className="card" onSubmit={handleUseBenefit}>
              <h2>+ Ghi nhận Sử dụng Ưu đãi cho {card.CardNo}</h2>
              <div className="form-grid">
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Chương trình ưu đãi *</label>
                  <select required value={useBen.ProgramCode} onChange={e => setUseBen({ ...useBen, ProgramCode: e.target.value })}>
                    <option value="">-- Chọn chương trình --</option>
                    {benefits.map(b => <option key={b.ProgramCode} value={b.ProgramCode}>{b.ProgramCode} — {b.ProgramName}</option>)}
                  </select>
                </div>
                <div className="field"><label>SL dùng</label><input type="number" min="1" value={useBen.QtyUsed} onChange={e => setUseBen({ ...useBen, QtyUsed: e.target.value })} /></div>
                <div className="field"><label>Số RO tham chiếu</label><input value={useBen.RefNo} onChange={e => setUseBen({ ...useBen, RefNo: e.target.value })} placeholder="RO-..." /></div>
              </div>
              <div style={{ marginTop: 12 }}><button type="submit" className="ok" disabled={busy}>+ Ghi nhận sử dụng ưu đãi</button></div>
            </form>
          </div>

          <div className="card">
            <h2>Phiếu Điều chỉnh Điểm Maker-Checker ({adjustReqs.length})</h2>
            <DataTable
              rows={adjustReqs}
              noRowDetail
              emptyText="Chưa có phiếu điều chỉnh điểm nào cho thẻ này."
              columns={[
                { key: 'RequestCode', label: 'Mã phiếu', render: r => <b className="mono">{r.RequestCode}</b> },
                { key: 'PointsDelta', label: 'Điểm +/-', align: 'right', render: r => <b>{fmtNum(r.PointsDelta)}</b> },
                { key: 'Reason', label: 'Lý do' },
                { key: 'Status', label: 'Trạng thái', render: r => <span className={`badge ${r.Status === 'APPROVED' ? 'ok' : r.Status === 'REJECTED' ? 'err' : 'warn'}`}>{r.Status}</span> }
              ]}
              renderActions={r => r.Status === 'PENDING_APPROVAL' && (
                <div className="toolbar-group">
                  <button type="button" className="ok sm" disabled={busy} onClick={async () => { const res = await apiPost(`/api/v1/loyalty/point-adjust/${r.Id}/decision`, { Decision: 'APPROVED' }); setFlash({ ok: true, msg: res.message }); await loadAll(); }}>Duyệt</button>
                  <button type="button" className="danger sm" disabled={busy} onClick={async () => { const res = await apiPost(`/api/v1/loyalty/point-adjust/${r.Id}/decision`, { Decision: 'REJECTED' }); setFlash({ ok: true, msg: res.message }); await loadAll(); }}>Từ chối</button>
                </div>
              )}
            />
          </div>

          <div className="grid-2">
            <div className="card">
              <h2>Ưu đãi đã sử dụng ({usedBenefits.length})</h2>
              <DataTable
                rows={usedBenefits}
                noRowDetail
                emptyText="Hội viên chưa sử dụng ưu đãi nào."
                columns={[
                  { key: 'PrProgramCode', label: 'Mã CT', render: r => <span className="mono">{r.PrProgramCode}</span> },
                  { key: 'PrProgramName', label: 'Tên chương trình' },
                  { key: 'QtyPrUsed', label: 'SL', align: 'right' },
                  { key: 'UsePrmDTime', label: 'Thời điểm' }
                ]}
              />
            </div>
            <div className="card">
              <h2>Giao dịch Chiết khấu Hội viên ({discounts.length})</h2>
              <DataTable
                rows={discounts}
                noRowDetail
                emptyText="Chưa có giao dịch chiết khấu nào."
                columns={[
                  { key: 'PolicyCode', label: 'Chính sách' },
                  { key: 'PolicyDiscountRate', label: '% CK', align: 'right', render: r => `${r.PolicyDiscountRate}%` },
                  { key: 'AmountForDC', label: 'Doanh thu', align: 'right', render: r => fmtVnd(r.AmountForDC) },
                  { key: 'PointChTotal', label: 'Tiền CK', align: 'right', render: r => <b>{fmtVnd(r.PointChTotal)}</b> }
                ]}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
