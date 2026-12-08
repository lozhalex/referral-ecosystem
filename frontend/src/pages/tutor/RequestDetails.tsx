import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';
import { CheckCircle2, AlertCircle, Phone } from 'lucide-react';

interface Resp {
  id: number;
  tutorId: number;
  message: string | null;
  rate: number;
  status: string;
  createdAt: string;
  tutor: { id: number; phone: string; phoneVisible: boolean; education: string | null; experience: string | null; about: string | null };
}
interface Req {
  id: number;
  status: string;
  grade: number | null;
  goal: string | null;
  format: string;
  address: string | null;
  description: string;
  budget: number;
  completedAt: string | null;
  createdAt: string;
  subject: { name: string };
  responses: Resp[];
}

const STATUS_LABEL: Record<string, string> = {
  created: 'Ожидает откликов', in_contact: 'В контакте', awaiting_confirmation: 'Ожидает подтверждения',
  completed: 'Завершена', cancelled: 'Отменена', disputed: 'Спор',
};
const RESP_STATUS: Record<string, string> = { pending: 'Ожидает', accepted: 'Принят', rejected: 'Отклонён' };
const gradeLabel = (g: number | null) => g == null ? '—' : g === 12 ? 'Студент' : g === 13 ? 'Взрослый' : `${g} класс`;

export default function RequestDetails({ requestId, onBack }: { requestId: number; onBack: () => void }) {
  const [request, setRequest] = useState<Req | null>(null);
  const [viewer, setViewer] = useState<'student' | 'tutor'>('student');
  const [myResponseStatus, setMyResponseStatus] = useState<string | null>(null);
  const [ownerPhone, setOwnerPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDispute, setShowDispute] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/tutor/requests/${requestId}`);
      if (res.data.success) {
        setRequest(res.data.request);
        setViewer(res.data.viewer);
        setMyResponseStatus(res.data.myResponse?.status ?? null);
        setOwnerPhone(res.data.ownerPhone ?? null);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<{ data: { success: boolean; message?: string } }>) => {
    setBusy(true); setError('');
    try {
      const res = await fn();
      if (res.data.success) await load();
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  const accept = (id: number) => act(() => apiClient.post(`/api/tutor/responses/${id}/accept`, {}));
  const reject = (id: number) => act(() => apiClient.post(`/api/tutor/responses/${id}/reject`, {}));
  const confirm = () => act(() => apiClient.post(`/api/tutor/requests/${requestId}/confirm`, {}));
  const complete = () => act(() => apiClient.post(`/api/tutor/requests/${requestId}/complete`, {}));
  const dispute = async () => {
    if (reason.trim().length < 5) return setError('Опишите причину (минимум 5 символов)');
    await act(() => apiClient.post(`/api/tutor/requests/${requestId}/dispute`, { reason: reason.trim() }));
    setShowDispute(false); setReason('');
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!request) return (
    <div className="space-y-4 text-center py-10">
      <p className="text-red-400">{error || 'Заявка не найдена'}</p>
      <button onClick={onBack} className="px-6 py-3 bg-emerald-600 text-white rounded-xl font-bold">Назад</button>
    </div>
  );

  const accepted = request.responses.find((r) => r.status === 'accepted');
  const deadline = request.completedAt ? new Date(new Date(request.completedAt).getTime() + 48 * 3600000) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Заявка №{request.id}</h2>
        <span className="ml-auto text-xs px-2 py-1 rounded-full font-medium bg-emerald-500/20 text-emerald-300">{STATUS_LABEL[request.status] || request.status}</span>
      </div>

      <div className="glass rounded-xl p-4 border border-white/5 space-y-2">
        <div className="font-bold text-white">{request.subject.name} · {gradeLabel(request.grade)}</div>
        {request.goal && <div className="text-sm text-slate-400">Цель: {request.goal}</div>}
        <div className="text-sm text-slate-400">Формат: {request.format === 'online' ? 'Онлайн' : 'Офлайн'}{request.address ? ` · ${request.address}` : ''}</div>
        <div className="text-sm text-slate-300">{request.description}</div>
        <div className="text-sm text-emerald-300">Бюджет: {request.budget} ₽/час</div>
        <div className="text-xs text-slate-500">Создана: {new Date(request.createdAt).toLocaleString('ru-RU')}</div>
      </div>

      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}

      {/* УЧЕНИК */}
      {viewer === 'student' && (
        <>
          {request.status === 'created' && request.responses.length === 0 && (
            <div className="glass rounded-xl p-4 border border-white/5 text-sm text-slate-400 text-center">Ожидание откликов репетиторов...</div>
          )}
          {request.status === 'created' && request.responses.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-white font-display">Отклики репетиторов</h3>
              {request.responses.map((r) => (
                <div key={r.id} className="glass rounded-xl p-4 border border-white/5 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-semibold text-white text-sm">Репетитор №{r.tutorId}</span>
                    <span className="text-xs text-emerald-300">{r.rate} ₽/час</span>
                  </div>
                  <div className="text-sm text-slate-300 font-mono">{r.tutor.phone}</div>
                  {!r.tutor.phoneVisible && <div className="text-xs text-slate-500">Телефон откроется после принятия отклика</div>}
                  {r.tutor.experience && <div className="text-xs text-slate-400">Опыт: {r.tutor.experience}</div>}
                  {r.tutor.education && <div className="text-xs text-slate-400">Образование: {r.tutor.education}</div>}
                  {r.message && <div className="text-xs text-slate-400 italic">«{r.message}»</div>}
                  <div className="flex gap-2">
                    <button onClick={() => accept(r.id)} disabled={busy} className="flex-1 py-2 bg-emerald-600 text-white rounded-lg font-bold text-sm disabled:opacity-50 hover:bg-emerald-700 transition">Принять</button>
                    <button onClick={() => reject(r.id)} disabled={busy} className="flex-1 py-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-sm disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {accepted && ['in_contact', 'awaiting_confirmation', 'completed'].includes(request.status) && (
            <div className="glass rounded-xl p-4 border border-emerald-500/30 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm"><CheckCircle2 className="w-4 h-4" /> Вы выбрали репетитора</div>
              {accepted.tutor.phoneVisible ? (
                <>
                  <div className="text-sm text-slate-300 font-mono">{accepted.tutor.phone}</div>
                  <a href={`tel:${accepted.tutor.phone}`} className="block w-full py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-sm text-center hover:bg-emerald-700 transition"><Phone className="w-4 h-4 inline mr-1" />Позвонить</a>
                </>
              ) : <div className="text-xs text-slate-500">Репетитор не дал согласие на показ телефона</div>}
            </div>
          )}
          {request.status === 'awaiting_confirmation' && (
            <div className="glass rounded-xl p-4 border border-orange-500/30 space-y-3">
              <div className="flex items-start gap-2 text-orange-300 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>Репетитор отметил работу завершённой. Подтвердите или отклоните{deadline ? ` до ${deadline.toLocaleString('ru-RU')}` : ''} (48ч).</span>
              </div>
              <button onClick={confirm} disabled={busy} className="w-full py-2.5 bg-green-600 text-white rounded-xl font-bold text-sm disabled:opacity-50 hover:bg-green-700 transition">Подтвердить</button>
              <button onClick={() => { setShowDispute(true); setError(''); }} disabled={busy} className="w-full py-2.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl font-medium text-sm disabled:opacity-50 hover:bg-red-500/20 transition">Отклонить (спор)</button>
            </div>
          )}
          {(request.status === 'completed' || request.status === 'cancelled' || request.status === 'disputed') && (
            <div className="glass rounded-xl p-4 border border-white/5 text-center text-sm text-slate-400">
              {request.status === 'completed' ? 'Заявка завершена.' : request.status === 'disputed' ? 'По заявке открыт спор.' : 'Заявка отменена.'}
            </div>
          )}
        </>
      )}

      {/* РЕПЕТИТОР */}
      {viewer === 'tutor' && (
        <div className="glass rounded-xl p-4 border border-emerald-500/30 space-y-3">
          <h3 className="text-sm font-bold text-white font-display">Ваш отклик</h3>
          <div className="text-sm text-slate-300">Статус: {RESP_STATUS[myResponseStatus || 'pending'] || myResponseStatus}</div>
          {myResponseStatus === 'accepted' && (
            <>
              <div className="flex items-center gap-2 text-green-400 font-bold text-sm"><CheckCircle2 className="w-4 h-4" /> Ученик выбрал вас</div>
              {ownerPhone && (
                <>
                  <div className="text-sm text-slate-300 font-mono">{ownerPhone}</div>
                  <a href={`tel:${ownerPhone}`} className="block w-full py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-sm text-center hover:bg-emerald-700 transition"><Phone className="w-4 h-4 inline mr-1" />Позвонить ученику</a>
                </>
              )}
              {request.status === 'in_contact' && (
                <button onClick={complete} disabled={busy} className="w-full py-2.5 bg-green-600 text-white rounded-xl font-bold text-sm disabled:opacity-50 hover:bg-green-700 transition">Завершить работу</button>
              )}
              {request.status === 'awaiting_confirmation' && <div className="text-xs text-orange-300">Ожидаем подтверждения ученика (до 48ч).</div>}
            </>
          )}
          {myResponseStatus === 'rejected' && <div className="text-xs text-slate-500">Ученик выбрал другого репетитора.</div>}
          {request.status === 'completed' && <div className="text-xs text-green-400">Заявка завершена.</div>}
        </div>
      )}

      {showDispute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setShowDispute(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Отклонить работу (спор)</h3>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Причина (минимум 5 символов). Спор уйдёт администратору." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 resize-none" />
            <button onClick={dispute} disabled={busy} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Отправить жалобу</button>
            <button onClick={() => setShowDispute(false)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
