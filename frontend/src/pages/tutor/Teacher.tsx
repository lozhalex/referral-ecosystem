import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { GraduationCap, Phone } from 'lucide-react';

interface AvailReq { id: number; subject: { name: string }; description: string; budget: number; grade: number | null; responded: boolean; _count: { responses: number } }
interface MyResp { id: number; status: string; rate: number; request: { id: number; status: string; subject: { name: string }; studentPhone: string | null } }

const RESP_STATUS: Record<string, string> = { pending: 'Ожидает', accepted: 'Принят', rejected: 'Отклонён' };
const RESP_CLASS: Record<string, string> = { pending: 'bg-yellow-500/20 text-yellow-400', accepted: 'bg-green-500/20 text-green-400', rejected: 'bg-gray-500/20 text-gray-400' };

export default function Teacher() {
  const navigate = useNavigate();
  const [isTutor, setIsTutor] = useState<boolean | null>(null);
  const [tab, setTab] = useState<'available' | 'responses' | 'accepted' | 'stats'>('available');
  const [available, setAvailable] = useState<AvailReq[]>([]);
  const [responses, setResponses] = useState<MyResp[]>([]);
  const [respondTarget, setRespondTarget] = useState<AvailReq | null>(null);
  const [rate, setRate] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const prof = await apiClient.get('/api/tutor/profile');
      const approved = prof.data.profile?.status === 'approved';
      setIsTutor(approved);
      if (!approved) return;
      const [a, r] = await Promise.all([
        apiClient.get('/api/tutor/available-requests'),
        apiClient.get('/api/tutor/my-responses'),
      ]);
      setAvailable(a.data.requests || []);
      setResponses(r.data.responses || []);
    } catch {
      setIsTutor(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const submitRespond = async () => {
    if (!respondTarget) return;
    const r = Number(rate);
    if (!rate.trim() || Number.isNaN(r) || r <= 0) return setError('Укажите ставку');
    setBusy(true); setError('');
    try {
      const res = await apiClient.post(`/api/tutor/requests/${respondTarget.id}/responses`, { rate: r, message: message.trim() || null });
      if (res.data.success) { setRespondTarget(null); setRate(''); setMessage(''); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  if (isTutor === null) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!isTutor) return (
    <div className="space-y-4 text-center py-10">
      <GraduationCap className="w-12 h-12 mx-auto text-slate-600" />
      <p className="text-slate-400">Учительская доступна только одобренным репетиторам.</p>
      <button onClick={() => navigate('/tutor/profile')} className="px-6 py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition">Стать репетитором</button>
    </div>
  );

  const newCount = available.filter((r) => !r.responded).length;
  const accepted = responses.filter((r) => r.status === 'accepted');
  const completedCount = accepted.filter((r) => r.request.status === 'completed').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-white font-display">Учительская</h2>
        <span className="text-xs px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">{newCount} новых заявок</span>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {([['available', 'Доступные'], ['responses', 'Мои отклики'], ['accepted', 'Принятые'], ['stats', 'Статистика']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${tab === id ? 'bg-emerald-600 text-white' : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'}`}>{label}</button>
        ))}
      </div>

      {tab === 'available' && (
        <div className="space-y-3">
          {available.length === 0 && <div className="text-center text-slate-500 py-8 text-sm">Нет доступных заявок по вашим предметам</div>}
          {available.map((r) => (
            <div key={r.id} className="glass rounded-xl p-4 border border-white/5">
              <div onClick={() => navigate(`/tutor/requests/${r.id}`)} className="cursor-pointer">
                <div className="font-bold text-white text-sm mb-1">{r.subject.name}{r.grade != null && <span className="text-slate-400 font-normal"> · {r.grade === 12 ? 'Студент' : r.grade === 13 ? 'Взрослый' : `${r.grade} класс`}</span>}</div>
                <div className="text-sm text-slate-300 line-clamp-2 mb-1">{r.description}</div>
                <div className="text-xs text-emerald-300">Бюджет: {r.budget} ₽/час · откликов: {r._count.responses}</div>
              </div>
              {r.responded ? (
                <button disabled className="w-full mt-3 py-2 bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg text-sm cursor-default">Вы откликнулись</button>
              ) : (
                <button onClick={() => { setRespondTarget(r); setRate(String(r.budget)); setError(''); }} className="w-full mt-3 py-2 bg-emerald-600 text-white rounded-lg font-bold text-sm hover:bg-emerald-700 transition">Откликнуться</button>
              )}
            </div>
          ))}
        </div>
      )}

      {(tab === 'responses' || tab === 'accepted') && (
        <div className="space-y-3">
          {(tab === 'accepted' ? accepted : responses).length === 0 && <div className="text-center text-slate-500 py-8 text-sm">Пока пусто</div>}
          {(tab === 'accepted' ? accepted : responses).map((r) => (
            <div key={r.id} onClick={() => navigate(`/tutor/requests/${r.request.id}`)} className="glass rounded-xl p-4 border border-white/5 cursor-pointer hover:border-emerald-500/30 transition">
              <div className="flex justify-between items-center gap-2 mb-1">
                <span className="font-bold text-white text-sm">{r.request.subject.name}</span>
                <span className={`text-xs px-2 py-1 rounded-full font-medium ${RESP_CLASS[r.status]}`}>{RESP_STATUS[r.status]}</span>
              </div>
              <div className="text-xs text-slate-400">Ставка: {r.rate} ₽/час</div>
              {r.status === 'accepted' && r.request.studentPhone && (
                <div className="mt-2 flex items-center gap-2 text-sm text-emerald-300 font-mono">
                  <Phone className="w-4 h-4" /> {r.request.studentPhone}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'stats' && (
        <div className="grid grid-cols-3 gap-3">
          <div className="glass rounded-xl p-4 border border-white/5 text-center">
            <div className="text-2xl font-bold text-white font-mono">{responses.length}</div>
            <div className="text-xs text-slate-400 mt-1">Откликов</div>
          </div>
          <div className="glass rounded-xl p-4 border border-white/5 text-center">
            <div className="text-2xl font-bold text-emerald-400 font-mono">{accepted.length}</div>
            <div className="text-xs text-slate-400 mt-1">Принято</div>
          </div>
          <div className="glass rounded-xl p-4 border border-white/5 text-center">
            <div className="text-2xl font-bold text-green-400 font-mono">{completedCount}</div>
            <div className="text-xs text-slate-400 mt-1">Завершено</div>
          </div>
        </div>
      )}

      {respondTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setRespondTarget(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Откликнуться на заявку</h3>
            <p className="text-sm text-slate-400">{respondTarget.subject.name}</p>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Ваша ставка (₽/час) *</label>
              <input type="number" min="1" value={rate} onChange={(e) => setRate(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition" />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Сообщение</label>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} placeholder="Коротко о себе" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 resize-none" />
            </div>
            {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}
            <button onClick={submitRespond} disabled={busy} className="w-full py-2.5 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-700 transition">{busy ? '…' : 'Откликнуться'}</button>
            <button onClick={() => setRespondTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
