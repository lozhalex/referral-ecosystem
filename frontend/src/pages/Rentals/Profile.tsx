import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { User, Trophy, Lock, BarChart3, Puzzle, Car, Building, Ticket, GraduationCap, Rocket } from 'lucide-react';

interface Achievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt: string | null;
}
interface Stats { listingsCount: number; leasesCount: number; reviewsReceivedCount: number }

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function Profile() {
  const navigate = useNavigate();
  const [me, setMe] = useState<{ phone: string; registeredAt: string; rcbTariff: string } | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [stats, setStats] = useState<Stats>({ listingsCount: 0, leasesCount: 0, reviewsReceivedCount: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [meRes, achRes, myRes] = await Promise.all([
          apiClient.get('/api/auth/me'),
          apiClient.get('/api/rentals/achievements'),
          apiClient.get('/api/rentals/my'),
        ]);
        if (meRes.data.success) setMe(meRes.data.user);
        if (achRes.data.success) setAchievements(achRes.data.achievements);
        if (myRes.data.success && myRes.data.stats) setStats(myRes.data.stats);
      } catch {
        /* профиль остаётся с пустыми данными */
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-5">
      {/* Шапка профиля */}
      <div className="glass rounded-xl p-6 border border-white/5 text-center">
        <div className="w-20 h-20 bg-teal-500/10 rounded-full flex items-center justify-center mx-auto mb-3 border border-teal-500/30">
          <User className="w-8 h-8 text-teal-400" />
        </div>
        <h2 className="text-xl font-bold text-white">{me?.phone || 'Пользователь'}</h2>
        <p className="text-slate-400 text-sm">В системе с {me?.registeredAt ? formatDate(me.registeredAt) : '—'}</p>
        <p className="text-slate-500 text-xs mt-1">Достижений открыто: {unlockedCount} из {achievements.length}</p>
      </div>

      {/* Ачивки модуля */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-400" /> Мои достижения
        </h3>
        {achievements.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">Ачивки не загружены</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {achievements.map((ach) => (
              <div
                key={ach.code}
                className={`p-3 rounded-lg border flex flex-col items-center text-center transition ${ach.unlocked ? 'bg-teal-500/10 border-teal-500/30' : 'bg-white/5 border-white/10 opacity-60'}`}
              >
                <span className="text-2xl mb-1">{ach.unlocked ? ach.icon : <Lock className="w-6 h-6 text-slate-500" />}</span>
                <span className="text-sm font-medium text-white">{ach.title}</span>
                <span className="text-xs text-slate-400 mt-1">{ach.description}</span>
                {ach.unlocked && ach.unlockedAt && <span className="text-[10px] text-teal-400 mt-1">{formatDate(ach.unlockedAt)}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Статистика модуля */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-teal-400" /> Статистика модуля
        </h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400">Объявлений размещено:</span>
            <span className="text-white font-mono">{stats.listingsCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Сделок аренды:</span>
            <span className="text-white font-mono">{stats.leasesCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Отзывов получено:</span>
            <span className="text-white font-mono">{stats.reviewsReceivedCount}</span>
          </div>
        </div>
      </div>

      {/* Другие модули экосистемы */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Puzzle className="w-5 h-5 text-teal-400" /> Модули Бумеранга
        </h3>
        <div className="grid grid-cols-3 gap-3">
          <button onClick={() => navigate('/auto')} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-teal-500/30 transition text-center">
            <Car className="w-6 h-6 text-teal-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Автомобилист</div>
          </button>
          <button onClick={() => navigate('/domovoy')} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-teal-500/30 transition text-center">
            <Building className="w-6 h-6 text-teal-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Домовой</div>
          </button>
          <button onClick={() => navigate('/tickets')} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-teal-500/30 transition text-center">
            <Ticket className="w-6 h-6 text-teal-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Билеты</div>
          </button>
          <button onClick={() => navigate('/tutor')} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-teal-500/30 transition text-center">
            <GraduationCap className="w-6 h-6 text-teal-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Репетиторы</div>
          </button>
          <button onClick={() => navigate('/projects')} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-teal-500/30 transition text-center">
            <Rocket className="w-6 h-6 text-teal-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Проекты</div>
          </button>
        </div>
      </div>
    </div>
  );
}