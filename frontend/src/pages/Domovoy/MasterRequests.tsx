import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { Wrench, CheckCircle2 } from 'lucide-react';

interface MasterRequest {
  id: number;
  address: string;
  description: string;
  priority: string;
  budget: number | null;
  createdAt: string;
  responded: boolean;
  isMyCategory: boolean;
  category: { name: string };
  photos: { filename: string }[];
  _count: { responses: number };
}

const PRIORITY_LABEL: Record<string, string> = { normal: 'Обычно', urgent: 'Срочно', critical: 'Критично' };
const priorityClass = (p: string) =>
  p === 'urgent' || p === 'critical' ? 'bg-red-500/20 text-red-400' : 'bg-yellow-500/20 text-yellow-400';
const district = (address: string) => address.split(',')[0];
const timeAgo = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });

export default function MasterRequests({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<MasterRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [isMaster, setIsMaster] = useState(true);
  const [showOthers, setShowOthers] = useState(false);
  const [respondTarget, setRespondTarget] = useState<MasterRequest | null>(null);
  const [responding, setResponding] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    checkMaster();
    loadRequests();
  }, []);

  const checkMaster = async () => {
    try {
      const res = await apiClient.get('/api/auth/me');
      const profile = res.data.user?.housingMasterProfile;
      setIsMaster(!!profile && profile.status === 'approved');
    } catch {
      setIsMaster(false);
    }
  };

  const loadRequests = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/api/housing-service/master/requests');
      if (res.data.success) setRequests(res.data.requests || []);
    } catch (err) {
      const e = err as { response?: { status?: number } };
      if (e.response?.status === 403) setIsMaster(false);
    } finally {
      setLoading(false);
    }
  };

  const handleRespond = async () => {
    if (!respondTarget) return;
    setResponding(true);
    setError('');
    try {
      const res = await apiClient.post(`/api/housing-service/master/requests/${respondTarget.id}/respond`, {});
      if (res.data.success) {
        setToast('Отклик отправлен');
        setRespondTarget(null);
        await loadRequests();
        setTimeout(() => setToast(''), 3000);
      } else {
        setError(res.data.message || 'Ошибка отклика');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setResponding(false);
    }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  if (!isMaster) {
    return (
      <div className="space-y-4 text-center py-10">
        <p className="text-slate-400">Раздел доступен только одобренным мастерам.</p>
        <button onClick={onBack} className="px-6 py-3 bg-neon-purple text-white rounded-xl font-bold hover:bg-purple-600 transition">На главную</button>
      </div>
    );
  }

  const mine = requests.filter((r) => r.isMyCategory);
  const others = requests.filter((r) => !r.isMyCategory);

  const renderCard = (r: MasterRequest) => (
    <div
      key={r.id}
      className="glass rounded-xl p-4 border border-white/5 hover:border-purple-500/30 transition"
    >
      <div onClick={() => navigate(`/domovoy/requests/${r.id}`)} className="cursor-pointer">
        <div className="flex justify-between items-center gap-2 mb-2">
          <span className="font-bold text-white text-sm flex items-center gap-2">
            {r.category.name}
            {r.isMyCategory && <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300">Ваша категория</span>}
          </span>
          <span className={`text-xs px-2 py-1 rounded-full font-medium ${priorityClass(r.priority)}`}>{PRIORITY_LABEL[r.priority] || r.priority}</span>
        </div>
        <div className="text-xs text-slate-400 mb-1">{district(r.address)} · {timeAgo(r.createdAt)} · откликов: {r._count.responses}</div>
        <div className="text-sm text-slate-300 line-clamp-2 mb-2">{r.description}</div>
        {r.budget != null && <div className="text-xs text-neon-cyan mb-2">Бюджет: {r.budget} ₽/час</div>}
        {r.photos.length > 0 && (
          <div className="flex gap-2 mb-2">
            {r.photos.slice(0, 3).map((p) => (
              <img key={p.filename} src={`/uploads/housing-service/${p.filename}`} alt="" className="w-14 h-14 object-cover rounded-lg border border-white/10" />
            ))}
          </div>
        )}
      </div>
      {r.responded ? (
        <button disabled className="w-full py-2.5 bg-green-500/10 border border-green-500/30 text-green-400 rounded-xl font-medium text-sm flex items-center justify-center gap-2 cursor-default">
          <CheckCircle2 className="w-4 h-4" /> Вы откликнулись
        </button>
      ) : (
        <button
          onClick={() => { setRespondTarget(r); setError(''); }}
          className="w-full py-2.5 bg-neon-purple text-white rounded-xl font-bold text-sm hover:bg-purple-600 transition"
        >
          Откликнуться
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Доступные заявки</h2>
      </div>

      <button
        onClick={() => navigate('/domovoy/master-apply')}
        className="w-full py-2.5 bg-white/5 border border-white/10 text-slate-300 rounded-xl text-sm hover:bg-white/10 transition flex items-center justify-center gap-2"
      >
        <Wrench className="w-4 h-4" /> Редактировать профиль мастера
      </button>

      {toast && <div className="bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg p-3 text-sm">{toast}</div>}

      {requests.length === 0 ? (
        <div className="text-center text-slate-500 py-10 text-sm">
          Пока нет заявок в вашем городе. Мы уведомим, когда появятся.
        </div>
      ) : (
        <>
          <div className="space-y-3">{mine.map(renderCard)}</div>
          {others.length > 0 && (
            <div>
              <button onClick={() => setShowOthers((v) => !v)} className="text-sm text-neon-cyan hover:underline mb-3">
                {showOthers ? 'Скрыть другие категории' : `Показать другие категории (${others.length})`}
              </button>
              {showOthers && <div className="space-y-3">{others.map(renderCard)}</div>}
            </div>
          )}
        </>
      )}

      {/* Модалка подтверждения отклика */}
      {respondTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setRespondTarget(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Откликнуться на заявку?</h3>
            <p className="text-sm text-slate-400">
              Если пользователь выберет Вас, он увидит Ваш номер телефона и сможет связаться напрямую
            </p>
            {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}
            <button
              onClick={handleRespond}
              disabled={responding}
              className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl disabled:opacity-50 hover:bg-purple-600 transition"
            >
              {responding ? 'Отправка…' : 'Подтвердить'}
            </button>
            <button onClick={() => setRespondTarget(null)} className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}
