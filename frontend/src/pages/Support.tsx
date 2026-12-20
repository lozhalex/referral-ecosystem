import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import {
  Headset, ArrowLeft, Send, Clock, CheckCircle2, MessageSquare 
} from 'lucide-react';

interface Ticket {
  id: number;
  subject: string;
  message: string;
  status: string;
  adminReply: string | null;
  createdAt: string;
}

const SUBJECTS = [
  { value: 'rcb_registration', label: 'Заявка на регистрацию в РЦБ' },
  { value: 'smart_payment', label: 'Подтверждение оплаты СМАРТ' },
  { value: 'rcb_link_change', label: 'Изменение реферальной ссылки РЦБ' },
  { value: 'tech', label: 'Техническая проблема' },
  { value: 'projects_complaint', label: 'Жалоба на проект' },
  { value: 'projects_suggestion', label: 'Пожелание по модулю Совместные проекты' },
  { value: 'tutor_subject_request', label: 'Запрос на добавление предмета репетиторов' },
  { value: 'other', label: 'Другое' }
];

export default function Support() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ subject: 'other', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    loadTickets();
  }, []);

  // Предзаполнение из query-параметров: ?subject=...&module=...&text=...
  useEffect(() => {
    const subjectParam = searchParams.get('subject');
    const moduleParam = searchParams.get('module');
    const textParam = searchParams.get('text');
    if (subjectParam && SUBJECTS.some((s) => s.value === subjectParam)) {
      setFormData((prev) => ({ ...prev, subject: subjectParam }));
      setShowForm(true);
    }
    if (textParam) {
      setFormData((prev) => ({ ...prev, message: `${textParam}${prev.message}` }));
      setShowForm(true);
    }
    if (moduleParam) {
      setFormData((prev) => ({ ...prev, message: `Модуль: ${moduleParam}\n\n${prev.message}` }));
      setShowForm(true);
    }
  }, [searchParams]);

  const loadTickets = async () => {
    try {
      const res = await apiClient.get('/api/support/tickets');
      if (res.data.success) setTickets(res.data.tickets);
    } catch (err) {
      setError('Не удалось загрузить обращения');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/api/support/ticket', formData);
      if (res.data.success) {
        setSuccess('✅ Обращение отправлено! Мы ответим в ближайшее время.');
        setShowForm(false);
        setFormData({ subject: 'other', message: '' });
        loadTickets();
        setTimeout(() => setSuccess(''), 5000);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка отправки');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const getSubjectLabel = (value: string) =>
    SUBJECTS.find(s => s.value === value)?.label || value;

  const getStatusBadge = (status: string) => {
    if (status === 'open') return { cls: 'bg-yellow-500/20 text-yellow-300', icon: <Clock className="w-3 h-3" />, label: 'Ожидает' };
    if (status === 'answered') return { cls: 'bg-cyan-500/20 text-cyan-300', icon: <MessageSquare className="w-3 h-3" />, label: 'Отвечено' };
    return { cls: 'bg-green-500/20 text-green-300', icon: <CheckCircle2 className="w-3 h-3" />, label: 'Закрыто' };
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <p className="text-gray-400">Загрузка...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950">
      {/* Header */}
      <div className="bg-slate-900/60 border-b border-white/10">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between">
          <button
            onClick={() => navigate('/profile')}
            className="text-sm text-gray-400 hover:text-white transition flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Назад
          </button>
          <h1 className="text-lg font-bold text-gray-100 flex items-center gap-2">
            <Headset className="w-5 h-5 text-cyan-400" />
            Поддержка
          </h1>
          <div className="w-20"></div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8">
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')} className="text-red-400 hover:text-red-300">✕</button>
          </div>
        )}
        {success && (
          <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-6">
            {success}
          </div>
        )}

        {/* Кнопка создать обращение */}
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="w-full py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-semibold hover:shadow-lg hover:shadow-purple-500/25 transition mb-6 flex items-center justify-center gap-2"
          >
            <Send className="w-5 h-5" />
            Написать в поддержку
          </button>
        )}

        {/* Форма */}
        {showForm && (
          <div className="bg-slate-900 border border-white/10 rounded-xl p-6 mb-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold text-gray-100">Новое обращение</h2>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">Тема *</label>
                <select
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                  required
                >
                  {SUBJECTS.map(s => (
                    <option key={s.value} value={s.value} className="bg-slate-800">{s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">Сообщение * (мин. 10 символов)</label>
                <textarea
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  rows={5}
                  className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none resize-none"
                  placeholder="Опишите вашу проблему или вопрос..."
                  required
                  minLength={10}
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-3 bg-slate-800 text-gray-300 rounded-lg hover:bg-slate-700 transition border border-white/10"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-semibold hover:shadow-lg hover:shadow-purple-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Отправка...' : 'Отправить'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Список обращений */}
        <h2 className="text-lg font-bold text-gray-100 mb-4">Мои обращения</h2>
        {tickets.length === 0 ? (
          <div className="bg-slate-900 border border-white/10 rounded-xl p-8 text-center">
            <MessageSquare className="w-12 h-12 text-gray-600 mx-auto mb-3" />
            <p className="text-gray-400">У вас пока нет обращений в поддержку</p>
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map(ticket => {
              const badge = getStatusBadge(ticket.status);
              return (
                <div key={ticket.id} className="bg-slate-900 border border-white/10 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex-1">
                      <p className="font-medium text-gray-100 text-sm">{getSubjectLabel(ticket.subject)}</p>
                      <p className="text-xs text-gray-500 mt-1">{formatDate(ticket.createdAt)}</p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${badge.cls}`}>
                      {badge.icon} {badge.label}
                    </span>
                  </div>
                  <p className="text-sm text-gray-300 whitespace-pre-wrap">{ticket.message}</p>
                  {ticket.adminReply && (
                    <div className="mt-3 p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
                      <p className="text-xs text-cyan-400 font-medium mb-1">Ответ поддержки:</p>
                      <p className="text-sm text-gray-200 whitespace-pre-wrap">{ticket.adminReply}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}