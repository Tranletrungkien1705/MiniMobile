/**
 * @fileoverview Màn hình Quản lý & Phê duyệt Đăng ký Hội viên HyundaiMe.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, callGateway, exportTable, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { Icon } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';
import { VinaConsentCheckbox, submitVinaConsent } from '../vinacore-ui/components/VinaConsentCheckbox.jsx';
import { useVinaPageExport } from '../vinacore-ui/index.js';

const MEMBER_STEPS = ['Chờ duyệt', 'Đã duyệt', 'Hoàn tất', 'Đã chuyển DMS'];

function getMemberStepIdx(reg) {
  if (!reg) return 0;
  if (reg.FlagIsSyncDMS === '1') return 3;
  if (reg.ReqMemberRegisterStatus === 'CANCEL' || reg.ReqMemberRegisterStatus === 'REJECT') return 2;
  if (reg.ReqMemberRegisterStatus === 'FINISH') return 2;
  if (reg.ReqMemberRegisterStatus === 'APPROVE') return 1;
  return 0;
}

const INITIAL_REG = {
  ReqMemberRegisterCodeSys: '',
  ReqMemberRegisterCodeOS: '',
  DLCodeRegis: 'HTC.HN01',
  CustomerName: '',
  CustomerPhoneNo: '',
  CustomerDateOfBirth: '1993-05-19',
  GenderCode: 'M',
  GenderName: 'Nam',
  CustomerIDNo: '',
  CustomerEmail: '',
  CustomerAddress: '',
  ProvinceCode: '01',
  ProvinceName: 'Hà Nội',
  DistrictCode: '005',
  DistrictName: 'Quận Cầu Giấy',
  CarNo: '',
  VIN: '',
  TradeMarkName: 'HYUNDAI',
  ModelName: 'Hyundai Accent 2026',
  MemberNoIntro: '',
  Remark: ''
};

/**
 * Thành phần quản lý và phê duyệt hồ sơ đăng ký hội viên HyundaiMe.
 * @param {object} props
 * @param {object} props.pickers Danh mục dữ liệu chọn nhanh đại lý, dòng xe, hội viên giới thiệu
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ thanh tìm kiếm chung
 * @returns {JSX.Element}
 */
export default function MembershipRegisterPage({ pickers, globalSearch, onNavigate }) {
  const [form, setForm] = useState(INITIAL_REG);
  const [idFiles, setIdFiles] = useState([]);
  const [vehFiles, setVehFiles] = useState([]);
  const [othFiles, setOthFiles] = useState([]);

  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [pickerType, setPickerType] = useState('');
  const [detailData, setDetailData] = useState(null);
  const [consentTier1, setConsentTier1] = useState(false);
  const [consentTier2, setConsentTier2] = useState(true);
  const [consentErr, setConsentErr] = useState(false);

  const loadList = async () => {
    try {
      const term = q.trim() || globalSearch.trim();
      const res = await apiGet(`/api/Membership/ReqMemberRegister?q=${encodeURIComponent(term)}&status=${encodeURIComponent(statusFilter)}`);
      setItems(res.items || []);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadList(); }, [statusFilter, globalSearch]);

  useVinaPageExport({
    title: 'Duyệt Đăng ký Hội viên Hyundai Me',
    onExportExcel: () => exportTable('xlsx', {
      title: 'Danh sách Hồ sơ Đăng ký Hội viên',
      subtitle: `Tổng ${items.length} hồ sơ`,
      fileName: 'duyet-dang-ky-hoi-vien',
      columns: [
        { key: 'ReqMemberRegisterCodeSys', label: 'Mã hồ sơ' },
        { key: 'ReqMemberRegisterStatus', label: 'Trạng thái' },
        { key: 'SyncStatus', label: 'Đồng bộ DMS' },
        { key: 'CustomerName', label: 'Khách hàng' },
        { key: 'CustomerPhoneNo', label: 'SĐT' },
        { key: 'CarNo', label: 'Biển số' },
        { key: 'VIN', label: 'Số khung VIN' },
        { key: 'ModelName', label: 'Dòng xe' },
        { key: 'DLCodeRegis', label: 'Đại lý' }
      ],
      rows: items.map(r => ({
        ...r,
        SyncStatus: r.FlagIsSyncDMS === '1' ? `Đã sync${r.MemberNo ? ` (${r.MemberNo})` : ''}` : 'Chưa sync'
      }))
    }),
    onExportPdf: () => exportTable('pdf', {
      title: 'DANH SÁCH HỒ SƠ ĐĂNG KÝ HỘI VIÊN',
      subtitle: `Tổng ${items.length} hồ sơ`,
      fileName: 'duyet-dang-ky-hoi-vien',
      columns: [
        { key: 'ReqMemberRegisterCodeSys', label: 'Mã hồ sơ' },
        { key: 'ReqMemberRegisterStatus', label: 'Trạng thái' },
        { key: 'CustomerName', label: 'Khách hàng' },
        { key: 'CustomerPhoneNo', label: 'SĐT' },
        { key: 'CarNo', label: 'Biển số' },
        { key: 'ModelName', label: 'Dòng xe' },
        { key: 'DLCodeRegis', label: 'Đại lý' }
      ],
      rows: items
    })
  }, [items]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.ReqMemberRegisterCodeSys && !consentTier1) {
      setConsentErr(true);
      setFlash({ ok: false, msg: 'Bạn cần tích xác nhận đồng ý Mức 1 (NĐ 13/2023/NĐ-CP) trước khi đăng ký hội viên.' });
      return;
    }
    setBusy(true);
    setFlash(null);
    try {
      const payload = {
        Req_MemberRegister: form,
        Lst_Req_MemberRegisterIDAttachFile: idFiles.filter(f => f.FileName || f.FilePath).map((f, i) => ({ ...f, Idx: i + 1 })),
        Lst_Req_MemberRegisterVehicleAttachFile: vehFiles.filter(f => f.FileName || f.FilePath).map((f, i) => ({ ...f, Idx: i + 1 })),
        Lst_Req_MemberRegisterAttachFile: othFiles.filter(f => f.FileName || f.FilePath).map((f, i) => ({ ...f, Idx: i + 1 }))
      };
      const res = await callGateway('/api/Membership/ReqMemberRegisterSave', payload);
      if (res.Message !== '0') throw new Error(stripHtmlErr(res.Message));
      const codeSys = res.Req_MemberRegister?.ReqMemberRegisterCodeSys;
      if (consentTier1) {
        const consentEmail = (form.CustomerEmail || '').trim() || `${(form.CustomerPhoneNo || codeSys || 'member').replace(/\s+/g, '')}@hyundaime.vn`;
        await submitVinaConsent('', {
          userId: codeSys || form.CustomerPhoneNo,
          email: consentEmail,
          fullName: form.CustomerName || 'Hội viên Hyundai Me',
          phone: form.CustomerPhoneNo || null,
          role: 'Member',
          systemCode: 'MiniMobile',
          consentProfileAndLogin: consentTier1,
          consentPreferencesAndAiHistory: consentTier2
        }).catch(() => {});
      }
      setFlash({ ok: true, msg: `Đã lưu đăng ký hội viên ${codeSys}` });
      setForm(INITIAL_REG);
      await loadList();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (rowOrCode) => {
    const codeSys = typeof rowOrCode === 'string' ? rowOrCode : rowOrCode?.ReqMemberRegisterCodeSys;
    if (typeof rowOrCode === 'object' && rowOrCode) {
      setDetailData({ Req_MemberRegister: rowOrCode });
    }
    try {
      const res = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`);
      setDetailData(res);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const updStatus = async (codeSys, status) => {
    setActionBusy(true);
    try {
      const res = await callGateway('/api/Membership/ReqMemberRegisterUpdStatus', {
        Req_MemberRegister: { ReqMemberRegisterCodeSys: codeSys, ReqMemberRegisterStatus: status }
      });
      if (!res?.Success) throw new Error(res?.Message || 'Cập nhật thất bại');
      const desc = res?.Data?.RT_Req_MemberRegister_HyundaiMe?.message || status;
      setFlash({ ok: true, msg: `Hồ sơ ${codeSys} → ${status} (${desc})` });
      await loadList();
      if (detailData?.Req_MemberRegister?.ReqMemberRegisterCodeSys === codeSys) {
        await openDetail(codeSys);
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
      const res = await apiPost(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}/sync-dms`, {});
      const cardInfo = res?.card?.CardNo ? ` · Thẻ ${res.card.CardNo} (${res.card.MemberNo})` : '';
      setFlash({ ok: true, msg: `Đã cấp thẻ và đánh dấu chuyển DMS cho hồ sơ ${codeSys}${cardInfo}` });
      await loadList();
      if (detailData?.Req_MemberRegister?.ReqMemberRegisterCodeSys === codeSys) {
        await openDetail(codeSys);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const removeReg = async (codeSys) => {
    setActionBusy(true);
    try {
      await apiDelete(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`);
      setFlash({ ok: true, msg: `Đã xóa yêu cầu ${codeSys}` });
      if (detailData?.Req_MemberRegister?.ReqMemberRegisterCodeSys === codeSys) {
        setDetailData(null);
      }
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const editFromRow = async (codeSys) => {
    setDetailData(null);
    try {
      const res = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`);
      const r = res.Req_MemberRegister;
      if (!r) return;
      setForm({
        ReqMemberRegisterCodeSys: r.ReqMemberRegisterCodeSys || '',
        ReqMemberRegisterCodeOS: r.ReqMemberRegisterCodeOS || '',
        DLCodeRegis: r.DLCodeRegis || 'HTC.HN01',
        CustomerName: r.CustomerName || '',
        CustomerPhoneNo: r.CustomerPhoneNo || '',
        CustomerDateOfBirth: r.CustomerDateOfBirth || '',
        GenderCode: r.GenderCode || 'M',
        GenderName: r.GenderName || 'Nam',
        CustomerIDNo: r.CustomerIDNo || '',
        CustomerEmail: r.CustomerEmail || '',
        CustomerAddress: r.CustomerAddress || '',
        ProvinceCode: r.ProvinceCode || '',
        ProvinceName: r.ProvinceName || '',
        DistrictCode: r.DistrictCode || '',
        DistrictName: r.DistrictName || '',
        CarNo: r.CarNo || '',
        VIN: r.VIN || '',
        TradeMarkName: r.TradeMarkName || 'HYUNDAI',
        ModelName: r.ModelName || '',
        MemberNoIntro: r.MemberNoIntro || '',
        Remark: r.Remark || ''
      });
      setIdFiles(res.Lst_Req_MemberRegisterIDAttachFile?.length ? res.Lst_Req_MemberRegisterIDAttachFile : []);
      setVehFiles(res.Lst_Req_MemberRegisterVehicleAttachFile?.length ? res.Lst_Req_MemberRegisterVehicleAttachFile : []);
      setOthFiles(res.Lst_Req_MemberRegisterAttachFile?.length ? res.Lst_Req_MemberRegisterAttachFile : []);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const renderAttachEditor = (title, list, setList, defaultPrefix) => (
    <div className="subgrid-card">
      <div className="toolbar" style={{ marginBottom: 8 }}>
        <b style={{ color: 'var(--brand)', fontSize: 13 }}>{title} ({list.length})</b>
        <button
          type="button"
          className="ghost sm"
          onClick={() => setList([...list, { FileType: 'IMAGE', FileName: `${defaultPrefix}_${list.length + 1}.jpg`, FilePath: `/uploads/${defaultPrefix}_${list.length + 1}.jpg` }])}
        >
          + Thêm tệp
        </button>
      </div>
      {list.length === 0 ? (
        <div style={{ color: 'var(--muted)', fontSize: 12 }}>Chưa có tệp đính kèm.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Loại tệp</th><th>Tên tệp</th><th>Đường dẫn</th><th>Xóa</th></tr></thead>
            <tbody>
              {list.map((f, idx) => (
                <tr key={idx}>
                  <td>{idx + 1}</td>
                  <td>
                    <select value={f.FileType || 'IMAGE'} onChange={e => {
                      const next = [...list]; next[idx] = { ...next[idx], FileType: e.target.value }; setList(next);
                    }}>
                      <option value="IMAGE">IMAGE</option>
                      <option value="PDF">PDF</option>
                      <option value="DOC">DOC</option>
                    </select>
                  </td>
                  <td>
                    <input value={f.FileName || ''} onChange={e => {
                      const next = [...list]; next[idx] = { ...next[idx], FileName: e.target.value }; setList(next);
                    }} />
                  </td>
                  <td>
                    <input value={f.FilePath || ''} onChange={e => {
                      const next = [...list]; next[idx] = { ...next[idx], FilePath: e.target.value }; setList(next);
                    }} />
                  </td>
                  <td>
                    <button type="button" className="danger sm" onClick={() => setList(list.filter((_, i) => i !== idx))}>Xóa</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const pickerConfig = useMemo(() => {
    if (pickerType === 'dealer') {
      return {
        title: 'Chọn Đại lý đăng ký',
        rows: pickers?.dealers || [],
        columns: [
          { key: 'DealerCode', label: 'Mã đại lý' },
          { key: 'DealerName', label: 'Tên đại lý' },
          { key: 'ProvinceName', label: 'Tỉnh/TP' }
        ],
        onPick: (r) => setForm(f => ({ ...f, DLCodeRegis: r.DealerCode, ProvinceName: r.ProvinceName || f.ProvinceName }))
      };
    }
    if (pickerType === 'model') {
      return {
        title: 'Chọn Dòng xe Hyundai',
        rows: pickers?.models || [],
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'ModelName', label: 'Tên dòng xe' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        onPick: (r) => setForm(f => ({ ...f, ModelName: r.ModelName }))
      };
    }
    if (pickerType === 'intro') {
      return {
        title: 'Chọn Hội viên giới thiệu',
        rows: (pickers?.customers || []).filter(c => c.MemberNo),
        columns: [
          { key: 'MemberNo', label: 'Mã hội viên' },
          { key: 'CustomerName', label: 'Tên hội viên' },
          { key: 'CardNo', label: 'Số thẻ' },
          { key: 'CardType', label: 'Hạng' }
        ],
        onPick: (r) => setForm(f => ({ ...f, MemberNoIntro: r.MemberNo }))
      };
    }
    return null;
  }, [pickerType, pickers]);

  const statusBadge = (st) => {
    const map = { APPROVE: 'info', FINISH: 'ok', PENDING: 'warn', CANCEL: 'err', REJECT: 'err' };
    return <span className={`badge ${map[st] || 'neutral'}`}>{st}</span>;
  };

  const reg = detailData?.Req_MemberRegister || null;
  const regStatus = reg?.ReqMemberRegisterStatus || 'PENDING';
  const regSynced = reg?.FlagIsSyncDMS === '1';
  const dealerInfo = (pickers?.dealers || []).find(d => d.DealerCode === reg?.DLCodeRegis);

  const attachGroups = detailData ? [
    { label: 'CCCD/CMND', list: detailData.Lst_Req_MemberRegisterIDAttachFile || [] },
    { label: 'Giấy tờ xe', list: detailData.Lst_Req_MemberRegisterVehicleAttachFile || [] },
    { label: 'Tệp đính kèm khác', list: detailData.Lst_Req_MemberRegisterAttachFile || [] }
  ] : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Quản lý &amp; Phê duyệt Đăng ký Hội viên</h1>
          <div className="provenance">Tiếp nhận hồ sơ đăng ký Hyundai Me · Thẩm định giấy tờ · Phê duyệt &amp; Đồng bộ sang hệ thống DMS</div>
        </div>
      </div>

      {flash && (
        <div className={`flash ${flash.ok ? 'ok' : 'err'}`}>
          <span>{flash.msg}</span>
          <button type="button" className="ghost sm" onClick={() => setFlash(null)}>×</button>
        </div>
      )}

      <form className="card" id="mem-form" onSubmit={handleSave}>
        <h2>
          <span>{form.ReqMemberRegisterCodeSys ? `Cập nhật hồ sơ ${form.ReqMemberRegisterCodeSys}` : '1. Tạo hồ sơ đăng ký hội viên mới'}</span>
          {form.ReqMemberRegisterCodeSys && (
            <button type="button" className="ghost sm" onClick={() => setForm(INITIAL_REG)}>+ Tạo hồ sơ mới</button>
          )}
        </h2>
        <div className="form-grid">
          <div className="field">
            <label>Tên khách hàng *</label>
            <input required value={form.CustomerName} onChange={e => setForm({ ...form, CustomerName: e.target.value })} placeholder="VD: Vũ Minh Quang" />
          </div>
          <div className="field">
            <label>Số điện thoại *</label>
            <input required value={form.CustomerPhoneNo} onChange={e => setForm({ ...form, CustomerPhoneNo: e.target.value })} placeholder="VD: 0977665544" />
          </div>
          <div className="field">
            <label>Ngày sinh</label>
            <input value={form.CustomerDateOfBirth} onChange={e => setForm({ ...form, CustomerDateOfBirth: e.target.value })} />
          </div>
          <div className="field">
            <label>Giới tính</label>
            <select value={form.GenderCode} onChange={e => {
              const code = e.target.value;
              setForm({ ...form, GenderCode: code, GenderName: code === 'F' ? 'Nữ' : code === 'M' ? 'Nam' : 'Khác' });
            }}>
              <option value="M">Nam</option>
              <option value="F">Nữ</option>
              <option value="O">Khác</option>
            </select>
          </div>
          <div className="field">
            <label>Số CCCD/MST</label>
            <input value={form.CustomerIDNo} onChange={e => setForm({ ...form, CustomerIDNo: e.target.value })} placeholder="001093001122" />
          </div>
          <div className="field">
            <label>Email</label>
            <input value={form.CustomerEmail} onChange={e => setForm({ ...form, CustomerEmail: e.target.value })} placeholder="email@example.com" />
          </div>
          <div className="field">
            <label>Địa chỉ</label>
            <input value={form.CustomerAddress} onChange={e => setForm({ ...form, CustomerAddress: e.target.value })} />
          </div>
          <div className="field">
            <label>Tỉnh/TP</label>
            <input value={form.ProvinceName} onChange={e => setForm({ ...form, ProvinceName: e.target.value })} />
          </div>
          <div className="field">
            <label>Quận/Huyện</label>
            <input value={form.DistrictName} onChange={e => setForm({ ...form, DistrictName: e.target.value })} />
          </div>
          <div className="field">
            <label>Đại lý đăng ký</label>
            <div className="field-row">
              <input value={form.DLCodeRegis} onChange={e => setForm({ ...form, DLCodeRegis: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Biển số xe</label>
            <input value={form.CarNo} onChange={e => setForm({ ...form, CarNo: e.target.value })} placeholder="VD: 30M-112.23" />
          </div>
          <div className="field">
            <label>Số khung (VIN)</label>
            <input value={form.VIN} onChange={e => setForm({ ...form, VIN: e.target.value })} placeholder="RLUA241BBN0009911" />
          </div>
          <div className="field">
            <label>Dòng xe</label>
            <div className="field-row">
              <input value={form.ModelName} onChange={e => setForm({ ...form, ModelName: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Hiệu xe</label>
            <input value={form.TradeMarkName} onChange={e => setForm({ ...form, TradeMarkName: e.target.value })} />
          </div>
          <div className="field">
            <label>Hội viên giới thiệu</label>
            <div className="field-row">
              <input value={form.MemberNoIntro} onChange={e => setForm({ ...form, MemberNoIntro: e.target.value })} placeholder="MEM20260001" />
              <button type="button" className="ghost sm" onClick={() => setPickerType('intro')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Ghi chú</label>
            <input value={form.Remark} onChange={e => setForm({ ...form, Remark: e.target.value })} />
          </div>
        </div>

        {renderAttachEditor('Giấy tờ tùy thân (CCCD/CMND)', idFiles, setIdFiles, 'cccd')}
        {renderAttachEditor('Giấy tờ xe (Đăng ký xe)', vehFiles, setVehFiles, 'dangkyxe')}
        {renderAttachEditor('Tài liệu bổ sung khác', othFiles, setOthFiles, 'khac')}

        <div style={{ marginTop: 12 }}>
          <VinaConsentCheckbox
            consentProfileAndLogin={consentTier1}
            consentPreferencesAndAiHistory={consentTier2}
            onChangeTier1={(v) => { setConsentTier1(v); if (v) setConsentErr(false); }}
            onChangeTier2={setConsentTier2}
            showError={consentErr}
            disabled={busy}
          />
        </div>

        <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
          <button type="submit" disabled={busy || (!form.ReqMemberRegisterCodeSys && !consentTier1)}>
            <Icon name="check" size={15} />
            <span>{busy ? 'Đang lưu...' : 'Lưu hồ sơ đăng ký'}</span>
          </button>
        </div>
      </form>

      <div className="card">
        <h2>2. Danh sách &amp; Quy trình phê duyệt hội viên ({items.length})</h2>
        <div className="toolbar">
          <div className="tabs" style={{ marginBottom: 0 }}>
            {['', 'PENDING', 'APPROVE', 'FINISH', 'CANCEL', 'REJECT'].map(st => (
              <button key={st || 'ALL'} type="button" className={`tab ${statusFilter === st ? 'active' : ''}`} onClick={() => setStatusFilter(st)}>
                {st || 'Tất cả'}
              </button>
            ))}
          </div>
          <div className="toolbar-group">
            <input
              placeholder="Tìm mã hồ sơ, tên KH, biển số, VIN..."
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && loadList()}
              style={{ minWidth: 230 }}
            />
            <button type="button" className="ghost" onClick={loadList}>Lọc</button>
          </div>
        </div>

        <DataTable
          rows={items}
          pageSize={8}
          noRowDetail
          rowCue="Hồ sơ KYC →"
          onRowClick={r => onNavigate ? onNavigate(`/membership/${encodeURIComponent(r.ReqMemberRegisterCodeSys)}`) : openDetail(r)}
          columns={[
            { key: 'ReqMemberRegisterCodeSys', label: 'Mã hồ sơ', render: r => <b className="mono">{r.ReqMemberRegisterCodeSys}</b> },
            { key: 'ReqMemberRegisterStatus', label: 'Trạng thái', render: r => statusBadge(r.ReqMemberRegisterStatus) },
            { key: 'FlagIsSyncDMS', label: 'Đồng bộ DMS', render: r => <span className={`badge ${r.FlagIsSyncDMS === '1' ? 'ok' : 'neutral'}`}>{r.FlagIsSyncDMS === '1' ? `Đã sync${r.MemberNo ? ` (${r.MemberNo})` : ''}` : 'Chưa sync'}</span> },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerPhoneNo', label: 'SĐT', render: r => <span className="tnum">{r.CustomerPhoneNo || '—'}</span> },
            { key: 'CarNo', label: 'Biển số', render: r => <span className="pill">{r.CarNo || '—'}</span> },
            { key: 'VIN', label: 'Số khung VIN', render: r => <span className="mono">{r.VIN || '—'}</span> },
            { key: 'ModelName', label: 'Dòng xe' },
            { key: 'DLCodeRegis', label: 'Đại lý' }
          ]}
          renderActions={r => (
            <div className="toolbar-group">
              {onNavigate && (
                <button type="button" className="secondary sm" onClick={() => onNavigate(`/membership/${encodeURIComponent(r.ReqMemberRegisterCodeSys)}`)}>
                  Chi tiết KYC
                </button>
              )}
              <button type="button" className="ghost sm" onClick={() => editFromRow(r.ReqMemberRegisterCodeSys)}>Sửa</button>
              {r.ReqMemberRegisterStatus === 'PENDING' && (
                <button type="button" className="secondary sm" onClick={() => updStatus(r.ReqMemberRegisterCodeSys, 'APPROVE')}>Duyệt</button>
              )}
              {r.ReqMemberRegisterStatus === 'APPROVE' && (
                <button type="button" className="ok sm" onClick={() => updStatus(r.ReqMemberRegisterCodeSys, 'FINISH')}>Hoàn tất</button>
              )}
              {r.FlagIsSyncDMS !== '1' && r.ReqMemberRegisterStatus !== 'REJECT' && r.ReqMemberRegisterStatus !== 'CANCEL' && (
                <button type="button" className="ok sm" onClick={() => syncDms(r.ReqMemberRegisterCodeSys)}>Sync DMS</button>
              )}
              <button type="button" className="danger sm" onClick={() => removeReg(r.ReqMemberRegisterCodeSys)}>Xóa</button>
            </div>
          )}
        />
      </div>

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

      <DetailDrawer
        open={Boolean(reg)}
        onClose={() => setDetailData(null)}
        code={reg?.ReqMemberRegisterCodeSys}
        title={reg?.CustomerName || 'Hồ sơ đăng ký hội viên'}
        subtitle={`${reg?.CarNo || '—'} · ${reg?.ModelName || 'Hyundai'} · ${reg?.DLCodeRegis || ''}`}
        badges={reg ? [
          {
            label: regStatus,
            tone: regStatus === 'FINISH' ? 'ok' : regStatus === 'APPROVE' ? 'info' : regStatus === 'PENDING' ? 'warn' : 'err'
          },
          {
            label: regSynced ? 'Đã chuyển DMS' : 'Chưa chuyển DMS',
            tone: regSynced ? 'ok' : 'neutral'
          }
        ] : []}
        stepper={reg ? {
          title: 'Tiến trình phê duyệt & Đồng bộ DMS',
          steps: regStatus === 'CANCEL' || regStatus === 'REJECT' ? ['Chờ duyệt', 'Đã duyệt', 'Đã từ chối'] : MEMBER_STEPS,
          currentIdx: getMemberStepIdx(reg),
          canceled: regStatus === 'CANCEL' || regStatus === 'REJECT'
        } : null}
        sections={reg ? [
          {
            title: 'Hồ sơ cá nhân hội viên',
            items: [
              { label: 'Họ tên khách hàng', value: reg.CustomerName },
              { label: 'Số điện thoại', value: reg.CustomerPhoneNo, mono: true },
              { label: 'Ngày sinh', value: reg.CustomerDateOfBirth, mono: true },
              { label: 'Giới tính', value: reg.GenderName || reg.GenderCode },
              { label: 'CCCD/CMND/MST', value: reg.CustomerIDNo, mono: true },
              { label: 'Email', value: reg.CustomerEmail },
              { label: 'Địa chỉ', value: [reg.CustomerAddress, reg.DistrictName, reg.ProvinceName].filter(Boolean).join(', '), full: true }
            ]
          },
          {
            title: 'Thông tin xe & Đại lý tiếp nhận',
            items: [
              { label: 'Biển số xe', value: reg.CarNo, mono: true },
              { label: 'Số khung (VIN)', value: reg.VIN, mono: true },
              { label: 'Hãng xe', value: reg.TradeMarkName },
              { label: 'Dòng xe', value: reg.ModelName },
              { label: 'Đại lý đăng ký', value: dealerInfo ? `${dealerInfo.DealerName} (${reg.DLCodeRegis})` : reg.DLCodeRegis },
              { label: 'Mã hội viên được cấp', value: reg.MemberNo, mono: true },
              { label: 'Số thẻ hội viên', value: reg.CardNo, mono: true },
              { label: 'HV giới thiệu', value: reg.MemberNoIntro, mono: true },
              { label: 'Ngày gửi yêu cầu', value: reg.CreateDateTime, mono: true },
              { label: 'Ghi chú hồ sơ', value: reg.Remark, full: true }
            ]
          },
          {
            title: 'Tệp đính kèm thẩm định',
            badge: `${attachGroups.reduce((s, g) => s + g.list.length, 0)} tệp`,
            custom: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {attachGroups.map(g => (
                  <div key={g.label}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand)', marginBottom: 4 }}>
                      {g.label} ({g.list.length})
                    </div>
                    {g.list.length === 0 ? (
                      <div className="muted">Không có tệp đính kèm.</div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Loại</th><th>Tên tệp</th><th>Đường dẫn</th></tr></thead>
                          <tbody>
                            {g.list.map((f, idx) => (
                              <tr key={idx}>
                                <td><span className="pill">{f.FileType}</span></td>
                                <td>{f.FileName}</td>
                                <td className="mono">{f.FilePath}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          }
        ] : []}
        actions={reg && (
          <>
            {regStatus === 'PENDING' && (
              <button type="button" className="btn secondary sm" disabled={actionBusy} onClick={() => updStatus(reg.ReqMemberRegisterCodeSys, 'APPROVE')}>
                Duyệt
              </button>
            )}
            {regStatus === 'APPROVE' && (
              <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => updStatus(reg.ReqMemberRegisterCodeSys, 'FINISH')}>
                Hoàn tất
              </button>
            )}
            {regStatus !== 'CANCEL' && regStatus !== 'REJECT' && regStatus !== 'FINISH' && (
              <button type="button" className="btn danger sm" disabled={actionBusy} onClick={() => updStatus(reg.ReqMemberRegisterCodeSys, 'REJECT')}>
                Từ chối
              </button>
            )}
            {!regSynced && regStatus !== 'REJECT' && regStatus !== 'CANCEL' && (
              <button type="button" className="btn ok sm" disabled={actionBusy} onClick={() => syncDms(reg.ReqMemberRegisterCodeSys)}>
                Đồng bộ DMS &amp; Cấp thẻ
              </button>
            )}
            {regSynced && onNavigate && (
              <button type="button" className="btn secondary sm" onClick={() => onNavigate('loyalty:cards')}>
                Xem Thẻ Loyalty
              </button>
            )}
            <button type="button" className="btn ghost sm" onClick={() => editFromRow(reg.ReqMemberRegisterCodeSys)}>
              Sửa
            </button>
          </>
        )}
      />
    </div>
  );
}
