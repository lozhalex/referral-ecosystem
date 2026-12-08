import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { Plus, ScrollText } from 'lucide-react';

interface Req {
  id: number;
  status: string;
  grade: number | null;
  createdAt: string;
  subject: { name: string };
  _count: { responses: number };
}

const STATUS_LABEL: Record<string, string> = {
  created: 'Ожидает откликов',
  in_contact: 'В контакте',
  awaiting_confirmation: 'Ожидает подтверждения',
  completed: 'Завершена',
  cancelled: 'Отменена',
  disputed: 'Спор',
};
const STATUS_CLASS: Record<string, string> = {
  created: 'bg-yellow-500/20 text-yellow-400',
  in_contact: 'bg-emerald-500/20 text-emerald-300',
  awaiting_confirmation: 'bg-orange-500/20 text-orange-300',
  completed: 'bg-green-500/20 text-green-400',
  cancelled: 'bg-gray-500/20 text-gray-400',
  disputed: 'bg-red-500/20 text-red-400',
};
const ACTIVE = ['created', 'in_contact', 'awaiting_confirmation'];
const gradeLabel = (g: number | null) => g == null ? '' : g === 12 ? 'Студент' : g === 13 ? 'Взрослый' : `${g} класс`;

export default function MyRequests() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<Req[]>([]);
  const [tab, setTab] = useState<'active' | 'done' | 'all'>('active');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get('/api/tutor/requests')
      .then((res) => { if (res.data.success) setRequests(res.data.requests || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = requests.filter((r) =>
    tab === 'active' ? ACTIVE.includes(r.status) : tab === 'done' ? !ACTIVE.includes(r.status) : true
  );

  return (
    <div className="space-y-4 pb-20">
      <h2 className="text-lg font-bold text-white font-display">Мои заявки</h2>

      <div className="flex gap-2">
        {([['active', 'Активные'], ['done', 'Завершённые'], ['all', 'Все']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-4 py-2 rounded-lg text-sm font-medium transition ${tab === id ? 'bg-emerald-600 text-white' : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'}`}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-slate-400 py-8">Загрузка...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-slate-500 py-10 text-sm">
          <ScrollText className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          Заявок пока нет
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <div key={r.id} onClick={() => navigate(`/tutor/requests/${r.id}`)} className="glass rounded-xl p-4 border border-white/5 cursor-pointer hover:border-emerald-500/30 transition">
              <div className="flex justify-between items-center gap-2 mb-1">
                <span className="font-bold text-white text-sm">{r.subject.name}{r.grade != null && <span className="text-slate-400 font-normal"> · {gradeLabel(r.grade)}</span>}</span>
                <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_CLASS[r.status] || 'bg-gray-500/20 text-gray-400'}`}>{STATUS_LABEL[r.status] || r.status}</span>
              </div>
              <div className="text-xs text-slate-400">{new Date(r.createdAt).toLocaleDateString('ru-RU')} · откликов: {r._count.responses}</div>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={() => navigate('/tutor/create')}
        className="fixed bottom-24 right-4 z-40 w-14 h-14 bg-emerald-600 text-white rounded-full shadow-lg shadow-emerald-500/30 flex items-center justify-center hover:bg-emerald-700 transition"
        title="Найти репетитора"
      >
        <Plus className="w-7 h-7" />
      </button>
    </div>
  );
}
