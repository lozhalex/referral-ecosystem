import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ShareModal from './ShareModal';
import { UserPlus, User, LogOut, HelpCircle, Vote } from 'lucide-react';

interface HeaderProps {
  user: { phone: string; role: string } | null;
  onLogout: () => void;
}

export default function Header({ user, onLogout }: HeaderProps) {
  const navigate = useNavigate();
  const [showShareModal, setShowShareModal] = useState(false);
  const isAdmin = user?.role === 'admin' || user?.role === 'SUPER_ADMIN';
  const isEventOrganizer = user?.role === 'event_organizer';

  return (
    <header className="glass border-b border-white/10 sticky top-0 z-40 backdrop-blur-xl bg-dark-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div
            className="flex items-center gap-2 cursor-pointer"
            onClick={() => navigate('/')}
          >
            <img src="/logo-mark.svg" alt="Бумеранг" className="h-8 w-auto" />
            <span className="text-xl font-bold text-white font-display hidden sm:inline-block">Бумеранг</span>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <span className="hidden sm:block text-sm text-slate-300 mr-2">
                  Привет, {user.phone}
                </span>
                {isAdmin && (
                  <button
                    onClick={() => navigate('/admin')}
                    title="Админ-панель"
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                  >
                    <span className="text-lg font-bold">А</span>
                  </button>
                )}
                {isEventOrganizer && (
                  <button
                    onClick={() => navigate('/events-manager')}
                    title="Управление мероприятиями"
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                  >
                    🎟️
                  </button>
                )}
                <button
                  onClick={() => setShowShareModal(true)}
                  title="Пригласить друга"
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                >
                  <UserPlus className="w-5 h-5" />
                </button>
                <button
                  onClick={() => navigate('/profile')}
                  title="Профиль"
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                >
                  <User className="w-5 h-5" />
                </button>
                <button
                  onClick={() => navigate('/roadmap')}
                  title="Голосование за модули"
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                >
                  <Vote className="w-5 h-5" />
                </button>
                <button
                  onClick={() => navigate('/faq')}
                  title="Частые вопросы"
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
                >
                  <HelpCircle className="w-5 h-5" />
                </button>
                <button
                  onClick={onLogout}
                  title="Выйти"
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => navigate('/login')}
                  className="px-4 py-2 text-sm font-medium text-slate-300 glass hover:bg-white/10 rounded-xl transition border border-white/10"
                >
                  Войти
                </button>
                <button
                  onClick={() => navigate('/register')}
                  className="px-4 py-2 text-sm font-medium text-white btn-neon rounded-xl"
                >
                  Регистрация
                </button>
              </>
            )}
          </div>
        </div>
        <div className="pb-3 text-center hidden sm:block">
          <p className="text-sm text-slate-400 italic">
            Всё возвращается. Одна экосистема жизни.
          </p>
        </div>
      </div>
      {showShareModal && user && (
        <ShareModal
          moduleId="home"
          userPhone={user.phone}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </header>
  );
}