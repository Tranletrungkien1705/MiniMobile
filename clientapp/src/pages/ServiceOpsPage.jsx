/**
 * @fileoverview Màn hình Quản lý Xưởng Dịch vụ, Bảo dưỡng, Bảo hành & Đánh giá Dịch vụ.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, exportTable, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';
import { useVinaPageExport } from '../vinacore-ui/index.js';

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
  CRE: { next: 'INGA', label: 'Đang sửa', cls: 'secondary' },
  PRT: { next: 'INGA', label: 'Đang sửa', cls: 'secondary' },
  HRO: { next: 'INGA', label: 'Đang sửa', cls: 'secondary' },
  INGA: { next: 'RPRD', label: 'Sửa xong', cls: 'secondary' },
  RPRD: { next: 'CEND', label: 'Kiểm tra', cls: 'secondary' },
  CEND: { next: 'FNS', label: 'Giao xe', cls: 'ok' },
  FNS: { next: 'PAID', label: 'Thanh toán (PAID)', cls: 'ok' }
};

const WARRANTY_STATUS_LABEL = {
  PENDING: { label: 'Chờ thẩm định', tone: 'warn' },
  APPROVED: { label: 'Đã duyệt', tone: 'info' },
  SETTLED: { label: 'Đã quyết toán', tone: 'ok' },
  REJECTED: { label: 'Từ chối', tone: 'err' }
};

const EMPTY_CLAIM = {
  RONo: '',
  ClaimType: 'WARRANTY',
  IssueDescription: '',
  ClaimAmount: 2500000
};

const EMPTY_CSAT = {
  RONo: '',
  Rating: 5.0,
  ServiceSpeed: 'Đúng hẹn',
  AdvisorScore: 'Tận tâm · Chuyên nghiệp',
  FeedbackNote: ''
};

const EMPTY_RO = {
  CustomerName: '',
  CustomerMobile: '',
  PlateNo: '',
  VIN: '',
  ModelCode: 'TUCSON',
  ModelName: 'Hyundai Tucson',
  DealerCode: 'HTC.HN01',
  CusRequest: 'Bảo dưỡng định kỳ 10.000 km',
  KM: '10000',
  ROType: 'BDD',
  ExpenseType: 'ROREPAIR',
  StatusCode: 'CRE',
  Price: 2500000,
  VAT: 10,
  ReminderMaintanceDate: '2026-09-29'
};

/**
 * Trang quản lý Xưởng dịch vụ: Lệnh sửa chữa RO, Lịch sử bảo dưỡng, Bảo hành, Đánh giá dịch vụ, Báo giá & KH đã dùng dịch vụ.
 */
export default function ServiceOpsPage({ pickers, globalSearch, activeTab, onTabChange, onNavigate }) {
  const [tab, setLocalTab] = useState(activeTab || 'ro-crud');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [ros, setRos] = useState([]);
  const [roForm, setRoForm] = useState(EMPTY_RO);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pickerType, setPickerType] = useState('');
  const [drawerItem, setDrawerItem] = useState(null); // { kind: 'ro'|'reminder'|'warranty'|'review'|'quote'|'used', data }
  const [flash, setFlash] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [remDate, setRemDate] = useState('2026-09-29 23:59:59');
  const [remData, setRemData] = useState([]);
  const [roSvcData, setRoSvcData] = useState([]);
  const [usedSvcData, setUsedSvcData] = useState([]);
  const [warrantyClaims, setWarrantyClaims] = useState([]);
  const [csatReviews, setCsatReviews] = useState([]);
  const [supplements, setSupplements] = useState([]);
  const [vocTickets, setVocTickets] = useState([]);
  const [roWorkCtx, setRoWorkCtx] = useState({ details: [], supplements: [], qc: null });
  const [detForm, setDetForm] = useState({ LineType: 'LABOR', ItemCode: 'SV-PM10K', ItemName: 'Bảo dưỡng nhanh 10.000 km', Qty: 1, UnitPrice: 450000 });
  const [supForm, setSupForm] = useState({ Description: '', Amount: 850000 });
  const [claimForm, setClaimForm] = useState(EMPTY_CLAIM);
  const [csatForm, setCsatForm] = useState(EMPTY_CSAT);

  const loadRos = async () => {
    try {
      const term = q.trim() || globalSearch.trim();
      const res = await apiGet(`/api/ops/repair-orders?q=${encodeURIComponent(term)}&status=${encodeURIComponent(statusFilter)}`);
      setRos(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadReminders = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetServiceReminders', { Date: remDate, Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setRemData(res.ServiceReminders?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadRoService = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetSerRoService', { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setRoSvcData(res.SerRoService?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadUsedService = async () => {
    try {
      const res = await callGateway('/api/HTCReport/GetCustomersUsedService', { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 });
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      setUsedSvcData(res.Ser_Customer?.Items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadWarrantyClaims = async () => {
    try {
      const res = await apiGet(`/api/ops/warranty-claims?q=${encodeURIComponent(globalSearch || '')}`);
      setWarrantyClaims(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadCsatReviews = async () => {
    try {
      const res = await apiGet(`/api/ops/csat-reviews?q=${encodeURIComponent(globalSearch || '')}`);
      setCsatReviews(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadVocAndSupplements = async () => {
    try {
      const [sRes, vRes] = await Promise.all([
        apiGet('/api/v1/workshop/supplements'),
        apiGet('/api/v1/workshop/voc-tickets')
      ]);
      setSupplements(sRes.items || []);
      setVocTickets(vRes.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const loadRoWorkCtx = async (roid) => {
    try {
      const res = await apiGet(`/api/v1/workshop/ro/${encodeURIComponent(roid)}/details`);
      setRoWorkCtx(res);
    } catch {
      setRoWorkCtx({ details: [], supplements: [], qc: null });
    }
  };

  useEffect(() => { loadRos(); }, [statusFilter, globalSearch]);
  useEffect(() => {
    if (tab === 'reminders') loadReminders();
    else if (tab === 'serro-v1') loadRoService();
    else if (tab === 'used-v1') loadUsedService();
    else if (tab === 'warranty') loadWarrantyClaims();
    else if (tab === 'reviews') loadCsatReviews();
    else if (tab === 'voc') loadVocAndSupplements();
  }, [tab, globalSearch]);

  useVinaPageExport({
    title: tab === 'reminders'
      ? 'Lịch sử & Nhắc bảo dưỡng'
      : tab === 'warranty'
        ? 'Bảo hành & Bảo hiểm'
        : tab === 'reviews'
          ? 'Đánh giá Dịch vụ CSAT'
          : tab === 'serro-v1'
            ? 'Báo giá & Tiến độ RO'
            : tab === 'used-v1'
              ? 'Khách hàng đã làm dịch vụ'
              : tab === 'voc'
                ? 'Phát sinh & Khiếu nại VOC'
                : 'Lệnh sửa chữa Xưởng 3S (RO)',
    onExportExcel: () => {
      if (tab === 'reminders') {
        return exportTable('xlsx', {
          title: 'Danh sách Lịch sử & Nhắc Bảo dưỡng Định kỳ',
          subtitle: `Tổng ${remData.length} xe đến hạn`,
          fileName: 'nhac-bao-duong-dinh-ky',
          columns: [
            { key: 'ROID', label: 'ROID' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD' },
            { key: 'DealerCode', label: 'Đại lý' }
          ],
          rows: remData
        });
      }
      if (tab === 'warranty') {
        return exportTable('xlsx', {
          title: 'Danh sách Hồ sơ Bảo hành & Bồi thường Bảo hiểm',
          subtitle: `Tổng ${warrantyClaims.length} hồ sơ`,
          fileName: 'ho-so-bao-hanh-bao-hiem',
          columns: [
            { key: 'ClaimNo', label: 'Số hồ sơ' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'ClaimType', label: 'Phân loại' },
            { key: 'Status', label: 'Trạng thái' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ClaimAmount', label: 'Đề nghị (VNĐ)', align: 'right' },
            { key: 'ApprovedAmount', label: 'Đã duyệt (VNĐ)', align: 'right' }
          ],
          rows: warrantyClaims
        });
      }
      if (tab === 'reviews') {
        return exportTable('xlsx', {
          title: 'Danh sách Đánh giá Chất lượng Dịch vụ CSAT',
          subtitle: `Tổng ${csatReviews.length} phiếu đánh giá`,
          fileName: 'danh-gia-dich-vu-csat',
          columns: [
            { key: 'ReviewNo', label: 'Mã phiếu' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'Rating', label: 'Điểm CSAT', align: 'right' },
            { key: 'ServiceSpeed', label: 'Tiến độ' },
            { key: 'DealerCode', label: 'Đại lý' }
          ],
          rows: csatReviews
        });
      }
      if (tab === 'serro-v1') {
        return exportTable('xlsx', {
          title: 'Báo giá & Tiến độ Lệnh sửa chữa RO',
          subtitle: `Tổng ${roSvcData.length} lệnh RO`,
          fileName: 'bao-gia-tien-do-ro',
          columns: [
            { key: 'RONo', label: 'Số báo giá' },
            { key: 'StatusName', label: 'Trạng thái' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'KM', label: 'Số KM', align: 'right' },
            { key: 'CusRequest', label: 'Yêu cầu' },
            { key: 'Creator', label: 'Cố vấn' }
          ],
          rows: roSvcData
        });
      }
      if (tab === 'used-v1') {
        return exportTable('xlsx', {
          title: 'Danh sách Khách hàng Đã hoàn tất Dịch vụ',
          subtitle: `Tổng ${usedSvcData.length} lượt khách hàng`,
          fileName: 'khach-hang-da-lam-dich-vu',
          columns: [
            { key: 'ROID', label: 'ROID' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'ActualDeliveryDate', label: 'Ngày giao xe' },
            { key: 'DealerCode', label: 'Đại lý' }
          ],
          rows: usedSvcData
        });
      }
      if (tab === 'voc') {
        const rows = vocTickets.length > 0 ? vocTickets : supplements;
        const cols = vocTickets.length > 0
          ? [
              { key: 'TicketNo', label: 'Mã VOC' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'Rating', label: 'Sao', align: 'right' },
              { key: 'SlaDueAt', label: 'Hạn SLA 4h' },
              { key: 'Status', label: 'Trạng thái' }
            ]
          : [
              { key: 'SupplementNo', label: 'Số phiếu' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'Description', label: 'Nội dung phát sinh' },
              { key: 'Amount', label: 'Số tiền (VNĐ)', align: 'right' },
              { key: 'ApprovalStatus', label: 'Trạng thái' }
            ];
        return exportTable('xlsx', {
          title: 'Phát sinh Báo giá & Khiếu nại VOC SLA 4h',
          subtitle: `VOC: ${vocTickets.length} · Phát sinh: ${supplements.length}`,
          fileName: 'phat-sinh-bao-gia-va-voc',
          columns: cols,
          rows
        });
      }
      return exportTable('xlsx', {
        title: 'Danh sách Lệnh sửa chữa Xưởng 3S (RO)',
        subtitle: `Tổng ${ros.length} lệnh sửa chữa`,
        fileName: 'lenh-sua-chua-ro',
        columns: [
          { key: 'ROID', label: 'ROID' },
          { key: 'RONo', label: 'Số RO' },
          { key: 'StatusName', label: 'Trạng thái' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Dòng xe' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD' },
          { key: 'CustomerFee', label: 'Phí KH (sau VAT)', align: 'right' }
        ],
        rows: ros
      });
    },
    onExportPdf: () => {
      if (tab === 'reminders') {
        return exportTable('pdf', {
          title: 'LỊCH SỬ & NHẮC BẢO DƯỠNG ĐỊNH KỲ',
          subtitle: `Tổng ${remData.length} xe đến hạn`,
          fileName: 'nhac-bao-duong-dinh-ky',
          columns: [
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'ReminderMaintanceDate', label: 'Ngày nhắc' }
          ],
          rows: remData
        });
      }
      if (tab === 'warranty') {
        return exportTable('pdf', {
          title: 'HỒ SƠ BẢO HÀNH & BỒI THƯỜNG BẢO HIỂM',
          subtitle: `Tổng ${warrantyClaims.length} hồ sơ`,
          fileName: 'ho-so-bao-hanh-bao-hiem',
          columns: [
            { key: 'ClaimNo', label: 'Số HS' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'ClaimType', label: 'Loại' },
            { key: 'Status', label: 'Trạng thái' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'ApprovedStr', label: 'Đã duyệt', align: 'right' }
          ],
          rows: warrantyClaims.map(r => ({ ...r, ApprovedStr: fmtVnd(r.ApprovedAmount) }))
        });
      }
      if (tab === 'reviews') {
        return exportTable('pdf', {
          title: 'ĐÁNH GIÁ CHẤT LƯỢNG DỊCH VỤ (CSAT)',
          subtitle: `Tổng ${csatReviews.length} đánh giá`,
          fileName: 'danh-gia-dich-vu-csat',
          columns: [
            { key: 'ReviewNo', label: 'Mã phiếu' },
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'Rating', label: 'Điểm', align: 'right' },
            { key: 'ServiceSpeed', label: 'Tiến độ' }
          ],
          rows: csatReviews
        });
      }
      if (tab === 'serro-v1') {
        return exportTable('pdf', {
          title: 'BÁO GIÁ & TIẾN ĐỘ LỆNH SỬA CHỮA RO',
          subtitle: `Tổng ${roSvcData.length} lệnh RO`,
          fileName: 'bao-gia-tien-do-ro',
          columns: [
            { key: 'RONo', label: 'Số BG' },
            { key: 'StatusName', label: 'Trạng thái' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'Creator', label: 'Cố vấn' }
          ],
          rows: roSvcData
        });
      }
      if (tab === 'used-v1') {
        return exportTable('pdf', {
          title: 'KHÁCH HÀNG ĐÃ HOÀN TẤT DỊCH VỤ',
          subtitle: `Tổng ${usedSvcData.length} lượt`,
          fileName: 'khach-hang-da-lam-dich-vu',
          columns: [
            { key: 'RONo', label: 'Số RO' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerMobile', label: 'SĐT' },
            { key: 'PlateNo', label: 'Biển số' },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'ActualDeliveryDate', label: 'Ngày giao xe' }
          ],
          rows: usedSvcData
        });
      }
      if (tab === 'voc') {
        const rows = vocTickets.length > 0 ? vocTickets : supplements;
        const cols = vocTickets.length > 0
          ? [
              { key: 'TicketNo', label: 'Mã VOC' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'Rating', label: 'Sao', align: 'right' },
              { key: 'SlaDueAt', label: 'Hạn SLA' },
              { key: 'Status', label: 'Trạng thái' }
            ]
          : [
              { key: 'SupplementNo', label: 'Số phiếu' },
              { key: 'RONo', label: 'Số RO' },
              { key: 'Description', label: 'Nội dung' },
              { key: 'Amount', label: 'Số tiền', align: 'right' },
              { key: 'ApprovalStatus', label: 'Trạng thái' }
            ];
        return exportTable('pdf', {
          title: 'PHÁT SINH BÁO GIÁ & KHIẾU NẠI VOC',
          subtitle: `VOC: ${vocTickets.length} · Phát sinh: ${supplements.length}`,
          fileName: 'phat-sinh-bao-gia-va-voc',
          columns: cols,
          rows
        });
      }
      return exportTable('pdf', {
        title: 'DANH SÁCH LỆNH SỬA CHỮA XƯỞNG 3S (RO)',
        subtitle: `Tổng ${ros.length} lệnh RO`,
        fileName: 'lenh-sua-chua-ro',
        columns: [
          { key: 'RONo', label: 'Số RO' },
          { key: 'StatusName', label: 'Trạng thái' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Dòng xe' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'FeeStr', label: 'Phí KH', align: 'right' }
        ],
        rows: ros.map(r => ({ ...r, FeeStr: fmtVnd(r.CustomerFee ?? r.Fee ?? 0) }))
      });
    }
  }, [tab, ros, remData, warrantyClaims, csatReviews, roSvcData, usedSvcData, vocTickets, supplements]);

  const createRo = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/repair-orders', {
        ...roForm,
        Price: Number(roForm.Price || 0),
        VAT: Number(roForm.VAT || 0)
      });
      setFlash({ ok: true, msg: `Đã tạo lệnh sửa chữa ${res.item?.RONo} (#${res.item?.ROID})` });
      setRoForm(EMPTY_RO);
      await loadRos();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const advanceStatus = async (roid, nextStatus) => {
    setActionBusy(true);
    try {
      const res = await apiPut(`/api/ops/repair-orders/${encodeURIComponent(roid)}/advance`, { StatusCode: nextStatus });
      const updated = res.item || {};
      setFlash({ ok: true, msg: res.message || `Lệnh sửa chữa #${roid} đã chuyển sang ${updated.StatusName || nextStatus}` });
      await loadRos();
      if (drawerItem?.data?.ROID === roid) {
        setDrawerItem(prev => prev ? {
          ...prev,
          data: { ...prev.data, StatusCode: updated.StatusCode || nextStatus, StatusName: updated.StatusName || prev.data.StatusName, ProgressPct: updated.ProgressPct }
        } : null);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const deleteRo = async (roid) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/ops/repair-orders/${encodeURIComponent(roid)}`);
      setFlash({ ok: true, msg: `Đã xóa lệnh sửa chữa #${roid}` });
      if (drawerItem?.data?.ROID === roid) setDrawerItem(null);
      await loadRos();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const createWarrantyClaim = async (e) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      const res = await apiPost('/api/ops/warranty-claims', {
        ...claimForm,
        ClaimAmount: Number(claimForm.ClaimAmount || 0)
      });
      setFlash({ ok: true, msg: res.message || `Đã tạo hồ sơ ${res.item?.ClaimNo}` });
      setClaimForm(EMPTY_CLAIM);
      await loadWarrantyClaims();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const updateWarrantyStatus = async (id, nextStatus) => {
    setActionBusy(true);
    try {
      const res = await apiPut(`/api/ops/warranty-claims/${id}/status`, { Status: nextStatus });
      setFlash({ ok: true, msg: res.message });
      await loadWarrantyClaims();
      if (drawerItem?.kind === 'warranty' && drawerItem.data?.Id === id && res.item) {
        setDrawerItem({ kind: 'warranty', data: res.item });
      }
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const deleteWarrantyClaim = async (id) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/ops/warranty-claims/${id}`);
      setFlash({ ok: true, msg: `Đã xóa hồ sơ bảo hành #${id}` });
      if (drawerItem?.kind === 'warranty' && drawerItem.data?.Id === id) setDrawerItem(null);
      await loadWarrantyClaims();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const createCsatReview = async (e) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      const res = await apiPost('/api/ops/csat-reviews', {
        ...csatForm,
        Rating: Number(csatForm.Rating || 5.0)
      });
      setFlash({ ok: true, msg: res.message || `Đã ghi nhận đánh giá ${res.item?.ReviewNo}` });
      setCsatForm(EMPTY_CSAT);
      await loadCsatReviews();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const deleteCsatReview = async (id) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/ops/csat-reviews/${id}`);
      setFlash({ ok: true, msg: `Đã xóa đánh giá #${id}` });
      if (drawerItem?.kind === 'review' && drawerItem.data?.Id === id) setDrawerItem(null);
      await loadCsatReviews();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const pickerConfig = useMemo(() => {
    if (pickerType === 'customer') {
      return {
        title: 'Chọn Khách hàng & Xe vào xưởng',
        rows: pickers?.customers || [],
        columns: [
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Model' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        onPick: r => setRoForm(f => ({
          ...f,
          CustomerName: r.CustomerName || f.CustomerName,
          CustomerMobile: r.CustomerMobile || f.CustomerMobile,
          PlateNo: r.PlateNo || f.PlateNo,
          VIN: r.VIN || f.VIN,
          ModelCode: r.ModelCode || f.ModelCode,
          ModelName: r.ModelName || f.ModelName,
          DealerCode: r.DealerCode || f.DealerCode
        }))
      };
    }
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý xưởng dịch vụ',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' }
        ],
        onPick: r => setRoForm(f => ({ ...f, DealerCode: r.DealerCode }))
      };
    }
    if (pickerType === 'model') {
      return {
        title: 'Chọn Dòng xe',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'ModelName', label: 'Tên xe' }
        ],
        onPick: r => setRoForm(f => ({ ...f, ModelCode: r.ModelCode, ModelName: r.ModelName }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  const qSearch = (globalSearch || '').trim().toLowerCase();
  const filt = (arr) => !qSearch ? arr : arr.filter(x => JSON.stringify(x).toLowerCase().includes(qSearch));

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;

    if (kind === 'warranty') {
      const stMeta = WARRANTY_STATUS_LABEL[data.Status] || { label: data.Status, tone: 'neutral' };
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.ClaimNo}
          title={data.CustomerName || 'Hồ sơ Bảo hành / Bảo hiểm'}
          subtitle={`RO ${data.RONo} · ${data.PlateNo || '—'} · ${data.DealerCode || ''}`}
          badges={[
            { label: data.ClaimType === 'INSURANCE' ? 'Bảo hiểm vật chất' : 'Bảo hành chính hãng', tone: 'primary' },
            { label: stMeta.label, tone: stMeta.tone }
          ]}
          sections={[
            {
              title: 'Thông tin Hồ sơ Bảo hành / Bảo hiểm',
              items: [
                { label: 'Số hồ sơ', value: data.ClaimNo, mono: true },
                { label: 'Số lệnh RO', value: data.RONo, mono: true },
                { label: 'Phân loại', value: data.ClaimType === 'INSURANCE' ? 'Bảo hiểm vật chất' : 'Bảo hành chính hãng' },
                { label: 'Trạng thái', value: stMeta.label },
                { label: 'Khách hàng', value: data.CustomerName },
                { label: 'SĐT', value: data.CustomerMobile, mono: true },
                { label: 'Biển số', value: data.PlateNo, mono: true },
                { label: 'Số khung (VIN)', value: data.VIN, mono: true },
                { label: 'Giá trị đề nghị', value: fmtVnd(data.ClaimAmount), mono: true },
                { label: 'Giá trị duyệt', value: fmtVnd(data.ApprovedAmount), mono: true },
                { label: 'Nội dung hạng mục', value: data.IssueDescription, full: true }
              ]
            }
          ]}
          actions={
            <>
              {data.Status === 'PENDING' && (
                <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => updateWarrantyStatus(data.Id, 'APPROVED')}>
                  Duyệt thẩm định
                </button>
              )}
              {(data.Status === 'PENDING' || data.Status === 'APPROVED') && (
                <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => updateWarrantyStatus(data.Id, 'SETTLED')}>
                  Quyết toán
                </button>
              )}
              {data.Status !== 'SETTLED' && data.Status !== 'REJECTED' && (
                <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => updateWarrantyStatus(data.Id, 'REJECTED')}>
                  Từ chối
                </button>
              )}
              <button type="button" className="btn ghost sm" disabled={actionBusy} onClick={() => deleteWarrantyClaim(data.Id)}>
                Xóa hồ sơ
              </button>
            </>
          }
        />
      );
    }

    if (kind === 'review') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.ReviewNo}
          title={data.CustomerName || 'Đánh giá dịch vụ CSAT'}
          subtitle={`RO ${data.RONo} · ${data.PlateNo || '—'} · ${data.DealerCode || ''}`}
          badges={[{ label: `${Number(data.Rating).toFixed(1)} / 5.0 sao`, tone: Number(data.Rating) >= 4.5 ? 'ok' : 'warn' }]}
          sections={[
            {
              title: 'Kết quả Khảo sát CSAT sau sửa chữa',
              items: [
                { label: 'Mã phiếu CSAT', value: data.ReviewNo, mono: true },
                { label: 'Số lệnh RO', value: data.RONo, mono: true },
                { label: 'Khách hàng', value: data.CustomerName },
                { label: 'SĐT', value: data.CustomerMobile, mono: true },
                { label: 'Biển số xe', value: data.PlateNo, mono: true },
                { label: 'Dòng xe', value: data.ModelName },
                { label: 'Cố vấn phụ trách', value: data.AdvisorName },
                { label: 'Đại lý', value: data.DealerCode, mono: true },
                { label: 'Điểm hài lòng', value: `${Number(data.Rating).toFixed(1)} / 5.0`, mono: true },
                { label: 'Tiến độ giao xe', value: data.ServiceSpeed },
                { label: 'Thái độ cố vấn', value: data.AdvisorScore },
                { label: 'Thời điểm đánh giá', value: data.CreateDateTime, mono: true },
                { label: 'Nhận xét khách hàng', value: data.FeedbackNote || '—', full: true }
              ]
            }
          ]}
          actions={
            <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => deleteCsatReview(data.Id)}>
              Xóa đánh giá
            </button>
          }
        />
      );
    }

    const isRoEditable = kind === 'ro';
    const nextTransition = RO_NEXT_STEP[(data.StatusCode || '').toUpperCase()];
    const price = Number(data.Price || 0);
    const qty = Number(data.Quantity || 1);
    const factor = Number(data.Factor || 1);
    const vat = Number(data.VAT ?? 10);
    const ins = Number(data.InsurancePrice || 0);
    const subtotal = price * qty * factor;
    const custFee = data.CustomerFee ?? Math.max(0, Math.round(subtotal * (1 + vat / 100) - ins));

    return (
      <DetailDrawer
        open
        onClose={() => setDrawerItem(null)}
        code={data.RONo || `RO #${data.ROID}`}
        title={data.CustomerName || 'Chi tiết dịch vụ xưởng'}
        subtitle={`${data.PlateNo || '—'} · ${data.ModelName || data.ModelCode || 'Hyundai'} · ${data.DealerCode || ''}`}
        badges={[
          data.StatusCode ? {
            label: `${data.StatusCode}${data.StatusName ? ` · ${data.StatusName}` : ''}`,
            tone: data.StatusCode === 'PAID' || data.StatusCode === 'FNS' ? 'ok' : 'info'
          } : null
        ]}
        stepper={data.StatusCode ? {
          title: 'Quy trình Xưởng dịch vụ',
          steps: RO_STEPS,
          currentIdx: getRoStepIdx(data.StatusCode)
        } : null}
        sections={[
          {
            title: 'Thông tin Xe & Khách hàng',
            items: [
              { label: 'Số lệnh / Phiếu', value: data.RONo, mono: true },
              { label: 'Mã ROID', value: data.ROID, mono: true },
              { label: 'Khách hàng', value: data.CustomerName },
              { label: 'Số điện thoại', value: data.CustomerMobile, mono: true },
              { label: 'Biển số xe', value: data.PlateNo, mono: true },
              { label: 'Số khung (VIN)', value: data.VIN, mono: true },
              { label: 'Dòng xe', value: `${data.ModelName || ''} ${data.ModelCode ? `(${data.ModelCode})` : ''}`.trim() },
              { label: 'Số KM ghi nhận', value: data.KM ? `${fmtNum(data.KM)} km` : '—', mono: true },
              { label: 'Yêu cầu dịch vụ', value: data.CusRequest, full: true }
            ]
          },
          {
            title: 'Cố vấn & Lịch trình xưởng',
            items: [
              { label: 'Cố vấn dịch vụ', value: data.Creator || data.CreatorCode || 'Trần Minh Tuấn' },
              { label: 'Đại lý thực hiện', value: data.DealerCode, mono: true },
              { label: 'Loại sửa chữa', value: data.ROType },
              { label: 'Hình thức chi phí', value: data.ExpenseType },
              { label: 'Giờ tiếp nhận', value: data.CheckInDateTime, mono: true },
              { label: 'Dự kiến giao xe', value: data.PlanedDeliveryDateTime, mono: true },
              { label: 'Ngày giao xe thực tế', value: data.ActualDeliveryDate, mono: true },
              { label: 'Ngày nhắc bảo dưỡng tới', value: data.ReminderMaintanceDate, mono: true }
            ]
          },
          ...(price > 0 || custFee > 0 || ins > 0 ? [{
            title: 'Bảng kê chi phí dịch vụ',
            items: [
              { label: 'Đơn giá dịch vụ', value: fmtVnd(price), mono: true },
              { label: 'Số lượng × Hệ số', value: `${qty} × ${factor}`, mono: true },
              { label: 'Thuế VAT', value: `${vat}%`, mono: true },
              { label: 'Bảo hiểm / Bảo hành chi trả', value: fmtVnd(ins), mono: true },
              { label: 'Tổng thanh toán khách hàng', value: fmtVnd(custFee), mono: true, full: true }
            ]
          }] : []),
          ...(isRoEditable ? [
            {
              title: `Chi tiết Dòng công việc / Phụ tùng (${(roWorkCtx.details || []).length})`,
              custom: (
                <div>
                  <div className="table-wrap" style={{ marginBottom: 8 }}>
                    <table>
                      <thead><tr><th>Loại</th><th>Hạng mục</th><th className="right">SL</th><th className="right">Thành tiền</th></tr></thead>
                      <tbody>
                        {(roWorkCtx.details || []).map(d => (
                          <tr key={d.Id}><td><span className="pill">{d.LineType}</span></td><td>{d.ItemName}</td><td className="right">{d.Qty}</td><td className="right tnum">{fmtVnd(d.LineTotal)}</td></tr>
                        ))}
                        {(roWorkCtx.details || []).length === 0 && <tr><td colSpan={4} className="muted center">Chưa có dòng chi tiết phụ tùng/công.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div className="toolbar-group" style={{ flexWrap: 'wrap', gap: 6 }}>
                    <select value={detForm.LineType} onChange={e => setDetForm({ ...detForm, LineType: e.target.value })} style={{ width: 92 }}>
                      <option value="LABOR">LABOR</option><option value="PART">PART</option><option value="SUBLET">SUBLET</option>
                    </select>
                    <input placeholder="Hạng mục..." value={detForm.ItemName} onChange={e => setDetForm({ ...detForm, ItemName: e.target.value })} style={{ flex: 1, minWidth: 120 }} />
                    <input type="number" value={detForm.UnitPrice} onChange={e => setDetForm({ ...detForm, UnitPrice: e.target.value })} style={{ width: 100 }} />
                    <button type="button" className="secondary sm" onClick={async () => {
                      try {
                        const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(data.ROID)}/details`, { ...detForm, UnitPrice: Number(detForm.UnitPrice), Qty: 1, VatRate: 10 });
                        setFlash({ ok: true, msg: r.message });
                        await loadRoWorkCtx(data.ROID);
                        await loadRos();
                      } catch (err) { setFlash({ ok: false, msg: err.message }); }
                    }}>+ Thêm dòng</button>
                  </div>
                </div>
              )
            },
            {
              title: 'Phát sinh Báo giá & Nghiệm thu QC (CEND)',
              custom: (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="toolbar-group" style={{ flexWrap: 'wrap', gap: 6 }}>
                    <input placeholder="Hạng mục phát sinh..." value={supForm.Description} onChange={e => setSupForm({ ...supForm, Description: e.target.value })} style={{ flex: 1 }} />
                    <input type="number" value={supForm.Amount} onChange={e => setSupForm({ ...supForm, Amount: e.target.value })} style={{ width: 110 }} />
                    <button type="button" className="warn sm" onClick={async () => {
                      try {
                        const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(data.ROID)}/supplements`, { ...supForm, Amount: Number(supForm.Amount) });
                        setFlash({ ok: true, msg: r.message });
                        setSupForm({ Description: '', Amount: 850000 });
                        await loadRoWorkCtx(data.ROID);
                      } catch (err) { setFlash({ ok: false, msg: err.message }); }
                    }}>+ Gửi Phát sinh</button>
                  </div>
                  <div className="toolbar-group">
                    <button type="button" className="ok sm" onClick={async () => {
                      try {
                        const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(data.ROID)}/qc`, { TorqueCheckOk: true, TirePressureOk: true, EngineBayCleanOk: true, NoDtcFaultOk: true, InspectorName: 'KTV Trưởng QC', QcResult: 'PASS', Note: 'Đạt 4 tiêu chí QC xuất xưởng' });
                        setFlash({ ok: true, msg: r.message });
                        await loadRoWorkCtx(data.ROID);
                        await loadRos();
                      } catch (err) { setFlash({ ok: false, msg: err.message }); }
                    }}>✓ Ký Biên bản QC (PASS → CEND)</button>
                    {data.StatusCode !== 'PAID' && (
                      <button type="button" className="danger sm" onClick={async () => {
                        const reason = window.prompt('Nhập lý do hủy (Void) lệnh RO:', 'Khách đổi lịch bảo dưỡng');
                        if (!reason) return;
                        try {
                          const r = await apiPost(`/api/v1/workshop/ro/${encodeURIComponent(data.ROID)}/void`, { Reason: reason });
                          setFlash({ ok: true, msg: r.message });
                          setDrawerItem(null);
                          await loadRos();
                        } catch (err) { setFlash({ ok: false, msg: err.message }); }
                      }}>Hủy (Void) RO</button>
                    )}
                  </div>
                </div>
              )
            }
          ] : [])
        ]}
        actions={isRoEditable && (
          <>
            {nextTransition && (
              <button
                type="button"
                className={`btn sm ${nextTransition.cls}`}
                disabled={actionBusy}
                onClick={() => advanceStatus(data.ROID, nextTransition.next)}
              >
                {nextTransition.label}
              </button>
            )}
            {data.StatusCode !== 'PAID' && nextTransition?.next !== 'PAID' && (
              <button
                type="button"
                className="btn ok sm"
                disabled={actionBusy}
                onClick={() => advanceStatus(data.ROID, 'PAID')}
              >
                Thanh toán (PAID)
              </button>
            )}
            <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => deleteRo(data.ROID)}>
              Xóa RO
            </button>
          </>
        )}
      />
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Quản lý Xưởng Dịch vụ &amp; Bảo dưỡng</h1>
          <div className="provenance">Điều phối lệnh sửa chữa (RO) · Nhắc bảo dưỡng định kỳ · Bảo hành bảo hiểm · Đánh giá chất lượng dịch vụ</div>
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
          { k: 'ro-crud', l: '1. Lệnh sửa chữa (RO)' },
          { k: 'reminders', l: '2. Lịch sử & Nhắc bảo dưỡng' },
          { k: 'warranty', l: '3. Bảo hành & Bảo hiểm' },
          { k: 'reviews', l: '4. Đánh giá dịch vụ' },
          { k: 'serro-v1', l: '5. Báo giá & Tiến độ RO' },
          { k: 'used-v1', l: '6. KH đã làm dịch vụ' },
          { k: 'voc', l: '7. Phát sinh & Khiếu nại VOC' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'ro-crud' && (
        <>
          <form className="card" id="ro-form" onSubmit={createRo}>
            <h2>
              <span>Tiếp nhận Lệnh sửa chữa mới</span>
              <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>
                <Icon name="search" size={14} />
                <span>Chọn Khách hàng / Xe</span>
              </button>
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={roForm.CustomerName} onChange={e => setRoForm({ ...roForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>Số điện thoại</label><input value={roForm.CustomerMobile} onChange={e => setRoForm({ ...roForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Biển số xe *</label><input required value={roForm.PlateNo} onChange={e => setRoForm({ ...roForm, PlateNo: e.target.value })} /></div>
              <div className="field"><label>Số khung (VIN)</label><input value={roForm.VIN} onChange={e => setRoForm({ ...roForm, VIN: e.target.value })} /></div>
              <div className="field">
                <label>Dòng xe</label>
                <div className="field-row">
                  <input value={roForm.ModelCode} onChange={e => setRoForm({ ...roForm, ModelCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
                </div>
              </div>
              <div className="field">
                <label>Đại lý xưởng</label>
                <div className="field-row">
                  <input value={roForm.DealerCode} onChange={e => setRoForm({ ...roForm, DealerCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
                </div>
              </div>
              <div className="field"><label>Loại công việc</label>
                <select value={roForm.ROType} onChange={e => setRoForm({ ...roForm, ROType: e.target.value })}>
                  <option value="BDD">BDD — Bảo dưỡng định kỳ</option>
                  <option value="SCC">SCC — Sửa chữa chung</option>
                  <option value="SCD">SCD — Đồng sơn</option>
                  <option value="SCS">SCS — Sơn nhanh</option>
                </select>
              </div>
              <div className="field"><label>Chi phí tạm tính (VNĐ)</label><input type="number" value={roForm.Price} onChange={e => setRoForm({ ...roForm, Price: e.target.value })} /></div>
              <div className="field"><label>Ngày nhắc bảo dưỡng kỳ tới</label><input value={roForm.ReminderMaintanceDate} onChange={e => setRoForm({ ...roForm, ReminderMaintanceDate: e.target.value })} /></div>
              <div className="field"><label>Số KM</label><input value={roForm.KM} onChange={e => setRoForm({ ...roForm, KM: e.target.value })} /></div>
              <div className="field"><label>Nội dung yêu cầu</label><input value={roForm.CusRequest} onChange={e => setRoForm({ ...roForm, CusRequest: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit">+ Tạo Lệnh sửa chữa</button>
            </div>
          </form>

          <div className="card">
            <div className="toolbar">
              <div className="toolbar-group">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  <option value="">-- Tất cả trạng thái --</option>
                  {['CRE', 'INGA', 'RPRD', 'CEND', 'FNS', 'PAID'].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <input placeholder="Tìm số RO, KH, biển số..." value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && loadRos()} />
                <button type="button" className="ghost" onClick={loadRos}>Lọc</button>
              </div>
            </div>
            <DataTable
              rows={filt(ros)}
              noRowDetail
              rowCue="Mở hồ sơ RO →"
              onRowClick={r => {
                if (onNavigate) onNavigate(`/service-ops/ro/${encodeURIComponent(r.RONo || r.ROID)}`);
                else { setDrawerItem({ kind: 'ro', data: r }); loadRoWorkCtx(r.ROID); }
              }}
              columns={[
                { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
                { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
                { key: 'StatusCode', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'PAID' || r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
                { key: 'ModelCode', label: 'Dòng xe' },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD', render: r => <span className="tnum">{r.ReminderMaintanceDate}</span> },
                { key: 'CustomerFee', label: 'Phí KH (sau VAT)', align: 'right', render: r => <b>{fmtVnd(r.CustomerFee)}</b> }
              ]}
              renderActions={r => {
                const step = RO_NEXT_STEP[(r.StatusCode || '').toUpperCase()];
                return (
                  <div className="toolbar-group">
                    {onNavigate && (
                      <button type="button" className="btn ghost sm" onClick={() => onNavigate(`/service-ops/ro/${encodeURIComponent(r.RONo || r.ROID)}`)}>
                        Mở RO
                      </button>
                    )}
                    {step && (
                      <button type="button" className={`btn ${step.cls} sm`} onClick={() => advanceStatus(r.ROID, step.next)}>
                        {step.label}
                      </button>
                    )}
                    <button type="button" className="btn danger sm" onClick={() => deleteRo(r.ROID)}>Xóa</button>
                  </div>
                );
              }}
            />
          </div>
        </>
      )}

      {tab === 'reminders' && (
        <div className="card">
          <h2>Lịch sử &amp; Nhắc bảo dưỡng định kỳ</h2>
          <div className="toolbar">
            <div className="toolbar-group">
              <input value={remDate} onChange={e => setRemDate(e.target.value)} placeholder="yyyy-MM-dd HH:mm:ss" />
              <button type="button" onClick={loadReminders}>Tra cứu xe đến hạn</button>
            </div>
            <span className="badge info">{remData.length} xe đến hạn</span>
          </div>
          <DataTable
            rows={filt(remData)}
            noRowDetail
            onRowClick={r => onNavigate ? onNavigate(`/service-ops/ro/${encodeURIComponent(r.RONo || r.ROID)}`) : setDrawerItem({ kind: 'reminder', data: r })}
            columns={[
              { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
              { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'ReminderMaintanceDate', label: 'Ngày nhắc BD', render: r => <span className="tnum">{r.ReminderMaintanceDate}</span> },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {tab === 'warranty' && (
        <>
          <form className="card" onSubmit={createWarrantyClaim}>
            <h2>+ Tạo hồ sơ Bảo hành / Bồi thường Bảo hiểm</h2>
            <div className="form-grid">
              <div className="field">
                <label>Lệnh sửa chữa (RO) *</label>
                <select required value={claimForm.RONo} onChange={e => setClaimForm({ ...claimForm, RONo: e.target.value })}>
                  <option value="">-- Chọn số lệnh RO --</option>
                  {ros.map(r => (
                    <option key={r.ROID} value={r.RONo}>{r.RONo} — {r.CustomerName} ({r.PlateNo})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Phân loại</label>
                <select value={claimForm.ClaimType} onChange={e => setClaimForm({ ...claimForm, ClaimType: e.target.value })}>
                  <option value="WARRANTY">Bảo hành chính hãng</option>
                  <option value="INSURANCE">Bảo hiểm vật chất</option>
                </select>
              </div>
              <div className="field">
                <label>Giá trị đề nghị (VNĐ)</label>
                <input type="number" min="0" value={claimForm.ClaimAmount} onChange={e => setClaimForm({ ...claimForm, ClaimAmount: e.target.value })} />
              </div>
              <div className="field">
                <label>Mô tả hạng mục yêu cầu *</label>
                <input required value={claimForm.IssueDescription} onChange={e => setClaimForm({ ...claimForm, IssueDescription: e.target.value })} placeholder="VD: Thay cảm biến áp suất lốp TPMS" />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit" disabled={actionBusy}>+ Lưu hồ sơ Bảo hành / Bảo hiểm</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Hồ sơ Bảo hành &amp; Bảo hiểm ({warrantyClaims.length})</h2>
            <DataTable
              rows={warrantyClaims}
              onRowClick={r => setDrawerItem({ kind: 'warranty', data: r })}
              columns={[
                { key: 'ClaimNo', label: 'Số hồ sơ', render: r => <b className="mono">{r.ClaimNo}</b> },
                { key: 'RONo', label: 'Số RO', render: r => <span className="mono">{r.RONo}</span> },
                { key: 'ClaimType', label: 'Phân loại', render: r => <span className="badge primary">{r.ClaimType === 'INSURANCE' ? 'Bảo hiểm vật chất' : 'Bảo hành chính hãng'}</span> },
                { key: 'Status', label: 'Trạng thái', render: r => {
                  const m = WARRANTY_STATUS_LABEL[r.Status] || { label: r.Status, tone: 'neutral' };
                  return <span className={`badge ${m.tone}`}>{m.label}</span>;
                } },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo || '—'}</span> },
                { key: 'ClaimAmount', label: 'Đề nghị', align: 'right', render: r => fmtVnd(r.ClaimAmount) },
                { key: 'ApprovedAmount', label: 'Đã duyệt', align: 'right', render: r => <b>{fmtVnd(r.ApprovedAmount)}</b> }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  {r.Status === 'PENDING' && (
                    <button type="button" className="btn secondary sm" onClick={() => updateWarrantyStatus(r.Id, 'APPROVED')}>Duyệt</button>
                  )}
                  {(r.Status === 'PENDING' || r.Status === 'APPROVED') && (
                    <button type="button" className="btn ok sm" onClick={() => updateWarrantyStatus(r.Id, 'SETTLED')}>Quyết toán</button>
                  )}
                  <button type="button" className="btn danger sm" onClick={() => deleteWarrantyClaim(r.Id)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'reviews' && (
        <>
          <form className="card" onSubmit={createCsatReview}>
            <h2>+ Ghi nhận Đánh giá chất lượng dịch vụ (CSAT)</h2>
            <div className="form-grid">
              <div className="field">
                <label>Lệnh sửa chữa (RO) *</label>
                <select required value={csatForm.RONo} onChange={e => setCsatForm({ ...csatForm, RONo: e.target.value })}>
                  <option value="">-- Chọn số lệnh RO --</option>
                  {ros.map(r => (
                    <option key={r.ROID} value={r.RONo}>{r.RONo} — {r.CustomerName} ({r.PlateNo})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Điểm hài lòng (1.0 – 5.0) *</label>
                <input type="number" step="0.1" min="1" max="5" required value={csatForm.Rating} onChange={e => setCsatForm({ ...csatForm, Rating: e.target.value })} />
              </div>
              <div className="field">
                <label>Tiến độ giao xe</label>
                <select value={csatForm.ServiceSpeed} onChange={e => setCsatForm({ ...csatForm, ServiceSpeed: e.target.value })}>
                  <option value="Nhanh chóng">Nhanh chóng</option>
                  <option value="Đúng hẹn">Đúng hẹn</option>
                  <option value="Chậm trễ">Chậm trễ</option>
                </select>
              </div>
              <div className="field">
                <label>Thái độ cố vấn</label>
                <select value={csatForm.AdvisorScore} onChange={e => setCsatForm({ ...csatForm, AdvisorScore: e.target.value })}>
                  <option value="Tận tâm · Chuyên nghiệp">Tận tâm · Chuyên nghiệp</option>
                  <option value="Chu đáo · Thân thiện">Chu đáo · Thân thiện</option>
                  <option value="Cần cải thiện">Cần cải thiện</option>
                </select>
              </div>
              <div className="field">
                <label>Nhận xét khách hàng</label>
                <input value={csatForm.FeedbackNote} onChange={e => setCsatForm({ ...csatForm, FeedbackNote: e.target.value })} placeholder="VD: Xe giao đúng hẹn, tư vấn nhiệt tình" />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit" disabled={actionBusy}>+ Lưu đánh giá CSAT</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Đánh giá chất lượng dịch vụ ({csatReviews.length})</h2>
            <DataTable
              rows={csatReviews}
              onRowClick={r => setDrawerItem({ kind: 'review', data: r })}
              columns={[
                { key: 'ReviewNo', label: 'Mã phiếu', render: r => <b className="mono">{r.ReviewNo}</b> },
                { key: 'RONo', label: 'Số RO', render: r => <span className="mono">{r.RONo}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo || '—'}</span> },
                { key: 'ModelName', label: 'Dòng xe' },
                { key: 'Rating', label: 'Điểm hài lòng', render: r => <span className={`badge ${Number(r.Rating) >= 4.5 ? 'ok' : 'warn'}`}>{Number(r.Rating).toFixed(1)} / 5.0</span> },
                { key: 'ServiceSpeed', label: 'Tiến độ' },
                { key: 'DealerCode', label: 'Đại lý' }
              ]}
              renderActions={r => (
                <button type="button" className="btn danger sm" onClick={() => deleteCsatReview(r.Id)}>Xóa</button>
              )}
            />
          </div>
        </>
      )}

      {tab === 'serro-v1' && (
        <div className="card">
          <h2>Báo giá &amp; Tiến độ Lệnh sửa chữa ({roSvcData.length})</h2>
          <DataTable
            rows={filt(roSvcData)}
            noRowDetail
            onRowClick={r => onNavigate ? onNavigate(`/service-ops/ro/${encodeURIComponent(r.RONo || r.ROID)}`) : setDrawerItem({ kind: 'quote', data: r })}
            columns={[
              { key: 'RONo', label: 'Số báo giá', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'StatusName', label: 'Trạng thái', render: r => <span className={`badge ${r.StatusCode === 'FNS' ? 'ok' : 'info'}`}>{r.StatusCode} · {r.StatusName}</span> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'KM', label: 'Số KM', render: r => <span className="tnum">{fmtNum(r.KM)}</span> },
              { key: 'CusRequest', label: 'Yêu cầu' },
              { key: 'Creator', label: 'Cố vấn' }
            ]}
          />
        </div>
      )}

      {tab === 'used-v1' && (
        <div className="card">
          <h2>Khách hàng đã hoàn tất dịch vụ ({usedSvcData.length})</h2>
          <DataTable
            rows={filt(usedSvcData)}
            noRowDetail
            onRowClick={r => onNavigate ? onNavigate(`/service-ops/ro/${encodeURIComponent(r.RONo || r.ROID)}`) : setDrawerItem({ kind: 'used', data: r })}
            columns={[
              { key: 'ROID', label: 'ROID', render: r => <span className="mono">{r.ROID}</span> },
              { key: 'RONo', label: 'Số RO', render: r => <b className="mono">{r.RONo}</b> },
              { key: 'CustomerName', label: 'Khách hàng' },
              { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
              { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
              { key: 'ModelName', label: 'Dòng xe' },
              { key: 'ActualDeliveryDate', label: 'Ngày giao xe', render: r => <span className="tnum">{r.ActualDeliveryDate}</span> },
              { key: 'DealerCode', label: 'Đại lý' }
            ]}
          />
        </div>
      )}

      {tab === 'voc' && (
        <div className="grid-2">
          <div className="card">
            <h2>Phiếu Phát sinh Báo giá Khách hàng ({supplements.length})</h2>
            <DataTable
              rows={supplements}
              exportTitle="Bao gia Phat sinh Dich vu"
              columns={[
                { key: 'SupplementNo', label: 'Số phiếu', render: s => <b className="mono">{s.SupplementNo}</b> },
                { key: 'RONo', label: 'Số RO', render: s => <span className="mono">{s.RONo}</span> },
                { key: 'Description', label: 'Nội dung phát sinh' },
                { key: 'Amount', label: 'Số tiền', align: 'right', render: s => fmtVnd(s.Amount) },
                { key: 'ApprovalStatus', label: 'Trạng thái', render: s => <span className={`badge ${s.ApprovalStatus === 'APPROVED' ? 'ok' : s.ApprovalStatus === 'REJECTED' ? 'err' : 'warn'}`}>{s.ApprovalStatus === 'APPROVED' ? 'Đã duyệt' : s.ApprovalStatus === 'REJECTED' ? 'Từ chối' : s.ApprovalStatus === 'PENDING' ? 'Chờ xử lý' : s.ApprovalStatus}</span> }
              ]}
              renderActions={s => s.ApprovalStatus === 'PENDING' && (
                <div className="toolbar-group">
                  <button type="button" className="ok sm" onClick={async () => { const r = await apiPost(`/api/v1/workshop/supplements/${s.Id}/decision`, { Decision: 'APPROVED' }); setFlash({ ok: true, msg: r.message }); await loadVocAndSupplements(); }}>KH Duyệt</button>
                  <button type="button" className="danger sm" onClick={async () => { const r = await apiPost(`/api/v1/workshop/supplements/${s.Id}/decision`, { Decision: 'REJECTED' }); setFlash({ ok: true, msg: r.message }); await loadVocAndSupplements(); }}>Từ chối</button>
                </div>
              )}
            />
          </div>
          <div className="card">
            <h2>Ticket Khiếu nại VOC (Tự sinh khi CSAT ≤ 3.0★) ({vocTickets.length})</h2>
            <DataTable
              rows={vocTickets}
              exportTitle="Ticket Khieu nai VOC SLA 4h"
              columns={[
                { key: 'TicketNo', label: 'Mã VOC', render: v => <b className="mono">{v.TicketNo}</b> },
                { key: 'RONo', label: 'Số RO', render: v => <span className="mono">{v.RONo}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'Rating', label: 'Sao', align: 'right', render: v => <span className="badge err">{v.Rating} ★</span> },
                { key: 'SlaDueAt', label: 'Hạn SLA 4h' },
                { key: 'Status', label: 'Trạng thái', render: v => <span className={`badge ${v.Status === 'RESOLVED' ? 'ok' : 'warn'}`}>{v.Status}</span> }
              ]}
              renderActions={v => v.Status !== 'RESOLVED' && (
                <button type="button" className="ok sm" onClick={async () => {
                  const note = window.prompt('Nhập phương án xử lý hoàn tất VOC:', 'Đã liên hệ xin lỗi khách & tặng voucher bảo dưỡng 500k');
                  if (!note) return;
                  const r = await apiPost(`/api/v1/workshop/voc-tickets/${v.Id}/resolve`, { ResolutionNote: note });
                  setFlash({ ok: true, msg: r.message });
                  await loadVocAndSupplements();
                }}>Đóng VOC</button>
              )}
            />
          </div>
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
