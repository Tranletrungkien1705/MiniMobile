/**
 * @fileoverview Màn hình Showroom Xe Hyundai, Dự toán Lăn bánh, Ảnh 360° và Tin tức.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, callGateway, exportTable, fmtVnd, stripHtmlErr } from '../api';
import DataTable from '../components/DataTable';
import DetailDrawer from '../components/DetailDrawer';
import { useVinaPageExport } from '../vinacore-ui/index.js';

function splitMediaList(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return [];
  return s.split(/(?:\r?\n|;\s*(?=https?:|data:|\/)|,\s*(?=https?:|data:|\/))/i).map(x => x.trim()).filter(Boolean);
}

function isVideoMediaSrc(src = '') {
  const s = String(src || '').trim();
  return /^data:video\//i.test(s) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(s);
}

function isPdfMediaSrc(src = '') {
  const s = String(src || '').trim();
  return /^data:application\/pdf/i.test(s) || /\.pdf(\?|$)/i.test(s);
}

function buildCarSvgDataUrl(modelCode = '', name = '') {
  const code = String(modelCode || 'HYUNDAI').slice(0, 12).replace(/[<>&"']/g, '');
  const label = String(name || 'Showroom Hyundai').slice(0, 24).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 170"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#001d3d"/><stop offset="100%" stop-color="#0b4a8b"/></linearGradient></defs><rect width="320" height="170" rx="12" fill="url(#bg)"/><path d="M54 114 C58 98 76 88 100 84 L134 62 C148 55 174 53 200 56 L242 64 C258 68 272 80 282 94 L294 102 C298 108 296 118 290 122 L60 122 Z" fill="#38bdf8" fill-opacity="0.88"/><circle cx="102" cy="122" r="18" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/><circle cx="236" cy="122" r="18" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/><text x="16" y="28" fill="#fff" font-family="Segoe UI,Arial,sans-serif" font-size="14" font-weight="800">${code}</text><text x="16" y="46" fill="#bae6fd" font-family="Segoe UI,Arial,sans-serif" font-size="10.5" font-weight="600">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getCarMediaExtras(modelKey) {
  if (!modelKey) return { imageUrl: '', mediaUrls: '' };
  try {
    const raw = localStorage.getItem(`minimobile_car_media_${String(modelKey).toUpperCase()}`);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('[VinaCore] localStorage read failed:', err?.message || err);
  }
  return { imageUrl: '', mediaUrls: '' };
}

function saveCarMediaExtras(modelKey, extras) {
  if (!modelKey) return;
  try {
    localStorage.setItem(`minimobile_car_media_${String(modelKey).toUpperCase()}`, JSON.stringify(extras || {}));
  } catch (err) {
    console.warn('[VinaCore] localStorage write failed:', err?.message || err);
  }
}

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
  const [testDrives, setTestDrives] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [tdForm, setTdForm] = useState({ CustomerName: '', CustomerMobile: '', DriverLicenseNo: '', ModelCode: 'IONIQ5', DealerCode: 'HTC.HN01', PreferredDate: '2026-10-15', PreferredTime: '09:30', Note: '' });
  const [quoteCust, setQuoteCust] = useState({ CustomerName: '', CustomerMobile: '' });
  const [carForm, setCarForm] = useState({ Id: 0, ModelCode: '', Name: '', CategoryName: 'SUV', FuelType: 'ICE', Slogan: '', ImageUrl: '', MediaUrls: '' });
  const [angleDeg, setAngleDeg] = useState(0);
  const [selected360Idx, setSelected360Idx] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);
  const [drawerItem, setDrawerItem] = useState(null);
  const [flash, setFlash] = useState(null);
  const [mediaAssets, setMediaAssets] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaTick, setMediaTick] = useState(0);

  const loadMedia = async () => {
    try {
      const r = await apiGet('/api/v1/media?entityType=showroom');
      setMediaAssets(r.items || []);
    } catch (err) { console.warn('[VinaCore]', err?.message || err); }
  };

  const handleUploadImage = async (e, entityKey = '') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('entityType', 'showroom');
      fd.append('entityKey', entityKey || 'GALLERY');
      fd.append('title', file.name);
      const res = await fetch('/api/v1/media/upload', { method: 'POST', body: fd, credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tải ảnh thất bại.');
      setFlash({ ok: true, msg: `Đã tải lên & lưu bền vững ảnh "${data.fileName}" vào cơ sở dữ liệu.` });
      await loadMedia();
    } catch (err) {
      setFlash({ ok: false, msg: err.message });
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  useEffect(() => { loadMedia(); }, []);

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
      } else if (t === 'test-drive') {
        const [tdRes, qtRes] = await Promise.all([
          apiGet('/api/v1/showroom/test-drives'),
          apiGet('/api/v1/showroom/quotations')
        ]);
        setTestDrives(tdRes.items || []);
        setQuotations(qtRes.items || []);
      }
    } catch (e) {
      setFlash({ ok: false, msg: e.message });
    }
  };

  useEffect(() => { loadData(tab); }, [tab]);
  useEffect(() => {
    if (!autoSpin) return undefined;
    const timer = setInterval(() => setAngleDeg(d => (d + 30) % 360), 700);
    return () => clearInterval(timer);
  }, [autoSpin]);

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

  const saveCar = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/showroom/cars', { ...carForm, CategoryId: 1, HasTestDrive: 1, FlagActive: 1 });
      saveCarMediaExtras(carForm.ModelCode, { imageUrl: carForm.ImageUrl || '', mediaUrls: carForm.MediaUrls || '' });
      setMediaTick(t => t + 1);
      setFlash({ ok: true, msg: r.message });
      setCarForm({ Id: 0, ModelCode: '', Name: '', CategoryName: 'SUV', FuelType: 'ICE', Slogan: '', ImageUrl: '', MediaUrls: '' });
      await loadData('cars');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const saveQuotation = async (e) => {
    e.preventDefault();
    if (!quoteCust.CustomerName.trim()) {
      setFlash({ ok: false, msg: 'Vui lòng nhập Tên khách hàng để lưu báo giá.' });
      return;
    }
    try {
      const r = await apiPost('/api/v1/showroom/quotations', {
        CustomerName: quoteCust.CustomerName,
        CustomerMobile: quoteCust.CustomerMobile,
        VersionId: Number(selectedVerId),
        AreaId: Number(selectedAreaId),
        DealerCode: 'HTC.HN01'
      });
      setFlash({ ok: true, msg: r.message });
      setQuoteCust({ CustomerName: '', CustomerMobile: '' });
      const qtRes = await apiGet('/api/v1/showroom/quotations');
      setQuotations(qtRes.items || []);
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const createTestDrive = async (e) => {
    e.preventDefault();
    try {
      const r = await apiPost('/api/v1/showroom/test-drives', tdForm);
      setFlash({ ok: true, msg: r.message });
      setTdForm({ CustomerName: '', CustomerMobile: '', DriverLicenseNo: '', ModelCode: 'IONIQ5', DealerCode: 'HTC.HN01', PreferredDate: '2026-10-15', PreferredTime: '09:30', Note: '' });
      await loadData('test-drive');
    } catch (err) { setFlash({ ok: false, msg: err.message }); }
  };

  const onRoadCalc = useMemo(() => {
    const vers = carsData?.Versions?.Items || [];
    const cars = carsData?.Cars?.Items || [];
    const ver = vers.find(v => String(v.Id) === String(selectedVerId));
    const car = cars.find(c => c.Id === ver?.CarId);
    const area = areaFees.find(a => String(a.Id) === String(selectedAreaId));
    if (!ver || !area) return null;
    const fuelType = (car?.FuelType || (car?.ModelCode === 'IONIQ5' ? 'BEV' : 'ICE')).toUpperCase();
    const isEv = fuelType === 'BEV';
    const stampRate = isEv ? 0 : Number(area.StampDuty || 0);
    const basePrice = Number(ver.Price || 0);
    const stampDuty = Math.round(basePrice * (stampRate / 100));
    const regFee = Number(area.RegistrationFee || 0);
    const extraTotal = otherFees.reduce((s, o) => s + Number(o.FeeValue || 0), 0);
    return {
      verName: ver.VersionName,
      areaName: area.Name,
      fuelType,
      isEv,
      stampRate,
      basePrice,
      stampDuty,
      regFee,
      extraTotal,
      total: basePrice + stampDuty + regFee + extraTotal
    };
  }, [carsData, areaFees, otherFees, selectedVerId, selectedAreaId]);

  const q = (globalSearch || '').trim().toLowerCase();
  const filt = (arr) => !q ? arr : arr.filter(x => JSON.stringify(x).toLowerCase().includes(q));

  useVinaPageExport({
    title: tab === 'fees'
      ? 'Biểu phí & Giá lăn bánh EV 0% LPTB'
      : tab === '360'
        ? 'Thư viện Ảnh 360° Showroom'
        : tab === 'test-drive'
          ? 'Lái thử & Báo giá Lăn bánh'
          : tab === 'web-news'
            ? 'Tin tức Website Hyundai'
            : tab === 'tablet-news'
              ? 'Tin tức Showroom Tablet'
              : 'Danh sách Xe & Thông số Showroom',
    onExportExcel: () => {
      if (tab === 'fees') {
        return exportTable('xlsx', {
          title: 'Biểu phí Trước bạ & Lăn bánh theo Khu vực',
          subtitle: `Khu vực: ${areaFees.length} · Phí khác: ${otherFees.length}`,
          fileName: 'bieu-phi-lan-banh-khu-vuc',
          columns: [
            { key: 'Name', label: 'Khu vực' },
            { key: 'StampDuty', label: 'Trước bạ (%)', align: 'right' },
            { key: 'RegistrationFee', label: 'Phí biển số (VNĐ)', align: 'right' }
          ],
          rows: areaFees
        });
      }
      if (tab === '360') {
        return exportTable('xlsx', {
          title: 'Thư viện Màu xe & Ảnh 360 độ Showroom',
          subtitle: `Tổng ${imgs360.length} cấu hình màu`,
          fileName: 'thu-vien-anh-360-showroom',
          columns: [
            { key: 'CarId', label: 'CarId' },
            { key: 'Color', label: 'Mã màu' },
            { key: 'ColorName', label: 'Tên màu xe' },
            { key: 'Image', label: 'Ảnh chính' },
            { key: 'FrameCount', label: 'Số góc 360', align: 'right' }
          ],
          rows: imgs360.map(r => ({ ...r, FrameCount: (r.Image360List || []).length }))
        });
      }
      if (tab === 'test-drive') {
        return exportTable('xlsx', {
          title: 'Danh sách Lịch Lái thử & Báo giá Showroom',
          subtitle: `Lái thử: ${testDrives.length} · Báo giá: ${quotations.length}`,
          fileName: 'lai-thu-va-bao-gia-showroom',
          columns: [
            { key: 'BookingNo', label: 'Mã phiếu' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'ModelCode', label: 'Dòng xe' },
            { key: 'PreferredDate', label: 'Ngày hẹn' },
            { key: 'DealerCode', label: 'Đại lý' },
            { key: 'Status', label: 'Trạng thái' }
          ],
          rows: testDrives
        });
      }
      if (tab === 'web-news') {
        return exportTable('xlsx', {
          title: 'Tin tức Website Hyundai',
          subtitle: `Tổng ${webNews.length} bài viết`,
          fileName: 'tin-tuc-website-hyundai',
          columns: [
            { key: 'Id', label: 'ID' },
            { key: 'Title', label: 'Tiêu đề' },
            { key: 'Type', label: 'Nhóm tin' },
            { key: 'DealerName', label: 'Đại lý' },
            { key: 'PublishDateTime', label: 'Ngày đăng' }
          ],
          rows: webNews
        });
      }
      if (tab === 'tablet-news') {
        return exportTable('xlsx', {
          title: 'Tin tức Showroom Tablet',
          subtitle: `Tổng ${tabletNews.length} bài viết`,
          fileName: 'tin-tuc-showroom-tablet',
          columns: [
            { key: 'Id', label: 'ID' },
            { key: 'Title', label: 'Tiêu đề' },
            { key: 'Type', label: 'Loại' },
            { key: 'Description', label: 'Mô tả' },
            { key: 'LogLUDateTime', label: 'Cập nhật' }
          ],
          rows: tabletNews
        });
      }
      const cars = carsData?.Cars?.Items || [];
      return exportTable('xlsx', {
        title: 'Danh mục Dòng xe & Phiên bản Hyundai Showroom',
        subtitle: `Tổng ${cars.length} dòng xe · ${carsData?.Versions?.ItemCount || 0} phiên bản`,
        fileName: 'danh-sach-xe-showroom',
        columns: [
          { key: 'Id', label: 'ID' },
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'Name', label: 'Tên xe' },
          { key: 'FuelType', label: 'Nhiên liệu' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        rows: cars
      });
    },
    onExportPdf: () => {
      if (tab === 'fees') {
        return exportTable('pdf', {
          title: 'BIỂU PHÍ LĂN BÁNH THEO KHU VỰC (EV 0% LPTB)',
          subtitle: `Tổng ${areaFees.length} khu vực áp dụng`,
          fileName: 'bieu-phi-lan-banh-khu-vuc',
          columns: [
            { key: 'Name', label: 'Khu vực' },
            { key: 'StampDuty', label: 'Trước bạ (%)', align: 'right' },
            { key: 'RegFeeStr', label: 'Phí biển số', align: 'right' }
          ],
          rows: areaFees.map(a => ({ ...a, RegFeeStr: fmtVnd(a.RegistrationFee) }))
        });
      }
      if (tab === '360') {
        return exportTable('pdf', {
          title: 'THƯ VIỆN MÀU XE & ẢNH 360° SHOWROOM',
          subtitle: `Tổng ${imgs360.length} cấu hình màu`,
          fileName: 'thu-vien-anh-360-showroom',
          columns: [
            { key: 'CarId', label: 'CarId' },
            { key: 'Color', label: 'Mã màu' },
            { key: 'ColorName', label: 'Tên màu xe' },
            { key: 'FrameCount', label: 'Số góc 360', align: 'right' }
          ],
          rows: imgs360.map(r => ({ ...r, FrameCount: (r.Image360List || []).length }))
        });
      }
      if (tab === 'test-drive') {
        return exportTable('pdf', {
          title: 'LỊCH LÁI THỬ & BÁO GIÁ LĂN BÁNH',
          subtitle: `Lái thử: ${testDrives.length} · Báo giá: ${quotations.length}`,
          fileName: 'lai-thu-va-bao-gia-showroom',
          columns: [
            { key: 'BookingNo', label: 'Mã phiếu' },
            { key: 'CustomerName', label: 'Khách hàng' },
            { key: 'ModelCode', label: 'Dòng xe' },
            { key: 'PreferredDate', label: 'Ngày hẹn' },
            { key: 'Status', label: 'Trạng thái' }
          ],
          rows: testDrives
        });
      }
      if (tab === 'web-news') {
        return exportTable('pdf', {
          title: 'TIN TỨC WEBSITE HYUNDAI',
          subtitle: `Tổng ${webNews.length} bài viết`,
          fileName: 'tin-tuc-website-hyundai',
          columns: [
            { key: 'Id', label: 'ID' },
            { key: 'Title', label: 'Tiêu đề' },
            { key: 'Type', label: 'Nhóm tin' },
            { key: 'DealerName', label: 'Đại lý' },
            { key: 'PublishDateTime', label: 'Ngày đăng' }
          ],
          rows: webNews
        });
      }
      if (tab === 'tablet-news') {
        return exportTable('pdf', {
          title: 'TIN TỨC SHOWROOM TABLET',
          subtitle: `Tổng ${tabletNews.length} bài viết`,
          fileName: 'tin-tuc-showroom-tablet',
          columns: [
            { key: 'Id', label: 'ID' },
            { key: 'Title', label: 'Tiêu đề' },
            { key: 'Type', label: 'Loại' },
            { key: 'LogLUDateTime', label: 'Cập nhật' }
          ],
          rows: tabletNews
        });
      }
      const cars = carsData?.Cars?.Items || [];
      return exportTable('pdf', {
        title: 'DANH SÁCH XE & THÔNG SỐ SHOWROOM',
        subtitle: `Tổng ${cars.length} dòng xe`,
        fileName: 'danh-sach-xe-showroom',
        columns: [
          { key: 'ModelCode', label: 'Mã Model' },
          { key: 'Name', label: 'Tên xe' },
          { key: 'FuelType', label: 'Nhiên liệu' },
          { key: 'CategoryName', label: 'Phân khúc' }
        ],
        rows: cars
      });
    }
  }, [tab, carsData, areaFees, otherFees, imgs360, testDrives, quotations, webNews, tabletNews]);

  const renderDrawer = () => {
    if (!drawerItem) return null;
    const { kind, data } = drawerItem;

    if (kind === 'car') {
      const vers = (carsData?.Versions?.Items || []).filter(v => v.CarId === data.Id);
      const extras = getCarMediaExtras(data.ModelCode || `CAR-${data.Id}`);
      const primaryImg = splitMediaList(extras.imageUrl)[0]
        || mediaAssets.find(m => m.entityKey === `CAR-${data.Id}` || m.entityKey === data.ModelCode)?.url
        || buildCarSvgDataUrl(data.ModelCode, data.Name);
      const carMediaItems = splitMediaList(extras.mediaUrls);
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
              title: 'Hình ảnh, Video giới thiệu & Catalogue PDF',
              custom: (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <img
                    src={primaryImg}
                    alt={data.Name}
                    style={{ width: '100%', maxWidth: 420, height: 190, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)', background: '#001d3d' }}
                    onError={(e) => {
                      const fb = buildCarSvgDataUrl(data.ModelCode, data.Name);
                      if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      style={{ flex: 1, minWidth: 200 }}
                      value={extras.imageUrl}
                      onChange={(e) => {
                        saveCarMediaExtras(data.ModelCode, { ...extras, imageUrl: e.target.value });
                        setMediaTick(t => t + 1);
                      }}
                      placeholder="URL ảnh đại diện xe (https://, /api/v1/media/... hoặc data:image/...)"
                    />
                    <label className="btn ghost xs" style={{ margin: 0, cursor: 'pointer' }}>
                      + Tải ảnh xe
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleUploadImage(e, data.ModelCode || `CAR-${data.Id}`)} />
                    </label>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      style={{ flex: 1, minWidth: 200 }}
                      value={extras.mediaUrls}
                      onChange={(e) => {
                        saveCarMediaExtras(data.ModelCode, { ...extras, mediaUrls: e.target.value });
                        setMediaTick(t => t + 1);
                      }}
                      placeholder="URL Video MP4/WebM hoặc Brochure PDF (ngăn cách ; hoặc xuống dòng)"
                    />
                    <label className="btn ghost xs" style={{ margin: 0, cursor: 'pointer' }}>
                      + Chọn Video / PDF
                      <input
                        type="file"
                        accept="video/mp4,video/webm,.pdf,application/pdf,image/*"
                        style={{ display: 'none' }}
                        onChange={(ev) => {
                          const file = ev.target.files?.[0];
                          ev.target.value = '';
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const val = String(reader.result || '');
                            saveCarMediaExtras(data.ModelCode, {
                              ...extras,
                              mediaUrls: extras.mediaUrls ? `${extras.mediaUrls}\n${val}` : val,
                            });
                            setMediaTick(t => t + 1);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>
                  {carMediaItems.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {carMediaItems.map((src, idx) =>
                        isVideoMediaSrc(src) ? (
                          <video key={idx} src={src} controls preload="metadata" style={{ width: '100%', maxHeight: 210, borderRadius: 10, background: '#0f172a' }} />
                        ) : isPdfMediaSrc(src) ? (
                          <a key={idx} href={src} target="_blank" rel="noreferrer" className="btn ghost xs">Brochure PDF #{idx + 1} ↗</a>
                        ) : (
                          <img key={idx} src={src} alt={`Ảnh xe ${idx + 1}`} style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                        )
                      )}
                    </div>
                  )}
                </div>
              )
            },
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
          <div className="provenance">Danh mục dòng xe &amp; thông số · Dự toán lăn bánh (0% LPTB EV) · Trình xoay 360° · Đặt Lái thử &amp; Báo giá</div>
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
          { k: 'test-drive', l: '4. Lái thử & Báo giá' },
          { k: 'web-news', l: '5. Tin tức Website' },
          { k: 'tablet-news', l: '6. Tin tức Showroom Tablet' }
        ].map(t => (
          <button key={t.k} type="button" className={`tab ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'cars' && carsData && (
        <>
          <form className="card" onSubmit={saveCar}>
            <h2>{carForm.Id ? `Cập nhật dòng xe ${carForm.ModelCode}` : 'Quản trị Danh mục Dòng xe Showroom (CRUD)'}</h2>
            <div className="form-grid">
              <div className="field"><label>Mã Model *</label><input required disabled={Boolean(carForm.Id)} value={carForm.ModelCode} onChange={e => setCarForm({ ...carForm, ModelCode: e.target.value })} placeholder="VD: IONIQ6" /></div>
              <div className="field"><label>Tên dòng xe *</label><input required value={carForm.Name} onChange={e => setCarForm({ ...carForm, Name: e.target.value })} placeholder="Hyundai IONIQ 6" /></div>
              <div className="field"><label>Phân khúc</label><input value={carForm.CategoryName} onChange={e => setCarForm({ ...carForm, CategoryName: e.target.value })} /></div>
              <div className="field"><label>Truyền động</label><select value={carForm.FuelType} onChange={e => setCarForm({ ...carForm, FuelType: e.target.value })}><option value="ICE">ICE (Xăng/Dầu)</option><option value="HEV">HEV (Hybrid)</option><option value="BEV">BEV (Thuần điện · 0% LPTB)</option></select></div>
              <div className="field"><label>Khẩu hiệu</label><input value={carForm.Slogan} onChange={e => setCarForm({ ...carForm, Slogan: e.target.value })} /></div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label>Ảnh đại diện dòng xe (URL hoặc chọn tệp)</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input style={{ flex: 1, minWidth: 220 }} value={carForm.ImageUrl} onChange={e => setCarForm({ ...carForm, ImageUrl: e.target.value })} placeholder="https://, /api/v1/media/... hoặc data:image/..." />
                  <label className="btn ghost sm" style={{ margin: 0, cursor: 'pointer' }}>
                    + Chọn ảnh
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={ev => {
                        const file = ev.target.files?.[0];
                        ev.target.value = '';
                        if (!file) return;
                        const rd = new FileReader();
                        rd.onload = () => setCarForm(f => ({ ...f, ImageUrl: String(rd.result || '') }));
                        rd.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>
                {carForm.ImageUrl && (
                  <img src={splitMediaList(carForm.ImageUrl)[0] || carForm.ImageUrl} alt="Xem trước ảnh xe" style={{ marginTop: 8, width: 150, height: 84, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                )}
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label>Video TVC / Brochure PDF đính kèm</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input style={{ flex: 1, minWidth: 220 }} value={carForm.MediaUrls} onChange={e => setCarForm({ ...carForm, MediaUrls: e.target.value })} placeholder="Dán URL Video MP4/WebM hoặc PDF (ngăn cách ; hoặc xuống dòng)..." />
                  <label className="btn ghost sm" style={{ margin: 0, cursor: 'pointer' }}>
                    + Chọn Video / PDF
                    <input
                      type="file"
                      accept="video/mp4,video/webm,.pdf,application/pdf,image/*"
                      style={{ display: 'none' }}
                      onChange={ev => {
                        const file = ev.target.files?.[0];
                        ev.target.value = '';
                        if (!file) return;
                        const rd = new FileReader();
                        rd.onload = () => {
                          const v = String(rd.result || '');
                          setCarForm(f => ({ ...f, MediaUrls: f.MediaUrls ? `${f.MediaUrls}\n${v}` : v }));
                        };
                        rd.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>
                {carForm.MediaUrls && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    {splitMediaList(carForm.MediaUrls).map((src, idx) =>
                      isVideoMediaSrc(src) ? (
                        <video key={idx} src={src} controls preload="metadata" style={{ maxWidth: 280, maxHeight: 160, borderRadius: 8, background: '#0f172a' }} />
                      ) : isPdfMediaSrc(src) ? (
                        <a key={idx} href={src} target="_blank" rel="noreferrer" className="btn ghost xs">Tài liệu PDF #{idx + 1} ↗</a>
                      ) : (
                        <img key={idx} src={src} alt={`Ảnh xe ${idx + 1}`} style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="toolbar" style={{ marginTop: 10 }}>
              <button type="submit">{carForm.Id ? 'Lưu cập nhật xe' : '+ Thêm dòng xe'}</button>
              {carForm.Id > 0 && <button type="button" className="ghost sm" onClick={() => setCarForm({ Id: 0, ModelCode: '', Name: '', CategoryName: 'SUV', FuelType: 'ICE', Slogan: '', ImageUrl: '', MediaUrls: '' })}>Hủy</button>}
            </div>
          </form>
          <div className="grid-2" data-media-tick={mediaTick}>
          <div className="card">
            <h2>Dòng xe Hyundai ({carsData.Cars?.ItemCount ?? 0})</h2>
            <DataTable
              rows={filt(carsData.Cars?.Items || [])}
              onRowClick={r => setDrawerItem({ kind: 'car', data: r })}
              columns={[
                {
                  key: 'Thumb',
                  label: 'Ảnh xe',
                  render: r => {
                    const ex = getCarMediaExtras(r.ModelCode);
                    const src = splitMediaList(ex.imageUrl)[0]
                      || mediaAssets.find(m => m.entityKey === `CAR-${r.Id}` || m.entityKey === r.ModelCode)?.url
                      || `/api/v1/media/car-svg/${encodeURIComponent(r.ModelCode || 'HYUNDAI')}?angle=30`;
                    return (
                      <img
                        src={src}
                        alt={r.Name}
                        style={{ width: 72, height: 42, objectFit: 'cover', borderRadius: 6, display: 'block', background: '#001d3d' }}
                        onError={(e) => {
                          const fb = buildCarSvgDataUrl(r.ModelCode, r.Name);
                          if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                        }}
                      />
                    );
                  }
                },
                { key: 'ModelCode', label: 'Mã dòng xe', render: r => <b className="mono">{r.ModelCode}</b> },
                { key: 'Name', label: 'Tên xe' },
                { key: 'FuelType', label: 'Nhiên liệu', render: r => <span className={`badge ${r.FuelType === 'BEV' ? 'ok' : r.FuelType === 'HEV' ? 'info' : 'neutral'}`}>{r.FuelType || 'ICE'}</span> },
                { key: 'CategoryName', label: 'Phân khúc' }
              ]}
              renderActions={r => {
                const ex = getCarMediaExtras(r.ModelCode);
                return <button type="button" className="ghost xs" onClick={() => setCarForm({ ...r, ImageUrl: ex.imageUrl || '', MediaUrls: ex.mediaUrls || '' })}>Sửa</button>;
              }}
            />
            <h2 style={{ marginTop: 16 }}>Phiên bản &amp; Giá niêm yết ({carsData.Versions?.ItemCount ?? 0})</h2>
            <DataTable
              rows={filt(carsData.Versions?.Items || [])}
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
        </>
      )}

      {tab === 'fees' && (
        <>
          {onRoadCalc && (
            <div className="card">
              <h2>
                <span>Dự toán Giá lăn bánh tự động {onRoadCalc.isEv && <span className="badge ok" style={{ marginLeft: 8 }}>Miễn 100% LPTB (Xe điện BEV — NĐ 51/2025/NĐ-CP)</span>}</span>
              </h2>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Phiên bản xe</label>
                  <select value={selectedVerId} onChange={e => setSelectedVerId(e.target.value)}>
                    {(carsData?.Versions?.Items || []).length === 0 && <option value="">-- Chưa có phiên bản xe --</option>}
                    {(carsData?.Versions?.Items || []).map(v => <option key={v.Id} value={v.Id}>{v.VersionName} — {fmtVnd(v.Price)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Khu vực đăng ký</label>
                  <select value={selectedAreaId} onChange={e => setSelectedAreaId(e.target.value)}>
                    {areaFees.length === 0 && <option value="">-- Chưa có biểu phí khu vực --</option>}
                    {areaFees.map(a => <option key={a.Id} value={a.Id}>{a.Name} (Trước bạ {a.StampDuty}%)</option>)}
                  </select>
                </div>
              </div>
              <div className="kpi-grid" style={{ marginBottom: 12 }}>
                <div className="kpi"><div className="kpi-label">Giá niêm yết</div><div className="kpi-val">{fmtVnd(onRoadCalc.basePrice)}</div></div>
                <div className="kpi"><div className="kpi-label">Thuế trước bạ ({onRoadCalc.stampRate}%)</div><div className="kpi-val" style={onRoadCalc.isEv ? { color: 'var(--ok)' } : undefined}>{fmtVnd(onRoadCalc.stampDuty)}</div></div>
                <div className="kpi"><div className="kpi-label">Phí biển số + Phí khác</div><div className="kpi-val">{fmtVnd(onRoadCalc.regFee + onRoadCalc.extraTotal)}</div></div>
                <div className="kpi"><div className="kpi-label">Tổng lăn bánh dự kiến</div><div className="kpi-val" style={{ color: 'var(--ok)' }}>{fmtVnd(onRoadCalc.total)}</div></div>
              </div>
              <form className="toolbar" onSubmit={saveQuotation} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <input placeholder="Tên khách hàng nhận báo giá *" value={quoteCust.CustomerName} onChange={e => setQuoteCust({ ...quoteCust, CustomerName: e.target.value })} style={{ maxWidth: 240 }} />
                <input placeholder="Số điện thoại" value={quoteCust.CustomerMobile} onChange={e => setQuoteCust({ ...quoteCust, CustomerMobile: e.target.value })} style={{ maxWidth: 160 }} />
                <button type="submit">+ Lưu Báo giá</button>
              </form>
            </div>
          )}
          <div className="grid-2">
            <div className="card">
              <h2>Biểu phí theo khu vực ({areaFees.length})</h2>
              <DataTable
                rows={areaFees}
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
        <>
          {imgs360.length > 0 && (() => {
            const activeColor = imgs360[selected360Idx] || imgs360[0];
            const frames = activeColor.Image360List || [activeColor.Image];
            const frameIndex = Math.floor((angleDeg / 360) * frames.length) % Math.max(1, frames.length);
            return (
              <div className="card">
                <h2>Trình xoay Showroom 360° Tương tác — {activeColor.ColorName}</h2>
                <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <select value={selected360Idx} onChange={e => setSelected360Idx(Number(e.target.value))} style={{ maxWidth: 280 }}>
                    {imgs360.map((c, idx) => <option key={`${c.CarId}-${c.Color}`} value={idx}>CarId #{c.CarId} — {c.ColorName}</option>)}
                  </select>
                  <button type="button" className="ghost sm" onClick={() => setAngleDeg(d => (d - 30 + 360) % 360)}>⟲ Xoay trái</button>
                  <input type="range" min="0" max="330" step="30" value={angleDeg} onChange={e => setAngleDeg(Number(e.target.value))} style={{ width: 200 }} aria-label="Góc xoay 360 độ" />
                  <button type="button" className="ghost sm" onClick={() => setAngleDeg(d => (d + 30) % 360)}>Xoay phải ⟳</button>
                  <button type="button" className={autoSpin ? 'warn sm' : 'secondary sm'} onClick={() => setAutoSpin(s => !s)}>
                    {autoSpin ? 'Tạm dừng xoay' : 'Tự động xoay 360°'}
                  </button>
                  <span className="badge info">Góc: {angleDeg}° · Frame {frameIndex + 1}/{Math.max(1, frames.length)}</span>
                </div>
                <div style={{ marginTop: 12, padding: 18, borderRadius: 12, background: 'linear-gradient(135deg,#002c5f 0%,#0b4a8b 100%)', color: '#fff', display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', alignItems: 'center', gap: 16 }}>
                  <div style={{ textAlign: 'center' }}>
                    <img
                      src={mediaAssets.find(m => m.entityKey === `CAR-${activeColor.CarId}`)?.url || `/api/v1/media/car-svg/${encodeURIComponent(activeColor.CarId === 1 ? 'IONIQ5' : activeColor.CarId === 2 ? 'SANTAFE' : activeColor.CarId === 3 ? 'TUCSON' : 'CRETA')}?color=${encodeURIComponent(activeColor.ColorName || '')}&angle=${angleDeg}`}
                      alt={`${activeColor.ColorName} góc ${angleDeg}°`}
                      style={{ width: '100%', maxWidth: 460, height: 230, objectFit: 'cover', borderRadius: 12, border: '1px solid rgba(255,255,255,0.22)', background: '#001d3d' }}
                      onError={(e) => {
                        const code = activeColor.CarId === 1 ? 'IONIQ5' : activeColor.CarId === 2 ? 'SANTAFE' : activeColor.CarId === 3 ? 'TUCSON' : 'CRETA';
                        const fb = buildCarSvgDataUrl(code, activeColor.ColorName);
                        if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                      }}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, opacity: 0.85 }}>TRÌNH XOAY SHOWROOM 360° · XE #{activeColor.CarId}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{activeColor.ColorName} — Góc nhìn {angleDeg}°</div>
                    <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 6 }}>Khung hình {frameIndex + 1}/{Math.max(1, frames.length)} · Ảnh lưu trực tiếp trong cơ sở dữ liệu</div>
                    <div style={{ marginTop: 12 }}>
                      <label className="btn secondary sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {uploadingMedia ? 'Đang tải lên...' : '+ Tải ảnh thật cho xe này'}
                        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={uploadingMedia} onChange={(e) => handleUploadImage(e, `CAR-${activeColor.CarId}`)} />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          <div className="card">
            <h2>Thư viện màu &amp; ảnh 360 độ ({imgs360.length})</h2>
            <DataTable
              rows={filt(imgs360)}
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
        </>
      )}

      {tab === 'test-drive' && (
        <>
          <form className="card" onSubmit={createTestDrive}>
            <h2>Đặt lịch Lái thử Xe Showroom</h2>
            <div className="form-grid">
              <div className="field"><label>Tên khách hàng *</label><input required value={tdForm.CustomerName} onChange={e => setTdForm({ ...tdForm, CustomerName: e.target.value })} /></div>
              <div className="field"><label>Số điện thoại</label><input value={tdForm.CustomerMobile} onChange={e => setTdForm({ ...tdForm, CustomerMobile: e.target.value })} /></div>
              <div className="field"><label>Số GPLX</label><input value={tdForm.DriverLicenseNo} onChange={e => setTdForm({ ...tdForm, DriverLicenseNo: e.target.value })} /></div>
              <div className="field"><label>Dòng xe lái thử</label><select value={tdForm.ModelCode} onChange={e => setTdForm({ ...tdForm, ModelCode: e.target.value })}><option value="IONIQ5">Hyundai IONIQ 5 (BEV)</option><option value="SANTAFE">Hyundai Santa Fe Hybrid</option><option value="TUCSON">Hyundai Tucson</option><option value="PALISADE">Hyundai Palisade</option><option value="CRETA">Hyundai Creta</option></select></div>
              <div className="field"><label>Ngày lái thử</label><input value={tdForm.PreferredDate} onChange={e => setTdForm({ ...tdForm, PreferredDate: e.target.value })} /></div>
              <div className="field"><label>Ghi chú</label><input value={tdForm.Note} onChange={e => setTdForm({ ...tdForm, Note: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button type="submit">+ Đặt lịch Lái thử</button></div>
          </form>

          <div className="grid-2">
            <div className="card">
              <h2>Danh sách Lịch Lái thử ({testDrives.length})</h2>
              <DataTable
                rows={testDrives}
                exportTitle="Danh sach Dat lich Lai thu"
                columns={[
                  { key: 'BookingNo', label: 'Mã phiếu', render: t => <b className="mono">{t.BookingNo}</b> },
                  { key: 'CustomerName', label: 'Khách hàng' },
                  { key: 'ModelCode', label: 'Dòng xe' },
                  { key: 'PreferredDate', label: 'Ngày' },
                  { key: 'Status', label: 'Trạng thái', render: t => <span className={`badge ${t.Status === 'COMPLETED' ? 'ok' : t.Status === 'CONFIRMED' ? 'info' : 'warn'}`}>{t.Status}</span> }
                ]}
              />
            </div>
            <div className="card">
              <h2>Báo giá Lăn bánh đã lưu ({quotations.length})</h2>
              <DataTable
                rows={quotations}
                exportTitle="Danh sach Bao gia Lan banh"
                columns={[
                  { key: 'QuoteNo', label: 'Số BG', render: q => <b className="mono">{q.QuoteNo}</b> },
                  { key: 'CustomerName', label: 'Khách hàng' },
                  { key: 'ModelCode', label: 'Xe' },
                  { key: 'FuelType', label: 'Nhiên liệu' },
                  { key: 'StampDutyRate', label: 'LPTB %', align: 'right', render: q => `${q.StampDutyRate}%` },
                  { key: 'OnRoadTotal', label: 'Lăn bánh', align: 'right', render: q => <b>{fmtVnd(q.OnRoadTotal)}</b> }
                ]}
              />
            </div>
          </div>
        </>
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
