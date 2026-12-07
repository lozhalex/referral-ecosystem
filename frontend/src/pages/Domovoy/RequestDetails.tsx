import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';
import { CheckCircle2, X, AlertCircle } from 'lucide-react';

interface ResponseMaster {
  id: number;
  phone: string;
  phoneVisible: boolean;
  experience: string | null;
  ratePerHour: number | null;
  categories: { pricePerHour: number; category: { id: number; name: string } }[];
}
interface ResponseItem {
  id: number;
  masterId: number;
  message: string | null;
  status: string;
  createdAt: string;
  master: ResponseMaster;
}
interface RequestData {
  id: number;
  address: string;
  description: string;
  priority: string;
  budget: number | null;
  status: string;
  acceptedMasterId: number | null;
  confirmDeadline: string | null;
  createdAt: string;
  category: { name: string };
  city: { name: string };
  photos: { filename: string }[];
  responses: ResponseItem[];
}

const STATUS_LABEL: Record<string, string> = {
  created: 'Ожидание откликов',
  has_responses: 'Есть отклики',
  accepted: 'Мастер выбран',
  awaiting_user_confirmation: 'Ожидает подтверждения',
  completed: 'Выполнена',
  cancelled: 'Отменена',
};
const STATUS_CLASS: Record<string, string> = {
  created: 'bg-yellow-500/20 text-yellow-400',
  has_responses: 'bg-cyan-500/20 text-cyan-300',
  accepted: 'bg-purple-500/20 text-purple-300',
  awaiting_user_confirmation: 'bg-orange-500/20 text-orange-300',
  completed: 'bg-green-500/20 text-green-400',
  cancelled: 'bg-gray-500/20 text-gray-400',
};
const PRIORITY_LABEL: Record<string, string> = { normal: 'Обычно', urgent: 'Срочно', critical: 'Критично' };
const RESPONSE_STATUS: Record<string, string> = { pending: 'Ожидает', accepted: 'Принят', rejected: 'Отклонён' };

export default function RequestDetails({ requestId, onBack }: { requestId: number; onBack: () => void }) {
  const [request, setRequest] = useState<RequestData | null>(null);
  const [viewer, setViewer] = useState<'owner' | 'master'>('owner');
  const [myResponseStatus, setMyResponseStatus] = useState<string | null>(null);
  const [ownerPhone, setOwnerPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [acceptTarget, setAcceptTarget] = useState<ResponseItem | null>(null);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [fullscreenPhoto, setFullscreenPhoto] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/housing-service/requests/${requestId}`);
      if (res.data.success) {
        setRequest(res.data.request);
        setViewer(res.data.viewer);
        setMyResponseStatus(res.data.myResponse?.status ?? null);
        setOwnerPhone(res.data.ownerPhone ?? null);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки заявки');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => { load(); }, [load]);

  const runAction = async (fn: () => Promise<{ data: { success: boolean; message?: string } }>) => {
    setActionLoading(true);
    setError('');
    try {
      const res = await fn();
      if (res.data.success) {
        await load();
      } else {
        setError(res.data.message || 'Ошибка действия');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAccept = async () => {
    if (!acceptTarget) return;
    await runAction(() => apiClient.post(`/api/housing-service/requests/${requestId}/accept-response`, { responseId: acceptTarget.id }));
    setAcceptTarget(null);
  };
  const handleConfirm = () => runAction(() => apiClient.post(`/api/housing-service/requests/${requestId}/confirm`, {}));
  const handleMasterComplete = () => runAction(() => apiClient.post(`/api/housing-service/master/requests/${requestId}/complete`, {}));
  const handleReject = async () => {
    if (rejectReason.trim().length < 5) { setError('Опишите причину (минимум 5 символов)'); return; }
    await runAction(() => apiClient.post(`/api/housing-service/requests/${requestId}/reject-master`, { reason: rejectReason.trim() }));
    setShowReject(false);
    setRejectReason('');
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!request) return (
    <div className="space-y-4 text-center py-10">
      <p className="text-red-400">{error || 'Заявка не найдена'}</p>
      <button onClick={onBack} className="px-6 py-3 bg-neon-purple text-white rounded-xl font-bold">Назад</button>
    </div>
  );

  const chosen = request.responses.find((r) => r.masterId === request.acceptedMasterId);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Заявка №{request.id}</h2>
        <span className={`ml-auto text-xs px-2 py-1 rounded-full font-medium ${STATUS_CLASS[request.status] || 'bg-gray-500/20 text-gray-400'}`}>
          {STATUS_LABEL[request.status] || request.status}
        </span>
      </div>

      {/* Информация */}
      <div className="glass rounded-xl p-4 border border-white/5 space-y-2">
        <div className="flex justify-between items-center gap-2">
          <span className="font-bold text-white">{request.category.name}</span>
          <span className={`text-xs px-2 py-1 rounded-full font-medium ${request.priority === 'normal' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-red-500/20 text-red-400'}`}>
            {PRIORITY_LABEL[request.priority] || request.priority}
          </span>
        </div>
        <div className="text-sm text-slate-400">{request.city.name}, {request.address}</div>
        <div className="text-sm text-slate-300">{request.description}</div>
        {request.budget != null && <div className="text-sm text-neon-cyan">Бюджет: {request.budget} ₽/час</div>}
        <div className="text-xs text-slate-500">Создана: {new Date(request.createdAt).toLocaleString('ru-RU')}</div>
        {request.photos.length > 0 && (
          <div className="flex gap-2 pt-1">
            {request.photos.map((p) => (
              <img
                key={p.filename}
                src={`/uploads/housing-service/${p.filename}`}
                alt=""
                onClick={() => setFullscreenPhoto(p.filename)}
                className="w-20 h-20 object-cover rounded-lg border border-white/10 cursor-pointer hover:opacity-80 transition"
              />
            ))}
          </div>
        )}
      </div>

      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}

      {/* ===== ВЛАДЕЛЕЦ ===== */}
      {viewer === 'owner' && (
        <>
          {request.status === 'created' && (
            <div className="glass rounded-xl p-4 border border-white/5 text-sm text-slate-400 text-center">
              Ожидание откликов мастеров...
            </div>
          )}

          {(request.status === 'has_responses' || request.status === 'created') && request.responses.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-white font-display">Отклики мастеров</h3>
              {request.responses.map((r) => (
                <div key={r.id} className="glass rounded-xl p-4 border border-white/5 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-semibold text-white text-sm">Мастер №{r.masterId}</span>
                    <span className="text-xs text-slate-500">{new Date(r.createdAt).toLocaleDateString('ru-RU')}</span>
                  </div>
                  <div className="text-sm text-slate-300 font-mono">{r.master.phone}</div>
                  {!r.master.phoneVisible && <div className="text-xs text-slate-500">Телефон откроется после выбора мастера</div>}
                  {r.master.experience && <div className="text-xs text-slate-400">Опыт: {r.master.experience}</div>}
                  {r.master.categories.length > 0 && (
                    <div className="text-xs text-slate-400">
                      Расценки: {r.master.categories.map((c) => `${c.category.name} — ${c.pricePerHour} ₽/ч`).join(', ')}
                    </div>
                  )}
                  {r.message && <div className="text-xs text-slate-400 italic">«{r.message}»</div>}
                  <button
                    onClick={() => setAcceptTarget(r)}
                    className="w-full py-2.5 bg-neon-purple text-white rounded-xl font-bold text-sm hover:bg-purple-600 transition"
                  >
                    Выбрать этого мастера
                  </button>
                </div>
              ))}
            </div>
          )}

          {request.status === 'accepted' && chosen && (
            <div className="glass rounded-xl p-4 border border-purple-500/30 space-y-2">
              <div className="flex items-center gap-2 text-purple-300 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" /> Вы выбрали этого мастера
              </div>
              <div className="text-sm text-slate-300 font-mono">{chosen.master.phone}</div>
              {chosen.master.phoneVisible ? (
                <a href={`tel:${chosen.master.phone}`} className="block w-full py-2.5 bg-neon-purple text-white rounded-xl font-bold text-sm text-center hover:bg-purple-600 transition">
                  Позвонить
                </a>
              ) : (
                <div className="text-xs text-slate-500">Мастер не дал согласие на показ телефона</div>
              )}
            </div>
          )}

          {request.status === 'awaiting_user_confirmation' && (
            <div className="glass rounded-xl p-4 border border-orange-500/30 space-y-3">
              <div className="flex items-start gap-2 text-orange-300 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>
                  Мастер отметил работу выполненной. Подтвердите или отклоните
                  {request.confirmDeadline ? ` до ${new Date(request.confirmDeadline).toLocaleString('ru-RU')}` : ''}.
                </span>
              </div>
              <button onClick={handleConfirm} disabled={actionLoading} className="w-full py-2.5 bg-green-600 text-white rounded-xl font-bold text-sm disabled:opacity-50 hover:bg-green-700 transition">
                Подтвердить выполнение
              </button>
              <button onClick={() => { setShowReject(true); setError(''); }} disabled={actionLoading} className="w-full py-2.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl font-medium text-sm disabled:opacity-50 hover:bg-red-500/20 transition">
                Отклонить (мастер не пришёл)
              </button>
            </div>
          )}

          {(request.status === 'completed' || request.status === 'cancelled') && (
            <div className="glass rounded-xl p-4 border border-white/5 text-center text-sm text-slate-400">
              {request.status === 'completed' ? 'Заявка выполнена.' : 'Заявка отменена.'}
            </div>
          )}
        </>
      )}

      {/* ===== МАСТЕР ===== */}
      {viewer === 'master' && (
        <div className="glass rounded-xl p-4 border border-cyan-500/30 space-y-3">
          <h3 className="text-sm font-bold text-white font-display">Ваш отклик</h3>
          <div className="text-sm text-slate-300">Статус: {RESPONSE_STATUS[myResponseStatus || 'pending'] || myResponseStatus}</div>
          {myResponseStatus === 'accepted' && (
            <>
              <div className="flex items-center gap-2 text-green-400 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" /> Заказчик выбрал вас
              </div>
              {ownerPhone && (
                <>
                  <div className="text-sm text-slate-300 font-mono">{ownerPhone}</div>
                  <a href={`tel:${ownerPhone}`} className="block w-full py-2.5 bg-neon-purple text-white rounded-xl font-bold text-sm text-center hover:bg-purple-600 transition">
                    Позвонить заказчику
                  </a>
                </>
              )}
              {request.status === 'accepted' && (
                <button onClick={handleMasterComplete} disabled={actionLoading} className="w-full py-2.5 bg-green-600 text-white rounded-xl font-bold text-sm disabled:opacity-50 hover:bg-green-700 transition">
                  Отметить выполненной
                </button>
              )}
              {request.status === 'awaiting_user_confirmation' && (
                <div className="text-xs text-orange-300">Ожидаем подтверждения заказчика (до 48ч).</div>
              )}
            </>
          )}
          {myResponseStatus === 'rejected' && <div className="text-xs text-slate-500">Заказчик выбрал другого мастера.</div>}
          {request.status === 'completed' && <div className="text-xs text-green-400">Заявка выполнена.</div>}
          {request.status === 'cancelled' && <div className="text-xs text-gray-400">Заявка отменена.</div>}
        </div>
      )}

      {/* Модалка выбора мастера */}
      {acceptTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setAcceptTarget(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Выбрать мастера №{acceptTarget.masterId}?</h3>
            <p className="text-sm text-slate-400">Остальные отклики будут отклонены. Вы сможете связаться с мастером по телефону.</p>
            <button onClick={handleAccept} disabled={actionLoading} className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl disabled:opacity-50 hover:bg-purple-600 transition">
              {actionLoading ? '…' : 'Подтвердить'}
            </button>
            <button onClick={() => setAcceptTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Модалка отклонения (спор) */}
      {showReject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setShowReject(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Отклонить работу</h3>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="Причина (минимум 5 символов). Спор уйдёт администратору."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition resize-none"
            />
            <button onClick={handleReject} disabled={actionLoading} className="w-full py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">
              {actionLoading ? '…' : 'Отправить жалобу'}
            </button>
            <button onClick={() => setShowReject(false)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}

      {/* Фото fullscreen */}
      {fullscreenPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90" onClick={() => setFullscreenPhoto(null)}>
          <button className="absolute top-4 right-4 text-white" onClick={() => setFullscreenPhoto(null)}><X className="w-8 h-8" /></button>
          <img src={`/uploads/housing-service/${fullscreenPhoto}`} alt="" className="max-w-full max-h-full object-contain" />
        </div>
      )}
    </div>
  );
}
