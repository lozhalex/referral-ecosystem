import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings, UserPlus, HelpCircle, Headset, User } from 'lucide-react';
import ShareModal from '../ShareModal';

interface HeaderProps {
  module: 'domovoy' | 'auto' | 'tickets' | 'tutor' | 'projects' | 'rentals';
  showBack?: boolean;
}

const MODULE_TITLES = {
  domovoy: 'Домовой',
  auto: 'Помощник автомобилиста',
  tickets: 'Билеты',
  tutor: 'Репетиторы',
  projects: 'Совместные проекты',
  rentals: 'Аренда и коливинг',
};

const iconBtn =
  'w-9 h-9 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white hover:bg-white/10 transition';

export function Header({ module, showBack = false }: HeaderProps) {
  const navigate = useNavigate();
  const [showShareModal, setShowShareModal] = useState(false);

  const userPhone = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      return user.phone || '';
    } catch {
      return '';
    }
  })();

  const handleBack = () => navigate(-1);
  const handleHome = () => navigate('/');
  const handleSettings = () => navigate(`/${module}/settings`);

  return (
    <>
      <header
        className="flex items-center justify-between px-4 py-3 sticky top-0 z-30"
        style={{
          background: 'rgba(15, 23, 42, 0.8)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(139, 92, 246, 0.2)',
        }}
      >
        {/* Левая часть: иконка + название (клик → главная) */}
        <div className="flex items-center gap-3 min-w-0">
          {showBack && (
            <button onClick={handleBack} className="text-gray-300 hover:text-white transition" aria-label="Назад">
              ←
            </button>
          )}
          <button onClick={handleHome} className="flex items-center gap-2 hover:opacity-80 transition min-w-0" title="На главную Бумеранг">
            <img
              src="/bumi/pose-1.svg"
              alt="Буми"
              className="w-8 h-8 flex-shrink-0"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <span className="font-semibold text-white hidden sm:inline truncate" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
              {MODULE_TITLES[module]}
            </span>
          </button>
        </div>

        {/* Правая часть: настройки, пригласить, FAQ, поддержка, профиль */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button onClick={handleSettings} title="Настройки" aria-label="Настройки" className={iconBtn}>
            <Settings className="w-5 h-5" />
          </button>
          <button onClick={() => setShowShareModal(true)} title="Пригласить друга" aria-label="Пригласить друга" className={iconBtn}>
            <UserPlus className="w-5 h-5" />
          </button>
          <button onClick={() => navigate('/faq')} title="Частые вопросы" aria-label="Частые вопросы" className={iconBtn}>
            <HelpCircle className="w-5 h-5" />
          </button>
          <button onClick={() => navigate('/support')} title="Написать в поддержку" aria-label="Поддержка" className={iconBtn}>
            <Headset className="w-5 h-5" />
          </button>
          <button onClick={() => navigate('/profile')} title="Профиль" aria-label="Профиль" className={iconBtn}>
            <User className="w-5 h-5" />
          </button>
        </div>
      </header>

      {showShareModal && (
        <ShareModal moduleId={module} userPhone={userPhone} onClose={() => setShowShareModal(false)} />
      )}
    </>
  );
}