import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Search, ClipboardList, User } from 'lucide-react';
import { Header } from '../../components/layout/Header';
import RentalsDashboard from './RentalsDashboard';
import RentalsList from './RentalsList';
import CreateListing from './CreateListing';
import ListingDetail from './ListingDetail';
import MyRentals from './MyRentals';
import RentalsSettings from './RentalsSettings';
import Profile from './Profile';

// 🆕 27_3.docx: стандартный хедер экосистемы (Header): логотип → '/',
// кнопки Настройки → Пригласить → FAQ → Поддержка → Профиль (/profile общий).
// Модульный профиль (/rentals/profile) — только через нижнюю навигацию.
export default function Rentals() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  const detailMatch = pathname.match(/^\/rentals\/(\d+)/);

  const renderContent = () => {
    if (detailMatch) return <ListingDetail listingId={Number(detailMatch[1])} />;
    if (pathname.startsWith('/rentals/list')) return <RentalsList />;
    if (pathname.startsWith('/rentals/create')) return <CreateListing />;
    if (pathname.startsWith('/rentals/my')) return <MyRentals />;
    if (pathname.startsWith('/rentals/settings')) return <RentalsSettings />;
    if (pathname.startsWith('/rentals/profile')) return <Profile />;
    return <RentalsDashboard />;
  };

  const navItems = [
    { id: 'home', icon: Home, label: 'Главная', path: '/rentals', active: pathname === '/rentals' || pathname === '/rentals/' },
    { id: 'search', icon: Search, label: 'Поиск', path: '/rentals/list', active: pathname.startsWith('/rentals/list') || !!detailMatch },
    { id: 'my', icon: ClipboardList, label: 'Мои аренды', path: '/rentals/my', active: pathname.startsWith('/rentals/my') || pathname.startsWith('/rentals/create') },
    { id: 'profile', icon: User, label: 'Профиль', path: '/rentals/profile', active: pathname.startsWith('/rentals/profile') },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100 pb-20">
      {/* Стандартный хедер экосистемы (как в Помощнике автомобилиста) */}
      <Header module="rentals" />

      <div className="max-w-3xl mx-auto px-4 py-5">
        {renderContent()}
      </div>

      {/* Нижняя навигация модуля */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur border-t border-white/10">
        <div className="max-w-3xl mx-auto grid grid-cols-4">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center gap-1 py-2.5 transition ${item.active ? 'text-teal-400' : 'text-slate-500 hover:text-slate-300'}`}
            >
              <item.icon className="w-5 h-5" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}