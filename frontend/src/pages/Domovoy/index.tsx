import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import History from './History';
import Input from './Input';
import Profile from './Profile';
import AddMeter from './AddMeter';
import Settings from './Settings';
import CreateRequest from './CreateRequest';
import MasterApply from './MasterApply';
import MasterRequests from './MasterRequests';
import RequestDetails from './RequestDetails';
import House from './House';
import HouseCreate from './HouseCreate';
// import OnboardingModal from '../../components/OnboardingModal'; // онбординг отключён
import ShareModal from '../../components/ShareModal';
/* онбординг отключён
const domovoyOnboardingSteps = [
  {
    title: 'Добро пожаловать в Домовой!',
    text: 'Контролируй счётчики без штрафов и вызывай мастеров для мелкого ремонта.',
    bumiPose: 1
  },
  {
    title: 'Вводи показания каждый месяц',
    text: 'Получай напоминания за 3 дня до дедлайна и отслеживай расход ресурсов.',
    bumiPose: 2
  },
  {
    title: 'Выгружай отчёты для УК',
    text: 'Копируй данные или скачивай PDF для управляющей компании.',
    bumiPose: 3
  },
  {
    title: 'Начнём?',
    text: 'Добавь свою квартиру и первый счётчик всего за 2 минуты.',
    actionLabel: 'Добавить счётчик',
    bumiPose: 4
  }
];
*/
export default function Domovoy() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;
  // const [showOnboarding, setShowOnboarding] = useState(false); // онбординг отключён
  const [showShareModal, setShowShareModal] = useState(false);
  const userPhone = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      return user.phone || '';
    } catch {
      return '';
    }
  })();

  // Определяем активную вкладку по URL
  const getActiveTab = () => {
    if (pathname === '/domovoy' || pathname === '/domovoy/') return 'dashboard';
    if (pathname.startsWith('/domovoy/meters')) return 'input';
    if (pathname.startsWith('/domovoy/history')) return 'history';
    if (pathname.startsWith('/domovoy/house/create')) return 'houseCreate';
    if (pathname.startsWith('/domovoy/house')) return 'house';
    if (pathname.startsWith('/domovoy/input')) return 'input';
    if (pathname.startsWith('/domovoy/profile')) return 'profile';
    if (pathname.startsWith('/domovoy/add-meter')) return 'addMeter';
    if (pathname.startsWith('/domovoy/settings')) return 'settings';
    if (pathname.startsWith('/domovoy/create-request')) return 'createRequest';
    if (pathname.startsWith('/domovoy/master-apply')) return 'masterApply';
    if (pathname.startsWith('/domovoy/master-requests')) return 'masterRequests';
    if (/^\/domovoy\/requests\/\d+/.test(pathname)) return 'requestDetails';
    return 'dashboard';
  };
  const activeTab = getActiveTab();

  /* онбординг отключён
  useEffect(() => {
    const hasSeen = localStorage.getItem('onboarding_domovoy_shown');
    if (!hasSeen && activeTab === 'dashboard') {
      setTimeout(() => setShowOnboarding(true), 500);
    }
  }, [activeTab]);
  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
    localStorage.setItem('onboarding_domovoy_shown', 'true');
  };
  */

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <Dashboard
            onNavigateToInput={() => navigate('/domovoy/meters')}
            onAddMeter={() => navigate('/domovoy/add-meter')}
          />
        );
      case 'history':
        return <History />;
      case 'house':
        return <House />;
      case 'houseCreate':
        return <HouseCreate />;
      case 'input':
        return <Input onAddMeter={() => navigate('/domovoy/add-meter')} />;
      case 'profile':
        return <Profile />;
      case 'addMeter':
        return <AddMeter onBack={() => navigate('/domovoy/meters')} />;
      case 'createRequest':
        return <CreateRequest onBack={() => navigate('/domovoy')} />;
      case 'masterApply':
        return <MasterApply onBack={() => navigate('/domovoy')} />;
      case 'masterRequests':
        return <MasterRequests onBack={() => navigate('/domovoy')} />;
      case 'requestDetails': {
        const id = Number(pathname.match(/^\/domovoy\/requests\/(\d+)/)?.[1]);
        return <RequestDetails requestId={id} onBack={() => navigate('/domovoy')} />;
      }
      case 'settings':
        return (
          <Settings
            onBack={() => navigate('/domovoy')}
            onAddMeter={() => navigate('/domovoy/add-meter')}
          />
        );
      default:
        return (
          <Dashboard
            onNavigateToInput={() => navigate('/domovoy/meters')}
            onAddMeter={() => navigate('/domovoy/add-meter')}
          />
        );
    }
  };

  return (
    <>
      {renderContent()}
      {/* showOnboarding && (
        <OnboardingModal
          steps={domovoyOnboardingSteps}
          storageKey="onboarding_domovoy_shown"
          onComplete={handleOnboardingComplete}
        />
      ) */}
      {showShareModal && (
        <ShareModal
          moduleId="domovoy"
          userPhone={userPhone}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </>
  );
}