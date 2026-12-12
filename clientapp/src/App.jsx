/**
 * @fileoverview Khung ứng dụng chính thống nhất (1 sidebar collapsible + Mobile Slide-Over Drawer + topbar Export) cho Hyundai Me · MiniMobile.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, authLogout, getAuthSession } from './api';
import { ModalBackdrop } from './components/BackdropOverlay';
import { CommandPalette, Icon } from './components/EnterprisePrimitives';
import {
  useVinaPageExportContext,
  VinaAppSwitcherButton,
  VinaCopilotDrawer,
  VinaLanguageSwitcher,
  VinaNotifBell,
  VinaPageExportProvider,
  VinaRowDetailHost
} from './vinacore-ui/index.js';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import MembershipRegisterPage from './pages/MembershipRegisterPage';
import ServiceOpsPage from './pages/ServiceOpsPage';
import LoyaltyPage from './pages/LoyaltyPage';
import SalesReportsPage from './pages/SalesReportsPage';
import ShowroomWebPage from './pages/ShowroomWebPage';
import SsoGatewayPage from './pages/SsoGatewayPage';
import GarageTrackerPage from './pages/GarageTrackerPage';
import MastersPushPage from './pages/MastersPushPage';
import MobilePlatformPage from './pages/MobilePlatformPage';
import {
  LoyaltyMemberDetailPage,
  MembershipDetailPage,
  ServiceRoDetailPage
} from './pages/MobileDetailPages';

function parseDetailPath(pathname) {
  const p = pathname || '/';
  const roMatch = p.match(/^\/service-ops\/ro\/([^/]+)\/?$/i);
  if (roMatch) {
    const code = decodeURIComponent(roMatch[1]);
    return { kind: 'service-ro', param: code, baseRoute: 'service-ops:ro-crud', label: `Lệnh sửa chữa ${code}` };
  }
  const memMatch = p.match(/^\/membership\/([^/]+)\/?$/i);
  if (memMatch) {
    const code = decodeURIComponent(memMatch[1]);
    return { kind: 'membership', param: code, baseRoute: 'memberships', label: `Hồ sơ Hội viên ${code}` };
  }
  const loyMatch = p.match(/^\/loyalty\/members\/([^/]+)\/?$/i);
  if (loyMatch) {
    const code = decodeURIComponent(loyMatch[1]);
    return { kind: 'loyalty-member', param: code, baseRoute: 'loyalty:cards', label: `Hội viên ${code}` };
  }
  return null;
}

const MODULES = [
  {
    id: 'ops',
    label: 'Vận hành',
    icon: 'dashboard',
    items: [
      { route: 'dashboard', page: 'dashboard', subTab: '', icon: 'dashboard', label: 'Tổng quan điều hành' },
      { route: 'appointments', page: 'appointments', subTab: '', icon: 'calendar', label: 'Đặt hẹn dịch vụ' },
      { route: 'memberships', page: 'memberships', subTab: '', icon: 'users', label: 'Duyệt đăng ký hội viên' },
      { route: 'garage:vehicles', page: 'garage', subTab: 'vehicles', icon: 'car', label: 'Gara nhiều xe (theo số khung)' }
    ]
  },
  {
    id: 'service',
    label: 'Dịch vụ 3S',
    icon: 'wrench',
    items: [
      { route: 'service-ops:ro-crud', page: 'service-ops', subTab: 'ro-crud', icon: 'wrench', label: 'Phiếu sửa chữa xưởng' },
      { route: 'garage:tracker', page: 'garage', subTab: 'tracker', icon: 'order', label: 'Tiến độ sửa chữa trực tiếp' },
      { route: 'service-ops:voc', page: 'service-ops', subTab: 'voc', icon: 'bell', label: 'Phát sinh & Khiếu nại khách hàng' },
      { route: 'service-ops:reminders', page: 'service-ops', subTab: 'reminders', icon: 'calendar', label: 'Lịch sử & Nhắc bảo dưỡng' },
      { route: 'service-ops:warranty', page: 'service-ops', subTab: 'warranty', icon: 'shield', label: 'Bảo hành & Bảo hiểm' },
      { route: 'service-ops:reviews', page: 'service-ops', subTab: 'reviews', icon: 'star', label: 'Đánh giá hài lòng dịch vụ' },
      { route: 'service-ops:serro-v1', page: 'service-ops', subTab: 'serro-v1', icon: 'order', label: 'Báo giá & Tiến độ sửa chữa' },
      { route: 'service-ops:used-v1', page: 'service-ops', subTab: 'used-v1', icon: 'users', label: 'Khách hàng đã làm dịch vụ' }
    ]
  },
  {
    id: 'loyalty',
    label: 'Hội viên & Thông báo',
    icon: 'award',
    items: [
      { route: 'loyalty:cards', page: 'loyalty', subTab: 'cards', icon: 'award', label: 'Thẻ hội viên' },
      { route: 'loyalty:points', page: 'loyalty', subTab: 'points', icon: 'chart', label: 'Điểm, Hết hạn trước xuất trước & Duyệt 2 cấp' },
      { route: 'loyalty:benefits-used', page: 'loyalty', subTab: 'benefits-used', icon: 'finance', label: 'Giao dịch & Chiết khấu' },
      { route: 'loyalty:programs', page: 'loyalty', subTab: 'programs', icon: 'layers', label: 'Chương trình ưu đãi' },
      { route: 'loyalty:ranks', page: 'loyalty', subTab: 'ranks', icon: 'shield', label: 'Hạng thẻ & Nâng hạng' },
      { route: 'push:campaigns', page: 'masters-push', subTab: 'campaigns', icon: 'bell', label: 'Chiến dịch Thông báo đẩy & Zalo ZNS' }
    ]
  },
  {
    id: 'sales',
    label: 'Showroom',
    icon: 'car',
    items: [
      { route: 'sales-reports:deals', page: 'sales-reports', subTab: 'deals', icon: 'order', label: 'Hợp đồng bán xe' },
      { route: 'sales-reports:bi10', page: 'sales-reports', subTab: 'bi10', icon: 'chart', label: '10 Báo cáo phân tích doanh nghiệp' },
      { route: 'sales-reports:reports14', page: 'sales-reports', subTab: 'reports14', icon: 'chart', label: '14 Báo cáo Hội viên & Dịch vụ' },
      { route: 'showroom:cars', page: 'showroom', subTab: 'cars', icon: 'car', label: 'Danh sách Xe & Thông số' },
      { route: 'showroom:fees', page: 'showroom', subTab: 'fees', icon: 'finance', label: 'Biểu phí & Xe điện miễn lệ phí trước bạ' },
      { route: 'showroom:test-drive', page: 'showroom', subTab: 'test-drive', icon: 'calendar', label: 'Lái thử & Báo giá' },
      { route: 'showroom:360', page: 'showroom', subTab: '360', icon: 'qr', label: 'Trình xoay 360°' },
      { route: 'showroom:web-news', page: 'showroom', subTab: 'web-news', icon: 'news', label: 'Tin tức Website' },
      { route: 'showroom:tablet-news', page: 'showroom', subTab: 'tablet-news', icon: 'news', label: 'Tin tức Máy tính bảng Showroom' }
    ]
  },
  {
    id: 'mobile',
    label: 'Nền tảng di động',
    icon: 'qr',
    items: [
      { route: 'mobile:gateway', page: 'mobile-platform', subTab: 'gateway', icon: 'qr', label: 'Cổng kết nối API di động' },
      { route: 'mobile:devices', page: 'mobile-platform', subTab: 'devices', icon: 'shield', label: 'Quản lý thiết bị & Hộp thư gửi' },
      { route: 'mobile:sync', page: 'mobile-platform', subTab: 'sync', icon: 'layers', label: 'Hàng đợi xung đột đồng bộ ngoại tuyến' },
      { route: 'mobile:releases', page: 'mobile-platform', subTab: 'releases', icon: 'chart', label: 'Phát hành ứng dụng & Nhật ký sự cố' },
      { route: 'mobile:dealer-kpi', page: 'mobile-platform', subTab: 'dealer-kpi', icon: 'dashboard', label: 'Bảng chỉ số di động đại lý' }
    ]
  },
  {
    id: 'admin',
    label: 'Danh mục & Hệ thống',
    icon: 'settings',
    items: [
      { route: 'masters:dealers', page: 'masters-push', subTab: 'dealers', icon: 'layers', label: 'Danh mục: Đại lý & Xưởng' },
      { route: 'masters:advisors', page: 'masters-push', subTab: 'advisors', icon: 'users', label: 'Danh mục: Cố vấn Dịch vụ' },
      { route: 'masters:card-types', page: 'masters-push', subTab: 'card-types', icon: 'award', label: 'Danh mục: Hạng thẻ hội viên' },
      { route: 'masters:provinces', page: 'masters-push', subTab: 'provinces', icon: 'layers', label: 'Danh mục: Tỉnh/TP & Lệ phí trước bạ' },
      { route: 'masters:services', page: 'masters-push', subTab: 'services', icon: 'wrench', label: 'Danh mục: Dịch vụ chuẩn' },
      { route: 'masters:parts', page: 'masters-push', subTab: 'parts', icon: 'layers', label: 'Danh mục: Phụ tùng chuẩn' },
      { route: 'masters:params', page: 'masters-push', subTab: 'params', icon: 'settings', label: 'Danh mục: Tham số Hệ thống' },
      { route: 'masters:recalls', page: 'masters-push', subTab: 'recalls', icon: 'bell', label: 'Danh mục: Chiến dịch thu hồi lỗi theo lô' },
      { route: 'masters:audit', page: 'masters-push', subTab: 'audit', icon: 'shield', label: 'Nhật ký Kiểm toán Hệ thống' },
      { route: 'sso-gateway', page: 'sso-gateway', subTab: '', icon: 'settings', label: 'Cấu hình Kết nối & Đăng nhập SSO' }
    ]
  }
];

const ALL_SUBITEMS = MODULES.flatMap(m => m.items.map(it => ({ ...it, moduleId: m.id, moduleLabel: m.label })));
const ROUTE_LOOKUP = Object.fromEntries(ALL_SUBITEMS.map(it => [it.route, it]));

const SIDEBAR_TIERS = [
  {
    key: 'tier-1',
    label: 'Dữ liệu xe & Bảng giá',
    routes: ['dashboard', 'mobile:devices', 'showroom:cars', 'showroom:fees', 'showroom:360', 'sso-gateway']
  },
  {
    key: 'tier-2',
    label: 'Showroom, Lái thử & Đặt cọc',
    routes: ['mobile:gateway', 'showroom:test-drive', 'appointments', 'memberships', 'showroom:web-news', 'showroom:tablet-news']
  },
  {
    key: 'tier-3',
    label: 'Dịch vụ, Sửa chữa & Hội viên',
    routes: [
      'mobile:sync', 'sales-reports:deals', 'garage:vehicles', 'service-ops:ro-crud', 'garage:tracker',
      'service-ops:voc', 'service-ops:reminders', 'service-ops:warranty', 'service-ops:reviews',
      'loyalty:cards', 'loyalty:points', 'loyalty:benefits-used', 'loyalty:programs', 'loyalty:ranks', 'push:campaigns'
    ]
  },
  {
    key: 'tier-4',
    label: 'Báo cáo & Danh mục hệ thống',
    routes: [
      'mobile:releases', 'mobile:dealer-kpi', 'sales-reports:bi10', 'sales-reports:reports14',
      'masters:dealers', 'masters:advisors', 'masters:provinces', 'masters:card-types',
      'masters:services', 'masters:parts', 'masters:params', 'masters:recalls', 'masters:audit'
    ]
  }
];

function resolveRoute(target) {
  const raw = target || 'dashboard';
  return (
    ALL_SUBITEMS.find(it => it.route === raw) ||
    ALL_SUBITEMS.find(it => it.page === raw) ||
    ALL_SUBITEMS[0]
  );
}

function AppInner() {
  const initialDetail = useMemo(() => parseDetailPath(window.location.pathname), []);
  const [activeRoute, setActiveRoute] = useState(initialDetail?.baseRoute || 'dashboard');
  const [detailView, setDetailView] = useState(initialDetail);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pickers, setPickers] = useState({
    dealers: [], models: [], customers: [], cardTypes: [], programs: [], cvdvs: []
  });
  const [openGroups, setOpenGroups] = useState({});
  const [session, setSession] = useState({ checked: false, authenticated: false, name: null, email: null, tenant: null, roles: [], ssoAuthority: 'https://minisso-pw2f.onrender.com' });
  const [ssoError, setSsoError] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportErr, setExportErr] = useState('');
  const [pickerErr, setPickerErr] = useState('');
  const pageExport = useVinaPageExportContext();

  const loadPickers = async () => {
    try {
      const p = await apiGet('/api/ops/pickers');
      setPickers(p);
      setPickerErr('');
    } catch (e) {
      setPickerErr(e?.message || 'Không nạp được danh mục pickers');
    }
  };

  const refreshSession = async () => {
    try {
      const s = await getAuthSession();
      setSession({ ...s, checked: true });
    } catch {
      setSession(prev => ({ ...prev, checked: true, authenticated: false }));
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('sso_error');
    if (err) {
      setSsoError(`Đăng nhập MiniSSO không thành công (${err}). Vui lòng thử lại.`);
      params.delete('sso_error');
      const next = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`);
    }
    loadPickers();
    refreshSession();
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(o => !o);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const onPopState = () => {
      const next = parseDetailPath(window.location.pathname);
      setDetailView(next);
      if (next?.baseRoute) setActiveRoute(next.baseRoute);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const startSsoLogin = () => {
    const base = session?.ssoLoginUrl || '/api/auth/sso/login';
    const rt = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    window.location.assign(`${base}${base.includes('?') ? '&' : '?'}returnTo=${rt}`);
  };

  const ssoRetrying = Boolean(
    ssoError &&
      (() => {
        try {
          return sessionStorage.getItem('vc_sso_retried') !== '1';
        } catch {
          return false;
        }
      })()
  );

  useEffect(() => {
    if (session.authenticated) {
      try { sessionStorage.removeItem('vc_sso_retried'); } catch {}
      return;
    }
    if (!session.checked) return;
    if (!ssoError) {
      startSsoLogin();
      return;
    }
    try {
      if (sessionStorage.getItem('vc_sso_retried') !== '1') {
        const t = setTimeout(() => {
          try { sessionStorage.setItem('vc_sso_retried', '1'); } catch {}
          startSsoLogin();
        }, 1200);
        return () => clearTimeout(t);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.checked, session.authenticated, ssoError]);

  const toggleGroup = (key) => setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));

  const currentItem = useMemo(() => resolveRoute(activeRoute), [activeRoute]);
  const currentModule = useMemo(
    () => MODULES.find(m => m.id === currentItem.moduleId) || MODULES[0],
    [currentItem.moduleId]
  );

  const openDetailPath = (path) => {
    const parsed = parseDetailPath(path);
    if (!parsed) return;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setDetailView(parsed);
    setActiveRoute(parsed.baseRoute);
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigate = (nextTarget) => {
    if (typeof nextTarget === 'string' && nextTarget.startsWith('/')) {
      openDetailPath(nextTarget);
      return;
    }
    const resolved = resolveRoute(nextTarget);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setDetailView(null);
    setActiveRoute(resolved.route);
    setMobileDrawerOpen(false);
    setSidebarFilter('');
    loadPickers();
  };

  const visibleTiers = useMemo(() => {
    const k = sidebarFilter.trim().toLowerCase();
    return SIDEBAR_TIERS.map(tier => {
      const items = tier.routes
        .map(r => ROUTE_LOOKUP[r])
        .filter(Boolean)
        .filter(n => !k || n.label.toLowerCase().includes(k) || tier.label.toLowerCase().includes(k));
      return { ...tier, items };
    }).filter(t => t.items.length > 0);
  }, [sidebarFilter]);

  const paletteItems = useMemo(() => [
    ...ALL_SUBITEMS.map(n => ({ path: n.route, label: n.label, group: n.moduleLabel })),
    { path: 'appointments', label: 'Tạo lịch hẹn bảo dưỡng mới', group: 'Tác vụ nhanh' },
    { path: 'memberships', label: 'Duyệt & Đồng bộ hồ sơ hội viên', group: 'Tác vụ nhanh' },
    { path: 'service-ops:ro-crud', label: 'Tiếp nhận Lệnh sửa chữa mới', group: 'Tác vụ nhanh' },
    { path: 'loyalty:cards', label: 'Phát hành thẻ & Cộng điểm hội viên', group: 'Tác vụ nhanh' },
    { path: 'sales-reports:reports14', label: 'Tra cứu Báo cáo & Hội viên', group: 'Tác vụ nhanh' },
    { path: 'showroom:fees', label: 'Dự toán giá lăn bánh & Xem ảnh 360°', group: 'Tác vụ nhanh' }
  ], []);

  const handleTopExport = async (kind) => {
    const handler = kind === 'xlsx' ? pageExport?.onExportExcel : pageExport?.onExportPdf;
    if (!handler) {
      setExportErr('Màn hình hiện tại chưa nạp xong dữ liệu để xuất.');
      return;
    }
    setExportBusy(true);
    setExportErr('');
    try {
      await handler();
    } catch (e) {
      setExportErr(e?.message || 'Xuất dữ liệu thất bại.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await authLogout();
      if (res?.ssoLogoutUrl) {
        window.location.assign(res.ssoLogoutUrl);
        return;
      }
    } catch {}
    setSession({ checked: true, authenticated: false, name: null, email: null, tenant: null, roles: [], ssoAuthority: session?.ssoAuthority || 'https://minisso-pw2f.onrender.com' });
  };

  const page = currentItem.page;
  const subTab = currentItem.subTab;
  const ssoAuthority = (session?.ssoAuthority || 'https://minisso-pw2f.onrender.com').replace(/\/$/, '');
  const tenantTag = session?.tenant || 'vinacore-fleet';
  const userLabel = session?.name || session?.email || 'Người dùng SSO';

  const NON_EXPORT_PAGES = ['sso-gateway', 'mobile-platform', 'dashboard'];
  const canExport = !NON_EXPORT_PAGES.includes(page);
  const showExcel = canExport && !!pageExport?.onExportExcel;
  const showPdf = canExport && !!pageExport?.onExportPdf;

  if (!session.checked || (!session.authenticated && (!ssoError || ssoRetrying))) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#0f172a', color: '#e2e8f0', padding: 16, textAlign: 'center' }}>
        <div>Đang đồng bộ phiên đăng nhập tập trung MiniSSO...</div>
      </div>
    );
  }

  if (!session.authenticated) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#0f172a', padding: 16 }}>
        <div className="card" style={{ maxWidth: 420, width: '100%', textAlign: 'center', marginBottom: 0 }}>
          <h3 style={{ justifyContent: 'center' }}>VinaCore Mobile · MiniMobile</h3>
          <div className="flash err"><span>{ssoError}</span></div>
          <button type="button" onClick={startSsoLogin}>Đăng nhập qua MiniSSO</button>
        </div>
      </div>
    );
  }

  return (
    <div className="hm-shell">
      <VinaRowDetailHost />
      <header className="hm-topbar">
        <div className="hm-topbar-left">
          <button
            type="button"
            className="hm-mobile-menu-btn"
            onClick={() => setMobileDrawerOpen(o => !o)}
            aria-label="Mở menu"
            aria-expanded={mobileDrawerOpen}
          >
            <Icon name="menu" size={18} />
          </button>

          <button
            type="button"
            className="hm-desktop-collapse-btn"
            onClick={() => setSidebarCollapsed(c => !c)}
            aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          >
            <Icon name={sidebarCollapsed ? 'panel-left-open' : 'panel-left-close'} size={17} />
          </button>

          <VinaAppSwitcherButton />

          <a
            href="#dashboard"
            className="hm-brand"
            onClick={(e) => { e.preventDefault(); navigate('dashboard'); }}
          >
            <div className="hm-brand-mark">VM</div>
            <div>
              <div className="hm-brand-name">VinaCore Mobile</div>
              <div className="hm-brand-sub">Điều hành Dịch vụ &amp; Hội viên</div>
            </div>
          </a>

          <div className="hm-topbar-breadcrumb" aria-label="Vị trí hiện tại">
            <span>/</span>
            <span>{currentModule.label}</span>
            <span>/</span>
            <strong>{detailView ? detailView.label : currentItem.label}</strong>
          </div>
        </div>

        <div className="hm-top-right">
          <button
            type="button"
            className="hm-top-btn"
            onClick={() => setCmdOpen(true)}
            title="Tìm nhanh phân hệ (Ctrl+K)"
            aria-label="Tìm nhanh phân hệ"
          >
            <Icon name="search" size={14} />
            <span className="hm-top-btn-label">Tìm nhanh</span>
            <span className="hm-kbd">Ctrl+K</span>
          </button>

          <VinaNotifBell />
          <VinaLanguageSwitcher />

          <button
            type="button"
            className="hm-top-btn"
            onClick={() => setAccountOpen(true)}
            title="Thông tin tài khoản MiniSSO"
          >
            <Icon name="shield" size={14} />
            <span>[{tenantTag}] {userLabel}</span>
          </button>
          <button
            type="button"
            className="hm-top-btn"
            onClick={handleLogout}
            title="Đăng xuất MiniSSO"
          >
            <Icon name="logout" size={14} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <div className="hm-body">
        <div
          className={`hm-sidebar-backdrop ${mobileDrawerOpen ? 'open mobile-nav-backdrop' : ''}`}
          onClick={() => setMobileDrawerOpen(false)}
        />

        <aside
          className={`hm-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileDrawerOpen ? 'open mobile-open' : ''}`}
          aria-label="Danh mục màn hình con"
        >
          <div className="hm-sidebar-head">
            <span className="hm-sidebar-title">Danh sách chức năng</span>
            <button
              type="button"
              className="hm-collapse-btn"
              onClick={() => {
                if (window.innerWidth <= 1024) setMobileDrawerOpen(false);
                else setSidebarCollapsed(c => !c);
              }}
              aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            >
              <Icon name={mobileDrawerOpen ? 'x' : (sidebarCollapsed ? 'chevron-right' : 'chevron-left')} size={15} />
            </button>
          </div>

          <div className="hm-sidebar-search">
            <input
              type="search"
              value={sidebarFilter}
              onChange={e => setSidebarFilter(e.target.value)}
              placeholder="Lọc 4 tầng chức năng..."
              aria-label="Lọc danh mục con"
            />
          </div>

          <nav className="hm-subnav" aria-label="Danh sách chức năng">
            {visibleTiers.map(tier => {
              const isOpen = sidebarFilter.trim() !== '' || Boolean(openGroups[tier.key]);
              return (
              <div key={tier.key} className="hm-subnav-group">
                <button
                  type="button"
                  className={`hm-subnav-group-btn${isOpen ? ' is-open' : ''}`}
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(tier.key)}
                >
                  <span className="hm-subnav-group-text">{tier.label}</span>
                  <span className="hm-subnav-group-chev" aria-hidden="true">
                    <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={15} />
                  </span>
                </button>
                {isOpen && tier.items.map(item => (
                  <a
                    key={item.route}
                    href={`#${item.route}`}
                    className={`hm-sublink ${currentItem.route === item.route ? 'active' : ''}`}
                    title={item.label}
                    onClick={e => { e.preventDefault(); navigate(item.route); }}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </a>
                ))}
              </div>
              );
            })}
            {visibleTiers.length === 0 && (
              <div className="muted center" style={{ padding: '14px 8px' }}>Không tìm thấy mục phù hợp.</div>
            )}
          </nav>

          <div className="hm-sidebar-foot">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: 'var(--brand)', fontSize: 11.5 }}>VinaCore Mobile · Mobile Ops</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                {session?.authenticated ? `[${tenantTag}] ${userLabel}` : 'Kết nối DMS trực tuyến'}
              </div>
            </div>
          </div>
        </aside>

        <div className="hm-main">
          <div className="hm-subbar">
            <div className="breadcrumb">
              <span>{currentModule.label}</span>
              <span>/</span>
              <strong>{detailView ? detailView.label : currentItem.label}</strong>
            </div>

            <div className="hm-subbar-right">
              {(showExcel || showPdf) && (
                <>
                  {showExcel && (
                    <button
                      type="button"
                      className="ghost sm"
                      disabled={exportBusy}
                      title={pageExport?.title ? `Xuất Excel: ${pageExport.title}` : 'Xuất Excel (.xlsx)'}
                      onClick={() => handleTopExport('xlsx')}
                    >
                      Xuất Excel (.xlsx)
                    </button>
                  )}
                  {showPdf && (
                    <button
                      type="button"
                      className="ghost sm"
                      disabled={exportBusy}
                      title={pageExport?.title ? `In PDF: ${pageExport.title}` : 'In / Tải PDF'}
                      onClick={() => handleTopExport('pdf')}
                    >
                      In / Tải PDF
                    </button>
                  )}
                </>
              )}
              <div className="global-search">
                <span className="search-ic"><Icon name="search" size={14} /></span>
                <input
                  placeholder="Tìm nhanh KH, biển số, mã phiếu, VIN..."
                  value={globalSearch}
                  onChange={e => setGlobalSearch(e.target.value)}
                  aria-label="Tìm kiếm toàn cục"
                />
              </div>
              <span className="badge success hm-gw-badge">Hệ thống sẵn sàng</span>
            </div>
          </div>

          <main className="content-body">
            {ssoError && <div className="flash err"><span>{ssoError}</span><button type="button" className="ghost xs" onClick={() => setSsoError('')}>×</button></div>}
            {exportErr && <div className="flash err"><span>{exportErr}</span><button type="button" className="ghost xs" onClick={() => setExportErr('')}>×</button></div>}
            {pickerErr && <div className="flash err"><span>{pickerErr}</span><button type="button" className="ghost xs" onClick={() => setPickerErr('')}>×</button></div>}
            {detailView?.kind === 'service-ro' && (
              <ServiceRoDetailPage
                roNo={detailView.param}
                onBack={() => navigate('service-ops:ro-crud')}
                onNavigate={navigate}
              />
            )}
            {detailView?.kind === 'membership' && (
              <MembershipDetailPage
                reqNo={detailView.param}
                pickers={pickers}
                onBack={() => navigate('memberships')}
                onOpenMember={(mNo) => openDetailPath(`/loyalty/members/${encodeURIComponent(mNo)}`)}
              />
            )}
            {detailView?.kind === 'loyalty-member' && (
              <LoyaltyMemberDetailPage
                memberNo={detailView.param}
                pickers={pickers}
                onBack={() => navigate('loyalty:cards')}
              />
            )}
            {!detailView && page === 'dashboard' && <DashboardPage onNavigate={navigate} globalSearch={globalSearch} session={session} />}
            {!detailView && page === 'appointments' && <AppointmentsPage pickers={pickers} globalSearch={globalSearch} onNavigate={navigate} />}
            {!detailView && page === 'memberships' && <MembershipRegisterPage pickers={pickers} globalSearch={globalSearch} onNavigate={navigate} />}
            {!detailView && page === 'garage' && (
              <GarageTrackerPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`garage:${t}`)}
                onNavigate={navigate}
              />
            )}
            {!detailView && page === 'masters-push' && (
              <MastersPushPage
                activeTab={subTab}
                onTabChange={(t) => {
                  const prefix = t === 'campaigns' ? 'push' : 'masters';
                  setActiveRoute(`${prefix}:${t}`);
                }}
              />
            )}
            {!detailView && page === 'service-ops' && (
              <ServiceOpsPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`service-ops:${t}`)}
                onNavigate={navigate}
              />
            )}
            {!detailView && page === 'loyalty' && (
              <LoyaltyPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`loyalty:${t}`)}
                onNavigate={navigate}
              />
            )}
            {!detailView && page === 'sales-reports' && (
              <SalesReportsPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`sales-reports:${t}`)}
              />
            )}
            {!detailView && page === 'showroom' && (
              <ShowroomWebPage
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`showroom:${t}`)}
              />
            )}
            {!detailView && page === 'mobile-platform' && (
              <MobilePlatformPage
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`mobile:${t}`)}
              />
            )}
            {!detailView && page === 'sso-gateway' && <SsoGatewayPage session={session} onSessionChange={refreshSession} onLogout={handleLogout} />}
          </main>
        </div>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        items={paletteItems}
        onNavigate={navigate}
      />

      {accountOpen && (
        <ModalBackdrop className="modal-bg" onClose={() => setAccountOpen(false)} ariaLabel="Thông tin phiên MiniSSO">
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3>Thông tin Tài khoản MiniSSO</h3>
              <button type="button" className="ghost sm" onClick={() => setAccountOpen(false)}>Đóng</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div><b>Người dùng:</b> {userLabel}</div>
              <div><b>Email:</b> {session?.email || '—'}</div>
              <div><b>Tenant:</b> <span className="badge info">{tenantTag}</span></div>
              <div><b>Vai trò:</b> {(session?.roles || []).join(', ') || 'User'}</div>
              <div style={{ marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <a href={`${ssoAuthority}/privacy-consent`} target="_blank" rel="noreferrer" style={{ color: 'var(--brand)', fontWeight: 600 }}>
                  Quản lý Đồng thuận NĐ 13/2023 tại MiniSSO →
                </a>
                <button type="button" className="danger sm" onClick={handleLogout}>Đăng xuất SSO</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}

      <VinaCopilotDrawer
        key={session?.authenticated ? (session.email || 'auth') : 'guest'}
        botName="FieldMobileCopilot"
        ssoLoginUrl="/api/auth/sso/login"
        roleLabel={(session?.roles && session.roles.length) ? session.roles.join(', ') : 'QL Vận hành App · CSKH Mobile'}
        providerLabel="Gemini 3.5 Flash · Hybrid AI"
        suggestedPrompts={[
          'Kiểm tra trạng thái thiết bị MDM và push token',
          'Danh sách xung đột đồng bộ offline đang mở',
          'Xem KPI vận hành mobile các đại lý',
          'Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS'
        ]}
        welcomeMessage="Xin chào! Tôi là FieldMobileCopilot của MiniMobile. Tôi có thể kiểm tra thiết bị MDM & Token, xem xung đột đồng bộ offline, KPI đại lý mobile hoặc tạo chiến dịch Push/ZNS (qua Thẻ Xác Nhận)."
      />
    </div>
  );
}

export default function App() {
  return (
    <VinaPageExportProvider>
      <AppInner />
    </VinaPageExportProvider>
  );
}
