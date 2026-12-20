import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';

interface Application {
  id: number;
  userId: number;
  claimedTariff: string;
  rcbCode: string | null;
  screenshot: string | null;
  status: string;
  rejectReason: string | null;
  createdAt: string;
  user: { id: number; phone: string; rcbTariff: string; referredBy: { id: number; phone: string; rcbTariff: string } | null };
  reviewer: { phone: string } | null;
}

interface BonusOption { id: number; phone: string }

interface LinkUser { id: number; phone: string; rcbCode: string; rcbTariff: string; createdAt: string }

const PAGE_SIZE = 20;

const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function AdminRcbApplications() {
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [screenshotView, setScreenshotView] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Application | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [smartTarget, setSmartTarget] = useState<Application | null>(null);
  const [bonusOptions, setBonusOptions] = useState<BonusOption[]>([]);
  const [recipientId, setRecipientId] = useState<number | null>(null);

  const [tab, setTab] = useState<'links' | 'apps'>('links');
  const [links, setLinks] = useState<LinkUser[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [editTarget, setEditTarget] = useState<LinkUser | null>(null);
  const [editLink, setEditLink] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/api/admin/rcb/applications?status=${filter}`);
      if (res.data.success) setApps(res.data.applications || []);
      else setError(res.data.message || 'Ошибка загрузки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки заявок');
    } finally { setLoading(false); }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };

  const approveFree = async (app: Application) => {
    setBusyId(app.id);
    try {
      const res = await apiClient.post(`/api/admin/rcb/applications/${app.id}/approve`, {});
      if (res.data.success) { flash(res.data.message || 'Одобрено'); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusyId(null); }
  };

  const openSmartApprove = async (app: Application) => {
    setSmartTarget(app);
    setBonusOptions([]);
    setRecipientId(null);
    try {
      const res = await apiClient.get(`/api/admin/rcb/applications/${app.id}/bonus-options`);
      if (res.data.success) {
        setBonusOptions(res.data.options || []);
        setRecipientId(res.data.defaultRecipientId ?? null);
      }
    } catch { /* ignore */ }
  };

  const approveSmart = async () => {
    if (!smartTarget) return;
    setBusyId(smartTarget.id);
    try {
      const res = await apiClient.post(`/api/admin/rcb/applications/${smartTarget.id}/approve`, { bonusRecipientId: recipientId });
      if (res.data.success) { flash(res.data.message || 'СМАРТ активирован'); setSmartTarget(null); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusyId(null); }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) { setError('Причина: минимум 5 символов'); return; }
    setBusyId(rejectTarget.id);
    try {
      const res = await apiClient.post(`/api/admin/rcb/applications/${rejectTarget.id}/reject`, { reason: rejectReason.trim() });
      if (res.data.success) { flash('Заявка отклонена'); setRejectTarget(null); setRejectReason(''); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusyId(null); }
  };

  const loadLinks = useCallback(async () => {
    setLinksLoading(true);
    try {
      const res = await apiClient.get('/api/admin/rcb/links', { params: { search: search.trim(), page, pageSize: PAGE_SIZE } });
      if (res.data.success) { setLinks(res.data.users || []); setTotal(res.data.total || 0); }
      else setError(res.data.message || 'Ошибка загрузки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки ссылок');
    } finally { setLinksLoading(false); }
  }, [search, page]);

  useEffect(() => {
    if (tab !== 'links') return;
    const t = setTimeout(loadLinks, 300);
    return () => clearTimeout(t);
  }, [tab, loadLinks]);

  const saveLink = async () => {
    if (!editTarget) return;
    setEditBusy(true);
    try {
      const res = await apiClient.put(`/api/admin/rcb/links/${editTarget.id}`, { rcbReferralLink: editLink.trim() });
      if (res.data.success) { flash(res.data.message || 'Ссылка обновлена'); setEditTarget(null); await loadLinks(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setEditBusy(false); }
  };

  const filters: { key: typeof filter; label: string }[] = [
    { key: 'pending', label: 'Ожидают' },
    { key: 'approved', label: 'Одобренные' },
    { key: 'rejected', label: 'Отклонённые' },
    { key: 'all', label: 'Все' },
  ];

  return (
    <div className="bg-slate-900 border border-white/10 rounded-lg overflow-hidden">
      <div className="p-6 border-b border-white/10">
        <h2 className="text-lg font-semibold text-gray-100">Заявки РЦБ</h2>
        <div className="flex gap-2 mt-4">
          <button
            onClick={() => setTab('links')}
            className={`px-4 py-2 text-sm rounded-lg transition ${tab === 'links' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}
          >
            Ссылки РЦБ
          </button>
          <button
            onClick={() => setTab('apps')}
            className={`px-4 py-2 text-sm rounded-lg transition ${tab === 'apps' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}
          >
            Заявки на тариф
          </button>
        </div>
        {tab === 'apps' && (
          <>
            <p className="text-sm text-gray-400 mt-4">ФРИ — по скриншоту профиля, СМАРТ — по реферальной ссылке. При одобрении СМАРТ: +100₽ пользователю и +500₽ выбранному получателю.</p>
            <div className="flex gap-2 mt-4">
              {filters.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`px-4 py-2 text-sm rounded-lg transition ${filter === f.key ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {msg && <div className="mx-6 mt-4 bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">{msg}</div>}
      {error && <div className="mx-6 mt-4 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">{error}</div>}

      {tab === 'apps' && (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-white/5">
          <thead className="bg-slate-800">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Телефон / имя</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Тариф</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Код / ссылка / скриншот</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Реферер</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Дата</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Статус</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-4 text-center text-gray-500">Загрузка...</td></tr>
            ) : apps.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-4 text-center text-gray-500">Заявок нет</td></tr>
            ) : apps.map((app) => (
              <tr key={app.id} className="hover:bg-white/5 transition">
                <td className="px-4 py-3 text-sm font-mono text-gray-300">{app.user.phone}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 text-xs font-semibold rounded-full ${app.claimedTariff === 'smart' ? 'bg-purple-500/20 text-purple-300' : 'bg-cyan-500/20 text-cyan-300'}`}>
                    {app.claimedTariff === 'smart' ? 'СМАРТ' : 'ФРИ'}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-400">
                  {app.claimedTariff === 'smart' ? (
                    app.rcbCode ? <a href={`https://rcpay.ru/r/${app.rcbCode}`} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">rcpay.ru/r/{app.rcbCode}</a> : '—'
                  ) : app.screenshot ? (
                    <button onClick={() => setScreenshotView(`/uploads/${app.screenshot}`)} className="text-cyan-400 hover:underline text-xs">🖼 Скриншот</button>
                  ) : '—'}
                </td>
                <td className="px-4 py-3 text-sm font-mono text-gray-400">
                  {app.user.referredBy ? `${app.user.referredBy.phone}${app.user.referredBy.rcbTariff === 'smart' ? ' 👑' : ''}` : '—'}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{fmtDate(app.createdAt)}</td>
                <td className="px-4 py-3 text-xs">
                  {app.status === 'pending' && <span className="px-2 py-1 rounded-full bg-amber-500/20 text-amber-300">Ожидает</span>}
                  {app.status === 'approved' && <span className="px-2 py-1 rounded-full bg-green-500/20 text-green-300">Одобрена{app.reviewer ? ` · ${app.reviewer.phone}` : ''}</span>}
                  {app.status === 'rejected' && <span className="px-2 py-1 rounded-full bg-red-500/20 text-red-300" title={app.rejectReason || ''}>Отклонена</span>}
                </td>
                <td className="px-4 py-3">
                  {app.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => app.claimedTariff === 'smart' ? openSmartApprove(app) : approveFree(app)}
                        disabled={busyId === app.id}
                        className="px-3 py-1.5 bg-green-500/20 text-green-300 text-xs font-semibold rounded-lg hover:bg-green-500/30 transition disabled:opacity-50"
                      >
                        ✅ Одобрить
                      </button>
                      <button
                        onClick={() => { setRejectTarget(app); setRejectReason(''); }}
                        disabled={busyId === app.id}
                        className="px-3 py-1.5 bg-red-500/20 text-red-300 text-xs font-semibold rounded-lg hover:bg-red-500/30 transition disabled:opacity-50"
                      >
                        ✖ Отклонить
                      </button>
                    </div>
                  )}
                  {app.status === 'rejected' && app.rejectReason && (
                    <span className="text-xs text-gray-500">{app.rejectReason}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {tab === 'links' && (
        <div>
          <div className="px-6 pt-4">
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Поиск по телефону / имени"
              className="w-full max-w-sm bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-cyan-500 text-sm"
            />
          </div>
          <div className="overflow-x-auto mt-4">
            <table className="min-w-full divide-y divide-white/5">
              <thead className="bg-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Телефон</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Имя</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Реферальная ссылка РЦБ</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Дата создания</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {linksLoading ? (
                  <tr><td colSpan={5} className="px-6 py-4 text-center text-gray-500">Загрузка...</td></tr>
                ) : links.length === 0 ? (
                  <tr><td colSpan={5} className="px-6 py-4 text-center text-gray-500">Пользователей с кодом РЦБ нет</td></tr>
                ) : links.map((u) => (
                  <tr key={u.id} className="hover:bg-white/5 transition">
                    <td className="px-4 py-3 text-sm font-mono text-gray-300">{u.phone}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">—</td>
                    <td className="px-4 py-3 text-sm">
                      <a href={`https://rcpay.ru/r/${u.rcbCode}`} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">rcpay.ru/r/{u.rcbCode}</a>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{fmtDate(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => { setEditTarget(u); setEditLink(`https://rcpay.ru/r/${u.rcbCode}`); }}
                        className="px-3 py-1.5 bg-cyan-500/20 text-cyan-300 text-xs font-semibold rounded-lg hover:bg-cyan-500/30 transition"
                      >
                        ✏️ Редактировать
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between px-6 py-4 border-t border-white/10">
            <span className="text-sm text-gray-500">Всего: {total}</span>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="px-3 py-1.5 bg-white/5 text-gray-300 text-sm rounded-lg border border-white/10 disabled:opacity-40 hover:bg-white/10 transition"
              >
                ← Назад
              </button>
              <span className="px-3 py-1.5 text-sm text-gray-400">Стр. {page} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}</span>
              <button
                disabled={page >= Math.ceil(total / PAGE_SIZE)}
                onClick={() => setPage(page + 1)}
                className="px-3 py-1.5 bg-white/5 text-gray-300 text-sm rounded-lg border border-white/10 disabled:opacity-40 hover:bg-white/10 transition"
              >
                Вперёд →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка редактирования ссылки РЦБ */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setEditTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Ссылка РЦБ: {editTarget.phone}</h3>
            <input
              value={editLink}
              onChange={(e) => setEditLink(e.target.value)}
              placeholder="https://rcpay.ru/r/XXXXXXXX"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-cyan-500 text-sm"
            />
            <button onClick={saveLink} disabled={editBusy} className="w-full py-2.5 bg-cyan-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-cyan-700 transition">
              {editBusy ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button onClick={() => setEditTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка скриншота */}
      {screenshotView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80" onClick={() => setScreenshotView(null)}>
          <div className="max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            <img src={screenshotView} alt="Скриншот профиля РЦБ" className="w-full rounded-xl border border-white/10" />
            <button onClick={() => setScreenshotView(null)} className="mt-4 w-full py-2.5 bg-slate-800 text-gray-300 rounded-lg hover:bg-slate-700 transition">Закрыть</button>
          </div>
        </div>
      )}

      {/* Модалка отклонения */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setRejectTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Отклонить заявку {rejectTarget.user.phone}</h3>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="Причина (минимум 5 символов, видна пользователю)"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-red-500 resize-none text-sm"
            />
            <button onClick={reject} disabled={busyId === rejectTarget.id} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Отклонить</button>
            <button onClick={() => setRejectTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка одобрения СМАРТ: выбор получателя 500₽ */}
      {smartTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setSmartTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Активация СМАРТ: {smartTarget.user.phone}</h3>
            <p className="text-xs text-gray-400">Код: <span className="font-mono text-cyan-300">{smartTarget.rcbCode}</span>. Пользователь получит +100₽.</p>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">Получатель 500₽</label>
              <select
                value={recipientId ?? ''}
                onChange={(e) => setRecipientId(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none text-sm"
              >
                {bonusOptions.length === 0 && <option value="">Загрузка...</option>}
                {bonusOptions.map((o) => (
                  <option key={o.id} value={o.id}>{o.phone}</option>
                ))}
              </select>
              <p className="text-xs text-gray-500 mt-1.5">По умолчанию — ближайший СМАРТ-реферер в цепочке; если цепочка пуста — суперадмин.</p>
            </div>
            <button onClick={approveSmart} disabled={busyId === smartTarget.id || recipientId == null} className="w-full py-2.5 bg-green-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-green-700 transition">
              {busyId === smartTarget.id ? 'Обработка…' : 'Одобрить и начислить бонусы'}
            </button>
            <button onClick={() => setSmartTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
