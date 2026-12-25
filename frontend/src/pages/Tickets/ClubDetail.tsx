import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import {
  Users, Shield, Calendar, MapPin, Ticket, UserPlus, Plus, LogOut, X, Copy, Trash2,
} from 'lucide-react';

interface ClubEvent {
  id: number;
  title: string;
  description: string | null;
  date: string;
  location: string | null;
  ticketPrice: number;
  hasTicket: boolean;
}
interface ClubData {
  id: number;
  name: string;
  description: string | null;
  coverImage: string | null;
  membersCount: number;
  myRole: string | null;
  inviteCode?: string;
  upcomingEvents: ClubEvent[];
}
interface ClubMember { userId: number; role: string; joinedAt: string; phone: string }

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function ClubDetail({ clubId }: { clubId: number }) {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [club, setClub] = useState<ClubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePhone, setInvitePhone] = useState('');
  const [membersOpen, setMembersOpen] = useState(false);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [buyTarget, setBuyTarget] = useState<ClubEvent | null>(null);
  const [buying, setBuying] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/clubs/${clubId}`);
      if (res.data.success) setClub(res.data.club);
      else setError(res.data.message || 'Клуб не найден');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Клуб доступен только участникам');
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => { load(); }, [load]);

  const isAdmin = club?.myRole === 'admin';

  const invite = async () => {
    if (!invitePhone.trim()) { showError('Укажите телефон пользователя'); return; }
    try {
      await apiClient.post(`/api/clubs/${clubId}/invite`, { phone: invitePhone.trim() });
      success('Приглашение отправлено');
      setInviteOpen(false);
      setInvitePhone('');
      load();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка приглашения');
    }
  };

  const openMembers = async () => {
    setMembersOpen(true);
    try {
      const res = await apiClient.get(`/api/clubs/${clubId}/members`);
      if (res.data.success) setMembers(res.data.members || []);
    } catch {
      showError('Ошибка загрузки участников');
    }
  };

  const kick = async (userId: number) => {
    if (!window.confirm('Исключить участника из клуба?')) return;
    try {
      await apiClient.delete(`/api/clubs/${clubId}/members/${userId}`);
      success('Участник исключён');
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
      load();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка исключения');
    }
  };

  const buyTicket = async () => {
    if (!buyTarget) return;
    setBuying(true);
    try {
      const res = await apiClient.post(`/api/clubs/${clubId}/events/${buyTarget.id}/buy`, {});
      if (res.data.success) {
        success('Билет получен! Он появился в «Мои билеты»');
        setBuyTarget(null);
        load();
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка покупки билета');
    } finally {
      setBuying(false);
    }
  };

  const leave = async () => {
    if (!window.confirm('Покинуть клуб? События клуба станут недоступны.')) return;
    setLeaving(true);
    try {
      await apiClient.post(`/api/clubs/${clubId}/leave`, {});
      success('Вы покинули клуб');
      navigate('/tickets/clubs');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка');
      setLeaving(false);
    }
  };

  const copyCode = () => {
    if (!club?.inviteCode) return;
    navigator.clipboard.writeText(club.inviteCode)
      .then(() => success(`Код скопирован: ${club.inviteCode}`))
      .catch(() => showError('Не удалось скопировать'));
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!club) return (
    <div className="text-center py-10 space-y-4">
      <p className="text-red-400 text-sm">{error || 'Клуб не найден'}</p>
      <button onClick={() => navigate('/tickets/clubs')} className="px-4 py-2 bg-white/10 text-slate-300 rounded-lg text-sm">← К моим клубам</button>
    </div>
  );

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/tickets/clubs')} className="text-slate-400 hover:text-white text-sm">← Мои клубы</button>

      {/* Шапка клуба */}
      <div className="glass rounded-xl border border-white/5 overflow-hidden">
        <div className="relative h-36 bg-gradient-to-br from-purple-500/20 to-cyan-600/20">
          {club.coverImage ? (
            <img src={club.coverImage} alt={club.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center"><Users className="w-12 h-12 text-neon-cyan/50" /></div>
          )}
        </div>
        <div className="p-4 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-white font-display">{club.name}</h2>
            {isAdmin && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
                <Shield className="w-3 h-3" /> управляющий
              </span>
            )}
          </div>
          {club.description && <p className="text-sm text-slate-300 whitespace-pre-wrap">{club.description}</p>}
          <div className="text-xs text-slate-400 flex items-center gap-1"><Users className="w-3 h-3" /> Участников: {club.membersCount}</div>
          {isAdmin && club.inviteCode && (
            <button onClick={copyCode} className="text-xs text-neon-cyan hover:underline flex items-center gap-1" title="Скопировать код приглашения">
              <Copy className="w-3 h-3" /> Код приглашения: <span className="font-mono">{club.inviteCode}</span> 📋
            </button>
          )}
        </div>
      </div>

      {/* Панель управления (управляющий) */}
      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setInviteOpen(true)} className="px-3 py-2 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-lg text-sm font-medium hover:bg-neon-purple/30 transition flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" /> Пригласить
          </button>
          <button onClick={() => navigate(`/tickets/clubs/${clubId}/events/create`)} className="px-3 py-2 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-lg text-sm font-medium hover:bg-neon-purple/30 transition flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Создать событие
          </button>
          <button onClick={openMembers} className="px-3 py-2 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-sm hover:bg-white/10 transition flex items-center gap-1.5">
            <Users className="w-4 h-4" /> Управление участниками
          </button>
        </div>
      )}

      {/* События клуба */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Calendar className="w-4 h-4 text-neon-cyan" /> Предстоящие события</h3>
        {club.upcomingEvents.length === 0 && <p className="text-sm text-slate-500">Предстоящих событий нет.</p>}
        {club.upcomingEvents.map((event) => (
          <div key={event.id} className="glass rounded-xl p-4 border border-white/5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-white">{event.title}</div>
                <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {fmtDate(event.date)}</span>
                  {event.location && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {event.location}</span>}
                </div>
              </div>
              <span className="text-xs px-2 py-1 rounded-full bg-cyan-500/20 text-cyan-300 shrink-0">
                {event.ticketPrice === 0 ? 'Бесплатно' : `${event.ticketPrice.toLocaleString('ru-RU')} ₽`}
              </span>
            </div>
            {event.description && <p className="text-sm text-slate-300 whitespace-pre-wrap">{event.description}</p>}
            <div className="text-xs text-slate-500">Доступно только участникам клуба «{club.name}»</div>
            {event.hasTicket ? (
              <span className="inline-flex items-center gap-1 text-xs text-green-400"><Ticket className="w-3 h-3" /> Билет куплен — смотрите «Мои билеты»</span>
            ) : (
              <button
                onClick={() => setBuyTarget(event)}
                className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-bold hover:shadow-lg transition flex items-center gap-1.5"
              >
                <Ticket className="w-4 h-4" /> {event.ticketPrice === 0 ? 'Получить билет' : 'Купить билет'}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Выход из клуба */}
      <button
        onClick={leave}
        disabled={leaving}
        className="w-full py-3 bg-white/5 border border-red-500/30 text-red-400 rounded-xl text-sm hover:bg-red-500/10 transition flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <LogOut className="w-4 h-4" /> Покинуть клуб
      </button>

      {/* Модалка приглашения */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setInviteOpen(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Пригласить участника</h3>
              <button onClick={() => setInviteOpen(false)} className="text-slate-400 hover:text-white transition" title="Закрыть"><X className="w-5 h-5" /></button>
            </div>
            <input
              value={invitePhone}
              onChange={(e) => setInvitePhone(e.target.value)}
              className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white font-mono outline-none transition"
              placeholder="+79001234567"
            />
            <button onClick={invite} className="w-full py-3 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition">Пригласить</button>
          </div>
        </div>
      )}

      {/* Модалка участников */}
      {membersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setMembersOpen(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-md w-full max-h-[85vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Участники ({members.length})</h3>
              <button onClick={() => setMembersOpen(false)} className="text-slate-400 hover:text-white transition" title="Закрыть"><X className="w-5 h-5" /></button>
            </div>
            {members.map((m) => (
              <div key={m.userId} className="flex items-center justify-between gap-2 bg-white/5 border border-white/10 rounded-lg p-3">
                <div>
                  <div className="text-sm text-white font-mono">{m.phone}</div>
                  <div className="text-xs text-slate-500">с {new Date(m.joinedAt).toLocaleDateString('ru-RU')}</div>
                </div>
                <div className="flex items-center gap-2">
                  {m.role === 'admin' && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">управляющий</span>
                  )}
                  {m.role !== 'admin' && (
                    <button onClick={() => kick(m.userId)} className="text-slate-500 hover:text-red-400 transition" title="Исключить">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Модалка покупки билета */}
      {buyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setBuyTarget(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Билет на событие</h3>
              <button onClick={() => setBuyTarget(null)} className="text-slate-400 hover:text-white transition" title="Закрыть"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-sm text-slate-300">{buyTarget.title}</div>
            <div className="text-xs text-slate-500">{fmtDate(buyTarget.date)}{buyTarget.location ? ` · ${buyTarget.location}` : ''}</div>
            <div className="text-sm text-white">
              Цена: <span className="font-bold text-neon-cyan">{buyTarget.ticketPrice === 0 ? 'бесплатно' : `${buyTarget.ticketPrice.toLocaleString('ru-RU')} ₽`}</span>
            </div>
            <p className="text-xs text-slate-500">Доступно только участникам клуба «{club.name}». Билет с QR-кодом появится в «Мои билеты».</p>
            <button
              onClick={buyTicket}
              disabled={buying}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition disabled:opacity-50"
            >
              {buying ? 'Оформление...' : buyTarget.ticketPrice === 0 ? 'Получить билет' : 'Купить билет'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}