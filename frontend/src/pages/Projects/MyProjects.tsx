import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Plus, Pencil, Rocket, HandCoins, Handshake, Check, X, MessageCircle, Lock, MailCheck } from 'lucide-react';
import { apiClient } from '../../api/client';
import {
  ProjectListItem, MyPledge, MyPartnership, ProjectMessageItem, STATUS_BADGE, PARTNER_STATUS_LABEL,
  fmtMoney, fmtDate, progressPct,
} from './types';

type Tab = 'author' | 'pledges' | 'partners' | 'messages';

export default function MyProjects() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('author');
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [pledges, setPledges] = useState<MyPledge[]>([]);
  const [partnerships, setPartnerships] = useState<MyPartnership[]>([]);
  const [messages, setMessages] = useState<ProjectMessageItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [projectsBlocked, setProjectsBlocked] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [replyTarget, setReplyTarget] = useState<ProjectMessageItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [myUserId, setMyUserId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, meRes] = await Promise.all([
        apiClient.get('/api/projects/my'),
        apiClient.get('/api/auth/me'),
      ]);
      if (res.data.success) {
        setProjects(res.data.projects || []);
        setPledges(res.data.pledges || []);
        setPartnerships(res.data.partnerships || []);
        setUnreadCount(res.data.unreadMessagesCount || 0);
      }
      if (meRes.data.success) {
        setMyUserId(meRes.data.user?.id ?? null);
        setProjectsBlocked(!!meRes.data.user?.projectsBlocked);
        setBlockReason(meRes.data.user?.projectsBlockReason || '');
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  }, []);

  const loadMessages = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/projects/messages');
      if (res.data.success) setMessages(res.data.messages || []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { load(); loadMessages(); }, [load, loadMessages]);

  const flash = (text: string, isError = false) => {
    if (isError) setError(text); else setMsg(text);
    setTimeout(() => { setMsg(''); setError(''); }, 3000);
  };

  const act = async (id: number, action: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(id);
    try {
      const res = await apiClient.post(`/api/projects/${id}/${action}`, {});
      if (res.data.success) { flash(res.data.message || 'Готово'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusyId(null); }
  };

  const respondInvite = async (p: MyPartnership, accept: boolean) => {
    setBusyId(p.id);
    try {
      const res = await apiClient.put(`/api/projects/${p.projectId}/partners/${p.userId}/${accept ? 'accept' : 'decline'}`, {});
      if (res.data.success) { flash(accept ? 'Вы стали партнёром!' : 'Приглашение отклонено'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusyId(null); }
  };

  const leavePartnership = async (p: MyPartnership) => {
    if (!window.confirm('Выйти из партнёров проекта?')) return;
    setBusyId(p.id);
    try {
      const res = await apiClient.delete(`/api/projects/${p.projectId}/partners/${p.userId}`);
      if (res.data.success) { flash('Вы вышли из партнёров'); await load(); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusyId(null); }
  };

  const sendReply = async () => {
    if (!replyTarget) return;
    if (!replyText.trim()) { flash('Введите текст ответа', true); return; }
    setBusyId(replyTarget.id);
    try {
      const res = await apiClient.post(`/api/projects/${replyTarget.projectId}/messages/${replyTarget.id}/reply`, { text: replyText.trim() });
      if (res.data.success) {
        flash('Ответ отправлен');
        setReplyTarget(null);
        setReplyText('');
        await loadMessages();
        await load();
      } else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusyId(null); }
  };

  const markAllRead = async () => {
    try {
      const res = await apiClient.put('/api/projects/messages/read-all', {});
      if (res.data.success) { flash('Все сообщения отмечены прочитанными'); await loadMessages(); await load(); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    }
  };

  const tabs: { id: Tab; label: string; icon: typeof Rocket; count: number; badge?: number }[] = [
    { id: 'author', label: 'Мои проекты', icon: Rocket, count: projects.length },
    { id: 'pledges', label: 'Я поддержал', icon: HandCoins, count: pledges.length },
    { id: 'partners', label: 'Партнёрства', icon: Handshake, count: partnerships.length },
    { id: 'messages', label: 'Сообщения', icon: MessageCircle, count: messages.length, badge: unreadCount },
  ];

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-white font-display flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-amber-400" /> Мои проекты
        </h2>
        <button
          onClick={() => navigate('/projects/create')}
          disabled={projectsBlocked}
          className="px-3 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" /> Создать
        </button>
      </div>

      {projectsBlocked && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-300 space-y-1">
          <div className="flex items-center gap-2 font-medium"><Lock className="w-3.5 h-3.5" /> Вы заблокированы в модуле. Создание проектов недоступно.</div>
          {blockReason && <div>Причина: {blockReason}</div>}
          <button onClick={() => navigate('/support?subject=projects_complaint&module=projects')} className="underline underline-offset-2 hover:text-red-200 transition">
            Обратиться в техподдержку
          </button>
        </div>
      )}

      {/* Табы */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`relative py-2 px-2 rounded-lg text-xs font-medium border transition flex items-center justify-center gap-1.5 ${
              tab === t.id ? 'bg-amber-500/15 border-amber-500/30 text-amber-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label} ({t.count})
            {!!t.badge && t.badge > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-red-500 text-white text-[10px] font-bold rounded-full">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg p-3 text-sm">{msg}</div>}
      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{error}</div>}

      {/* Мои проекты (автор) */}
      {tab === 'author' && (
        projects.length === 0 ? (
          <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">
            У вас пока нет проектов. Создайте первый!
          </div>
        ) : (
          <div className="space-y-4">
            {projects.map((p) => {
              const isRejected = p.status === 'draft' && !!p.moderationReason;
              const badge = STATUS_BADGE[p.status] || STATUS_BADGE.draft;
              const reason = p.status === 'blocked' ? p.blockedReason : isRejected ? p.moderationReason : null;
              return (
                <div key={p.id} className="glass rounded-xl border border-white/5 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2 cursor-pointer" onClick={() => navigate(`/projects/${p.id}`)}>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">{p.title}</h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {fmtMoney(p.currentAmount)} из {fmtMoney(p.goalAmount)} · {progressPct(p)}%
                      </div>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${badge.cls}`}>
                      {isRejected ? 'Отклонён модератором' : badge.label}
                    </span>
                  </div>
                  {reason && (
                    <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-xs text-red-300">
                      Причина: {reason}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {['draft', 'pending', 'active', 'blocked'].includes(p.status) && (
                      <button
                        onClick={() => navigate(`/projects/edit/${p.id}`)}
                        className="px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 text-xs rounded-lg hover:bg-white/10 transition flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" /> {isRejected ? 'Править и отправить заново' : 'Редактировать'}
                      </button>
                    )}
                    {p.status === 'draft' && !isRejected && (
                      <button
                        onClick={() => act(p.id, 'publish')}
                        disabled={busyId === p.id}
                        className="px-3 py-1.5 bg-amber-600 text-white text-xs font-medium rounded-lg hover:bg-amber-700 transition disabled:opacity-50"
                      >
                        Подать на модерацию
                      </button>
                    )}
                    {p.status === 'funded' && (
                      <button
                        onClick={() => act(p.id, 'complete')}
                        disabled={busyId === p.id}
                        className="px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition disabled:opacity-50"
                      >
                        Завершить проект
                      </button>
                    )}
                    {['draft', 'pending', 'active', 'blocked', 'funded'].includes(p.status) && (
                      <button
                        onClick={() => act(p.id, 'cancel', 'Отменить проект? Все взносы будут возвращены спонсорам.')}
                        disabled={busyId === p.id}
                        className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-lg hover:bg-red-500/20 transition disabled:opacity-50"
                      >
                        Отменить
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Я поддержал */}
      {tab === 'pledges' && (
        pledges.length === 0 ? (
          <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">
            Вы ещё не поддерживали проекты.
          </div>
        ) : (
          <div className="space-y-2">
            {pledges.map((pl) => (
              <div
                key={pl.id}
                onClick={() => navigate(`/projects/${pl.projectId}`)}
                className="glass rounded-xl border border-white/5 p-4 cursor-pointer hover:border-amber-500/30 transition flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">{pl.project.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {fmtDate(pl.createdAt)}{pl.reward ? ` · награда: ${pl.reward.title}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-mono text-amber-300">{fmtMoney(pl.amount)}</div>
                  <div className={`text-[10px] ${pl.status === 'refunded' ? 'text-slate-500' : 'text-green-400'}`}>
                    {pl.status === 'refunded' ? 'Возвращён' : 'Принят'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Партнёрства */}
      {tab === 'partners' && (
        partnerships.length === 0 ? (
          <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">
            Нет партнёрств. Откройте проект и нажмите «Стать партнёром».
          </div>
        ) : (
          <div className="space-y-2">
            {partnerships.map((p) => (
              <div key={p.id} className="glass rounded-xl border border-white/5 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 cursor-pointer" onClick={() => navigate(`/projects/${p.projectId}`)}>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{p.project.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.role || 'Партнёр'}{p.share != null ? ` · доля ${p.share}%` : ''}
                    </div>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${
                    p.status === 'accepted' ? 'bg-green-500/15 text-green-400 border-green-500/30'
                      : p.status === 'invited' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}>
                    {PARTNER_STATUS_LABEL[p.status] || p.status}
                  </span>
                </div>
                {p.status === 'invited' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => respondInvite(p, true)}
                      disabled={busyId === p.id}
                      className="flex-1 py-2 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition disabled:opacity-50 flex items-center justify-center gap-1"
                    >
                      <Check className="w-3 h-3" /> Принять
                    </button>
                    <button
                      onClick={() => respondInvite(p, false)}
                      disabled={busyId === p.id}
                      className="flex-1 py-2 bg-white/5 border border-white/10 text-slate-300 text-xs rounded-lg hover:bg-white/10 transition disabled:opacity-50 flex items-center justify-center gap-1"
                    >
                      <X className="w-3 h-3" /> Отклонить
                    </button>
                  </div>
                )}
                {p.status === 'accepted' && (
                  <button
                    onClick={() => leavePartnership(p)}
                    disabled={busyId === p.id}
                    className="text-xs text-slate-500 hover:text-red-400 transition"
                  >
                    Выйти из партнёров
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* Сообщения */}
      {tab === 'messages' && (
        <div className="space-y-3">
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="w-full py-2.5 bg-white/5 border border-amber-500/30 text-amber-300 text-sm font-medium rounded-lg hover:bg-amber-500/10 transition flex items-center justify-center gap-2"
            >
              <MailCheck className="w-4 h-4" /> Отметить все как прочитанные ({unreadCount})
            </button>
          )}
          {messages.length === 0 ? (
            <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">
              Сообщений по вашим проектам пока нет.
            </div>
          ) : (
            messages.map((m) => {
              const incoming = m.toUserId === myUserId;
              return (
                <div key={m.id} className={`glass rounded-xl border p-4 space-y-2 ${incoming && !m.isRead ? 'border-amber-500/30' : 'border-white/5'}`}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">
                      {incoming ? `От: ${m.from.phone}` : `Кому: ${m.to.phone}`}
                      {m.project ? ` · проект «${m.project.title}»` : ''}
                    </span>
                    <span className="text-slate-500 shrink-0">
                      {fmtDate(m.createdAt)} {incoming && (m.isRead ? '· прочитано' : '· новое')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 whitespace-pre-wrap">{m.text}</p>
                  {incoming && (
                    <button
                      onClick={() => { setReplyTarget(m); setReplyText(''); }}
                      className="px-3 py-1.5 bg-amber-600/20 border border-amber-500/30 text-amber-300 text-xs font-medium rounded-lg hover:bg-amber-600/30 transition"
                    >
                      Ответить
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Модалка ответа */}
      {replyTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setReplyTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Ответ спонсору</h3>
            <div className="text-xs text-slate-500">
              {replyTarget.from.phone} · проект «{replyTarget.project?.title}»
            </div>
            <div className="bg-white/5 rounded-lg p-3 text-xs text-slate-400 whitespace-pre-wrap">{replyTarget.text}</div>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
              rows={4}
              placeholder="Ваш ответ (до 500 символов)"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 transition text-sm resize-none"
              autoFocus
            />
            <div className="text-xs text-slate-600 text-right">{replyText.length}/500</div>
            <div className="flex gap-2">
              <button
                onClick={sendReply}
                disabled={busyId === replyTarget.id}
                className="flex-1 py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 transition"
              >
                Отправить ответ
              </button>
              <button onClick={() => setReplyTarget(null)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
