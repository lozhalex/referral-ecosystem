import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Car, Building, Ticket, HardHat, Truck, Users,
  Home as HomeIcon, Calendar, Tent, Globe, Construction, Leaf, Heart,
  Smartphone, Gift, Coins, ArrowRight, ChevronDown, ChevronUp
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

// Маппинг id модуля → lucide-иконка
const MODULE_ICONS: Record<string, any> = {
  auto: Car,
  domovoy: Building,
  tickets: Ticket,
  daylabor: HardHat,
  carpooling: Users,
  gruzchiki: Truck,
  housing: HomeIcon,
  booking: Calendar,
  glamping: Tent,
  travel: Globe,
  building: Construction,
  eco: Leaf,
  dating: Heart,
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
              Доступны сейчас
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
                    <p className="text-gray-400 mb-6 leading-relaxed">{p.description}</p>

                    {/* Кнопка */}
                    <div className="flex items-center text-cyan-400 font-medium group-hover:translate-x-2 transition-transform">
                      Открыть <ArrowRight className="w-4 h-4 ml-2" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ==========================================
            В РАЗРАБОТКЕ
        ========================================== */}
        {development.length > 0 && (
          <section className="mb-12">
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3 font-display">
              <span className="w-3 h-3 rounded-full bg-yellow-400 shadow-[0_0_10px_#facc15]" />
              В разработке
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {development.map(p => {
                const Icon = MODULE_ICONS[p.id] || HomeIcon;
                return (
                  <div
                    key={p.id}
                    className="group relative p-6 bg-slate-900/60 border border-white/10 rounded-2xl"
                  >
                    {/* Бейдж В РАЗРАБОТКЕ */}
                    <div className="absolute top-4 right-4 px-3 py-1 bg-yellow-500/10 text-yellow-400 text-xs font-bold rounded-full border border-yellow-500/20">
                      В разработке
                    </div>

                    {/* Иконка */}
                    <div className="w-12 h-12 bg-yellow-500/10 rounded-xl flex items-center justify-center mb-4">
                      <Icon className="w-6 h-6 text-yellow-400" />
                    </div>

                    {/* Контент */}
                    <h3 className="text-xl font-bold text-white mb-2">{p.title}</h3>
                    <p className="text-gray-400 text-sm mb-4">{p.description}</p>

                    {/* Прогресс-бар */}
                    <div className="mb-4">
                      <div className="flex justify-between text-xs text-gray-500 mb-1">
                        <span>Готовность</span>
                        <span>{p.progress || 0}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-yellow-500 to-orange-500 rounded-full transition-all"
                          style={{ width: `${p.progress || 0}%` }}
                        />
                      </div>
                    </div>

                    {/* Кнопка */}
                    <button
                      disabled
                      className="w-full py-2.5 bg-slate-800 text-gray-500 rounded-lg font-medium cursor-not-allowed border border-white/5"
                    >
                      Скоро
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
              Показать ещё {hiddenCount} проектов
              <ChevronDown className="w-4 h-4" />
            </button>
          </section>
        )}

        {/* ==========================================
            В ПЛАНАХ
        ========================================== */}
        {showAll && planned.length > 0 && (
          <section className="mb-12">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-white flex items-center gap-3 font-display">
                <span className="w-3 h-3 rounded-full bg-slate-500" />
                В планах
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
                    className="group relative p-6 bg-slate-900/60 border border-white/10 rounded-2xl"
                  >
                    {/* Бейдж В ПЛАНАХ */}
                    <div className="absolute top-4 right-4 px-3 py-1 bg-slate-500/10 text-slate-400 text-xs font-bold rounded-full border border-slate-500/20">
                      В планах
                    </div>

                    {/* Иконка */}
                    <div className="w-12 h-12 bg-slate-500/10 rounded-xl flex items-center justify-center mb-4">
                      <Icon className="w-6 h-6 text-slate-400" />
                    </div>

                    {/* Контент */}
                    <h3 className="text-xl font-bold text-white mb-2">{p.title}</h3>
                    <p className="text-gray-400 text-sm mb-4">{p.description}</p>

                    {/* Кнопка */}
                    <button
                      disabled
                      className="w-full py-2.5 bg-slate-800 text-gray-500 rounded-lg font-medium cursor-not-allowed border border-white/5"
                    >
                      Скоро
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
                { step: '03', icon: Coins, title: 'Получаешь кэшбек', desc: 'Используй сервисы — получай баллы на единый кошелёк экосистемы' }
              ].map((item, idx) => (
                <div key={idx} className="relative z-10 flex flex-col items-center text-center">
                  <div className="w-24 h-24 bg-slate-900 border-2 border-purple-500/30 rounded-full flex items-center justify-center mb-6 shadow-lg shadow-purple-500/10">
                    <item.icon className="w-10 h-10 text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400" style={{ color: '#a78bfa' }} />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-3">
                    {item.step}. {item.title}
                  </h3>
                  <p className="text-gray-400 text-sm">{item.desc}</p>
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








