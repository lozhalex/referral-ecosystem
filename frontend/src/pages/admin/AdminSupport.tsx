import { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';
import {
  Headset, Clock, CheckCircle2, MessageSquare,
  Send, X, Filter, AlertCircle, User, Tag, RefreshCw
} from 'lucide-react';

interface Ticket {
  id: number;
  userId: number;
  subject: string;
  message: string;
  status: 'open' | 'answered' | 'closed';
  adminReply: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: number;
    phone: string;
    role: string;
  };
}

type StatusFilter = 'all' | 'open' | 'answered' | 'closed';

const SUBJECTS: Record<string, string> = {
  rcb_registration: 'Заявка на регистрацию в РЦБ',
  smart_payment: 'Подтверждение оплаты СМАРТ',
  tech: 'Техническая проблема',
  other: 'Другое'
};

const STATUS_CONFIG = {
  open: { label: 'Ожидает', icon: Clock, color: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30' },
  answered: { label: 'Отвечено', icon: MessageSquare, color: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30' },
  closed: { label: 'Закрыто', icon: CheckCircle2, color: 'bg-green-500/20 text-green-300 border-green-500/30' }
};

export default function AdminSupport() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StatusFilter>('open');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [replyTicket, setReplyTicket] = useState<Ticket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<'answered' | 'closed'>('answered');
  const [replyLoading, setReplyLoading] = useState(false);

  useEffect(() => {
    loadTickets();
  }, []);

  const loadTickets = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/api/support/admin/tickets');
      if (res.data.success) setTickets(res.data.tickets);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Не удалось загрузить обращения');
    } finally {
      setLoading(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTicket) return;
    if (!replyText.trim()) {
      setError('Введите ответ');
      return;
    }
    setReplyLoading(true);
    setError('');
    try {
      const res = await apiClient.put(`/api/support/admin/tickets/${replyTicket.id}`, {
        adminReply: replyText.trim(),
        status: replyStatus
      });
      if (res.data.success) {
        setSuccess(`✅ Обращение #${replyTicket.id} обновлено`);
        setReplyTicket(null);
        setReplyText('');
        setReplyStatus('answered');
        loadTickets();
        setTimeout(() => setSuccess(''), 4000);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка отправки ответа');
    } finally {
      setReplyLoading(false);
    }
  };

  const openReplyModal = (ticket: Ticket) => {
    setReplyTicket(ticket);
    setReplyText('');
    setReplyStatus('answered');
    setError('');
  };

  const filteredTickets = tickets.filter(t =>
    filter === 'all' ? true : t.status === filter
  );

  const stats = {
    open: tickets.filter(t => t.status === 'open').length,
    answered: tickets.filter(t => t.status === 'answered').length,
    closed: tickets.filter(t => t.status === 'closed').length,
    total: tickets.length
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const getRoleBadge = (role: string) => {
    if (role === 'admin' || role === 'SUPER_ADMIN')
      return { label: 'Админ', cls: 'bg-purple-500/20 text-purple-300' };
    if (role === 'service_master')
      return { label: 'Мастер', cls: 'bg-orange-500/20 text-orange-300' };
    if (role === 'event_organizer')
      return { label: 'Организатор', cls: 'bg-pink-500/20 text-pink-300' };
    if (role === 'controller')
      return { label: 'Контролёр', cls: 'bg-indigo-500/20 text-indigo-300' };
    return { label: 'Пользователь', cls: 'bg-gray-500/20 text-gray-400' };
  };

  if (loading) {
    return (
      <div className="bg-slate-900 border border-white/10 rounded-lg p-8 text-center">
        <p className="text-gray-500">Загрузка обращений...</p>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex justify-between items-center">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</span>
          <button onClick={() => setError('')} className="text-red-400 hover:text-red-300">✕</button>
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-6">
          {success}
        </div>
      )}

      {/* Заголовок вкладки */}
      <div className="bg-slate-900 border border-white/10 rounded-lg p-6 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-100 flex items-center gap-2">
            <Headset className="w-5 h-5 text-cyan-400" />
            Обращения в поддержку
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Отвечайте пользователям. Статус «Отвечено» — ждёт подтверждения, «Закрыто» — решено.
          </p>
        </div>
        <button
          onClick={loadTickets}
          className="px-4 py-2 bg-white/5 text-gray-300 rounded-lg hover:bg-white/10 transition border border-white/10 flex items-center gap-2 text-sm"
        >
          <RefreshCw className="w-4 h-4" />
          Обновить
        </button>
      </div>

      {/* Статистика */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-900 border border-white/10 rounded-lg p-4">
          <p className="text-xs text-gray-400 mb-1">Всего</p>
          <p className="text-2xl font-bold text-gray-100">{stats.total}</p>
        </div>
        <div className="bg-slate-900 border border-yellow-500/20 rounded-lg p-4">
          <p className="text-xs text-yellow-300/70 mb-1">Ожидают ответа</p>
          <p className="text-2xl font-bold text-yellow-300">{stats.open}</p>
        </div>
        <div className="bg-slate-900 border border-cyan-500/20 rounded-lg p-4">
          <p className="text-xs text-cyan-300/70 mb-1">Отвечено</p>
          <p className="text-2xl font-bold text-cyan-300">{stats.answered}</p>
        </div>
        <div className="bg-slate-900 border border-green-500/20 rounded-lg p-4">
          <p className="text-xs text-green-300/70 mb-1">Закрыто</p>
          <p className="text-2xl font-bold text-green-300">{stats.closed}</p>
        </div>
      </div>

      {/* Фильтр */}
      <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-2">
        <Filter className="w-4 h-4 text-gray-400 flex-shrink-0" />
        {(['open', 'answered', 'closed', 'all'] as StatusFilter[]).map(f => {
          const label = f === 'all' ? 'Все' : STATUS_CONFIG[f].label;
          const count = f === 'all' ? stats.total : stats[f];
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition border flex-shrink-0 ${
                filter === f
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                  : 'bg-white/5 text-gray-400 border-white/10 hover:bg-white/10'
              }`}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>

      {/* Список тикетов */}
      {filteredTickets.length === 0 ? (
        <div className="bg-slate-900 border border-white/10 rounded-lg p-12 text-center">
          <Headset className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">
            {filter === 'all' ? 'Обращений пока нет' : `Нет обращений со статусом «${STATUS_CONFIG[filter].label}»`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map(ticket => {
            const statusCfg = STATUS_CONFIG[ticket.status];
            const StatusIcon = statusCfg.icon;
            const roleBadge = getRoleBadge(ticket.user.role);
            return (
              <div
                key={ticket.id}
                className="bg-slate-900 border border-white/10 rounded-lg p-5 hover:border-cyan-500/20 transition"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <span className="text-xs text-gray-500 font-mono">#{ticket.id}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1 ${statusCfg.color}`}>
                        <StatusIcon className="w-3 h-3" />
                        {statusCfg.label}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-gray-400 flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        {SUBJECTS[ticket.subject] || ticket.subject}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <User className="w-3.5 h-3.5 text-gray-500" />
                      <span className="text-sm text-gray-300 font-mono">{ticket.user.phone}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${roleBadge.cls}`}>
                        {roleBadge.label}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-500">{formatDate(ticket.createdAt)}</p>
                    {ticket.updatedAt !== ticket.createdAt && (
                      <p className="text-xs text-gray-600">обн. {formatDate(ticket.updatedAt)}</p>
                    )}
                  </div>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-lg p-3 mb-3">
                  <p className="text-xs text-gray-500 mb-1">Сообщение:</p>
                  <p className="text-sm text-gray-200 whitespace-pre-wrap">{ticket.message}</p>
                </div>

                {ticket.adminReply && (
                  <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-lg p-3 mb-3">
                    <p className="text-xs text-cyan-400 mb-1 flex items-center gap-1">
                      <MessageSquare className="w-3 h-3" />
                      Ваш ответ:
                    </p>
                    <p className="text-sm text-gray-200 whitespace-pre-wrap">{ticket.adminReply}</p>
                  </div>
                )}

                <button
                  onClick={() => openReplyModal(ticket)}
                  className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-medium hover:shadow-lg hover:shadow-purple-500/25 transition flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {ticket.adminReply ? 'Ответить снова' : 'Ответить'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Модалка ответа */}
      {replyTicket && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4"
          onClick={() => setReplyTicket(null)}
        >
          <div
            className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-slate-900 p-4 border-b border-white/10 flex justify-between items-center z-10">
              <div>
                <h3 className="font-bold text-gray-100 text-lg">
                  Ответ на обращение #{replyTicket.id}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {SUBJECTS[replyTicket.subject]} • {replyTicket.user.phone}
                </p>
              </div>
              <button
                onClick={() => setReplyTicket(null)}
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="bg-white/5 border border-white/10 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Сообщение пользователя:</p>
                <p className="text-sm text-gray-200 whitespace-pre-wrap">{replyTicket.message}</p>
              </div>

              <form onSubmit={handleReply} className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-300 mb-2 block">Ваш ответ *</label>
                  <textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    rows={6}
                    className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all placeholder-gray-500 text-sm resize-none"
                    placeholder="Напишите ответ пользователю..."
                    required
                  />
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-300 mb-2 block">Статус после ответа</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReplyStatus('answered')}
                      className={`p-3 rounded-lg border text-sm font-medium transition flex items-center justify-center gap-2 ${
                        replyStatus === 'answered'
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                          : 'bg-white/5 text-gray-400 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <MessageSquare className="w-4 h-4" />
                      Отвечено
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyStatus('closed')}
                      className={`p-3 rounded-lg border text-sm font-medium transition flex items-center justify-center gap-2 ${
                        replyStatus === 'closed'
                          ? 'bg-green-500/20 text-green-300 border-green-500/50'
                          : 'bg-white/5 text-gray-400 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Закрыто
                    </button>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setReplyTicket(null)}
                    className="flex-1 py-3 bg-slate-800 text-gray-300 rounded-lg hover:bg-slate-700 transition border border-white/10"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={replyLoading || !replyText.trim()}
                    className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-semibold hover:shadow-lg hover:shadow-purple-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {replyLoading ? 'Отправка...' : 'Отправить ответ'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}