import { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { apiClient } from '../../api/client';
import { MapPin, Calendar, CheckCircle2, XCircle } from 'lucide-react';

interface Ticket {
  id: number;
  qrCode: string;
  status: string;
  scannedAt: string | null;
  isExpired?: boolean;
  event: { id: number; title: string; eventDate: string; location: string };
}

type StatusFilter = 'ACTIVE' | 'USED' | 'EXPIRED';

export default function MyTickets() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('ACTIVE');

  useEffect(() => {
    apiClient.get('/api/tickets/my')
      .then(res => {
        if (res.data.success) setTickets(res.data.tickets || []);
      })
      .catch(err => console.error('Error loading tickets:', err))
      .finally(() => setLoading(false));
  }, []);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  const getStatusBadge = (status: string) => {
    const config: Record<string, { label: string; bg: string; text: string }> = {
      ACTIVE: { label: 'Активен', bg: 'bg-green-500/20', text: 'text-green-300' },
      USED: { label: 'Использован', bg: 'bg-gray-500/20', text: 'text-gray-400' },
      EXPIRED: { label: 'Истёк', bg: 'bg-red-500/20', text: 'text-red-300' },
    };
    const c = config[status] || config.ACTIVE;
    return <span className={`text-xs px-2 py-1 rounded-full ${c.bg} ${c.text}`}>{c.label}</span>;
  };

  // 🆕 Фильтрация на лету: просроченные ACTIVE уходят в «Использованные», «Отменённые» = CANCELLED
  const isActiveTicket = (t: Ticket) => t.status === 'ACTIVE' && !t.isExpired;
  const isUsedTicket = (t: Ticket) => t.status === 'USED' || !!t.isExpired;
  const isCancelledTicket = (t: Ticket) => t.status === 'CANCELLED';

  let filtered = tickets.filter(t =>
    filter === 'ACTIVE' ? isActiveTicket(t) : filter === 'USED' ? isUsedTicket(t) : isCancelledTicket(t)
  );
  if (filter === 'USED') {
    filtered = [...filtered].sort((a, b) => new Date(b.event.eventDate).getTime() - new Date(a.event.eventDate).getTime());
  }
  const counts = {
    ACTIVE: tickets.filter(isActiveTicket).length,
    USED: tickets.filter(isUsedTicket).length,
    EXPIRED: tickets.filter(isCancelledTicket).length,
  };

  if (loading) {
    return <p className="text-gray-400 py-8 text-center">Загрузка...</p>;
  }

  return (
    <div className="space-y-4">
      {/* Переключатель статусов */}
      <div className="flex gap-2 bg-slate-900 border border-white/10 rounded-xl p-1">
        {(['ACTIVE', 'USED', 'EXPIRED'] as StatusFilter[]).map((s) => {
          const labels = { ACTIVE: 'Активные', USED: 'Использованные', EXPIRED: 'Отменённые' };
          const isActive = filter === s;
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition ${
                isActive ? 'bg-gradient-to-r from-purple-600 to-cyan-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {labels[s]}
              {counts[s] > 0 && (
                <span className={`ml-2 text-xs ${isActive ? 'text-white/70' : 'text-gray-500'}`}>
                  {counts[s]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Список */}
      {filtered.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 text-lg mb-4">
            {filter === 'ACTIVE' ? 'У вас пока нет активных билетов' : 'Нет билетов в этой категории'}
          </p>
          {filter === 'ACTIVE' && (
            <p className="text-sm text-gray-500">Перейдите во вкладку «Мероприятия», чтобы купить билет</p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(ticket => (
            <div
              key={ticket.id}
              onClick={() => setSelectedTicket(ticket)}
              className="bg-slate-900 border border-white/10 rounded-xl p-6 cursor-pointer hover:bg-slate-800/50 transition"
            >
              <div className="flex justify-between items-start mb-3 gap-2">
                <h2 className="text-lg font-bold text-gray-100">{ticket.event.title}</h2>
                <div className="flex flex-col items-end gap-1">
                  {getStatusBadge(ticket.status)}
                  {ticket.isExpired && (
                    <span className="text-xs px-2 py-1 rounded-full bg-amber-500/20 text-amber-300 whitespace-nowrap">
                      Мероприятие прошло · Не использован
                    </span>
                  )}
                </div>
              </div>
              <div className="space-y-1 text-sm text-gray-400 mb-4">
                {ticket.event.location && (
                  <p className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {ticket.event.location}
                  </p>
                )}
                <p className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatDate(ticket.event.eventDate)}
                </p>
                {ticket.scannedAt && (
                  <p className="flex items-center gap-1 text-green-400">
                    <CheckCircle2 className="w-3 h-3" />
                    Использован: {formatDate(ticket.scannedAt)}
                  </p>
                )}
              </div>
              <p className="text-xs text-cyan-400">Нажмите, чтобы показать QR-код →</p>
            </div>
          ))}
        </div>
      )}

      {/* Модалка QR */}
      {selectedTicket && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            className="bg-slate-900 border border-white/10 rounded-xl shadow-2xl p-8 max-w-sm w-full text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-gray-100 mb-2">{selectedTicket.event.title}</h3>
            <p className="text-sm text-gray-400 mb-6">{formatDate(selectedTicket.event.eventDate)}</p>
            <div className="bg-white p-4 rounded-lg mb-4 inline-block">
              <QRCodeSVG value={selectedTicket.qrCode} size={200} level="H" />
            </div>
            <p className="text-xs text-gray-500 mb-4 break-all font-mono">{selectedTicket.qrCode}</p>
            {selectedTicket.status === 'ACTIVE' ? (
              <p className="text-sm text-green-400 font-medium mb-4 flex items-center justify-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Билет активен. Покажите QR на входе.
              </p>
            ) : (
              <p className="text-sm text-gray-500 mb-4 flex items-center justify-center gap-1">
                <XCircle className="w-4 h-4" />
                Билет уже использован
              </p>
            )}
            <button
              onClick={() => setSelectedTicket(null)}
              className="w-full py-2 bg-slate-800 text-gray-300 rounded-lg hover:bg-slate-700 transition border border-white/10"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}
    </div>
  );
}