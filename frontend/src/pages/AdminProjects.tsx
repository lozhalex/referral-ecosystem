import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { Rocket, Search, Eye, Ban, ShieldOff, ShieldCheck } from 'lucide-react';
import ModuleBackup from '../components/ModuleBackup';

interface Author { id: number; phone: string; projectsBlocked: boolean; projectsBlockReason: string | null }
interface AdminProject {
  id: number; title: string; category: string; status: string; goalAmount: number; currentAmount: number;
  deadline: string; submittedAt: string | null; createdAt: string; moderationReason: string | null;
  blockedReason: string | null; isFree: boolean; flexibleGoal: boolean;
  author: Author; city: { id: number; name: string } | null; pledgesCount: number;
}
interface Pledge { id: number; amount: number; status: string; createdAt: string; user: { id: number; phone: string } }
interface ModLog { id: number; action: string; reason: string | null; createdAt: string; admin: { phone: string } | null }
interface Msg { id: number; text: string; isRead: boolean; createdAt: string; from: { phone: string }; to: { phone: string } }
interface Detail extends AdminProject {
  description: string;
  rewards: { id: number; title: string; minContribution: number; quantity: number | null; claimed: number }[];
  pledges: Pledge[]; moderationLogs: ModLog[]; messages: Msg[];
}

const CATEGORIES = [
  { key: 'business', label: 'Бизнес' },
  { key: 'creativity', label: 'Творчество' },
  { key: 'sport', label: 'Спорт' },
  { key: 'prototype', label: 'Прототип' },
  { key: 'other', label: 'Другое' },
];

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Черновик', cls: 'bg-slate-500/20 text-slate-300' },
  pending: { label: 'На модерации', cls: 'bg-amber-500/20 text-amber-300' },
  active: { label: 'Активен', cls: 'bg-green-500/20 text-green-300' },
  blocked: { label: 'Заблокирован', cls: 'bg-red-500/20 text-red-300' },
  funded: { label: 'Цель достигнута', cls: 'bg-cyan-500/20 text-cyan-300' },
  failed: { label: 'Не собран', cls: 'bg-red-500/20 text-red-400' },
  completed: { label: 'Завершён', cls: 'bg-blue-500/20 text-blue-300' },
  cancelled: { label: 'Отменён', cls: 'bg-slate-600/20 text-slate-400' },
};

const ACTION_LABEL: Record<string, string> = {
  submitted: 'Подан на модерацию',
  approved: 'Одобрен',
  rejected: 'Отклонён',
  blocked: 'Заблокирован',
  unblocked: 'Разблокирован',
  cancelled: 'Отменён',
  user_blocked: 'Пользователь заблокирован в модуле',
  user_unblocked: 'Пользователь разблокирован в модуле',
};

const fmtMoney = (n: number) => `${n.toLocaleString('ru-RU')} ₽`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');

export default function AdminProjects() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [cities, setCities] = useState<{ id: number; name: string }[]>([]);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailTab, setDetailTab] = useState<'pledges' | 'log' | 'messages'>('pledges');
  const [reasonModal, setReasonModal] = useState<{ action: 'reject' | 'block' | 'user-block'; projectId?: number; userId?: number; title: string } | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      const role = res.data.user?.role;
      setAllowed(role === 'admin' || role === 'SUPER_ADMIN');
    }).catch(() => setAllowed(false));
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities || []); }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      if (cityFilter) params.set('city', cityFilter);
      if (query.trim()) params.set('q', query.trim());
      params.set('page', String(page));
      params.set('limit', '20');
      const res = await apiClient.get(`/api/admin/projects?${params.toString()}`);
      if (res.data.success) {
        setProjects(res.data.projects || []);
        setTotal(res.data.total || 0);
        setPages(res.data.pages || 1);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки');
    }
  }, [statusFilter, categoryFilter, cityFilter, query, page]);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };

  const act = async (fn: () => Promise<{ data: { success: boolean; message?: string } }>, ok: string) => {
    setBusy(true); setError('');
    try {
      const res = await fn();
      if (res.data.success) { flash(res.data.message || ok); await load(); if (detail) openDetail(detail.id); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  const openDetail = async (id: number) => {
    try {
      const res = await apiClient.get(`/api/admin/projects/${id}`);
      if (res.data.success) { setDetail(res.data.project); setDetailTab('pledges'); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки проекта');
    }
  };

  const submitReason = async () => {
    if (!reasonModal) return;
    if (reason.trim().length < 5) { setError('Причина: минимум 5 символов'); return; }
    const { action, projectId, userId } = reasonModal;
    const url = action === 'user-block'
      ? `/api/admin/projects/users/${userId}/projects-block`
      : `/api/admin/projects/${projectId}/${action}`;
    await act(() => apiClient.post(url, { reason: reason.trim() }), 'Готово');
    setReasonModal(null);
    setReason('');
  };

  if (allowed === null) return <div className="min-h-screen bg-slate-950 text-center text-slate-400 py-20">Загрузка...</div>;
  if (!allowed) return (
    <div className="min-h-screen bg-slate-950 text-center py-20 space-y-4">
      <p className="text-red-400">Доступ только для администраторов</p>
      <button onClick={() => navigate('/admin')} className="px-6 py-3 bg-slate-800 text-white rounded-xl">В админ-панель</button>
    </div>
  );

  const selectCls = 'px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none text-sm';

  return (
    <div className="min-h-screen bg-slate-950 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => navigate('/admin')} className="text-slate-400 hover:text-white text-sm">← Админ-панель</button>
          <h1 className="text-2xl font-bold text-gray-100 flex items-center gap-2"><Rocket className="w-6 h-6 text-amber-400" /> Совместные проекты</h1>
        </div>

        {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-4">{msg}</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">{error}</div>}

        {/* Фильтры */}
        <div className="flex flex-wrap gap-2 mb-4">
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">Все статусы</option>
            {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">Все категории</option>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <select value={cityFilter} onChange={(e) => { setCityFilter(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">Все города</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <form onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }} className="flex gap-2 flex-1 min-w-[200px]">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по названию..." className="flex-1 px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none text-sm" />
            <button type="submit" className="px-3 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition" aria-label="Найти"><Search className="w-4 h-4" /></button>
          </form>
        </div>

        <p className="text-xs text-gray-500 mb-3">Всего проектов: {total}</p>

        {/* Список */}
        <div className="space-y-3">
          {projects.length === 0 && <p className="text-gray-500 text-sm">Проекты не найдены.</p>}
          {projects.map((p) => {
            const meta = STATUS_META[p.status] || STATUS_META.draft;
            const isRejectedDraft = p.status === 'draft' && !!p.moderationReason;
            return (
              <div key={p.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-gray-100">{p.title}</div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      <span className="font-mono">{p.author.phone}</span>
                      {' · '}{CATEGORIES.find((c) => c.key === p.category)?.label || p.category}
                      {p.city ? ` · ${p.city.name}` : ''}
                      {' · '}{fmtMoney(p.currentAmount)} из {fmtMoney(p.goalAmount)}
                      {' · '}взносов: {p.pledgesCount}
                      {!p.isFree && ' · только СМАРТ'}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Дедлайн: {fmtDate(p.deadline)} · подан: {fmtDate(p.submittedAt)} · создан: {fmtDate(p.createdAt)}
                    </div>
                    {p.author.projectsBlocked && (
                      <div className="text-xs text-red-400 mt-1">Автор заблокирован в модуле: {p.author.projectsBlockReason}</div>
                    )}
                    {(p.blockedReason || (isRejectedDraft && p.moderationReason)) && (
                      <div className="text-xs text-red-400 mt-1">Причина: {p.blockedReason || p.moderationReason}</div>
                    )}
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full font-medium shrink-0 ${meta.cls}`}>
                    {isRejectedDraft ? 'Отклонён модератором' : meta.label}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {p.status === 'pending' && (
                    <>
                      <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/projects/${p.id}/approve`, {}), 'Проект одобрен')} className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-bold disabled:opacity-50 hover:bg-green-700 transition">Одобрить</button>
                      <button disabled={busy} onClick={() => { setReasonModal({ action: 'reject', projectId: p.id, title: `Отклонить «${p.title}»` }); setReason(''); }} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить</button>
                    </>
                  )}
                  {p.status === 'active' && (
                    <button disabled={busy} onClick={() => { setReasonModal({ action: 'block', projectId: p.id, title: `Заблокировать «${p.title}»` }); setReason(''); }} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs disabled:opacity-50 hover:bg-red-500/20 transition flex items-center gap-1"><Ban className="w-3 h-3" /> Заблокировать</button>
                  )}
                  {p.status === 'blocked' && (
                    <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/projects/${p.id}/unblock`, {}), 'Проект разблокирован')} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold disabled:opacity-50 hover:bg-amber-700 transition">Разблокировать</button>
                  )}
                  {['active', 'pending', 'blocked'].includes(p.status) && (
                    <button disabled={busy} onClick={() => { if (window.confirm('Отменить проект? Все взносы будут помечены как возвращённые.')) act(() => apiClient.post(`/api/admin/projects/${p.id}/cancel`, {}), 'Проект отменён'); }} className="px-3 py-1.5 bg-slate-700 text-gray-300 rounded-lg text-xs disabled:opacity-50 hover:bg-slate-600 transition">Отменить</button>
                  )}
                  <button onClick={() => openDetail(p.id)} className="px-3 py-1.5 bg-white/5 border border-white/10 text-gray-300 rounded-lg text-xs hover:bg-white/10 transition flex items-center gap-1"><Eye className="w-3 h-3" /> Просмотр взносов / история / сообщения</button>
                  {p.author.projectsBlocked ? (
                    <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/projects/users/${p.author.id}/projects-unblock`, {}), 'Автор разблокирован')} className="px-3 py-1.5 bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg text-xs disabled:opacity-50 hover:bg-green-500/20 transition flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Разблокировать автора</button>
                  ) : (
                    <button disabled={busy} onClick={() => { setReasonModal({ action: 'user-block', userId: p.author.id, title: `Заблокировать ${p.author.phone} в модуле` }); setReason(''); }} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs disabled:opacity-50 hover:bg-red-500/20 transition flex items-center gap-1"><ShieldOff className="w-3 h-3" /> Заблокировать в модуле</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Пагинация */}
        {pages > 1 && (
          <div className="flex items-center justify-center gap-3 mt-6">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-4 py-2 bg-slate-800 text-gray-300 rounded-lg disabled:opacity-40 hover:bg-slate-700 transition text-sm">← Назад</button>
            <span className="text-sm text-gray-400">Стр. {page} из {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-4 py-2 bg-slate-800 text-gray-300 rounded-lg disabled:opacity-40 hover:bg-slate-700 transition text-sm">Вперёд →</button>
          </div>
        )}

        {/* Бэкапы модуля */}
        <div className="mt-8 bg-slate-900 border border-white/10 rounded-xl p-6">
          <h2 className="text-lg font-bold text-gray-100 mb-2">💾 Бэкапы модуля «Совместные проекты»</h2>
          <p className="text-sm text-gray-400 mb-4">
            Экспорт: проекты, награды, взносы, партнёры, новости, лог модерации, сообщения, города, ачивки.
            Импорт требует, чтобы пользователи уже были в базе.
          </p>
          <ModuleBackup type="projects" label="Совместных проектов" />
        </div>
      </div>

      {/* Модалка причины */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setReasonModal(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">{reasonModal.title}</h3>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Причина (минимум 5 символов, видна автору)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 resize-none" />
            <button disabled={busy} onClick={submitReason} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Подтвердить</button>
            <button onClick={() => setReasonModal(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка деталей */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setDetail(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-2xl w-full max-h-[85vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-white">{detail.title}</h3>
                <p className="text-xs text-gray-400 mt-1">Автор: <span className="font-mono">{detail.author.phone}</span> · {fmtMoney(detail.currentAmount)} из {fmtMoney(detail.goalAmount)}</p>
              </div>
              <button onClick={() => setDetail(null)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <p className="text-sm text-gray-300 whitespace-pre-wrap">{detail.description}</p>
            <div className="flex gap-2 border-b border-white/10">
              {([['pledges', `Взносы (${detail.pledges.length})`], ['log', `История модерации (${detail.moderationLogs.length})`], ['messages', `Сообщения (${detail.messages.length})`]] as const).map(([k, label]) => (
                <button key={k} onClick={() => setDetailTab(k)} className={`px-4 py-2 text-sm font-medium rounded-t-lg transition ${detailTab === k ? 'bg-slate-800 text-amber-400' : 'text-gray-400 hover:text-gray-200'}`}>{label}</button>
              ))}
            </div>
            {detailTab === 'pledges' && (
              <div className="space-y-2">
                {detail.pledges.length === 0 && <p className="text-sm text-gray-500">Взносов нет.</p>}
                {detail.pledges.map((pl) => (
                  <div key={pl.id} className="flex justify-between items-center bg-slate-800/50 rounded-lg p-3 text-sm">
                    <span className="font-mono text-gray-300">{pl.user.phone}</span>
                    <span className="text-gray-400 text-xs">{fmtDate(pl.createdAt)}</span>
                    <span className={pl.status === 'refunded' ? 'text-gray-500' : 'text-amber-300'}>{fmtMoney(pl.amount)} {pl.status === 'refunded' ? '(возвращён)' : ''}</span>
                  </div>
                ))}
              </div>
            )}
            {detailTab === 'log' && (
              <div className="space-y-2">
                {detail.moderationLogs.length === 0 && <p className="text-sm text-gray-500">История пуста.</p>}
                {detail.moderationLogs.map((l) => (
                  <div key={l.id} className="bg-slate-800/50 rounded-lg p-3 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-200 font-medium">{ACTION_LABEL[l.action] || l.action}</span>
                      <span className="text-gray-500 text-xs">{fmtDate(l.createdAt)}{l.admin ? ` · ${l.admin.phone}` : ' · автор'}</span>
                    </div>
                    {l.reason && <div className="text-xs text-red-400 mt-1">Причина: {l.reason}</div>}
                  </div>
                ))}
              </div>
            )}
            {detailTab === 'messages' && (
              <div className="space-y-2">
                {detail.messages.length === 0 && <p className="text-sm text-gray-500">Сообщений нет.</p>}
                {detail.messages.map((m) => (
                  <div key={m.id} className="bg-slate-800/50 rounded-lg p-3 text-sm">
                    <div className="flex justify-between gap-2 text-xs text-gray-500">
                      <span className="font-mono">{m.from.phone} → {m.to.phone}</span>
                      <span>{fmtDate(m.createdAt)} {m.isRead ? '· прочитано' : '· не прочитано'}</span>
                    </div>
                    <p className="text-gray-300 mt-1 whitespace-pre-wrap">{m.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
