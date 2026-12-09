/**
 * @fileoverview Màn hình Quản lý Hợp đồng Bán xe & Báo cáo Vận hành DMS/Loyalty.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, downloadBinaryUrl, exportTable, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import PickerModal from '../components/PickerModal';
import { useVinaPageExport } from '../vinacore-ui/index.js';

function fmtDateVi(val) {
  if (!val) return '—';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?/);
  if (!m) return s;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

const FIELD_META = {
  DealNo: { label: 'Số hợp đồng', type: 'code' },
  ROID: { label: 'Mã ROID', type: 'code' },
  RONo: { label: 'Số lệnh RO / Báo giá', type: 'code' },
  CarID: { label: 'Mã xe', type: 'code' },
  AutoId: { label: 'Mã giao dịch', type: 'code' },
  RefCode: { label: 'Chứng từ tham chiếu', type: 'code' },
  RefNo: { label: 'Số tham chiếu', type: 'code' },
  MemberNo: { label: 'Mã hội viên', type: 'code' },
  CardNo: { label: 'Số thẻ hội viên', type: 'code' },
  CardType: { label: 'Mã hạng thẻ', type: 'code' },
  CardTypeUse: { label: 'Hạng thẻ sử dụng', type: 'code' },
  CardTypeUseExpect: { label: 'Hạng dự kiến kỳ tới', type: 'code' },
  CardTypeName: { label: 'Tên hạng thẻ', type: 'text' },
  CardSourceCode: { label: 'Nguồn phát hành thẻ', type: 'code' },
  CardStatus: { label: 'Trạng thái thẻ', type: 'status' },
  MemberStatus: { label: 'Trạng thái hội viên', type: 'status' },
  CustomerCode: { label: 'Mã khách hàng', type: 'code' },
  CustomerName: { label: 'Tên khách hàng', type: 'text' },
  MemberName: { label: 'Tên hội viên', type: 'text' },
  CustomerMobile: { label: 'Số điện thoại', type: 'code' },
  CustomerIDCardNo: { label: 'CMND / CCCD', type: 'code' },
  CustomerGender: { label: 'Giới tính', type: 'text' },
  CustomerAddress: { label: 'Địa chỉ', type: 'text' },
  DateOfBirth: { label: 'Ngày sinh', type: 'date' },
  ProvinceCode: { label: 'Mã tỉnh/TP', type: 'code' },
  ProvinceName: { label: 'Tỉnh / Thành phố', type: 'text' },
  DistrictCode: { label: 'Mã quận/huyện', type: 'code' },
  DistrictName: { label: 'Quận / Huyện', type: 'text' },
  Email: { label: 'Email', type: 'text' },
  PlateNo: { label: 'Biển số xe', type: 'code' },
  VIN: { label: 'Số khung (VIN)', type: 'code' },
  TradeMarkCode: { label: 'Thương hiệu', type: 'code' },
  ModelCode: { label: 'Mã dòng xe', type: 'code' },
  ModelName: { label: 'Tên dòng xe', type: 'text' },
  DealerCode: { label: 'Mã đại lý', type: 'code' },
  DLCode: { label: 'Mã đại lý', type: 'code' },
  DLCodeRegis: { label: 'Đại lý đăng ký', type: 'code' },
  DealDate: { label: 'Ngày bán xe', type: 'date' },
  ReminderMaintanceDate: { label: 'Ngày nhắc bảo dưỡng', type: 'date' },
  CheckInDateTime: { label: 'Giờ tiếp nhận xe', type: 'date' },
  ActualDeliveryDate: { label: 'Ngày giao xe thực tế', type: 'date' },
  ActualDeliveryDateTime: { label: 'Ngày giao xe thực tế', type: 'date' },
  PlanedDeliveryDateTime: { label: 'Dự kiến giao xe', type: 'date' },
  RegistrationDate: { label: 'Ngày đăng ký thẻ', type: 'date' },
  EffDateStart: { label: 'Hiệu lực từ ngày', type: 'date' },
  EffDateEnd: { label: 'Hiệu lực đến ngày', type: 'date' },
  UsePrmDTime: { label: 'Thời điểm dùng ưu đãi', type: 'date' },
  PointExpiryDTime: { label: 'Hạn sử dụng điểm', type: 'date' },
  CreateDate: { label: 'Ngày giao dịch', type: 'date' },
  CreateDateTime: { label: 'Thời điểm tạo', type: 'date' },
  LogLUDateTime: { label: 'Cập nhật lần cuối', type: 'date' },
  DeletionDateTime: { label: 'Thời điểm xóa', type: 'date' },
  DeletionTime: { label: 'Thời điểm xóa', type: 'date' },
  DeletionStatus: { label: 'Trạng thái xóa', type: 'text' },
  FlagActive: { label: 'Cờ hiệu lực', type: 'flag' },
  FlagPause: { label: 'Tạm dừng', type: 'text' },
  StatusCode: { label: 'Mã trạng thái', type: 'code' },
  StatusName: { label: 'Trạng thái xử lý', type: 'text' },
  CusRequest: { label: 'Yêu cầu dịch vụ', type: 'text' },
  KM: { label: 'Số KM đồng hồ', type: 'number' },
  CreatorCode: { label: 'Mã CVDV', type: 'code' },
  Creator: { label: 'Cố vấn dịch vụ', type: 'text' },
  DealPointType: { label: 'Loại giao dịch', type: 'code' },
  PointChTotal: { label: 'Điểm / Giá trị (+/-)', type: 'number' },
  PointChRankTotal: { label: 'Điểm xét hạng (+/-)', type: 'number' },
  PointsInThePeriod: { label: 'Điểm trong kỳ', type: 'number' },
  PointCardRank: { label: 'Điểm xét hạng', type: 'number' },
  PointAvail: { label: 'Điểm khả dụng', type: 'number' },
  PointTotal: { label: 'Tổng điểm tích lũy', type: 'number' },
  PointPurchaseAddCar: { label: 'Điểm mua thêm xe', type: 'number' },
  PointBonus: { label: 'Điểm thưởng', type: 'number' },
  Point: { label: 'Điểm tặng', type: 'number' },
  PointRatio: { label: 'Tỷ lệ quy đổi điểm', type: 'number' },
  AmountChTotal: { label: 'Giá trị biến động', type: 'currency' },
  AmountChAfter: { label: 'Số dư sau giao dịch', type: 'currency' },
  AmountRef: { label: 'Doanh thu tham chiếu', type: 'currency' },
  AmountForDC: { label: 'Doanh thu tính chiết khấu', type: 'currency' },
  AmountUnit: { label: 'Đơn vị quy đổi (VNĐ)', type: 'currency' },
  DiscountAmount: { label: 'Tiền chiết khấu', type: 'currency' },
  DiscountRate: { label: 'Tỷ lệ chiết khấu', type: 'percent' },
  PolicyDiscountRate: { label: 'Tỷ lệ chiết khấu', type: 'percent' },
  TotalAmountMember: { label: 'Tổng tích lũy hội viên', type: 'currency' },
  TotalSpentAmountMember: { label: 'Tổng chi tiêu hội viên', type: 'currency' },
  Balance: { label: 'Số dư tài khoản', type: 'currency' },
  Value: { label: 'Định mức doanh thu', type: 'currency' },
  QtyVisitAvail: { label: 'Lượt dịch vụ còn lại', type: 'number' },
  MaxServicesInThePeriod: { label: 'Mục tiêu lượt DV', type: 'number' },
  MaxPointsInThePeriod: { label: 'Mục tiêu điểm kỳ', type: 'number' },
  PointUpBegin: { label: 'Ngưỡng điểm lên hạng', type: 'number' },
  QtyVisitUpBegin: { label: 'Ngưỡng lượt lên hạng', type: 'number' },
  PointKeepBegin: { label: 'Ngưỡng điểm giữ hạng', type: 'number' },
  QtyVisitKeepBegin: { label: 'Ngưỡng lượt giữ hạng', type: 'number' },
  QtyMonth: { label: 'Chu kỳ xét hạng (tháng)', type: 'number' },
  RankPolicyCode: { label: 'Mã chính sách hạng', type: 'code' },
  RankActionType: { label: 'Biến động hạng', type: 'code' },
  PolicyCode: { label: 'Mã chính sách CK', type: 'code' },
  ProgramCode: { label: 'Mã chương trình', type: 'code' },
  ProgramName: { label: 'Tên chương trình ưu đãi', type: 'text' },
  ProgramDesc: { label: 'Mô tả chương trình', type: 'text' },
  ProgramType: { label: 'Nhóm chương trình', type: 'code' },
  PrProgramCode: { label: 'Mã CT ưu đãi', type: 'code' },
  PrProgramName: { label: 'Tên CT ưu đãi', type: 'text' },
  Qty: { label: 'Tổng suất ưu đãi', type: 'number' },
  QtyPrUsed: { label: 'Số lượng đã dùng', type: 'number' },
  QtyBenefitUsed: { label: 'Lượt quyền lợi đã dùng', type: 'number' },
  Unit: { label: 'Đơn vị tính', type: 'text' },
  VoucherExpireDays: { label: 'Hạn voucher (ngày)', type: 'number' },
  Remark: { label: 'Ghi chú', type: 'text' }
};

const REPORT_COLUMN_KEYS = {
  GetCustomersBoughtCar: ['DealNo', 'CustomerName', 'CustomerMobile', 'PlateNo', 'VIN', 'ModelName', 'DealDate', 'DealerCode'],
  GetCustomersUsedService: ['RONo', 'CustomerName', 'CustomerMobile', 'PlateNo', 'ModelName', 'ActualDeliveryDate', 'DealerCode'],
  GetServiceReminders: ['RONo', 'CustomerName', 'CustomerMobile', 'PlateNo', 'ModelName', 'ReminderMaintanceDate', 'DealerCode'],
  GetMembershipCards: ['MemberNo', 'CardNo', 'CardTypeName', 'CustomerName', 'PlateNo', 'PointsInThePeriod', 'TotalAmountMember', 'Balance'],
  GetMembershipRanks: ['CardType', 'CardTypeName', 'FlagActive', 'CreateDateTime', 'LogLUDateTime'],
  GetPointsHistory: ['AutoId', 'RefCode', 'DealPointType', 'CardNo', 'CustomerName', 'PointChTotal', 'AmountChTotal', 'CreateDateTime'],
  GetUsedBenefitsHistory: ['AutoId', 'PrProgramCode', 'PrProgramName', 'CardNo', 'CustomerName', 'QtyPrUsed', 'UsePrmDTime', 'DealerCode'],
  GetBenefits: ['ProgramCode', 'ProgramName', 'CardType', 'ProgramType', 'Point', 'DiscountRate', 'EffDateStart', 'EffDateEnd'],
  GetSerRoService: ['RONo', 'StatusName', 'CustomerName', 'PlateNo', 'ModelName', 'KM', 'Creator', 'CheckInDateTime'],
  GetUpgradeCardConditions: ['MemberNo', 'CardNo', 'CardType', 'PointAvail', 'MaxPointsInThePeriod', 'QtyVisitAvail', 'MaxServicesInThePeriod', 'DLCode'],
  GetMemberDiscountTransactions: ['AutoId', 'RefNo', 'MemberNo', 'MemberName', 'PolicyCode', 'PolicyDiscountRate', 'AmountForDC', 'PointChTotal'],
  GetMstRankPolicy: ['RankPolicyCode', 'CardType', 'Value', 'PointUpBegin', 'QtyVisitUpBegin', 'PointKeepBegin', 'QtyMonth', 'DLCode'],
  GetExpirationPoints: ['MemberNo', 'CardNo', 'CardTypeName', 'PointCardRank', 'PointAvail', 'PointTotal', 'AmountChTotal'],
  GetCardRankExpect: ['MemberNo', 'CardNo', 'CardType', 'CardTypeUseExpect', 'RankActionType', 'PointCardRank', 'PointUpBegin', 'EffDateEnd']
};

function formatReportValue(key, val, reportKey) {
  if (val === null || val === undefined || val === '') return '—';
  if (Array.isArray(val)) return `${val.length} mục`;
  // Trong GetMemberDiscountTransactions, PointChTotal biểu diễn số tiền chiết khấu (VNĐ)
  if (reportKey === 'GetMemberDiscountTransactions' && key === 'PointChTotal') {
    return fmtVnd(val);
  }
  const meta = FIELD_META[key];
  if (!meta) return String(val);
  if (meta.type === 'currency') return fmtVnd(val);
  if (meta.type === 'number') return fmtNum(val);
  if (meta.type === 'percent') return `${val}%`;
  if (meta.type === 'date') return fmtDateVi(val);
  if (meta.type === 'flag') return String(val) === '1' ? 'Đang bật' : 'Tạm ngưng';
  return String(val);
}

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
  const [biKey, setBiKey] = useState('appointments');
  const [biData, setBiData] = useState(null);
  const [fromDate, setFromDate] = useState('2020-01-01 00:00:00');
  const [toDate, setToDate] = useState('2030-12-31 23:59:59');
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
    else if (tab === 'bi10') {
      apiGet(`/api/v1/bi/${biKey}`).then(setBiData).catch(e => setFlash({ ok: false, msg: e.message }));
    }
  }, [tab, selectedEp, biKey]);

  const dynamicCols = useMemo(() => {
    if (!repRows.length) return [];
    const available = Object.keys(repRows[0]);
    const preferred = (REPORT_COLUMN_KEYS[selectedEp.key] || []).filter(k => available.includes(k));
    const keys = preferred.length ? preferred : available.slice(0, 8);
    return keys.map(k => {
      const meta = FIELD_META[k] || { label: k, type: 'text' };
      const isRight = meta.type === 'currency' || meta.type === 'number' || meta.type === 'percent';
      return {
        key: k,
        label: meta.label,
        align: isRight ? 'right' : undefined,
        render: row => {
          const text = formatReportValue(k, row[k], selectedEp.key);
          if (meta.type === 'currency') return <b>{text}</b>;
          if (meta.type === 'code') return <span className="mono">{text}</span>;
          if (meta.type === 'date' || meta.type === 'number') return <span className="tnum">{text}</span>;
          return text;
        }
      };
    });
  }, [repRows, selectedEp.key]);

  useVinaPageExport({
    title: tab === 'bi10'
      ? (biData?.Title || `Báo cáo BI Enterprise (${biKey})`)
      : tab === 'reports14'
        ? `Báo cáo DMS & Loyalty — ${selectedEp.label}`
        : 'Hợp đồng Bán xe Khách hàng',
    onExportExcel: () => {
      if (tab === 'bi10') {
        return downloadBinaryUrl(`/api/v1/bi/${biKey}/export.xlsx`, `bao-cao-bi-${biKey}.xlsx`);
      }
      if (tab === 'reports14') {
        return exportTable('xlsx', {
          title: `Báo cáo DMS & Loyalty: ${selectedEp.label}`,
          subtitle: `Tổng ${repRows.length} bản ghi`,
          fileName: `bao-cao-${selectedEp.key}`,
          columns: dynamicCols.length ? dynamicCols : [{ key: 'Value', label: 'Dữ liệu' }],
          rows: repRows.map(r => {
            const out = {};
            for (const c of dynamicCols) out[c.key] = formatReportValue(c.key, r[c.key], selectedEp.key);
            return out;
          })
        });
      }
      return exportTable('xlsx', {
        title: 'Danh sách Hợp đồng Bán xe Khách hàng',
        subtitle: `Tổng ${deals.length} hợp đồng`,
        fileName: 'hop-dong-ban-xe-minimobile',
        columns: [
          { key: 'DealNo', label: 'Số HĐ' },
          { key: 'CustomerCode', label: 'Mã KH' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'VIN', label: 'Số khung VIN' },
          { key: 'ModelName', label: 'Dòng xe' },
          { key: 'DealDate', label: 'Ngày bán' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        rows: deals
      });
    },
    onExportPdf: () => {
      if (tab === 'bi10') {
        return downloadBinaryUrl(`/api/v1/bi/${biKey}/export.pdf`, `bao-cao-bi-${biKey}.pdf`);
      }
      if (tab === 'reports14') {
        return exportTable('pdf', {
          title: `BÁO CÁO DMS & LOYALTY — ${selectedEp.label.toUpperCase()}`,
          subtitle: `Tổng ${repRows.length} bản ghi`,
          fileName: `bao-cao-${selectedEp.key}`,
          columns: dynamicCols.length ? dynamicCols : [{ key: 'Value', label: 'Dữ liệu' }],
          rows: repRows.map(r => {
            const out = {};
            for (const c of dynamicCols) out[c.key] = formatReportValue(c.key, r[c.key], selectedEp.key);
            return out;
          })
        });
      }
      return exportTable('pdf', {
        title: 'DANH SÁCH HỢP ĐỒNG BÁN XE KHÁCH HÀNG',
        subtitle: `Tổng ${deals.length} hợp đồng`,
        fileName: 'hop-dong-ban-xe-minimobile',
        columns: [
          { key: 'DealNo', label: 'Số HĐ' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelName', label: 'Dòng xe' },
          { key: 'DealDate', label: 'Ngày bán' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        rows: deals
      });
    }
  }, [tab, biKey, biData, selectedEp, repRows, dynamicCols, deals]);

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
            items: entries.map(([k, v]) => {
              const meta = FIELD_META[k];
              return {
                label: meta?.label || k,
                value: formatReportValue(k, v, selectedEp.key),
                mono: typeof v === 'number' || meta?.type === 'code' || meta?.type === 'date' || meta?.type === 'currency'
              };
            })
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
        <button type="button" className={`tab ${tab === 'bi10' ? 'active' : ''}`} onClick={() => setTab('bi10')}>
          3. 10 Báo cáo BI Enterprise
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
                  else if (fromDate === '2026-09-29 23:59:59') setFromDate('2020-01-01 00:00:00');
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
            onRowClick={r => setDrawerItem({ kind: 'report', data: r })}
          />
        </div>
      )}

      {tab === 'bi10' && (
        <div className="card">
          <div className="toolbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div className="tabs" style={{ marginBottom: 0 }}>
              {[
                { k: 'appointments', l: '1. Hẹn & Xưởng' },
                { k: 'workshop-revenue', l: '2. Doanh thu RO' },
                { k: 'workshop-sla', l: '3. SLA Xưởng' },
                { k: 'warranty-aging', l: '4. Công nợ BH' },
                { k: 'retention', l: '5. Giữ chân KH' },
                { k: 'loyalty-liability', l: '6. Nợ điểm Loyalty' },
                { k: 'rank-migration', l: '7. Dự báo Hạng' },
                { k: 'csat-voc', l: '8. CSAT & VOC' },
                { k: 'showroom-funnel', l: '9. Phễu EV 0% LPTB' },
                { k: 'sync-audit', l: '10. Gateway & Sync' }
              ].map(b => (
                <button key={b.k} type="button" className={`tab ${biKey === b.k ? 'active' : ''}`} onClick={() => setBiKey(b.k)}>{b.l}</button>
              ))}
            </div>
          </div>
          {biData && (
            <div style={{ marginTop: 14 }}>
              <h2>{biData.Title}</h2>
              <div className="provenance" style={{ marginBottom: 10 }}>{biData.Subtitle}</div>
              <div className="kpi-grid" style={{ marginBottom: 12 }}>
                {(biData.Kpis || []).map((k, idx) => (
                  <div className="kpi" key={idx}>
                    <div className="kpi-label">{k.label}</div>
                    <div className="kpi-val">{typeof k.val === 'number' ? fmtNum(k.val) : k.val}</div>
                  </div>
                ))}
              </div>
              <DataTable
                rows={biData.Rows || []}
                exportTitle={biData.Title}
                columns={(biData.Columns || []).map(c => ({
                  key: c.Key,
                  label: c.Label,
                  align: c.Align,
                  render: r => {
                    const v = r[c.Key];
                    if (typeof v === 'number' && /Revenue|Pay|Amount|Total|Liability|Variance/i.test(c.Key)) return fmtVnd(v);
                    if (typeof v === 'number') return fmtNum(v);
                    return v ?? '—';
                  }
                }))}
              />
            </div>
          )}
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
