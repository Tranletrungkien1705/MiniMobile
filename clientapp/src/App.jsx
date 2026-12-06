/**
 * @fileoverview Khung ứng dụng chính (App Shell) của Hyundai Me · Mobile Ops.
 * Cung cấp thanh điều hướng bên trái (responsive drawer cho 390x844), Topbar cố định,
 * thanh tìm kiếm toàn cục, Command Palette (Ctrl+K) và bộ nạp danh mục Picker dùng chung.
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

const NAV_ITEMS = [
  { id: 'dashboard', section: 'Vận hành', icon: 'dashboard', label: 'Tổng quan điều hành' },
  { id: 'appointments', section: 'Vận hành', icon: 'calendar', label: 'Đặt hẹn dịch vụ (Ser_App)' },
  { id: 'memberships', section: 'Vận hành', icon: 'users', label: 'Đăng ký hội viên (HyundaiMe)' },
  { id: 'service-ops', section: 'Dịch vụ & Xưởng', icon: 'wrench', label: 'Lệnh sửa chữa & Nhắc BD' },
  { id: 'loyalty', section: 'Loyalty & Thẻ', icon: 'award', label: 'Thẻ hội viên, Điểm & Ưu đãi' },
  { id: 'sales-reports', section: 'DMS & Báo cáo', icon: 'chart', label: 'Bán xe & 14 Báo cáo DMS' },
  { id: 'showroom', section: 'HTC Web/Tablet', icon: 'car', label: 'Showroom Xe, Biểu phí & 360°' },
  { id: 'sso-gateway', section: 'Hệ thống', icon: 'settings', label: 'Cấu hình Gateway & MiniSSO' }
];

const SECTIONS = ['Vận hành', 'Dịch vụ & Xưởng', 'Loyalty & Thẻ', 'DMS & Báo cáo', 'HTC Web/Tablet', 'Hệ thống'];

/**
 * Component gốc điều phối định tuyến SPA, trạng thái phiên MiniSSO và Command Palette (Ctrl+K).
 * @returns {JSX.Element}
 */
export default function App() {
  const [page, setPage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = (nextPage) => {
    setPage(nextPage);
    setSidebarOpen(false);
    loadPickers();
  };

  const currentNav = useMemo(() => NAV_ITEMS.find(n => n.id === page) || NAV_ITEMS[0], [page]);

  const filteredNavItems = useMemo(() => {
    const k = sidebarFilter.trim().toLowerCase();
    if (!k) return NAV_ITEMS;
    return NAV_ITEMS.filter(n => `${n.label} ${n.section}`.toLowerCase().includes(k));
  }, [sidebarFilter]);

  const paletteItems = useMemo(() => [
    ...NAV_ITEMS.map(n => ({ path: n.id, label: n.label, group: n.section })),
    { path: 'appointments', label: 'Tạo lịch hẹn bảo dưỡng mới (CreateServiceApp)', group: 'Tác vụ nhanh' },
    { path: 'memberships', label: 'Duyệt & Đồng bộ DMS hồ sơ hội viên', group: 'Tác vụ nhanh' },
    { path: 'service-ops', label: 'Tiếp nhận Lệnh sửa chữa (Ser_RO)', group: 'Tác vụ nhanh' },
    { path: 'loyalty', label: 'Phát hành thẻ & Cộng điểm hội viên', group: 'Tác vụ nhanh' },
    { path: 'sales-reports', label: 'Tra cứu 14 API Báo cáo HTCReport', group: 'Tác vụ nhanh' },
    { path: 'showroom', label: 'Dự toán giá lăn bánh & Xem ảnh 360°', group: 'Tác vụ nhanh' }
  ], []);

  return (
    <div className="app-shell">
      <div className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)} />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Thanh điều hướng">
        <div className="sidebar-brand">
          <div className="brand-mark">HM</div>
          <div className="brand-info">
            <div className="brand-title">Hyundai Me · Mobile Ops</div>
            <div className="brand-sub">Portal Vận hành &amp; DMS (23 Actions)</div>
          </div>
        </div>

        <div className="sidebar-search">
          <input
            type="search"
            value={sidebarFilter}
            onChange={e => setSidebarFilter(e.target.value)}
            placeholder="Lọc phân hệ..."
            aria-label="Lọc danh mục phân hệ"
          />
        </div>

        <nav className="sidebar-nav" aria-label="Điều hướng chính">
          {SECTIONS.map(sec => {
            const secItems = filteredNavItems.filter(n => n.section === sec);
            if (!secItems.length) return null;
            return (
              <div className="nav-group" key={sec}>
                <div className="nav-section">{sec}</div>
                {secItems.map(item => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className={`nav-link ${page === item.id ? 'active' : ''}`}
                    onClick={e => { e.preventDefault(); navigate(item.id); }}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </a>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div>
            <div style={{ fontWeight: 600, color: '#f8fafc' }}>Gateway: HTC.TV.MobileApp.API</div>
            <div style={{ opacity: 0.78, marginTop: 2 }}>
              {ssoUser ? `MiniSSO: ${ssoUser.name}` : 'Chế độ Gateway nội bộ'}
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="menu-btn" onClick={() => setSidebarOpen(o => !o)} aria-label="Mở menu">
              <Icon name="menu" size={18} />
            </button>
            <div className="breadcrumb">
              <span>{currentNav.section}</span>
              <span>/</span>
              <strong>{currentNav.label}</strong>
            </div>
            <div className="global-search">
              <span className="search-ic"><Icon name="search" size={15} /></span>
              <input
                placeholder="Tìm nhanh KH, biển số, mã phiếu, VIN..."
                value={globalSearch}
                onChange={e => setGlobalSearch(e.target.value)}
                aria-label="Tìm kiếm toàn cục"
              />
            </div>
          </div>

          <div className="topbar-right">
            <button type="button" className="cmd-trigger" onClick={() => setCmdOpen(true)} title="Tìm nhanh phân hệ (Ctrl+K)">
              <Icon name="search" size={14} />
              <span>Tìm nhanh</span>
              <span className="kbd">Ctrl+K</span>
            </button>
            <span className="badge success topbar-status-badge">Gateway Ready</span>
            <button type="button" className="btn ghost sm" onClick={() => navigate('sso-gateway')}>
              <Icon name={ssoUser ? 'shield' : 'settings'} size={14} />
              <span>{ssoUser ? ssoUser.name : 'Gateway / SSO'}</span>
            </button>
          </div>
        </header>

        <main className="content-body">
          {page === 'dashboard' && <DashboardPage onNavigate={navigate} globalSearch={globalSearch} />}
          {page === 'appointments' && <AppointmentsPage pickers={pickers} globalSearch={globalSearch} />}
          {page === 'memberships' && <MembershipRegisterPage pickers={pickers} globalSearch={globalSearch} />}
          {page === 'service-ops' && <ServiceOpsPage pickers={pickers} globalSearch={globalSearch} />}
          {page === 'loyalty' && <LoyaltyPage pickers={pickers} globalSearch={globalSearch} />}
          {page === 'sales-reports' && <SalesReportsPage pickers={pickers} globalSearch={globalSearch} />}
          {page === 'showroom' && <ShowroomWebPage globalSearch={globalSearch} />}
          {page === 'sso-gateway' && <SsoGatewayPage onSsoChange={setSsoUser} />}
        </main>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        items={paletteItems}
        onNavigate={navigate}
      />
    </div>
  );
}
