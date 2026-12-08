/**
 * @fileoverview Khung ứng dụng chính 2 cấp cho Hyundai Me · Trung tâm Điều hành Dịch vụ & Hội viên.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, getSsoToken } from './api';
import { CommandPalette, Icon } from './components/EnterprisePrimitives';
import { VinaCopilotDrawer } from './vinacore-ui/components/VinaCopilotDrawer.jsx';
import { VinaConsentCheckbox, submitVinaConsent } from './vinacore-ui/components/VinaConsentCheckbox.jsx';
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

const MODULES = [
  {
    id: 'ops',
    label: 'Vận hành',
    shortLabel: 'Vận hành',
    icon: 'dashboard',
    items: [
      { route: 'dashboard', page: 'dashboard', subTab: '', icon: 'dashboard', label: 'Tổng quan điều hành' },
      { route: 'appointments', page: 'appointments', subTab: '', icon: 'calendar', label: 'Đặt hẹn dịch vụ' },
      { route: 'memberships', page: 'memberships', subTab: '', icon: 'users', label: 'Duyệt đăng ký hội viên' },
      { route: 'garage:vehicles', page: 'garage', subTab: 'vehicles', icon: 'car', label: 'Garage Đa xe (VIN)' }
    ]
  },
  {
    id: 'service',
    label: 'Dịch vụ 3S',
    shortLabel: 'Dịch vụ',
    icon: 'wrench',
    items: [
      { route: 'service-ops:ro-crud', page: 'service-ops', subTab: 'ro-crud', icon: 'wrench', label: 'Lệnh sửa chữa RO' },
      { route: 'garage:tracker', page: 'garage', subTab: 'tracker', icon: 'order', label: 'Tiến độ RO Trực tiếp (Live)' },
      { route: 'service-ops:voc', page: 'service-ops', subTab: 'voc', icon: 'bell', label: 'Phát sinh & Khiếu nại VOC' },
      { route: 'service-ops:reminders', page: 'service-ops', subTab: 'reminders', icon: 'calendar', label: 'Lịch sử & Nhắc bảo dưỡng' },
      { route: 'service-ops:warranty', page: 'service-ops', subTab: 'warranty', icon: 'shield', label: 'Bảo hành & Bảo hiểm' },
      { route: 'service-ops:reviews', page: 'service-ops', subTab: 'reviews', icon: 'star', label: 'Đánh giá dịch vụ CSAT' },
      { route: 'service-ops:serro-v1', page: 'service-ops', subTab: 'serro-v1', icon: 'order', label: 'Báo giá & Tiến độ RO' },
      { route: 'service-ops:used-v1', page: 'service-ops', subTab: 'used-v1', icon: 'users', label: 'Khách hàng đã làm dịch vụ' }
    ]
  },
  {
    id: 'loyalty',
    label: 'Loyalty & Push',
    shortLabel: 'Loyalty',
    icon: 'award',
    items: [
      { route: 'loyalty:cards', page: 'loyalty', subTab: 'cards', icon: 'award', label: 'Thẻ hội viên' },
      { route: 'loyalty:points', page: 'loyalty', subTab: 'points', icon: 'chart', label: 'Điểm, FEFO & Maker-Checker' },
      { route: 'loyalty:benefits-used', page: 'loyalty', subTab: 'benefits-used', icon: 'finance', label: 'Giao dịch & Chiết khấu' },
      { route: 'loyalty:programs', page: 'loyalty', subTab: 'programs', icon: 'layers', label: 'Chương trình ưu đãi' },
      { route: 'loyalty:ranks', page: 'loyalty', subTab: 'ranks', icon: 'shield', label: 'Hạng thẻ & Nâng hạng' },
      { route: 'push:campaigns', page: 'masters-push', subTab: 'campaigns', icon: 'bell', label: 'Chiến dịch Push & Zalo ZNS' }
    ]
  },
  {
    id: 'sales',
    label: 'Showroom',
    shortLabel: 'Showroom',
    icon: 'car',
    items: [
      { route: 'sales-reports:deals', page: 'sales-reports', subTab: 'deals', icon: 'order', label: 'Hợp đồng bán xe' },
      { route: 'sales-reports:bi10', page: 'sales-reports', subTab: 'bi10', icon: 'chart', label: '10 Báo cáo BI Enterprise' },
      { route: 'sales-reports:reports14', page: 'sales-reports', subTab: 'reports14', icon: 'chart', label: '14 Báo cáo DMS & Loyalty' },
      { route: 'showroom:cars', page: 'showroom', subTab: 'cars', icon: 'car', label: 'Danh sách Xe & Thông số' },
      { route: 'showroom:fees', page: 'showroom', subTab: 'fees', icon: 'finance', label: 'Biểu phí & EV 0% LPTB' },
      { route: 'showroom:test-drive', page: 'showroom', subTab: 'test-drive', icon: 'calendar', label: 'Lái thử & Báo giá' },
      { route: 'showroom:360', page: 'showroom', subTab: '360', icon: 'qr', label: 'Trình xoay 360°' },
      { route: 'showroom:web-news', page: 'showroom', subTab: 'web-news', icon: 'news', label: 'Tin tức Website' },
      { route: 'showroom:tablet-news', page: 'showroom', subTab: 'tablet-news', icon: 'news', label: 'Tin tức Showroom Tablet' }
    ]
  },
  {
    id: 'mobile',
    label: 'Mobile Platform',
    shortLabel: 'Platform',
    icon: 'qr',
    items: [
      { route: 'mobile:gateway', page: 'mobile-platform', subTab: 'gateway', icon: 'qr', label: 'Field Mobile API Gateway' },
      { route: 'mobile:devices', page: 'mobile-platform', subTab: 'devices', icon: 'shield', label: 'Device MDM & Outbox' },
      { route: 'mobile:sync', page: 'mobile-platform', subTab: 'sync', icon: 'layers', label: 'Offline Sync Conflict Queue' },
      { route: 'mobile:releases', page: 'mobile-platform', subTab: 'releases', icon: 'chart', label: 'App Rollout & Crash Telemetry' },
      { route: 'mobile:dealer-kpi', page: 'mobile-platform', subTab: 'dealer-kpi', icon: 'dashboard', label: 'Dealer Mobile KPI Console' }
    ]
  },
  {
    id: 'admin',
    label: 'Master & HT',
    shortLabel: 'Hệ thống',
    icon: 'settings',
    items: [
      { route: 'masters:dealers', page: 'masters-push', subTab: 'dealers', icon: 'layers', label: 'Master: Đại lý 3S & Xưởng' },
      { route: 'masters:advisors', page: 'masters-push', subTab: 'advisors', icon: 'users', label: 'Master: Cố vấn Dịch vụ (CVDV)' },
      { route: 'masters:card-types', page: 'masters-push', subTab: 'card-types', icon: 'award', label: 'Master: Hạng thẻ Loyalty' },
      { route: 'masters:provinces', page: 'masters-push', subTab: 'provinces', icon: 'layers', label: 'Master: Tỉnh/TP & LPTB' },
      { route: 'masters:services', page: 'masters-push', subTab: 'services', icon: 'wrench', label: 'Master: Dịch vụ chuẩn' },
      { route: 'masters:parts', page: 'masters-push', subTab: 'parts', icon: 'layers', label: 'Master: Phụ tùng chuẩn' },
      { route: 'masters:params', page: 'masters-push', subTab: 'params', icon: 'settings', label: 'Master: Tham số Hệ thống' },
      { route: 'masters:recalls', page: 'masters-push', subTab: 'recalls', icon: 'bell', label: 'Master: Chiến dịch Recall' },
      { route: 'masters:audit', page: 'masters-push', subTab: 'audit', icon: 'shield', label: 'Nhật ký Kiểm toán (Audit Log)' },
      { route: 'sso-gateway', page: 'sso-gateway', subTab: '', icon: 'settings', label: 'Cấu hình Kết nối & SSO' }
    ]
  }
];

const ALL_SUBITEMS = MODULES.flatMap(m => m.items.map(it => ({ ...it, moduleId: m.id, moduleLabel: m.label })));
const ROUTE_LOOKUP = Object.fromEntries(ALL_SUBITEMS.map(it => [it.route, it]));

const SIDEBAR_TIERS = [
  {
    key: 'tier-1',
    label: '1. MDM & Bảng giá EV (B1–B2)',
    routes: ['dashboard', 'mobile:devices', 'showroom:cars', 'showroom:fees', 'showroom:360', 'sso-gateway']
  },
  {
    key: 'tier-2',
    label: '2. Hiện trường, Lái thử & Cọc (B3–B5)',
    routes: ['mobile:gateway', 'showroom:test-drive', 'appointments', 'memberships', 'showroom:web-news', 'showroom:tablet-news']
  },
  {
    key: 'tier-3',
    label: '3. Đồng bộ DMS, 3S & Loyalty (B6)',
    routes: [
      'mobile:sync', 'sales-reports:deals', 'garage:vehicles', 'service-ops:ro-crud', 'garage:tracker',
      'service-ops:voc', 'service-ops:reminders', 'service-ops:warranty', 'service-ops:reviews',
      'loyalty:cards', 'loyalty:points', 'loyalty:benefits-used', 'loyalty:programs', 'loyalty:ranks', 'push:campaigns'
    ]
  },
  {
    key: 'tier-4',
    label: '4. Telemetry, BI & Master (B7)',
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

/**
 * Component gốc điều phối khung giao diện 2 cấp, định tuyến SPA, phiên SSO và tìm nhanh Ctrl+K.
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
  const [consentOpen, setConsentOpen] = useState(false);
  const [cName, setCName] = useState('Khách hàng Hyundai Me');
  const [cEmail, setCEmail] = useState('cskh@hyundaime.vn');
  const [cTier1, setCTier1] = useState(false);
  const [cTier2, setCTier2] = useState(true);
  const [cBusy, setCBusy] = useState(false);
  const [consentNotice, setConsentNotice] = useState('');

  const [pickerErr, setPickerErr] = useState('');

  const loadPickers = async () => {
    try {
      const p = await apiGet('/api/ops/pickers');
      setPickers(p);
      setPickerErr('');
    } catch (e) {
      setPickerErr(e?.message || 'Không nạp được danh mục pickers');
    }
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
    { path: 'memberships', label: 'Duyệt & Đồng bộ DMS hồ sơ hội viên', group: 'Tác vụ nhanh' },
    { path: 'service-ops:ro-crud', label: 'Tiếp nhận Lệnh sửa chữa mới', group: 'Tác vụ nhanh' },
    { path: 'loyalty:cards', label: 'Phát hành thẻ & Cộng điểm hội viên', group: 'Tác vụ nhanh' },
    { path: 'sales-reports:reports14', label: 'Tra cứu Báo cáo DMS & Loyalty', group: 'Tác vụ nhanh' },
    { path: 'showroom:fees', label: 'Dự toán giá lăn bánh & Xem ảnh 360°', group: 'Tác vụ nhanh' }
  ], []);

  const page = currentItem.page;
  const subTab = currentItem.subTab;

  return (
    <div className="hm-shell">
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

          <a
            href="#dashboard"
            className="hm-brand"
            onClick={(e) => { e.preventDefault(); navigate('dashboard'); }}
          >
            <div className="hm-brand-mark">HM</div>
            <div>
              <div className="hm-brand-name">Hyundai Me</div>
              <div className="hm-brand-sub">Điều hành Dịch vụ &amp; Hội viên</div>
            </div>
          </a>
        </div>

        <nav className="hm-top-tabs" aria-label="Phân hệ chính">
          {MODULES.map(mod => (
            <button
              key={mod.id}
              type="button"
              className={`hm-top-tab ${currentModule.id === mod.id ? 'active' : ''}`}
              onClick={() => selectModule(mod.id)}
            >
              <Icon name={mod.icon} size={15} />
              <span>{mod.label}</span>
            </button>
          ))}
        </nav>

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

          <a
            className="hm-top-btn"
            href="https://minisso.onrender.com/portal"
            target="_blank"
            rel="noreferrer"
            title="Về cổng dịch vụ Hyundai Thành Công"
          >
            <Icon name="external" size={14} />
            <span>Portal</span>
          </a>

          <button
            type="button"
            className="hm-top-btn"
            onClick={() => setConsentOpen(true)}
            title="Đồng thuận Dữ liệu Cá nhân NĐ 13/2023"
          >
            <Icon name="shield" size={14} />
            <span>NĐ 13/2023</span>
          </button>

          <button
            type="button"
            className="hm-top-btn"
            onClick={() => navigate('sso-gateway')}
            title="Cấu hình Kết nối & Đăng nhập SSO"
          >
            <Icon name={ssoUser ? 'shield' : 'settings'} size={14} />
            <span className="hm-top-btn-label">{ssoUser ? ssoUser.name : 'SSO'}</span>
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
            <span className="hm-sidebar-title">Luồng 4 Tầng Nghiệp vụ</span>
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

          <nav className="hm-subnav" aria-label="Màn hình theo 4 tầng quy trình">
            {visibleTiers.map(tier => (
              <div key={tier.key} style={{ marginBottom: 6 }}>
                <div className="hm-subnav-group-label">{tier.label}</div>
                {tier.items.map(item => (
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
            ))}
            {visibleTiers.length === 0 && (
              <div className="muted center" style={{ padding: '14px 8px' }}>Không tìm thấy mục phù hợp.</div>
            )}
          </nav>

          <div className="hm-sidebar-foot">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: 'var(--brand)', fontSize: 11.5 }}>Hyundai Me · Mobile Ops</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                {ssoUser ? `Tài khoản: ${ssoUser.name}` : 'Kết nối DMS trực tuyến'}
              </div>
            </div>
          </div>
        </aside>

        <div className="hm-main">
          <div className="hm-subbar">
            <div className="breadcrumb">
              <span>{currentModule.label}</span>
              <span>/</span>
              <strong>{currentItem.label}</strong>
            </div>

            <div className="hm-subbar-right">
              <div className="global-search">
                <span className="search-ic"><Icon name="search" size={14} /></span>
                <input
                  placeholder="Tìm nhanh KH, biển số, mã phiếu, VIN..."
                  value={globalSearch}
                  onChange={e => setGlobalSearch(e.target.value)}
                  aria-label="Tìm kiếm toàn cục"
                />
              </div>
              <a className="btn ghost xs" href="/api/v1/export/mobile.xlsx">Xuất Excel (.xlsx)</a>
              <a className="btn ghost xs" href="/api/v1/export/mobile.pdf" target="_blank" rel="noreferrer">In / Tải PDF</a>
              <span className="badge success hm-gw-badge">Hệ thống sẵn sàng</span>
            </div>
          </div>

          <main className="content-body">
            {pickerErr && <div className="flash err"><span>{pickerErr}</span><button type="button" className="ghost xs" onClick={() => setPickerErr('')}>×</button></div>}
            {page === 'dashboard' && <DashboardPage onNavigate={navigate} globalSearch={globalSearch} />}
            {page === 'appointments' && <AppointmentsPage pickers={pickers} globalSearch={globalSearch} onNavigate={navigate} />}
            {page === 'memberships' && <MembershipRegisterPage pickers={pickers} globalSearch={globalSearch} onNavigate={navigate} />}
            {page === 'garage' && (
              <GarageTrackerPage
                pickers={pickers}
                globalSearch={globalSearch}
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`garage:${t}`)}
                onNavigate={navigate}
              />
            )}
            {page === 'masters-push' && (
              <MastersPushPage
                activeTab={subTab}
                onTabChange={(t) => {
                  const prefix = t === 'campaigns' ? 'push' : 'masters';
                  setActiveRoute(`${prefix}:${t}`);
                }}
              />
            )}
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
            {page === 'mobile-platform' && (
              <MobilePlatformPage
                activeTab={subTab}
                onTabChange={(t) => setActiveRoute(`mobile:${t}`)}
              />
            )}
            {page === 'sso-gateway' && <SsoGatewayPage onSsoChange={setSsoUser} />}
          </main>
        </div>
      </div>

      <nav className="hm-mobile-bottomnav" aria-label="Điều hướng module nhanh">
        {MODULES.map(mod => (
          <button
            key={mod.id}
            type="button"
            className={`hm-mob-nav-btn ${currentModule.id === mod.id ? 'active' : ''}`}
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

      {consentOpen && (
        <div className="vc-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConsentOpen(false)}>
          <div className="vc-modal" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Đồng thuận Dữ liệu Cá nhân NĐ 13/2023</h3>
              <button type="button" className="vc-btn" onClick={() => setConsentOpen(false)}>Đóng</button>
            </div>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field"><label>Họ và tên *</label><input value={cName} onChange={e => setCName(e.target.value)} /></div>
              <div className="field"><label>Email *</label><input type="email" value={cEmail} onChange={e => setCEmail(e.target.value)} /></div>
            </div>
            <VinaConsentCheckbox
              consentProfileAndLogin={cTier1}
              consentPreferencesAndAiHistory={cTier2}
              onChangeTier1={setCTier1}
              onChangeTier2={setCTier2}
              showError={!cTier1}
              disabled={cBusy}
            />
            {consentNotice && <div className="flash ok" style={{ marginTop: 10, marginBottom: 0 }}>{consentNotice}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <a className="vc-btn" href={`/api/v1/consent/export?download=1&email=${encodeURIComponent(cEmail)}`} target="_blank" rel="noreferrer">
                Tải bản sao JSON
              </a>
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                disabled={cBusy || !cTier1}
                onClick={async () => {
                  setCBusy(true)
                  setConsentNotice('')
                  try {
                    await submitVinaConsent('', {
                      email: cEmail,
                      fullName: cName,
                      role: 'CSKH Mobile',
                      systemCode: 'MiniMobile',
                      consentProfileAndLogin: cTier1,
                      consentPreferencesAndAiHistory: cTier2
                    })
                    setConsentNotice('Đã lưu đồng thuận NĐ 13/2023 thành công.')
                  } catch (ex) {
                    setConsentNotice(ex.message)
                  } finally {
                    setCBusy(false)
                  }
                }}
              >
                {cBusy ? 'Đang lưu...' : 'Xác nhận lưu đồng thuận'}
              </button>
            </div>
          </div>
        </div>
      )}

      <VinaCopilotDrawer
        key={ssoUser?.sub || getSsoToken() || 'guest'}
        botName="FieldMobileCopilot"
        roleLabel={(ssoUser?.roles && ssoUser.roles.length) ? ssoUser.roles.join(', ') : 'QL Vận hành App · CSKH Mobile'}
        providerLabel="Gemini 3.5 Flash · Hybrid AI"
        authToken={getSsoToken() || null}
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
