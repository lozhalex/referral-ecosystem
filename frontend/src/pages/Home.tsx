import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Car, Building, Ticket, HardHat, Truck, Users,
  Home as HomeIcon, Calendar, Tent, Globe, Construction, Leaf, Heart,
  Smartphone, Gift, Coins, ChevronDown, ChevronUp,
  Sparkles, Briefcase, Palette, Map, UtensilsCrossed, Star, Rocket, Key, GraduationCap
} from 'lucide-react';
import Header from '../components/Header';
import Skeleton from '../components/Skeleton';
// import OnboardingModal from '../components/OnboardingModal'; // онбординг отключён
import { projects } from '../data/projects';
import { apiClient } from '../api/client';

const getUserCountText = (count: number) => {
  const lastTwo = count % 100;
  const lastOne = count % 10;
  if (lastTwo > 10 && lastTwo < 20) return 'человек';
  if (lastOne > 1 && lastOne < 5) return 'человека';
  if (lastOne === 1) return 'человек';
  return 'человек';
};

const getVotesText = (count: number) => {
  const lastTwo = count % 100;
  const lastOne = count % 10;
  if (lastTwo > 10 && lastTwo < 20) return 'голосов';
  if (lastOne > 1 && lastOne < 5) return 'голоса';
  if (lastOne === 1) return 'голос';
  return 'голосов';
};

// Маппинг id модуля → lucide-иконка
const MODULE_ICONS: Record<string, any> = {
  auto: Car,
  domovoy: Building,
  tickets: Ticket,
  daylabor: HardHat,
  carpooling: Users,
  gruzchiki: Truck,
  housing: Key,
  booking: Calendar,
  glamping: Tent,
  travel: Globe,
  building: Construction,
  eco: Leaf,
  dating: Heart,
  tutor: GraduationCap,
  projects: Rocket,
  cleaning: Sparkles,
  job: Briefcase,
  clubs: Palette,
  quest: Map,
  food: UtensilsCrossed,
};

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function Home() {
  const navigate = useNavigate();
  const [showAll, setShowAll] = useState(false);
  const [userCount, setUserCount] = useState<number | null>(null);
  const [autoNotifications, setAutoNotifications] = useState<number>(0);
  // const [showSystemOnboarding, setShowSystemOnboarding] = useState(false); // онбординг отключён

  const token = localStorage.getItem('token');
  const user = token ? JSON.parse(atob(token.split('.')[1])) : null;

  const handleLogout = () => {
    localStorage.removeItem('token');
    window.location.reload();
  };

  /* онбординг отключён
  useEffect(() => {
    const hasSeenOnboarding = localStorage.getItem('onboarding_system_shown');
    if (!hasSeenOnboarding && token) {
      setTimeout(() => setShowSystemOnboarding(true), 500);
    }
  }, [token]);
  */

  useEffect(() => {
    apiClient.get('/api/stats/total-users')
      .then((res) => {
        if (res.data.success) setUserCount(res.data.count);
        else setUserCount(0);
      })
      .catch(() => setUserCount(0));
  }, []);

  useEffect(() => {
    if (!token) {
      setAutoNotifications(0);
      return;
    }
    apiClient.get('/api/auto/notifications')
      .then((res) => {
        if (res.data.success) setAutoNotifications(res.data.totalCount || 0);
      })
      .catch(() => setAutoNotifications(0));
  }, [token]);

  useEffect(() => {
    const initPush = async () => {
      if (user && 'serviceWorker' in navigator && 'PushManager' in window) {
        try {
          const registration = await navigator.serviceWorker.register('/sw.js');
          console.log('Service Worker registered:', registration);

          let subscription = await registration.pushManager.getSubscription();
          if (!subscription) {
            if (Notification.permission === 'default') {
              const permission = await Notification.requestPermission();
              if (permission !== 'granted') return;
            } else if (Notification.permission === 'denied') {
              return;
            }
            const vapidResp = await fetch('/api/auto/push/vapid-public-key', {
              headers: { 'Authorization': `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' }
            });
            const vapidData = await vapidResp.json();
            const vapidKey = vapidData.publicKey;
            if (!vapidKey) { console.error('VAPID public key not configured on server'); return; }
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidKey)
            });
            const response = await fetch('/api/auto/push/subscribe', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                'X-Requested-With': 'XMLHttpRequest'
              },
              body: JSON.stringify(subscription.toJSON())
            });
            const data = await response.json();
            if (response.ok && data.success) {
              console.log('Push subscription saved successfully');
            }
          }
        } catch (err) {
          console.error('Push subscription failed:', err);
        }
      }
    };
    initPush();
  }, [user, token]);

  const available = projects.filter(p => p.status === 'available');
  const development = projects.filter(p => p.status === 'development');
  const planned = projects.filter(p => p.status === 'planned');
  const hiddenCount = planned.length;

  // 🆕 Топ-3 модуля на голосование (из API, fallback — локальные данные)
  const [topModules, setTopModules] = useState<{ id: string; title: string; votes: number }[]>([]);
  useEffect(() => {
    apiClient.get('/api/roadmap/top-votes')
      .then(res => {
        // Запущенные модули (например, Аренда) не показываем в голосовании
        const voting = (res.data.topModules || []).filter((m: { id: string }) =>
          projects.find(p => p.id === m.id)?.status === 'development');
        if (res.data.success && voting.length) setTopModules(voting);
        else throw new Error('no data');
      })
      .catch(() => {
        setTopModules(
          development
            .slice()
            .sort((a, b) => b.votes - a.votes)
            .slice(0, 3)
            .map(p => ({ id: p.id, title: p.title, votes: p.votes }))
        );
      });
  }, []);

  /* онбординг отключён
  const systemOnboardingSteps = [
    {
      title: 'Всё возвращается. Одна экосистема.',
      text: 'Бумеранг — это несколько модулей-проектов, где каждое действие приносит пользу Вам и тем, кого Вы пригласили.',
      iconType: 'logo' as const
    },
    {
      title: '🎉 Добро пожаловать!',
      text: 'Поздравляю с регистрацией в системе. Теперь Вы сможете участвовать в уже готовых модулях-проектах экосистемы, а также сможете изучить каждый проект, который будет внедряться в дальнейшем.'
    },
    {
      title: '👥 С друзьями веселей',
      text: 'После того, как Вы изучите возможности работающих модулей и информацию о готовящихся проектах, расскажите об экосистеме своим друзьям. Каждый Ваш друг принесет Вам пользу, где-то Вы получите растущую скидку, а где-то бонус с покупок Ваших друзей.'
    },
    {
      title: '💎 Станьте партнёром',
      text: 'Для того, чтобы пользоваться системой с максимальной выгодой, станьте партнером проекта (оформите разово тариф СМАРТ за 1990р).',
      actionLabel: 'Перейти к проектам',
      secondaryActionLabel: 'Узнать подробнее о максимальной выгоде',
      onSecondaryAction: () => {
        window.location.href = '/smart-benefits';
      }
    }
  ];
  */

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100 relative overflow-x-hidden">
      {/* Фоновые пятна */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />

      <Header user={user} onLogout={handleLogout} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 relative z-10">
        {/* Hero */}
        <section className="text-center mb-10">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4 font-display tracking-tight">
            Добро пожаловать в <span className="bg-gradient-to-r from-purple-400 to-cyan-400 bg-clip-text text-transparent">Бумеранг</span>
          </h1>
          <p className="text-lg text-slate-400 max-w-2xl mx-auto">
            Один аккаунт — доступ ко всем сервисам. Приглашай друзей и получай бонусы за каждое действие.
          </p>
        </section>

        {/* Счётчик пользователей */}
        <section className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-6 py-3 bg-slate-900/50 border border-cyan-500/20 rounded-xl">
            {userCount !== null ? (
              <span className="text-cyan-400 font-semibold font-display text-lg flex items-center gap-2">
                <Users className="w-5 h-5" />
                Нас уже {userCount.toLocaleString('ru-RU')} {getUserCountText(userCount)}
              </span>
            ) : (
              <Skeleton variant="text" width="180px" />
            )}
          </div>
        </section>

        {/* ==========================================
            ДОСТУПНЫ СЕЙЧАС
        ========================================== */}
        {available.length > 0 && (
          <section className="mb-12">
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3 font-display">
              <span className="w-3 h-3 rounded-full bg-green-400 shadow-[0_0_10px_#4ade80]" />
              Работающие модули
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {available.map(p => {
                const Icon = MODULE_ICONS[p.id] || Home;
                const hasNotification = p.id === 'auto' && autoNotifications > 0;
                return (
                  <div
                    key={p.id}
                    onClick={() => navigate(p.route)}
                    className="group relative p-8 bg-slate-900 border border-white/10 rounded-2xl cursor-pointer hover:border-cyan-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-cyan-500/10"
                  >
                    {/* Бейдж АКТИВЕН */}
                    <div className="absolute top-4 right-4 px-3 py-1 bg-green-500/10 text-green-400 text-xs font-bold rounded-full border border-green-500/20">
                      АКТИВЕН
                    </div>

                    {/* Уведомления */}
                    {hasNotification && (
                      <div className="absolute -top-2 -right-2 z-20">
                        <div className="bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center shadow-lg animate-pulse border-2 border-slate-950">
                          {autoNotifications > 9 ? '9+' : autoNotifications}
                        </div>
                      </div>
                    )}

                    {/* Иконка */}
                    <div className="w-14 h-14 bg-cyan-500/10 rounded-xl flex items-center justify-center mb-6 group-hover:bg-cyan-500/20 transition-colors">
                      <Icon className="w-7 h-7 text-cyan-400" />
                    </div>

                    {/* Контент */}
                    <h3 className="text-2xl font-bold text-white mb-3">{p.title}</h3>
                    <p className="text-gray-400 leading-relaxed">{p.description}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ==========================================
            НА ГОЛОСОВАНИЕ (топ-3 из API)
        ========================================== */}
        {topModules.length > 0 && (
          <section className="mb-12">
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3 font-display">
              <span className="w-3 h-3 rounded-full bg-yellow-400 shadow-[0_0_10px_#facc15]" />
              На голосование
            </h2>

            <div className="text-center mb-6">
              <button onClick={() => navigate('/roadmap')} className="px-8 py-3 rounded-xl font-medium border border-purple-500/50 text-purple-300 bg-transparent hover:bg-purple-500/10 transition">
                Повлиять на порядок реализации
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {topModules.map(m => {
                const p = projects.find(x => x.id === m.id);
                if (!p) return null;
                const Icon = MODULE_ICONS[p.id] || HomeIcon;
                return (
                  <div
                    key={p.id}
                    onClick={() => navigate('/roadmap/' + p.id)}
                    className="group relative p-4 sm:p-6 bg-slate-900/60 border border-white/10 rounded-2xl cursor-pointer hover:bg-slate-800/40 transition"
                  >
                    {/* Бейдж Голосование */}
                    <div className="absolute top-4 right-4 px-3 py-1 bg-yellow-500/10 text-yellow-400 text-xs font-bold rounded-full border border-yellow-500/20">
                      Голосование
                    </div>

                    {/* Иконка */}
                    <div className="w-12 h-12 bg-yellow-500/10 rounded-xl flex items-center justify-center mb-4">
                      <Icon className="w-6 h-6 text-yellow-400" />
                    </div>

                    {/* Контент */}
                    <h3 className="text-lg sm:text-xl font-bold text-white mb-2">{p.title}</h3>
                    <p className="text-gray-400 text-sm mb-4 line-clamp-2 sm:line-clamp-none">{p.description}</p>

                    {/* Счётчик голосов */}
                    <div className="flex items-center gap-2 text-yellow-400 font-semibold mb-4">
                      <Star className="w-4 h-4" />
                      {m.votes} {getVotesText(m.votes)}
                    </div>

                    {/* Кнопка */}
                    <button
                      onClick={(e) => { e.stopPropagation(); navigate('/roadmap/' + p.id); }}
                      className="w-full py-2.5 rounded-lg font-medium border border-yellow-500/50 text-yellow-400 bg-transparent hover:bg-yellow-500/10 transition"
                    >
                      Проголосовать
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Кнопка "Показать ещё" */}
        {!showAll && hiddenCount > 0 && (
          <section className="text-center mb-12">
            <button
              onClick={() => setShowAll(true)}
              className="inline-flex items-center gap-2 px-8 py-3 bg-slate-900/50 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 hover:text-white transition font-medium"
            >
              Перспективы развития
              <ChevronDown className="w-4 h-4" />
            </button>
          </section>
        )}

        {/* ==========================================
            ДАЛЬНЕСРОЧНЫЕ ПЛАНЫ
        ========================================== */}
        {showAll && planned.length > 0 && (
          <section className="mb-12">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-white flex items-center gap-3 font-display">
                <span className="w-3 h-3 rounded-full bg-slate-500" />
                Дальнесрочные планы
              </h2>
              <button
                onClick={() => setShowAll(false)}
                className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition"
              >
                Свернуть
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {planned.map(p => {
                const Icon = MODULE_ICONS[p.id] || HomeIcon;
                return (
                  <div
                    key={p.id}
                    onClick={() => navigate('/roadmap/' + p.id)}
                    className="group relative p-4 sm:p-6 bg-slate-900/60 border border-white/10 rounded-2xl cursor-pointer hover:bg-slate-800/40 transition"
                  >
                    {/* Бейдж Планируется */}
                    <div className="absolute top-4 right-4 px-3 py-1 bg-slate-500/10 text-slate-400 text-xs font-bold rounded-full border border-slate-500/20">
                      Планируется
                    </div>

                    {/* Иконка */}
                    <div className="w-12 h-12 bg-slate-500/10 rounded-xl flex items-center justify-center mb-4">
                      <Icon className="w-6 h-6 text-slate-400" />
                    </div>

                    {/* Контент */}
                    <h3 className="text-lg sm:text-xl font-bold text-white mb-2">{p.title}</h3>
                    <p className="text-gray-400 text-sm mb-4 line-clamp-2 sm:line-clamp-none">{p.description}</p>

                    {/* Кнопка */}
                    <button
                      disabled
                      className="w-full py-2.5 bg-slate-800 text-gray-500 rounded-lg font-medium cursor-not-allowed border border-white/5"
                    >
                      Планируется
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ==========================================
            КАК РАБОТАЕТ ЭКОСИСТЕМА
        ========================================== */}
        <section className="mb-12">
          <div className="bg-slate-900/50 border border-white/10 rounded-2xl p-8 sm:p-10">
            <h2 className="text-2xl font-bold text-white mb-10 text-center font-display">
              Как работает экосистема
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
              {/* Соединительная линия для десктопа */}
              <div className="hidden md:block absolute top-12 left-[16%] right-[16%] h-0.5 bg-gradient-to-r from-purple-500/50 to-cyan-500/50" />

              {[
  { step: '01', icon: Smartphone, title: 'Регистрируешься', desc: 'Один аккаунт по номеру телефона работает во всех проектах экосистемы' },
  { step: '02', icon: Gift, title: 'Приглашаешь друзей', desc: 'Делись своей ссылкой — получай бонусы за каждого приглашённого' },
  { step: '03', icon: Coins, title: 'Выгоды тарифа СМАРТ', desc: 'Разовая оплата 1990₽ — доступ ко всем модулям навсегда и бонусы за каждого друга', link: '/rcb' }
].map((item, idx) => (
  <div key={idx} className="relative z-10 flex flex-col items-center text-center">
    <div
      onClick={item.link ? () => navigate(item.link) : undefined}
      className={`w-24 h-24 bg-slate-900 border-2 border-purple-500/30 rounded-full flex items-center justify-center mb-6 shadow-lg shadow-purple-500/10 ${
        item.link ? 'cursor-pointer hover:border-cyan-500/50 transition-all hover:shadow-cyan-500/20' : ''
      }`}
    >
      <item.icon className="w-10 h-10 text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400" style={{ color: '#a78bfa' }} />
    </div>
    <h3
      onClick={item.link ? () => navigate(item.link) : undefined}
      className={`text-xl font-bold mb-3 ${
        item.link ? 'text-cyan-400 cursor-pointer hover:text-cyan-300 transition' : 'text-white'
      }`}
    >
      {item.step}. {item.title}
    </h3>
    <p className="text-gray-400 text-sm">{item.desc}</p>
    {item.link && (
      <button
        onClick={() => navigate(item.link)}
        className="mt-2 text-xs text-cyan-400 underline underline-offset-2 hover:text-cyan-300 transition"
      >
        Подробнее →
      </button>
    )}
  </div>
))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="text-center text-sm text-slate-500 pb-8 border-t border-white/5 pt-8">
          <p>© 2026 Бумеранг · Один аккаунт — все сервисы</p>
        </footer>
      </main>

      {/* Онбординг */}
      {/*showSystemOnboarding && (
        <OnboardingModal
          steps={systemOnboardingSteps}
          storageKey="onboarding_system_shown"
          onComplete={() => setShowSystemOnboarding(false)}
        />
      )*/}
    </div>
  );
}








