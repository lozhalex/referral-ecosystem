import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../hooks/useToast';
import { apiClient } from '../api/client';
import {
  getDomovoyOverview, searchDomovoyUsers, getDomovoyReadings,
  editDomovoyApartment, editDomovoyMeter, editDomovoyReading,
  getVerificationQueue, getChangeRequests, approveChangeRequest, rejectChangeRequest,
  getDomovoyAchievements, grantDomovoyAchievement, resetDomovoyAchievement, getDomovoyLogs,
} from '../api/adminDomovoy';

interface Meter { id: number; type: string; comment: string; serialNumber: string; tariffType: string; initialReading: number; nextVerificationDate: string | null; }
interface Apartment { id: number; comment: string; billingDay: number; meters: Meter[]; }
interface UserRow { id: number; phone: string; rcbTariff: string; subscriptionPaid: boolean; phoneShareConsent: boolean; apartments: Apartment[]; }
interface Reading { id: number; periodKey: string; t1: number; t2: number | null; t3: number | null; prevT1: number; meter: { id: number; comment: string; type: string }; }
interface QueueItem { meterId: number; type: string; comment: string; serialNumber: string; nextVerificationDate: string; apartment: string; userId: number; phone: string | null; consent: boolean; }
interface ChangeRequest { id: number; readingId: number; requestedT1: number; reason: string; createdAt: string; reading: { periodKey: string; meter: { id: number; comment: string; type: string; userId: number } }; }
interface Achievement { code: string; title: string; description: string; icon: string; unlocked: boolean; unlockedAt: string | null; }
interface LogItem { id: number; action: string; entityType: string; entityId: number; targetUserId: number | null; oldData: string | null; newData: string | null; justification: string; createdAt: string; admin: { phone: string }; }
interface Stats { apartments: number; meters: number; readings: number; usersWithApartments: number; pendingRequests: number; submittedThisMonth: number; verificationDue: number; }
interface HouseApplication { id: number; address: string; city: string; managementCompany: string | null; apartmentCount: number; applicantPhone: string | null; createdAt: string; status: string; reason: string | null; }

type Tab = 'overview' | 'search' | 'verification' | 'requests' | 'houses' | 'achievements' | 'logs';
type EditTarget = { kind: 'apartment'; entity: Apartment } | { kind: 'meter'; entity: Meter } | { kind: 'reading'; entity: Reading };

const RESOURCE_ICON: Record<string, string> = { HWS: '💧', GWS: '🔴', DRINKING_WATER: '💧', ELECTRICITY: '⚡', GAS: '🔥', HEAT: '🔥' };
const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('ru-RU') : '—';

export default function AdminDomovoy() {
  const { success, error: showError } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<Stats | null>(null);
  const [phoneQuery, setPhoneQuery] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [houseApps, setHouseApps] = useState<HouseApplication[]>([]);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [justification, setJustification] = useState('');
  const [readingsUser, setReadingsUser] = useState<UserRow | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [achUser, setAchUser] = useState<UserRow | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [prompt, setPrompt] = useState<{ title: string; action: (j: string) => Promise<void> } | null>(null);
  const [promptJust, setPromptJust] = useState('');
  
  // 🆕 Счётчик pending-домов для бейджа на вкладке
  const [pendingCounts, setPendingCounts] = useState({ houses: 0 });

  useEffect(() => { 
    loadTab(); 
    
    // 🆕 Загрузка счётчика pending-домов
    apiClient.get('/api/admin/pending-counts')
      .then(res => { if (res.data.success) setPendingCounts({ houses: res.data.counts.houses || 0 }); })
      .catch(() => {});
      
  }, [tab]);

  const loadTab = async () => {
    setLoading(true);
    try {
      if (tab === 'overview') setStats((await getDomovoyOverview()).stats);
      else if (tab === 'verification') setQueue((await getVerificationQueue()).queue);
      else if (tab === 'requests') setRequests((await getChangeRequests()).requests);
      else if (tab === 'houses') setHouseApps((await apiClient.get('/api/admin/houses')).data.houses);
      else if (tab === 'logs') setLogs((await getDomovoyLogs()).logs);
    } catch {
      showError('Ошибка загрузки данных');
    } finally {
      setLoading(false);
    }
  };

  const doSearch = async () => {
    setLoading(true);
    try {
      setUsers((await searchDomovoyUsers(phoneQuery)).users);
    } catch {
      showError('Ошибка поиска');
    } finally {
      setLoading(false);
    }
  };

  const openEdit = (target: EditTarget) => {
    setEditTarget(target);
    setJustification('');
    if (target.kind === 'apartment') setEditForm({ comment: target.entity.comment, billingDay: String(target.entity.billingDay) });
    else if (target.kind === 'meter') setEditForm({ type: target.entity.type, comment: target.entity.comment, serialNumber: target.entity.serialNumber, tariffType: target.entity.tariffType, initialReading: String(target.entity.initialReading), nextVerificationDate: target.entity.nextVerificationDate ? target.entity.nextVerificationDate.slice(0, 10) : '' });
    else setEditForm({ t1: String(target.entity.t1), t2: target.entity.t2 != null ? String(target.entity.t2) : '', t3: target.entity.t3 != null ? String(target.entity.t3) : '' });
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    if (justification.trim().length < 10) { showError('Обоснование минимум 10 символов'); return; }
    try {
      if (editTarget.kind === 'apartment') {
        await editDomovoyApartment(editTarget.entity.id, { comment: editForm.comment, billingDay: Number(editForm.billingDay), justification });
      } else if (editTarget.kind === 'meter') {
        await editDomovoyMeter(editTarget.entity.id, { ...editForm, initialReading: Number(editForm.initialReading), nextVerificationDate: editForm.nextVerificationDate || null, justification });
      } else {
        await editDomovoyReading(editTarget.entity.id, { t1: Number(editForm.t1), t2: editForm.t2 === '' ? null : Number(editForm.t2), t3: editForm.t3 === '' ? null : Number(editForm.t3), justification });
      }
      success('Изменение сохранено и записано в аудит');
      setEditTarget(null);
      if (tab === 'search') doSearch();
      if (readingsUser) openReadings(readingsUser);
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка сохранения');
    }
  };

  const openReadings = async (user: UserRow) => {
    setReadingsUser(user);
    try { setReadings((await getDomovoyReadings(user.id)).readings); } catch { showError('Ошибка загрузки показаний'); }
  };

  const openAchievements = async (user: UserRow) => {
    setAchUser(user);
    try { setAchievements((await getDomovoyAchievements(user.id)).achievements); } catch { showError('Ошибка загрузки ачивок'); }
  };

  const askJustification = (title: string, action: (j: string) => Promise<void>) => {
    setPromptJust('');
    setPrompt({ title, action });
  };

  const confirmPrompt = async () => {
    if (!prompt) return;
    if (promptJust.trim().length < 10) { showError('Обоснование минимум 10 символов'); return; }
    try {
      await prompt.action(promptJust);
      success('Готово, записано в аудит');
      setPrompt(null);
      loadTab();
      if (achUser) openAchievements(achUser);
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка');
    }
  };

  // 🆕 24.docx: одобрение заявок на представительство дома
  const approveHouse = async (id: number) => {
    try {
      await apiClient.post(`/api/admin/houses/${id}/approve`);
      success('Заявка одобрена');
      loadTab();
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка одобрения');
    }
  };

  const rejectHouse = (id: number) => {
    askJustification('Отклонить заявку на дом', async (reason) => {
      await apiClient.post(`/api/admin/houses/${id}/reject`, { reason });
    });
  };

  const tabs: { key: Tab; label: string | React.ReactNode }[] = [
    { key: 'overview', label: '📊 Обзор' },
    { key: 'search', label: '🔍 Квартиры/Счётчики' },
    { key: 'verification', label: '🛠️ Поверка' },
    { key: 'requests', label: '📝 Заявки' },
    // 🆕 Вкладка "Заявки на дома" с бейджем
    { 
      key: 'houses', 
      label: (
        <>
          🏠 Заявки на дома
          {pendingCounts.houses > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full">
              {pendingCounts.houses}
            </span>
          )}
        </>
      ) 
    },
    { key: 'achievements', label: '🏆 Ачивки' },
    { key: 'logs', label: '📜 Аудит' },
  ];

  const HOUSE_STATUS: Record<string, { label: string; cls: string }> = {
    pending: { label: 'На рассмотрении', cls: 'bg-yellow-500/20 text-yellow-400' },
    approved: { label: 'Одобрена', cls: 'bg-green-500/20 text-green-400' },
    rejected: { label: 'Отклонена', cls: 'bg-red-500/20 text-red-400' },
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-4 mb-2">
        <button onClick={() => navigate('/admin')} className="flex items-center gap-2 text-gray-400 hover:text-white transition text-sm">
          <span>←</span> <span>В админ-панель</span>
        </button>
        <h1 className="text-2xl font-bold text-gray-100">Администрирование: Домовой</h1>
      </div>

      <div className="flex flex-wrap bg-slate-800 rounded-lg p-1 border border-white/10 gap-1">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition ${tab === t.key ? 'bg-cyan-600 text-white' : 'text-gray-400 hover:text-white'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {loading && <div className="text-center text-gray-400 py-6">Загрузка...</div>}

      {/* ОБЗОР */}
      {tab === 'overview' && stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Квартир', value: stats.apartments },
            { label: 'Счётчиков', value: stats.meters },
            { label: 'Показаний', value: stats.readings },
            { label: 'Пользователей с квартирами', value: stats.usersWithApartments },
            { label: 'Подано в этом месяце', value: stats.submittedThisMonth },
            { label: 'Заявок на изменение', value: stats.pendingRequests },
            { label: 'Требуют поверки (60 дн.)', value: stats.verificationDue },
          ].map(s => (
            <div key={s.label} className="bg-slate-900 border border-white/10 rounded-xl p-5">
              <div className="text-3xl font-bold text-cyan-400">{s.value}</div>
              <div className="text-sm text-gray-400 mt-1">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* ПОИСК / КОРРЕКТИРОВКИ */}
      {tab === 'search' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input value={phoneQuery} onChange={e => setPhoneQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()}
              placeholder="🔍 Поиск по телефону (можно часть номера)..."
              className="flex-1 px-4 py-3 bg-slate-900 border border-white/10 text-gray-100 rounded-xl focus:ring-2 focus:ring-cyan-500/50 outline-none placeholder-gray-500" />
            <button onClick={doSearch} className="px-5 py-3 bg-cyan-600 text-white rounded-xl font-medium hover:bg-cyan-500 transition">Найти</button>
          </div>
          {users.map(user => (
            <div key={user.id} className="bg-slate-900 border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="font-mono text-cyan-400 font-bold">{user.phone} <span className="text-gray-500 text-xs">id {user.id}</span></div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-1 rounded-full bg-purple-500/20 text-purple-300">{user.rcbTariff}</span>
                  {user.subscriptionPaid && <span className="px-2 py-1 rounded-full bg-green-500/20 text-green-300">абонплата</span>}
                  <span className={`px-2 py-1 rounded-full ${user.phoneShareConsent ? 'bg-green-500/20 text-green-300' : 'bg-gray-500/20 text-gray-400'}`}>
                    {user.phoneShareConsent ? 'согласие ✓' : 'согласия нет'}
                  </span>
                  <button onClick={() => openReadings(user)} className="px-3 py-1 bg-white/5 text-gray-300 rounded hover:bg-white/10 transition">Показания</button>
                  <button onClick={() => openAchievements(user)} className="px-3 py-1 bg-white/5 text-gray-300 rounded hover:bg-white/10 transition">Ачивки</button>
                </div>
              </div>
              {user.apartments.map(apt => (
                <div key={apt.id} className="border border-white/5 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-white font-medium">🏠 {apt.comment} <span className="text-gray-500 text-xs">подача до {apt.billingDay}-го</span></div>
                    <button onClick={() => openEdit({ kind: 'apartment', entity: apt })} className="text-xs bg-yellow-500/20 text-yellow-400 px-3 py-1 rounded hover:bg-yellow-500/30 transition">Изменить</button>
                  </div>
                  {apt.meters.map(m => (
                    <div key={m.id} className="flex items-center justify-between text-sm pl-3">
                      <div className="text-gray-300">{RESOURCE_ICON[m.type] || '📏'} {m.comment} <span className="text-gray-500 text-xs">нач. {m.initialReading} · поверка {fmtDate(m.nextVerificationDate)}</span></div>
                      <button onClick={() => openEdit({ kind: 'meter', entity: m })} className="text-xs bg-yellow-500/20 text-yellow-400 px-3 py-1 rounded hover:bg-yellow-500/30 transition">Изменить</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
          {!loading && users.length === 0 && <div className="text-center text-gray-500 py-6">Введите телефон и нажмите «Найти»</div>}
        </div>
      )}

      {/* ПОВЕРКА */}
      {tab === 'verification' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300 min-w-[700px]">
            <thead className="bg-slate-800 text-gray-400 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Счётчик</th>
                <th className="px-4 py-3">Квартира</th>
                <th className="px-4 py-3">Поверка до</th>
                <th className="px-4 py-3">Телефон для мастера</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {queue.map(q => (
                <tr key={q.meterId} className="hover:bg-white/5 transition">
                  <td className="px-4 py-3">{RESOURCE_ICON[q.type] || '📏'} {q.comment} <span className="text-gray-500 text-xs">№{q.serialNumber}</span></td>
                  <td className="px-4 py-3">{q.apartment}</td>
                  <td className="px-4 py-3 text-orange-400">{fmtDate(q.nextVerificationDate)}</td>
                  <td className="px-4 py-3 font-mono">
                    {q.consent ? <span className="text-cyan-400">{q.phone}</span> : <span className="text-gray-500 text-xs">нет согласия (СМАРТ + разрешение)</span>}
                  </td>
                </tr>
              ))}
              {queue.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-500">Нет счётчиков, требующих поверки в ближайшие 60 дней</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ЗАЯВКИ */}
      {tab === 'requests' && (
        <div className="space-y-3">
          {requests.map(r => (
            <div key={r.id} className="bg-slate-900 border border-white/10 rounded-xl p-4 flex items-center justify-between flex-wrap gap-3">
              <div>
                <div className="text-white font-medium">{RESOURCE_ICON[r.reading.meter.type] || '📏'} {r.reading.meter.comment} <span className="text-gray-500 text-xs">id пользователя {r.reading.meter.userId}</span></div>
                <div className="text-sm text-gray-400">Период {r.reading.periodKey} · новое значение <span className="text-cyan-400 font-mono">{r.requestedT1}</span></div>
                <div className="text-xs text-gray-500 mt-1">Причина: {r.reason}</div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => askJustification('Одобрить заявку', j => approveChangeRequest(r.id, j))} className="px-4 py-2 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition text-sm">Одобрить</button>
                <button onClick={() => askJustification('Отклонить заявку', j => rejectChangeRequest(r.id, j))} className="px-4 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition text-sm">Отклонить</button>
              </div>
            </div>
          ))}
          {requests.length === 0 && <div className="text-center text-gray-500 py-6">Нет заявок на рассмотрении</div>}
        </div>
      )}

      {/* ЗАЯВКИ НА ДОМА */}
      {tab === 'houses' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300 min-w-[800px]">
            <thead className="bg-slate-800 text-gray-400 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Адрес</th>
                <th className="px-4 py-3">Город</th>
                <th className="px-4 py-3">Заявитель</th>
                <th className="px-4 py-3">Квартир</th>
                <th className="px-4 py-3">Дата</th>
                <th className="px-4 py-3">Статус</th>
                <th className="px-4 py-3">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {houseApps.map(h => {
                const status = HOUSE_STATUS[h.status] || { label: h.status, cls: 'bg-gray-500/20 text-gray-400' };
                return (
                  <tr key={h.id} className="hover:bg-white/5 transition align-top">
                    <td className="px-4 py-3 text-white">🏠 {h.address}
                      {h.managementCompany && <div className="text-xs text-gray-500">{h.managementCompany}</div>}
                    </td>
                    <td className="px-4 py-3">{h.city}</td>
                    <td className="px-4 py-3 font-mono text-cyan-400">{h.applicantPhone || '—'}</td>
                    <td className="px-4 py-3">{h.apartmentCount}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-500">{fmtDate(h.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-full ${status.cls}`}>{status.label}</span>
                      {h.status === 'rejected' && h.reason && <div className="text-xs text-gray-500 mt-1">{h.reason}</div>}
                    </td>
                    <td className="px-4 py-3">
                      {h.status === 'pending' ? (
                        <div className="flex gap-2">
                          <button onClick={() => approveHouse(h.id)} className="px-3 py-1.5 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition text-xs">Одобрить</button>
                          <button onClick={() => rejectHouse(h.id)} className="px-3 py-1.5 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition text-xs">Отклонить</button>
                        </div>
                      ) : <span className="text-gray-600 text-xs">—</span>}
                    </td>
                  </tr>
                );
              })}
              {houseApps.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">Заявок на дома нет</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* АЧИВКИ */}
      {tab === 'achievements' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-400">Выберите пользователя во вкладке «Квартиры/Счётчики» → «Ачивки», либо найдите ниже:</p>
          <div className="flex gap-2">
            <input value={phoneQuery} onChange={e => setPhoneQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()} placeholder="Телефон пользователя..."
              className="flex-1 px-4 py-3 bg-slate-900 border border-white/10 text-gray-100 rounded-xl outline-none placeholder-gray-500" />
            <button onClick={doSearch} className="px-5 py-3 bg-cyan-600 text-white rounded-xl font-medium hover:bg-cyan-500 transition">Найти</button>
          </div>
          {users.map(u => (
            <div key={u.id} className="flex items-center justify-between bg-slate-900 border border-white/10 rounded-xl p-3">
              <span className="font-mono text-cyan-400">{u.phone}</span>
              <button onClick={() => openAchievements(u)} className="px-4 py-2 bg-white/5 text-gray-300 rounded-lg hover:bg-white/10 transition text-sm">Открыть ачивки</button>
            </div>
          ))}
        </div>
      )}

      {/* АУДИТ */}
      {tab === 'logs' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300 min-w-[800px]">
            <thead className="bg-slate-800 text-gray-400 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Дата</th>
                <th className="px-4 py-3">Админ</th>
                <th className="px-4 py-3">Действие</th>
                <th className="px-4 py-3">Объект</th>
                <th className="px-4 py-3">Обоснование</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {logs.map(l => (
                <tr key={l.id} className="hover:bg-white/5 transition align-top">
                  <td className="px-4 py-3 whitespace-nowrap text-gray-500">{new Date(l.createdAt).toLocaleString('ru-RU')}</td>
                  <td className="px-4 py-3 font-mono text-cyan-400">{l.admin?.phone}</td>
                  <td className="px-4 py-3">{l.action}</td>
                  <td className="px-4 py-3 text-gray-500">{l.entityType} #{l.entityId}</td>
                  <td className="px-4 py-3 text-gray-300">{l.justification}</td>
                </tr>
              ))}
              {logs.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-500">Журнал пуст</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* МОДАЛКА КОРРЕКТИРОВКИ */}
      {editTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setEditTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-white/10 flex justify-between items-center">
              <h3 className="font-bold text-gray-100">
                {editTarget.kind === 'apartment' ? 'Корректировка квартиры' : editTarget.kind === 'meter' ? 'Корректировка счётчика' : 'Корректировка показания'} #{editTarget.entity.id}
              </h3>
              <button onClick={() => setEditTarget(null)} className="text-gray-400 hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-3">
              {editTarget.kind === 'apartment' && (
                <>
                  <div><label className="text-xs text-gray-400 block mb-1">Комментарий</label>
                    <input className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.comment} onChange={e => setEditForm({ ...editForm, comment: e.target.value })} /></div>
                  <div><label className="text-xs text-gray-400 block mb-1">День подачи (1–28)</label>
                    <input type="number" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.billingDay} onChange={e => setEditForm({ ...editForm, billingDay: e.target.value })} /></div>
                </>
              )}
              {editTarget.kind === 'meter' && (
                <>
                  <div><label className="text-xs text-gray-400 block mb-1">Тип</label>
                    <select className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.type} onChange={e => setEditForm({ ...editForm, type: e.target.value })}>
                      {['HWS', 'GWS', 'DRINKING_WATER', 'ELECTRICITY', 'GAS', 'HEAT'].map(t => <option key={t} value={t} className="bg-slate-800">{t}</option>)}
                    </select></div>
                  <div><label className="text-xs text-gray-400 block mb-1">Комментарий</label>
                    <input className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.comment} onChange={e => setEditForm({ ...editForm, comment: e.target.value })} /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-xs text-gray-400 block mb-1">Серийный №</label>
                      <input className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.serialNumber} onChange={e => setEditForm({ ...editForm, serialNumber: e.target.value })} /></div>
                    <div><label className="text-xs text-gray-400 block mb-1">Начальное показание</label>
                      <input type="number" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.initialReading} onChange={e => setEditForm({ ...editForm, initialReading: e.target.value })} /></div>
                  </div>
                  <div><label className="text-xs text-gray-400 block mb-1">Дата поверки</label>
                    <input type="date" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.nextVerificationDate} onChange={e => setEditForm({ ...editForm, nextVerificationDate: e.target.value })} /></div>
                </>
              )}
              {editTarget.kind === 'reading' && (
                <div className="grid grid-cols-3 gap-3">
                  <div><label className="text-xs text-gray-400 block mb-1">T1</label>
                    <input type="number" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.t1} onChange={e => setEditForm({ ...editForm, t1: e.target.value })} /></div>
                  <div><label className="text-xs text-gray-400 block mb-1">T2</label>
                    <input type="number" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.t2} onChange={e => setEditForm({ ...editForm, t2: e.target.value })} /></div>
                  <div><label className="text-xs text-gray-400 block mb-1">T3</label>
                    <input type="number" className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={editForm.t3} onChange={e => setEditForm({ ...editForm, t3: e.target.value })} /></div>
                </div>
              )}
              <div>
                <label className="text-xs text-gray-400 block mb-1">Обоснование (обязательно, ≥10 символов) — пишется в аудит</label>
                <textarea rows={2} className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={justification} onChange={e => setJustification(e.target.value)} placeholder="Например: корректировка по заявлению пользователя №..." />
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={saveEdit} className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg transition">Сохранить</button>
                <button onClick={() => setEditTarget(null)} className="flex-1 py-2.5 bg-white/5 text-gray-300 rounded-lg font-medium hover:bg-white/10 transition border border-white/10">Отмена</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА ПОКАЗАНИЙ */}
      {readingsUser && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setReadingsUser(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-white/10 flex justify-between items-center sticky top-0 bg-slate-900">
              <h3 className="font-bold text-gray-100">Показания · {readingsUser.phone}</h3>
              <button onClick={() => setReadingsUser(null)} className="text-gray-400 hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-2">
              {readings.map(r => (
                <div key={r.id} className="flex items-center justify-between text-sm border border-white/5 rounded-lg p-3">
                  <div className="text-gray-300">{RESOURCE_ICON[r.meter.type] || '📏'} {r.meter.comment} <span className="text-gray-500">{r.periodKey}</span> · <span className="font-mono text-cyan-400">{r.t1}</span></div>
                  <button onClick={() => openEdit({ kind: 'reading', entity: r })} className="text-xs bg-yellow-500/20 text-yellow-400 px-3 py-1 rounded hover:bg-yellow-500/30 transition">Изменить</button>
                </div>
              ))}
              {readings.length === 0 && <div className="text-center text-gray-500 py-4">Показаний нет</div>}
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА АЧИВОК */}
      {achUser && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setAchUser(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-white/10 flex justify-between items-center sticky top-0 bg-slate-900">
              <h3 className="font-bold text-gray-100">Ачивки · {achUser.phone}</h3>
              <button onClick={() => setAchUser(null)} className="text-gray-400 hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-2">
              {achievements.map(a => (
                <div key={a.code} className="flex items-center justify-between border border-white/5 rounded-lg p-3">
                  <div className="text-gray-300">{a.unlocked ? a.icon : '🔒'} {a.title}</div>
                  {a.unlocked ? (
                    <button onClick={() => askJustification(`Сбросить «${a.title}»`, j => resetDomovoyAchievement(achUser.id, a.code, j))} className="text-xs bg-red-500/20 text-red-400 px-3 py-1 rounded hover:bg-red-500/30 transition">Сбросить</button>
                  ) : (
                    <button onClick={() => askJustification(`Выдать «${a.title}»`, j => grantDomovoyAchievement(achUser.id, a.code, j))} className="text-xs bg-green-500/20 text-green-400 px-3 py-1 rounded hover:bg-green-500/30 transition">Выдать</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА ОБОСНОВАНИЯ */}
      {prompt && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4" onClick={() => setPrompt(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-white/10"><h3 className="font-bold text-gray-100">{prompt.title}</h3></div>
            <div className="p-4 space-y-3">
              <label className="text-xs text-gray-400 block">Обоснование (обязательно, ≥10 символов) — пишется в аудит</label>
              <textarea rows={3} autoFocus className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none" value={promptJust} onChange={e => setPromptJust(e.target.value)} />
              <div className="flex gap-3">
                <button onClick={confirmPrompt} className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium">Подтвердить</button>
                <button onClick={() => setPrompt(null)} className="flex-1 py-2.5 bg-white/5 text-gray-300 rounded-lg font-medium border border-white/10">Отмена</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}