/**
 * @fileoverview Màn hình Showroom Xe Hyundai, Dự toán Lăn bánh, Ảnh 360° và Tin tức.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiPost, callGateway, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';

/**
 * Trang hiển thị danh mục xe Hyundai, phiên bản giá niêm yết, dự toán giá lăn bánh, ảnh 360° và tin tức Web/Tablet.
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
  const [drawerItem, setDrawerItem] = useState(null);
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
      setFlash({ ok: true, msg: 'Đã đăng tin tức Website mới' });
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
      if (drawerItem?.kind === 'web-news' && drawerItem.data?.Id === id) setDrawerItem(null);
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

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;

    if (kind === 'car') {
      const vers = (carsData?.Versions?.Items || []).filter(v => v.CarId === data.Id);
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={data.ModelCode}
          title={data.Name || 'Dòng xe Hyundai'}
          subtitle={`${data.CategoryName || ''} · ${data.Slogan || ''}`}
          badges={[{ label: `${vers.length} phiên bản`, tone: 'primary' }]}
          sections={[
            {
              title: 'Thông tin dòng xe',
              items: [
                { label: 'Mã dòng xe', value: data.ModelCode, mono: true },
                { label: 'Tên dòng xe', value: data.Name },
                { label: 'Phân khúc', value: data.CategoryName },
                { label: 'Khẩu hiệu', value: data.Slogan, full: true }
              ]
            },
            ...(vers.length > 0 ? [{
              title: 'Các phiên bản & Giá niêm yết',
              custom: (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Phiên bản</th><th>Động cơ</th><th>Hộp số</th><th className="right">Giá niêm yết</th></tr></thead>
                    <tbody>
                      {vers.map(v => (
                        <tr key={v.Id}>
                          <td><b>{v.VersionName}</b></td>
                          <td>{v.Capacity || '—'}</td>
                          <td>{v.Gear || '—'}</td>
                          <td className="right tnum"><b>{fmtVnd(v.Price)}</b></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            }] : [])
          ]}
        />
      );
    }

    if (kind === 'web-news' || kind === 'tablet-news') {
      return (
        <DetailDrawer
          open
          onClose={() => setDrawerItem(null)}
          code={`#${data.Id}`}
          title={data.Title || 'Bài viết tin tức'}
          subtitle={`${data.Type || 'Tin tức'} · ${data.DealerName || data.DealerCode || 'Hyundai Thành Công'}`}
          badges={[{ label: kind === 'web-news' ? 'Website' : 'Showroom Tablet', tone: 'info' }]}
          sections={[
            {
              title: 'Thông tin bài viết',
              items: [
                { label: 'Nhóm tin', value: data.Type },
                { label: 'Đại lý đăng', value: data.DealerName || data.DealerCode },
                { label: 'Ngày xuất bản', value: data.PublishDateTime || data.LogLUDateTime, mono: true },
                { label: 'Mô tả ngắn', value: data.Description, full: true }
              ]
            }
          ]}
          actions={kind === 'web-news' && (
            <button type="button" className="btn danger sm" onClick={() => deleteNews(data.Id)}>
              Xóa bài viết
            </button>
          )}
        />
      );
    }

    return (
      <DetailDrawer
        open
        onClose={() => setDrawerItem(null)}
        code={data.Id ? `#${data.Id}` : data.Color || 'Showroom'}
        title={data.VersionName || data.Name || data.FeeName || data.ColorName || 'Chi tiết Showroom'}
        subtitle="Thông số & Biểu phí Showroom Hyundai"
        sections={[
          {
            title: 'Thông tin chi tiết',
            items: Object.entries(data || {}).map(([k, v]) => ({
              label: k,
              value: Array.isArray(v) ? v.join(', ') : (v !== null && v !== undefined && v !== '' ? String(v) : '—'),
              mono: typeof v === 'number' || /Price|Fee|Stamp|Id|CarId/i.test(k),
              full: Array.isArray(v) || String(v || '').length > 48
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
          <h1>Showroom Xe Hyundai &amp; Tin tức</h1>
          <div className="provenance">Danh mục dòng xe &amp; thông số · Dự toán giá lăn bánh · Thư viện ảnh 360° · Tin tức Website &amp; Showroom Tablet</div>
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
          { k: 'cars', l: '1. Danh sách Xe & Thông số' },
          { k: 'fees', l: '2. Biểu phí & Giá lăn bánh' },
          { k: '360', l: '3. Thư viện Ảnh 360°' },
          { k: 'web-news', l: '4. Tin tức Website' },
          { k: 'tablet-news', l: '5. Tin tức Showroom Tablet' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'cars' && carsData && (
        <div className="grid-2">
          <div className="card">
            <h2>Dòng xe Hyundai ({carsData.Cars?.ItemCount ?? 0})</h2>
            <DataTable
              rows={filt(carsData.Cars?.Items || [])}
              pageSize={5}
              onRowClick={r => setDrawerItem({ kind: 'car', data: r })}
              columns={[
                { key: 'Id', label: 'ID', render: r => <span className="mono">{r.Id}</span> },
                { key: 'ModelCode', label: 'Mã Model', render: r => <b className="mono">{r.ModelCode}</b> },
                { key: 'Name', label: 'Tên xe' },
                { key: 'CategoryName', label: 'Phân khúc' },
                { key: 'Slogan', label: 'Khẩu hiệu' }
              ]}
            />
            <h2 style={{ marginTop: 16 }}>Phiên bản &amp; Giá niêm yết ({carsData.Versions?.ItemCount ?? 0})</h2>
            <DataTable
              rows={filt(carsData.Versions?.Items || [])}
              pageSize={5}
              onRowClick={r => setDrawerItem({ kind: 'version', data: r })}
              columns={[
                { key: 'CarId', label: 'CarId', render: r => <span className="mono">{r.CarId}</span> },
                { key: 'VersionName', label: 'Phiên bản' },
                { key: 'Price', label: 'Giá niêm yết', align: 'right', render: r => <b>{fmtVnd(r.Price)}</b> },
                { key: 'Capacity', label: 'Động cơ (L)' },
                { key: 'Gear', label: 'Hộp số' }
              ]}
            />
          </div>
          <div className="card">
            <h2>Thông số kỹ thuật chi tiết</h2>
            <DataTable
              rows={filt(carsData.SpecDetails?.Items || [])}
              pageSize={5}
              onRowClick={r => setDrawerItem({ kind: 'spec', data: r })}
              columns={[
                { key: 'Id', label: 'Mã', render: r => <span className="mono">{r.Id}</span> },
                { key: 'VersionId', label: 'VerId', render: r => <span className="mono">{r.VersionId}</span> },
                { key: 'Name', label: 'Chỉ tiêu' },
                { key: 'Value', label: 'Giá trị' }
              ]}
            />
            <h2 style={{ marginTop: 16 }}>Đặc tính ({carsData.Properties?.ItemCount ?? 0}) &amp; Màu xe ({carsData.Colors?.ItemCount ?? 0})</h2>
            <DataTable
              rows={filt(carsData.Colors?.Items || [])}
              pageSize={5}
              onRowClick={r => setDrawerItem({ kind: 'color', data: r })}
              columns={[
                { key: 'CarId', label: 'CarId', render: r => <span className="mono">{r.CarId}</span> },
                { key: 'ColorName', label: 'Màu xe' },
                { key: 'Image', label: 'Ảnh đại diện' },
                { key: 'Image360List', label: 'Số ảnh 360', render: r => `${(r.Image360List || []).length} góc` }
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'fees' && (
        <>
          {onRoadCalc && (
            <div className="card">
              <h2>Dự toán Giá lăn bánh tự động</h2>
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
              <h2>Biểu phí theo khu vực ({areaFees.length})</h2>
              <DataTable
                rows={areaFees}
                pageSize={6}
                onRowClick={r => setDrawerItem({ kind: 'fee', data: r })}
                columns={[
                  { key: 'Name', label: 'Khu vực' },
                  { key: 'StampDuty', label: 'Trước bạ (%)', align: 'right', render: r => `${r.StampDuty}%` },
                  { key: 'RegistrationFee', label: 'Phí biển số', align: 'right', render: r => fmtVnd(r.RegistrationFee) }
                ]}
              />
            </div>
            <div className="card">
              <h2>Các khoản phí lăn bánh khác ({otherFees.length})</h2>
              <DataTable
                rows={otherFees}
                pageSize={6}
                onRowClick={r => setDrawerItem({ kind: 'fee', data: r })}
                columns={[
                  { key: 'FeeName', label: 'Khoản phí' },
                  { key: 'FeeValue', label: 'Số tiền', align: 'right', render: r => fmtVnd(r.FeeValue) }
                ]}
              />
            </div>
          </div>
        </>
      )}

      {tab === '360' && (
        <div className="card">
          <h2>Thư viện màu &amp; ảnh 360 độ ({imgs360.length})</h2>
          <DataTable
            rows={filt(imgs360)}
            pageSize={8}
            onRowClick={r => setDrawerItem({ kind: '360', data: r })}
            columns={[
              { key: 'CarId', label: 'CarId', render: r => <span className="mono">{r.CarId}</span> },
              { key: 'Color', label: 'Mã màu', render: r => <span className="mono">{r.Color}</span> },
              { key: 'ColorName', label: 'Tên màu xe', render: r => <b>{r.ColorName}</b> },
              { key: 'Image', label: 'Ảnh chính' },
              { key: 'Image360List', label: 'Số góc 360', render: r => `${(r.Image360List || []).length} góc` }
            ]}
          />
        </div>
      )}

      {tab === 'web-news' && (
        <>
          <form className="card" onSubmit={createNews}>
            <h2>Đăng tin tức Website mới</h2>
            <div className="form-grid">
              <div className="field"><label>Tiêu đề *</label><input required value={newsForm.Title} onChange={e => setNewsForm({ ...newsForm, Title: e.target.value })} /></div>
              <div className="field"><label>Nhóm tin</label><input value={newsForm.Type} onChange={e => setNewsForm({ ...newsForm, Type: e.target.value })} /></div>
              <div className="field"><label>Mã đại lý</label><input value={newsForm.DealerCode} onChange={e => setNewsForm({ ...newsForm, DealerCode: e.target.value })} /></div>
              <div className="field"><label>Mô tả ngắn</label><input value={newsForm.Description} onChange={e => setNewsForm({ ...newsForm, Description: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Đăng bài viết</button></div>
          </form>
          <div className="card">
            <h2>Tin tức Website Hyundai ({webNews.length})</h2>
            <DataTable
              rows={filt(webNews)}
              pageSize={6}
              onRowClick={r => setDrawerItem({ kind: 'web-news', data: r })}
              columns={[
                { key: 'Id', label: 'ID', render: r => <span className="mono">{r.Id}</span> },
                { key: 'Title', label: 'Tiêu đề', render: r => <b>{r.Title}</b> },
                { key: 'Type', label: 'Nhóm tin' },
                { key: 'DealerName', label: 'Đại lý' },
                { key: 'PublishDateTime', label: 'Ngày đăng', render: r => <span className="tnum">{r.PublishDateTime}</span> }
              ]}
              renderActions={r => <button type="button" className="danger sm" onClick={() => deleteNews(r.Id)}>Xóa</button>}
            />
          </div>
        </>
      )}

      {tab === 'tablet-news' && (
        <div className="card">
          <h2>Tin tức Showroom Tablet ({tabletNews.length})</h2>
          <DataTable
            rows={filt(tabletNews)}
            pageSize={6}
            onRowClick={r => setDrawerItem({ kind: 'tablet-news', data: r })}
            columns={[
              { key: 'Id', label: 'ID', render: r => <span className="mono">{r.Id}</span> },
              { key: 'Title', label: 'Tiêu đề', render: r => <b>{r.Title}</b> },
              { key: 'Type', label: 'Loại' },
              { key: 'Description', label: 'Mô tả' },
              { key: 'LogLUDateTime', label: 'Cập nhật', render: r => <span className="tnum">{r.LogLUDateTime}</span> }
            ]}
          />
        </div>
      )}

      {renderDrawer()}
    </div>
  );
}
