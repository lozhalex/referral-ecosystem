import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Search, BookOpen } from 'lucide-react';
import { apiClient } from '../../api/client';

interface Tutor {
  id: number;
  userId: number;
  phone: string;
  education: string | null;
  experience: string | null;
  subjects: { subjectId: number; name: string; ratePerHour: number }[];
}

interface Subject { id: number; name: string; parentId: number | null; children: Subject[] }

export default function SubjectTutors({ subjectId, onBack }: { subjectId: number; onBack: () => void }) {
  const navigate = useNavigate();
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [subjectName, setSubjectName] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [t, s] = await Promise.all([
          apiClient.get(`/api/tutor/tutors?subject=${subjectId}`),
          apiClient.get('/api/tutor/subjects'),
        ]);
        if (t.data.success) setTutors(t.data.tutors || []);
        if (s.data.success) {
          const all: Subject[] = [...(s.data.subjects || []), ...(s.data.subjects || []).flatMap((r: Subject) => r.children || [])];
          setSubjectName(all.find((x) => x.id === subjectId)?.name || '');
        }
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    load();
  }, [subjectId]);

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-emerald-400" /> Репетиторы: {subjectName || `предмет #${subjectId}`}
        </h2>
      </div>

      <button
        onClick={() => navigate(`/tutor/create?subject=${subjectId}`)}
        className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-2"
      >
        <Search className="w-4 h-4" /> Создать заявку по предмету
      </button>

      {tutors.length === 0 ? (
        <div className="glass rounded-xl p-8 border border-white/5 text-center space-y-2">
          <GraduationCap className="w-10 h-10 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-400">По этому предмету пока нет одобренных репетиторов.</p>
          <p className="text-xs text-slate-500">Создайте заявку — репетиторы смогут откликнуться.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tutors.map((t) => {
            const subj = t.subjects.find((s) => s.subjectId === subjectId);
            return (
              <button
                key={t.id}
                onClick={() => navigate(`/tutor/tutor/${t.userId}?subject=${subjectId}`)}
                className="w-full glass rounded-xl border border-white/5 p-4 text-left hover:border-emerald-500/30 transition space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-white">
                    <GraduationCap className="w-4 h-4 text-emerald-400" /> Репетитор {t.phone}
                  </span>
                  {subj && <span className="text-xs text-emerald-300 font-mono shrink-0">{subj.ratePerHour} ₽/ч</span>}
                </div>
                <div className="text-xs text-slate-400">
                  Предметы: {t.subjects.map((s) => s.name).join(', ')}
                </div>
                {t.experience && <div className="text-xs text-slate-500">Опыт: {t.experience}</div>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
