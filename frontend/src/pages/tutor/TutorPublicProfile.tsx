import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GraduationCap, MessageCircle, BookOpen, Award } from 'lucide-react';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';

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
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [tutor, setTutor] = useState<Tutor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  // Предмет: из ?subject=ID (переход со страницы предмета) или первый предмет репетитора
  const subjectParam = Number(searchParams.get('subject')) || null;
  const contactSubject = tutor
    ? (tutor.subjects.find((s) => s.subjectId === subjectParam) || tutor.subjects[0] || null)
    : null;

  const openContact = () => {
    const name = contactSubject?.name || 'вашему предмету';
    setMessageText(`Здравствуйте! Меня интересуют занятия по ${name}. Подскажите, есть ли свободное время?`);
    setSendError('');
    setContactOpen(true);
  };

  const sendMessage = async () => {
    setSendError('');
    setSending(true);
    try {
      const res = await apiClient.post(`/api/tutor/${userId}/messages`, {
        text: messageText.trim(),
        subjectId: contactSubject?.subjectId ?? null,
      });
      if (res.data.success) {
        setContactOpen(false);
        toast.success('Сообщение отправлено. Репетитор получит уведомление и ответит в чате.');
      } else setSendError(res.data.message || 'Ошибка отправки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setSendError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setSending(false); }
  };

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
        onClick={openContact}
        className="w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-2"
      >
        <MessageCircle className="w-5 h-5" /> Связаться с репетитором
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
        Телефон репетитора остаётся скрытым. Для связи используйте сообщения или создайте заявку на главной модуля.
      </p>

      {/* Модалка «Написать репетитору» */}
      {contactOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setContactOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-emerald-400" /> Написать репетитору
            </h3>
            {contactSubject && (
              <div className="text-xs text-slate-500">Предмет: <span className="text-emerald-300">{contactSubject.name}</span></div>
            )}
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value.slice(0, 500))}
              rows={5}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition text-sm resize-none"
              autoFocus
            />
            <div className="text-xs text-slate-600 text-right">{messageText.length}/500</div>
            {sendError && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{sendError}</div>}
            <div className="flex gap-2">
              <button
                onClick={sendMessage}
                disabled={sending || messageText.trim().length < 10}
                className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-700 transition"
              >
                {sending ? 'Отправка…' : 'Отправить'}
              </button>
              <button onClick={() => setContactOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
