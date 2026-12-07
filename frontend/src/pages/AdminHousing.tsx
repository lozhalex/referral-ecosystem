import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';

interface Application {
  id: number;
  status: string;
  categoryIds: string;
  experience: string | null;
  createdAt: string;
  user: { id: number; phone: string };
  city: { name: string };
}
interface CategoryRequest {
  id: number;
  name: string;
  description: string;
  status: string;
  user: { id: number; phone: string };
}
interface City { id: number; name: string; isActive: boolean }
interface Category { id: number; name: string; isActive: boolean }
interface Dispute {
  id: number;
  reason: string;
  status: string;
  request: { id: number; category: { name: string }; city: { name: string }; user: { id: number; phone: string } };
}

type Tab = 'verify' | 'catRequests' | 'cities' | 'categories' | 'disputes';

export default function AdminHousing() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('verify');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [applications, setApplications] = useState<Application[]>([]);
  const [catRequests, setCatRequests] = useState<CategoryRequest[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);

  const [newCity, setNewCity] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [rejectApp, setRejectApp] = useState<Application | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [resolveDispute, setResolveDispute] = useState<{ dispute: Dispute; side: 'master' | 'user' } | null>(null);
  const [resolution, setResolution] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'city' | 'category'; id: number; name: string } | null>(null);
  const [cityError, setCityError] = useState('');
  const [categoryError, setCategoryError] = useState('');

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      const role = res.data.user?.role;
      setAllowed(role === 'admin' || role === 'SUPER_ADMIN');
    }).catch(() => setAllowed(false));
  }, []);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [apps, catReq, cty, cat, disp] = await Promise.all([
        apiClient.get('/api/admin/housing-service/applications'),
        apiClient.get('/api/admin/housing-service/category-requests'),
        apiClient.get('/api/cities'),
        apiClient.get('/api/housing-service/categories'),
        apiClient.get('/api/admin/housing-service/disputes'),
      ]);
      setApplications(apps.data.applications || []);
      setCatRequests(catReq.data.requests || []);
      setCities(cty.data.cities || []);
      setCategories(cat.data.categories || []);
      setDisputes(disp.data.disputes || []);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки');
    }
  }, []);

  useEffect(() => { if (allowed) loadAll(); }, [allowed, loadAll]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };
  const act = async (fn: () => Promise<{ data: { success: boolean; message?: string } }>, okMsg: string) => {
    setBusy(true); setError('');
    try {
      const res = await fn();
      if (res.data.success) { flash(res.data.message || okMsg); await loadAll(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  const handleAddCity = async () => {
    setCityError('');
    try {
      const res = await apiClient.post('/api/admin/cities', { name: newCity.trim() });
      if (res.data.success) { setNewCity(''); flash('Город добавлен'); await loadAll(); }
      else { setCityError(res.data.message || 'Ошибка'); setTimeout(() => setCityError(''), 3000); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setCityError(e.response?.data?.message || 'Ошибка сервера');
      setTimeout(() => setCityError(''), 3000);
    }
  };

  const handleAddCategory = async () => {
    setCategoryError('');
    try {
      const res = await apiClient.post('/api/admin/housing-service/categories', { name: newCategory.trim() });
      if (res.data.success) { setNewCategory(''); flash('Категория добавлена'); await loadAll(); }
      else { setCategoryError(res.data.message || 'Ошибка'); setTimeout(() => setCategoryError(''), 3000); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setCategoryError(e.response?.data?.message || 'Ошибка сервера');
      setTimeout(() => setCategoryError(''), 3000);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const url = deleteTarget.type === 'city' ? `/api/admin/cities/${deleteTarget.id}` : `/api/admin/housing-service/categories/${deleteTarget.id}`;
    await act(() => apiClient.delete(url), deleteTarget.type === 'city' ? 'Город удалён' : 'Категория удалена');
    setDeleteTarget(null);
  };

  const catName = (id: number) => categories.find((c) => c.id === id)?.name || `#${id}`;
  const parseCats = (json: string): { categoryId: number; pricePerHour: number }[] => {
    try {
      const arr = JSON.parse(json);
      return arr.map((x: number | { categoryId: number; pricePerHour: number }) =>
        typeof x === 'number' ? { categoryId: x, pricePerHour: 0 } : x);
    } catch { return []; }
  };

  if (allowed === null) return <div className="min-h-screen bg-slate-950 text-center text-slate-400 py-20">Загрузка...</div>;
  if (!allowed) return (
    <div className="min-h-screen bg-slate-950 text-center py-20 space-y-4">
      <p className="text-red-400">Доступ только для администраторов</p>
      <button onClick={() => navigate('/admin')} className="px-6 py-3 bg-slate-800 text-white rounded-xl">В админ-панель</button>
    </div>
  );

  const pendingApps = applications.filter((a) => a.status === 'pending');
  const pendingCatReq = catRequests.filter((r) => r.status === 'pending');

  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button
      onClick={() => setTab(t)}
      className={`px-5 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap flex items-center gap-2 ${tab === t ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}
    >
      {label}
      {count != null && count > 0 && <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center bg-red-500 text-white text-xs font-bold rounded-full">{count}</span>}
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-950 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => navigate('/admin')} className="text-slate-400 hover:text-white text-sm">← Админ-панель</button>
          <h1 className="text-2xl font-bold text-gray-100">🛠️ Обслуживание жилья</h1>
        </div>

        {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-4">{msg}</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">{error}</div>}

        <div className="flex border-b border-white/10 mb-6 overflow-x-auto">
          {tabBtn('verify', 'Верификация', pendingApps.length)}
          {tabBtn('catRequests', 'Заявки на категории', pendingCatReq.length)}
          {tabBtn('cities', 'Города')}
          {tabBtn('categories', 'Категории')}
          {tabBtn('disputes', 'Споры', disputes.length)}
        </div>

        {/* Верификация мастеров */}
        {tab === 'verify' && (
          <div className="space-y-3">
            {pendingApps.length === 0 && <p className="text-gray-500 text-sm">Нет заявок на рассмотрении.</p>}
            {pendingApps.map((a) => (
              <div key={a.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-mono text-gray-200">{a.user.phone}</span>
                  <span className="text-xs text-gray-500">{a.city.name} · {new Date(a.createdAt).toLocaleDateString('ru-RU')}</span>
                </div>
                <div className="text-sm text-gray-300">
                  {parseCats(a.categoryIds).map((c) => `${catName(c.categoryId)}${c.pricePerHour ? ` — ${c.pricePerHour} ₽/ч` : ''}`).join(', ')}
                </div>
                {a.experience && <div className="text-xs text-gray-400">Опыт: {a.experience}</div>}
                <div className="flex gap-2 pt-1">
                  <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/housing-service/applications/${a.id}/approve`, {}), 'Мастер одобрен')} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-green-700 transition">Одобрить</button>
                  <button disabled={busy} onClick={() => { setRejectApp(a); setRejectReason(''); setError(''); }} className="px-4 py-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-sm disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Заявки на категории */}
        {tab === 'catRequests' && (
          <div className="space-y-3">
            {pendingCatReq.length === 0 && <p className="text-gray-500 text-sm">Нет заявок на добавление категории.</p>}
            {pendingCatReq.map((r) => (
              <div key={r.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-bold text-gray-200">{r.name}</span>
                  <span className="text-xs text-gray-500 font-mono">{r.user.phone}</span>
                </div>
                <div className="text-sm text-gray-400">{r.description}</div>
                <div className="flex gap-2 pt-1">
                  <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/housing-service/category-requests/${r.id}/approve`, {}), 'Категория создана')} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-green-700 transition">Одобрить</button>
                  <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/housing-service/category-requests/${r.id}/reject`, {}), 'Заявка отклонена')} className="px-4 py-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-sm disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Города */}
        {tab === 'cities' && (
          <div className="space-y-4">
            <div>
              <div className="flex gap-2">
                <input value={newCity} onChange={(e) => { setNewCity(e.target.value); setCityError(''); }} placeholder="Новый город" className="flex-1 px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none" />
                <button disabled={busy || !newCity.trim()} onClick={handleAddCity} className="px-5 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-bold disabled:opacity-50">Добавить</button>
              </div>
              {cityError && <div className="text-red-400 text-sm mt-1">{cityError}</div>}
            </div>
            <div className="space-y-2">
              {cities.map((c) => (
                <div key={c.id} className="bg-slate-900 border border-white/10 rounded-lg px-4 py-3 flex justify-between items-center">
                  <span className="text-gray-200">{c.name}</span>
                  <button disabled={busy} onClick={() => setDeleteTarget({ type: 'city', id: c.id, name: c.name })} className="text-xs px-3 py-1 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg disabled:opacity-50 hover:bg-red-500/20 transition">Удалить</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Категории */}
        {tab === 'categories' && (
          <div className="space-y-4">
            <div>
              <div className="flex gap-2">
                <input value={newCategory} onChange={(e) => { setNewCategory(e.target.value); setCategoryError(''); }} placeholder="Новая категория" className="flex-1 px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none" />
                <button disabled={busy || !newCategory.trim()} onClick={handleAddCategory} className="px-5 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-bold disabled:opacity-50">Добавить</button>
              </div>
              {categoryError && <div className="text-red-400 text-sm mt-1">{categoryError}</div>}
            </div>
            <div className="space-y-2">
              {categories.map((c) => (
                <div key={c.id} className="bg-slate-900 border border-white/10 rounded-lg px-4 py-3 flex justify-between items-center">
                  <span className="text-gray-200">{c.name}</span>
                  <button disabled={busy} onClick={() => setDeleteTarget({ type: 'category', id: c.id, name: c.name })} className="text-xs px-3 py-1 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg disabled:opacity-50 hover:bg-red-500/20 transition">Удалить</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Споры */}
        {tab === 'disputes' && (
          <div className="space-y-3">
            {disputes.length === 0 && <p className="text-gray-500 text-sm">Нет открытых споров.</p>}
            {disputes.map((d) => (
              <div key={d.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-bold text-gray-200">Заявка №{d.request.id} · {d.request.category.name}</span>
                  <span className="text-xs text-gray-500 font-mono">{d.request.user.phone}</span>
                </div>
                <div className="text-sm text-gray-400">Причина: {d.reason}</div>
                <div className="flex gap-2 pt-1">
                  <button disabled={busy} onClick={() => { setResolveDispute({ dispute: d, side: 'master' }); setResolution(''); setError(''); }} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-green-700 transition">В пользу мастера</button>
                  <button disabled={busy} onClick={() => { setResolveDispute({ dispute: d, side: 'user' }); setResolution(''); setError(''); }} className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-purple-700 transition">В пользу юзера</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Модалка подтверждения удаления города/категории */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setDeleteTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Удалить {deleteTarget.type === 'city' ? 'город' : 'категорию'} «{deleteTarget.name}»?</h3>
            <p className="text-sm text-slate-400">
              {deleteTarget.type === 'city' ? 'Город' : 'Категория'} будет скрыт из списка, но существующие заявки/профили не пострадают.
            </p>
            <button disabled={busy} onClick={confirmDelete} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Удалить</button>
            <button onClick={() => setDeleteTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка отклонения заявки мастера */}
      {rejectApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setRejectApp(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Отклонить заявку {rejectApp.user.phone}</h3>
            <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} placeholder="Причина (минимум 5 символов)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-cyan-500 resize-none" />
            <button disabled={busy} onClick={async () => { await act(() => apiClient.post(`/api/admin/housing-service/applications/${rejectApp.id}/reject`, { reason: rejectReason.trim() }), 'Заявка отклонена'); setRejectApp(null); }} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Отклонить</button>
            <button onClick={() => setRejectApp(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка решения спора */}
      {resolveDispute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setResolveDispute(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">
              {resolveDispute.side === 'master' ? 'В пользу мастера (заявка → выполнена)' : 'В пользу юзера (заявка → отменена)'}
            </h3>
            <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} placeholder="Решение (минимум 5 символов)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-cyan-500 resize-none" />
            <button disabled={busy} onClick={async () => { await act(() => apiClient.post(`/api/admin/housing-service/disputes/${resolveDispute.dispute.id}/resolve`, { resolution: resolution.trim(), requestStatus: resolveDispute.side === 'master' ? 'completed' : 'cancelled' }), 'Спор решён'); setResolveDispute(null); }} className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl disabled:opacity-50">Решить</button>
            <button onClick={() => setResolveDispute(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
