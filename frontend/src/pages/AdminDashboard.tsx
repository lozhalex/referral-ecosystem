import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { getAdminRcbRequests, approveRcbRequest } from '../api/rcb';
import ReferralTree from '../components/ReferralTree';
import ExportImport from '../components/ExportImport';
import AdminSupport from './admin/AdminSupport';

interface User {
  id: number;
  phone: string;
  role: string;
  balance: number;
  referralCount: number;
  subscriptionPaid: boolean;
  rcbTariff?: string;
  createdAt: string;
  housingMasterStatus?: string | null;
  mastersCount?: number;
  controllerCount?: number;
  eventOrganizerStatus?: string | null;  // 🆕
  tutorProfileStatus?: string | null;    // 🆕
}

interface UserDetail extends User {
  referredBy: { id: number; phone: string } | null;
  referrals: { id: number; phone: string; createdAt: string }[];
  transactions: { id: string; amount: number; type: string; description: string; createdAt: string }[];
  housingMasterProfile?: { id: number; status: string; cityId: number } | null;
  masters?: { id: number; name: string }[];
  eventsAsController?: { id: number; eventId: number }[];
  scannedTicketsCount?: number;
  pendingHousingApplication?: { id: number; status: string } | null;
  eventOrganizer?: { id: number; status: string } | null;
  tutorProfile?: { id: number; status: string } | null;
}

interface AuditLog {
  id: number;
  adminPhone: string;
  targetPhone: string;
  action: string;
  oldData: any;
  newData: any;
  createdAt: string;
}

interface RcbRequest {
  id: string;
  type: string;
  status: string;
  phone?: string;
  user?: { id: number; phone: string; role: string; rcbTariff: string };
  rcbId: string | null;
  rcbReferralLink: string | null;
  adminComment?: string | null;
  createdAt: string;
}

interface CurrentUser {
  userId: number;
  role: string;
  phone?: string;
}

const ROLE_LABELS: { [key: string]: string } = {
  user: 'Пользователь',
  admin: 'Администратор',
  SUPER_ADMIN: 'Супер-админ',
  cashier: 'Кассир',
  controller: 'Контроллер',
  service_master: 'Сервисмен СТО',
  event_organizer: 'Организатор мероприятий',
};

const ROLE_BADGE_CLASS: { [key: string]: string } = {
  user: 'bg-gray-500/20 text-gray-300',
  admin: 'bg-purple-500/20 text-purple-300',
  SUPER_ADMIN: 'bg-red-500/20 text-red-300',
  cashier: 'bg-blue-500/20 text-blue-300',
  controller: 'bg-indigo-500/20 text-indigo-300',
  service_master: 'bg-cyan-500/20 text-cyan-300',
  event_organizer: 'bg-pink-500/20 text-pink-300',
};

const RCB_TARIFF_LABELS: { [key: string]: string } = {
  none: 'Не активен',
  free: 'Free',
  smart: 'СМАРТ',
};

const RCB_TARIFF_BADGE: { [key: string]: string } = {
  none: 'bg-gray-500/20 text-gray-400',
  free: 'bg-blue-500/20 text-blue-300',
  smart: 'bg-green-500/20 text-green-300',
};

const BASE_ROLES = ['user', 'admin', 'SUPER_ADMIN'];

function ModuleRoles({ user }: { user: User }) {
  if (!BASE_ROLES.includes(user.role)) {
    return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-500/20 text-red-400 border border-red-500/30">⚠️ Требует конвертации</span>;
  }
  const badges: { label: string; cls: string }[] = [];
  if (user.housingMasterStatus === 'approved') badges.push({ label: 'Мастер жилья', cls: 'bg-cyan-500/20 text-cyan-300' });
  if ((user.mastersCount ?? 0) > 0) badges.push({ label: 'Мастер СТО', cls: 'bg-orange-500/20 text-orange-300' });
  if ((user.controllerCount ?? 0) > 0) badges.push({ label: 'Контролёр', cls: 'bg-purple-500/20 text-purple-300' });
  if (user.eventOrganizerStatus === 'approved') badges.push({ label: 'Организатор', cls: 'bg-pink-500/20 text-pink-300' });  // 🆕
  if (user.tutorProfileStatus === 'approved') badges.push({ label: 'Репетитор', cls: 'bg-emerald-500/20 text-emerald-300' });  // 🆕
  if (user.rcbTariff === 'smart') badges.push({ label: 'СМАРТ', cls: 'bg-green-500/20 text-green-300' });
  if (badges.length === 0) return <span className="text-gray-600">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {badges.map((b) => <span key={b.label} className={`px-2 py-1 text-xs font-semibold rounded-full ${b.cls}`}>{b.label}</span>)}
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'users' | 'tree' | 'logs' | 'rcb' | 'export' | 'support'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [searchPhone, setSearchPhone] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ amount: '', type: 'MANUAL_ADJUSTMENT', description: '' });
  const [adjustLoading, setAdjustLoading] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveForm, setMoveForm] = useState({ newReferredId: '' });
  const [moveLoading, setMoveLoading] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [roleForm, setRoleForm] = useState({ role: 'user' });
  const [roleLoading, setRoleLoading] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState('');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [alerts, setAlerts] = useState<{ largeAdjustments: any[]; frequentChanges: any[] } | null>(null);
  const [rcbRequests, setRcbRequests] = useState<RcbRequest[]>([]);
  const [rcbLoading, setRcbLoading] = useState(false);
  const [rcbApprovingId, setRcbApprovingId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [rcbTariffForm, setRcbTariffForm] = useState('none');
  const [rcbTariffLoading, setRcbTariffLoading] = useState(false);
  const [subscriptionForm, setSubscriptionForm] = useState(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [showAssignMaster, setShowAssignMaster] = useState(false);
  const [assignCityId, setAssignCityId] = useState<number | ''>('');
  const [assignCats, setAssignCats] = useState<Record<number, string>>({});
  const [assignExperience, setAssignExperience] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignCities, setAssignCities] = useState<{ id: number; name: string }[]>([]);
  const [assignCategories, setAssignCategories] = useState<{ id: number; name: string }[]>([]);
  const [showRevokeMaster, setShowRevokeMaster] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeLoading, setRevokeLoading] = useState(false);
  const [supportOpenCount, setSupportOpenCount] = useState(0);
  const [showAssignMasterSTO, setShowAssignMasterSTO] = useState(false);
  const [assignMasterSTOForm, setAssignMasterSTOForm] = useState({ name: '', contact: '' });
  const [assignMasterSTOLoading, setAssignMasterSTOLoading] = useState(false);

  const token = localStorage.getItem('token');

  useEffect(() => {
    if (!token) { navigate('/login'); return; }
    loadCurrentUser();
    if (activeTab === 'users') loadUsers();
    else if (activeTab === 'logs') loadLogs();
    else if (activeTab === 'rcb') loadRcbRequests();
    loadAlerts();
    loadSupportCount();
  }, [token, navigate, activeTab]);

  const loadCurrentUser = async () => {
    try {
      const res = await apiClient.get('/api/auth/me');
      if (res.data.success) {
        setCurrentUser({
          userId: res.data.user.id,
          role: res.data.user.role,
          phone: res.data.user.phone,
        });
      }
    } catch (err) {
      console.error('Failed to load current user:', err);
    }
  };

  const loadSupportCount = async () => {
    try {
      const res = await apiClient.get('/api/support/admin/tickets');
      if (res.data.success) {
        setSupportOpenCount(res.data.tickets.filter((t: any) => t.status === 'open').length);
      }
    } catch (err) {
      // тихо игнорируем
    }
  };

  const loadUsers = async (phone?: string) => {
    setLoading(true); setError('');
    try {
      const response = await apiClient.get('/api/admin/users', { params: phone ? { phone } : undefined });
      setUsers(response.data.users);
    } catch (err: any) { setError(err.response?.data?.message || 'Ошибка загрузки пользователей'); }
    finally { setLoading(false); }
  };

  const loadLogs = async () => {
    setLogsLoading(true); setError('');
    try {
      const response = await apiClient.get('/api/admin/tree/logs');
      setLogs(response.data.logs);
    } catch (err: any) { setError(err.response?.data?.message || 'Ошибка загрузки логов'); }
    finally { setLogsLoading(false); }
  };

  const loadRcbRequests = async () => {
    setRcbLoading(true); setError('');
    try {
      const response = await getAdminRcbRequests();
      setRcbRequests(response.requests || []);
    } catch (err: any) { setError(err.response?.data?.message || 'Ошибка загрузки заявок РЦБ'); }
    finally { setRcbLoading(false); }
  };

  const handleApproveRcb = async (requestId: string, userPhone: string) => {
    if (!window.confirm(`Подтвердить заявку для ${userPhone} и присвоить статус Партнера?`)) return;
    setRcbApprovingId(requestId);
    try {
      const res = await approveRcbRequest(requestId);
      if (res.success) {
        alert(res.message);
        loadRcbRequests();
        loadLogs();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка при одобрении');
    } finally {
      setRcbApprovingId(null);
    }
  };

  const loadAlerts = async () => {
    try {
      const response = await apiClient.get('/api/admin/alerts/balance');
      if (response.data.success) setAlerts(response.data.alerts);
    } catch (err) { console.error('Failed to load alerts', err); }
  };

  const handleSearch = (e: React.FormEvent) => { e.preventDefault(); loadUsers(searchPhone); };

  const loadUserDetail = async (userId: number) => {
    try {
      const response = await apiClient.get(`/api/admin/users/${userId}`);
      setSelectedUser(response.data.user);
      setRcbTariffForm(response.data.user.rcbTariff || 'none');
      setSubscriptionForm(!!response.data.user.subscriptionPaid);
    } catch (err: any) { setError(err.response?.data?.message || 'Ошибка загрузки деталей'); }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const numAmount = Number(adjustForm.amount);
    if (numAmount === 0) return alert('Сумма не может быть равна 0');
    if (adjustForm.description.trim().length < 10) return alert('Описание должно содержать минимум 10 символов');
    setAdjustLoading(true);
    try {
      await apiClient.post(`/api/admin/users/${selectedUser.id}/wallet/adjust`, {
        amount: numAmount, type: adjustForm.type, description: adjustForm.description.trim(),
      });
      alert('Баланс успешно обновлен!');
      setShowAdjustModal(false);
      setAdjustForm({ amount: '', type: 'MANUAL_ADJUSTMENT', description: '' });
      await loadUserDetail(selectedUser.id);
      loadAlerts();
    } catch (err: any) { alert(err.response?.data?.message || 'Ошибка при изменении баланса'); }
    finally { setAdjustLoading(false); }
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const newRefId = moveForm.newReferredId === '' ? null : Number(moveForm.newReferredId);
    setMoveLoading(true);
    try {
      await apiClient.post('/api/admin/tree/move', { targetUserId: selectedUser.id, newReferredById: newRefId });
      alert('Реферер успешно изменен!');
      setShowMoveModal(false); setMoveForm({ newReferredId: '' });
      await loadUserDetail(selectedUser.id);
    } catch (err: any) { alert(err.response?.data?.message || 'Ошибка при изменении реферера'); }
    finally { setMoveLoading(false); }
  };

  const handleRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if ((roleForm.role === 'admin' || roleForm.role === 'SUPER_ADMIN') && !window.confirm('Вы назначаете администратора. Подтвердите.')) return;
    setRoleLoading(true);
    try {
      await apiClient.put(`/api/admin/users/${selectedUser.id}/role`, { role: roleForm.role });
      alert(`Роль успешно изменена на ${ROLE_LABELS[roleForm.role] || roleForm.role}!`);
      setShowRoleModal(false);
      await loadUserDetail(selectedUser.id);
      loadUsers();
    } catch (err: any) { alert(err.response?.data?.message || 'Ошибка при смене роли'); }
    finally { setRoleLoading(false); }
  };

  const handleResetPassword = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`Вы уверены, что хотите сбросить пароль для ${selectedUser.phone}?`)) return;
    setResetLoading(true);
    try {
      const response = await apiClient.post(`/api/admin/users/${selectedUser.id}/reset-password`, {});
      setGeneratedPassword(response.data.newPassword);
      setShowResetModal(true);
    } catch (err: any) { alert(err.response?.data?.message || 'Ошибка при сбросе пароля'); }
    finally { setResetLoading(false); }
  };

  const handleRcbTariffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (currentUser?.userId === selectedUser.id) {
      return alert('Нельзя изменить настройки собственного аккаунта');
    }
    setRcbTariffLoading(true);
    try {
      const res = await apiClient.put(`/api/admin/users/${selectedUser.id}/rcb-tariff`, { rcbTariff: rcbTariffForm });
      if (res.data.success) {
        alert(res.data.message);
        await loadUserDetail(selectedUser.id);
        loadUsers();
        loadLogs();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка при изменении тарифа РЦБ');
    } finally {
      setRcbTariffLoading(false);
    }
  };

  const openAssignMaster = async () => {
    setShowAssignMaster(true);
    setAssignCityId(''); setAssignCats({}); setAssignExperience('');
    try {
      const [c, cat] = await Promise.all([apiClient.get('/api/cities'), apiClient.get('/api/housing-service/categories')]);
      setAssignCities(c.data.cities || []);
      setAssignCategories(cat.data.categories || []);
      if (c.data.cities?.length) setAssignCityId(c.data.cities[0].id);
    } catch { /* справочники не загрузились */ }
  };

  const handleAssignMaster = async () => {
    if (!selectedUser) return;
    const ids = Object.keys(assignCats).map(Number);
    if (!assignCityId || ids.length === 0) return alert('Выберите город и хотя бы одну категорию');
    for (const id of ids) {
      const p = Number(assignCats[id]);
      if (!assignCats[id] || Number.isNaN(p) || p < 100) return alert('Расценка каждой категории должна быть ≥100 ₽');
    }
    setAssignLoading(true);
    try {
      const res = await apiClient.post(`/api/admin/housing-service/users/${selectedUser.id}/master-profile`, {
        cityId: Number(assignCityId),
        categories: ids.map((id) => ({ categoryId: id, pricePerHour: Number(assignCats[id]) })),
        experience: assignExperience.trim(),
      });
      if (res.data.success) { alert('Мастер жилья назначен'); setShowAssignMaster(false); await loadUserDetail(selectedUser.id); }
      else alert(res.data.message || 'Ошибка назначения');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      alert(e.response?.data?.message || 'Ошибка сервера');
    } finally { setAssignLoading(false); }
  };

  const handleRevokeMaster = async () => {
    if (!selectedUser?.housingMasterProfile) return;
    if (revokeReason.trim().length < 10) return alert('Причина отзыва: минимум 10 символов');
    setRevokeLoading(true);
    try {
      const res = await apiClient.post(`/api/admin/housing-service/master-profiles/${selectedUser.housingMasterProfile.id}/revoke`, { reason: revokeReason.trim() });
      if (res.data.success) { alert('Мастер жилья отозван'); setShowRevokeMaster(false); setRevokeReason(''); await loadUserDetail(selectedUser.id); }
      else alert(res.data.message || 'Ошибка отзыва');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      alert(e.response?.data?.message || 'Ошибка сервера');
    } finally { setRevokeLoading(false); }
  };

  // 🆕 Назначение мастера СТО
  const handleAssignMasterSTO = async () => {
    if (!selectedUser) return;
    if (!assignMasterSTOForm.name.trim() || assignMasterSTOForm.name.trim().length < 2) {
      return alert('Укажите имя мастера (минимум 2 символа)');
    }
    setAssignMasterSTOLoading(true);
    try {
      const res = await apiClient.post(`/api/admin/auto/users/${selectedUser.id}/master`, {
        name: assignMasterSTOForm.name.trim(),
        contact: assignMasterSTOForm.contact.trim(),
      });
      if (res.data.success) {
        alert('Мастер СТО назначен');
        setShowAssignMasterSTO(false);
        setAssignMasterSTOForm({ name: '', contact: '' });
        await loadUserDetail(selectedUser.id);
      } else {
        alert(res.data.message || 'Ошибка назначения');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка сервера');
    } finally {
      setAssignMasterSTOLoading(false);
    }
  };

  // 🆕 Отзыв мастера СТО
  const handleRevokeMasterSTO = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`Отозвать мастера СТО у ${selectedUser.phone}?`)) return;
    try {
      const res = await apiClient.delete(`/api/admin/auto/users/${selectedUser.id}/master`);
      if (res.data.success) {
        alert('Мастер СТО отозван');
        await loadUserDetail(selectedUser.id);
      } else {
        alert(res.data.message || 'Ошибка отзыва');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка сервера');
    }
  };

  // 🆕 Назначение организатора мероприятий
  const handleAssignOrganizer = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`Назначить ${selectedUser.phone} организатором мероприятий? Он сможет создавать и редактировать свои события.`)) return;
    try {
      const res = await apiClient.post(`/api/admin/events/users/${selectedUser.id}/organizer`);
      if (res.data.success) {
        alert('Организатор мероприятий назначен');
        await loadUserDetail(selectedUser.id);
      } else {
        alert(res.data.message || 'Ошибка назначения');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка сервера');
    }
  };

  // 🆕 Отзыв организатора мероприятий
  const handleRevokeOrganizer = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`Отозвать организатора мероприятий у ${selectedUser.phone}? Его права на создание событий будут сняты.`)) return;
    try {
      const res = await apiClient.post(`/api/admin/events/organizers/${selectedUser.id}/revoke`);
      if (res.data.success) {
        alert('Организатор мероприятий отозван');
        await loadUserDetail(selectedUser.id);
      } else {
        alert(res.data.message || 'Ошибка отзыва');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка сервера');
    }
  };

  const handleSubscriptionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (currentUser?.userId === selectedUser.id) {
      return alert('Нельзя изменить настройки собственного аккаунта');
    }
    setSubscriptionLoading(true);
    try {
      const res = await apiClient.put(`/api/admin/users/${selectedUser.id}/subscription`, { subscriptionPaid: subscriptionForm });
      if (res.data.success) {
        alert(res.data.message);
        await loadUserDetail(selectedUser.id);
        loadUsers();
        loadLogs();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка при изменении абонплаты');
    } finally {
      setSubscriptionLoading(false);
    }
  };

  const handleExportLogs = async () => {
    try {
      const response = await apiClient.get('/api/admin/tree/logs/export', { responseType: 'blob' });
      if (response.data.type === 'application/json') {
        const text = await response.data.text();
        const errorJson = JSON.parse(text);
        alert(errorJson.message || 'Ошибка сервера при экспорте');
        return;
      }
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `tree_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { document.body.removeChild(link); window.URL.revokeObjectURL(url); }, 100);
    } catch (err: any) { console.error('Export error:', err); alert('Ошибка при экспорте логов'); }
  };

  const handleExportTree = async () => {
    try {
      const response = await apiClient.get('/api/admin/tree/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `tree_backup_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { document.body.removeChild(link); window.URL.revokeObjectURL(url); }, 100);
    } catch (err) { alert('Ошибка при экспорте дерева'); }
  };

  const handleImportTree = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.confirm('ВНИМАНИЕ! Это действие перезапишет текущую структуру дерева рефералов данными из файла. Продолжить?')) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setImportLoading(true);
    try {
      const text = await file.text();
      const jsonData = JSON.parse(text);
      const response = await apiClient.post('/api/admin/tree/import', jsonData);
      alert(response.data.message || 'Дерево успешно восстановлено!');
      setShowImportModal(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      loadLogs();
    } catch (err: any) { alert(err.response?.data?.message || 'Ошибка при импорте дерева'); if (fileInputRef.current) fileInputRef.current.value = ''; }
    finally { setImportLoading(false); }
  };

  const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString('ru-RU');
  const formatDateTime = (dateString: string) => new Date(dateString).toLocaleString('ru-RU');
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  if (!token) return null;

  return (
    <div className="min-h-screen bg-slate-950 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {alerts && (alerts.largeAdjustments.length > 0 || alerts.frequentChanges.length > 0) && (
          <div className="mb-6 bg-red-500/10 border-l-4 border-red-500 p-4 rounded-r-lg">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3 flex-1">
                <div className="flex-shrink-0">
                  <svg className="h-6 w-6 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-red-400 mb-2">⚠️ Обнаружены подозрительные операции с балансом</h3>
                </div>
              </div>
              <button onClick={() => setAlerts(null)} className="ml-4 px-3 py-1 bg-red-500/20 text-red-300 text-xs font-semibold rounded hover:bg-red-500/30 transition">Разобрался ✓</button>
            </div>
          </div>
        )}

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-100">Админ-панель</h1>
          <p className="mt-2 text-gray-400">Центр управления экосистемой</p>
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <button onClick={() => navigate('/admin/auto')} className="flex flex-col items-center justify-center gap-2 p-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl shadow-md hover:shadow-lg transition font-bold text-base">
              <span className="text-2xl">🚗</span>
              <span>Помощник автомобилиста</span>
            </button>
            <button onClick={() => navigate('/admin/events')} className="flex flex-col items-center justify-center gap-2 p-4 bg-indigo-600 text-white rounded-xl shadow-md hover:bg-indigo-700 transition font-bold text-base">
              <span className="text-2xl">🎟️</span>
              <span>Мероприятия</span>
            </button>
            <button onClick={() => navigate('/admin/domovoy')} className="flex flex-col items-center justify-center gap-2 p-4 bg-orange-600 text-white rounded-xl shadow-md hover:bg-orange-700 transition font-bold text-base">
              <span className="text-2xl">🏠</span>
              <span>Домовой</span>
            </button>
            <button onClick={() => navigate('/admin/housing')} className="flex flex-col items-center justify-center gap-2 p-4 bg-teal-600 text-white rounded-xl shadow-md hover:bg-teal-700 transition font-bold text-base">
              <span className="text-2xl">🛠️</span>
              <span>Обслуживание жилья</span>
            </button>
            <button onClick={() => navigate('/admin/tutor')} className="flex flex-col items-center justify-center gap-2 p-4 bg-emerald-600 text-white rounded-xl shadow-md hover:bg-emerald-700 transition font-bold text-base">
              <span className="text-2xl">📚</span>
              <span>Репетиторы</span>
            </button>
            <button onClick={() => navigate('/admin/projects')} className="flex flex-col items-center justify-center gap-2 p-4 bg-amber-600 text-white rounded-xl shadow-md hover:bg-amber-700 transition font-bold text-base">
              <span className="text-2xl">🚀</span>
              <span>Совместные проекты</span>
            </button>
            <button onClick={() => { setActiveTab('support'); navigate('/admin'); }} className="relative flex flex-col items-center justify-center gap-2 p-4 bg-cyan-700 text-white rounded-xl shadow-md hover:bg-cyan-600 transition font-bold text-base">
              <span className="text-2xl">🎧</span>
              <span>Поддержка</span>
              {supportOpenCount > 0 && (
                <span className="absolute top-2 right-2 min-w-[20px] h-5 px-1 flex items-center justify-center bg-red-500 text-white text-xs font-bold rounded-full">
                  {supportOpenCount}
                </span>
              )}
            </button>
            <button onClick={() => navigate('/profile')} className="flex flex-col items-center justify-center gap-2 p-4 bg-slate-800 border border-white/10 text-gray-300 rounded-xl shadow-sm hover:bg-slate-700 transition font-bold text-base">
              <span className="text-2xl">👤</span>
              <span>В профиль</span>
            </button>
          </div>
        </div>

        <div className="flex border-b border-white/10 mb-6 overflow-x-auto">
          <button onClick={() => setActiveTab('users')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap ${activeTab === 'users' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>👥 Пользователи</button>
          <button onClick={() => setActiveTab('tree')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap ${activeTab === 'tree' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>🌳 Визуальное дерево</button>
          <button onClick={() => setActiveTab('logs')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap ${activeTab === 'logs' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>📋 Аудит</button>
          <button onClick={() => setActiveTab('rcb')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap ${activeTab === 'rcb' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>🌉 Заявки РЦБ</button>
          <button onClick={() => setActiveTab('support')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap flex items-center gap-2 ${activeTab === 'support' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>
            🎧 Поддержка
            {supportOpenCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center bg-red-500 text-white text-xs font-bold rounded-full">
                {supportOpenCount}
              </span>
            )}
          </button>
          <button onClick={() => setActiveTab('export')} className={`px-6 py-3 font-medium text-sm rounded-t-lg transition whitespace-nowrap ${activeTab === 'export' ? 'bg-slate-800 text-cyan-400 border-t border-l border-r border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-slate-800/50'}`}>💾 Экспорт/Импорт</button>
        </div>

        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6">{error}</div>}

        {activeTab === 'users' && (
          <>
            <div className="bg-slate-900 border border-white/10 rounded-lg p-6 mb-6">
              <form onSubmit={handleSearch} className="flex gap-4">
                <input type="text" value={searchPhone} onChange={(e) => setSearchPhone(e.target.value)} placeholder="Поиск по телефону" className="flex-1 px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none" />
                <button type="submit" className="px-6 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg transition">Найти</button>
                <button type="button" onClick={() => { setSearchPhone(''); loadUsers(); }} className="px-6 py-2 bg-slate-700 text-gray-300 rounded-lg hover:bg-slate-600 transition">Сбросить</button>
              </form>
            </div>
            <div className="bg-slate-900 border border-white/10 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-white/5">
                  <thead className="bg-slate-800">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">ID</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Телефон</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Роль</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Тариф РЦБ</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Абонплата</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Баланс</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Рефералы</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Дата</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Действия</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {loading ? <tr><td colSpan={9} className="px-6 py-4 text-center text-gray-500">Загрузка...</td></tr> : users.length === 0 ? <tr><td colSpan={9} className="px-6 py-4 text-center text-gray-500">Не найдено</td></tr> : users.map((user) => (
                      <tr key={user.id} className="hover:bg-white/5 transition">
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{user.id}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300 font-mono">
                          {user.phone}
                          {user.role === 'SUPER_ADMIN' && <span className="text-purple-400 font-bold"> (SA)</span>}
                          {user.role === 'admin' && <span className="text-blue-400 font-bold"> (а)</span>}
                        </td>
                        <td className="px-6 py-4">
                          <ModuleRoles user={user} />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${RCB_TARIFF_BADGE[user.rcbTariff || 'none'] || RCB_TARIFF_BADGE.none}`}>
                            {RCB_TARIFF_LABELS[user.rcbTariff || 'none'] || 'Не активен'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {user.subscriptionPaid ? (
                            <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-500/20 text-green-300">✅ Включена</span>
                          ) : (
                            <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-500/20 text-gray-400">⚪ Выключена</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{user.balance} ₽</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{user.referralCount}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(user.createdAt)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm"><button onClick={() => loadUserDetail(user.id)} className="text-cyan-400 hover:text-cyan-300 font-medium">Подробнее</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activeTab === 'tree' && <ReferralTree />}
        {activeTab === 'support' && <AdminSupport />}

        {activeTab === 'rcb' && (
          <div className="bg-slate-900 border border-white/10 rounded-lg overflow-hidden">
            <div className="p-6 border-b border-white/10">
              <h2 className="text-lg font-semibold text-gray-100">Заявки на активацию статуса Партнера РЦБ (1990 ₽)</h2>
              <p className="text-sm text-gray-400 mt-1">Проверьте факт оплаты в системе РЦБ перед одобрением.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-white/5">
                <thead className="bg-slate-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Телефон</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">ID в РЦБ</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Ссылка РЦБ</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Дата заявки</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rcbLoading ? <tr><td colSpan={6} className="px-6 py-4 text-center text-gray-500">Загрузка...</td></tr> : rcbRequests.length === 0 ? <tr><td colSpan={6} className="px-6 py-4 text-center text-gray-500">Нет активных заявок</td></tr> : rcbRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-white/5 transition">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{req.id}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-300 font-mono">{req.user?.phone || req.phone}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400">{req.rcbId || '-'}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-cyan-400 truncate max-w-xs">
                        {req.rcbReferralLink ? <a href={req.rcbReferralLink} target="_blank" rel="noopener noreferrer" className="hover:underline">{req.rcbReferralLink}</a> : '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDateTime(req.createdAt)}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <button
                          onClick={() => handleApproveRcb(req.id, req.user?.phone || req.phone || '')}
                          disabled={rcbApprovingId === req.id}
                          className="px-3 py-1.5 bg-green-500/20 text-green-300 text-xs font-semibold rounded-lg hover:bg-green-500/30 transition disabled:opacity-50 flex items-center gap-1"
                        >
                          {rcbApprovingId === req.id ? 'Обработка...' : '✅ Одобрить'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="bg-slate-900 border border-white/10 rounded-lg overflow-hidden">
            <div className="p-6 border-b border-white/10 flex flex-wrap gap-3 justify-between items-center">
              <h2 className="text-lg font-semibold text-gray-100">Журнал аудита</h2>
              <div className="flex gap-3">
                <button onClick={handleExportTree} className="px-4 py-2 bg-blue-500/20 text-blue-300 rounded-lg hover:bg-blue-500/30 transition flex items-center gap-2">💾 Скачать backup дерева (JSON)</button>
                <button onClick={() => setShowImportModal(true)} className="px-4 py-2 bg-amber-500/20 text-amber-300 rounded-lg hover:bg-amber-500/30 transition flex items-center gap-2">📤 Восстановить из backup (JSON)</button>
                <button onClick={handleExportLogs} className="px-4 py-2 bg-green-500/20 text-green-300 rounded-lg hover:bg-green-500/30 transition flex items-center gap-2">📥 Скачать логи (CSV)</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-white/5">
                <thead className="bg-slate-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Дата</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Админ</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Цель</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Действие</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Данные</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {logsLoading ? <tr><td colSpan={6} className="px-6 py-4 text-center text-gray-500">Загрузка...</td></tr> : logs.length === 0 ? <tr><td colSpan={6} className="px-6 py-4 text-center text-gray-500">Записей нет</td></tr> : logs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/5 transition">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{log.id}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDateTime(log.createdAt)}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{log.adminPhone}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{log.targetPhone || 'ВСЕ'}</td>
                      <td className="px-6 py-4 whitespace-nowrap"><span className={`px-2 py-1 text-xs font-semibold rounded-full ${log.action === 'MOVE' ? 'bg-yellow-500/20 text-yellow-300' : log.action === 'IMPORT' ? 'bg-red-500/20 text-red-300' : log.action === 'MEMBERSHIP_TOGGLE' ? 'bg-blue-500/20 text-blue-300' : log.action === 'RCB_APPROVE' ? 'bg-green-500/20 text-green-300' : 'bg-gray-500/20 text-gray-300'}`}>{log.action}</span></td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-400 font-mono max-w-xs truncate" title={JSON.stringify(log.newData || log.oldData)}>{log.newData ? JSON.stringify(log.newData) : (log.oldData ? JSON.stringify(log.oldData) : '-')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'export' && <ExportImport />}

        {selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6">
                <div className="flex justify-between items-start mb-6">
                  <h2 className="text-2xl font-bold text-gray-100">Карточка пользователя</h2>
                  <button onClick={() => { setSelectedUser(null); setShowMoveModal(false); setShowRoleModal(false); setShowResetModal(false); }} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button>
                </div>
                <div className="space-y-4">
                  <div><label className="text-sm font-medium text-gray-400">ID</label><p className="text-gray-100">{selectedUser.id}</p></div>
                  <div><label className="text-sm font-medium text-gray-400">Телефон</label><p className="text-gray-100 font-mono">{selectedUser.phone}</p></div>
                  <div><label className="text-sm font-medium text-gray-400">Роль</label>
                    <p className="text-gray-100">
                      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${ROLE_BADGE_CLASS[selectedUser.role] || 'bg-gray-500/20 text-gray-300'}`}>
                        {ROLE_LABELS[selectedUser.role] || selectedUser.role}
                      </span>
                    </p>
                  </div>
                  <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4 space-y-2">
                    <label className="text-sm font-medium text-gray-400 block">Модульные роли (по профилям)</label>
                    <div className="text-sm text-gray-300 space-y-1">
                      <div>{selectedUser.housingMasterProfile?.status === 'approved' ? '✅ Мастер жилья' : '❌ Мастер жилья'}</div>
                      <div>{(selectedUser.masters?.length ?? 0) > 0 ? '✅ Мастер СТО' : '❌ Мастер СТО'}</div>
                      <div>{(selectedUser.eventsAsController?.length ?? 0) > 0 ? '✅ Контролёр событий' : '❌ Контролёр событий'}</div>
                      <div>{(selectedUser.scannedTicketsCount ?? 0) > 0 ? '✅ Кассир (сканы билетов)' : '❌ Кассир'}</div>
                      <div>{selectedUser.eventOrganizer?.status === 'approved' ? '✅ Организатор мероприятий' : '❌ Организатор мероприятий'}</div>
                      <div>{selectedUser.tutorProfile?.status === 'approved' ? '✅ Репетитор' : '❌ Репетитор'}</div>
                      <div>{selectedUser.rcbTariff === 'smart' ? '✅ СМАРТ' : '❌ СМАРТ'}</div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10 mt-2">
                      {selectedUser.pendingHousingApplication && (
                        <button onClick={() => navigate('/admin/housing')} className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-bold hover:bg-green-700 transition">Одобрить мастера жилья</button>
                      )}
                      {selectedUser.housingMasterProfile?.status === 'approved' ? (
                        <button onClick={() => { setShowRevokeMaster(true); setRevokeReason(''); }} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs font-medium hover:bg-red-500/20 transition">Отозвать мастера жилья</button>
                      ) : (
                        <button onClick={openAssignMaster} className="px-3 py-1.5 bg-cyan-600 text-white rounded-lg text-xs font-bold hover:bg-cyan-700 transition">Назначить мастером жилья</button>
                      )}
                      {(selectedUser.masters?.length ?? 0) > 0 ? (
                        <button onClick={handleRevokeMasterSTO} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs font-medium hover:bg-red-500/20 transition">Отозвать мастера СТО</button>
                      ) : (
                        <button onClick={() => setShowAssignMasterSTO(true)} className="px-3 py-1.5 bg-orange-600 text-white rounded-lg text-xs font-bold hover:bg-orange-700 transition">Назначить мастером СТО</button>
                      )}
                      {selectedUser.eventOrganizer?.status === 'approved' ? (
                        <button onClick={handleRevokeOrganizer} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs font-medium hover:bg-red-500/20 transition">Отозвать организатора</button>
                      ) : (
                        <button onClick={handleAssignOrganizer} className="px-3 py-1.5 bg-pink-600 text-white rounded-lg text-xs font-bold hover:bg-pink-700 transition">Назначить организатором</button>
                      )}
                    </div>
                  </div>

                  {isSuperAdmin && (
                    <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4">
                      <label className="text-sm font-medium text-gray-400 block mb-2">Тариф РЦБ</label>
                      {currentUser?.userId === selectedUser.id ? (
                        <div className="text-sm text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3">
                          ⚠️ Это ваш собственный аккаунт. Значения заблокированы: <strong>СМАРТ</strong> + абонплата <strong>включена</strong>.
                        </div>
                      ) : (
                        <form onSubmit={handleRcbTariffSubmit} className="flex gap-2">
                          <select
                            value={rcbTariffForm}
                            onChange={(e) => setRcbTariffForm(e.target.value)}
                            className="flex-1 px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                          >
                            <option value="none">none — Не активен</option>
                            <option value="free">free — Free</option>
                            <option value="smart">smart — СМАРТ</option>
                          </select>
                          <button
                            type="submit"
                            disabled={rcbTariffLoading}
                            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 font-medium"
                          >
                            {rcbTariffLoading ? '...' : 'Сохранить'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {isSuperAdmin && (
                    <div className="bg-slate-800/50 border border-white/10 rounded-lg p-4">
                      <label className="text-sm font-medium text-gray-400 block mb-2">Абонплата</label>
                      {currentUser?.userId === selectedUser.id ? (
                        <div className="text-sm text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3">
                          ⚠️ Это ваш собственный аккаунт. Значения заблокированы: <strong>СМАРТ</strong> + абонплата <strong>включена</strong>.
                        </div>
                      ) : (
                        <form onSubmit={handleSubscriptionSubmit} className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSubscriptionForm(!subscriptionForm)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                              subscriptionForm ? 'bg-green-600' : 'bg-slate-700'
                            }`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                              subscriptionForm ? 'translate-x-6' : 'translate-x-1'
                            }`} />
                          </button>
                          <span className="text-sm text-gray-300">
                            {subscriptionForm ? '✅ Включена' : '⚪ Выключена'}
                          </span>
                          <button
                            type="submit"
                            disabled={subscriptionLoading}
                            className="ml-auto px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 font-medium"
                          >
                            {subscriptionLoading ? '...' : 'Сохранить'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  <div><label className="text-sm font-medium text-gray-400">Баланс</label><p className="text-gray-100">{selectedUser.balance} ₽</p></div>
                  <div><label className="text-sm font-medium text-gray-400">Дата регистрации</label><p className="text-gray-100">{formatDate(selectedUser.createdAt)}</p></div>
                  <div className="pt-4 border-t border-white/10 grid grid-cols-2 gap-3">
                    <button onClick={() => setShowAdjustModal(true)} className="py-2 px-4 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition font-medium flex items-center justify-center gap-2">💰 Баланс</button>
                    <button onClick={() => setShowMoveModal(true)} className="py-2 px-4 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition font-medium flex items-center justify-center gap-2">🔄 Реферер</button>
                    <button onClick={() => { setRoleForm({ role: selectedUser.role }); setShowRoleModal(true); }} className="py-2 px-4 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition font-medium flex items-center justify-center gap-2">🛡️ Роль</button>
                    <button onClick={handleResetPassword} disabled={resetLoading} className="py-2 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700 transition font-medium flex items-center justify-center gap-2 disabled:opacity-50">{resetLoading ? 'Сброс...' : '🔑 Сброс пароля'}</button>
                  </div>
                  <div><label className="text-sm font-medium text-gray-400">Текущий пригласитель</label><p className="text-gray-100">{selectedUser.referredBy ? `${selectedUser.referredBy.phone} (ID: ${selectedUser.referredBy.id})` : 'Нет (корневой)'}</p></div>
                  <div>
                    <label className="text-sm font-medium text-gray-400 mb-2 block">Рефералы ({selectedUser.referrals.length})</label>
                    {selectedUser.referrals.length === 0 ? <p className="text-gray-500 text-sm">Нет рефералов</p> : (
                      <ul className="space-y-2 max-h-40 overflow-y-auto">
                        {selectedUser.referrals.map((ref) => <li key={ref.id} className="text-sm text-gray-300 bg-slate-800 px-3 py-2 rounded font-mono">{ref.phone} — {formatDate(ref.createdAt)}</li>)}
                      </ul>
                    )}
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-400 mb-2 block">История транзакций ({selectedUser.transactions.length})</label>
                    {selectedUser.transactions.length === 0 ? <p className="text-gray-500 text-sm">Нет транзакций</p> : (
                      <ul className="space-y-2 max-h-40 overflow-y-auto">
                        {selectedUser.transactions.map((tx) => (
                          <li key={tx.id} className="text-sm bg-slate-800 px-3 py-2 rounded">
                            <div className="flex justify-between"><span className="font-medium text-gray-300">{tx.type}</span><span className={tx.amount > 0 ? 'text-green-400' : 'text-red-400'}>{tx.amount > 0 ? '+' : ''}{tx.amount} ₽</span></div>
                            <div className="text-gray-500 text-xs mt-1">{tx.description}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {showAdjustModal && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Изменение баланса</h3><button onClick={() => setShowAdjustModal(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <form onSubmit={handleAdjustSubmit} className="space-y-4">
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Сумма</label><input type="number" required value={adjustForm.amount} onChange={(e) => setAdjustForm({ ...adjustForm, amount: e.target.value })} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none" /></div>
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Тип операции</label><select value={adjustForm.type} onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value })} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"><option value="MANUAL_ADJUSTMENT">Ручная корректировка</option><option value="BONUS">Бонус / Подарок</option><option value="PENALTY">Штраф / Возврат</option></select></div>
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Причина (мин. 10 символов)</label><textarea required minLength={10} rows={3} value={adjustForm.description} onChange={(e) => setAdjustForm({ ...adjustForm, description: e.target.value })} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none" /></div>
                <div className="flex gap-3 pt-2"><button type="button" onClick={() => setShowAdjustModal(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={adjustLoading}>Отмена</button><button type="submit" disabled={adjustLoading} className="flex-1 py-2 px-4 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{adjustLoading ? 'Сохранение...' : 'Сохранить'}</button></div>
              </form>
            </div>
          </div>
        )}

        {showMoveModal && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Смена реферера</h3><button onClick={() => setShowMoveModal(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <form onSubmit={handleMoveSubmit} className="space-y-4">
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-sm text-amber-300"><p>Текущий пригласитель: <strong>{selectedUser.referredBy ? selectedUser.referredBy.phone : 'Нет'}</strong></p><p className="mt-1 text-xs">Это действие будет записано в журнал аудита.</p></div>
                <div><label className="block text-sm font-medium text-gray-400 mb-1">ID нового пригласителя (пусто = корневой)</label><input type="number" value={moveForm.newReferredId} onChange={(e) => setMoveForm({ ...moveForm, newReferredId: e.target.value })} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none" /></div>
                <div className="flex gap-3 pt-2"><button type="button" onClick={() => setShowMoveModal(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={moveLoading}>Отмена</button><button type="submit" disabled={moveLoading} className="flex-1 py-2 px-4 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">{moveLoading ? 'Сохранение...' : 'Сохранить'}</button></div>
              </form>
            </div>
          </div>
        )}

        {showRoleModal && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Смена роли</h3><button onClick={() => setShowRoleModal(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <form onSubmit={handleRoleSubmit} className="space-y-4">
                <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-3 text-sm text-purple-300">
                  <p>Пользователь: <strong>{selectedUser.phone}</strong></p>
                  <p className="mt-1">Текущая роль: <strong>{ROLE_LABELS[selectedUser.role] || selectedUser.role}</strong></p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Новая роль</label>
                  <select value={roleForm.role} onChange={(e) => setRoleForm({ ...roleForm, role: e.target.value })} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none">
                    <option value="user">user — Пользователь</option>
                    <option value="admin">admin — Администратор</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN — Супер-админ</option>
                  </select>
                </div>
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowRoleModal(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={roleLoading}>Отмена</button>
                  <button type="submit" disabled={roleLoading} className="flex-1 py-2 px-4 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50">{roleLoading ? 'Сохранение...' : 'Сохранить'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showResetModal && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Пароль сброшен!</h3><button onClick={() => { setShowResetModal(false); setGeneratedPassword(''); }} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4 mb-4">
                <p className="text-sm text-green-300 mb-2">Новый временный пароль для <strong>{selectedUser.phone}</strong>:</p>
                <p className="text-3xl font-bold text-green-400 text-center tracking-widest">{generatedPassword}</p>
                <p className="text-xs text-green-400 mt-2 text-center">⚠️ Скопируйте пароль сейчас! Он не будет показан снова.</p>
              </div>
              <button onClick={() => { setShowResetModal(false); setGeneratedPassword(''); }} className="w-full py-2 px-4 bg-slate-700 text-gray-300 rounded-lg hover:bg-slate-600">Закрыть</button>
            </div>
          </div>
        )}

        {showImportModal && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Восстановление дерева</h3><button onClick={() => { setShowImportModal(false); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-300 mb-4"><p className="font-bold">⚠️ ВНИМАНИЕ!</p><p className="mt-1">Это действие полностью перезапишет текущие связи `referredById` и пересчитает счетчики рефералов на основе данных из файла.</p></div>
              <div className="space-y-4">
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Выберите файл backup дерева (.json)</label><input type="file" ref={fileInputRef} accept=".json" onChange={handleImportTree} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-amber-500/20 file:text-amber-300 hover:file:bg-amber-500/30" /></div>
                <div className="flex gap-3 pt-2"><button type="button" onClick={() => { setShowImportModal(false); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={importLoading}>Отмена</button></div>
              </div>
            </div>
          </div>
        )}

        {showAssignMaster && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Назначить мастером жилья</h3><button onClick={() => setShowAssignMaster(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <p className="text-sm text-gray-400 mb-3">Пользователь: <strong className="text-gray-200">{selectedUser.phone}</strong>. Профиль создаётся сразу активным (без заявки).</p>
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Город</label>
                  <select value={assignCityId} onChange={(e) => setAssignCityId(e.target.value ? Number(e.target.value) : '')} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none">
                    <option value="">Выберите город</option>
                    {assignCities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Категории и расценки (≥100 ₽/час)</label>
                  <div className="space-y-2">
                    {assignCategories.map((c) => {
                      const checked = assignCats[c.id] !== undefined;
                      return (
                        <div key={c.id} className="bg-slate-800/50 border border-white/10 rounded-lg p-2">
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-200">
                            <input type="checkbox" checked={checked} onChange={() => setAssignCats((prev) => { const n = { ...prev }; if (n[c.id] !== undefined) delete n[c.id]; else n[c.id] = ''; return n; })} className="w-4 h-4 accent-cyan-500" />
                            {c.name}
                          </label>
                          {checked && <input type="number" min="100" step="50" value={assignCats[c.id]} onChange={(e) => setAssignCats((prev) => ({ ...prev, [c.id]: e.target.value }))} placeholder="₽/час" className="mt-2 w-full px-3 py-1.5 bg-slate-900 border border-white/10 text-gray-100 rounded outline-none" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Опыт (до 500 символов)</label>
                  <textarea value={assignExperience} onChange={(e) => setAssignExperience(e.target.value.slice(0, 500))} rows={2} className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none resize-none" />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => setShowAssignMaster(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={assignLoading}>Отмена</button>
                  <button onClick={handleAssignMaster} disabled={assignLoading} className="flex-1 py-2 px-4 bg-cyan-600 text-white rounded-lg hover:bg-cyan-700 disabled:opacity-50 font-bold">{assignLoading ? '...' : 'Назначить'}</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showRevokeMaster && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-bold text-gray-100">Отозвать мастера жилья</h3><button onClick={() => setShowRevokeMaster(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button></div>
              <p className="text-sm text-gray-400 mb-3">Пользователь: <strong className="text-gray-200">{selectedUser.phone}</strong>. Профиль будет переведён в «отозван».</p>
              <textarea value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} rows={3} placeholder="Причина отзыва (минимум 10 символов)" className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none resize-none mb-3" />
              <div className="flex gap-3">
                <button onClick={() => setShowRevokeMaster(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={revokeLoading}>Отмена</button>
                <button onClick={handleRevokeMaster} disabled={revokeLoading} className="flex-1 py-2 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 font-bold">{revokeLoading ? '...' : 'Отозвать'}</button>
              </div>
            </div>
          </div>
        )}

        {showAssignMasterSTO && selectedUser && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-white/10 rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xl font-bold text-gray-100">Назначить мастером СТО</h3>
                <button onClick={() => setShowAssignMasterSTO(false)} className="text-gray-400 hover:text-gray-200 text-2xl">✕</button>
              </div>
              <p className="text-sm text-gray-400 mb-3">Пользователь: <strong className="text-gray-200">{selectedUser.phone}</strong></p>
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Имя мастера *</label>
                  <input
                    type="text"
                    value={assignMasterSTOForm.name}
                    onChange={(e) => setAssignMasterSTOForm({ ...assignMasterSTOForm, name: e.target.value })}
                    placeholder="Например: Иван Петров"
                    className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Контакт (телефон/Telegram)</label>
                  <input
                    type="text"
                    value={assignMasterSTOForm.contact}
                    onChange={(e) => setAssignMasterSTOForm({ ...assignMasterSTOForm, contact: e.target.value })}
                    placeholder="Например: +79001234567"
                    className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg outline-none"
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => setShowAssignMasterSTO(false)} className="flex-1 py-2 px-4 border border-white/10 text-gray-300 rounded-lg hover:bg-slate-800" disabled={assignMasterSTOLoading}>Отмена</button>
                  <button onClick={handleAssignMasterSTO} disabled={assignMasterSTOLoading} className="flex-1 py-2 px-4 bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50 font-bold">{assignMasterSTOLoading ? '...' : 'Назначить'}</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}