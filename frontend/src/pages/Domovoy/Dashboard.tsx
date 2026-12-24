import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import {
  Droplets, Zap, Flame, Ruler, Bell, BarChart3, Wrench,
  ClipboardList, Home, CheckCircle2, AlertCircle, Clock, X, Building2,
} from 'lucide-react';

interface Apartment {
  id: number;
  comment: string;
  billingDay: number;
}
interface Meter {
  id: number;
  type: string;
  comment: string;
  serialNumber: string;
  initialReading: number;
  isSubmittedCurrent: boolean;
  nextVerificationDate: string | null;
  lastReadingT1: number | null;
}
interface Reading {
  periodKey: string;
  t1: number;
  prevT1: number;
  meter: { type: string };
}
interface UserInfo {
  rcbTariff: string;
  subscriptionPaid: boolean;
  role: string;
  housingMasterProfile: { status: string } | null;
}
interface ActiveRequest {
  id: number;
  description: string;
  priority: string;
  category: { name: string };
}

const RESOURCE_META: Record<string, { icon: React.ComponentType<{ className?: string }>; name: string; unit: string; color?: string }> = {
  HWS: { icon: Droplets, name: 'Холодная вода', unit: 'м³', color: 'text-cyan-400' },
  GWS: { icon: Droplets, name: 'Горячая вода', unit: 'м³', color: 'text-red-400' },
  DRINKING_WATER: { icon: Droplets, name: 'Питьевая вода', unit: 'м³', color: 'text-blue-400' },
  ELECTRICITY: { icon: Zap, name: 'Электроэнергия', unit: 'кВт·ч', color: 'text-yellow-400' },
  GAS: { icon: Flame, name: 'Газ', unit: 'м³', color: 'text-orange-400' },
  HEAT: { icon: Flame, name: 'Тепло', unit: 'Гкал', color: 'text-red-500' },
};

const resourceMeta = (type: string) =>
  RESOURCE_META[type] ?? { icon: Ruler, name: type, unit: '', color: 'text-slate-400' };

const VERIFICATION_WINDOW_DAYS = 30;
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function Dashboard({
  onNavigateToInput,
  onAddMeter,
}: {
  onNavigateToInput: () => void;
  onAddMeter: () => void;
}) {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [currentAptIndex, setCurrentAptIndex] = useState(0);
  const [meters, setMeters] = useState<Meter[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [user, setUser] = useState<UserInfo>({ rcbTariff: 'none', subscriptionPaid: false, role: 'user', housingMasterProfile: null });
  const [loading, setLoading] = useState(true);
  const [activeRequests, setActiveRequests] = useState<ActiveRequest[]>([]);
  const [newRequestsCount, setNewRequestsCount] = useState(0);
  const [applicationStatus, setApplicationStatus] = useState('none');
  const [rejectReason, setRejectReason] = useState('');
  const [showMasterModal, setShowMasterModal] = useState(false);

  useEffect(() => {
    loadApartments();
    loadUser();
    loadActiveRequests();
    loadApplicationStatus();
  }, []);

  useEffect(() => {
    if (user.housingMasterProfile?.status === 'approved') loadMasterCount();
  }, [user.housingMasterProfile?.status]);

  useEffect(() => {
    if (apartments.length > 0) {
      const aptId = apartments[currentAptIndex].id;
      loadMeters(aptId);
      loadReadings(aptId);
    }
  }, [currentAptIndex, apartments]);

  const loadUser = async () => {
    try {
      const res = await apiClient.get('/api/auth/me');
      if (res.data.success) {
        setUser({
          rcbTariff: res.data.user.rcbTariff || 'none',
          subscriptionPaid: !!res.data.user.subscriptionPaid,
          role: res.data.user.role || 'user',
          housingMasterProfile: res.data.user.housingMasterProfile || null,
        });
      }
    } catch (err) {
      console.error('Ошибка загрузки профиля:', err);
    }
  };

  const loadApartments = async () => {
    try {
      const res = await apiClient.get('/api/apartments');
      if (res.data.success) setApartments(res.data.apartments);
    } catch (err) {
      console.error('Ошибка загрузки квартир:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadMeters = async (apartmentId: number) => {
    try {
      const res = await apiClient.get(`/api/meters?apartmentId=${apartmentId}`);
      if (res.data.success) setMeters(res.data.meters);
    } catch (err) {
      console.error('Ошибка загрузки счётчиков:', err);
    }
  };

  const loadReadings = async (apartmentId: number) => {
    try {
      const res = await apiClient.get(`/api/meters/history?apartmentId=${apartmentId}`);
      if (res.data.success) setReadings(res.data.readings);
    } catch (err) {
      console.error('Ошибка загрузки истории:', err);
    }
  };

  const loadActiveRequests = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/requests?status=active');
      if (res.data.success) setActiveRequests(res.data.requests || []);
    } catch (err) {
      console.error('Ошибка загрузки заявок:', err);
    }
  };

  const loadMasterCount = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/master/requests?count=1');
      if (res.data.success) setNewRequestsCount(res.data.count || 0);
    } catch (err) {
      console.error('Ошибка загрузки счётчика мастера:', err);
    }
  };

  const loadApplicationStatus = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/master/application-status');
      if (res.data.success) {
        setApplicationStatus(res.data.status || 'none');
        setRejectReason(res.data.rejectReason || '');
      }
    } catch (err) {
      console.error('Ошибка загрузки статуса заявки мастера:', err);
    }
  };

  if (loading) {
    return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  }

  const isHousingMaster = !!user.housingMasterProfile && user.housingMasterProfile.status === 'approved';

  // «Обслуживание жилья» — отдельный модуль, не зависит от наличия квартир (ЖКХ)
  const housingService = (
    <>
      {/* Секция Обслуживание */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <div className="flex items-center gap-2 mb-4">
          <Wrench className="w-5 h-5 text-purple-400" />
          <h3 className="text-lg font-bold text-white font-display">Обслуживание</h3>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => navigate('/domovoy/create-request')}
            className="col-span-2 bg-gradient-to-br from-purple-500/15 to-cyan-500/15 border border-purple-500/30 rounded-xl p-4 text-center hover:from-purple-500/25 hover:to-cyan-500/25 transition-all"
          >
            <div className="text-3xl mb-2">🛠️</div>
            <div className="font-bold text-white text-base">Создать заявку на ремонт</div>
            <div className="text-xs text-slate-400 mt-1">Сантехника, электрика, мелкий ремонт</div>
          </button>
          <button
            onClick={() => alert('Клининг скоро будет доступен')}
            className="bg-white/5 border border-white/10 rounded-xl p-4 text-center hover:bg-white/10 transition"
          >
            <div className="text-2xl mb-2">🧹</div>
            <div className="font-semibold text-white text-sm">Клининг</div>
            <div className="text-xs text-slate-400">Уборка квартир</div>
          </button>
          <button
            onClick={() => alert('Заявка на поверку счётчика скоро будет доступна')}
            className="bg-white/5 border border-white/10 rounded-xl p-4 text-center hover:bg-white/10 transition"
          >
            <div className="text-2xl mb-2">📅</div>
            <div className="font-semibold text-white text-sm">Заявка на поверку счётчика</div>
            <div className="text-xs text-slate-400">Отдельный процесс</div>
          </button>
        </div>

        {!isHousingMaster && applicationStatus === 'pending' && (
          <div className="w-full mt-3 py-3 bg-yellow-500/10 border border-yellow-500/30 text-yellow-300 rounded-xl font-medium text-center text-sm">
            Заявка на рассмотрении
          </div>
        )}
        {!isHousingMaster && applicationStatus === 'rejected' && (
          <div className="w-full mt-3 space-y-2">
            <div className="py-3 px-3 bg-red-500/10 border border-red-500/30 text-red-300 rounded-xl text-sm">
              Заявка отклонена{rejectReason ? `: ${rejectReason}` : ''}
            </div>
            <button
              onClick={() => navigate('/domovoy/master-apply')}
              className="w-full py-3 bg-white/5 border border-dashed border-purple-500/30 text-purple-300 rounded-xl font-medium hover:bg-purple-500/10 transition text-sm"
            >
              Подать новую заявку
            </button>
          </div>
        )}
        {!isHousingMaster && applicationStatus !== 'pending' && applicationStatus !== 'rejected' && (
          <button
            onClick={() => setShowMasterModal(true)}
            className="w-full mt-3 py-3 bg-white/5 border border-dashed border-purple-500/30 text-purple-300 rounded-xl font-medium hover:bg-purple-500/10 transition flex items-center justify-center gap-2 text-sm"
          >
            <Wrench className="w-4 h-4" />
            Хочу стать мастером
          </button>
        )}
        {/* 🆕 24.docx: вход в «Мой дом» (вкладка видна только approved-представителям) */}
        <button
          onClick={() => navigate('/domovoy/house')}
          className="w-full mt-3 py-3 bg-white/5 border border-dashed border-cyan-500/30 text-cyan-300 rounded-xl font-medium hover:bg-cyan-500/10 transition flex items-center justify-center gap-2 text-sm"
        >
          <Building2 className="w-4 h-4" />
          Мой дом — сбор показаний для ТСЖ
        </button>
      </div>

      {/* Панель мастера — видна всем одобренным мастерам, независимо от квартир */}
      {isHousingMaster && (
        <div className="glass rounded-xl p-5 border border-cyan-500/30">
          <div className="flex items-center gap-2 mb-4">
            <Wrench className="w-5 h-5 text-cyan-400" />
            <h3 className="text-lg font-bold text-white font-display">Панель мастера</h3>
          </div>
          <button
            onClick={() => navigate('/domovoy/master-requests')}
            className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold hover:shadow-lg hover:shadow-cyan-500/25 transition flex items-center justify-center gap-2"
          >
            Доступные заявки
            {newRequestsCount > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-full text-xs">
                {newRequestsCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Мои активные заявки — скрыт, если заявок нет */}
      {activeRequests.length > 0 && (
        <div className="glass rounded-xl p-5 border border-white/5">
          <div className="flex items-center gap-2 mb-4">
            <ClipboardList className="w-5 h-5 text-purple-400" />
            <h3 className="text-lg font-bold text-white font-display">Мои активные заявки</h3>
          </div>
          <div className="space-y-2">
            {activeRequests.map((req) => (
              <div
                key={req.id}
                onClick={() => navigate(`/domovoy/requests/${req.id}`)}
                className="bg-white/5 border border-white/10 rounded-xl p-3 cursor-pointer hover:border-purple-500/30 transition"
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold text-white text-sm">{req.category.name}</span>
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    req.priority === 'urgent' || req.priority === 'critical'
                      ? 'bg-red-500/20 text-red-400'
                      : 'bg-yellow-500/20 text-yellow-400'
                  }`}>
                    {req.priority === 'normal' ? 'Обычно' : req.priority === 'urgent' ? 'Срочно' : 'Критично'}
                  </span>
                </div>
                <div className="text-xs text-slate-400 line-clamp-2">{req.description}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const masterModal = showMasterModal ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={() => setShowMasterModal(false)}
    >
      <div
        className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-white font-display">Стань мастером обслуживания</h3>
          <button onClick={() => setShowMasterModal(false)} className="text-slate-400 hover:text-white transition" title="Закрыть">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-slate-400">
          Мастер получает заявки на ремонт в своём городе и откликается на них. После отклика
          заказчик видит ваш телефон и может выбрать вас для работы. Статусы заявки: отклик →
          выбран → выполнена. Расценки указываются отдельно для каждой категории.
        </p>
        <button
          onClick={() => { setShowMasterModal(false); navigate('/domovoy/master-apply'); }}
          className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition"
        >
          Подать заявку
        </button>
        <button
          onClick={() => setShowMasterModal(false)}
          className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition"
        >
          Закрыть
        </button>
      </div>
    </div>
  ) : null;

  // ===== СОСТОЯНИЕ A: новичок (нет квартир) =====
  if (apartments.length === 0) {
    return (
      <div className="space-y-5">
        <div className="text-center pt-2">
          <h2 className="text-2xl font-bold text-white mb-2 font-display">Зачем вам Домовой</h2>
          <p className="text-slate-400 text-sm">Учёт счётчиков и заявки на ремонт — без хлопот</p>
        </div>

        <div className="space-y-3">
          {[
            {
              icon: Bell,
              title: 'Напоминания о подаче',
              text: 'Подскажем за 3 дня до срока — не забудете и не получите начисление по нормативу.',
            },
            {
              icon: BarChart3,
              title: 'Расход и история',
              text: 'Видно, сколько и куда уходит ресурсов, по месяцам и квартирам.',
            },
            {
              icon: ClipboardList,
              title: 'Передача в УК в один клик',
              text: 'Скопируйте для управляющей компании текущие показания счетчиков без ручного переписывания.',
            },
            {
              icon: Wrench,
              title: 'Контроль поверки',
              text: 'Напомним о сроке поверки счётчика. В тарифе СМАРТ можно настроить автоматическую заявку на поверку (скоро).',
            },
          ].map((b) => (
            <div
              key={b.title}
              className="glass rounded-xl p-4 border border-white/5 flex gap-3"
            >
              <b.icon className="w-6 h-6 text-purple-400 flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">{b.title}</div>
                <div className="text-sm text-slate-400 mt-0.5">{b.text}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-neon-purple/10 border border-neon-purple/30 rounded-xl p-4">
          <p className="text-sm text-slate-300 flex items-start gap-2">
            <Home className="w-5 h-5 text-purple-400 flex-shrink-0 mt-0.5" />
            <span>
              <strong className="text-white">1 квартира — бесплатно.</strong> Несколько квартир — в тарифе СМАРТ (1990 ₽, разово) или по абонплате (100 ₽/мес).
            </span>
          </p>
          <button
            onClick={() => navigate('/smart-benefits')}
            className="mt-3 text-sm text-neon-cyan hover:underline"
          >
            Подробнее о СМАРТ →
          </button>
        </div>

        <button
          onClick={onAddMeter}
          className="w-full py-4 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition"
        >
          Добавить квартиру и счётчик
        </button>

        {housingService}
        {masterModal}
      </div>
    );
  }

  // ===== СОСТОЯНИЕ B: опытный (сводка + список + обслуживание) =====
  const currentApartment = apartments[currentAptIndex];
  const total = meters.length;
  const submitted = meters.filter((m) => m.isSubmittedCurrent).length;
  const allDone = total > 0 && submitted === total;

  // Баннер показаний: только за 3 дня до billingDay или при просрочке (иначе скрыт)
  const today = new Date();
  const daysUntilDeadline = currentApartment.billingDay - today.getDate();
  const showDeadlineBanner = !allDone && daysUntilDeadline <= 3;
  const deadlineText = allDone
    ? 'за текущий период'
    : daysUntilDeadline < 0
    ? `просрочено на ${-daysUntilDeadline} дн.`
    : daysUntilDeadline === 0
    ? 'сегодня последний день'
    : daysUntilDeadline === 1
    ? 'остался 1 день'
    : `осталось ${daysUntilDeadline} дн.`;

  const heroClass = allDone
    ? 'bg-green-500/10 border-green-500/30'
    : daysUntilDeadline < 0
    ? 'bg-red-500/10 border-red-500/30'
    : 'bg-yellow-500/10 border-yellow-500/30';
  const deadlineClass = allDone
    ? 'text-green-400'
    : daysUntilDeadline < 0
    ? 'text-red-400'
    : 'text-yellow-400';

  const nowMs = Date.now();
  const verificationAlerts = meters
    .filter((m) => m.nextVerificationDate)
    .map((m) => ({
      meter: m,
      days: Math.ceil(
        (new Date(m.nextVerificationDate as string).getTime() - nowMs) / 86400000
      ),
    }))
    .filter((x) => x.days <= VERIFICATION_WINDOW_DAYS);

  const byPeriod: Record<string, Reading[]> = {};
  for (const r of readings) {
    (byPeriod[r.periodKey] = byPeriod[r.periodKey] || []).push(r);
  }
  const periods = Object.keys(byPeriod).sort();
  const latestPeriod = periods[periods.length - 1];
  const prevPeriod = periods[periods.length - 2];

  const sumByType = (period?: string): Record<string, number> => {
    const sums: Record<string, number> = {};
    for (const r of (period ? byPeriod[period] : []) || []) {
      const t = r.meter.type;
      sums[t] = (sums[t] || 0) + (r.t1 - r.prevT1);
    }
    return sums;
  };

  const currentConsumption = sumByType(latestPeriod);
  const prevConsumption = sumByType(prevPeriod);
  const consumptionTypes = Object.keys(currentConsumption);

  return (
    <div className="space-y-4">
      {/* Переключатель квартир */}
      <div className="flex items-center justify-between glass rounded-xl p-4 border border-white/5">
        <button
          onClick={() => setCurrentAptIndex((i) => Math.max(0, i - 1))}
          disabled={currentAptIndex === 0}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/20 transition"
        >
          ‹
        </button>
        <div className="text-center flex-1">
          <div className="font-bold text-white text-lg">{currentApartment.comment}</div>
          <div className="text-sm text-slate-400">
            Подача до {currentApartment.billingDay}-го числа
          </div>
        </div>
        <button
          onClick={() => setCurrentAptIndex((i) => Math.min(apartments.length - 1, i + 1))}
          disabled={currentAptIndex === apartments.length - 1}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/20 transition"
        >
          ›
        </button>
      </div>

      {total === 0 ? (
        <div className="text-center py-8">
          <p className="text-slate-400 mb-4">В этой квартире пока нет счётчиков</p>
          <button
            onClick={onAddMeter}
            className="px-6 py-3 bg-neon-purple text-white rounded-xl font-bold hover:bg-purple-600 transition"
          >
            Добавить первый счётчик
          </button>
        </div>
      ) : (
        <>
          {/* Сводка: статус подачи + дедлайн (только за 3 дня или при просрочке) */}
          {(allDone || showDeadlineBanner) && (
            <div className={`rounded-xl p-5 border ${heroClass}`}>
              <div className="flex items-center justify-between mb-3 gap-2">
                <span className="font-bold text-white flex items-center gap-2">
                  {allDone ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-green-400" />
                      Все показания переданы
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-5 h-5 text-yellow-400" />
                      Пора подать показания ({total - submitted} шт.)
                    </>
                  )}
                </span>
                <span className={`text-sm font-medium ${deadlineClass}`}>{deadlineText}</span>
              </div>
              <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-neon-purple to-neon-cyan transition-all"
                  style={{ width: `${total ? (submitted / total) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Алерт поверки */}
          {verificationAlerts.length > 0 && (
            <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl p-4">
              <p className="text-orange-400 font-medium mb-2 flex items-center gap-2">
                <Wrench className="w-4 h-4" />
                Поверка счётчиков
              </p>
              <div className="space-y-1">
                {verificationAlerts.map(({ meter, days }) => (
                  <div key={meter.id} className="text-sm text-slate-300">
                    {meter.comment}:{' '}
                    {days < 0
                      ? `просрочена на ${-days} дн.`
                      : days === 0
                      ? 'сегодня'
                      : `через ${days} дн.`}{' '}
                    (до {formatDate(meter.nextVerificationDate as string)})
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Расход за период */}
          <div>
            <div className="text-sm text-slate-400 mb-2">
              Расход {latestPeriod ? `за ${latestPeriod}` : ''}
            </div>
            {consumptionTypes.length === 0 ? (
              <div className="glass rounded-xl p-4 border border-white/5 text-sm text-slate-500 text-center">
                Пока нет данных о расходе — внесите первые показания
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {consumptionTypes.map((type) => {
                  const m = resourceMeta(type);
                  const Icon = m.icon;
                  const cur = currentConsumption[type];
                  const prev = prevConsumption[type];
                  const hasPrev = prev !== undefined;
                  const delta = hasPrev ? cur - prev : 0;
                  return (
                    <div key={type} className="glass rounded-xl p-3 border border-white/5">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Icon className={`w-4 h-4 ${m.color || 'text-slate-400'}`} />
                        <span className="truncate">{m.name}</span>
                      </div>
                      <div className="text-xl font-bold text-white font-mono mt-1">
                        {cur.toFixed(1)}{' '}
                        <span className="text-xs text-slate-500 font-sans">{m.unit}</span>
                      </div>
                      {hasPrev && (
                        <div
                          className={`text-xs mt-1 ${
                            delta > 0
                              ? 'text-red-400'
                              : delta < 0
                              ? 'text-green-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {delta > 0 ? '↑' : delta < 0 ? '↓' : '='}{' '}
                          {Math.abs(delta).toFixed(1)} к прошлому
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Список счётчиков */}
          <div className="space-y-3">
            {meters.map((meter) => {
              const m = resourceMeta(meter.type);
              const Icon = m.icon;
              return (
                <div
                  key={meter.id}
                  className="glass rounded-xl p-4 border border-white/5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-6 h-6 flex-shrink-0 ${m.color || 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{meter.comment}</div>
                      <div className="text-sm text-slate-400">
                        Пред.: {meter.lastReadingT1 ?? meter.initialReading}
                      </div>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(meter.serialNumber)
                            .then(() => success(`Скопировано: ${meter.serialNumber}`))
                            .catch(() => showError('Не удалось скопировать'));
                        }}
                        className="text-xs text-neon-cyan hover:underline"
                        title="Скопировать серийный номер"
                      >
                        № {meter.serialNumber} 📋
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${
                        meter.isSubmittedCurrent
                          ? 'bg-green-500/20 text-green-400'
                          : 'bg-yellow-500/20 text-yellow-400'
                      }`}
                    >
                      {meter.isSubmittedCurrent ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          Передано
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          Ожидает
                        </>
                      )}
                    </span>
                    <button
                      onClick={onNavigateToInput}
                      className="px-3 py-1.5 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-lg text-sm font-medium hover:bg-neon-purple/30 transition"
                    >
                      Ввести
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {housingService}
      {masterModal}
    </div>
  );
}
