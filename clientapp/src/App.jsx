/**
 * @fileoverview Khung ứng dụng chính 2 cấp eCore+ (App Shell) của MiniMobile — Hyundai Me · Mobile Ops.
 * - Top Navbar 56px (#002c5f): Brand MiniMobile, 5 module cấp 1, tìm nhanh Ctrl+K, liên kết Portal.
 * - Left Sub-Sidebar trắng (#ffffff, thu gọn 242px/58px trên desktop, slide-over drawer trên <=900px)
 *   chỉ hiển thị các màn hình con thuộc module đang chọn.
 * - Bottom Nav cố định trên mobile (390x844) giúp chuyển 5 module mượt mà, 0 tràn ngang.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, getSsoToken } from './api';
import { CommandPalette, Icon } from './components/EnterprisePrimitives';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import MembershipRegisterPage from './pages/MembershipRegisterPage';
import ServiceOpsPage from './pages/ServiceOpsPage';
import LoyaltyPage from './pages/LoyaltyPage';
import SalesReportsPage from './pages/SalesReportsPage';
import ShowroomWebPage from './pages/ShowroomWebPage';
import SsoGatewayPage from './pages/SsoGatewayPage';

const MODULES = [
  {
    id: 'ops',
    label: 'Vận hành & Duyệt',
    shortLabel: 'Vận hành',
    icon: 'dashboard',
    items: [
      { route: 'dashboard', page: 'dashboard', subTab: '', icon: 'dashboard', label: 'Tổng quan điều hành' },
      { route: 'appointments', page: 'appointments', subTab: '', icon: 'calendar', label: 'Đặt hẹn dịch vụ (Ser_App)' },
      { route: 'memberships', page: 'memberships', subTab: '', icon: 'users', label: 'Duyệt ĐK hội viên (HyundaiMe)' }
    ]
  },
  {
    id: 'service',
    label: 'Dịch vụ & Xưởng',
    shortLabel: 'Dịch vụ',
    icon: 'wrench',
    items: [
      { route: 'service-ops:ro-crud', page: 'service-ops', subTab: 'ro-crud', icon: 'wrench', label: 'Lệnh sửa chữa (Ser_RO)' },
      { route: 'service-ops:reminders', page: 'service-ops', subTab: 'reminders', icon: 'calendar', label: 'Nhắc bảo dưỡng' },
      { route: 'service-ops:serro-v1', page: 'service-ops', subTab: 'serro-v1', icon: 'order', label: 'Báo giá & Tiến độ RO' },
      { route: 'service-ops:used-v1', page: 'service-ops', subTab: 'used-v1', icon: 'users', label: 'KH đã làm dịch vụ' }
    ]
  },
  {
    id: 'loyalty',
    label: 'Loyalty & Thẻ',
    shortLabel: 'Loyalty',
    icon: 'award',
    items: [
      { route: 'loyalty:cards', page: 'loyalty', subTab: 'cards', icon: 'award', label: 'Thẻ hội viên (Crd_Card)' },
      { route: 'loyalty:points', page: 'loyalty', subTab: 'points', icon: 'chart', label: 'Điểm & Sắp hết hạn' },
      { route: 'loyalty:benefits-used', page: 'loyalty', subTab: 'benefits-used', icon: 'finance', label: 'Ưu đãi & Chiết khấu' },
      { route: 'loyalty:programs', page: 'loyalty', subTab: 'programs', icon: 'layers', label: 'Chương trình (Mst_Program)' },
      { route: 'loyalty:ranks', page: 'loyalty', subTab: 'ranks', icon: 'shield', label: 'Hạng thẻ & Nâng hạng' }
    ]
  },
  {
    id: 'sales',
    label: 'Bán xe & Showroom',
    shortLabel: 'Bán xe',
    icon: 'car',
    items: [
      { route: 'sales-reports:deals', page: 'sales-reports', subTab: 'deals', icon: 'order', label: 'Hợp đồng bán xe (Deal)' },
      { route: 'sales-reports:reports14', page: 'sales-reports', subTab: 'reports14', icon: 'chart', label: '14 Báo cáo DMS/Loyalty' },
      { route: 'showroom:cars', page: 'showroom', subTab: 'cars', icon: 'car', label: 'Danh mục Xe & Thông số' },
      { route: 'showroom:fees', page: 'showroom', subTab: 'fees', icon: 'finance', label: 'Biểu phí & Lăn bánh' },
      { route: 'showroom:360', page: 'showroom', subTab: '360', icon: 'qr', label: 'Thư viện Ảnh 360°' },
      { route: 'showroom:web-news', page: 'showroom', subTab: 'web-news', icon: 'news', label: 'Tin tức Website (HTCWeb)' },
      { route: 'showroom:tablet-news', page: 'showroom', subTab: 'tablet-news', icon: 'news', label: 'Tin tức Tablet (HTCTablet)' }
    ]
  },
  {
    id: 'admin',
    label: 'Gateway & SSO',
    shortLabel: 'Hệ thống',
    icon: 'settings',
    items: [
      { route: 'sso-gateway', page: 'sso-gateway', subTab: '', icon: 'settings', label: 'Cấu hình Gateway & MiniSSO' }
    ]
  }
];

const ALL_SUBITEMS = MODULES.flatMap(m => m.items.map(it => ({ ...it, moduleId: m.id, moduleLabel: m.label })));

function resolveRoute(target) {
  const raw = target || 'dashboard';
  return (
    ALL_SUBITEMS.find(it => it.route === raw) ||
    ALL_SUBITEMS.find(it => it.page === raw) ||
    ALL_SUBITEMS[0]
  );
}

/**
 * Component gốc điều phối khung giao diện 2 cấp eCore+, định tuyến SPA, phiên MiniSSO và Ctrl+K.
 * @returns {JSX.Element}
 */
export default function App() {
  const [activeRoute, setActiveRoute] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pickers, setPickers] = useState({
    dealers: [], models: [], customers: [], cardTypes: [], programs: [], cvdvs: []
  });
  const [ssoUser, setSsoUser] = useState(null);

  const loadPickers = async () => {
    try {
      const p = await apiGet('/api/ops/pickers');
      setPickers(p);
    } catch {}
  };

  useEffect(() => {
    loadPickers();
    if (getSsoToken()) {
      apiGet('/api/me', true).then(setSsoUser).catch(() => setSsoUser(null));
    }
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
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentItem = useMemo(() => resolveRoute(activeRoute), [activeRoute]);
  const currentModule = useMemo(
    () => MODULES.find(m => m.id === currentItem.moduleId) || MODULES[0],
    [currentItem.moduleId]
  );

  const navigate = (nextTarget) => {
    const resolved = resolveRoute(nextTarget);
    setActiveRoute(resolved.route);
    setMobileDrawerOpen(false);
    setSidebarFilter('');
    loadPickers();
  };

  const selectModule = (moduleId) => {
    if (moduleId === currentModule.id) {
      setMobileDrawerOpen(false);
      return;
    }
    const mod = MODULES.find(m => m.id === moduleId);
    if (mod && mod.items.length > 0) {
      setActiveRoute(mod.items[0].route);
      setSidebarFilter('');
      setMobileDrawerOpen(false);
    }
  };

  const visibleSubItems = useMemo(() => {
    const k = sidebarFilter.trim().toLowerCase();
    if (!k) return currentModule.items;
    return currentModule.items.filter(n => n.label.toLowerCase().includes(k));
  }, [currentModule, sidebarFilter]);

  const paletteItems = useMemo(() => [
    ...ALL_SUBITEMS.map(n => ({ path: n.route, label: n.label, group: n.moduleLabel })),
    { path: 'appointments', label: 'Tạo lịch hẹn bảo dưỡng mới (CreateServiceApp)', group: 'Tác vụ nhanh' },
    { path: 'memberships', label: 'Duyệt & Đồng bộ DMS hồ sơ hội viên', group: 'Tác vụ nhanh' },
    { path: 'service-ops:ro-crud', label: 'Tiếp nhận Lệnh sửa chữa (Ser_RO)', group: 'Tác vụ nhanh' },
    { path: 'loyalty:cards', label: 'Phát hành thẻ & Cộng điểm hội viên', group: 'Tác vụ nhanh' },
    { path: 'sales-reports:reports14', label: 'Tra cứu 14 API Báo cáo HTCReport', group: 'Tác vụ nhanh' },
    { path: 'showroom:fees', label: 'Dự toán giá lăn bánh & Xem ảnh 360°', group: 'Tác vụ nhanh' }
  ], []);

  const page = currentItem.page;
  const subTab = currentItem.subTab;

  return (
    <div className="ecore-shell">
      <header className="ecore-topbar">
        <div className="ecore-topbar-left">
          <button
            type="button"
            className="ecore-mobile-menu-btn"
            onClick={() => setMobileDrawerOpen(o => !o)}
            aria-label="Mở menu danh mục con"
          >
            <Icon name="menu" size={18} />
          </button>

          <a
            href="#dashboard"
            className="ecore-brand"
            onClick={(e) => { e.preventDefault(); navigate('dashboard'); }}
          >
            <div className="ecore-brand-mark">HM</div>
            <div>
              <div className="ecore-brand-name">MiniMobile</div>
              <div className="ecore-brand-sub">Hyundai Me · Mobile Ops</div>
            </div>
          </a>
        </div>

        <nav className="ecore-top-tabs" aria-label="Phân hệ chính">
          {MODULES.map(mod => (
            <button
              key={mod.id}
              type="button"
              className={`ecore-top-tab ${currentModule.id === mod.id ? 'active' : ''}`}
              onClick={() => selectModule(mod.id)}
            >
              <Icon name={mod.icon} size={15} />
              <span>{mod.label}</span>
            </button>
          ))}
        </nav>

        <div className="ecore-top-right">
          <button
            type="button"
            className="ecore-top-btn"
            onClick={() => setCmdOpen(true)}
            title="Tìm nhanh phân hệ (Ctrl+K)"
            aria-label="Tìm nhanh phân hệ"
          >
            <Icon name="search" size={14} />
            <span className="ecore-top-btn-label">Tìm nhanh</span>
            <span className="ecore-kbd">Ctrl+K</span>
          </button>

          <a
            className="ecore-top-btn"
            href="https://minisso.onrender.com/portal"
            target="_blank"
            rel="noreferrer"
            title="Về cổng dịch vụ MiniSSO Portal"
          >
            <Icon name="external" size={14} />
            <span>Portal</span>
          </a>

          <button
            type="button"
            className="ecore-top-btn"
            onClick={() => navigate('sso-gateway')}
            title="Cấu hình Gateway & MiniSSO"
          >
            <Icon name={ssoUser ? 'shield' : 'settings'} size={14} />
            <span className="ecore-top-btn-label">{ssoUser ? ssoUser.name : 'SSO'}</span>
          </button>
        </div>
      </header>

      <div className="ecore-body">
        <div
          className={`ecore-sidebar-backdrop ${mobileDrawerOpen ? 'open' : ''}`}
          onClick={() => setMobileDrawerOpen(false)}
        />

        <aside
          className={`ecore-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileDrawerOpen ? 'open' : ''}`}
          aria-label="Danh mục màn hình con"
        >
          <div className="ecore-sidebar-head">
            <span className="ecore-sidebar-title">{currentModule.label}</span>
            <button
              type="button"
              className="ecore-collapse-btn"
              onClick={() => {
                if (window.innerWidth <= 900) setMobileDrawerOpen(false);
                else setSidebarCollapsed(c => !c);
              }}
              aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            >
              <Icon name={mobileDrawerOpen ? 'x' : (sidebarCollapsed ? 'chevron-right' : 'chevron-left')} size={15} />
            </button>
          </div>

          <div className="ecore-sidebar-search">
            <input
              type="search"
              value={sidebarFilter}
              onChange={e => setSidebarFilter(e.target.value)}
              placeholder={`Lọc trong ${currentModule.shortLabel}...`}
              aria-label="Lọc danh mục con"
            />
          </div>

          <nav className="ecore-subnav" aria-label="Màn hình thuộc phân hệ">
            <div className="ecore-subnav-group-label">Chức năng ({visibleSubItems.length})</div>
            {visibleSubItems.map(item => (
              <a
                key={item.route}
                href={`#${item.route}`}
                className={`ecore-sublink ${currentItem.route === item.route ? 'active' : ''}`}
                title={item.label}
                onClick={e => { e.preventDefault(); navigate(item.route); }}
              >
                <Icon name={item.icon} size={16} />
                <span>{item.label}</span>
              </a>
            ))}
            {visibleSubItems.length === 0 && (
              <div className="muted center" style={{ padding: '14px 8px' }}>Không tìm thấy mục phù hợp.</div>
            )}
          </nav>

          <div className="ecore-sidebar-foot">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: 'var(--brand)', fontSize: 11.5 }}>HTC.TV.MobileApp.API</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                {ssoUser ? `MiniSSO: ${ssoUser.name}` : '23 Actions · Gateway Ready'}
              </div>
            </div>
          </div>
        </aside>

        <div className="ecore-main">
          <div className="ecore-subbar">
            <div className="breadcrumb">
              <span>{currentModule.label}</span>
              <span>/</span>
              <strong>{currentItem.label}</strong>
            </div>

            <div className="ecore-subbar-right">
              <div className="global-search">
                <span className="search-ic"><Icon name="search" size={14} /></span>
                <input
                  placeholder="Tìm nhanh KH, biển số, mã phiếu, VIN..."
                  value={globalSearch}
                  onChange={e => setGlobalSearch(e.target.value)}
                  aria-label="Tìm kiếm toàn cục"
                />
              </div>
              <span className="badge success ecore-gw-badge">Gateway Ready</span>
            </div>
          </div>

          <main className="content-body">
            {page === 'dashboard' && <DashboardPage onNavigate={navigate} globalSearch={globalSearch} />}
            {page === 'appointments' && <AppointmentsPage pickers={pickers} globalSearch={globalSearch} />}
            {page === 'memberships' && <MembershipRegisterPage pickers={pickers} globalSearch={globalSearch} />}
            {page === 'service-ops' && (
              <ServiceOpsPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`service-ops:${t}`)}
              />
            )}
            {page === 'loyalty' && (
              <LoyaltyPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`loyalty:${t}`)}
              />
            )}
            {page === 'sales-reports' && (
              <SalesReportsPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`sales-reports:${t}`)}
              />
            )}
            {page === 'showroom' && (
              <ShowroomWebPage
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`showroom:${t}`)}
              />
            )}
            {page === 'sso-gateway' && <SsoGatewayPage onSsoChange={setSsoUser} />}
          </main>
        </div>
      </div>

      <nav className="ecore-mobile-bottomnav" aria-label="Điều hướng module nhanh">
        {MODULES.map(mod => (
          <button
            key={mod.id}
            type="button"
            className={`ecore-mob-nav-btn ${currentModule.id === mod.id ? 'active' : ''}`}
            onClick={() => selectModule(mod.id)}
          >
            <Icon name={mod.icon} size={17} />
            <span>{mod.shortLabel}</span>
          </button>
        ))}
      </nav>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        items={paletteItems}
        onNavigate={navigate}
      />
    </div>
  );
}
