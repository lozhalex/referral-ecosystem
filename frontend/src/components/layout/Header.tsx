import { useNavigate } from 'react-router-dom';
import { Settings } from 'lucide-react';

interface HeaderProps {
  module: 'domovoy' | 'auto' | 'tickets';
  showBack?: boolean;
}

const MODULE_TITLES = {
  domovoy: 'Домовой',
  auto: 'Помощник автомобилиста',
  tickets: 'Билеты',
};

export function Header({ module, showBack = false }: HeaderProps) {
  const navigate = useNavigate();

  const handleBack = () => {
    navigate(-1);
  };

  const handleHome = () => {
    navigate('/');
  };

  const handleSettings = () => {
    navigate(`/${module}/settings`);
  };

  return (
    <header
      className="flex items-center justify-between px-4 py-3"
      style={{
        background: 'rgba(15, 23, 42, 0.8)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(139, 92, 246, 0.2)',
      }}
    >
      <div className="flex items-center gap-3">
        {showBack && (
          <button
            onClick={handleBack}
            className="text-gray-300 hover:text-white transition"
            aria-label="Назад"
          >
            ←
          </button>
        )}
        <button
          onClick={handleHome}
          className="flex items-center gap-2"
          title="На главную Бумеранг"
        >
          <img
            src="/bumi/pose-1.png"
            alt="Буми"
            className="w-8 h-8"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
          <span
            className="font-semibold text-white hidden sm:inline"
            style={{ fontFamily: 'Space Grotesk, sans-serif' }}
          >
            {MODULE_TITLES[module]}
          </span>
        </button>
      </div>

      <button
        onClick={handleSettings}
        className="text-gray-300 hover:text-white transition"
        aria-label="Настройки"
      >
        <Settings className="w-6 h-6" />
      </button>
    </header>
  );
}