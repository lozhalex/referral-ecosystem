import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { createRcbRequest, getMyReferrerLink, updateRcbLink } from '../api/rcb';
import { hasRole, isPartner } from '../utils/roles';
import { CATEGORIES, getCategoryName } from './AutoHelper/categories';
import { Html5Qrcode } from 'html5-qrcode';
import Skeleton from '../components/Skeleton';
import ShareModal from '../components/ShareModal';
import {
  Wrench, ChevronDown, ChevronRight, Clock, Camera, Square,
  Save, Trophy, Rocket, Hourglass, Mail, ClipboardList,
  CheckCircle2, Home, Car, Building, Ticket,
  UserPlus, LogOut, HelpCircle, Headset, CreditCard, Crown
} from 'lucide-react';

const Profile: React.FC = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rcbMessage, setRcbMessage] = useState('');
  const [rcbLinkInput, setRcbLinkInput] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [showRcbIdModal, setShowRcbIdModal] = useState(false);
  const [showSmartLinkModal, setShowSmartLinkModal] = useState(false);
  const [showReferrerLinkModal, setShowReferrerLinkModal] = useState(false);
  const [rcbIdInput, setRcbIdInput] = useState('');
  const [smartLinkInput, setSmartLinkInput] = useState('');
  const [referrerLink, setReferrerLink] = useState<string | null>(null);
  const [referrerPhone, setReferrerPhone] = useState<string | null>(null);
  const [submittingRcb, setSubmittingRcb] = useState(false);
  const [submittingSmart, setSubmittingSmart] = useState(false);
  const [checkingReferrer, setCheckingReferrer] = useState(false);
  const [showServicePanel, setShowServicePanel] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [validatedCar, setValidatedCar] = useState<any>(null);
  const [validatedClient, setValidatedClient] = useState<any>(null);
  const [recentRecords, setRecentRecords] = useState<any[]>([]);
  const [currentToken, setCurrentToken] = useState<string>('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSessionClosed, setIsSessionClosed] = useState(false);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [serviceMessage, setServiceMessage] = useState('');
  const [serviceFormData, setServiceFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    category: 'oil_engine',
    work: '',
    cost: '',
    comment: ''
  });
  const [showInfoModal, setShowInfoModal] = useState<'rcb' | 'smart' | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerId = 'qr-scanner-container';

  const loadProfile = async () => {
    try {
      const response = await apiClient.get('/api/auth/me');
      if (response.data.success) {
        setUser(response.data.user);
        setRcbLinkInput(response.data.user.rcbReferralLink || '');
      }
    } catch (err: any) {
      setError('Не удалось загрузить профиль');
      if (err.response?.status === 401) navigate('/');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    if (isScanning && !scannerRef.current) {
      const scanner = new Html5Qrcode(scannerContainerId);
      scannerRef.current = scanner;
      scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        async (decodedText) => {
          try {
            await scanner.stop();
            scanner.clear();
          } catch (e) {}
          scannerRef.current = null;
          setIsScanning(false);
          await validateToken(decodedText);
        },
        (_errorMessage) => {}
      ).catch((err) => {
        console.error('Scanner start error:', err);
        setServiceMessage('Не удалось запустить камеру. Используйте ручной ввод.');
        scannerRef.current = null;
        setIsScanning(false);
      });
    }
  }, [isScanning]);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current.clear();
        scannerRef.current = null;
      }
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/');
  };

  const getReferralLink = () => user ? `${window.location.origin}/?ref=${user.phone}` : '';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getReferralLink());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      const textArea = document.createElement('textarea');
      textArea.value = getReferralLink();
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleGoToRcb = () => {
    window.open('https://rcpay.ru', '_blank');
  };

  const handleMarkRegistered = async () => {
    if (!rcbIdInput.trim() || rcbIdInput.trim().length < 3) {
      setRcbMessage('ID должен содержать минимум 3 символа');
      return;
    }
    setSubmittingRcb(true);
    setRcbMessage('');
    try {
      const res = await createRcbRequest({ type: 'registration', rcbId: rcbIdInput.trim() });
      if (res.success) {
        setRcbMessage('Заявка на проверку ID отправлена. Ожидайте подтверждения.');
        setShowRcbIdModal(false);
        setRcbIdInput('');
        await loadProfile();
        setTimeout(() => setRcbMessage(''), 5000);
      }
    } catch (err: any) {
      setRcbMessage(err.response?.data?.message || 'Ошибка');
    } finally {
      setSubmittingRcb(false);
    }
  };

  const handleRequestPayment = async () => {
    if (!smartLinkInput.trim() || smartLinkInput.trim().length < 5) {
      setRcbMessage('Введите корректную ссылку');
      return;
    }
    setSubmittingSmart(true);
    setRcbMessage('');
    try {
      const res = await createRcbRequest({ type: 'smart', rcbReferralLink: smartLinkInput.trim() });
      if (res.success) {
        setRcbMessage('Заявка на проверку оплаты СМАРТ отправлена. Ожидайте подтверждения.');
        setShowSmartLinkModal(false);
        setSmartLinkInput('');
        await loadProfile();
        setTimeout(() => setRcbMessage(''), 5000);
      }
    } catch (err: any) {
      setRcbMessage(err.response?.data?.message || 'Ошибка');
    } finally {
      setSubmittingSmart(false);
    }
  };

  const handleCheckReferrerLink = async () => {
    setCheckingReferrer(true);
    setRcbMessage('');
    try {
      const res = await getMyReferrerLink();
      if (res.success) {
        if (res.referrerLink) {
          setReferrerLink(res.referrerLink);
          setReferrerPhone(res.referrerPhone || null);
          setShowReferrerLinkModal(true);
        } else {
          const reqRes = await createRcbRequest({ type: 'no_referrer_link' });
          if (reqRes.success) {
            setRcbMessage('Заявка отправлена. Поддержка свяжется с вашим реферером.');
            setTimeout(() => setRcbMessage(''), 5000);
          }
        }
      }
    } catch (err: any) {
      setRcbMessage(err.response?.data?.message || 'Ошибка');
    } finally {
      setCheckingReferrer(false);
    }
  };

  const handleSaveRcbLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLink(true);
    try {
      const res = await updateRcbLink(rcbLinkInput.trim());
      if (res.success) {
        alert('Ссылка сохранена!');
        await loadProfile();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setSavingLink(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (err) {}
      scannerRef.current = null;
    }
    setIsScanning(false);
  };

  const validateToken = async (token: string) => {
    setServiceLoading(true);
    setServiceMessage('');
    try {
      const res = await apiClient.post('/api/auto/service-access/qr/validate', { token });
      if (res.data.success) {
        setValidatedCar(res.data.car);
        setValidatedClient(res.data.client);
        setRecentRecords(res.data.recentRecords || []);
        setCurrentToken(token);
        setIsFormOpen(true);
        setIsSessionClosed(false);
        setServiceFormData({
          date: new Date().toISOString().split('T')[0],
          category: 'oil_engine',
          work: '',
          cost: '',
          comment: ''
        });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Ошибка валидации QR';
      setServiceMessage(msg);
    } finally {
      setServiceLoading(false);
    }
  };

  const handleManualValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    await validateToken(manualToken.trim());
    setManualToken('');
  };

  const handleServiceSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentToken) return;
    setServiceLoading(true);
    setServiceMessage('');
    try {
      const res = await apiClient.post('/api/auto/service-access/qr/record', {
        token: currentToken,
        ...serviceFormData,
        cost: Number(serviceFormData.cost) || 0
      });
      if (res.data.success) {
        setServiceMessage('Запись успешно внесена в журнал клиента');
        setServiceFormData({
          date: new Date().toISOString().split('T')[0],
          category: 'oil_engine',
          work: '',
          cost: '',
          comment: ''
        });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Ошибка сохранения';
      if (err.response?.status === 410) {
        setServiceMessage('QR-код истёк. Сессия завершена.');
        setIsSessionClosed(true);
        setIsFormOpen(false);
      } else {
        setServiceMessage(msg);
      }
    } finally {
      setServiceLoading(false);
    }
  };

  const handleEndSession = () => {
    setIsFormOpen(false);
    setIsSessionClosed(true);
    setValidatedCar(null);
    setValidatedClient(null);
    setRecentRecords([]);
    setCurrentToken('');
    setServiceMessage('');
  };

  const handleToggleServicePanel = () => {
    if (showServicePanel) {
      stopScanner();
      setShowServicePanel(false);
    } else {
      setShowServicePanel(true);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;
  };

  const getMessageType = (msg: string): 'success' | 'warning' | 'error' => {
    if (msg.includes('успешно') || msg.includes('внесена')) return 'success';
    if (msg.includes('истёк') || msg.includes('завершена')) return 'warning';
    return 'error';
  };

  if (loading) {
    return (
      <div className="min-h-screen p-4 pb-24 max-w-md mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton variant="text" width="100px" />
          <Skeleton variant="button" width="140px" />
        </div>
        <div className="flex items-center gap-4">
          <Skeleton variant="circle" width="64px" height="64px" />
          <div className="flex-1 space-y-2">
            <Skeleton variant="text" width="140px" />
            <Skeleton variant="text" width="180px" />
          </div>
        </div>
        <Skeleton variant="card" height="80px" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton variant="card" height="80px" />
          <Skeleton variant="card" height="80px" />
        </div>
        <Skeleton variant="card" height="200px" />
        <Skeleton variant="card" height="160px" />
        <div className="space-y-3">
          <Skeleton variant="button" width="100%" />
          <Skeleton variant="button" width="100%" />
          <Skeleton variant="button" width="100%" />
        </div>
      </div>
    );
  }

  if (error) return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass p-8 w-full max-w-md text-center">
        <p className="text-red-400 mb-4">{error}</p>
        <button onClick={() => navigate('/')} className="btn-neon px-6 py-2">На главную</button>
      </div>
    </div>
  );

  if (!user) return null;

  const isServiceMaster = user.role === 'service_master';
  const userPhoneForShare = user?.phone || '';
  const isAdmin = hasRole(user.roles, ['admin', 'SUPER_ADMIN']);
  const rcbTariff = user.rcbTariff || 'none';
  const rcbTariffLabel = rcbTariff === 'smart' ? 'СМАРТ' : rcbTariff === 'free' ? 'ФРИ' : 'Не активен';
  const rcbTariffColor = rcbTariff === 'smart' ? 'bg-green-500/20 text-green-300 border-green-500/30' : rcbTariff === 'free' ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'bg-gray-500/20 text-gray-400 border-gray-500/30';

  return (
    <div className="min-h-screen p-4 pb-24 max-w-md mx-auto">
      {/* ===== ХЕДЕР ПРОФИЛЯ ===== */}
      <div className="flex items-center justify-between mb-8 mt-2 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={() => navigate('/admin')}
              title="Админ-панель"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
            >
              <span className="text-lg font-bold">А</span>
            </button>
          )}
          <button
            onClick={() => setShowShareModal(true)}
            title="Пригласить друга"
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
          >
            <UserPlus className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/')}
            title="На главную"
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
          >
            <Home className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/faq')}
            title="Частые вопросы"
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/support')}
            title="Написать в поддержку"
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
          >
            <Headset className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowLogoutModal(true)}
            title="Выйти"
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ===== АВАТАР + ИМЯ + ТАРИФ ===== */}
      <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-neon-purple to-neon-cyan flex items-center justify-center text-white font-bold text-2xl font-display shadow-neon-purple">
            {user.phone.slice(-2)}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white font-display">Мой профиль</h1>
            <p className="text-sm text-slate-400">В системе с {formatDate(user.registeredAt || user.createdAt)}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-cyan-400" />
            <span className="text-sm text-slate-400">Тариф РЦБ: </span>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${rcbTariffColor}`}>
              {rcbTariffLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-cyan-400" />
            <span className="text-sm text-slate-400">Абонплата: </span>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
              user.subscriptionPaid
                ? 'bg-green-500/20 text-green-300 border-green-500/30'
                : 'bg-gray-500/20 text-gray-400 border-gray-500/30'
            }`}>
              {user.subscriptionPaid ? 'Включена' : 'Выключена'}
            </span>
          </div>
        </div>
      </div>

      {/* ===== ТЕЛЕФОН ===== */}
      <div className="glass p-4 mb-4">
        <p className="text-xs text-slate-400 mb-1 uppercase tracking-wider">Номер телефона</p>
        <p className="text-lg font-semibold text-white">{user.phone}</p>
      </div>

      {/* ===== БАЛАНС + ПРИГЛАШЕНО ===== */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="glass p-4">
          <p className="text-xs text-slate-400 mb-1">Баланс</p>
          <p className="text-2xl font-bold text-neon-green font-display">{user.wallet?.balance || 0} ₽</p>
        </div>
        <div className="glass p-4">
          <p className="text-xs text-slate-400 mb-1">Приглашено</p>
          <p className="text-2xl font-bold text-neon-cyan font-display">{user.referralCount || 0}</p>
        </div>
      </div>

      {/* ===== СИСТЕМНАЯ РОЛЬ ===== */}
      {hasRole(user.roles, ['admin', 'SUPER_ADMIN', 'cashier', 'controller', 'service_master', 'event_organizer']) && (
        <div className="glass p-4 mb-6 border border-neon-purple/20">
          <p className="text-xs text-slate-400 mb-1 uppercase tracking-wider">Системная роль</p>
          <p className="text-lg font-semibold text-neon-purple font-display capitalize">{user.role}</p>
        </div>
      )}

      {/* ===== ПАНЕЛЬ МАСТЕРА ===== */}
      {isServiceMaster && (
        <div className="glass p-5 mb-6 border border-neon-cyan/30 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
          <button
            onClick={handleToggleServicePanel}
            className="w-full flex items-center justify-between"
          >
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <Wrench className="w-5 h-5 text-cyan-400" />
              Панель мастера
            </h3>
            {showServicePanel ? <ChevronDown className="w-5 h-5 text-slate-400" /> : <ChevronRight className="w-5 h-5 text-slate-400" />}
          </button>
          {showServicePanel && (
            <div className="mt-4 space-y-4">
              {serviceMessage && (
                <div className={`p-3 text-sm rounded-xl border ${
                  getMessageType(serviceMessage) === 'success'
                    ? 'bg-neon-green/10 text-neon-green border-neon-green/20'
                    : getMessageType(serviceMessage) === 'warning'
                    ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
                    : 'bg-red-500/10 text-red-400 border-red-500/20'
                }`}>
                  {serviceMessage}
                </div>
              )}
              {!isFormOpen && !isSessionClosed && (
                <>
                  <button
                    onClick={isScanning ? stopScanner : () => setIsScanning(true)}
                    disabled={serviceLoading}
                    className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isScanning ? (
                      <><Square className="w-4 h-4" /> Остановить камеру</>
                    ) : (
                      <><Camera className="w-4 h-4" /> Сканировать QR клиента</>
                    )}
                  </button>
                  {isScanning && (
                    <div className="bg-black rounded-xl overflow-hidden border border-white/10">
                      <div id={scannerContainerId} className="w-full"></div>
                    </div>
                  )}
                  <div className="relative flex items-center gap-2 my-2">
                    <div className="flex-1 h-px bg-white/10"></div>
                    <span className="text-xs text-slate-500">или</span>
                    <div className="flex-1 h-px bg-white/10"></div>
                  </div>
                  <form onSubmit={handleManualValidate} className="flex gap-2">
                    <input
                      type="text"
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      placeholder="Введите токен вручную"
                      className="flex-1 px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all placeholder-gray-500 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!manualToken.trim() || serviceLoading}
                      className="px-4 py-2.5 bg-white/10 text-white rounded-lg hover:bg-white/20 transition disabled:opacity-50 text-sm font-medium border border-white/10"
                    >
                      OK
                    </button>
                  </form>
                </>
              )}
              {isSessionClosed && !isFormOpen && (
                <div className="text-center py-4">
                  <p className="text-sm text-slate-400 mb-3">Сессия завершена</p>
                  <button
                    onClick={() => {
                      setIsSessionClosed(false);
                      setServiceMessage('');
                    }}
                    className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-medium"
                  >
                    Сканировать новый QR
                  </button>
                </div>
              )}
              {isFormOpen && validatedCar && (
                <div className="space-y-4">
                  <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-4">
                    <p className="text-xs text-cyan-400 uppercase tracking-wider mb-1">Автомобиль клиента</p>
                    <p className="text-lg font-bold text-white">
                      {validatedCar.marka} {validatedCar.model}
                    </p>
                    <p className="text-sm text-slate-300">
                      {validatedCar.gosnomer || 'без номера'} • {validatedCar.mileage?.toLocaleString('ru-RU') || 0} км
                    </p>
                    {validatedClient && (
                      <p className="text-xs text-slate-400 mt-1">
                        Клиент: {validatedClient.phone}
                      </p>
                    )}
                  </div>
                  {recentRecords.length > 0 && (
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wider mb-2">Последние записи журнала</p>
                      <div className="space-y-2">
                        {recentRecords.map((rec: any) => (
                          <div key={rec.id} className="bg-white/5 border border-white/10 rounded-lg p-3">
                            <div className="flex justify-between items-start">
                              <span className="text-sm font-medium text-gray-200">
                                {getCategoryName(rec.category)}
                              </span>
                              <span className="text-xs text-cyan-400">{rec.cost} ₽</span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">
                              {formatDate(rec.date)} • {rec.mileage} км
                            </p>
                            {rec.work && <p className="text-xs text-slate-300 mt-1">{rec.work}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <form onSubmit={handleServiceSave} className="space-y-3 bg-white/5 border border-white/10 rounded-xl p-4">
                    <p className="text-xs text-slate-400 uppercase tracking-wider">Новая запись в журнал</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Дата</label>
                        <input
                          required
                          type="date"
                          className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all text-sm"
                          value={serviceFormData.date}
                          onChange={(e) => setServiceFormData({...serviceFormData, date: e.target.value})}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Категория</label>
                        <select
                          className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all text-sm"
                          value={serviceFormData.category}
                          onChange={(e) => setServiceFormData({...serviceFormData, category: e.target.value})}
                        >
                          {CATEGORIES.map(c => (
                            <option key={c.key} value={c.key} className="bg-slate-800">{c.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">Выполненные работы</label>
                      <textarea
                        required
                        rows={2}
                        className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all text-sm"
                        value={serviceFormData.work}
                        onChange={(e) => setServiceFormData({...serviceFormData, work: e.target.value})}
                        placeholder="Например: Замена масла и фильтра"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Стоимость (₽)</label>
                        <input
                          type="number"
                          className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all text-sm"
                          value={serviceFormData.cost}
                          onChange={(e) => setServiceFormData({...serviceFormData, cost: e.target.value})}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Комментарий</label>
                        <input
                          className="w-full px-3 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all text-sm"
                          value={serviceFormData.comment}
                          onChange={(e) => setServiceFormData({...serviceFormData, comment: e.target.value})}
                          placeholder="Необязательно"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={serviceLoading}
                      className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <Save className="w-4 h-4" />
                      {serviceLoading ? 'Сохранение...' : 'Сохранить запись'}
                    </button>
                  </form>
                  <button
                    onClick={handleEndSession}
                    className="w-full py-2.5 bg-red-500/20 text-red-400 border border-red-500/30 rounded-lg font-medium hover:bg-red-500/30 transition-all text-sm"
                  >
                    Завершить сессию
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===== ЛИНЯ ИКОНОК МОДУЛЕЙ ===== */}
      <div className="flex justify-center gap-8 mb-6 py-4">
        <button
          onClick={() => navigate('/auto')}
          title="Помощник автомобилиста"
          className="flex flex-col items-center gap-2 group"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center group-hover:bg-neon-purple/20 group-hover:border-neon-purple/30 transition">
            <Car className="w-7 h-7 text-cyan-400" />
          </div>
        </button>
        <button
          onClick={() => navigate('/domovoy')}
          title="Домовой"
          className="flex flex-col items-center gap-2 group"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center group-hover:bg-neon-purple/20 group-hover:border-neon-purple/30 transition">
            <Building className="w-7 h-7 text-cyan-400" />
          </div>
        </button>
        <button
          onClick={() => navigate('/tickets')}
          title="Билеты"
          className="flex flex-col items-center gap-2 group"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center group-hover:bg-neon-purple/20 group-hover:border-neon-purple/30 transition">
            <Ticket className="w-7 h-7 text-cyan-400" />
          </div>
        </button>
      </div>

      {/* ===== ПУТЬ ПАРТНЕРА ===== */}
      <div className={`glass p-5 mb-6 border ${
        isPartner(user) ? 'border-neon-green/30 shadow-neon-purple' : 'border-neon-purple/30'
      }`}>
        <h3 className="text-lg font-bold text-white mb-4 font-display flex items-center gap-2">
          {isPartner(user) ? (
            <>
              <Trophy className="w-5 h-5 text-neon-green" />
              <span className="text-neon-green">Статус: Партнер СМАРТ</span>
            </>
          ) : (
            <>
              <Rocket className="w-5 h-5 text-neon-gradient" />
              <span className="text-neon-gradient">Путь партнера</span>
            </>
          )}
        </h3>
        {rcbMessage && (
          <div className="mb-4 p-3 bg-neon-green/10 text-neon-green text-sm rounded-xl border border-neon-green/20">
            {rcbMessage}
          </div>
        )}
        {isPartner(user) ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Доступ ко всем модулям экосистемы открыт. Приглашайте участников и получайте бонусы.
            </p>
            <form onSubmit={handleSaveRcbLink} className="mt-4">
              <label className="text-xs text-slate-400 block mb-2 uppercase tracking-wider">Реферальная ссылка РЦБ</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={rcbLinkInput}
                  onChange={(e) => setRcbLinkInput(e.target.value)}
                  placeholder="https://rcpay.ru/r/..."
                  className="flex-1 min-w-0 text-sm px-4 py-3 bg-dark-900/50 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:ring-1 focus:ring-neon-purple focus:border-neon-purple outline-none transition"
                />
                <button
                  type="submit"
                  disabled={savingLink}
                  className="text-sm bg-white/10 text-white px-5 py-3 rounded-xl hover:bg-white/20 transition disabled:opacity-50 whitespace-nowrap font-medium border border-white/10 sm:w-auto w-full"
                >
                  {savingLink ? '...' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            {/* НОВАЯ КНОПКА: Подробнее о тарифе СМАРТ */}
            <button
              onClick={() => navigate('/rcb')}
              className="w-full py-3 bg-gradient-to-r from-purple-600/20 to-cyan-600/20 border border-purple-500/30 text-white rounded-xl font-medium hover:from-purple-600/30 hover:to-cyan-600/30 transition flex items-center justify-center gap-2 text-sm"
            >
              <Crown className="w-4 h-4 text-purple-400" />
              Подробнее о тарифе СМАРТ
            </button>

            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-neon-green" />
              <span className="text-sm text-slate-300">Регистрация в «Бумеранг» — <span className="font-semibold text-white">Выполнено</span></span>
            </div>
            <div className="flex items-start gap-3">
              {user.rcbTariff !== 'none' ? (
                <CheckCircle2 className="w-5 h-5 text-neon-green mt-0.5" />
              ) : (
                <Hourglass className="w-5 h-5 text-slate-500 mt-0.5" />
              )}
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <p className="text-sm text-slate-300">Регистрация в РЦБ (бесплатно)</p>
                  <button
                    onClick={() => setShowInfoModal('rcb')}
                    className="text-xs text-neon-cyan underline underline-offset-2 hover:text-white transition whitespace-nowrap"
                  >
                    Для чего?
                  </button>
                </div>
                {user.rcbTariff === 'none' ? (
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => setShowRcbIdModal(true)}
                      className="text-sm bg-gradient-to-r from-purple-600 to-cyan-600 text-white px-4 py-2.5 rounded-lg hover:shadow-lg hover:shadow-cyan-500/25 transition disabled:opacity-50 font-medium"
                    >
                      Я зарегистрирован в РЦБ
                    </button>
                    <button
                      onClick={handleGoToRcb}
                      className="text-xs text-slate-400 hover:text-slate-300 transition flex items-center gap-1"
                    >
                      Перейти к регистрации ↗
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-neon-green font-medium">Аккаунт в РЦБ создан</span>
                )}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-slate-500 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm text-slate-300 mb-2">Заявка на регистрацию в РЦБ</p>
                <button
                  onClick={handleCheckReferrerLink}
                  disabled={checkingReferrer}
                  className="text-sm bg-white/10 text-white px-4 py-2.5 rounded-lg hover:bg-white/20 transition disabled:opacity-50 font-medium border border-white/10"
                >
                  {checkingReferrer ? 'Проверка...' : 'Получить ссылку реферера'}
                </button>
              </div>
            </div>
            <div className="flex items-start gap-3">
              {user.rcbPaymentRequested ? (
                <Hourglass className="w-5 h-5 text-neon-cyan mt-0.5 animate-pulse" />
              ) : (
                <Clock className="w-5 h-5 text-slate-500 mt-0.5" />
              )}
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <p className="text-sm text-slate-300">Активация тарифа СМАРТ (1990 ₽)</p>
                  <button
                    onClick={() => setShowInfoModal('smart')}
                    className="text-xs text-neon-cyan underline underline-offset-2 hover:text-white transition whitespace-nowrap"
                  >
                    Для чего?
                  </button>
                </div>
                {!user.rcbPaymentRequested && user.rcbTariff !== 'none' && (
                  <>
                    <p className="text-xs text-slate-400 mb-3 leading-relaxed">
                      Для получения статуса партнера и личной реферальной ссылки, внесите оплату тарифа СМАРТ в приложении РЦБ.
                    </p>
                    <button
                      onClick={() => setShowSmartLinkModal(true)}
                      className="btn-neon text-xs px-5 py-2.5"
                    >
                      Я оплатил тариф СМАРТ, проверить
                    </button>
                  </>
                )}
                {user.rcbPaymentRequested && (
                  <p className="text-xs text-neon-cyan bg-neon-cyan/10 p-3 rounded-xl border border-neon-cyan/20 flex items-center gap-2">
                    <Mail className="w-4 h-4" />
                    Заявка на проверку оплаты отправлена администратору.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===== КНОПКИ УПРАВЛЕНИЯ ===== */}
      <div className="space-y-3">
        <button
          onClick={() => setShowShareModal(true)}
          className="w-full py-3 bg-white/5 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition border border-white/5 text-sm flex items-center justify-center gap-2"
        >
          <UserPlus className="w-4 h-4" />
          Поделиться с другом
        </button>
        <button
          onClick={() => navigate('/support')}
          className="w-full py-3 bg-white/5 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition border border-white/5 text-sm flex items-center justify-center gap-2"
        >
          <Headset className="w-4 h-4" />
          Написать в поддержку
        </button>
        <button
          onClick={() => navigate('/change-password')}
          className="w-full py-3 bg-white/5 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition border border-white/5 text-sm"
        >
          Сменить пароль
        </button>
        <button
          onClick={() => setShowLogoutModal(true)}
          className="w-full py-3 bg-red-500/10 text-red-400 rounded-xl font-medium hover:bg-red-500/20 transition border border-red-500/20 text-sm mt-6"
        >
          Выйти из аккаунта
        </button>
      </div>

      {/* ===== УВЕДОМЛЕНИЕ О КОПИРОВАНИИ ===== */}
      {copied && (
        <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-neon-green text-dark-900 px-5 py-2.5 rounded-xl shadow-neon-green text-sm font-bold z-50 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Ссылка скопирована!
        </div>
      )}

      {/* ===== МОДАЛКА ИНФО ===== */}
      {showInfoModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowInfoModal(null)}>
          <div className="glass p-6 w-full max-w-sm border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-white mb-3 font-display">
              {showInfoModal === 'rcb' ? 'Зачем нужна регистрация в РЦБ?' : 'Зачем нужен тариф СМАРТ?'}
            </h3>
            <div className="text-sm text-slate-300 leading-relaxed space-y-3 mb-5">
              {showInfoModal === 'rcb' ? (
                <>
                  <p>РЦБ — это внешняя партнёрская система, через которую в Бумеранге проходят оплаты и реферальные начисления.</p>
                  <p>Бесплатная регистрация создаёт ваш личный аккаунт в РЦБ. Это <strong className="text-white">обязательный шаг</strong> перед активацией партнёрского статуса.</p>
                  <p className="text-slate-400 text-xs">Без аккаунта в РЦБ вы не сможете оплатить тариф СМАРТ и получать бонусы за приглашённых.</p>
                </>
              ) : (
                <>
                  <p>Тариф <strong className="text-white">СМАРТ</strong> — это партнёрский статус участника закрытого клуба Бумеранг.</p>
                  <p className="text-slate-400 text-xs">Что он даёт:</p>
                  <ul className="space-y-1.5 text-sm">
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-neon-green flex-shrink-0 mt-0.5" /> Доступ ко всем модулям экосистемы</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-neon-green flex-shrink-0 mt-0.5" /> Личную реферальную ссылку</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-neon-green flex-shrink-0 mt-0.5" /> Бонусы за каждого приглашённого участника</li>
                  </ul>
                  <p className="text-slate-400 text-xs">Оплата 1990 ₽ проходит внутри РЦБ. После подтверждения оплаты администратором статус активируется автоматически.</p>
                </>
              )}
            </div>
            <button onClick={() => setShowInfoModal(null)} className="w-full py-3 btn-neon font-medium text-sm">Понятно</button>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА ВВОДА ID РЦБ ===== */}
      {showRcbIdModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowRcbIdModal(false)}>
          <div className="glass p-6 w-full max-w-sm border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-white mb-2 font-display">Ваш ID в РЦБ</h3>
            <p className="text-sm text-slate-400 mb-4">Введите ID из личного кабинета РЦБ. Администратор проверит его и подтвердит регистрацию (тариф ФРИ).</p>
            <input
              type="text"
              value={rcbIdInput}
              onChange={(e) => setRcbIdInput(e.target.value)}
              placeholder="Например: 12345"
              className="w-full text-sm px-4 py-3 bg-dark-900/50 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:ring-1 focus:ring-neon-purple focus:border-neon-purple outline-none transition mb-4"
            />
            <div className="flex flex-col gap-2">
              <button onClick={handleMarkRegistered} disabled={submittingRcb} className="w-full py-3 btn-neon font-medium text-sm disabled:opacity-50">
                {submittingRcb ? 'Отправка...' : 'Отправить на проверку'}
              </button>
              <button onClick={() => setShowRcbIdModal(false)} className="w-full py-3 text-slate-400 text-sm hover:text-white transition">Отмена</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА ВВОДА ССЫЛКИ СМАРТ ===== */}
      {showSmartLinkModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowSmartLinkModal(false)}>
          <div className="glass p-6 w-full max-w-sm border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-white mb-2 font-display">Реферальная ссылка РЦБ</h3>
            <p className="text-sm text-slate-400 mb-4">После оплаты СМАРТ (1990 ₽) в РЦБ вставьте вашу реферальную ссылку. Администратор проверит оплату и активирует статус.</p>
            <input
              type="url"
              value={smartLinkInput}
              onChange={(e) => setSmartLinkInput(e.target.value)}
              placeholder="https://rcpay.ru/r/..."
              className="w-full text-sm px-4 py-3 bg-dark-900/50 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:ring-1 focus:ring-neon-purple focus:border-neon-purple outline-none transition mb-4"
            />
            <div className="flex flex-col gap-2">
              <button onClick={handleRequestPayment} disabled={submittingSmart} className="w-full py-3 btn-neon font-medium text-sm disabled:opacity-50">
                {submittingSmart ? 'Отправка...' : 'Отправить на проверку'}
              </button>
              <button onClick={() => setShowSmartLinkModal(false)} className="w-full py-3 text-slate-400 text-sm hover:text-white transition">Отмена</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА ССЫЛКИ РЕФЕРЕРА ===== */}
      {showReferrerLinkModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowReferrerLinkModal(false)}>
          <div className="glass p-6 w-full max-w-sm border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-white mb-3 font-display">Ссылка вашего реферера</h3>
            <div className="bg-dark-900 rounded-xl p-4 mb-4 break-all text-sm text-neon-cyan font-mono border border-white/5">
              {referrerLink}
            </div>
            {referrerPhone && <p className="text-xs text-slate-500 mb-3">Реферер: {referrerPhone}</p>}
            <div className="text-sm text-slate-300 leading-relaxed space-y-2 mb-5">
              <p className="font-semibold text-white">Как зарегистрироваться в РЦБ:</p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-400 text-xs">
                <li>Перейдите по ссылке вашего реферера выше.</li>
                <li>Зарегистрируйтесь в системе РЦБ (бесплатно).</li>
                <li>Вернитесь в Бумеранг и нажмите «Я зарегистрирован в РЦБ».</li>
                <li>Введите ваш ID из РЦБ (он в личном кабинете РЦБ).</li>
                <li>Отправьте заявку на проверку.</li>
              </ol>
              <p className="text-xs text-slate-500">После подтверждения администратором ваш тариф изменится на ФРИ.</p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => { if (referrerLink) navigator.clipboard.writeText(referrerLink); }}
                className="w-full py-3 btn-neon font-medium text-sm"
              >
                Скопировать ссылку
              </button>
              <button onClick={() => setShowReferrerLinkModal(false)} className="w-full py-3 text-slate-400 text-sm hover:text-white transition">Закрыть</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА ПРИГЛАСИТЬ ДРУГА ===== */}
      {showInviteModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass p-6 w-full max-w-sm border border-white/10 shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-2 font-display">Пригласить друга</h3>
            <p className="text-sm text-slate-400 mb-4">Отправьте эту ссылку другу.</p>
            <div className="bg-dark-900 rounded-xl p-4 mb-4 break-all text-sm text-neon-cyan font-mono border border-white/5">
              {getReferralLink()}
            </div>
            <div className="space-y-2">
              <button
                onClick={handleCopyLink}
                className={`w-full py-3 rounded-xl font-bold transition flex items-center justify-center gap-2 ${copied ? 'bg-neon-green text-dark-900' : 'btn-neon'}`}
              >
                <ClipboardList className="w-4 h-4" />
                {copied ? 'Скопировано!' : 'Скопировать ссылку'}
              </button>
              <button onClick={() => { setShowInviteModal(false); setCopied(false); }} className="w-full py-3 text-slate-400 text-sm hover:text-white transition">
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА ВЫХОДА ===== */}
      {showLogoutModal && (
        <div className="fixed inset-0 bg-dark-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass p-6 w-full max-w-sm text-center border border-white/10 shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-2 font-display">Вы уверены?</h3>
            <p className="text-sm text-slate-400 mb-6">Вы хотите выйти из аккаунта?</p>
            <div className="flex flex-col gap-3">
              <button onClick={handleLogout} className="w-full py-3 bg-red-500 text-white rounded-xl font-bold hover:bg-red-600 transition">Да, выйти</button>
              <button onClick={() => setShowLogoutModal(false)} className="w-full py-3 bg-white/5 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition border border-white/5">Отмена</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== МОДАЛКА SHARE ===== */}
      {showShareModal && (
        <ShareModal moduleId="profile" userPhone={userPhoneForShare} onClose={() => setShowShareModal(false)} />
      )}
    </div>
  );
};

export default Profile;