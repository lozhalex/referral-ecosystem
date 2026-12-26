import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import {
  User, Trophy, Lock, BarChart3, Users, Gift, Puzzle,
  Home, Car, Ticket, QrCode, GraduationCap, Rocket, Key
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
  isController?: boolean;
  isEventOrganizer?: boolean;
  referrals: { id: number; phone: string; createdAt: string }[];
}

interface TicketItem {
  id: number;
  status: string;
  isExpired?: boolean;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function Profile() {
  const navigate = useNavigate();
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [me, setMe] = useState<MeUser | null>(null);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  const load = async () => {
    try {
      const [meRes, achRes, ticketsRes] = await Promise.all([
        apiClient.get('/api/auth/me'),
        apiClient.get('/api/tickets/achievements'),
        apiClient.get('/api/tickets/my'),
      ]);
      if (meRes.data.success) setMe(meRes.data.user);
      if (achRes.data.success) setAchievements(achRes.data.achievements);
      if (ticketsRes.data.success) setTickets(ticketsRes.data.tickets || []);
    } catch (err) {
      console.error('Ошибка загрузки профиля:', err);
    } finally {
      setLoading(false);
    }
  };

  const unlockedCount = achievements.filter(a => a.unlocked).length;
  const rcbTariff = me?.rcbTariff || 'none';
  const referralCount = me?.referrals?.length ?? 0;

  // 🆕 Статистика модуля из купленных билетов
  const purchasedCount = tickets.length;
  const visitedCount = tickets.filter(t => t.status === 'USED').length;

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

      {/* Кнопка сканера для контролёра */}
      {me?.isController && (
        <div className="glass rounded-xl p-6 border border-white/5">
          <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Ticket className="w-5 h-5 text-cyan-400" />
            Контролёр мероприятий
          </h3>
          <button
            onClick={() => navigate('/tickets/scanner')}
            className="w-full py-3 bg-gradient-to-r from-cyan-600 to-purple-600 text-white rounded-xl font-medium hover:shadow-lg transition flex items-center justify-center gap-2"
          >
            <QrCode className="w-5 h-5" />
            Сканировать билеты
          </button>
        </div>
      )}

      {/* Кнопка для организатора */}
      {me?.isEventOrganizer && (
        <div className="glass rounded-xl p-6 border border-white/5">
          <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Ticket className="w-5 h-5 text-pink-400" />
            Управление мероприятиями
          </h3>
          <button
            onClick={() => navigate('/events-manager')}
            className="w-full py-3 bg-gradient-to-r from-pink-600 to-purple-600 text-white rounded-xl font-medium hover:shadow-lg transition flex items-center justify-center gap-2"
          >
            <Ticket className="w-5 h-5" />
            Мои мероприятия
          </button>
        </div>
      )}

      {/* Ачивки */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-400" />
          Мои достижения
        </h3>
        {achievements.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">Ачивки не загружены</p>
        ) : (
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
        )}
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
            <span className="text-white font-mono">{purchasedCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Мероприятий посещено:</span>
            <span className="text-white font-mono">{visitedCount}</span>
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
        <div className="grid grid-cols-3 gap-3">
          <button
            onClick={() => navigate('/domovoy')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Home className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Домовой</div>
          </button>
          <button
            onClick={() => navigate('/auto')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Car className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Помощник автомобилиста</div>
          </button>
          <button
            onClick={() => navigate('/tutor')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <GraduationCap className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Репетиторы</div>
          </button>
          <button
            onClick={() => navigate('/projects')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Rocket className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Совместные проекты</div>
          </button>
          <button
            onClick={() => navigate('/rentals')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-neon-cyan/30 transition text-center"
          >
            <Key className="w-6 h-6 text-cyan-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Аренда и Коливинг</div>
          </button>
        </div>
      </div>
    </div>
  );
}