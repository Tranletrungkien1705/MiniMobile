/**
 * @fileoverview Màn hình Quản lý Thẻ hội viên, Điểm thưởng, Chương trình ưu đãi và Nâng hạng (Crd_Card / Mst_Program).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiPost, apiPut, callGateway, fmtNum, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import PickerModal from '../components/PickerModal';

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
 * @param {object} props
 * @param {object} props.pickers Danh mục chọn nhanh khách hàng, hạng thẻ, đại lý
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
export default function LoyaltyPage({ pickers, globalSearch, activeTab, onTabChange }) {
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

  const [cardForm, setCardForm] = useState(EMPTY_CARD);
  const [progForm, setProgForm] = useState(EMPTY_PROG);
  const [memberFilter, setMemberFilter] = useState('');
  const [pickerType, setPickerType] = useState('');
  const [pointModalCard, setPointModalCard] = useState(null);
  const [addPts, setAddPts] = useState(200);
  const [flash, setFlash] = useState(null);

  const range = { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 };

  const loadAllForTab = async (activeTab) => {
    try {
      if (activeTab === 'cards') {
        const r = await callGateway('/api/HTCReport/GetMembershipCards', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setCards(r.MembershipCards?.Items || []);
      } else if (activeTab === 'points') {
        const [p1, p2] = await Promise.all([
          callGateway('/api/HTCReport/GetPointsHistory', range),
          callGateway('/api/HTCReport/GetExpirationPoints', range)
        ]);
        setPoints(p1.PointsHistory?.Items || []);
        setExpPoints(p2.ExpirationPoints?.Items || []);
      } else if (activeTab === 'benefits-used') {
        const [u1, u2] = await Promise.all([
          callGateway('/api/HTCReport/GetUsedBenefitsHistory', range),
          callGateway('/api/HTCReport/GetMemberDiscountTransactions', { ...range, MemberNo: memberFilter })
        ]);
        setUsedBenefits(u1.UsedBenefitsHistory?.Items || []);
        setDiscounts(u2.MemberDiscountTransactions?.Items || []);
      } else if (activeTab === 'programs') {
        const r = await callGateway('/api/HTCReport/GetBenefits', range);
        setBenefits(r.Benefits?.Items || []);
      } else if (activeTab === 'ranks') {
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
      await apiPut(`/api/ops/cards/${encodeURIComponent(pointModalCard.CardNo)}/add-points`, {
        Points: Number(addPts || 0),
        DealPointType: 'SERVICE',
        AmountRef: Number(addPts || 0) * 10000
      });
      setFlash({ ok: true, msg: `Đã cộng ${addPts} điểm vào thẻ ${pointModalCard.CardNo}` });
      setPointModalCard(null);
      await loadAllForTab('cards');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const deleteCard = async (cardNo) => {
    try {
      await apiDelete(`/api/ops/cards/${encodeURIComponent(cardNo)}`);
      setFlash({ ok: true, msg: `Đã xóa thẻ ${cardNo}` });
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
          { key: 'ModelCode', label: 'Model' },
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
        title: 'Chọn Hạng thẻ hội viên (Mst_CardType)',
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Thẻ hội viên, Điểm &amp; Chương trình ưu đãi — port 1:1 HTCReportController.cs — Crd_Card / Mst_Program</h1>
          <div className="provenance">GetMembershipCards (39 cột) · GetPointsHistory · GetExpirationPoints · GetBenefits · GetUpgradeCardConditions · GetCardRankExpect</div>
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
          { k: 'cards', l: '1. Thẻ hội viên (Crd_Card)' },
          { k: 'points', l: '2. Lịch sử điểm & Sắp hết hạn' },
          { k: 'benefits-used', l: '3. Ưu đãi đã dùng & Chiết khấu' },
          { k: 'programs', l: '4. Chương trình ưu đãi (Mst_Program)' },
          { k: 'ranks', l: '5. Hạng thẻ, Nâng hạng & Dự báo' }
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
              <span>Phát hành Thẻ hội viên mới (Crd_Card)</span>
              <button type="button" className="secondary sm" onClick={() => setPickerType('customer')}>🔍 Chọn Khách hàng có sẵn</button>
            </h2>
            <div className="form-grid">
              <div className="field"><label>Tên hội viên *</label><input required value={cardForm.CustomerName} onChange={e => setCardForm({ ...cardForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>SĐT</label><input value={cardForm.CustomerMobile} onChange={e => setCardForm({ ...cardForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Biển số xe</label><input value={cardForm.PlateNo} onChange={e => setCardForm({ ...cardForm, PlateNo: e.target.value })} /></div>
              <div className="field">
                <label>Hạng thẻ (CardType)</label>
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
            <h2>Danh sách Thẻ hội viên — GetMembershipCards ({cards.length} thẻ)</h2>
            <DataTable
              rows={filterRows(cards)}
              pageSize={8}
              columns={[
                { key: 'MemberNo', label: 'Mã HV', render: r => <b>{r.MemberNo}</b> },
                { key: 'CardNo', label: 'Số thẻ' },
                { key: 'CardType', label: 'Hạng', render: r => <span className="badge info">{r.CardTypeName || r.CardType}</span> },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'CustomerMobile', label: 'SĐT' },
                { key: 'PlateNo', label: 'Biển số' },
                { key: 'PointsInThePeriod', label: 'Điểm trong kỳ', render: r => <b>{fmtNum(r.PointsInThePeriod)}</b> },
                { key: 'Balance', label: 'Số dư', render: r => fmtVnd(r.Balance) },
                { key: 'DealerCode', label: 'Đại lý' },
                { key: 'CardStatus', label: 'Trạng thái', render: r => <span className="badge ok">{r.CardStatus}</span> }
              ]}
              renderActions={r => (
                <div className="toolbar-group">
                  <button type="button" className="secondary sm" onClick={() => setPointModalCard(r)}>+ Cộng điểm</button>
                  <button type="button" className="danger sm" onClick={() => deleteCard(r.CardNo)}>Xóa</button>
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'points' && (
        <div className="grid-2">
          <div className="card">
            <h2>Lịch sử biến động điểm — GetPointsHistory ({points.length})</h2>
            <DataTable
              rows={filterRows(points)}
              pageSize={6}
              columns={[
                { key: 'AutoId', label: 'Mã GD' },
                { key: 'RefCode', label: 'Tham chiếu' },
                { key: 'DealPointType', label: 'Loại' },
                { key: 'CardNo', label: 'Số thẻ' },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'PointChTotal', label: 'Điểm +/-', render: r => <b>{fmtNum(r.PointChTotal)}</b> },
                { key: 'AmountChTotal', label: 'Tiền +/-', render: r => fmtVnd(r.AmountChTotal) }
              ]}
            />
          </div>
          <div className="card">
            <h2>Điểm sắp hết hạn — GetExpirationPoints ({expPoints.length})</h2>
            <DataTable
              rows={filterRows(expPoints)}
              pageSize={6}
              columns={[
                { key: 'MemberNo', label: 'Mã HV' },
                { key: 'CardNo', label: 'Số thẻ' },
                { key: 'CardTypeName', label: 'Hạng' },
                { key: 'PointAvail', label: 'Điểm khả dụng', render: r => <b>{fmtNum(r.PointAvail)}</b> },
                { key: 'PointTotal', label: 'Tổng điểm', render: r => fmtNum(r.PointTotal) },
                { key: 'AmountChTotal', label: 'Quy đổi tiền', render: r => fmtVnd(r.AmountChTotal) }
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'benefits-used' && (
        <div className="grid-2">
          <div className="card">
            <h2>Lịch sử sử dụng ưu đãi — GetUsedBenefitsHistory ({usedBenefits.length})</h2>
            <DataTable
              rows={filterRows(usedBenefits)}
              pageSize={6}
              columns={[
                { key: 'AutoId', label: 'Mã GD' },
                { key: 'PrProgramCode', label: 'Mã CT' },
                { key: 'PrProgramName', label: 'Tên chương trình' },
                { key: 'CustomerName', label: 'Khách hàng' },
                { key: 'QtyPrUsed', label: 'Đã dùng' },
                { key: 'UsePrmDTime', label: 'Thời điểm' }
              ]}
            />
          </div>
          <div className="card">
            <h2>
              <span>Giao dịch chiết khấu — GetMemberDiscountTransactions ({discounts.length})</span>
              <div className="toolbar-group">
                <input placeholder="Lọc MemberNo..." value={memberFilter} onChange={e => setMemberFilter(e.target.value)} style={{ width: 150 }} />
                <button type="button" className="ghost sm" onClick={() => loadAllForTab('benefits-used')}>Lọc</button>
              </div>
            </h2>
            <DataTable
              rows={filterRows(discounts)}
              pageSize={6}
              columns={[
                { key: 'AutoId', label: 'Mã GD' },
                { key: 'MemberNo', label: 'Mã HV' },
                { key: 'MemberName', label: 'Hội viên' },
                { key: 'PolicyCode', label: 'Chính sách' },
                { key: 'PolicyDiscountRate', label: '% CK', render: r => `${r.PolicyDiscountRate}%` },
                { key: 'AmountForDC', label: 'Doanh thu', render: r => fmtVnd(r.AmountForDC) },
                { key: 'PointChTotal', label: 'Tiền CK', render: r => <b>{fmtVnd(r.PointChTotal)}</b> }
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'programs' && (
        <>
          <form className="card" onSubmit={createProgram}>
            <h2>Tạo Chương trình ưu đãi mới (Mst_Program)</h2>
            <div className="form-grid">
              <div className="field"><label>Mã chương trình *</label><input required value={progForm.ProgramCode} onChange={e => setProgForm({ ...progForm, ProgramCode: e.target.value })} placeholder="VD: SV-GOLD-2026" /></div>
              <div className="field"><label>Tên chương trình *</label><input required value={progForm.ProgramName} onChange={e => setProgForm({ ...progForm, ProgramName: e.target.value })} placeholder="VD: Ưu đãi bảo dưỡng Vàng" /></div>
              <div className="field"><label>Loại CT</label>
                <select value={progForm.ProgramType} onChange={e => setProgForm({ ...progForm, ProgramType: e.target.value, DealPointType: e.target.value })}>
                  <option value="SERVICE">SERVICE</option>
                  <option value="BIRTHDAY">BIRTHDAY</option>
                  <option value="PRPROGRAM">PRPROGRAM</option>
                  <option value="SALES">SALES</option>
                </select>
              </div>
              <div className="field"><label>Hạng thẻ</label>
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
            <h2>Chính sách ưu đãi — GetBenefits ({benefits.length})</h2>
            <DataTable
              rows={filterRows(benefits)}
              pageSize={8}
              columns={[
                { key: 'ProgramCode', label: 'Mã CT', render: r => <b>{r.ProgramCode}</b> },
                { key: 'ProgramName', label: 'Tên chương trình' },
                { key: 'CardType', label: 'Hạng' },
                { key: 'ProgramType', label: 'Loại' },
                { key: 'Point', label: 'Điểm', render: r => fmtNum(r.Point) },
                { key: 'PointRatio', label: 'Tỷ lệ điểm' },
                { key: 'DiscountRate', label: '% CK', render: r => `${r.DiscountRate}%` },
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
        <div className="grid-2">
          <div className="card">
            <h2>Danh mục Hạng thẻ — GetMembershipRanks ({ranks.length})</h2>
            <DataTable rows={ranks} pageSize={5} columns={[
              { key: 'CardType', label: 'Mã hạng' },
              { key: 'CardTypeName', label: 'Tên hạng' },
              { key: 'FlagActive', label: 'Hiệu lực' }
            ]} />
            <h2 style={{ marginTop: 16 }}>Chính sách xét hạng — GetMstRankPolicy ({rankPolicies.length})</h2>
            <DataTable rows={rankPolicies} pageSize={5} columns={[
              { key: 'RankPolicyCode', label: 'Mã chính sách' },
              { key: 'CardType', label: 'Hạng' },
              { key: 'PointUpBegin', label: 'Điểm lên hạng' },
              { key: 'QtyVisitUpBegin', label: 'Lượt lên hạng' },
              { key: 'PointKeepBegin', label: 'Điểm giữ hạng' }
            ]} />
          </div>
          <div className="card">
            <h2>Điều kiện nâng hạng — GetUpgradeCardConditions ({upgradeConds.length})</h2>
            <DataTable rows={upgradeConds} pageSize={5} columns={[
              { key: 'MemberNo', label: 'Mã HV' },
              { key: 'CardType', label: 'Hạng hiện tại' },
              { key: 'PointAvail', label: 'Điểm hiện có' },
              { key: 'MaxPointsInThePeriod', label: 'Mục tiêu điểm' },
              { key: 'QtyVisitAvail', label: 'Lượt DV' },
              { key: 'MaxServicesInThePeriod', label: 'Mục tiêu lượt' }
            ]} />
            <h2 style={{ marginTop: 16 }}>Dự báo hạng kỳ tới — GetCardRankExpect ({rankExpects.length})</h2>
            <DataTable rows={rankExpects} pageSize={5} columns={[
              { key: 'MemberNo', label: 'Mã HV' },
              { key: 'CardType', label: 'Hạng hiện tại' },
              { key: 'CardTypeUseExpect', label: 'Dự kiến' },
              { key: 'RankActionType', label: 'Biến động', render: r => <span className={`badge ${r.RankActionType === 'UP' ? 'ok' : r.RankActionType === 'KEEP' ? 'info' : 'warn'}`}>{r.RankActionType}</span> },
              { key: 'PointCardRank', label: 'Điểm kỳ' }
            ]} />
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

      {pointModalCard && (
        <div className="modal-bg" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && setPointModalCard(null)}>
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3>Cộng điểm thẻ {pointModalCard.CardNo}</h3>
              <button type="button" className="ghost sm" onClick={() => setPointModalCard(null)}>Đóng</button>
            </div>
            <form className="modal-body" onSubmit={submitAddPoints}>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Hội viên: {pointModalCard.CustomerName} ({pointModalCard.MemberNo})</label>
                <div className="provenance">Điểm trong kỳ hiện tại: {fmtNum(pointModalCard.PointsInThePeriod)}</div>
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Số điểm cộng thêm</label>
                <input type="number" required value={addPts} onChange={e => setAddPts(e.target.value)} />
              </div>
              <button type="submit">Xác nhận cộng điểm</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
