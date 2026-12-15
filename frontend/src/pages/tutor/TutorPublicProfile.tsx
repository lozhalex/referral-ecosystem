import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Search, BookOpen, Award } from 'lucide-react';
import { apiClient } from '../../api/client';

interface Tutor {
  id: number;
  userId: number;
  phone: string;
  education: string | null;
  experience: string | null;
  about: string | null;
  formatOnline: boolean;
  formatOffline: boolean;
  subjects: { subjectId: number; name: string; ratePerHour: number }[];
}

export default function TutorPublicProfile({ userId, onBack }: { userId: number; onBack: () => void }) {
  const navigate = useNavigate();
  const [tutor, setTutor] = useState<Tutor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get(`/api/tutor/tutors/${userId}`)
      .then((res) => {
        if (res.data.success) setTutor(res.data.tutor);
        else setError(res.data.message || 'Репетитор не найден');
      })
      .catch((err) => {
        const e = err as { response?: { data?: { message?: string } } };
        setError(e.response?.data?.message || 'Не удалось загрузить профиль');
      })
      .finally(() => setLoading(false));
  }, [userId]);

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!tutor) {
    return (
      <div className="space-y-4">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">{error || 'Репетитор не найден'}</div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>

      <div className="glass rounded-xl p-6 border border-white/5 text-center">
        <div className="w-20 h-20 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-3 border border-emerald-500/30">
          <GraduationCap className="w-8 h-8 text-emerald-400" />
        </div>
        <h2 className="text-xl font-bold text-white">Репетитор {tutor.phone}</h2>
        <span className="inline-block mt-2 text-xs px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-medium">
          ✓ Проверенный репетитор
        </span>
      </div>

      <button
        onClick={() => navigate(`/tutor/create?subject=${tutor.subjects[0]?.subjectId ?? ''}`)}
        className="w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-2"
      >
        <Search className="w-5 h-5" /> Создать заявку
      </button>

      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-emerald-400" /> Предметы и ставки
        </h3>
        <div className="space-y-2">
          {tutor.subjects.map((s) => (
            <div key={s.subjectId} className="flex items-center justify-between text-sm">
              <span className="text-slate-300">{s.name}</span>
              <span className="text-emerald-300 font-mono">{s.ratePerHour} ₽/ч</span>
            </div>
          ))}
        </div>
      </div>

      <div className="glass rounded-xl p-5 border border-white/5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Award className="w-4 h-4 text-emerald-400" /> О репетиторе
        </h3>
        <div className="text-sm text-slate-300">
          <span className="text-slate-500">Форматы:</span>{' '}
          {[tutor.formatOnline && 'Онлайн', tutor.formatOffline && 'Офлайн'].filter(Boolean).join(', ') || '—'}
        </div>
        {tutor.education && (
          <div>
            <div className="text-xs text-slate-500 mb-0.5">Образование</div>
            <p className="text-sm text-slate-300 whitespace-pre-wrap">{tutor.education}</p>
          </div>
        )}
        {tutor.experience && (
          <div>
            <div className="text-xs text-slate-500 mb-0.5">Опыт</div>
            <p className="text-sm text-slate-300 whitespace-pre-wrap">{tutor.experience}</p>
          </div>
        )}
        {tutor.about && (
          <div>
            <div className="text-xs text-slate-500 mb-0.5">О себе</div>
            <p className="text-sm text-slate-300 whitespace-pre-wrap">{tutor.about}</p>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-500 text-center">
        Телефон репетитора откроется после принятия отклика на вашу заявку.
      </p>
    </div>
  );
}
