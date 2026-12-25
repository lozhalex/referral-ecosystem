import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, BarChart3, ScrollText, User, Users, Car, BookOpen, Ticket, Theater, GraduationCap, Compass, Briefcase, Building2 } from 'lucide-react';
import { apiClient } from '../../api/client';

interface BottomNavProps {
  module: 'domovoy' | 'auto' | 'tickets' | 'tutor' | 'projects';
}

interface Tab {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  path: string;
}

const NAV_CONFIG: Record<string, Tab[]> = {
  domovoy: [
    { id: 'home', icon: Home, label: 'Главная', path: '/domovoy' },
    { id: 'meters', icon: BarChart3, label: 'Счётчики', path: '/domovoy/meters' },
    { id: 'history', icon: ScrollText, label: 'История', path: '/domovoy/history' },
    { id: 'house', icon: Building2, label: 'Мой дом', path: '/domovoy/house' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/domovoy/profile' },
  ],
  auto: [
    { id: 'home', icon: Home, label: 'Главная', path: '/auto' },
    { id: 'journal', icon: BookOpen, label: 'Журнал', path: '/auto/journal' },
    { id: 'cars', icon: Car, label: 'Авто', path: '/auto/cars' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/auto/profile' },
  ],
  tickets: [
    { id: 'home', icon: Home, label: 'Главная', path: '/tickets' },
    { id: 'events', icon: Theater, label: 'Мероприятия', path: '/tickets/events' },
    { id: 'clubs', icon: Users, label: 'Клубы', path: '/tickets/clubs' },
    { id: 'my', icon: Ticket, label: 'Мои билеты', path: '/tickets/my' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/tickets/profile' },
  ],
  tutor: [
    { id: 'home', icon: Home, label: 'Главная', path: '/tutor' },
    { id: 'requests', icon: ScrollText, label: 'Заявки', path: '/tutor/requests' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/tutor/profile' },
  ],
  tutorTeacher: [
    { id: 'home', icon: Home, label: 'Главная', path: '/tutor' },
    { id: 'requests', icon: ScrollText, label: 'Заявки', path: '/tutor/requests' },
    { id: 'teacher', icon: GraduationCap, label: 'Учительская', path: '/tutor/teacher' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/tutor/profile' },
  ],
  projects: [
    { id: 'home', icon: Home, label: 'Главная', path: '/projects' },
    { id: 'explore', icon: Compass, label: 'Проекты', path: '/projects/explore' },
    { id: 'my', icon: Briefcase, label: 'Мои', path: '/projects/my' },
    { id: 'profile', icon: User, label: 'Профиль', path: '/projects/profile' },
  ],
};

export function BottomNav({ module }: BottomNavProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isTutor, setIsTutor] = useState(false);
  const [isHouseRepresentative, setIsHouseRepresentative] = useState(false);

  useEffect(() => {
    if (module !== 'tutor') return;
    apiClient.get('/api/tutor/profile')
      .then((res) => setIsTutor(res.data.profile?.status === 'approved'))
      .catch(() => setIsTutor(false));
  }, [module, location.pathname]);

  // 🆕 24.docx: вкладка «Мой дом» — только представителям approved-домов
  useEffect(() => {
    if (module !== 'domovoy') return;
    apiClient.get('/api/houses/my-role')
      .then((res) => setIsHouseRepresentative(!!res.data.isRepresentative))
      .catch(() => setIsHouseRepresentative(false));
  }, [module, location.pathname]);

  const baseTabs = module === 'tutor' && isTutor ? NAV_CONFIG.tutorTeacher : (NAV_CONFIG[module] || []);
  const tabs = module === 'domovoy' && !isHouseRepresentative
    ? baseTabs.filter((tab) => tab.id !== 'house')
    : baseTabs;

  const activeTab = tabs.find((tab) => {
    if (tab.path === location.pathname) return true;
    if (tab.path !== `/${module}` && location.pathname.startsWith(tab.path + '/'))
      return true;
    return false;
  })?.id;

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 flex justify-around items-center py-2"
      style={{
        background: 'rgba(15, 23, 42, 0.95)',
        backdropFilter: 'blur(12px)',
        borderTop: '1px solid rgba(139, 92, 246, 0.2)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        zIndex: 50,
      }}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            onClick={() => navigate(tab.path)}
            className="flex flex-col items-center gap-1 px-3 py-1 transition-all"
            style={{
              color: isActive ? '#a78bfa' : '#9ca3af',
              transform: isActive ? 'scale(1.05)' : 'scale(1)',
            }}
          >
            <Icon className="w-6 h-6" />
            <span
              className="text-xs font-medium"
              style={{ fontFamily: 'Inter, sans-serif' }}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
