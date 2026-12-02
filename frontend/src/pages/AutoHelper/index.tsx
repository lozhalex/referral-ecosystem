import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import Journal from './Journal';
import Cars from './Cars';
import Settings from './Settings';
import Profile from './Profile';
// import OnboardingModal from '../../components/OnboardingModal'; // онбординг отключён
import ShareModal from '../../components/ShareModal';

/* онбординг отключён
const autoOnboardingSteps = [
  {
    title: 'Добро пожаловать в Помощник автомобилиста!',
    text: 'Ведите цифровой журнал обслуживания авто. Получайте умные прогнозы по обслуживанию.',
    bumiPose: 1
  },
  {
    title: 'Вводите пробег раз в месяц',
    text: 'Система рассчитает средний темп и подскажет, когда потребуется следующее обслуживание.',
    bumiPose: 2
  },
  {
    title: 'Покажите мастеру QR-код',
    text: 'Мастер сам внесёт запись в журнал. Вы получите уведомление.',
    bumiPose: 3
  },
  {
    title: 'Начнём?',
    text: 'Добавьте данные об автомобиле и введите пробег за 2 минуты.',
    actionLabel: 'Добавить автомобиль',
    bumiPose: 4
  }
];
*/

export default function AutoHelper() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  const [selectedCarId, setSelectedCarId] = useState<number | null>(null);
  // const [showAutoOnboarding, setShowAutoOnboarding] = useState(false); // онбординг отключён
  const [showShareModal, setShowShareModal] = useState(false);

  const userPhone = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      return user.phone || '';
    } catch {
      return '';
    }
  })();

  const getActiveTab = () => {
    if (pathname === '/auto' || pathname === '/auto/') return 'dashboard';
    if (pathname.startsWith('/auto/journal')) return 'journal';
    if (pathname.startsWith('/auto/cars')) return 'cars';
    if (pathname.startsWith('/auto/profile')) return 'profile';
    if (pathname.startsWith('/auto/settings')) return 'settings';
    return 'dashboard';
  };

  const activeTab = getActiveTab();

  /* онбординг отключён
  useEffect(() => {
    const hasSeen = localStorage.getItem('onboarding_auto_shown');
    if (!hasSeen && activeTab === 'dashboard') {
      setTimeout(() => setShowAutoOnboarding(true), 500);
    }
  }, [activeTab]);

  const handleAutoOnboardingComplete = () => {
    setShowAutoOnboarding(false);
    localStorage.setItem('onboarding_auto_shown', 'true');
    navigate('/auto/cars');
  };
  */

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <Dashboard
            selectedCarId={selectedCarId}
            onCarChange={setSelectedCarId}
            onTabChange={(tab: string) => navigate(`/auto/${tab}`)}
          />
        );
      case 'journal':
        return (
          <Journal
            selectedCarId={selectedCarId}
            onCarChange={setSelectedCarId}
          />
        );
      case 'cars':
        return <Cars onCarChange={setSelectedCarId} />;
      case 'profile':
        return <Profile />;
      case 'settings':
        return <Settings />;
      default:
        return (
          <Dashboard
            selectedCarId={selectedCarId}
            onCarChange={setSelectedCarId}
            onTabChange={(tab: string) => navigate(`/auto/${tab}`)}
          />
        );
    }
  };

  return (
    <>
      {renderContent()}
      {/*showAutoOnboarding && (
        <OnboardingModal
          steps={autoOnboardingSteps}
          storageKey="onboarding_auto_shown"
          onComplete={handleAutoOnboardingComplete}
        />
      )*/}
      {showShareModal && (
        <ShareModal
          moduleId="auto"
          userPhone={userPhone}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </>
  );
}