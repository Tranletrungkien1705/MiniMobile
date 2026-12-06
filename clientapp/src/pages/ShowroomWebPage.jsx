/**
 * @fileoverview Màn hình Showroom HTC Website & Tablet (port 1:1 HtcHmobileController.cs).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiPost, callGateway, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';

/**
 * Trang hiển thị danh mục xe Hyundai, phiên bản giá niêm yết, dự toán giá lăn bánh, ảnh 360° và tin tức Web/Tablet.
 * @param {object} props
 * @param {string} props.globalSearch Từ khóa lọc nhanh từ Topbar
 * @returns {JSX.Element}
 */
export default function ShowroomWebPage({ globalSearch, activeTab, onTabChange }) {
  const [tab, setLocalTab] = useState(activeTab || 'cars');
  useEffect(() => {
    if (activeTab && activeTab !== tab) setLocalTab(activeTab);
  }, [activeTab]);
  const setTab = (next) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [webNews, setWebNews] = useState([]);
  const [tabletNews, setTabletNews] = useState([]);
  const [areaFees, setAreaFees] = useState([]);
  const [otherFees, setOtherFees] = useState([]);
  const [carsData, setCarsData] = useState(null);
  const [imgs360, setImgs360] = useState([]);
  const [newsForm, setNewsForm] = useState({ Title: '', Type: 'Tin sản phẩm', DealerCode: 'HTC', Description: '' });
  const [selectedVerId, setSelectedVerId] = useState('');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [flash, setFlash] = useState(null);

  const range = { FromDate: '2020-01-01 00:00:00', ToDate: '2030-12-31 23:59:59', Count: 0 };

  const loadData = async (t) => {
    try {
      if (t === 'web-news') {
        const r = await callGateway('/api/HtcHmobile/GetNewsFromHTCWebsite', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setWebNews(r.News?.Items || []);
      } else if (t === 'tablet-news') {
        const r = await callGateway('/api/HtcHmobile/GetNewsFromHTCTablet', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setTabletNews(r.News?.Items || []);
      } else if (t === 'fees') {
        const [fRes, cRes] = await Promise.all([
          callGateway('/api/HtcHmobile/GetFees', range),
          carsData ? Promise.resolve(null) : callGateway('/api/HtcHmobile/GetCars', range)
        ]);
        const areas = fRes.AreaFees?.Items || [];
        setAreaFees(areas);
        setOtherFees(fRes.OtherFees?.Items || []);
        if (areas.length && !selectedAreaId) setSelectedAreaId(String(areas[0].Id));
        if (cRes) {
          setCarsData(cRes);
          const vers = cRes.Versions?.Items || [];
          if (vers.length && !selectedVerId) setSelectedVerId(String(vers[0].Id));
        }
      } else if (t === 'cars') {
        const r = await callGateway('/api/HtcHmobile/GetCars', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setCarsData(r);
        const vers = r.Versions?.Items || [];
        if (vers.length && !selectedVerId) setSelectedVerId(String(vers[0].Id));
      } else if (t === '360') {
        const r = await callGateway('/api/HtcHmobile/Get360Images', range);
        if (r.Message !== '0') throw new Error(stripHtmlErr(r.Message));
        setImgs360(r.Images360?.CarColors || []);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadData(tab); }, [tab]);

  const createNews = async (e) => {
    e.preventDefault();
    try {
      await apiPost('/api/ops/news', newsForm);
      setFlash({ ok: true, msg: 'Đã đăng tin tức Website HTC mới' });
      setNewsForm({ Title: '', Type: 'Tin sản phẩm', DealerCode: 'HTC', Description: '' });
      await loadData('web-news');
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    }
  };

  const deleteNews = async (id) => {
    try {
      await apiDelete(`/api/ops/news/${id}`);
      setFlash({ ok: true, msg: `Đã xóa bài viết #${id}` });
      await loadData('web-news');
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  const onRoadCalc = useMemo(() => {
    const vers = carsData?.Versions?.Items || [];
    const ver = vers.find(v => String(v.Id) === String(selectedVerId));
    const area = areaFees.find(a => String(a.Id) === String(selectedAreaId));
    if (!ver || !area) return null;
    const basePrice = Number(ver.Price || 0);
    const stampDuty = Math.round(basePrice * (Number(area.StampDuty || 0) / 100));
    const regFee = Number(area.RegistrationFee || 0);
    const extraTotal = otherFees.reduce((s, o) => s + Number(o.FeeValue || 0), 0);
    return {
      verName: ver.VersionName,
      areaName: area.Name,
      stampRate: area.StampDuty,
      basePrice,
      stampDuty,
      regFee,
      extraTotal,
      total: basePrice + stampDuty + regFee + extraTotal
    };
  }, [carsData, areaFees, otherFees, selectedVerId, selectedAreaId]);

  const q = (globalSearch || '').trim().toLowerCase();
  const filt = (arr) => !q ? arr : arr.filter(x => JSON.stringify(x).toLowerCase().includes(q));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Showroom HTC Website &amp; Tablet — port 1:1 HtcHmobileController.cs — HTCWeb_* / HTCTablet_News</h1>
          <div className="provenance">GetCars (6 bảng) · GetFees &amp; Dự toán lăn bánh · Get360Images · GetNewsFromHTCWebsite · GetNewsFromHTCTablet</div>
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
          { k: 'cars', l: '1. Danh mục Xe & Thông số (GetCars)' },
          { k: 'fees', l: '2. Biểu phí & Dự toán lăn bánh (GetFees)' },
          { k: '360', l: '3. Thư viện Ảnh 360° (Get360Images)' },
          { k: 'web-news', l: '4. Tin tức Website (HTCWeb_News)' },
          { k: 'tablet-news', l: '5. Tin tức Tablet (HTCTablet_News)' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'cars' && carsData && (
        <div className="grid-2">
          <div className="card">
            <h2>Dòng xe HTCWeb_Product ({carsData.Cars?.ItemCount ?? 0})</h2>
            <DataTable rows={filt(carsData.Cars?.Items || [])} pageSize={5} columns={[
              { key: 'Id', label: 'ID' },
              { key: 'ModelCode', label: 'Mã Model', render: r => <b>{r.ModelCode}</b> },
              { key: 'Name', label: 'Tên xe' },
              { key: 'CategoryName', label: 'Phân khúc' },
              { key: 'Slogan', label: 'Khẩu hiệu' }
            ]} />
            <h2 style={{ marginTop: 16 }}>Phiên bản &amp; Giá niêm yết ({carsData.Versions?.ItemCount ?? 0})</h2>
            <DataTable rows={filt(carsData.Versions?.Items || [])} pageSize={5} columns={[
              { key: 'CarId', label: 'CarId' },
              { key: 'VersionName', label: 'Phiên bản' },
              { key: 'Price', label: 'Giá niêm yết', render: r => <b>{fmtVnd(r.Price)}</b> },
              { key: 'Capacity', label: 'Động cơ (L)' },
              { key: 'Gear', label: 'Hộp số' }
            ]} />
          </div>
          <div className="card">
            <h2>Thông số kỹ thuật (Spec &amp; SpecDetail)</h2>
            <DataTable rows={filt(carsData.SpecDetails?.Items || [])} pageSize={5} columns={[
              { key: 'Id', label: 'Mã' },
              { key: 'VersionId', label: 'VerId' },
              { key: 'Name', label: 'Chỉ tiêu' },
              { key: 'Value', label: 'Giá trị' }
            ]} />
            <h2 style={{ marginTop: 16 }}>Đặc tính nổi bật ({carsData.Properties?.ItemCount ?? 0}) &amp; Màu xe ({carsData.Colors?.ItemCount ?? 0})</h2>
            <DataTable rows={filt(carsData.Colors?.Items || [])} pageSize={5} columns={[
              { key: 'CarId', label: 'CarId' },
              { key: 'ColorName', label: 'Màu xe' },
              { key: 'Image', label: 'Ảnh đại diện' },
              { key: 'Image360List', label: 'Số ảnh 360', render: r => `${(r.Image360List || []).length} góc` }
            ]} />
          </div>
        </div>
      )}

      {tab === 'fees' && (
        <>
          {onRoadCalc && (
            <div className="card">
              <h2>Máy tính Giá lăn bánh tự động (từ GetCars + GetFees)</h2>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Phiên bản xe</label>
                  <select value={selectedVerId} onChange={e => setSelectedVerId(e.target.value)}>
                    {(carsData?.Versions?.Items || []).map(v => <option key={v.Id} value={v.Id}>{v.VersionName} — {fmtVnd(v.Price)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Khu vực đăng ký</label>
                  <select value={selectedAreaId} onChange={e => setSelectedAreaId(e.target.value)}>
                    {areaFees.map(a => <option key={a.Id} value={a.Id}>{a.Name} (Trước bạ {a.StampDuty}%)</option>)}
                  </select>
                </div>
              </div>
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                <div className="kpi"><div className="kpi-label">Giá niêm yết</div><div className="kpi-val">{fmtVnd(onRoadCalc.basePrice)}</div></div>
                <div className="kpi"><div className="kpi-label">Thuế trước bạ ({onRoadCalc.stampRate}%)</div><div className="kpi-val">{fmtVnd(onRoadCalc.stampDuty)}</div></div>
                <div className="kpi"><div className="kpi-label">Phí biển số + Phí khác</div><div className="kpi-val">{fmtVnd(onRoadCalc.regFee + onRoadCalc.extraTotal)}</div></div>
                <div className="kpi"><div className="kpi-label">Tổng lăn bánh dự kiến</div><div className="kpi-val" style={{ color: 'var(--ok)' }}>{fmtVnd(onRoadCalc.total)}</div></div>
              </div>
            </div>
          )}
          <div className="grid-2">
            <div className="card">
              <h2>Biểu phí theo khu vực (HTCWeb_LocationDiscount)</h2>
              <DataTable rows={areaFees} pageSize={6} columns={[
                { key: 'Name', label: 'Khu vực' },
                { key: 'StampDuty', label: 'Trước bạ (%)', render: r => `${r.StampDuty}%` },
                { key: 'RegistrationFee', label: 'Phí biển số', render: r => fmtVnd(r.RegistrationFee) }
              ]} />
            </div>
            <div className="card">
              <h2>Các khoản phí lăn bánh khác (HTCWeb_PriceOption)</h2>
              <DataTable rows={otherFees} pageSize={6} columns={[
                { key: 'FeeName', label: 'Khoản phí' },
                { key: 'FeeValue', label: 'Số tiền', render: r => fmtVnd(r.FeeValue) }
              ]} />
            </div>
          </div>
        </>
      )}

      {tab === '360' && (
        <div className="card">
          <h2>Thư viện màu &amp; ảnh 360 độ — Get360Images ({imgs360.length})</h2>
          <DataTable rows={filt(imgs360)} pageSize={8} columns={[
            { key: 'CarId', label: 'CarId' },
            { key: 'Color', label: 'Mã màu' },
            { key: 'ColorName', label: 'Tên màu xe', render: r => <b>{r.ColorName}</b> },
            { key: 'Image', label: 'Ảnh chính' },
            { key: 'Image360List', label: 'Danh sách URL 360', render: r => (r.Image360List || []).join(' | ') }
          ]} />
        </div>
      )}

      {tab === 'web-news' && (
        <>
          <form className="card" onSubmit={createNews}>
            <h2>Đăng tin tức Website HTC mới (HTCWeb_News)</h2>
            <div className="form-grid">
              <div className="field"><label>Tiêu đề *</label><input required value={newsForm.Title} onChange={e => setNewsForm({ ...newsForm, Title: e.target.value })} /></div>
              <div className="field"><label>Nhóm tin</label><input value={newsForm.Type} onChange={e => setNewsForm({ ...newsForm, Type: e.target.value })} /></div>
              <div className="field"><label>Mã đại lý</label><input value={newsForm.DealerCode} onChange={e => setNewsForm({ ...newsForm, DealerCode: e.target.value })} /></div>
              <div className="field"><label>Mô tả ngắn</label><input value={newsForm.Description} onChange={e => setNewsForm({ ...newsForm, Description: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Đăng bài viết</button></div>
          </form>
          <div className="card">
            <h2>Tin tức Website HTC — GetNewsFromHTCWebsite ({webNews.length})</h2>
            <DataTable
              rows={filt(webNews)}
              pageSize={6}
              columns={[
                { key: 'Id', label: 'ID' },
                { key: 'Title', label: 'Tiêu đề', render: r => <b>{r.Title}</b> },
                { key: 'Type', label: 'Nhóm tin' },
                { key: 'DealerName', label: 'Đại lý' },
                { key: 'PublishDateTime', label: 'Ngày đăng' }
              ]}
              renderActions={r => <button type="button" className="danger sm" onClick={() => deleteNews(r.Id)}>Xóa</button>}
            />
          </div>
        </>
      )}

      {tab === 'tablet-news' && (
        <div className="card">
          <h2>Tin tức HTC Tablet — GetNewsFromHTCTablet ({tabletNews.length})</h2>
          <DataTable rows={filt(tabletNews)} pageSize={6} columns={[
            { key: 'Id', label: 'ID' },
            { key: 'Title', label: 'Tiêu đề', render: r => <b>{r.Title}</b> },
            { key: 'Type', label: 'Loại' },
            { key: 'Description', label: 'Mô tả' },
            { key: 'LogLUDateTime', label: 'Cập nhật' }
          ]} />
        </div>
      )}
    </div>
  );
}
