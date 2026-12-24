import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import {
  Building2, Pencil, Link2, Bell, FileSpreadsheet, X, Plus, Clock,
} from 'lucide-react';

interface HouseInfo {
  id: number;
  address: string;
  status: string;
  managementCompany: string | null;
  accountantEmail: string | null;
}
interface Application {
  houseId: number;
  address: string;
  status: string;
  reason: string | null;
}
interface ApartmentMeter {
  serialNumber: string;
  type: string | null;
  reading: number | null;
  submitted: boolean;
  submittedAt: string | null;
}
interface ApartmentRow {
  number: string;
  accountNumber: string | null;
  meters: ApartmentMeter[];
}

const TYPE_META: Record<string, { name: string; unit: string }> = {
  HWS: { name: 'ХВС', unit: 'м³' },
  GWS: { name: 'ГВС', unit: 'м³' },
  DRINKING_WATER: { name: 'Питьевая вода', unit: 'м³' },
  ELECTRICITY: { name: 'Электро', unit: 'кВт·ч' },
  GAS: { name: 'Газ', unit: 'м³' },
  HEAT: { name: 'Тепло', unit: 'Гкал' },
};
const typeMeta = (type: string | null) =>
  (type && TYPE_META[type]) || { name: type || 'Счётчик', unit: '' };

const currentPeriodKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const periodOptions = () => {
  const options: string[] = [];
  const d = new Date();
  for (let i = 0; i < 12; i++) {
    options.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setMonth(d.getMonth() - 1);
  }
  return options;
};
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

const aptStatus = (apt: ApartmentRow): 'submitted' | 'partial' | 'none' => {
  if (apt.meters.length === 0) return 'none';
  const submitted = apt.meters.filter((m) => m.submitted).length;
  if (submitted === apt.meters.length) return 'submitted';
  return submitted > 0 ? 'partial' : 'none';
};
const STATUS_META = {
  submitted: { label: 'Сдано', cls: 'bg-green-500/20 text-green-400' },
  partial: { label: 'Частично', cls: 'bg-yellow-500/20 text-yellow-400' },
  none: { label: 'Не сдано', cls: 'bg-red-500/20 text-red-400' },
};

// Значение по типу ресурса для строки таблицы
const cellValue = (apt: ApartmentRow, type: string) => {
  const meters = apt.meters.filter((m) => m.type === type);
  if (meters.length === 0) return <span className="text-slate-600">—</span>;
  const submitted = meters.filter((m) => m.submitted);
  if (submitted.length === 0) return <span title="Показание не сдано">⏳</span>;
  const sum = submitted.reduce((acc, m) => acc + (m.reading ?? 0), 0);
  return (
    <span className="text-white font-mono">
      {sum} <span className="text-xs text-slate-500">{TYPE_META[type].unit}</span> ✅
    </span>
  );
};

export default function House() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();

  const [loading, setLoading] = useState(true);
  const [house, setHouse] = useState<HouseInfo | null>(null);
  const [application, setApplication] = useState<Application | null>(null);
  const [period, setPeriod] = useState(currentPeriodKey());
  const [apartments, setApartments] = useState<ApartmentRow[]>([]);
  const [apartmentNumbers, setApartmentNumbers] = useState<string[]>([]);

  const [detailApt, setDetailApt] = useState<ApartmentRow | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({ managementCompany: '', accountantEmail: '' });
  const [showLink, setShowLink] = useState(false);
  const [linkForm, setLinkForm] = useState({ apartmentNumber: '', meterSerialNumber: '', accountNumber: '' });
  const [linking, setLinking] = useState(false);
  const [showRemind, setShowRemind] = useState(false);
  const [remindPeriod, setRemindPeriod] = useState(currentPeriodKey());
  const [reminding, setReminding] = useState(false);
  const [reportPeriod, setReportPeriod] = useState(currentPeriodKey());
  const [reportLoading, setReportLoading] = useState(false);

  const loadRole = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/houses/my-role');
      if (res.data.isRepresentative) {
        setHouse(res.data.house);
        setApplication(null);
      } else {
        setHouse(null);
        setApplication(res.data.application || null);
      }
    } catch {
      showError('Ошибка загрузки данных дома');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const loadReadings = useCallback(async (houseId: number, periodKey: string) => {
    try {
      const res = await apiClient.get(`/api/houses/${houseId}/readings`, { params: { period: periodKey } });
      if (res.data.success) setApartments(res.data.apartments);
    } catch {
      showError('Ошибка загрузки показаний');
    }
  }, [showError]);

  const loadApartmentNumbers = useCallback(async (houseId: number) => {
    try {
      const res = await apiClient.get(`/api/houses/${houseId}/apartments`);
      if (res.data.success) setApartmentNumbers(res.data.apartments);
    } catch {
      /* список нужен только для модалки привязки */
    }
  }, []);

  useEffect(() => { loadRole(); }, [loadRole]);

  useEffect(() => {
    if (house) {
      loadReadings(house.id, period);
      loadApartmentNumbers(house.id);
    }
  }, [house, period, loadReadings, loadApartmentNumbers]);

  const openEdit = () => {
    if (!house) return;
    setEditForm({
      managementCompany: house.managementCompany || '',
      accountantEmail: house.accountantEmail || '',
    });
    setShowEdit(true);
  };

  const saveEdit = async () => {
    if (!house) return;
    try {
      await apiClient.put(`/api/houses/${house.id}`, editForm);
      success('Данные дома обновлены');
      setShowEdit(false);
      loadRole();
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка сохранения');
    }
  };

  const openLink = (apartmentNumber?: string) => {
    setLinkForm({ apartmentNumber: apartmentNumber || '', meterSerialNumber: '', accountNumber: '' });
    setDetailApt(null);
    setShowLink(true);
  };

  const submitLink = async () => {
    if (!house) return;
    if (!linkForm.apartmentNumber || !linkForm.meterSerialNumber.trim()) {
      showError('Укажите квартиру и серийный номер счётчика');
      return;
    }
    setLinking(true);
    try {
      await apiClient.post(`/api/houses/${house.id}/link-meter`, linkForm);
      success('Счётчик привязан к квартире');
      setShowLink(false);
      loadReadings(house.id, period);
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка привязки');
    } finally {
      setLinking(false);
    }
  };

  const submitRemind = async () => {
    if (!house) return;
    setReminding(true);
    try {
      const res = await apiClient.post(`/api/houses/${house.id}/remind`, { period: remindPeriod });
      success(`Отправлено ${res.data.sentCount} из ${res.data.totalNotSubmitted}`);
      setShowRemind(false);
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка отправки напоминаний');
    } finally {
      setReminding(false);
    }
  };

  const downloadReport = async () => {
    if (!house) return;
    setReportLoading(true);
    try {
      const res = await apiClient.post(
        `/api/houses/${house.id}/report`,
        { period: reportPeriod, format: 'xlsx' },
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pokazaniya-dom-${house.id}-${reportPeriod}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      success('Отчёт скачан');
    } catch {
      showError('Ошибка формирования отчёта');
    } finally {
      setReportLoading(false);
    }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  // ===== Не представитель: статус заявки или приглашение создать дом =====
  if (!house) {
    return (
      <div className="space-y-5">
        <div className="text-center pt-4">
          <Building2 className="w-14 h-14 mx-auto mb-3 text-purple-400" />
          <h2 className="text-2xl font-bold text-white font-display">Мой дом</h2>
          <p className="text-slate-400 text-sm mt-2">
            Старший по дому собирает показания жильцов и формирует отчёт для бухгалтера ТСЖ.
            Приватность: телефоны и ФИО жильцов не раскрываются — связь только через серийные номера счётчиков.
          </p>
        </div>
        {application?.status === 'pending' && (
          <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 text-center">
            <Clock className="w-6 h-6 mx-auto mb-2 text-yellow-400" />
            <div className="text-yellow-300 font-medium">Заявка на рассмотрении</div>
            <div className="text-sm text-slate-400 mt-1">{application.address}</div>
            <div className="text-xs text-slate-500 mt-2">После одобрения администратором здесь появится панель дома</div>
          </div>
        )}
        {application?.status === 'rejected' && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-center">
            <div className="text-red-300 font-medium">Заявка отклонена</div>
            <div className="text-sm text-slate-400 mt-1">{application.address}</div>
            {application.reason && <div className="text-sm text-red-300 mt-2">Причина: {application.reason}</div>}
          </div>
        )}
        {application?.status !== 'pending' && (
          <button
            onClick={() => navigate('/domovoy/house/create')}
            className="w-full py-4 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5" />
            {application?.status === 'rejected' ? 'Подать новую заявку' : 'Создать дом'}
          </button>
        )}
      </div>
    );
  }

  // ===== Представитель approved-дома =====
  const totalMeters = apartments.reduce((acc, a) => acc + a.meters.length, 0);
  const submittedApts = apartments.filter((a) => aptStatus(a) === 'submitted').length;
  const notSubmittedApts = apartments.length - submittedApts;

  return (
    <div className="space-y-4">
      {/* Блок 1. Шапка дома */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-2xl">🏠</span>
              <h2 className="text-xl font-bold text-white font-display truncate">{house.address}</h2>
            </div>
            <div className="text-sm text-slate-400 mt-1">
              {house.managementCompany || 'Управляющая компания не указана'}
            </div>
            <div className="text-sm text-slate-400">
              Бухгалтер: {house.accountantEmail || 'не указан'}
            </div>
          </div>
          <button
            onClick={openEdit}
            className="shrink-0 px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-sm hover:bg-white/10 transition flex items-center gap-1.5"
          >
            <Pencil className="w-3.5 h-3.5" />
            Редактировать
          </button>
        </div>
      </div>

      {/* Блок 2. Статистика */}
      <div className="glass rounded-xl p-4 border border-white/5">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div className="text-2xl font-bold text-white">{apartments.length}</div>
            <div className="text-xs text-slate-400">Всего квартир</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-neon-cyan">{totalMeters}</div>
            <div className="text-xs text-slate-400">Привязано счётчиков</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-green-400">{submittedApts}</div>
            <div className="text-xs text-slate-400">Сдано за {period}</div>
          </div>
        </div>
        <div className="text-xs text-slate-500 text-center mt-2">
          Не сдано: {notSubmittedApts} кв.
        </div>
      </div>

      {/* Период + действия */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="px-3 py-2 bg-dark-900 border border-white/20 text-white rounded-lg text-sm outline-none focus:border-neon-cyan"
        >
          {periodOptions().map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <button
          onClick={() => openLink()}
          className="px-3 py-2 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-lg text-sm font-medium hover:bg-neon-purple/30 transition flex items-center gap-1.5"
        >
          <Link2 className="w-4 h-4" />
          Привязать счётчик
        </button>
        <button
          onClick={() => { setRemindPeriod(period); setShowRemind(true); }}
          className="px-3 py-2 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-sm hover:bg-white/10 transition flex items-center gap-1.5"
        >
          <Bell className="w-4 h-4" />
          Напомнить жильцам
        </button>
      </div>

      {/* Блок 3. Таблица квартир */}
      <div className="glass rounded-xl border border-white/5 overflow-x-auto">
        <table className="w-full text-left text-sm min-w-[560px]">
          <thead className="text-slate-400 text-xs uppercase border-b border-white/10">
            <tr>
              <th className="px-4 py-3">Квартира</th>
              <th className="px-4 py-3">ХВС</th>
              <th className="px-4 py-3">ГВС</th>
              <th className="px-4 py-3">Электро</th>
              <th className="px-4 py-3">Статус</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {apartments.map((apt) => {
              const status = STATUS_META[aptStatus(apt)];
              return (
                <tr
                  key={apt.number}
                  onClick={() => setDetailApt(apt)}
                  className="cursor-pointer hover:bg-white/5 transition"
                >
                  <td className="px-4 py-3 font-bold text-white">{apt.number}</td>
                  <td className="px-4 py-3">{cellValue(apt, 'HWS')}</td>
                  <td className="px-4 py-3">{cellValue(apt, 'GWS')}</td>
                  <td className="px-4 py-3">{cellValue(apt, 'ELECTRICITY')}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full ${status.cls}`}>{status.label}</span>
                  </td>
                </tr>
              );
            })}
            {apartments.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Квартиры не заявлены</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Блок 6. Отчёт для бухгалтера */}
      <div className="glass rounded-xl p-4 border border-white/5">
        <div className="flex items-center gap-2 mb-3">
          <FileSpreadsheet className="w-5 h-5 text-green-400" />
          <h3 className="font-bold text-white">Отчёт для бухгалтера</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportPeriod}
            onChange={(e) => setReportPeriod(e.target.value)}
            className="px-3 py-2 bg-dark-900 border border-white/20 text-white rounded-lg text-sm outline-none focus:border-neon-cyan"
          >
            {periodOptions().map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select
            disabled
            className="px-3 py-2 bg-dark-900 border border-white/20 text-slate-400 rounded-lg text-sm outline-none"
            title="Другие форматы скоро"
          >
            <option>Excel</option>
          </select>
          <button
            onClick={downloadReport}
            disabled={reportLoading}
            className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-bold hover:shadow-lg transition disabled:opacity-50"
          >
            {reportLoading ? 'Формирование...' : 'Скачать отчёт'}
          </button>
        </div>
      </div>

      {/* Модалка детализации квартиры */}
      {detailApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setDetailApt(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-md w-full space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Квартира {detailApt.number}</h3>
              <button onClick={() => setDetailApt(null)} className="text-slate-400 hover:text-white transition" title="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            {detailApt.accountNumber && (
              <div className="text-sm text-slate-400">Лицевой счёт: <span className="text-white font-mono">{detailApt.accountNumber}</span></div>
            )}
            {detailApt.meters.length === 0 ? (
              <div className="text-sm text-slate-400 text-center py-4">
                К квартире ещё не привязан ни один счётчик
              </div>
            ) : (
              <div className="space-y-2">
                {detailApt.meters.map((m) => {
                  const meta = typeMeta(m.type);
                  return (
                    <div key={m.serialNumber} className="bg-white/5 border border-white/10 rounded-lg p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white font-medium">{meta.name}</span>
                        <span className="text-xs text-slate-500 font-mono">№ {m.serialNumber}</span>
                      </div>
                      {m.submitted ? (
                        <div className="text-green-400 mt-1">
                          {m.reading} {meta.unit} — сдано {m.submittedAt ? formatDate(m.submittedAt) : ''}
                        </div>
                      ) : (
                        <div className="text-yellow-400 mt-1">Показание не сдано</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <button
              onClick={() => openLink(detailApt.number)}
              className="w-full py-2.5 bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 rounded-xl font-medium hover:bg-neon-purple/30 transition flex items-center justify-center gap-2 text-sm"
            >
              <Link2 className="w-4 h-4" />
              Привязать счётчик
            </button>
            <button
              onClick={() => { setDetailApt(null); setRemindPeriod(period); setShowRemind(true); }}
              className="w-full py-2.5 bg-white/10 text-slate-300 rounded-xl hover:bg-white/20 transition flex items-center justify-center gap-2 text-sm"
            >
              <Bell className="w-4 h-4" />
              Напомнить жильцам
            </button>
          </div>
        </div>
      )}

      {/* Модалка редактирования шапки */}
      {showEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setShowEdit(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Данные дома</h3>
              <button onClick={() => setShowEdit(false)} className="text-slate-400 hover:text-white transition" title="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Управляющая компания</label>
              <input
                value={editForm.managementCompany}
                onChange={(e) => setEditForm({ ...editForm, managementCompany: e.target.value })}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white outline-none transition"
                placeholder="ТСЖ Ромашка"
              />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Email бухгалтера</label>
              <input
                type="email"
                value={editForm.accountantEmail}
                onChange={(e) => setEditForm({ ...editForm, accountantEmail: e.target.value })}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white outline-none transition"
                placeholder="buh@tsj.ru"
              />
            </div>
            <button onClick={saveEdit} className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition">
              Сохранить
            </button>
          </div>
        </div>
      )}

      {/* Блок 4. Модалка привязки счётчика */}
      {showLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setShowLink(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Привязать счётчик</h3>
              <button onClick={() => setShowLink(false)} className="text-slate-400 hover:text-white transition" title="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Попросите жильца скопировать серийный номер счётчика в Домовом (кнопка «№ … 📋») и продиктовать его вам.
            </p>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Номер квартиры</label>
              <select
                value={linkForm.apartmentNumber}
                onChange={(e) => setLinkForm({ ...linkForm, apartmentNumber: e.target.value })}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white outline-none transition"
              >
                <option value="">Выберите квартиру</option>
                {apartmentNumbers.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Серийный номер счётчика</label>
              <input
                value={linkForm.meterSerialNumber}
                onChange={(e) => setLinkForm({ ...linkForm, meterSerialNumber: e.target.value })}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white font-mono outline-none transition"
                placeholder="12345"
              />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Лицевой счёт (опционально)</label>
              <input
                value={linkForm.accountNumber}
                onChange={(e) => setLinkForm({ ...linkForm, accountNumber: e.target.value })}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white font-mono outline-none transition"
                placeholder="1234567890"
              />
            </div>
            <button
              onClick={submitLink}
              disabled={linking}
              className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition disabled:opacity-50"
            >
              {linking ? 'Привязка...' : 'Привязать'}
            </button>
          </div>
        </div>
      )}

      {/* Блок 5. Модалка напоминания */}
      {showRemind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setShowRemind(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Напомнить жильцам</h3>
              <button onClick={() => setShowRemind(false)} className="text-slate-400 hover:text-white transition" title="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-400">
              Push-уведомление получат жильцы, не сдавшие показания за выбранный период. Не чаще 1 раза в день.
            </p>
            <div>
              <label className="text-sm text-slate-400 block mb-1">Период</label>
              <select
                value={remindPeriod}
                onChange={(e) => setRemindPeriod(e.target.value)}
                className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white outline-none transition"
              >
                {periodOptions().map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <button
              onClick={submitRemind}
              disabled={reminding}
              className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition disabled:opacity-50"
            >
              {reminding ? 'Отправка...' : 'Отправить напоминание'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}