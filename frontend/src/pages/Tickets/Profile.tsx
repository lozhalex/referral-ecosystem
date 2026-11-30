import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import {
  User, Trophy, Lock, BarChart3, Users, Gift, Puzzle,
  Home, Car
} from 'lucide-react';

interface Achievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface MeUser {
  phone: string;
  registeredAt: string;
  rcbTariff: string;
  subscriptionPaid: boolean;
  referrals: { id: number; phone: string; createdAt: string }[];
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Хардкод ачивок Билетов (пока бэкенд не готов)
const TICKETS_ACHIEVEMENTS: Achievement[] = [
  { code: 'FIRST_TICKET', title: 'Первый билет', description: 'Куплен 1-й билет', icon: '🎟️', unlocked: false, unlockedAt: null },
  { code: 'CULTURE_VULTURE', title: 'Культурный человек', description: '10 билетов', icon: '🎭', unlocked: false, unlockedAt: null },
  { code: 'EARLY_ACCESS', title: 'Ранний птах', description: 'Использовал ранний доступ', icon: '⏰', unlocked: false, unlockedAt: null },
  { code: 'ORGANIZER', title: 'Организатор', description: 'Создал мероприятие', icon: '🎪', unlocked: false, unlockedAt: null },
  { code: 'SAVVY_BUYER', title: 'Выгодный покупатель', description: 'Получил скидку за рефералов', icon: '💰', unlocked: false, unlockedAt: null },
  { code: 'FREE_TICKET', title: 'Халявщик', description: 'Бесплатный билет за 5 СМАРТ-рефералов', icon: '🎁', unlocked: false, unlockedAt: null },
];

export default function Profile() {
  const navigate = useNavigate();
  const [achievements] = useState<Achievement[]>(TICKETS_ACHIEVEMENTS);
  const [me, setMe] = useState<MeUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  const load = async () => {
    try {
      const meRes = await apiClient.get('/api/auth/me');
      if (meRes.data.success) setMe(meRes.data.user);
      // TODO: когда бэкенд ачивок будет готов — заменить на запрос
      // const achRes = await apiClient.get('/api/tickets/achievements');
      // if (achRes.data.success) setAchievements(achRes.data.achievements);
    } catch (err) {
      console.error('Ошибка загрузки профиля:', err);
    } finally {
      setLoading(false);
    }
  };

  const unlockedCount = achievements.filter(a => a.unlocked).length;
  const rcbTariff = me?.rcbTariff || 'none';
  const referralCount = me?.referrals?.length ?? 0;

  if (loading) {
    return <div className="text-center text-slate-400 py-8">Загрузка...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Шапка профиля */}
      <div className="glass rounded-xl p-6 border border-white/5 text-center">
        <div className="w-20 h-20 bg-neon-purple/20 rounded-full flex items-center justify-center mx-auto mb-3 border border-neon-purple/30">
          <User className="w-8 h-8 text-purple-400" />
        </div>
        <h2 className="text-xl font-bold text-white">{me?.phone || 'Пользователь'}</h2>
        <p className="text-slate-400 text-sm">
          В системе с {me?.registeredAt ? formatDate(me.registeredAt) : '—'}
        </p>
        <p className="text-slate-500 text-xs mt-1">
          Достижений открыто: {unlockedCount} из {achievements.length}
        </p>
      </div>

      {/* Ачивки */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-400" />
          Мои достижения
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {achievements.map(ach => (
            <div
              key={ach.code}
              className={`p-3 rounded-lg border flex flex-col items-center text-center transition ${
                ach.unlocked ? 'bg-neon-cyan/10 border-neon-cyan/30' : 'bg-white/5 border-white/10 opacity-60'
              }`}
            >
              <span className="text-2xl mb-1">{ach.unlocked ? ach.icon : <Lock className="w-6 h-6 text-slate-500" />}</span>
              <span className="text-sm font-medium text-white">{ach.title}</span>
              <span className="text-xs text-slate-400 mt-1">{ach.description}</span>
              {ach.unlocked && ach.unlockedAt && (
                <span className="text-[10px] text-neon-cyan mt-1">{formatDate(ach.unlockedAt)}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Статистика модуля */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-cyan-400" />
          Статистика модуля
        </h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400">Билетов куплено:</span>
            <span className="text-white font-mono">0</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Мероприятий посещено:</span>
            <span className="text-white font-mono">0</span>
          </div>
        </div>
      </div>

      {/* Реферальная статистика */}
      {rcbTariff !== 'none' && (
        <div className="glass rounded-xl p-6 border border-white/5">
          <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" />
            Реферальная статистика
          </h3>
          <div className="flex justify-between text-sm">
            <span className="text-slate-400">Прямых рефералов:</span>
            <span className="text-white font-mono">{referralCount}</span>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            Бонус 500 ₽ начисляется в РЦБ за каждого реферала, оплатившего тариф СМАРТ.
          </p>
        </div>
      )}

      {/* Партнёрские скидки */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Gift className="w-5 h-5 text-pink-400" />
          Партнёрские скидки
        </h3>
        {rcbTariff === 'smart' ? (
          <p className="text-sm text-slate-400">
            Скидки у партнёров за активных рефералов (уровень 2+): СТО +1%, мероприятия +2–4%. Подробные условия появятся в следующем обновлении.
          </p>
        ) : (
          <p className="text-sm text-slate-500">Доступно в тарифе СМАРТ.</p>
        )}
      </div>

      {/* Модули Бумеранга */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Puzzle className="w-5 h-5 text-cyan-400" />
          Модули Бумеранга
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => navigate('/domovoy')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Home className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium">Домовой</div>
          </button>
          <button
            onClick={() => navigate('/auto')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Car className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium">Помощник автомобилиста</div>
          </button>
        </div>
      </div>
    </div>
  );
}
