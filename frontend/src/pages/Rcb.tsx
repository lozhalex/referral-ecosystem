import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crown, Users, TrendingUp, Share2, UserPlus, Badge,
  ExternalLink, Clock, Wallet, CheckCircle2, Zap, Copy, Upload, Hourglass,
  AlertCircle, Link, Info, QrCode
} from 'lucide-react';
import Header from '../components/Header';
import BoomerangEffect from '../components/BoomerangEffect';
import ShareModal from '../components/ShareModal';
import { apiClient } from '../api/client';
import { useToast } from '../hooks/useToast';

interface MeUser { id: number; phone: string; rcbTariff: string; rcbCode: string | null }
interface MyApplication { id: number; claimedTariff: string; status: string; rejectReason: string | null; createdAt: string }

export default function Rcb() {
  const navigate = useNavigate();
  const toast = useToast();
  const token = localStorage.getItem('token');
  const user = token ? JSON.parse(atob(token.split('.')[1])) : null;
  const [me, setMe] = useState<MeUser | null>(null);
  const [app, setApp] = useState<MyApplication | null>(null);
  const [waitingMessage, setWaitingMessage] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [showTariffModal, setShowTariffModal] = useState(false);
  const [tariffChoice, setTariffChoice] = useState<'free' | 'smart' | null>(null);
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');
  const [smartLink, setSmartLink] = useState('');
  const [appBusy, setAppBusy] = useState(false);
  const [appError, setAppError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showAddCodeModal, setShowAddCodeModal] = useState(false);
  const [addCodeInput, setAddCodeInput] = useState('');
  const [addCodeError, setAddCodeError] = useState('');
  const [addCodeBusy, setAddCodeBusy] = useState(false);
  const [showSmartInstructionModal, setShowSmartInstructionModal] = useState(false);
  const [showQrShare, setShowQrShare] = useState(false); // 🆕 28.docx: QR реферальной ссылки

  const loadState = useCallback(async () => {
    if (!token) return;
    try {
      const [meRes, appRes] = await Promise.all([
        apiClient.get('/api/auth/me'),
        apiClient.get('/api/rcb/my-application'),
      ]);
      if (meRes.data.success) setMe(meRes.data.user);
      if (appRes.data.success) setApp(appRes.data.application);
    } catch { /* ignore */ }
  }, [token]);

  useEffect(() => { loadState(); }, [loadState]);

  const handleLogout = () => {
    localStorage.removeItem('token');
    window.location.reload();
  };

  // Новая логика кнопки «Активировать СМАРТ»
  const handleBecomeSmart = () => {
    if (!user) {
      localStorage.setItem('redirectAfterLogin', '/rcb');
      navigate('/login');
      return;
    }
    if (tariff === 'smart') return; // кнопка скрыта
    if (tariff === 'free') {
      setShowSmartInstructionModal(true);
      return;
    }
    // tariff === 'none' — скролл к шагу 2 (регистрация в РЦБ)
    const step2 = document.getElementById('step-rcb-registration');
    if (step2) step2.scrollIntoView({ behavior: 'smooth' });
  };

  const handleGoToRegistration = async () => {
    setLinkBusy(true);
    try {
      const res = await apiClient.get('/api/rcb/referral-link');
      if (res.data.success) {
        if (res.data.mode === 'waiting') {
          setWaitingMessage(res.data.message);
        } else if (res.data.url) {
          window.open(res.data.url, '_blank');
        }
      } else {
        toast.error(res.data.message || 'Ошибка');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || 'Ошибка сервера');
    } finally { setLinkBusy(false); }
  };

  const submitApplication = async () => {
    setAppError('');
    setAppBusy(true);
    try {
      if (tariffChoice === 'free') {
        if (!screenshotFile) { setAppError('Загрузите скриншот профиля РЦБ (jpg/png, до 5 МБ)'); return; }
        const fd = new FormData();
        fd.append('screenshot', screenshotFile);
        const up = await apiClient.post('/api/rcb/screenshot', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        if (!up.data.success) { setAppError(up.data.message || 'Ошибка загрузки скриншота'); return; }
        const res = await apiClient.post('/api/rcb/application', { claimedTariff: 'free', screenshot: up.data.path });
        if (!res.data.success) { setAppError(res.data.message || 'Ошибка'); return; }
      } else {
        const res = await apiClient.post('/api/rcb/application', { claimedTariff: 'smart', rcbReferralLink: smartLink.trim() });
        if (!res.data.success) { setAppError(res.data.message || 'Ошибка'); return; }
      }
      toast.success('Заявка отправлена на проверку');
      setShowTariffModal(false);
      setTariffChoice(null);
      setScreenshotFile(null);
      setScreenshotPreview('');
      setSmartLink('');
      await loadState();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setAppError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setAppBusy(false); }
  };

  const copyPersonalLink = async () => {
    if (!me?.rcbCode) return;
    try {
      await navigator.clipboard.writeText(`https://rcpay.ru/r/${me.rcbCode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleAddCode = async () => {
    setAddCodeError('');
    setAddCodeBusy(true);
    try {
      const m = addCodeInput.trim().match(/^https:\/\/rcpay\.ru\/r\/([A-Za-z0-9]{8})$/i);
      if (!m) {
        setAddCodeError('Неверный формат ссылки. Пример: https://rcpay.ru/r/9AXH2XX2');
        return;
      }
      const res = await apiClient.post('/api/rcb/save-code', { rcbCode: m[1].toUpperCase() });
      if (res.data.success) {
        setShowAddCodeModal(false);
        setAddCodeInput('');
        await loadState();
        toast.success('Ссылка сохранена!');
      } else {
        setAddCodeError(res.data.message || 'Ошибка');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setAddCodeError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setAddCodeBusy(false);
    }
  };

  const tariff = me?.rcbTariff || 'none';
  const personalLink = me?.rcbCode ? `https://rcpay.ru/r/${me.rcbCode}` : '';

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100 relative overflow-x-hidden">
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/3 w-96 h-96 bg-purple-600/5 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />

      <Header user={user} onLogout={handleLogout} />

      <main className="relative z-10">
        {user && (
          <section className="px-4 pt-10 pb-4">
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="glass rounded-2xl border border-white/10 p-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-green-500/15 border border-green-500/30 flex items-center justify-center">
                    <UserPlus className="w-5 h-5 text-green-400" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">1. Регистрация в Бумеранге</div>
                    <div className="text-xs text-slate-500">{me?.phone || user.phone}</div>
                  </div>
                </div>
                <span className="text-xs px-3 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Выполнено
                </span>
              </div>

              <div id="step-rcb-registration" className="glass rounded-2xl border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center">
                      <ExternalLink className="w-5 h-5 text-purple-400" />
                    </div>
                    <div className="text-sm font-bold text-white">2. Регистрация в РЦБ</div>
                  </div>
                  {tariff !== 'none' && (
                    <span className={`text-xs px-3 py-1 rounded-full border font-medium flex items-center gap-1 ${
                      tariff === 'smart' ? 'bg-green-500/15 text-green-400 border-green-500/30' : 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                    }`}>
                      <CheckCircle2 className="w-3 h-3" /> Выполнено · {tariff === 'smart' ? 'СМАРТ' : 'ФРИ'}
                    </span>
                  )}
                </div>

                {tariff === 'none' && (
                  <>
                    {waitingMessage ? (
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3">
                        <Hourglass className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <p className="text-sm text-amber-300">{waitingMessage}</p>
                      </div>
                    ) : (
                      <button
                        onClick={handleGoToRegistration}
                        disabled={linkBusy}
                        className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-5 h-5" /> {linkBusy ? 'Загрузка…' : 'Перейти к регистрации'}
                      </button>
                    )}
                    <button
                      onClick={() => { setShowTariffModal(true); setTariffChoice(null); setAppError(''); }}
                      className="w-full text-center text-sm text-cyan-400 hover:text-cyan-300 underline underline-offset-2 transition"
                    >
                      Я зарегистрирован в РЦБ
                    </button>
                    {app?.status === 'pending' && (
                      <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
                        ⏳ Ваша заявка ({app.claimedTariff === 'smart' ? 'СМАРТ' : 'ФРИ'}) на проверке у администратора.
                      </div>
                    )}
                    {app?.status === 'rejected' && (
                      <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
                        Заявка отклонена: {app.rejectReason}. Вы можете подать новую.
                      </div>
                    )}
                  </>
                )}

                {tariff === 'free' && (
                  <p className="text-xs text-slate-400">
                    Чтобы приглашать друзей и получать бонусы — активируйте СМАРТ (шаг 3).
                  </p>
                )}

                {tariff === 'smart' && !personalLink && (
                  <div className="space-y-3">
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <p className="text-sm text-amber-300">
                        Ваша реферальная ссылка РЦБ не добавлена. Добавьте её, чтобы ваши рефералы регистрировались под вами.
                      </p>
                    </div>
                    <button
                      onClick={() => { setShowAddCodeModal(true); setAddCodeInput(''); setAddCodeError(''); }}
                      className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition flex items-center justify-center gap-2"
                    >
                      <Link className="w-5 h-5" />
                      Добавить реферальную ссылку РЦБ
                    </button>
                  </div>
                )}

                {tariff === 'smart' && personalLink && (
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-cyan-300 truncate">{personalLink}</code>
                    <button
                      onClick={copyPersonalLink}
                      className="px-4 py-2.5 bg-white/5 border border-white/10 text-slate-300 rounded-lg hover:bg-white/10 transition flex items-center gap-2 text-sm"
                    >
                      <Copy className="w-4 h-4" /> {copied ? 'Скопировано' : 'Скопировать'}
                    </button>
                  </div>
                )}
              </div>

              <div className="glass rounded-2xl border border-white/10 p-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                    <Crown className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">3. Активация СМАРТ</div>
                    <div className="text-xs text-slate-500">1990 ₽ разово · 500 ₽ за каждого друга</div>
                  </div>
                </div>
                {tariff === 'smart' ? (
                  <span className="text-xs px-3 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> СМАРТ активирован
                  </span>
                ) : (
                  <button
                    onClick={handleBecomeSmart}
                    className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-sm font-bold rounded-lg hover:shadow-lg transition"
                  >
                    {tariff === 'free' ? 'Активировать СМАРТ' : 'Перейти к регистрации в РЦБ'}
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        <section className={`relative ${user ? 'min-h-[40vh]' : 'min-h-[70vh]'} flex items-center justify-center px-4 py-20`}>
          <div className="max-w-4xl mx-auto text-center space-y-8">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-purple-500/10 border border-purple-500/30 rounded-full">
              <Crown className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-purple-300 font-medium">Тариф СМАРТ · 1990 ₽ разово</span>
            </div>
            <h1 className="text-4xl md:text-6xl font-bold font-display tracking-tight bg-gradient-to-r from-purple-400 via-white to-cyan-400 bg-clip-text text-transparent">
              Инвестиция, которая возвращается
            </h1>
            <p className="text-lg md:text-xl text-gray-400 max-w-2xl mx-auto leading-relaxed">
              Один раз оплатил — получаешь постоянно. Доступ ко всем модулям экосистемы и бонусы за каждого приглашённого друга.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
              {user && tariff === 'smart' ? (
                <div className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl font-bold text-lg text-center">
                 СМАРТ активирован
                </div>
              ) : (
                <button
                  onClick={handleBecomeSmart}
                  className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-lg hover:shadow-purple-500/25 transition-all transform hover:scale-105"
                >
                  {user ? (tariff === 'free' ? 'Активировать СМАРТ' : 'Перейти к регистрации в РЦБ') : 'Стать СМАРТ'}
                </button>
              )}
              {user && (
                <button
                  onClick={() => window.open('https://rcpay.ru', '_blank')}
                  className="w-full sm:w-auto px-8 py-4 bg-white/5 border border-white/10 text-gray-300 rounded-xl font-medium text-lg hover:bg-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
                >
                  Узнать больше о РЦБ
                  <ExternalLink className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
          <div className="max-w-4xl mx-auto text-center space-y-6">
            <h2 className="text-3xl md:text-4xl font-bold font-display text-white">Что такое Бумеранг</h2>
            <p className="text-lg text-gray-300 leading-relaxed max-w-3xl mx-auto">
              Бумеранг — это экосистема взаимопомощи, где каждый модуль решает конкретную жизненную задачу.
              Мы создали платформу, где люди кооперируются, экономят и поддерживают друг друга.
            </p>
            <p className="text-xl text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400 font-display font-bold">
              Здесь добро возвращается — как бумеранг.
            </p>
          </div>
        </section>

        {user && (
          <section className="py-20 px-4">
            <div className="max-w-4xl mx-auto">
              <div className="glass p-8 md:p-12 border border-white/10 rounded-3xl relative overflow-hidden">
                <div className="absolute -top-20 -right-20 w-64 h-64 bg-purple-600/10 rounded-full filter blur-3xl pointer-events-none" />
                <div className="absolute -bottom-20 -left-20 w-64 h-64 bg-cyan-600/10 rounded-full filter blur-3xl pointer-events-none" />
                <div className="relative z-10 space-y-6">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-cyan-500 rounded-xl flex items-center justify-center">
                      <Users className="w-6 h-6 text-white" />
                    </div>
                    <h2 className="text-3xl md:text-4xl font-bold font-display text-white">Сила сообщества</h2>
                  </div>
                  <p className="text-lg text-gray-300 leading-relaxed">
                    Каждый СМАРТ — это не просто пользователь с расширенными возможностями.
                    Это <strong className="text-white">соавтор экосистемы</strong>.
                  </p>
                  <p className="text-lg text-gray-300 leading-relaxed">
                    Чем больше нас — тем сильнее Бумеранг. Больше модулей, больше партнёров,
                    больше возможностей для каждого. Мы растём вместе, и каждый новый СМАРТ
                    усиливает платформу для всех.
                  </p>
                  <div className="pt-4 border-t border-white/10">
                    <p className="text-xl text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400 font-display font-bold italic">
                      Это не тариф. Это вклад в общее дело, которое возвращается к вам сторицей.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
          <div className="max-w-4xl mx-auto space-y-10">
            <div className="text-center space-y-4">
              <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                Один раз оплатил — получаешь постоянно
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-5">
                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <Wallet className="w-6 h-6 text-purple-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Не подписка, а инвестиция</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Тариф СМАРТ — это не подписка. Вы платите <strong className="text-white">1990 ₽ один раз</strong> и
                        получаете доступ ко всем модулям навсегда.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <TrendingUp className="w-6 h-6 text-cyan-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Главная выгода — реферальная система</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Каждый друг, который активирует СМАРТ по вашей ссылке, приносит вам
                        <strong className="text-white"> 500 ₽</strong>. Без лимитов, без ежемесячных взносов,
                        без скрытых условий.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <Clock className="w-6 h-6 text-green-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Пассивный бонус</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Это не доход «здесь и сейчас». Это пассивный бонус, который растёт
                        вместе с вашей сетью.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="glass p-6 border border-purple-500/30 rounded-2xl bg-gradient-to-br from-purple-500/5 to-cyan-500/5">
                <h3 className="text-xl font-bold text-white mb-6 font-display">Точка окупаемости</h3>
                <div className="space-y-4">
                  {[
                    { friends: 4, profit: 0, label: 'Тариф окупился', highlight: true },
                    { friends: 10, profit: 3010, label: '+3 010 ₽ чистыми', highlight: false },
                    { friends: 20, profit: 8010, label: '+8 010 ₽ чистыми', highlight: false },
                    { friends: 50, profit: 23010, label: '+23 010 ₽ чистыми', highlight: false }
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between p-4 rounded-xl border transition ${
                        item.highlight
                          ? 'bg-purple-500/10 border-purple-500/30'
                          : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                          item.highlight
                            ? 'bg-gradient-to-br from-purple-500 to-cyan-500 text-white'
                            : 'bg-white/10 text-slate-300'
                        }`}>
                          {item.friends}
                        </div>
                        <div>
                          <p className="text-sm text-slate-400">друг{item.friends === 1 ? '' : item.friends < 5 ? 'а' : ''}</p>
                          <p className={`font-bold ${item.highlight ? 'text-white' : 'text-slate-300'}`}>
                            {item.label}
                          </p>
                        </div>
                      </div>
                      {item.highlight && (
                        <CheckCircle2 className="w-6 h-6 text-green-400" />
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-4 text-center">
                  Расчёт: 1990 ₽ вход + 500 ₽ × N друзей − 1990 ₽ = чистая прибыль
                </p>
              </div>
            </div>
          </div>
        </section>

        {user && (
          <section className="py-20 px-4">
            <div className="max-w-6xl mx-auto">
              <div className="text-center mb-12 space-y-4">
                <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                  Эффект бумеранга в действии
                </h2>
                <p className="text-gray-400 max-w-2xl mx-auto">
                  Посмотри, как одно действие запускает цепочку взаимопомощи внутри экосистемы
                </p>
              </div>
              <BoomerangEffect />
            </div>
          </section>
        )}

        {user && (
          <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
            <div className="max-w-5xl mx-auto">
              <div className="text-center mb-16 space-y-4">
                <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                  4 шага к максимальной выгоде
                </h2>
                <p className="text-gray-400">
                  От регистрации до пассивного дохода — всё прозрачно
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
                <div className="hidden md:block absolute top-16 left-[12%] right-[12%] h-0.5 bg-gradient-to-r from-purple-500/30 via-cyan-500/30 to-purple-500/30" />
                {[
                  { step: '01', icon: UserPlus, title: 'Регистрация', desc: 'Создаёте аккаунт за 1 минуту', color: 'from-purple-500 to-purple-600' },
                  { step: '02', icon: Crown, title: 'Активация СМАРТ', desc: 'Оплачиваете тариф 1990 ₽', color: 'from-cyan-500 to-cyan-600' },
                  { step: '03', icon: Share2, title: 'Приглашение', desc: 'Делитесь ссылкой с друзьями', color: 'from-pink-500 to-pink-600' },
                  { step: '04', icon: TrendingUp, title: 'Масштабирование', desc: 'Получаете бонусы за каждого платного реферала', color: 'from-green-500 to-green-600' }
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <div key={idx} className="relative z-10 flex flex-col items-center text-center">
                      <div className={`w-32 h-32 bg-gradient-to-br ${item.color} rounded-2xl flex items-center justify-center mb-6 shadow-lg relative`}>
                        <Icon className="w-12 h-12 text-white" />
                        <div className="absolute -top-3 -right-3 w-8 h-8 bg-slate-950 border-2 border-white/20 rounded-full flex items-center justify-center">
                          <span className="text-xs font-bold text-white">{item.step}</span>
                        </div>
                      </div>
                      <h3 className="text-lg font-bold text-white mb-2 font-display">{item.title}</h3>
                      <p className="text-gray-400 text-sm">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        <section className="py-24 px-4 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-t from-purple-900/10 to-transparent pointer-events-none" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-600/5 rounded-full filter blur-3xl pointer-events-none" />
          <div className="max-w-3xl mx-auto text-center relative z-10 space-y-8">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-500/10 border border-cyan-500/30 rounded-full">
              <Zap className="w-4 h-4 text-cyan-400" />
              <span className="text-sm text-cyan-300 font-medium">Начните сегодня</span>
            </div>
            <h2 className="text-3xl md:text-5xl font-bold font-display text-white">
              Готовы стать частью клуба?
            </h2>
            <p className="text-gray-400 text-lg max-w-xl mx-auto">
              {user
                ? (tariff === 'smart'
                    ? 'У вас уже активирован тариф СМАРТ. Делитесь ссылкой с друзьями и получайте бонусы.'
                    : 'Активируйте тариф СМАРТ и получите доступ ко всем модулям экосистемы.')
                : 'Присоединяйтесь к закрытому клубу, где каждое действие возвращается бумерангом.'}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
              {user && tariff === 'smart' ? (
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                  <div className="w-full sm:w-auto px-10 py-4 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl font-bold text-lg flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-5 h-5" />
                    СМАРТ активирован
                  </div>
                  {/* 🆕 28.docx: быстрый доступ к QR-коду реферальной ссылки */}
                  <button
                    onClick={() => setShowQrShare(true)}
                    className="w-full sm:w-auto px-6 py-4 bg-white/5 border border-cyan-500/30 text-cyan-300 rounded-xl font-bold text-lg hover:bg-cyan-500/10 transition flex items-center justify-center gap-2"
                    title="QR-код вашей реферальной ссылки"
                  >
                    <QrCode className="w-5 h-5" />
                    QR-код ссылки
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleBecomeSmart}
                  className="w-full sm:w-auto px-10 py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-xl hover:shadow-purple-500/30 transition-all transform hover:scale-105 flex items-center justify-center gap-2"
                >
                  <Crown className="w-5 h-5" />
                  {user ? (tariff === 'free' ? 'Активировать СМАРТ' : 'Перейти к регистрации в РЦБ') : 'Стать СМАРТ'}
                </button>
              )}
            </div>
            {user && tariff !== 'smart' && (
              <p className="text-xs text-slate-500 pt-4">
                Оплата проходит через защищённую систему РЦБ. После подтверждения администратором статус активируется автоматически.
              </p>
            )}
          </div>
        </section>

        <footer className="text-center text-sm text-slate-500 pb-8 border-t border-white/5 pt-8">
          <p>© 2026 Бумеранг · Один аккаунт — все сервисы</p>
        </footer>
      </main>

      {showTariffModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setShowTariffModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Какой у вас тариф в РЦБ?</h3>
            {!tariffChoice && (
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setTariffChoice('free')}
                  className="p-4 rounded-xl bg-white/5 border border-white/10 hover:border-blue-500/40 transition text-center"
                >
                  <div className="w-14 h-14 mx-auto mb-2 rounded-xl bg-blue-500/10 flex items-center justify-center">
                    <Badge className="w-8 h-8 text-blue-400" />
                  </div>
                  <div className="text-sm font-bold text-white">ФРИ</div>
                  <div className="text-xs text-slate-500 mt-1">Скриншот профиля РЦБ</div>
                </button>
                <button
                  onClick={() => setTariffChoice('smart')}
                  className="p-4 rounded-xl bg-white/5 border border-white/10 hover:border-purple-500/40 transition text-center"
                >
                  <div className="w-14 h-14 mx-auto mb-2 rounded-xl bg-purple-500/10 flex items-center justify-center">
                    <Crown className="w-8 h-8 text-purple-400" />
                  </div>
                  <div className="text-sm font-bold text-white">СМАРТ</div>
                  <div className="text-xs text-slate-500 mt-1">Реферальная ссылка</div>
                </button>
              </div>
            )}
            {tariffChoice === 'free' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Загрузите скриншот профиля РЦБ, где напротив «Тарифы» написано ФРИ (jpg/png, до 5 МБ).
                </p>
                <label className="block cursor-pointer">
                  <div className="relative h-40 rounded-xl border border-dashed border-white/15 bg-white/5 overflow-hidden flex items-center justify-center hover:border-cyan-500/40 transition">
                    {screenshotPreview ? (
                      <img src={screenshotPreview} alt="Скриншот" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-sm text-slate-500 flex items-center gap-2"><Upload className="w-5 h-5" /> Выбрать файл</span>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 5 * 1024 * 1024) { setAppError('Файл больше 5 МБ'); return; }
                      setAppError('');
                      setScreenshotFile(f);
                      setScreenshotPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
              </div>
            )}
            {tariffChoice === 'smart' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Вставьте вашу реферальную ссылку РЦБ формата https://rcpay.ru/r/XXXXXXXX
                </p>
                <input
                  value={smartLink}
                  onChange={(e) => setSmartLink(e.target.value)}
                  placeholder="https://rcpay.ru/r/XXXXXXXX"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-purple-500 transition text-sm"
                />
              </div>
            )}
            {appError && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{appError}</div>}
            <div className="flex gap-2">
              {tariffChoice && (
                <button
                  onClick={submitApplication}
                  disabled={appBusy}
                  className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl disabled:opacity-50 transition"
                >
                  {appBusy ? 'Отправка…' : 'Отправить заявку'}
                </button>
              )}
              <button
                onClick={() => { setShowTariffModal(false); setTariffChoice(null); }}
                className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddCodeModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setShowAddCodeModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Ваша реферальная ссылка РЦБ</h3>
            <p className="text-sm text-slate-400">
              После активации СМАРТ в РЦБ вы получили личную ссылку. Вставьте её здесь, чтобы ваши рефералы регистрировались под вами.
            </p>
            <input
              value={addCodeInput}
              onChange={(e) => setAddCodeInput(e.target.value)}
              placeholder="https://rcpay.ru/r/XXXXXXXX"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-purple-500 transition text-sm"
            />
            {addCodeError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{addCodeError}</div>
            )}
            <div className="flex gap-2">
              <button
                onClick={handleAddCode}
                disabled={addCodeBusy}
                className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl disabled:opacity-50 transition"
              >
                {addCodeBusy ? 'Сохранение…' : 'Сохранить'}
              </button>
              <button
                onClick={() => setShowAddCodeModal(false)}
                className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {showSmartInstructionModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setShowSmartInstructionModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center">
                <Info className="w-6 h-6 text-purple-400" />
              </div>
              <h3 className="text-lg font-bold text-white font-display">Как активировать СМАРТ</h3>
            </div>
            <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
              <p>Оплата тарифа СМАРТ (1990 ₽) происходит <strong className="text-white">внешне — в приложении РЦБ</strong>. Бумеранг только подтверждает факт оплаты.</p>
              <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-2">
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Порядок действий:</p>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Оплатите 1990 ₽ в приложении РЦБ</li>
                  <li>Вернитесь сюда и нажмите <strong className="text-cyan-400">«Я зарегистрирован в РЦБ»</strong></li>
                  <li>Выберите <strong className="text-purple-400">СМАРТ</strong></li>
                  <li>Вставьте вашу реферальную ссылку <code className="text-xs bg-white/10 px-1.5 py-0.5 rounded">https://rcpay.ru/r/XXXXXXXX</code></li>
                  <li>Отправьте заявку на проверку</li>
                </ol>
              </div>
              <p className="text-xs text-slate-400">
                После подтверждения администратором статус активируется автоматически. Вы получите личную реферальную ссылку и бонусы за каждого приглашённого друга.
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => { setShowSmartInstructionModal(false); setShowTariffModal(true); setTariffChoice('smart'); }}
                className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl transition"
              >
                Я оплатил — подать заявку
              </button>
              <button
                onClick={() => setShowSmartInstructionModal(false)}
                className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🆕 28.docx: модалка приглашения сразу на вкладке QR */}
      {showQrShare && user && (
        <ShareModal moduleId="home" userPhone={user.phone} initialTab="qr" onClose={() => setShowQrShare(false)} />
      )}
    </div>
  );
}