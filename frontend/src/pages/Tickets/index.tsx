import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import MyTickets from './MyTickets';
import Events from './Events';
import Profile from './Profile';
import Settings from './Settings';

export default function Tickets() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  const getActiveTab = () => {
    if (pathname === '/tickets' || pathname === '/tickets/') return 'dashboard';
    if (pathname.startsWith('/tickets/events')) return 'events';
    if (pathname.startsWith('/tickets/my')) return 'my';
    if (pathname.startsWith('/tickets/profile')) return 'profile';
    if (pathname.startsWith('/tickets/settings')) return 'settings';
    return 'dashboard';
  };

  const activeTab = getActiveTab();

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard onNavigate={(path: string) => navigate(path)} />;
      case 'events':
        return <Events />;
      case 'my':
        return <MyTickets />;
      case 'profile':
        return <Profile />;
      case 'settings':
        return <Settings />;
      default:
        return <Dashboard onNavigate={(path: string) => navigate(path)} />;
    }
  };

  return <>{renderContent()}</>;
}