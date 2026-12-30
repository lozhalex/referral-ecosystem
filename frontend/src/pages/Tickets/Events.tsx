import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import ShareModal from '../../components/ShareModal';
import {
  Ticket, MapPin, Calendar, XCircle, Coins, Gift, X, Wallet, Camera, Phone
} from 'lucide-react';

interface Event {
  id: number;
  title: string;
  description: string;
  location: string;
  cityId: number | null;
  city: { id: number; name: string } | null;
  eventDate: string;
  price: number;
  priceFrom: number | null;
  cashbackAmount: number;
  referrerBonus: number;
  posterUrl: string | null;
  isFree: boolean;
  maxTickets: number | null;
  ticketsCount: number;
}

export default function Events() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [gettingTicket, setGettingTicket] = useState<number | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [balance, setBalance] = useState(0);
  const [bonusAmount, setBonusAmount] = useState(0);
  const [bonusError, setBonusError] = useState('');
  const [cities, setCities] = useState<{ id: number; name: string }[]>([]);
  const [userCityId, setUserCityId] = useState<number | null>(null);
  const [cityFilter, setCityFilter] = useState<string>('my');

  const userPhone = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      return user.phone || '';
    } catch {
      return '';
    }
  })();

  useEffect(() => {
    loadEvents();
    loadBalance();
    loadCityContext();
  }, []);

  const loadEvents = async () => {
    try {
      const response = await apiClient.get('/api/events');
      if (response.data.success) {
        const now = new Date();
        const upcoming = response.data.events
          .filter((e: Event) => new Date(e.eventDate) >= now)
          .sort((a: Event, b: Event) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
        setEvents(upcoming);
      }
    } catch (err: any) {
      setError('Не удалось загрузить мероприятия');
    } finally {
      setLoading(false);
    }
  };

  const loadCityContext = async () => {
    try {
      const [settingsRes, citiesRes] = await Promise.all([
        apiClient.get('/api/tickets/settings'),
        apiClient.get('/api/cities'),
      ]);
      if (settingsRes.data.success) {
        const cid = settingsRes.data.settings?.cityId ?? null;
        setUserCityId(cid);
        if (cid == null) setCityFilter('all');
      }
      if (citiesRes.data.success) setCities(citiesRes.data.cities || []);
    } catch { /* ignore */ }
  };

  const effectiveCityId = cityFilter === 'all' ? null : cityFilter === 'my' ? userCityId : Number(cityFilter);
  const visibleEvents = events
    .filter((e) => effectiveCityId == null || e.cityId === effectiveCityId || e.cityId == null)
    .slice(0, 8);

  const loadBalance = async () => {
    try {
      const meRes = await apiClient.get('/api/auth/me');
      if (meRes.data.success && meRes.data.user.wallet) {
        setBalance(meRes.data.user.wallet.balance || 0);
      }
    } catch (err) {
      console.error('Ошибка загрузки баланса:', err);
    }
  };

  const closeEventModal = () => {
    setSelectedEvent(null);
    setBonusAmount(0);
    setBonusError('');
  };

  const handleMaxBonus = () => {
    if (!selectedEvent) return;
    const max = Math.min(balance, selectedEvent.cashbackAmount);
    setBonusAmount(max);
    setBonusError('');
  };

  const validateBonus = (value: number): boolean => {
    if (!selectedEvent) return false;
    if (value < 0) {
      setBonusError('Сумма не может быть отрицательной');
      return false;
    }
    if (value > balance) {
      setBonusError('Недостаточно бонусов на балансе');
      return false;
    }
    if (value > selectedEvent.cashbackAmount) {
      setBonusError(`Нельзя оплатить бонусами больше стоимости билета (${selectedEvent.cashbackAmount} ₽)`);
      return false;
    }
    setBonusError('');
    return true;
  };

  const handleBonusChange = (value: string) => {
    const num = Number(value);
    if (value === '') {
      setBonusAmount(0);
      setBonusError('');
      return;
    }
    if (isNaN(num)) return;
    setBonusAmount(num);
    validateBonus(num);
  };

  const handleGetTicket = async (eventId: number) => {
    if (bonusError) {
      setError('Исправьте ошибку в поле бонусов');
      return;
    }
    setGettingTicket(eventId);
    setError('');
    try {
      const response = await apiClient.post('/api/tickets', {
        eventId,
        bonusAmount: bonusAmount || 0
      });
      if (response.data.success) {
        alert('Билет успешно получен!');
        closeEventModal();
        navigate('/tickets');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка при получении билета');
    } finally {
      setGettingTicket(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  // Определение типа цены для отображения
  const getPriceDisplay = (event: Event) => {
    if (event.isFree) return { type: 'free', text: 'Бесплатно' };
    if (event.priceFrom && event.priceFrom > 0) return { type: 'from', text: `от ${event.priceFrom} ₽` };
    return { type: 'fixed', text: `${event.price} ₽` };
  };

  // Кнопка покупки активна только если не isFree и нет priceFrom
  const isPurchaseDisabled = (event: Event) => {
    return !event.isFree && event.priceFrom !== null && event.priceFrom > 0;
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
      <div className="max-w-6xl mx-auto px-4 py-8">
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')} className="text-red-400 hover:text-red-300">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Фильтр по городу */}
        <div className="flex items-center gap-2 mb-6">
          <MapPin className="w-4 h-4 text-cyan-400" />
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="px-4 py-2 bg-slate-900 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none text-sm"
          >
            {userCityId != null && <option value="my">Мой город{cities.find((c) => c.id === userCityId) ? `: ${cities.find((c) => c.id === userCityId)!.name}` : ''}</option>}
            <option value="all">Все города</option>
            {cities.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
        </div>

        {visibleEvents.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-400 text-lg mb-4">
              {events.length === 0 ? 'Пока нет доступных мероприятий' : 'В выбранном городе мероприятий нет'}
            </p>
            <button
              onClick={() => navigate('/')}
              className="px-6 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg hover:shadow-purple-500/25 transition"
            >
              На главную
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleEvents.map(event => {
              const isSoldOut = event.maxTickets !== null && event.maxTickets !== undefined && event.maxTickets > 0 && event.ticketsCount >= event.maxTickets;
              const remaining = event.maxTickets !== null && event.maxTickets !== undefined && event.maxTickets > 0
                ? event.maxTickets - event.ticketsCount
                : null;
              const priceDisplay = getPriceDisplay(event);
              const purchaseDisabled = isPurchaseDisabled(event);

              return (
                <div
                  key={event.id}
                  onClick={() => !isSoldOut && !purchaseDisabled && setSelectedEvent(event)}
                  className={`bg-slate-900 border border-white/10 rounded-xl overflow-hidden transition-all group flex flex-col relative ${
                    isSoldOut || purchaseDisabled ? 'opacity-90 cursor-not-allowed' : 'cursor-pointer hover:border-cyan-500/30'
                  }`}
                >
                  {isSoldOut && (
                    <div className="absolute top-2 left-2 z-10 px-2 py-1 bg-red-500/80 text-white text-xs font-bold rounded-lg border border-red-400/50">
                      SOLD OUT
                    </div>
                  )}
                  <div className="aspect-[3/4] w-full relative bg-slate-800">
                    {event.posterUrl ? (
                      <img
                        src={event.posterUrl}
                        alt={event.title}
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    ) : null}
                    <div
                      className={`absolute inset-0 flex flex-col items-center justify-center bg-slate-800 ${event.posterUrl ? 'hidden' : ''}`}
                    >
                      <Camera className="w-12 h-12 text-gray-500 mb-2" />
                      <span className="text-gray-400 font-medium text-center px-2 text-sm">{event.title}</span>
                    </div>
                  </div>
                  <div className="p-3 flex-1 flex flex-col">
                    <h3 className="font-bold text-gray-100 text-sm mb-1 line-clamp-2">{event.title}</h3>
                    <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {event.city ? `${event.city.name} · ` : ''}{event.location || 'Не указано'}
                    </p>
                    <p className="text-xs text-cyan-400 mb-2 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDate(event.eventDate)}
                    </p>

                    {/* Цена */}
                    {priceDisplay.type === 'free' && (
                      <p className="text-xs text-green-400 flex items-center gap-1 mb-2">
                        <Gift className="w-3 h-3" />
                        Бесплатно
                      </p>
                    )}
                    {priceDisplay.type === 'from' && (
                      <p className="text-xs text-yellow-400 font-semibold mb-2">
                        💰 {priceDisplay.text}
                      </p>
                    )}
                    {priceDisplay.type === 'fixed' && (
                      <p className="text-xs text-green-400 font-semibold mb-2">
                        💰 {priceDisplay.text}
                      </p>
                    )}

                    {remaining !== null && (
                      <p className={`text-xs font-medium flex items-center gap-1 ${isSoldOut ? 'text-red-400' : 'text-green-400'}`}>
                        {isSoldOut ? (
                          <>
                            <XCircle className="w-3 h-3" />
                            Мест нет
                          </>
                        ) : (
                          <>
                            <Ticket className="w-3 h-3" />
                            Осталось: {remaining}
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Модалка детального просмотра */}
      {selectedEvent && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={closeEventModal}
        >
          <div
            className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="aspect-[3/4] w-full relative bg-slate-800">
              {selectedEvent.posterUrl ? (
                <img
                  src={selectedEvent.posterUrl}
                  alt={selectedEvent.title}
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.nextElementSibling?.classList.remove('hidden');
                  }}
                />
              ) : null}
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center bg-slate-800 ${selectedEvent.posterUrl ? 'hidden' : ''}`}
              >
                <Camera className="w-16 h-16 text-gray-500 mb-3" />
                <span className="text-gray-400 font-bold text-center px-4">{selectedEvent.title}</span>
              </div>
              <button
                onClick={closeEventModal}
                className="absolute top-3 right-3 p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <h2 className="text-2xl font-bold text-gray-100">{selectedEvent.title}</h2>

              <div className="space-y-2 text-sm">
                {(selectedEvent.location || selectedEvent.city) && (
                  <p className="text-gray-300 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-cyan-400" />
                    {selectedEvent.city ? `${selectedEvent.city.name} · ` : ''}{selectedEvent.location || ''}
                  </p>
                )}
                <p className="text-gray-300 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-cyan-400" />
                  {formatDate(selectedEvent.eventDate)}
                </p>
              </div>

              {/* Блок цены */}
              {selectedEvent.isFree && (
                <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30">
                  <p className="text-sm font-medium text-green-400 flex items-center gap-2">
                    <Gift className="w-4 h-4" />
                    Бесплатное мероприятие
                  </p>
                </div>
              )}
              {selectedEvent.priceFrom && selectedEvent.priceFrom > 0 && (
                <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
                  <p className="text-sm font-bold text-yellow-400 flex items-center gap-2">
                    💰 Цена от: {selectedEvent.priceFrom} ₽
                  </p>
                </div>
              )}
              {!selectedEvent.isFree && (!selectedEvent.priceFrom || selectedEvent.priceFrom === 0) && (
                <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30">
                  <p className="text-sm font-bold text-green-400 flex items-center gap-2">
                    💰 Цена билета: {selectedEvent.price} ₽
                  </p>
                </div>
              )}

              {selectedEvent.maxTickets !== null && selectedEvent.maxTickets !== undefined && selectedEvent.maxTickets > 0 && (
                <div className={`p-3 rounded-lg border ${selectedEvent.ticketsCount >= selectedEvent.maxTickets ? 'bg-red-500/10 border-red-500/30' : 'bg-cyan-500/10 border-cyan-500/30'}`}>
                  <p className={`text-sm font-medium flex items-center gap-2 ${selectedEvent.ticketsCount >= selectedEvent.maxTickets ? 'text-red-400' : 'text-cyan-400'}`}>
                    {selectedEvent.ticketsCount >= selectedEvent.maxTickets ? (
                      <>
                        <XCircle className="w-4 h-4" />
                        Места закончились
                      </>
                    ) : (
                      <>
                        <Ticket className="w-4 h-4" />
                        Осталось мест: {selectedEvent.maxTickets - selectedEvent.ticketsCount}
                      </>
                    )}
                  </p>
                </div>
              )}

              {selectedEvent.description && (
                <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4">
                  <p className="text-gray-300 text-sm leading-relaxed whitespace-pre-wrap">
                    {selectedEvent.description}
                  </p>
                </div>
              )}

              <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4 space-y-2">
                <div className="flex justify-between text-sm items-center">
                  <span className="text-gray-400 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-green-400" />
                    Кэшбек участнику:
                  </span>
                  <span className="font-bold text-green-400">{selectedEvent.cashbackAmount} ₽</span>
                </div>
                <div className="flex justify-between text-sm items-center">
                  <span className="text-gray-400 flex items-center gap-2">
                    <Gift className="w-4 h-4 text-cyan-400" />
                    Бонус рефереру:
                  </span>
                  <span className="font-bold text-cyan-400">{selectedEvent.referrerBonus} ₽</span>
                </div>
              </div>

              {/* Блок оплаты бонусами (только если покупка доступна) */}
              {!selectedEvent.isFree && (!selectedEvent.priceFrom || selectedEvent.priceFrom === 0) && (
                <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-purple-400" />
                      <span className="text-sm text-gray-400">Ваш баланс бонусов:</span>
                    </div>
                    <span className="font-bold text-purple-400">{balance} ₽</span>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">
                      Оплатить бонусами (макс. {Math.min(balance, selectedEvent.cashbackAmount)} ₽)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="0"
                        max={Math.min(balance, selectedEvent.cashbackAmount)}
                        value={bonusAmount || ''}
                        onChange={(e) => handleBonusChange(e.target.value)}
                        placeholder="0"
                        className="flex-1 px-3 py-2 bg-slate-900/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-purple-500/50 outline-none"
                      />
                      <button
                        onClick={handleMaxBonus}
                        disabled={balance === 0}
                        className="px-4 py-2 bg-purple-600/20 text-purple-300 border border-purple-500/30 rounded-lg hover:bg-purple-600/30 transition text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Максимум
                      </button>
                    </div>
                    {bonusError && (
                      <p className="text-xs text-red-400 mt-1">{bonusError}</p>
                    )}
                  </div>
                  <div className="pt-2 border-t border-white/10 space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Спишется с баланса:</span>
                      <span className="text-purple-400 font-mono">{bonusAmount} ₽</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">К оплате деньгами:</span>
                      <span className="text-green-400 font-mono font-bold">{selectedEvent.cashbackAmount - bonusAmount} ₽</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Кнопка получения билета */}
              {selectedEvent.maxTickets !== null && selectedEvent.maxTickets !== undefined && selectedEvent.maxTickets > 0 && selectedEvent.ticketsCount >= selectedEvent.maxTickets ? (
                <button
                  disabled
                  className="w-full py-3 bg-slate-700 text-gray-500 rounded-lg font-semibold cursor-not-allowed border border-white/10 flex items-center justify-center gap-2"
                >
                  <XCircle className="w-4 h-4" />
                  Места закончились
                </button>
              ) : isPurchaseDisabled(selectedEvent) ? (
                <button
                  disabled
                  className="w-full py-3 bg-slate-700 text-gray-400 rounded-lg font-semibold cursor-not-allowed border border-white/10 flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Цена устанавливается организатором при бронировании по телефону
                </button>
              ) : (
                <button
                  onClick={() => handleGetTicket(selectedEvent.id)}
                  disabled={gettingTicket === selectedEvent.id}
                  className={`w-full py-3 rounded-lg font-semibold transition flex items-center justify-center gap-2 ${
                    gettingTicket === selectedEvent.id
                      ? 'bg-slate-700 text-gray-500 cursor-not-allowed border border-white/10'
                      : 'bg-gradient-to-r from-purple-600 to-cyan-600 text-white hover:shadow-lg hover:shadow-purple-500/25'
                  }`}
                >
                  {gettingTicket === selectedEvent.id ? 'Получение...' : 'Получить билет'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showShareModal && (
        <ShareModal
          moduleId="tickets"
          userPhone={userPhone}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
}