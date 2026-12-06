/**
 * @fileoverview Màn hình Đăng ký Hội viên HyundaiMe (port 1:1 MembershipController.cs — Req_MemberRegister).
 * Hỗ trợ đủ 39 cột hồ sơ, 3 bảng tệp đính kèm đa dòng (ID / VEHICLE / OTHER),
 * quy trình phê duyệt qua WorkflowStepper (Mới -> Đã duyệt -> Hoàn tất -> Đồng bộ DMS).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, callGateway, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import { WorkflowStepper } from '../components/EnterprisePrimitives';
import PickerModal from '../components/PickerModal';

const MEMBER_STEPS = ['Mới', 'Đã duyệt', 'Hoàn tất', 'Đồng bộ DMS'];

/**
 * Xác định chỉ số bước hiện tại trên WorkflowStepper cho hồ sơ đăng ký hội viên.
 * @param {object|null} reg Bản ghi Req_MemberRegister
 * @returns {number} Chỉ số bước (0..4)
 */
function getMemberStepIdx(reg) {
  if (!reg) return 0;
  if (reg.FlagIsSyncDMS === '1') return reg.ReqMemberRegisterStatus === 'FINISH' ? 4 : 3;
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
  TradeMarkName: 'KIA', // Chứng minh side-effect server ép HYUNDAI
  ModelName: 'Hyundai Accent 2026',
  MemberNoIntro: '',
  Remark: ''
};

/**
 * Thành phần quản lý và phê duyệt hồ sơ đăng ký hội viên HyundaiMe.
 * @param {object} props
 * @param {object} props.pickers Danh mục dữ liệu Popup Picker từ /api/ops/pickers
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
export default function MembershipRegisterPage({ pickers, globalSearch }) {
  const [form, setForm] = useState(INITIAL_REG);
  const [idFiles, setIdFiles] = useState([
    { FileType: 'IMAGE', FileName: 'cccd_mat_truoc.jpg', FilePath: '/uploads/id/cccd_mat_truoc.jpg' }
  ]);
  const [vehFiles, setVehFiles] = useState([
    { FileType: 'IMAGE', FileName: 'dang_ky_xe.jpg', FilePath: '/uploads/vehicle/dang_ky_xe.jpg' }
  ]);
  const [othFiles, setOthFiles] = useState([
    { FileType: 'PDF', FileName: 'phieu_xac_nhan.pdf', FilePath: '/uploads/other/phieu_xac_nhan.pdf' }
  ]);

  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);

  const [pickerType, setPickerType] = useState('');
  const [detailData, setDetailData] = useState(null);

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

  const handleSave = async (e) => {
    e.preventDefault();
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
      setFlash({ ok: true, msg: `Đã lưu đăng ký hội viên ${codeSys} (TradeMarkName chuẩn hóa HYUNDAI)` });
      setForm(INITIAL_REG);
      await loadList();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updStatus = async (codeSys, status) => {
    try {
      const res = await callGateway('/api/Membership/ReqMemberRegisterUpdStatus', {
        Req_MemberRegister: { ReqMemberRegisterCodeSys: codeSys, ReqMemberRegisterStatus: status }
      });
      if (!res?.Success) throw new Error(res?.Message || 'Cập nhật thất bại');
      const desc = res?.Data?.RT_Req_MemberRegister_HyundaiMe?.message || status;
      setFlash({ ok: true, msg: `${codeSys} → ${status} (${desc})` });
      await loadList();
      if (detailData?.Req_MemberRegister?.ReqMemberRegisterCodeSys === codeSys) {
        await openDetail(codeSys);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const syncDms = async (codeSys) => {
    try {
      await apiPost(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}/sync-dms`, {});
      setFlash({ ok: true, msg: `Đã đồng bộ DMS cho hồ sơ ${codeSys}` });
      await loadList();
      if (detailData?.Req_MemberRegister?.ReqMemberRegisterCodeSys === codeSys) {
        await openDetail(codeSys);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const removeReg = async (codeSys) => {
    try {
      await apiDelete(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`);
      setFlash({ ok: true, msg: `Đã xóa yêu cầu ${codeSys}` });
      await loadList();
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const openDetail = async (codeSys) => {
    try {
      const res = await apiGet(`/api/Membership/ReqMemberRegister/${encodeURIComponent(codeSys)}`);
      setDetailData(res);
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const editFromRow = async (codeSys) => {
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
          + Thêm dòng tệp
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
        title: 'Chọn Đại lý đăng ký (DLCodeRegis)',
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
        title: 'Chọn Hội viên giới thiệu (MemberNoIntro)',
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Đăng ký hội viên HyundaiMe — port 1:1 MembershipController.cs — Req_MemberRegister</h1>
          <div className="provenance">39 cột Req_MemberRegister + 3 bảng tệp đính kèm đa dòng (ID / VEHICLE / OTHER) · Quy trình APPROVE / FINISH / CANCEL / Sync DMS</div>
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
          <span>{form.ReqMemberRegisterCodeSys ? `Sửa hồ sơ ${form.ReqMemberRegisterCodeSys}` : '1. Gửi đăng ký hội viên (ReqMemberRegisterSave)'}</span>
          {form.ReqMemberRegisterCodeSys && (
            <button type="button" className="ghost sm" onClick={() => setForm(INITIAL_REG)}>+ Tạo hồ sơ mới</button>
          )}
        </h2>
        <div className="form-grid">
          <div className="field">
            <label>Tên khách hàng (CustomerName) *</label>
            <input required value={form.CustomerName} onChange={e => setForm({ ...form, CustomerName: e.target.value })} placeholder="VD: Vũ Minh Quang" />
          </div>
          <div className="field">
            <label>SĐT (CustomerPhoneNo) *</label>
            <input required value={form.CustomerPhoneNo} onChange={e => setForm({ ...form, CustomerPhoneNo: e.target.value })} placeholder="VD: 0977665544" />
          </div>
          <div className="field">
            <label>Ngày sinh (CustomerDateOfBirth)</label>
            <input value={form.CustomerDateOfBirth} onChange={e => setForm({ ...form, CustomerDateOfBirth: e.target.value })} />
          </div>
          <div className="field">
            <label>Giới tính (GenderCode)</label>
            <select value={form.GenderCode} onChange={e => {
              const code = e.target.value;
              setForm({ ...form, GenderCode: code, GenderName: code === 'F' ? 'Nữ' : code === 'M' ? 'Nam' : 'Khác' });
            }}>
              <option value="M">M — Nam</option>
              <option value="F">F — Nữ</option>
              <option value="O">O — Khác</option>
            </select>
          </div>
          <div className="field">
            <label>CCCD/MST (CustomerIDNo)</label>
            <input value={form.CustomerIDNo} onChange={e => setForm({ ...form, CustomerIDNo: e.target.value })} placeholder="001093001122" />
          </div>
          <div className="field">
            <label>Email (CustomerEmail)</label>
            <input value={form.CustomerEmail} onChange={e => setForm({ ...form, CustomerEmail: e.target.value })} placeholder="email@example.com" />
          </div>
          <div className="field">
            <label>Địa chỉ (CustomerAddress)</label>
            <input value={form.CustomerAddress} onChange={e => setForm({ ...form, CustomerAddress: e.target.value })} />
          </div>
          <div className="field">
            <label>Tỉnh/TP (ProvinceName)</label>
            <input value={form.ProvinceName} onChange={e => setForm({ ...form, ProvinceName: e.target.value })} />
          </div>
          <div className="field">
            <label>Quận/Huyện (DistrictName)</label>
            <input value={form.DistrictName} onChange={e => setForm({ ...form, DistrictName: e.target.value })} />
          </div>
          <div className="field">
            <label>Đại lý đăng ký (DLCodeRegis)</label>
            <div className="field-row">
              <input value={form.DLCodeRegis} onChange={e => setForm({ ...form, DLCodeRegis: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('dealer')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Biển số xe (CarNo)</label>
            <input value={form.CarNo} onChange={e => setForm({ ...form, CarNo: e.target.value })} placeholder="VD: 30M-112.23" />
          </div>
          <div className="field">
            <label>Số khung (VIN)</label>
            <input value={form.VIN} onChange={e => setForm({ ...form, VIN: e.target.value })} placeholder="RLUA241BBN0009911" />
          </div>
          <div className="field">
            <label>Model xe (ModelName)</label>
            <div className="field-row">
              <input value={form.ModelName} onChange={e => setForm({ ...form, ModelName: e.target.value })} />
              <button type="button" className="ghost sm" onClick={() => setPickerType('model')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Hiệu xe nhập (Server ép HYUNDAI)</label>
            <input value={form.TradeMarkName} onChange={e => setForm({ ...form, TradeMarkName: e.target.value })} />
          </div>
          <div className="field">
            <label>HV giới thiệu (MemberNoIntro)</label>
            <div className="field-row">
              <input value={form.MemberNoIntro} onChange={e => setForm({ ...form, MemberNoIntro: e.target.value })} placeholder="MEM20260001" />
              <button type="button" className="ghost sm" onClick={() => setPickerType('intro')}>Chọn</button>
            </div>
          </div>
          <div className="field">
            <label>Ghi chú (Remark)</label>
            <input value={form.Remark} onChange={e => setForm({ ...form, Remark: e.target.value })} />
          </div>
        </div>

        {renderAttachEditor('Tệp CCCD/CMND (Lst_Req_MemberRegisterIDAttachFile)', idFiles, setIdFiles, 'cccd')}
        {renderAttachEditor('Tệp Giấy tờ xe (Lst_Req_MemberRegisterVehicleAttachFile)', vehFiles, setVehFiles, 'dangkyxe')}
        {renderAttachEditor('Tệp đính kèm khác (Lst_Req_MemberRegisterAttachFile)', othFiles, setOthFiles, 'khac')}

        <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
          <button type="submit" disabled={busy}>
            {busy ? 'Đang lưu...' : 'Lưu đăng ký (ReqMemberRegisterSave)'}
          </button>
        </div>
      </form>

      <div className="card">
        <h2>2. Danh sách &amp; Quy trình phê duyệt đăng ký hội viên ({items.length})</h2>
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
              placeholder="Tìm CodeSys, tên KH, biển số, VIN..."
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
          columns={[
            { key: 'ReqMemberRegisterCodeSys', label: 'Mã hệ thống', render: r => <b>{r.ReqMemberRegisterCodeSys}</b> },
            { key: 'ReqMemberRegisterStatus', label: 'Trạng thái', render: r => statusBadge(r.ReqMemberRegisterStatus) },
            { key: 'FlagIsSyncDMS', label: 'Đồng bộ DMS', render: r => <span className={`badge ${r.FlagIsSyncDMS === '1' ? 'ok' : 'neutral'}`}>{r.FlagIsSyncDMS === '1' ? 'Đã sync' : 'Chưa sync'}</span> },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'CustomerPhoneNo', label: 'SĐT' },
            { key: 'CarNo', label: 'Biển số' },
            { key: 'TradeMarkName', label: 'Hiệu xe' },
            { key: 'ModelName', label: 'Model' },
            { key: 'DLCodeRegis', label: 'Đại lý' },
            { key: 'Remark', label: 'Mô tả' }
          ]}
          renderActions={r => (
            <div className="toolbar-group">
              <button type="button" className="ghost sm" onClick={() => openDetail(r.ReqMemberRegisterCodeSys)}>Chi tiết 39 cột</button>
              <button type="button" className="ghost sm" onClick={() => editFromRow(r.ReqMemberRegisterCodeSys)}>Sửa</button>
              {r.ReqMemberRegisterStatus === 'PENDING' && (
                <button type="button" className="secondary sm" onClick={() => updStatus(r.ReqMemberRegisterCodeSys, 'APPROVE')}>Duyệt</button>
              )}
              {r.ReqMemberRegisterStatus === 'APPROVE' && (
                <button type="button" className="ok sm" onClick={() => updStatus(r.ReqMemberRegisterCodeSys, 'FINISH')}>Hoàn thành</button>
              )}
              {r.ReqMemberRegisterStatus !== 'CANCEL' && r.ReqMemberRegisterStatus !== 'FINISH' && (
                <button type="button" className="ghost sm" onClick={() => updStatus(r.ReqMemberRegisterCodeSys, 'CANCEL')}>Từ chối</button>
              )}
              {r.FlagIsSyncDMS !== '1' && (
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

      {detailData && (
        <div className="modal-bg" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && setDetailData(null)}>
          <div className="modal wide">
            <div className="modal-head">
              <h3>Chi tiết {detailData.Req_MemberRegister?.ReqMemberRegisterCodeSys} (39 cột + 3 nhóm tệp)</h3>
              <button type="button" className="btn ghost sm" onClick={() => setDetailData(null)}>Đóng</button>
            </div>
            <div className="modal-body">
              <div className="subgrid-card" style={{ marginTop: 0, marginBottom: 14 }}>
                <div className="toolbar" style={{ marginBottom: 4 }}>
                  <b style={{ color: 'var(--brand)', fontSize: 13 }}>Tiến trình xử lý hồ sơ hội viên</b>
                  <div className="toolbar-group">
                    {statusBadge(detailData.Req_MemberRegister?.ReqMemberRegisterStatus)}
                    <span className={`badge ${detailData.Req_MemberRegister?.FlagIsSyncDMS === '1' ? 'success' : 'secondary'}`}>
                      {detailData.Req_MemberRegister?.FlagIsSyncDMS === '1' ? 'Đã đồng bộ DMS' : 'Chưa đồng bộ DMS'}
                    </span>
                  </div>
                </div>
                <WorkflowStepper
                  steps={MEMBER_STEPS}
                  currentIdx={getMemberStepIdx(detailData.Req_MemberRegister)}
                />
                <div className="toolbar-group">
                  {detailData.Req_MemberRegister?.ReqMemberRegisterStatus === 'PENDING' && (
                    <button type="button" className="btn secondary sm" onClick={() => updStatus(detailData.Req_MemberRegister.ReqMemberRegisterCodeSys, 'APPROVE')}>
                      Duyệt hồ sơ (APPROVE)
                    </button>
                  )}
                  {detailData.Req_MemberRegister?.ReqMemberRegisterStatus === 'APPROVE' && (
                    <button type="button" className="btn ok sm" onClick={() => updStatus(detailData.Req_MemberRegister.ReqMemberRegisterCodeSys, 'FINISH')}>
                      Hoàn tất (FINISH)
                    </button>
                  )}
                  {detailData.Req_MemberRegister?.FlagIsSyncDMS !== '1' && (
                    <button type="button" className="btn ok sm" onClick={() => syncDms(detailData.Req_MemberRegister.ReqMemberRegisterCodeSys)}>
                      Đồng bộ DMS
                    </button>
                  )}
                </div>
              </div>
              <div className="detail-grid" style={{ marginBottom: 14 }}>
                {Object.entries(detailData.Req_MemberRegister || {}).map(([k, v]) => (
                  <div className="detail-item" key={k}>
                    <div className="k">{k}</div>
                    <div className="v">{v !== null && v !== undefined && v !== '' ? String(v) : '—'}</div>
                  </div>
                ))}
              </div>
              {[
                { label: 'CCCD/CMND (ID)', list: detailData.Lst_Req_MemberRegisterIDAttachFile || [] },
                { label: 'Giấy tờ xe (VEHICLE)', list: detailData.Lst_Req_MemberRegisterVehicleAttachFile || [] },
                { label: 'Tệp khác (OTHER)', list: detailData.Lst_Req_MemberRegisterAttachFile || [] }
              ].map(g => (
                <div key={g.label} style={{ marginTop: 10 }}>
                  <b style={{ color: 'var(--brand)', fontSize: 13 }}>{g.label} ({g.list.length})</b>
                  {g.list.length > 0 && (
                    <div className="table-wrap" style={{ marginTop: 4 }}>
                      <table>
                        <thead><tr><th>Idx</th><th>Loại</th><th>Tên tệp</th><th>Đường dẫn</th></tr></thead>
                        <tbody>
                          {g.list.map((f, i) => (
                            <tr key={i}><td>{f.Idx}</td><td>{f.FileType}</td><td>{f.FileName}</td><td>{f.FilePath}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
