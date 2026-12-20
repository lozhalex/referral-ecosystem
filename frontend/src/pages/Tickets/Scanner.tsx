import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import QrScanner from '../../components/QrScanner';
import {
  ArrowLeft, Ticket, CheckCircle2, XCircle, Calendar
} from 'lucide-react';

interface Event {
  id: number;
  title: string;
  eventDate: string;
  location: string;
}

interface ScanResult {
  success: boolean;
  message?: string;
  event?: { id: number; title: string };
  cashback?: { participant: number; referrer: number };
}

export default function TicketsScanner() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [scanned, setScanned] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState('');
  const [cancelledTicket, setCancelledTicket] = useState(false);
  const [, setLoading] = useState(false);

  useEffect(() => {
    loadEvents();
  }, []);

  const loadEvents = async () => {
    try {
      const res = await apiClient.get('/api/events');
      if (res.data.success) {
        const now = new Date();
        const upcoming = res.data.events
          .filter((e: Event) => new Date(e.eventDate) >= now)
          .sort((a: Event, b: Event) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
        setEvents(upcoming);
      }
    } catch (err) {
      setError('Не удалось загрузить список мероприятий');
    }
  };

  const handleScan = async (qrCode: string) => {
    if (!selectedEventId) {
      setError('Сначала выберите мероприятие');
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);
    setCancelledTicket(false);
    try {
      const res = await apiClient.post('/api/scanner/scan', { qrCode, eventId: selectedEventId });
      if (res.data.success) {
        setResult(res.data);
        setScanned(true);
      } else if (res.data.code === 'TICKET_CANCELLED') {
        setCancelledTicket(true);
      } else {
        setError(res.data.message || 'Ошибка сканирования');
      }
    } catch (err: any) {
      if (err.response?.data?.code === 'TICKET_CANCELLED') {
        setCancelledTicket(true);
      } else {
        setError(err.response?.data?.message || 'Ошибка сервера при сканировании');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setScanned(false);
    setResult(null);
    setError('');
    setCancelledTicket(false);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate('/tickets/profile')}
          className="flex items-center gap-2 text-gray-400 hover:text-white mb-8 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад в профиль
        </button>

        <h1 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
          <Ticket className="w-6 h-6 text-cyan-400" />
          Сканер контролёра
        </h1>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex items-start gap-2">
            <XCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-slate-900 border border-white/10 rounded-xl p-6 mb-6">
          <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-purple-400" />
            Выберите мероприятие
          </h3>
          {events.length === 0 ? (
            <p className="text-gray-400 text-sm">Нет доступных мероприятий</p>
          ) : (
            <select
              value={selectedEventId || ''}
              onChange={(e) => setSelectedEventId(Number(e.target.value))}
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
            >
              <option value="">-- Выберите мероприятие --</option>
              {events.map(event => (
                <option key={event.id} value={event.id}>
                  {event.title} — {new Date(event.eventDate).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Красный экран: билет отменён (20.docx) — посещение не засчитывается */}
        {cancelledTicket && (
          <div className="bg-red-600/20 border-2 border-red-500 rounded-xl p-8 mb-6 text-center">
            <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
            <h3 className="text-2xl font-bold text-red-400 mb-2">Билет отменён</h3>
            <p className="text-sm text-red-300/80 mb-6">
              Участник отменил этот билет. Посещение не засчитывается, вход запрещён.
            </p>
            <button
              onClick={handleReset}
              className="w-full py-3 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700 transition"
            >
              Сканировать следующий билет
            </button>
          </div>
        )}

        {scanned && result && (
          <div className={`border rounded-xl p-6 mb-6 ${result.success ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
            <div className="flex items-center gap-3 mb-3">
              {result.success ? (
                <CheckCircle2 className="w-6 h-6 text-green-400" />
              ) : (
                <XCircle className="w-6 h-6 text-red-400" />
              )}
              <h3 className="text-lg font-bold text-white">
                {result.success ? '✅ Билет успешно использован' : '❌ Ошибка'}
              </h3>
            </div>
            {result.event && (
              <p className="text-sm text-gray-300 mb-2">
                <Ticket className="w-4 h-4 inline mr-1" />
                Мероприятие: {result.event.title}
              </p>
            )}
            {result.cashback && (
              <div className="mt-3 space-y-1 text-sm">
                <p className="text-green-400">Кэшбек участнику: {result.cashback.participant} ₽</p>
                <p className="text-cyan-400">Бонус рефереру: {result.cashback.referrer} ₽</p>
              </div>
            )}
            {result.message && (
              <p className="text-sm text-gray-400 mt-2">{result.message}</p>
            )}
            <button
              onClick={handleReset}
              className="mt-4 w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg transition"
            >
              Сканировать следующий билет
            </button>
          </div>
        )}

        {!scanned && !cancelledTicket && (
          <QrScanner
            onScan={handleScan}
            title="Сканирование билета"
            description="Наведите камеру на QR-код билета участника"
          />
        )}
      </div>
    </div>
  );
}