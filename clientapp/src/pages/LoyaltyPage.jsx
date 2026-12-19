/**
 * @fileoverview Màn hình Quản lý Thẻ hội viên, Điểm thưởng, Chương trình ưu đãi và Hạng thẻ.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, callGateway, exportTable, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';
import { useVinaPageExport } from '../vinacore-ui/index.js';

const EMPTY_CARD = {
  CustomerName: '',
  CustomerMobile: '',
  CustomerIDCardNo: '',
  CustomerAddress: '',
  PlateNo: '',
  VIN: '',
  ModelCode: 'TUCSON',
  ModelName: 'Hyundai Tucson',
  CardType: 'GOLD',
  DealerCode: 'HTC.HN01',
  PointsInThePeriod: 500,
  TotalAmountMember: 25000000,
  Remark: ''
};

const EMPTY_PROG = {
  ProgramCode: '',
  ProgramName: '',
  ProgramDesc: '',
  DealPointType: 'SERVICE',
  CardType: 'GOLD',
  ProgramType: 'SERVICE',
  Qty: 2,
  Point: 300,
  AmountUnit: 1000,
  DiscountRate: 5,
  DealerCode: 'HTC.HN01',
  ModelCode: 'ALL'
};

/**
 * Trang quản lý hệ sinh thái Loyalty: phát hành thẻ, cộng điểm, lịch sử điểm, chương trình ưu đãi và xét hạng.
 */
export default function LoyaltyPage({ pickers, globalSearch, activeTab, onTabChange, onNavigate }) {
  const [tab, setLocalTab] = useState(activeTab || 'cards');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [cards, setCards] = useState([]);
  const [points, setPoints] = useState([]);
  const [expPoints, setExpPoints] = useState([]);
  const [usedBenefits, setUsedBenefits] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [benefits, setBenefits] = useState([]);
  const [ranks, setRanks] = useState([]);
  const [upgradeConds, setUpgradeConds] = useState([]);
  const [rankPolicies, setRankPolicies] = useState([]);
  const [rankExpects, setRankExpects] = useState([]);
  const [pointLots, setPointLots] = useState([]);
  const [adjustReqs, setAdjustReqs] = useState([]);
  const [adjForm, setAdjForm] = useState({ CardNo: 'HTC-PLAT-0001', PointsDelta: 200, Reason: 'Bù điểm sự kiện khách hàng thân thiết' });

  const [cardForm, setCardForm] = useState(EMPTY_CARD);
  const [progForm, setProgForm] = useState(EMPTY_PROG);
  const [memberFilter, setMemberFilter] = useState('');
  const [pickerType, setPickerType] = useState('');
  const [pointModalCard, setPointModalCard] = useState(null);
  const [addPts, setAddPts] = useState(200);
  const [redeemModalCard, setRedeemModalCard] = useState(null);
  const [redeemPts, setRedeemPts] = useState(100);
  const [redeemRef, setRedeemRef] = useState('');
  const [useBenefitForm, setUseBenefitForm] = useState({ CardNo: '', ProgramCode: '', QtyUsed: 1, RefNo: '', DealerCode: 'HTC.HN01' });
  const [drawerItem, setDrawerItem] = useState(null); // { kind, data }
  const [flash, setFlash] = useState(null);

  const range = { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 };

  const loadAllForTab = async (currentTab) => {
    try {
      if (currentTab === 'cards') {
        const r = await callGateway('/api/HTCReport/GetMembershipCards', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setCards(r.MembershipCards?.Items || []);
      } else if (currentTab === 'points') {
        const [p1, p2, lotsRes, adjRes] = await Promise.all([
          callGateway('/api/HTCReport/GetPointsHistory', range),
          callGateway('/api/HTCReport/GetExpirationPoints', range),
          apiGet('/api/v1/loyalty/point-lots'),
          apiGet('/api/v1/loyalty/point-adjust')
        ]);
        setPoints(p1.PointsHistory?.Items || []);
        setExpPoints(p2.ExpirationPoints?.Items || []);
        setPointLots(lotsRes.items || []);
        setAdjustReqs(adjRes.items || []);
      } else if (currentTab === 'benefits-used') {
        const [u1, u2, cRes, bRes] = await Promise.all([
          callGateway('/api/HTCReport/GetUsedBenefitsHistory', range),
          callGateway('/api/HTCReport/GetMemberDiscountTransactions', { ...range, MemberNo: memberFilter }),
          callGateway('/api/HTCReport/GetMembershipCards', range),
          callGateway('/api/HTCReport/GetBenefits', range)
        ]);
        setUsedBenefits(u1.UsedBenefitsHistory?.Items || []);
        setDiscounts(u2.MemberDiscountTransactions?.Items || []);
        setCards(cRes.MembershipCards?.Items || []);
        setBenefits(bRes.Benefits?.Items || []);
      } else if (currentTab === 'programs') {
        const r = await callGateway('/api/HTCReport/GetBenefits', range);
        setBenefits(r.Benefits?.Items || []);
      } else if (currentTab === 'ranks') {
        const [rk, up, pol, exp] = await Promise.all([
          callGateway('/api/HTCReport/GetMembershipRanks', { FromDate: range.FromDate, ToDate: range.ToDate }),
          callGateway('/api/HTCReport/GetUpgradeCardConditions', { ...range, MemberNo: memberFilter }),
          callGateway('/api/HTCReport/GetMstRankPolicy', range),
          callGateway('/api/HTCReport/GetCardRankExpect', range)
        ]);
        setRanks(rk.MstCardType?.Items || []);
        setUpgradeConds(up.MembershipMembers?.Items || []);
        setRankPolicies(pol.MstRankPolicy?.Items || []);
        setRankExpects(exp.CardRankExpect?.Items || []);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadAllForTab(tab); }, [tab]);

  useVinaPageExport({
    title: tab === 'points'
      ? 'Lịch sử Điểm, FEFO & Maker-Checker'
      : tab === 'benefits-used'
        ? 'Giao dịch & Chiết khấu Loyalty'
        : tab === 'programs'
          ? 'Chương trình Ưu đãi Loyalty'
          : tab === 'ranks'
            ? 'Hạng thẻ & Xét nâng hạng'
            : 'Thẻ Hội viên Loyalty',
    onExportExcel: () => {
      if (tab === 'points') {
        return exportTable('xlsx', {
          title: 'Lịch sử Biến động Điểm Thưởng & Maker-Checker',
          subtitle: `Giao dịch điểm: ${points.length} · Lô FEFO: ${pointLots.length}`,
          fileName: 'lich-su-diem-fefo-loyalty',
          columns: [
            { key: 'AutoId', label: 'Mã GD' },
            { key: 'RefCode', label: 'Tham chiếu' },
            { key: 'DealPointType', label: 'Loại GD' },
            { key: 'CardNo', label: 'Số thẻ' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PointChTotal', label: 'Điểm +/-', align: 'right' },
            { key: 'AmountChTotal', label: 'Tiền +/- (VNĐ)', align: 'right' }
          ],
          rows: points
        });
      }
      if (tab === 'benefits-used') {
        return exportTable('xlsx', {
          title: 'Lịch sử Sử dụng Ưu đãi & Giao dịch Chiết khấu',
          subtitle: `Ưu đãi: ${usedBenefits.length} · Chiết khấu: ${discounts.length}`,
          fileName: 'uu-dai-da-dung-chiet-khau',
          columns: [
            { key: 'AutoId', label: 'Mã GD' },
            { key: 'PrProgramCode', label: 'Mã CT' },
            { key: 'PrProgramName', label: 'Tên chương trình' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'QtyPrUsed', label: 'Đã dùng', align: 'right' },
            { key: 'UsePrmDTime', label: 'Thời điểm' }
          ],
          rows: usedBenefits
        });
      }
      if (tab === 'programs') {
        return exportTable('xlsx', {
          title: 'Danh sách Chương trình Ưu đãi Hội viên',
          subtitle: `Tổng ${benefits.length} chương trình`,
          fileName: 'chuong-trinh-uu-dai-loyalty',
          columns: [
            { key: 'ProgramCode', label: 'Mã CT' },
            { key: 'ProgramName', label: 'Tên chương trình' },
            { key: 'CardType', label: 'Hạng' },
            { key: 'ProgramType', label: 'Loại' },
            { key: 'Point', label: 'Điểm tặng', align: 'right' },
            { key: 'DiscountRate', label: '% CK', align: 'right' }
          ],
          rows: benefits
        });
      }
      if (tab === 'ranks') {
        return exportTable('xlsx', {
          title: 'Dự báo Hạng thẻ Kỳ tới & Xét hạng',
          subtitle: `Dự báo: ${rankExpects.length} · Chính sách: ${rankPolicies.length}`,
          fileName: 'hang-the-va-du-bao-nang-hang',
          columns: [
            { key: 'MemberNo', label: 'Mã HV' },
            { key: 'CardType', label: 'Hạng hiện tại' },
            { key: 'CardTypeUseExpect', label: 'Hạng dự kiến' },
            { key: 'RankActionType', label: 'Biến động' },
            { key: 'PointCardRank', label: 'Điểm kỳ', align: 'right' }
          ],
          rows: rankExpects.length > 0 ? rankExpects : ranks
        });
      }
      return exportTable('xlsx', {
        title: 'Danh sách Thẻ Hội viên Hyundai Me',
        subtitle: `Tổng ${cards.length} thẻ hội viên`,
        fileName: 'danh-sach-the-hoi-vien',
        columns: [
          { key: 'MemberNo', label: 'Mã HV' },
          { key: 'CardNo', label: 'Số thẻ' },
          { key: 'CardType', label: 'Hạng thẻ' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'PointsInThePeriod', label: 'Điểm kỳ', align: 'right' },
          { key: 'Balance', label: 'Số dư (VNĐ)', align: 'right' },
          { key: 'DealerCode', label: 'Đại lý' },
          { key: 'CardStatus', label: 'Trạng thái' }
        ],
        rows: cards
      });
    },
    onExportPdf: () => {
      if (tab === 'points') {
        return exportTable('pdf', {
          title: 'LỊCH SỬ BIẾN ĐỘNG ĐIỂM THƯỞNG',
          subtitle: `Tổng ${points.length} giao dịch`,
          fileName: 'lich-su-diem-fefo-loyalty',
          columns: [
            { key: 'AutoId', label: 'Mã GD' },
            { key: 'DealPointType', label: 'Loại' },
            { key: 'CardNo', label: 'Số thẻ' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'PointChTotal', label: 'Điểm', align: 'right' },
            { key: 'AmountStr', label: 'Tiền', align: 'right' }
          ],
          rows: points.map(r => ({ ...r, AmountStr: fmtVnd(r.AmountChTotal) }))
        });
      }
      if (tab === 'benefits-used') {
        return exportTable('pdf', {
          title: 'LỊCH SỬ SỬ DỤNG ƯU ĐÃI HỘI VIÊN',
          subtitle: `Tổng ${usedBenefits.length} lượt`,
          fileName: 'uu-dai-da-dung-chiet-khau',
          columns: [
            { key: 'PrProgramCode', label: 'Mã CT' },
            { key: 'PrProgramName', label: 'Chương trình' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'QtyPrUsed', label: 'SL', align: 'right' },
            { key: 'UsePrmDTime', label: 'Thời điểm' }
          ],
          rows: usedBenefits
        });
      }
      if (tab === 'programs') {
        return exportTable('pdf', {
          title: 'CHƯƠNG TRÌNH ƯU ĐÃI LOYALTY',
          subtitle: `Tổng ${benefits.length} chương trình`,
          fileName: 'chuong-trinh-uu-dai-loyalty',
          columns: [
            { key: 'ProgramCode', label: 'Mã CT' },
            { key: 'ProgramName', label: 'Tên chương trình' },
            { key: 'CardType', label: 'Hạng' },
            { key: 'ProgramType', label: 'Loại' },
            { key: 'Point', label: 'Điểm', align: 'right' },
            { key: 'DiscountRate', label: 'CK %', align: 'right' }
          ],
          rows: benefits
        });
      }
      if (tab === 'ranks') {
        return exportTable('pdf', {
          title: 'XÉT HẠNG THẺ & DỰ BÁO KỲ TỚI',
          subtitle: `Tổng ${rankExpects.length || ranks.length} bản ghi`,
          fileName: 'hang-the-va-du-bao-nang-hang',
          columns: rankExpects.length > 0
            ? [
                { key: 'MemberNo', label: 'Mã HV' },
                { key: 'CardType', label: 'Hiện tại' },
                { key: 'CardTypeUseExpect', label: 'Dự kiến' },
                { key: 'RankActionType', label: 'Biến động' },
                { key: 'PointCardRank', label: 'Điểm kỳ', align: 'right' }
              ]
            : [
                { key: 'CardType', label: 'Mã hạng' },
                { key: 'CardTypeName', label: 'Tên hạng' }
              ],
          rows: rankExpects.length > 0 ? rankExpects : ranks
        });
      }
      return exportTable('pdf', {
        title: 'DANH SÁCH THẺ HỘI VIÊN LOYALTY',
        subtitle: `Tổng ${cards.length} thẻ hội viên`,
        fileName: 'danh-sach-the-hoi-vien',
        columns: [
          { key: 'MemberNo', label: 'Mã HV' },
          { key: 'CardNo', label: 'Số thẻ' },
          { key: 'CardType', label: 'Hạng' },
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'PointsInThePeriod', label: 'Điểm kỳ', align: 'right' },
          { key: 'BalanceStr', label: 'Số dư', align: 'right' }
        ],
        rows: cards.map(r => ({ ...r, BalanceStr: fmtVnd(r.Balance) }))
      });
    }
  }, [tab, cards, points, pointLots, usedBenefits, discounts, benefits, ranks, rankPolicies, rankExpects]);

  const createCard = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/cards', {
        ...cardForm,
        PointsInThePeriod: Number(cardForm.PointsInThePeriod || 0),
        TotalAmountMember: Number(cardForm.TotalAmountMember || 0)
      });
      setFlash({ ok: true, msg: `Đã phát hành thẻ ${res.item?.CardNo} cho hội viên ${res.item?.MemberNo}` });
      setCardForm(EMPTY_CARD);
      await loadAllForTab('cards');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const submitAddPoints = async (e) => {
    e.preventDefault();
    if (!pointModalCard) return;
    try {
      const res = await apiPut(`/api/ops/cards/${encodeURIComponent(pointModalCard.CardNo)}/add-points`, {
        Points: Number(addPts || 0),
        DealPointType: 'SERVICE',
        AmountRef: Number(addPts || 0) * 10000
      });
      setFlash({ ok: true, msg: `Đã cộng ${addPts} điểm vào thẻ ${pointModalCard.CardNo}` });
      if (drawerItem?.kind === 'card' && drawerItem.data?.CardNo === pointModalCard.CardNo && res?.card) {
        setDrawerItem({ kind: 'card', data: { ...drawerItem.data, ...res.card } });
      }
      setPointModalCard(null);
      await loadAllForTab('cards');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const submitRedeemPoints = async (e) => {
    e.preventDefault();
    if (!redeemModalCard) return;
    try {
      const pts = Number(redeemPts || 0);
      const res = await apiPut(`/api/ops/cards/${encodeURIComponent(redeemModalCard.CardNo)}/redeem-points`, {
        Points: pts,
        RefCode: redeemRef.trim() || undefined,
        DealerCode: redeemModalCard.DealerCode,
        AmountValue: pts * 1000
      });
      setFlash({ ok: true, msg: res.message || `Đã tiêu ${pts} điểm từ thẻ ${redeemModalCard.CardNo}` });
      if (drawerItem?.kind === 'card' && drawerItem.data?.CardNo === redeemModalCard.CardNo && res?.card) {
        setDrawerItem({ kind: 'card', data: { ...drawerItem.data, ...res.card } });
      }
      setRedeemModalCard(null);
      setRedeemRef('');
      await loadAllForTab(tab === 'points' ? 'points' : 'cards');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const submitUseBenefit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/benefits/use', {
        ...useBenefitForm,
        QtyUsed: Number(useBenefitForm.QtyUsed || 1)
      });
      setFlash({ ok: true, msg: res.message || 'Đã ghi nhận sử dụng ưu đãi' });
      setUseBenefitForm({ CardNo: '', ProgramCode: '', QtyUsed: 1, RefNo: '', DealerCode: 'HTC.HN01' });
      await loadAllForTab('benefits-used');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const deleteCard = async (cardNo) => {
    try {
      await apiDelete(`/api/ops/cards/${encodeURIComponent(cardNo)}`);
      setFlash({ ok: true, msg: `Đã xóa thẻ ${cardNo}` });
      if (drawerItem?.kind === 'card' && drawerItem.data?.CardNo === cardNo) setDrawerItem(null);
      await loadAllForTab('cards');
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const createProgram = async (e) => {
    e.preventDefault();
    try {
      const res = await apiPost('/api/ops/programs', {
        ...progForm,
        Qty: Number(progForm.Qty || 0),
        Point: Number(progForm.Point || 0),
        AmountUnit: Number(progForm.AmountUnit || 1000),
        DiscountRate: Number(progForm.DiscountRate || 0)
      });
      setFlash({ ok: true, msg: `Đã tạo chương trình ưu đãi ${res.item?.ProgramCode}` });
      setProgForm(EMPTY_PROG);
      await loadAllForTab('programs');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const deleteProgram = async (code) => {
    try {
      await apiDelete(`/api/ops/programs/${encodeURIComponent(code)}`);
      setFlash({ ok: true, msg: `Đã xóa chương trình ${code}` });
      if (drawerItem?.kind === 'program' && drawerItem.data?.ProgramCode === code) setDrawerItem(null);
      await loadAllForTab('programs');
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const q = (globalSearch || '').trim().toLowerCase();
  const filterRows = (arr) => !q ? arr : arr.filter(x => JSON.stringify(x).toLowerCase().includes(q));

  const pickerConfig = useMemo(() => {
    if (pickerType === 'customer') {
      return {
        title: 'Chọn Khách hàng để phát hành thẻ',
        rows: pickers?.customers || [],
        columns: [
          { key: 'CustomerName', label: 'Khách hàng' },
          { key: 'CustomerMobile', label: 'SĐT' },
          { key: 'PlateNo', label: 'Biển số' },
          { key: 'ModelCode', label: 'Dòng xe' },
          { key: 'DealerCode', label: 'Đại lý' }
        ],
        onPick: r => setCardForm(f => ({
          ...f,
          CustomerName: r.CustomerName || f.CustomerName,
          CustomerMobile: r.CustomerMobile || f.CustomerMobile,
          CustomerIDCardNo: r.CustomerIDCardNo || f.CustomerIDCardNo,
          CustomerAddress: r.CustomerAddress || f.CustomerAddress,
          PlateNo: r.PlateNo || f.PlateNo,
          VIN: r.VIN || f.VIN,
          ModelCode: r.ModelCode || f.ModelCode,
          ModelName: r.ModelName || f.ModelName,
          DealerCode: r.DealerCode || f.DealerCode
        }))
      };
    }
    if (pickerType === 'cardType') {
      return {
        title: 'Chọn Hạng thẻ hội viên',
        rows: pickers?.cardTypes || [],
        columns: [
          { key: 'CardType', label: 'Mã hạng thẻ' },
          { key: 'CardTypeName', label: 'Tên hạng thẻ' }
        ],
        onPick: r => setCardForm(f => ({ ...f, CardType: r.CardType }))
      };
    }
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý phát hành',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' }
        ],
        onPick: r => setCardForm(f => ({ ...f, DealerCode: r.DealerCode }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;

    if (kind === 'card') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.CardNo}
          title={data.CustomerName || 'Thẻ hội viên Hyundai Me'}
          subtitle={`Mã HV: ${data.MemberNo || '—'} · ${data.PlateNo || '—'} · Đại lý ${data.DealerCode || '—'}`}
          badges={[
            { label: data.CardTypeName || data.CardType, tone: 'primary' },
            { label: data.CardStatus || 'ACTIVE', tone: data.CardStatus === 'ACTIVE' ? 'ok' : 'warn' }
          ]}
          sections={[
            {
              title: 'Số dư điểm & Giá trị tích lũy',
              items: [
                { label: 'Điểm khả dụng', value: fmtNum(data.PointAvail ?? data.PointsInThePeriod), mono: true },
                { label: 'Điểm trong kỳ', value: fmtNum(data.PointsInThePeriod), mono: true },
                { label: 'Tổng điểm tích lũy', value: fmtNum(data.PointTotal ?? data.PointsInThePeriod), mono: true },
                { label: 'Số dư tài khoản', value: fmtVnd(data.Balance), mono: true },
                { label: 'Tổng chi tiêu hội viên', value: fmtVnd(data.TotalAmountMember), mono: true },
                { label: 'Lượt dịch vụ còn lại', value: fmtNum(data.QtyVisitAvail ?? 0), mono: true }
              ]
            },
            {
              title: 'Thời hạn hiệu lực & Thông tin thẻ',
              items: [
                { label: 'Mã hội viên', value: data.MemberNo, mono: true },
                { label: 'Số thẻ', value: data.CardNo, mono: true },
                { label: 'Ngày hiệu lực', value: data.EffDateStart || data.RegistrationDate, mono: true },
                { label: 'Ngày hết hạn', value: data.EffDateEnd, mono: true },
                { label: 'Nguồn phát hành', value: data.CardSourceCode || 'HYUNDAIME' },
                { label: 'Đại lý phát hành', value: data.DealerCode, mono: true }
              ]
            },
            {
              title: 'Chủ thẻ & Phương tiện',
              items: [
                { label: 'Khách hàng', value: data.CustomerName },
                { label: 'SĐT', value: data.CustomerMobile, mono: true },
                { label: 'Biển số xe', value: data.PlateNo, mono: true },
                { label: 'Số khung (VIN)', value: data.VIN, mono: true },
                { label: 'Dòng xe', value: data.ModelName || data.ModelCode },
                { label: 'Địa chỉ', value: data.CustomerAddress, full: true }
              ]
            }
          ]}
          actions={
            <>
              <button type="button" className="btn secondary sm" onClick={() => setPointModalCard(data)}>
                + Cộng điểm thẻ
              </button>
              <button type="button" className="btn ghost sm" onClick={() => { setRedeemPts(100); setRedeemModalCard(data); }}>
                Tiêu điểm (Redeem)
              </button>
              <button type="button" className="btn danger sm" onClick={() => deleteCard(data.CardNo)}>
                Xóa thẻ
              </button>
            </>
          }
        />
      );
    }

    if (kind === 'point') {
      const pts = Number(data.PointChTotal || 0);
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.AutoId}
          title={data.CustomerName || 'Giao dịch biến động điểm'}
          subtitle={`Số thẻ ${data.CardNo || '—'} · Tham chiếu ${data.RefCode || '—'}`}
          badges={[
            { label: data.DealPointType || 'SERVICE', tone: 'info' },
            { label: `${pts >= 0 ? '+' : ''}${fmtNum(pts)} điểm`, tone: pts >= 0 ? 'ok' : 'warn' }
          ]}
          sections={[
            {
              title: 'Chi tiết biến động điểm',
              items: [
                { label: 'Mã giao dịch', value: data.AutoId, mono: true },
                { label: 'Chứng từ tham chiếu', value: data.RefCode, mono: true },
                { label: 'Loại giao dịch', value: data.DealPointType },
                { label: 'Số điểm thay đổi', value: `${pts >= 0 ? '+' : ''}${fmtNum(pts)}`, mono: true },
                { label: 'Giá trị quy đổi', value: fmtVnd(data.AmountChTotal), mono: true },
                { label: 'Hạn sử dụng điểm', value: data.PointExpiryDTime, mono: true },
                { label: 'Ngày ghi nhận', value: data.CreateDateTime || data.LogLUDateTime, mono: true },
                { label: 'Đại lý', value: data.DealerCode, mono: true }
              ]
            },
            {
              title: 'Hội viên & Xe',
              items: [
                { label: 'Mã hội viên', value: data.MemberNo, mono: true },
                { label: 'Số thẻ', value: data.CardNo, mono: true },
                { label: 'Khách hàng', value: data.CustomerName },
                { label: 'Biển số', value: data.PlateNo, mono: true }
              ]
            }
          ]}
        />
      );
    }

    if (kind === 'exp-point') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.CardNo || data.MemberNo}
          title={data.CustomerName || `Hội viên ${data.MemberNo}`}
          subtitle={`Hạng ${data.CardTypeName || data.CardType || '—'}`}
          badges={[{ label: `${fmtNum(data.PointAvail)} điểm sắp hết hạn`, tone: 'warn' }]}
          sections={[
            {
              title: 'Thông tin điểm sắp hết hạn',
              items: [
                { label: 'Mã hội viên', value: data.MemberNo, mono: true },
                { label: 'Số thẻ', value: data.CardNo, mono: true },
                { label: 'Hạng thẻ', value: data.CardTypeName || data.CardType },
                { label: 'Điểm khả dụng', value: fmtNum(data.PointAvail), mono: true },
                { label: 'Tổng điểm', value: fmtNum(data.PointTotal), mono: true },
                { label: 'Giá trị quy đổi', value: fmtVnd(data.AmountChTotal), mono: true },
                { label: 'Thời điểm hết hạn', value: data.PointExpiryDTime || data.EffDateEnd, mono: true }
              ]
            }
          ]}
        />
      );
    }

    if (kind === 'used-benefit') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.AutoId}
          title={data.PrProgramName || 'Lịch sử sử dụng ưu đãi'}
          subtitle={`${data.CustomerName || '—'} · ${data.UsePrmDTime || ''}`}
          badges={[{ label: data.PrProgramCode, tone: 'primary' }]}
          sections={[
            {
              title: 'Chi tiết sử dụng ưu đãi',
              items: [
                { label: 'Mã giao dịch', value: data.AutoId, mono: true },
                { label: 'Mã chương trình', value: data.PrProgramCode, mono: true },
                { label: 'Tên chương trình', value: data.PrProgramName, full: true },
                { label: 'Khách hàng', value: data.CustomerName },
                { label: 'Số lượng đã dùng', value: fmtNum(data.QtyPrUsed), mono: true },
                { label: 'Thời điểm sử dụng', value: data.UsePrmDTime, mono: true },
                { label: 'Đại lý áp dụng', value: data.DealerCode, mono: true }
              ]
            }
          ]}
        />
      );
    }

    if (kind === 'discount') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.AutoId}
          title={data.MemberName || `Hội viên ${data.MemberNo}`}
          subtitle={`Chính sách ${data.PolicyCode || '—'} · Chiết khấu ${data.PolicyDiscountRate}%`}
          badges={[{ label: fmtVnd(data.PointChTotal), tone: 'ok' }]}
          sections={[
            {
              title: 'Giao dịch chiết khấu hội viên',
              items: [
                { label: 'Mã giao dịch', value: data.AutoId, mono: true },
                { label: 'Mã hội viên', value: data.MemberNo, mono: true },
                { label: 'Tên hội viên', value: data.MemberName },
                { label: 'Chính sách áp dụng', value: data.PolicyCode, mono: true },
                { label: 'Tỷ lệ chiết khấu', value: `${data.PolicyDiscountRate}%`, mono: true },
                { label: 'Doanh thu tính chiết khấu', value: fmtVnd(data.AmountForDC), mono: true },
                { label: 'Số tiền chiết khấu', value: fmtVnd(data.PointChTotal), mono: true },
                { label: 'Ngày giao dịch', value: data.CreateDateTime, mono: true }
              ]
            }
          ]}
        />
      );
    }

    if (kind === 'program') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.ProgramCode}
          title={data.ProgramName || 'Chương trình ưu đãi'}
          subtitle={`Hạng áp dụng: ${data.CardType || 'Tất cả'} · Loại: ${data.ProgramType || '—'}`}
          badges={[
            { label: data.FlagActive === '1' ? 'Đang hiệu lực' : 'Tạm ngưng', tone: data.FlagActive === '1' ? 'ok' : 'neutral' }
          ]}
          sections={[
            {
              title: 'Thông số chương trình ưu đãi',
              items: [
                { label: 'Mã chương trình', value: data.ProgramCode, mono: true },
                { label: 'Tên chương trình', value: data.ProgramName, full: true },
                { label: 'Hạng thẻ áp dụng', value: data.CardType },
                { label: 'Nhóm ưu đãi', value: data.ProgramType },
                { label: 'Điểm tặng', value: fmtNum(data.Point), mono: true },
                { label: 'Tỷ lệ điểm', value: data.PointRatio, mono: true },
                { label: 'Chiết khấu (%)', value: `${data.DiscountRate ?? 0}%`, mono: true },
                { label: 'Dòng xe áp dụng', value: data.ModelCode || 'ALL' },
                { label: 'Hiệu lực từ', value: data.EffDateStart, mono: true },
                { label: 'Hiệu lực đến', value: data.EffDateEnd, mono: true },
                { label: 'Mô tả chi tiết', value: data.ProgramDesc, full: true }
              ]
            }
          ]}
          actions={
            <button type="button" className="btn danger sm" onClick={() => deleteProgram(data.ProgramCode)}>
              Xóa chương trình
            </button>
          }
        />
      );
    }

    const RANK_LABELS = {
      MemberNo: 'Mã hội viên',
      DLCode: 'Mã đại lý',
      DLCodeRegis: 'Đại lý đăng ký',
      CardNo: 'Số thẻ',
      CardType: 'Mã hạng thẻ',
      CardTypeName: 'Tên hạng thẻ',
      CardSourceCode: 'Nguồn thẻ',
      CardStatus: 'Trạng thái thẻ',
      MemberStatus: 'Trạng thái hội viên',
      RankPolicyCode: 'Mã chính sách hạng',
      Value: 'Giá trị định mức',
      PointAvail: 'Điểm khả dụng',
      PointCardRank: 'Điểm xét hạng',
      QtyVisitAvail: 'Lượt dịch vụ hiện có',
      MaxServicesInThePeriod: 'Mục tiêu lượt dịch vụ',
      MaxPointsInThePeriod: 'Mục tiêu điểm trong kỳ',
      PointUpBegin: 'Ngưỡng điểm lên hạng',
      QtyVisitUpBegin: 'Ngưỡng lượt lên hạng',
      PointKeepBegin: 'Ngưỡng điểm giữ hạng',
      QtyVisitKeepBegin: 'Ngưỡng lượt giữ hạng',
      QtyMonth: 'Chu kỳ xét hạng (tháng)',
      CardTypeUseExpect: 'Hạng dự kiến kỳ tới',
      RankActionType: 'Biến động hạng',
      EffDateStart: 'Hiệu lực từ',
      EffDateEnd: 'Hiệu lực đến',
      FlagActive: 'Hiệu lực',
      CreateDateTime: 'Ngày tạo',
      LogLUDateTime: 'Cập nhật cuối'
    };

    return (
      <DetailDrawer
        open
        onClose={() => setDrawerItem(null)}
        code={data.MemberNo || data.RankPolicyCode || data.CardType}
        title={data.CardTypeName || data.RankPolicyCode || data.MemberNo || 'Chi tiết hạng thẻ'}
        subtitle="Thông tin xét hạng & chính sách hội viên"
        sections={[
          {
            title: 'Thông tin chi tiết',
            items: Object.entries(data).map(([k, v]) => ({
              label: RANK_LABELS[k] || k,
              value: v !== null && v !== undefined && v !== '' ? String(v) : '—',
              mono: typeof v === 'number' || k.toLowerCase().includes('code') || k.toLowerCase().includes('no')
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
          <h1>Quản lý Thẻ hội viên, Điểm thưởng &amp; Ưu đãi</h1>
          <div className="provenance">Phát hành thẻ · Tích/đổi điểm · Theo dõi điểm sắp hết hạn · Chính sách ưu đãi &amp; Xét hạng tự động</div>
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
          { k: 'cards', l: '1. Thẻ hội viên' },
          { k: 'points', l: '2. Lịch sử điểm & Sắp hết hạn' },
          { k: 'benefits-used', l: '3. Ưu đãi đã dùng & Chiết khấu' },
          { k: 'programs', l: '4. Chương trình ưu đãi' },
          { k: 'ranks', l: '5. Hạng thẻ & Nâng hạng' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'cards' && (
        <>
          <form className="card" id="card-form" onSubmit={createCard}>
            <h2>
              <span>Phát hành Thẻ hội viên mới</span>
              <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>
                <Icon name="search" size={14} />
                <span>Chọn Khách hàng có sẵn</span>
              </button>
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên hội viên *</label><input required value={cardForm.CustomerName} onChange={e => setCardForm({ ...cardForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>Số điện thoại</label><input value={cardForm.CustomerMobile} onChange={e => setCardForm({ ...cardForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Biển số xe</label><input value={cardForm.PlateNo} onChange={e => setCardForm({ ...cardForm, PlateNo: e.target.value })} /></div>
              <div className="field">
                <label>Hạng thẻ</label>
                <div className="field-row">
                  <input value={cardForm.CardType} onChange={e => setCardForm({ ...cardForm, CardType: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('cardType')}>Chọn</button>
                </div>
              </div>
              <div className="field">
                <label>Đại lý phát hành</label>
                <div className="field-row">
                  <input value={cardForm.DealerCode} onChange={e => setCardForm({ ...cardForm, DealerCode: e.target.value })} />
                  <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
                </div>
              </div>
              <div className="field"><label>Điểm khởi tạo</label><input type="number" value={cardForm.PointsInThePeriod} onChange={e => setCardForm({ ...cardForm, PointsInThePeriod: e.target.value })} /></div>
              <div className="field"><label>Tổng tích lũy (VNĐ)</label><input type="number" value={cardForm.TotalAmountMember} onChange={e => setCardForm({ ...cardForm, TotalAmountMember: e.target.value })} /></div>
              <div className="field"><label>Ghi chú</label><input value={cardForm.Remark} onChange={e => setCardForm({ ...cardForm, Remark: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit">+ Phát hành Thẻ hội viên</button>
            </div>
          </form>

          <div className="card">
            <h2>Danh sách Thẻ hội viên ({cards.length} thẻ)</h2>
            <DataTable
              rows={filterRows(cards)}
              noRowDetail
              rowCue="Hồ sơ 360° →"
              onRowClick={r => onNavigate ? onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo || r.CardNo)}`) : setDrawerItem({ kind: 'card', data: r })}
              columns={[
                { key: 'MemberNo', label: 'Mã HV', render: r => <b className="mono">{r.MemberNo}</b> },
                { key: 'CardNo', label: 'Số thẻ', render: r => <span className="mono">{r.CardNo}</span> },
                { key: 'CardType', label: 'Hạng', render: r => <span className="badge info">{r.CardTypeName || r.CardType}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'CustomerMobile', label: 'SĐT', render: r => <span className="tnum">{r.CustomerMobile}</span> },
                { key: 'PlateNo', label: 'Biển số', render: r => <span className="pill">{r.PlateNo}</span> },
                { key: 'PointsInThePeriod', label: 'Điểm kỳ', align: 'right', render: r => <b>{fmtNum(r.PointsInThePeriod)}</b> },
                { key: 'Balance', label: 'Số dư', align: 'right', render: r => fmtVnd(r.Balance) },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'CardStatus', label: 'Trạng thái', render: r => <span className="badge ok">{r.CardStatus}</span> }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  {onNavigate && (
                    <button type="button" className="secondary sm" onClick={() => onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo || r.CardNo)}`)}>Hồ sơ 360°</button>
                  )}
                  <button type="button" className="ghost sm" onClick={() => setPointModalCard(r)}>+ Điểm</button>
                  <button type="button" className="danger sm" onClick={() => deleteCard(r.CardNo)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'points' && (
        <>
          <form className="card" onSubmit={async (e) => {
            e.preventDefault();
            try {
              const r = await apiPost('/api/v1/loyalty/point-adjust', { ...adjForm, PointsDelta: Number(adjForm.PointsDelta) });
              setFlash({ ok: true, msg: r.message });
              await loadAllForTab('points');
            } catch (err) { setFlash({ ok: false, msg: err.message }); }
          }}>
            <h2>Điều chỉnh điểm Duyệt 2 cấp &amp; Quản lý Lô điểm Hết hạn trước xuất trước</h2>
            <div className="form-grid">
              <div className="field"><label>Số thẻ *</label><input required value={adjForm.CardNo} onChange={e => setAdjForm({ ...adjForm, CardNo: e.target.value })} /></div>
              <div className="field"><label>Điểm điều chỉnh (+/-) *</label><input type="number" required value={adjForm.PointsDelta} onChange={e => setAdjForm({ ...adjForm, PointsDelta: e.target.value })} /></div>
              <div className="field"><label>Lý do *</label><input required value={adjForm.Reason} onChange={e => setAdjForm({ ...adjForm, Reason: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 10 }}><button type="submit">+ Lập phiếu điều chỉnh chờ duyệt</button></div>
          </form>

          <div className="grid-2">
            <div className="card">
              <h2>Phiếu Duyệt Điều chỉnh Điểm (Duyệt 2 cấp: {adjustReqs.length})</h2>
              <DataTable
                rows={adjustReqs}
                exportTitle="Phieu Dieu chinh Diem Duyet 2 cap"
                columns={[
                  { key: 'RequestCode', label: 'Mã phiếu', render: r => <b className="mono">{r.RequestCode}</b> },
                  { key: 'CardNo', label: 'Số thẻ', render: r => <span className="mono">{r.CardNo}</span> },
                  { key: 'PointsDelta', label: 'Điểm +/-', align: 'right', render: r => <b>{fmtNum(r.PointsDelta)}</b> },
                  { key: 'Reason', label: 'Lý do' },
                  { key: 'Status', label: 'Trạng thái', render: r => <span className={`badge ${r.Status === 'APPROVED' ? 'ok' : r.Status === 'REJECTED' ? 'err' : 'warn'}`}>{r.Status === 'APPROVED' ? 'Đã duyệt' : r.Status === 'REJECTED' ? 'Từ chối' : r.Status === 'PENDING_APPROVAL' ? 'Chờ duyệt' : r.Status}</span> }
                ]}
                renderActions={r => r.Status === 'PENDING_APPROVAL' && (
                  <div className="toolbar-group">
                    <button type="button" className="ok sm" onClick={async () => {
                      try {
                        const res = await apiPost(`/api/v1/loyalty/point-adjust/${r.Id}/decision`, { Decision: 'APPROVED' });
                        setFlash({ ok: true, msg: res.message });
                        await loadAllForTab('points');
                      } catch (err) {
                        setFlash({ ok: false, msg: err.message });
                      }
                    }}>Duyệt</button>
                    <button type="button" className="danger sm" onClick={async () => {
                      try {
                        const res = await apiPost(`/api/v1/loyalty/point-adjust/${r.Id}/decision`, { Decision: 'REJECTED' });
                        setFlash({ ok: true, msg: res.message });
                        await loadAllForTab('points');
                      } catch (err) {
                        setFlash({ ok: false, msg: err.message });
                      }
                    }}>Từ chối</button>
                  </div>
                )}
              />
            </div>
            <div className="card">
              <h2>Lô điểm theo Hạn sử dụng (Hết hạn trước xuất trước: {pointLots.length})</h2>
              <DataTable
                rows={pointLots}
                exportTitle="Lo diem theo Han su dung FEFO"
                columns={[
                  { key: 'LotCode', label: 'Mã lô', render: l => <b className="mono">{l.LotCode}</b> },
                  { key: 'CardNo', label: 'Số thẻ', render: l => <span className="mono">{l.CardNo}</span> },
                  { key: 'EarnedPoints', label: 'Tích ban đầu', align: 'right' },
                  { key: 'RemainingPoints', label: 'Còn lại', align: 'right', render: l => <b>{fmtNum(l.RemainingPoints)}</b> },
                  { key: 'ExpiresAt', label: 'Ngày hết hạn' },
                  { key: 'Status', label: 'Trạng thái' }
                ]}
              />
            </div>
          </div>

          <div className="grid-2">
          <div className="card">
            <h2>Lịch sử biến động điểm ({points.length})</h2>
            <DataTable
              rows={filterRows(points)}
              noRowDetail
              onRowClick={r => onNavigate && (r.MemberNo || r.CardNo) ? onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo || r.CardNo)}`) : setDrawerItem({ kind: 'point', data: r })}
              columns={[
                { key: 'AutoId', label: 'Mã GD', render: r => <span className="mono">{r.AutoId}</span> },
                { key: 'RefCode', label: 'Tham chiếu', render: r => <span className="mono">{r.RefCode}</span> },
                { key: 'DealPointType', label: 'Loại' },
                { key: 'CardNo', label: 'Số thẻ', render: r => <span className="mono">{r.CardNo}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PointChTotal', label: 'Điểm +/-', align: 'right', render: r => <b>{fmtNum(r.PointChTotal)}</b> },
                { key: 'AmountChTotal', label: 'Tiền +/-', align: 'right', render: r => fmtVnd(r.AmountChTotal) }
              ]}
              renderActions={r => r.PointChTotal > 0 && r.DealPointType !== 'POINT_REVERSAL' && (
                <button type="button" className="warn sm" onClick={async () => {
                  try {
                    const res = await apiPost(`/api/v1/loyalty/points/reverse/${encodeURIComponent(r.AutoId)}`, {});
                    setFlash({ ok: true, msg: res.message });
                    await loadAllForTab('points');
                  } catch (err) { setFlash({ ok: false, msg: err.message }); }
                }}>Đảo điểm</button>
              )}
            />
          </div>
          <div className="card">
            <h2>Điểm sắp hết hạn ({expPoints.length})</h2>
            <DataTable
              rows={filterRows(expPoints)}
              noRowDetail
              onRowClick={r => onNavigate && (r.MemberNo || r.CardNo) ? onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo || r.CardNo)}`) : setDrawerItem({ kind: 'exp-point', data: r })}
              columns={[
                { key: 'MemberNo', label: 'Mã HV', render: r => <span className="mono">{r.MemberNo}</span> },
                { key: 'CardNo', label: 'Số thẻ', render: r => <span className="mono">{r.CardNo}</span> },
                { key: 'CardTypeName', label: 'Hạng' },
                { key: 'PointAvail', label: 'Điểm khả dụng', align: 'right', render: r => <b>{fmtNum(r.PointAvail)}</b> },
                { key: 'PointTotal', label: 'Tổng điểm', align: 'right', render: r => fmtNum(r.PointTotal) },
                { key: 'AmountChTotal', label: 'Quy đổi tiền', align: 'right', render: r => fmtVnd(r.AmountChTotal) }
              ]}
            />
          </div>
        </div>
        </>
      )}

      {tab === 'benefits-used' && (
        <>
          <form className="card" id="use-benefit-form" onSubmit={submitUseBenefit}>
            <h2>+ Ghi nhận sử dụng ưu đãi hội viên</h2>
            <div className="form-grid">
              <div className="field">
                <label>Thẻ hội viên *</label>
                <select required value={useBenefitForm.CardNo} onChange={e => setUseBenefitForm({ ...useBenefitForm, CardNo: e.target.value })}>
                  <option value="">-- Chọn thẻ hội viên --</option>
                  {cards.map(c => (
                    <option key={c.CardNo} value={c.CardNo}>{c.CardNo} — {c.CustomerName} ({c.CardType})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Chương trình ưu đãi *</label>
                <select required value={useBenefitForm.ProgramCode} onChange={e => setUseBenefitForm({ ...useBenefitForm, ProgramCode: e.target.value })}>
                  <option value="">-- Chọn chương trình ưu đãi --</option>
                  {benefits.map(b => (
                    <option key={b.ProgramCode} value={b.ProgramCode}>{b.ProgramCode} — {b.ProgramName}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Số lượng sử dụng *</label>
                <input type="number" min="1" required value={useBenefitForm.QtyUsed} onChange={e => setUseBenefitForm({ ...useBenefitForm, QtyUsed: e.target.value })} />
              </div>
              <div className="field">
                <label>Mã tham chiếu / Số RO</label>
                <input value={useBenefitForm.RefNo} onChange={e => setUseBenefitForm({ ...useBenefitForm, RefNo: e.target.value })} placeholder="VD: RO-HN01-261201" />
              </div>
              <div className="field">
                <label>Đại lý áp dụng</label>
                <select value={useBenefitForm.DealerCode} onChange={e => setUseBenefitForm({ ...useBenefitForm, DealerCode: e.target.value })}>
                  {(pickers?.dealers?.length ? pickers.dealers : [{ DealerCode: 'HTC.HN01', DealerName: 'Hyundai Giải Phóng' }]).map(d => (
                    <option key={d.DealerCode} value={d.DealerCode}>{d.DealerCode} — {d.DealerName}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit">+ Ghi nhận sử dụng ưu đãi</button>
            </div>
          </form>

          <div className="grid-2">
          <div className="card">
            <h2>Lịch sử sử dụng ưu đãi ({usedBenefits.length})</h2>
            <DataTable
              rows={filterRows(usedBenefits)}
              pageSize={6}
              onRowClick={r => setDrawerItem({ kind: 'used-benefit', data: r })}
              columns={[
                { key: 'AutoId', label: 'Mã GD', render: r => <span className="mono">{r.AutoId}</span> },
                { key: 'PrProgramCode', label: 'Mã CT', render: r => <span className="mono">{r.PrProgramCode}</span> },
                { key: 'PrProgramName', label: 'Tên chương trình' },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'QtyPrUsed', label: 'Đã dùng', align: 'right' },
                { key: 'UsePrmDTime', label: 'Thời điểm', render: r => <span className="tnum">{r.UsePrmDTime}</span> }
              ]}
            />
          </div>
          <div className="card">
            <h2>
              <span>Giao dịch chiết khấu ({discounts.length})</span>
              <div className="toolbar-group">
                <input placeholder="Lọc mã hội viên..." value={memberFilter} onChange={e => setMemberFilter(e.target.value)} style={{ width: 150 }} />
                <button type="button" className="ghost sm" onClick={() => loadAllForTab('benefits-used')}>Lọc</button>
              </div>
            </h2>
            <DataTable
              rows={filterRows(discounts)}
              pageSize={6}
              onRowClick={r => setDrawerItem({ kind: 'discount', data: r })}
              columns={[
                { key: 'AutoId', label: 'Mã GD', render: r => <span className="mono">{r.AutoId}</span> },
                { key: 'MemberNo', label: 'Mã HV', render: r => <span className="mono">{r.MemberNo}</span> },
                { key: 'MemberName', label: 'Hội viên' },
                { key: 'PolicyCode', label: 'Chính sách' },
                { key: 'PolicyDiscountRate', label: '% CK', align: 'right', render: r => `${r.PolicyDiscountRate}%` },
                { key: 'AmountForDC', label: 'Doanh thu', align: 'right', render: r => fmtVnd(r.AmountForDC) },
                { key: 'PointChTotal', label: 'Tiền CK', align: 'right', render: r => <b>{fmtVnd(r.PointChTotal)}</b> }
              ]}
            />
          </div>
        </div>
        </>
      )}

      {tab === 'programs' && (
        <>
          <form className="card" onSubmit={createProgram}>
            <h2>Tạo Chương trình ưu đãi mới</h2>
            <div className="form-grid">
              <div className="field"><label>Mã chương trình *</label><input required value={progForm.ProgramCode} onChange={e => setProgForm({ ...progForm, ProgramCode: e.target.value })} placeholder="VD: SV-GOLD-2026" /></div>
              <div className="field"><label>Tên chương trình *</label><input required value={progForm.ProgramName} onChange={e => setProgForm({ ...progForm, ProgramName: e.target.value })} placeholder="VD: Ưu đãi bảo dưỡng Vàng" /></div>
              <div className="field"><label>Loại chương trình</label>
                <select value={progForm.ProgramType} onChange={e => setProgForm({ ...progForm, ProgramType: e.target.value, DealPointType: e.target.value })}>
                  <option value="SERVICE">SERVICE</option>
                  <option value="BIRTHDAY">BIRTHDAY</option>
                  <option value="PRPROGRAM">PRPROGRAM</option>
                  <option value="SALES">SALES</option>
                </select>
              </div>
              <div className="field"><label>Hạng thẻ áp dụng</label>
                <select value={progForm.CardType} onChange={e => setProgForm({ ...progForm, CardType: e.target.value })}>
                  <option value="PLATINUM">PLATINUM</option>
                  <option value="GOLD">GOLD</option>
                  <option value="SILVER">SILVER</option>
                </select>
              </div>
              <div className="field"><label>Điểm tặng</label><input type="number" value={progForm.Point} onChange={e => setProgForm({ ...progForm, Point: e.target.value })} /></div>
              <div className="field"><label>% Chiết khấu</label><input type="number" value={progForm.DiscountRate} onChange={e => setProgForm({ ...progForm, DiscountRate: e.target.value })} /></div>
              <div className="field"><label>Mô tả</label><input value={progForm.ProgramDesc} onChange={e => setProgForm({ ...progForm, ProgramDesc: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Tạo chương trình</button></div>
          </form>

          <div className="card">
            <h2>Danh sách Chương trình ưu đãi ({benefits.length})</h2>
            <DataTable
              rows={filterRows(benefits)}
              pageSize={8}
              onRowClick={r => setDrawerItem({ kind: 'program', data: r })}
              columns={[
                { key: 'ProgramCode', label: 'Mã CT', render: r => <b className="mono">{r.ProgramCode}</b> },
                { key: 'ProgramName', label: 'Tên chương trình' },
                { key: 'CardType', label: 'Hạng' },
                { key: 'ProgramType', label: 'Loại' },
                { key: 'Point', label: 'Điểm', align: 'right', render: r => fmtNum(r.Point) },
                { key: 'PointRatio', label: 'Tỷ lệ điểm', align: 'right' },
                { key: 'DiscountRate', label: '% CK', align: 'right', render: r => `${r.DiscountRate}%` },
                { key: 'FlagActive', label: 'Hiệu lực', render: r => <span className="badge ok">{r.FlagActive === '1' ? 'Đang bật' : 'Tắt'}</span> }
              ]}
              renderActions={r => (
                <button type="button" className="danger sm" onClick={() => deleteProgram(r.ProgramCode)}>Xóa</button>
              )}
            />
          </div>
        </>
      )}

      {tab === 'ranks' && (
        <>
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ margin: 0 }}>Động cơ Xét hạng Tự động</h2>
              <div className="provenance">Tính toán nâng/giữ/giáng hạng đồng loạt cho toàn bộ thẻ hội viên ACTIVE</div>
            </div>
            <button type="button" className="ok" onClick={async () => {
              try {
                const r = await apiPost('/api/v1/loyalty/rank-eval/run', {});
                setFlash({ ok: true, msg: r.message });
                await loadAllForTab('ranks');
              } catch (err) { setFlash({ ok: false, msg: err.message }); }
            }}>▶ Chạy Xét hạng Kỳ mới (Rank Eval)</button>
          </div>
          <div className="grid-2">
          <div className="card">
            <h2>Danh mục Hạng thẻ ({ranks.length})</h2>
            <DataTable
              rows={ranks}
              onRowClick={r => setDrawerItem({ kind: 'rank', data: r })}
              columns={[
                { key: 'CardType', label: 'Mã hạng', render: r => <b className="mono">{r.CardType}</b> },
                { key: 'CardTypeName', label: 'Tên hạng' },
                { key: 'FlagActive', label: 'Hiệu lực', render: r => <span className="badge ok">{r.FlagActive === '1' ? 'Đang áp dụng' : 'Tạm ngưng'}</span> }
              ]}
            />
            <h2 style={{ marginTop: 18 }}>Chính sách xét hạng ({rankPolicies.length})</h2>
            <DataTable
              rows={rankPolicies}
              onRowClick={r => setDrawerItem({ kind: 'rank', data: r })}
              columns={[
                { key: 'RankPolicyCode', label: 'Mã chính sách', render: r => <b className="mono">{r.RankPolicyCode}</b> },
                { key: 'CardType', label: 'Hạng' },
                { key: 'PointUpBegin', label: 'Điểm lên hạng', align: 'right' },
                { key: 'QtyVisitUpBegin', label: 'Lượt lên hạng', align: 'right' },
                { key: 'PointKeepBegin', label: 'Điểm giữ hạng', align: 'right' }
              ]}
            />
          </div>
          <div className="card">
            <h2>Điều kiện nâng hạng ({upgradeConds.length})</h2>
            <DataTable
              rows={upgradeConds}
              noRowDetail
              onRowClick={r => onNavigate && r.MemberNo ? onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo)}`) : setDrawerItem({ kind: 'rank', data: r })}
              columns={[
                { key: 'MemberNo', label: 'Mã HV', render: r => <b className="mono">{r.MemberNo}</b> },
                { key: 'CardType', label: 'Hạng hiện tại' },
                { key: 'PointAvail', label: 'Điểm hiện có', align: 'right' },
                { key: 'MaxPointsInThePeriod', label: 'Mục tiêu điểm', align: 'right' },
                { key: 'QtyVisitAvail', label: 'Lượt DV', align: 'right' },
                { key: 'MaxServicesInThePeriod', label: 'Mục tiêu lượt', align: 'right' }
              ]}
            />
            <h2 style={{ marginTop: 18 }}>Dự báo hạng kỳ tới ({rankExpects.length})</h2>
            <DataTable
              rows={rankExpects}
              noRowDetail
              onRowClick={r => onNavigate && r.MemberNo ? onNavigate(`/loyalty/members/${encodeURIComponent(r.MemberNo)}`) : setDrawerItem({ kind: 'rank', data: r })}
              columns={[
                { key: 'MemberNo', label: 'Mã HV', render: r => <b className="mono">{r.MemberNo}</b> },
                { key: 'CardType', label: 'Hạng hiện tại' },
                { key: 'CardTypeUseExpect', label: 'Dự kiến' },
                { key: 'RankActionType', label: 'Biến động', render: r => <span className={`badge ${r.RankActionType === 'UP' ? 'ok' : r.RankActionType === 'KEEP' ? 'info' : 'warn'}`}>{r.RankActionType}</span> },
                { key: 'PointCardRank', label: 'Điểm kỳ', align: 'right' }
              ]}
            />
          </div>
        </div>
        </>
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

      {pointModalCard && (
        <ModalBackdrop className="modal-bg" onClose={() => setPointModalCard(null)} ariaLabel={`Cộng điểm thẻ ${pointModalCard.CardNo}`}>
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3>Cộng điểm thẻ {pointModalCard.CardNo}</h3>
              <button type="button" className="ghost sm" onClick={() => setPointModalCard(null)}>Đóng</button>
            </div>
            <form className="modal-body" onSubmit={submitAddPoints}>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Hội viên: {pointModalCard.CustomerName} ({pointModalCard.MemberNo})</label>
                <div className="provenance">Điểm khả dụng hiện tại: {fmtNum(pointModalCard.PointAvail ?? pointModalCard.PointsInThePeriod)} điểm</div>
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Số điểm cộng thêm</label>
                <input type="number" required value={addPts} onChange={e => setAddPts(e.target.value)} />
              </div>
              <button type="submit">Xác nhận cộng điểm</button>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {redeemModalCard && (
        <ModalBackdrop className="modal-bg" onClose={() => setRedeemModalCard(null)} ariaLabel={`Tiêu điểm thẻ ${redeemModalCard.CardNo}`}>
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3>Tiêu điểm thẻ {redeemModalCard.CardNo}</h3>
              <button type="button" className="ghost sm" onClick={() => setRedeemModalCard(null)}>Đóng</button>
            </div>
            <form className="modal-body" onSubmit={submitRedeemPoints}>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Hội viên: {redeemModalCard.CustomerName} ({redeemModalCard.MemberNo})</label>
                <div className="provenance">Điểm khả dụng hiện tại: <b>{fmtNum(redeemModalCard.PointAvail ?? redeemModalCard.PointsInThePeriod)}</b> điểm</div>
              </div>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Số điểm muốn tiêu *</label>
                <input type="number" min="1" required value={redeemPts} onChange={e => setRedeemPts(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Mã chứng từ / Lý do quy đổi</label>
                <input value={redeemRef} onChange={e => setRedeemRef(e.target.value)} placeholder="VD: Đổi voucher bảo dưỡng / RO-..." />
              </div>
              <button type="submit">Xác nhận tiêu điểm</button>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {renderDrawer()}
    </div>
  );
}
