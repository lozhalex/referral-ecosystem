import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import ModuleBackup from '../components/ModuleBackup';

interface Application { id: number; education: string | null; experience: string | null; user: { id: number; phone: string }; subjects: { ratePerHour: number; subject: { name: string } }[] }
interface Subject { id: number; name: string; parentId: number | null; isActive: boolean }
interface Dispute { id: number; reason: string; request: { id: number; subject: { name: string }; user: { phone: string } } | null }
interface Stat { subjectId: number; subjectName: string; tutors: number; requests: number; completed: number }

type Tab = 'verify' | 'subjects' | 'disputes' | 'stats';

export default function AdminTutor() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('verify');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [applications, setApplications] = useState<Application[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [stats, setStats] = useState<Stat[]>([]);

  const [newSubject, setNewSubject] = useState('');
  const [parentId, setParentId] = useState('');
  const [resolveTarget, setResolveTarget] = useState<{ dispute: Dispute; side: 'tutor' | 'student' } | null>(null);
  const [resolution, setResolution] = useState('');

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      const role = res.data.user?.role;
      setAllowed(role === 'admin' || role === 'SUPER_ADMIN');
    }).catch(() => setAllowed(false));
  }, []);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [a, s, d, st] = await Promise.all([
        apiClient.get('/api/admin/tutor/applications'),
        apiClient.get('/api/admin/tutor/subjects'),
        apiClient.get('/api/admin/tutor/disputes'),
        apiClient.get('/api/admin/tutor/statistics'),
      ]);
      setApplications(a.data.applications || []);
      setSubjects(s.data.subjects || []);
      setDisputes(d.data.disputes || []);
      setStats(st.data.statistics || []);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки');
    }
  }, []);

  useEffect(() => { if (allowed) loadAll(); }, [allowed, loadAll]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };
  const act = async (fn: () => Promise<{ data: { success: boolean; message?: string } }>, ok: string) => {
    setBusy(true); setError('');
    try {
      const res = await fn();
      if (res.data.success) { flash(res.data.message || ok); await loadAll(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  if (allowed === null) return <div className="min-h-screen bg-slate-950 text-center text-slate-400 py-20">Загрузка...</div>;
  if (!allowed) return (
    <div className="min-h-screen bg-slate-950 text-center py-20 space-y-4">
      <p className="text-red-400">Доступ только для администраторов</p>
      <button onClick={() => navigate('/admin')} className="px-6 py-3 bg-slate-800 text-white rounded-xl">В админ-панель</button>
    </div>
  );

  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button onClick={() => setTab(t)} className={`px-5 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap flex items-center gap-2 ${tab === t ? 'bg-slate-800 text-emerald-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>
      {label}{count != null && count > 0 && <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center bg-red-500 text-white text-xs font-bold rounded-full">{count}</span>}
    </button>
  );

  const roots = subjects.filter((s) => s.parentId === null);

  return (
    <div className="min-h-screen bg-slate-950 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => navigate('/admin')} className="text-slate-400 hover:text-white text-sm">← Админ-панель</button>
          <h1 className="text-2xl font-bold text-gray-100">📚 Репетиторы</h1>
        </div>

        {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-4">{msg}</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">{error}</div>}

        <div className="flex border-b border-white/10 mb-6 overflow-x-auto">
          {tabBtn('verify', 'Верификация', applications.length)}
          {tabBtn('subjects', 'Предметы')}
          {tabBtn('disputes', 'Споры', disputes.length)}
          {tabBtn('stats', 'Статистика')}
        </div>

        {tab === 'verify' && (
          <div className="space-y-3">
            {applications.length === 0 && <p className="text-gray-500 text-sm">Нет заявок на рассмотрении.</p>}
            {applications.map((a) => (
              <div key={a.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="font-mono text-gray-200">{a.user.phone}</div>
                <div className="text-sm text-gray-300">{a.subjects.map((s) => `${s.subject.name} — ${s.ratePerHour} ₽/ч`).join(', ')}</div>
                {a.education && <div className="text-xs text-gray-400">Образование: {a.education}</div>}
                {a.experience && <div className="text-xs text-gray-400">Опыт: {a.experience}</div>}
                <div className="flex gap-2 pt-1">
                  <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/tutor/applications/${a.id}/approve`, {}), 'Репетитор одобрен')} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-green-700 transition">Одобрить</button>
                  <button disabled={busy} onClick={() => act(() => apiClient.post(`/api/admin/tutor/applications/${a.id}/reject`, {}), 'Заявка отклонена')} className="px-4 py-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-sm disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'subjects' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="Новый предмет" className="flex-1 min-w-[180px] px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" />
              <select value={parentId} onChange={(e) => setParentId(e.target.value)} className="px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none">
                <option value="">Корневой</option>
                {roots.map((s) => <option key={s.id} value={s.id}>Вложить в: {s.name}</option>)}
              </select>
              <button disabled={busy || !newSubject.trim()} onClick={() => act(() => apiClient.post('/api/admin/tutor/subjects', { name: newSubject.trim(), parentId: parentId || null }), 'Предмет добавлен').then(() => setNewSubject(''))} className="px-5 py-2 bg-emerald-600 text-white rounded-lg font-bold disabled:opacity-50 hover:bg-emerald-700">Добавить</button>
            </div>
            <div className="space-y-2">
              {roots.map((r) => (
                <div key={r.id} className="bg-slate-900 border border-white/10 rounded-lg p-3">
                  <div className="flex justify-between items-center">
                    <span className={`font-bold ${r.isActive ? 'text-gray-200' : 'text-gray-600 line-through'}`}>{r.name}</span>
                    {r.isActive && <button disabled={busy} onClick={() => act(() => apiClient.delete(`/api/admin/tutor/subjects/${r.id}`), 'Предмет деактивирован')} className="text-xs px-3 py-1 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg disabled:opacity-50">Удалить</button>}
                  </div>
                  {subjects.filter((s) => s.parentId === r.id).map((c) => (
                    <div key={c.id} className="flex justify-between items-center pl-4 mt-2">
                      <span className={`text-sm ${c.isActive ? 'text-gray-300' : 'text-gray-600 line-through'}`}>— {c.name}</span>
                      {c.isActive && <button disabled={busy} onClick={() => act(() => apiClient.delete(`/api/admin/tutor/subjects/${c.id}`), 'Предмет деактивирован')} className="text-xs px-3 py-1 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg disabled:opacity-50">Удалить</button>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'disputes' && (
          <div className="space-y-3">
            {disputes.length === 0 && <p className="text-gray-500 text-sm">Нет открытых споров.</p>}
            {disputes.map((d) => (
              <div key={d.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-bold text-gray-200">Заявка №{d.request?.id} · {d.request?.subject.name}</span>
                  <span className="text-xs text-gray-500 font-mono">{d.request?.user.phone}</span>
                </div>
                <div className="text-sm text-gray-400">Причина: {d.reason}</div>
                <div className="flex gap-2 pt-1">
                  <button disabled={busy} onClick={() => { setResolveTarget({ dispute: d, side: 'tutor' }); setResolution(''); }} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-green-700 transition">В пользу репетитора</button>
                  <button disabled={busy} onClick={() => { setResolveTarget({ dispute: d, side: 'student' }); setResolution(''); }} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-emerald-700 transition">В пользу ученика</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'stats' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-gray-400 border-b border-white/10"><th className="text-left py-2 px-3">Предмет</th><th className="text-right py-2 px-3">Репетиторов</th><th className="text-right py-2 px-3">Заявок</th><th className="text-right py-2 px-3">Завершено</th></tr></thead>
              <tbody>
                {stats.map((s) => (
                  <tr key={s.subjectId} className="border-b border-white/5 text-gray-200">
                    <td className="py-2 px-3">{s.subjectName}</td>
                    <td className="text-right py-2 px-3 font-mono">{s.tutors}</td>
                    <td className="text-right py-2 px-3 font-mono">{s.requests}</td>
                    <td className="text-right py-2 px-3 font-mono text-emerald-400">{s.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Бэкапы модуля */}
        <div className="mt-8 bg-slate-900 border border-white/10 rounded-xl p-6">
          <h2 className="text-lg font-bold text-gray-100 mb-2">💾 Бэкапы модуля «Репетиторы»</h2>
          <p className="text-sm text-gray-400 mb-4">
            Экспорт: предметы, профили репетиторов, ставки, заявки, отклики, ачивки.
            Импорт требует, чтобы пользователи уже были в базе.
          </p>
          <ModuleBackup type="tutor" label="Репетиторов" />
        </div>
      </div>

      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setResolveTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">{resolveTarget.side === 'tutor' ? 'В пользу репетитора (заявка → завершена)' : 'В пользу ученика (заявка → повтор/отмена)'}</h3>
            <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} placeholder="Решение (минимум 5 символов)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 resize-none" />
            <button disabled={busy} onClick={async () => { await act(() => apiClient.post(`/api/admin/tutor/disputes/${resolveTarget.dispute.id}/resolve`, { resolution: resolution.trim(), requestStatus: resolveTarget.side === 'tutor' ? 'completed' : 'created' }), 'Спор решён'); setResolveTarget(null); }} className="w-full py-2.5 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-700 transition">Решить</button>
            <button onClick={() => setResolveTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
