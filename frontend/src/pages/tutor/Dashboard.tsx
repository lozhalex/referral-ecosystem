import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { BookOpen, ChevronDown, GraduationCap, Search } from 'lucide-react';
import TryAlso from './TryAlso';

interface Subject {
  id: number;
  name: string;
  parentId: number | null;
  children: Subject[];
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSubjects();
  }, []);

  const loadSubjects = async () => {
    try {
      const res = await apiClient.get('/api/tutor/subjects');
      if (res.data.success) {
        const roots: Subject[] = res.data.subjects || [];
        setSubjects(roots);
        const all = [...roots, ...roots.flatMap((r) => r.children || [])];
        const entries = await Promise.all(all.map(async (s) => {
          try {
            const c = await apiClient.get(`/api/tutor/subjects/${s.id}/tutors-count`);
            return [s.id, c.data.count || 0] as [number, number];
          } catch {
            return [s.id, 0] as [number, number];
          }
        }));
        setCounts(Object.fromEntries(entries));
      }
    } catch (err) {
      console.error('Ошибка загрузки предметов:', err);
    } finally {
      setLoading(false);
    }
  };

  const subjectCard = (s: Subject, isChild = false) => (
    <div key={s.id} className={isChild ? 'bg-white/5 border border-white/10 rounded-lg p-3' : 'glass rounded-xl border border-white/5 overflow-hidden'}>
      <button
        onClick={() => !isChild && setExpanded((e) => (e === s.id ? null : s.id))}
        className={`w-full flex items-center justify-between gap-2 text-left ${isChild ? '' : 'p-4'}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <BookOpen className={`flex-shrink-0 ${isChild ? 'w-4 h-4 text-emerald-400/70' : 'w-5 h-5 text-emerald-400'}`} />
          <span className={`font-semibold text-white truncate ${isChild ? 'text-sm' : ''}`}>{s.name}</span>
        </span>
        <span className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xs text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full">{counts[s.id] ?? 0} реп.</span>
          {!isChild && (s.children?.length > 0) && (
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${expanded === s.id ? 'rotate-180' : ''}`} />
          )}
        </span>
      </button>
      {!isChild && expanded === s.id && s.children?.length > 0 && (
        <div className="px-4 pb-4 space-y-2">
          {s.children.map((c) => subjectCard(c, true))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="text-center pt-2">
        <div className="w-14 h-14 mx-auto bg-emerald-500/10 rounded-2xl flex items-center justify-center mb-3">
          <GraduationCap className="w-8 h-8 text-emerald-400" />
        </div>
        <h2 className="text-2xl font-bold text-white font-display">Найдите репетитора или станьте им</h2>
        <p className="text-slate-400 text-sm mt-1">Проверенные педагоги, прозрачные цены</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => navigate('/tutor/create')}
          className="py-4 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-2"
        >
          <Search className="w-5 h-5" /> Найти репетитора
        </button>
        <button
          onClick={() => navigate('/tutor/profile')}
          className="py-4 bg-white/5 border border-emerald-500/30 text-emerald-300 font-bold rounded-xl hover:bg-emerald-500/10 transition flex items-center justify-center gap-2"
        >
          <GraduationCap className="w-5 h-5" /> Стать репетитором
        </button>
      </div>

      <div>
        <h3 className="text-sm font-bold text-white font-display mb-3">Предметы</h3>
        {loading ? (
          <div className="text-center text-slate-400 py-6">Загрузка...</div>
        ) : subjects.length === 0 ? (
          <div className="text-center text-slate-500 py-6 text-sm">Предметы пока не добавлены</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {subjects.map((s) => subjectCard(s))}
          </div>
        )}
      </div>

      <button
        onClick={() => navigate('/tutor/profile')}
        className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-emerald-500/25 transition flex items-center justify-center gap-2"
      >
        <GraduationCap className="w-5 h-5" />
        Хочу быть репетитором в проекте Бумеранг
      </button>

      <TryAlso />
    </div>
  );
}
