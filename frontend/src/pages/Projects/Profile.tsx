import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User, Trophy, Lock, BarChart3, Puzzle, Car, Building, Ticket, GraduationCap, Key,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { fmtDate } from './types';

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
}

export default function Profile() {
  const navigate = useNavigate();
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [me, setMe] = useState<MeUser | null>(null);
  const [stats, setStats] = useState({ created: 0, backed: 0, partnerships: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [meRes, achRes, myRes] = await Promise.all([
          apiClient.get('/api/auth/me'),
          apiClient.get('/api/projects/achievements'),
          apiClient.get('/api/projects/my'),
        ]);
        if (meRes.data.success) setMe(meRes.data.user);
        if (achRes.data.success) setAchievements(achRes.data.achievements || []);
        if (myRes.data.success) {
          setStats({
            created: (myRes.data.projects || []).length,
            backed: (myRes.data.pledges || []).length,
            partnerships: (myRes.data.partnerships || []).filter((p: { status: string }) => p.status === 'accepted').length,
          });
        }
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    load();
  }, []);

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-5">
      {/* Шапка профиля */}
      <div className="glass rounded-xl p-6 border border-white/5 text-center">
        <div className="w-20 h-20 bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-3 border border-amber-500/30">
          <User className="w-8 h-8 text-amber-400" />
        </div>
        <h2 className="text-xl font-bold text-white">{me?.phone || 'Пользователь'}</h2>
        <p className="text-slate-400 text-sm">
          В системе с {me?.registeredAt ? fmtDate(me.registeredAt) : '—'}
        </p>
        <p className="text-slate-500 text-xs mt-1">
          Достижений открыто: {unlockedCount} из {achievements.length}
        </p>
        {me?.rcbTariff !== 'smart' && (
          <button onClick={() => navigate('/rcb')} className="mt-3 text-xs text-amber-400 hover:text-amber-300 underline underline-offset-2 transition">
            Тариф ФРИ · узнать о СМАРТ
          </button>
        )}
      </div>

      {/* Ачивки */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Trophy className="w-4 h-4 text-yellow-400" /> Мои достижения
        </h3>
        {achievements.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">Ачивки не загружены</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {achievements.map((ach) => (
              <div
                key={ach.code}
                className={`p-3 rounded-lg border flex flex-col items-center text-center transition ${
                  ach.unlocked ? 'bg-amber-500/10 border-amber-500/30' : 'bg-white/5 border-white/10 opacity-60'
                }`}
              >
                <span className="text-2xl mb-1">{ach.unlocked ? ach.icon : <Lock className="w-6 h-6 text-slate-500" />}</span>
                <span className="text-sm font-medium text-white">{ach.title}</span>
                <span className="text-xs text-slate-400 mt-1">{ach.description}</span>
                {ach.unlocked && ach.unlockedAt && (
                  <span className="text-[10px] text-amber-400 mt-1">{fmtDate(ach.unlockedAt)}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Статистика модуля */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-amber-400" /> Статистика модуля
        </h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400">Проектов создано:</span>
            <span className="text-white font-mono">{stats.created}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Взносов сделано:</span>
            <span className="text-white font-mono">{stats.backed}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Активных партнёрств:</span>
            <span className="text-white font-mono">{stats.partnerships}</span>
          </div>
        </div>
      </div>

      {/* Модули Бумеранга */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Puzzle className="w-4 h-4 text-amber-400" /> Модули Бумеранга
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => navigate('/auto')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-amber-500/30 transition text-center"
          >
            <Car className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Автомобилист</div>
          </button>
          <button
            onClick={() => navigate('/domovoy')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-amber-500/30 transition text-center"
          >
            <Building className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Домовой</div>
          </button>
          <button
            onClick={() => navigate('/tickets')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-amber-500/30 transition text-center"
          >
            <Ticket className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Билеты</div>
          </button>
          <button
            onClick={() => navigate('/tutor')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-amber-500/30 transition text-center"
          >
            <GraduationCap className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Репетиторы</div>
          </button>
          <button
            onClick={() => navigate('/rentals')}
            className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-amber-500/30 transition text-center"
          >
            <Key className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-sm text-white font-medium hidden md:block">Аренда и Коливинг</div>
          </button>
        </div>
      </div>
    </div>
  );
}
