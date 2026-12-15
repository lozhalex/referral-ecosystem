import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { CheckCircle2 } from 'lucide-react';

interface Subject { id: number; name: string; parentId: number | null; children: Subject[] }

const GRADES = [
  ...Array.from({ length: 11 }, (_, i) => ({ value: i + 1, label: `${i + 1} класс` })),
  { value: 12, label: 'Студент' },
  { value: 13, label: 'Взрослый' },
];
const GOALS = ['ЕГЭ / ОГЭ', 'Школьная программа', 'Олимпиады', 'Другое'];
const ACTIVE = ['created', 'in_contact', 'awaiting_confirmation'];

export default function CreateRequest({ onBack }: { onBack: () => void }) {
  const [searchParams] = useSearchParams();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState<number | ''>('');
  const [grade, setGrade] = useState<number | ''>('');
  const [goal, setGoal] = useState('');
  const [format, setFormat] = useState('online');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('');
  const [activeCount, setActiveCount] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    apiClient.get('/api/tutor/subjects').then((res) => {
      if (res.data.success) {
        setSubjects(res.data.subjects || []);
        // Предзаполнение предмета из ?subject=ID (клик по карточке предмета)
        const pre = Number(searchParams.get('subject'));
        if (pre) setSubjectId(pre);
      }
    }).catch(() => {});
    apiClient.get('/api/tutor/requests').then((res) => {
      if (res.data.success) setActiveCount((res.data.requests || []).filter((r: { status: string }) => ACTIVE.includes(r.status)).length);
    }).catch(() => {});
  }, [searchParams]);

  const subjectOptions = subjects.flatMap((s) => [
    { id: s.id, name: s.name },
    ...(s.children || []).map((c) => ({ id: c.id, name: `— ${c.name}` })),
  ]);

  const handleSubmit = async () => {
    setError('');
    if (!subjectId) return setError('Выберите предмет');
    if (!description.trim()) return setError('Опишите запрос');
    const b = Number(budget);
    if (!budget.trim() || Number.isNaN(b) || b < 100) return setError('Бюджет должен быть не менее 100 ₽/час');
    if (format === 'offline' && !address.trim()) return setError('Для офлайн-формата укажите адрес');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/api/tutor/requests', {
        subjectId: Number(subjectId),
        grade: grade !== '' ? Number(grade) : null,
        goal: goal || null,
        format,
        address: format === 'offline' ? address.trim() : null,
        description: description.trim(),
        budget: b,
      });
      if (res.data.success) setSuccess(true);
      else setError(res.data.message || 'Ошибка создания заявки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
        <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4 text-center">
          <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-400" />
          <h3 className="text-lg font-bold text-white font-display">Заявка создана</h3>
          <p className="text-sm text-slate-400">Репетиторы увидят вашу заявку и смогут откликнуться</p>
          <button onClick={onBack} className="w-full py-2.5 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition">К моим заявкам</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Найти репетитора</h2>
      </div>

      <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-sm text-emerald-300">
        У вас {activeCount} из 3 активных заявок
      </div>

      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Предмет *</label>
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value ? Number(e.target.value) : '')} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition">
          <option value="" className="bg-dark-900">Выберите предмет</option>
          {subjectOptions.map((s) => <option key={s.id} value={s.id} className="bg-dark-900">{s.name}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Класс / уровень</label>
          <select value={grade} onChange={(e) => setGrade(e.target.value ? Number(e.target.value) : '')} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition">
            <option value="" className="bg-dark-900">Не указан</option>
            {GRADES.map((g) => <option key={g.value} value={g.value} className="bg-dark-900">{g.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Цель</label>
          <select value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition">
            <option value="" className="bg-dark-900">Не указана</option>
            {GOALS.map((g) => <option key={g} value={g} className="bg-dark-900">{g}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Формат *</label>
        <div className="grid grid-cols-2 gap-3">
          {['online', 'offline'].map((f) => (
            <button key={f} onClick={() => setFormat(f)} className={`py-2.5 rounded-lg font-medium text-sm transition ${format === f ? 'bg-emerald-600 text-white' : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'}`}>
              {f === 'online' ? 'Онлайн' : 'Офлайн'}
            </button>
          ))}
        </div>
      </div>

      {format === 'offline' && (
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Адрес *</label>
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Город, район, адрес" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition" />
        </div>
      )}

      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Описание * <span className="text-slate-600">(до 1000 символов)</span></label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 1000))} rows={4} placeholder="Что нужно подтянуть, какие темы, пожелания" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition resize-none" />
        <div className="text-xs text-slate-600 mt-1 text-right">{description.length}/1000</div>
      </div>

      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Бюджет (₽/час) *</label>
        <input type="number" min="100" step="50" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="100" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition" />
        <div className="text-xs text-slate-600 mt-1">Минимум 100 ₽</div>
      </div>

      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}

      <button onClick={handleSubmit} disabled={submitting} className="w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-700 transition mt-4">
        {submitting ? 'Отправка…' : 'Создать заявку'}
      </button>
    </div>
  );
}
