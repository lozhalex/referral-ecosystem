import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import MyTickets from './MyTickets';
import Events from './Events';
import Profile from './Profile';
import Settings from './Settings';
import MyClubs from './MyClubs';
import ClubDetail from './ClubDetail';
import ClubEventCreate from './ClubEventCreate';

export default function Tickets() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  // 🆕 26.docx: клубы — /tickets/clubs, /tickets/clubs/:id, /tickets/clubs/:id/events/create
  const clubEventCreateMatch = pathname.match(/^\/tickets\/clubs\/(\d+)\/events\/create/);
  if (clubEventCreateMatch) {
    return <ClubEventCreate clubId={Number(clubEventCreateMatch[1])} />;
  }
  const clubDetailMatch = pathname.match(/^\/tickets\/clubs\/(\d+)/);
  if (clubDetailMatch) {
    return <ClubDetail clubId={Number(clubDetailMatch[1])} />;
  }

  const getActiveTab = () => {
    if (pathname === '/tickets' || pathname === '/tickets/') return 'dashboard';
    if (pathname.startsWith('/tickets/events')) return 'events';
    if (pathname.startsWith('/tickets/clubs')) return 'clubs';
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
      case 'clubs':
        return <MyClubs />;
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