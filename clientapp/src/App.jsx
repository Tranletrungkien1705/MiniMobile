import React, { useEffect, useState } from 'react';
import { apiGet, getSsoToken } from './api';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import MembershipRegisterPage from './pages/MembershipRegisterPage';
import ServiceOpsPage from './pages/ServiceOpsPage';
import LoyaltyPage from './pages/LoyaltyPage';
import SalesReportsPage from './pages/SalesReportsPage';
import ShowroomWebPage from './pages/ShowroomWebPage';
import SsoGatewayPage from './pages/SsoGatewayPage';

const NAV_ITEMS = [
  { id: 'dashboard', section: 'Vận hành', icon: '📊', label: 'Tổng quan KPI' },
  { id: 'appointments', section: 'Vận hành', icon: '📅', label: 'Đặt hẹn dịch vụ (Ser_App)' },
  { id: 'memberships', section: 'Vận hành', icon: '🪪', label: 'Đăng ký HV (HyundaiMe)' },
  { id: 'service-ops', section: 'Dịch vụ & Xưởng', icon: '🔧', label: 'Lệnh sửa chữa & Nhắc BD' },
  { id: 'loyalty', section: 'Loyalty & Thẻ', icon: '💳', label: 'Thẻ, Điểm & Ưu đãi' },
  { id: 'sales-reports', section: 'DMS & Báo cáo', icon: '📈', label: 'Bán xe & 14 Báo cáo' },
  { id: 'showroom', section: 'HTC Web/Tablet', icon: '🚘', label: 'Xe, Biểu phí, Tin tức & 360°' },
  { id: 'sso-gateway', section: 'Hệ thống', icon: '⚙️', label: 'Gateway & MiniSSO' }
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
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

  const navigate = (nextPage) => {
    setPage(nextPage);
    setSidebarOpen(false);
    loadPickers();
  };

  const sections = ['Vận hành', 'Dịch vụ & Xưởng', 'Loyalty & Thẻ', 'DMS & Báo cáo', 'HTC Web/Tablet', 'Hệ thống'];

  return (
    <div className="app-shell">
      <div className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)} />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div>
            <div className="brand-title">📱 MiniMobile</div>
            <div className="brand-sub">HyundaiMe &amp; DMS Portal (23 Actions)</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Điều hướng chính">
          {sections.map(sec => (
            <React.Fragment key={sec}>
              <div className="nav-section">{sec}</div>
              {NAV_ITEMS.filter(n => n.section === sec).map(item => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={page === item.id ? 'active' : ''}
                  onClick={e => { e.preventDefault(); navigate(item.id); }}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </a>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div>Gateway: <b>HTC.TV.MobileApp.API</b></div>
          <div style={{ opacity: 0.85, marginTop: 2 }}>
            {ssoUser ? `SSO: ${ssoUser.name}` : 'Chế độ Gateway trực tiếp'}
          </div>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="menu-btn" onClick={() => setSidebarOpen(o => !o)} aria-label="Mở menu">☰</button>
            <div className="global-search">
              <span className="search-ic">🔍</span>
              <input
                placeholder="Tìm nhanh tên KH, biển số, mã phiếu, VIN..."
                value={globalSearch}
                onChange={e => setGlobalSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="topbar-right">
            <span className="badge ok">Gateway API Ready</span>
            <button type="button" className="ghost sm" onClick={() => navigate('sso-gateway')}>
              {ssoUser ? `👤 ${ssoUser.name}` : '🔑 Cấu hình / SSO'}
            </button>
          </div>
        </header>

        <main className="page-content">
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
    </div>
  );
}
