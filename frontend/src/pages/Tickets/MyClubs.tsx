import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { Users, Plus, X, Shield, Ticket } from 'lucide-react';

interface MyClub {
  id: number;
  name: string;
  coverImage: string | null;
  role: string;
  unreadEventsCount: number;
}

export default function MyClubs() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [clubs, setClubs] = useState<MyClub[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/clubs');
      if (res.data.success) setClubs(res.data.clubs || []);
    } catch {
      showError('Ошибка загрузки клубов');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => { load(); }, [load]);

  const joinByCode = async () => {
    if (!code.trim()) { showError('Введите код приглашения'); return; }
    setJoining(true);
    try {
      const res = await apiClient.post('/api/clubs/join-by-code', { code: code.trim() });
      if (res.data.success) {
        success(`Вы вступили в клуб «${res.data.name}»`);
        setJoinOpen(false);
        setCode('');
        navigate(`/tickets/clubs/${res.data.clubId}`);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка вступления');
    } finally {
      setJoining(false);
    }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white font-display flex items-center gap-2">
          <Users className="w-6 h-6 text-neon-cyan" /> Мои клубы
        </h2>
        <button
          onClick={() => setJoinOpen(true)}
          className="px-3 py-2 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-lg text-sm font-medium hover:bg-neon-purple/30 transition flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Вступить по коду
        </button>
      </div>

      <p className="text-xs text-slate-500">
        Клубы — закрытые сообщества. Вступление по приглашению или коду, события видны только участникам.
      </p>

      {clubs.length === 0 && (
        <div className="glass rounded-xl p-8 border border-white/5 text-center space-y-2">
          <Users className="w-10 h-10 mx-auto text-slate-600" />
          <p className="text-slate-400 text-sm">Вы пока не состоите ни в одном клубе.</p>
          <p className="text-slate-500 text-xs">Попросите управляющего прислать приглашение или код клуба.</p>
        </div>
      )}

      <div className="space-y-3">
        {clubs.map((club) => (
          <button
            key={club.id}
            onClick={() => navigate(`/tickets/clubs/${club.id}`)}
            className="glass rounded-xl border border-white/5 overflow-hidden text-left hover:border-neon-cyan/30 transition w-full flex"
          >
            <div className="w-24 h-24 shrink-0 bg-gradient-to-br from-purple-500/20 to-cyan-600/20">
              {club.coverImage ? (
                <img src={club.coverImage} alt={club.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center"><Users className="w-8 h-8 text-neon-cyan/50" /></div>
              )}
            </div>
            <div className="p-3 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white truncate">{club.name}</span>
                {club.role === 'admin' && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1 shrink-0">
                    <Shield className="w-3 h-3" /> управляющий
                  </span>
                )}
              </div>
              {club.unreadEventsCount > 0 && (
                <div className="text-xs text-neon-cyan mt-1.5 flex items-center gap-1">
                  <Ticket className="w-3 h-3" /> Новых событий: {club.unreadEventsCount}
                </div>
              )}
            </div>
          </button>
        ))}
      </div>

      {/* Модалка вступления по коду */}
      {joinOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setJoinOpen(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Вступить по коду</h3>
              <button onClick={() => setJoinOpen(false)} className="text-slate-400 hover:text-white transition" title="Закрыть"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-sm text-slate-400">Введите код приглашения, который дал управляющий клуба.</p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white font-mono tracking-widest outline-none transition"
              placeholder="AB12CD34"
              maxLength={16}
            />
            <button
              onClick={joinByCode}
              disabled={joining}
              className="w-full py-3 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition disabled:opacity-50"
            >
              {joining ? 'Вступление...' : 'Вступить'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}