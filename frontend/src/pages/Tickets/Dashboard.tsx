import { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';
import ShareModal from '../../components/ShareModal';
import {
  Ticket, Theater, Users, Calendar, MapPin, ArrowRight
} from 'lucide-react';

interface DashboardProps {
  onNavigate: (path: string) => void;
}

interface TicketItem {
  id: number;
  status: string;
  event: { title: string; eventDate: string; location: string };
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showShareModal, setShowShareModal] = useState(false);

  const userPhone = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      return user.phone || '';
    } catch {
      return '';
    }
  })();

  useEffect(() => {
    apiClient.get('/api/tickets/my')
      .then(res => {
        if (res.data.success) setTickets(res.data.tickets || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const activeCount = tickets.filter(t => t.status === 'ACTIVE').length;
  const nextEvent = tickets
    .filter(t => t.status === 'ACTIVE')
    .sort((a, b) => new Date(a.event.eventDate).getTime() - new Date(b.event.eventDate).getTime())[0];

  if (loading) {
    return <p className="text-gray-400 py-8 text-center">Загрузка...</p>;
  }

  // Новичок — нет билетов
  if (tickets.length === 0) {
    return (
      <div className="text-center py-12">
        <img src="/bumi/pose-2.png" alt="Буми" className="w-24 h-24 mx-auto mb-6 object-contain" />
        <h2 className="text-2xl font-bold text-white mb-3" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
          Добро пожаловать в Билеты
        </h2>
        <p className="text-gray-400 mb-6 max-w-md mx-auto">
          Покупай билеты на мероприятия, получай кэшбэк и скидки за приглашённых друзей.
        </p>
        <div className="flex flex-col gap-3 max-w-xs mx-auto">
          <button
            onClick={() => onNavigate('/tickets/events')}
            className="px-6 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-semibold hover:shadow-lg hover:shadow-purple-500/25 transition flex items-center justify-center gap-2"
          >
            <Theater className="w-5 h-5" />
            Смотреть афишу
          </button>
          <button
            onClick={() => setShowShareModal(true)}
            className="px-6 py-3 bg-white/5 text-gray-300 rounded-lg border border-white/10 hover:bg-white/10 transition flex items-center justify-center gap-2"
          >
            <Users className="w-5 h-5" />
            Пригласить друга
          </button>
        </div>
        {showShareModal && (
          <ShareModal moduleId="tickets" userPhone={userPhone} onClose={() => setShowShareModal(false)} />
        )}
      </div>
    );
  }

  // Продвинутый — сводка
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-white flex items-center gap-2" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
        <Ticket className="w-5 h-5 text-cyan-400" />
        Мои мероприятия
      </h2>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-white/10 rounded-xl p-4">
          <p className="text-3xl font-bold text-cyan-400">{activeCount}</p>
          <p className="text-xs text-gray-400 mt-1">Активных билетов</p>
        </div>
        <div className="bg-slate-900 border border-white/10 rounded-xl p-4">
          <p className="text-3xl font-bold text-purple-400">{tickets.length}</p>
          <p className="text-xs text-gray-400 mt-1">Всего куплено</p>
        </div>
      </div>

      {nextEvent && (
        <div className="bg-slate-900 border border-white/10 rounded-xl p-5">
          <p className="text-xs text-cyan-400 uppercase tracking-wide mb-2">Ближайшее событие</p>
          <h3 className="text-lg font-bold text-white mb-1">{nextEvent.event.title}</h3>
          <p className="text-sm text-gray-400 mb-4 flex items-center gap-1">
            <Calendar className="w-4 h-4" />
            {new Date(nextEvent.event.eventDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
            {nextEvent.event.location && (
              <>
                <span className="mx-1">•</span>
                <MapPin className="w-4 h-4" />
                {nextEvent.event.location}
              </>
            )}
          </p>
          <button
            onClick={() => onNavigate('/tickets/my')}
            className="w-full py-2 bg-white/5 text-gray-300 rounded-lg border border-white/10 hover:bg-white/10 transition text-sm flex items-center justify-center gap-2"
          >
            Показать QR-код
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={() => onNavigate('/tickets/events')}
          className="flex-1 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-medium hover:shadow-lg transition flex items-center justify-center gap-2"
        >
          <Theater className="w-4 h-4" />
          Афиша
        </button>
        <button
          onClick={() => setShowShareModal(true)}
          className="flex-1 py-2 bg-white/5 text-gray-300 rounded-lg border border-white/10 hover:bg-white/10 transition text-sm flex items-center justify-center gap-2"
        >
          <Users className="w-4 h-4" />
          Поделиться
        </button>
      </div>

      {showShareModal && (
        <ShareModal moduleId="tickets" userPhone={userPhone} onClose={() => setShowShareModal(false)} />
      )}
    </div>
  );
}