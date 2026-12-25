import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Rocket, Users, Clock, Lock, Share2, Gift, Megaphone, Handshake,
  UserPlus, Check, X, Pencil, Trash2, Target, Flag, MessageCircle,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import {
  ProjectFull, Viewer, STATUS_BADGE, CATEGORY_LABEL, PARTNER_STATUS_LABEL,
  fmtMoney, fmtDate, daysLeft, progressPct,
} from './types';

const inputCls = 'w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 transition text-sm';

export default function ProjectDetails({ projectId, onBack }: { projectId: number; onBack: () => void }) {
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Модалка взноса
  const [pledgeOpen, setPledgeOpen] = useState(false);
  const [pledgeAmount, setPledgeAmount] = useState('');
  const [pledgeRewardId, setPledgeRewardId] = useState('');

  // Модалка «Стать партнёром»
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinRole, setJoinRole] = useState('');
  const [joinMessage, setJoinMessage] = useState('');

  // Приглашение партнёра (автор)
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [inviteShare, setInviteShare] = useState('');

  // Обновление от автора
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateContent, setUpdateContent] = useState('');

  // Жалоба и сообщение автору
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [complaintText, setComplaintText] = useState('');
  const [messageOpen, setMessageOpen] = useState(false);
  const [messageText, setMessageText] = useState('');

  // 🆕 26.docx: галерея проекта (только одобренные изображения)
  const [gallery, setGallery] = useState<{ id: number; url: string }[]>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    apiClient.get(`/api/projects/${projectId}/images`)
      .then((res) => {
        if (res.data.success) {
          setGallery((res.data.images || []).filter((i: { type: string; status: string }) => i.type === 'gallery' && i.status === 'approved'));
        }
      })
      .catch(() => {});
  }, [projectId]);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/projects/${projectId}`);
      if (res.data.success) {
        setProject(res.data.project);
        setViewer(res.data.viewer);
      } else setError(res.data.message || 'Проект не найден');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Не удалось загрузить проект');
    } finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const flash = (text: string, isError = false) => {
    if (isError) setError(text); else { setMsg(text); setError(''); }
    setTimeout(() => { setMsg(''); setError(''); }, 4000);
  };

  const authorAction = async (action: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/${action}`, {});
      if (res.data.success) { flash(res.data.message || 'Готово'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const submitPledge = async () => {
    const amount = Number(pledgeAmount);
    if (!Number.isInteger(amount) || amount <= 0) return flash('Сумма взноса: целое число больше 0', true);
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/pledge`, {
        amount,
        rewardId: pledgeRewardId ? Number(pledgeRewardId) : null,
      });
      if (res.data.success) {
        setPledgeOpen(false);
        const unlocked = res.data.unlockedAchievements || [];
        flash(unlocked.length ? `Взнос принят! 🏆 Открыты ачивки: ${unlocked.map((a: { title: string }) => a.title).join(', ')}` : 'Взнос принят. Спасибо за поддержку!');
        await load();
      } else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const submitJoin = async () => {
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/partners/join`, {
        role: joinRole.trim() || null,
        message: joinMessage.trim() || null,
      });
      if (res.data.success) { setJoinOpen(false); flash('Заявка отправлена автору'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const respondPartner = async (userId: number, accept: boolean) => {
    setBusy(true);
    try {
      const res = await apiClient.put(`/api/projects/${projectId}/partners/${userId}/${accept ? 'accept' : 'decline'}`, {});
      if (res.data.success) { flash(accept ? 'Партнёр принят' : 'Заявка отклонена'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const invitePartner = async () => {
    if (!invitePhone.trim()) return flash('Укажите телефон партнёра', true);
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/partners`, {
        phone: invitePhone.trim(),
        role: inviteRole.trim() || null,
        share: inviteShare ? Number(inviteShare) : null,
      });
      if (res.data.success) { setInvitePhone(''); setInviteRole(''); setInviteShare(''); flash('Приглашение отправлено'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const removePartner = async (userId: number) => {
    if (!window.confirm('Удалить партнёра из проекта?')) return;
    setBusy(true);
    try {
      const res = await apiClient.delete(`/api/projects/${projectId}/partners/${userId}`);
      if (res.data.success) { flash('Партнёр удалён'); await load(); }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const submitUpdate = async () => {
    if (updateTitle.trim().length < 3) return flash('Заголовок новости: минимум 3 символа', true);
    if (updateContent.trim().length < 5) return flash('Текст новости: минимум 5 символов', true);
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/updates`, {
        title: updateTitle.trim(),
        content: updateContent.trim(),
      });
      if (res.data.success) { setUpdateTitle(''); setUpdateContent(''); flash('Новость опубликована'); await load(); }
      else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const submitComplaint = async () => {
    if (complaintText.trim().length < 10) return flash('Опишите жалобу подробнее (минимум 10 символов)', true);
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/complaint`, { text: complaintText.trim() });
      if (res.data.success) {
        setComplaintOpen(false);
        setComplaintText('');
        flash(res.data.message || 'Жалоба отправлена в техподдержку');
      } else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const submitMessage = async () => {
    if (!messageText.trim()) return flash('Введите текст сообщения', true);
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/projects/${projectId}/messages`, { text: messageText.trim() });
      if (res.data.success) {
        setMessageOpen(false);
        setMessageText('');
        flash('Сообщение отправлено автору');
      } else flash(res.data.message || 'Ошибка', true);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      flash(e.response?.data?.message || 'Ошибка сервера', true);
    } finally { setBusy(false); }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: project?.title || 'Совместные проекты', url });
      } else {
        await navigator.clipboard.writeText(url);
        flash('Ссылка скопирована');
      }
    } catch { /* пользователь отменил шаринг */ }
  };

  const openPledge = (rewardId?: number, minAmount?: number) => {
    setPledgeRewardId(rewardId != null ? String(rewardId) : '');
    setPledgeAmount(minAmount != null ? String(minAmount) : '');
    setPledgeOpen(true);
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!project || !viewer) {
    return (
      <div className="space-y-4">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">{error || 'Проект не найден'}</div>
      </div>
    );
  }

  const badge = STATUS_BADGE[project.status] || STATUS_BADGE.draft;
  const pct = progressPct(project);
  const days = daysLeft(project.deadline);
  const acceptedPartners = project.partners.filter((p) => p.status === 'accepted');
  const pendingPartners = project.partners.filter((p) => p.status === 'pending');
  const invitedPartners = project.partners.filter((p) => p.status === 'invited');
  const selectedReward = project.rewards.find((r) => String(r.id) === pledgeRewardId);

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>

      {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg p-3 text-sm">{msg}</div>}
      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{error}</div>}

      {/* Баннер модерации для автора */}
      {viewer.isAuthor && ['pending', 'blocked'].includes(project.status) && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-sm text-amber-300 space-y-1">
          <div className="font-medium flex items-center gap-2"><Lock className="w-4 h-4" /> Проект сейчас не виден другим пользователям.</div>
          <div className="text-xs">
            Причина: {project.status === 'blocked'
              ? (project.blockedReason || 'заблокирован администратором')
              : (project.moderationReason || 'ожидает проверки модератором')}
          </div>
        </div>
      )}

      {/* Обложка + заголовок */}
      <div className="glass rounded-xl border border-white/5 overflow-hidden">
        <div className="relative h-48 bg-gradient-to-br from-amber-500/20 to-orange-600/20">
          {project.coverImage ? (
            <img src={project.coverImage} alt={project.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center"><Rocket className="w-14 h-14 text-amber-400/50" /></div>
          )}
        </div>
        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${badge.cls}`}>{badge.label}</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-white/5 text-slate-400 border-white/10">
              {CATEGORY_LABEL[project.category] || project.category}
            </span>
            {!project.isFree && (
              <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-purple-500/15 text-purple-300 border-purple-500/30 flex items-center gap-1">
                <Lock className="w-3 h-3" /> Платный проект — только для СМАРТ
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-white font-display leading-snug">{project.title}</h2>
          <div className="text-xs text-slate-500">
            Автор: {project.author?.phone}{project.city ? ` · ${project.city.name}` : ''} · создано {fmtDate(project.createdAt)}
          </div>

          {/* Прогресс */}
          <div className="space-y-2">
            <div className="h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-lg font-bold text-amber-300 font-mono">{fmtMoney(project.currentAmount)}</span>
              <span className="text-xs text-slate-500">цель {fmtMoney(project.goalAmount)} · {pct}%</span>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-400">
              <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {project.backersCount} спонсоров</span>
              <span className="flex items-center gap-1"><Handshake className="w-3.5 h-3.5" /> {acceptedPartners.length} партнёров</span>
              {project.status === 'active' && (
                <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {days} дн. до дедлайна ({fmtDate(project.deadline)})</span>
              )}
            </div>
            {project.flexibleGoal && (
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Target className="w-3 h-3" /> Гибкая цель: сбор сохраняется даже при недостижении цели
              </p>
            )}
            {viewer.myPledgeTotal > 0 && (
              <p className="text-[11px] text-green-400">Вы поддержали проект на {fmtMoney(viewer.myPledgeTotal)}</p>
            )}
          </div>

          {/* Кнопки действий */}
          <div className="flex flex-wrap gap-2 pt-1">
            {!viewer.isAuthor && viewer.canPledge && (
              <button
                onClick={() => openPledge()}
                className="flex-1 min-w-[140px] py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-amber-500/25 transition"
              >
                Поддержать
              </button>
            )}
            {!viewer.isAuthor && !viewer.canPledge && project.status === 'active' && !project.isFree && !viewer.isSmart && (
              <button
                onClick={() => navigate('/rcb')}
                className="flex-1 min-w-[140px] py-3 bg-purple-500/10 border border-purple-500/30 text-purple-300 font-medium rounded-xl hover:bg-purple-500/20 transition flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" /> Поддержка доступна в СМАРТ
              </button>
            )}
            {!viewer.isAuthor && ['active', 'funded'].includes(project.status) && !viewer.myPartner && (
              <button
                onClick={() => setJoinOpen(true)}
                className="flex-1 min-w-[140px] py-3 bg-white/5 border border-amber-500/30 text-amber-300 font-medium rounded-xl hover:bg-amber-500/10 transition flex items-center justify-center gap-2"
              >
                <Handshake className="w-4 h-4" /> Стать партнёром
              </button>
            )}
            {!viewer.isAuthor && project.status === 'active' && (
              <button
                onClick={() => setMessageOpen(true)}
                className="flex-1 min-w-[140px] py-3 bg-white/5 border border-white/10 text-slate-300 font-medium rounded-xl hover:bg-white/10 transition flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" /> Написать автору
              </button>
            )}
            <button
              onClick={share}
              className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition flex items-center gap-2"
              aria-label="Поделиться"
            >
              <Share2 className="w-4 h-4" />
            </button>
            {!viewer.isAuthor && (
              <button
                onClick={() => setComplaintOpen(true)}
                className="px-4 py-3 bg-white/5 border border-white/10 text-slate-500 rounded-xl hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/30 transition flex items-center gap-2"
                aria-label="Пожаловаться"
                title="Пожаловаться на проект"
              >
                <Flag className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Статус партнёрства viewer */}
          {viewer.myPartner && (
            <div className="text-xs text-slate-400">
              Ваше партнёрство: <span className="text-amber-300">{PARTNER_STATUS_LABEL[viewer.myPartner.status] || viewer.myPartner.status}</span>
              {viewer.myPartner.status === 'invited' && (
                <span className="flex gap-2 mt-2">
                  <button
                    onClick={() => {
                      const rec = project.partners.find((p) => p.id === viewer.myPartner?.id);
                      if (rec) respondPartner(rec.userId, true);
                    }}
                    disabled={busy}
                    className="px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition disabled:opacity-50"
                  >
                    Принять приглашение
                  </button>
                  <button
                    onClick={() => {
                      const rec = project.partners.find((p) => p.id === viewer.myPartner?.id);
                      if (rec) respondPartner(rec.userId, false);
                    }}
                    disabled={busy}
                    className="px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 text-xs rounded-lg hover:bg-white/10 transition disabled:opacity-50"
                  >
                    Отклонить
                  </button>
                </span>
              )}
            </div>
          )}

          {/* Управление автора */}
          {viewer.isAuthor && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
              {project.status === 'draft' && (
                <button onClick={() => authorAction('publish')} disabled={busy} className="px-3 py-2 bg-amber-600 text-white text-xs font-medium rounded-lg hover:bg-amber-700 transition disabled:opacity-50">
                  Подать на модерацию
                </button>
              )}
              {['draft', 'pending', 'active', 'blocked'].includes(project.status) && (
                <button onClick={() => navigate(`/projects/edit/${project.id}`)} className="px-3 py-2 bg-white/5 border border-white/10 text-slate-300 text-xs rounded-lg hover:bg-white/10 transition flex items-center gap-1">
                  <Pencil className="w-3 h-3" /> Редактировать
                </button>
              )}
              {project.status === 'funded' && (
                <button onClick={() => authorAction('complete')} disabled={busy} className="px-3 py-2 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition disabled:opacity-50">
                  Завершить проект
                </button>
              )}
              {['draft', 'pending', 'active', 'blocked', 'funded'].includes(project.status) && (
                <button
                  onClick={() => authorAction('cancel', 'Отменить проект? Все взносы будут возвращены спонсорам.')}
                  disabled={busy}
                  className="px-3 py-2 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-lg hover:bg-red-500/20 transition disabled:opacity-50"
                >
                  Отменить проект
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Описание */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-2">О проекте</h3>
        <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{project.description}</p>
      </div>

      {/* 🆕 26.docx: галерея под описанием (только approved) */}
      {gallery.length > 0 && (
        <div className="glass rounded-xl p-5 border border-white/5">
          <h3 className="text-sm font-bold text-white mb-3">Галерея</h3>
          <div className="grid grid-cols-3 gap-2">
            {gallery.map((img) => (
              <button key={img.id} onClick={() => setLightboxUrl(img.url)} className="relative h-24 sm:h-32 rounded-lg overflow-hidden border border-white/10 hover:border-amber-500/40 transition">
                <img src={img.url} alt="Фото проекта" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Лайтбокс галереи */}
      {lightboxUrl && (
        <div className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Фото проекта" className="max-w-full max-h-full object-contain rounded-lg" />
          <button className="absolute top-4 right-4 text-white/70 hover:text-white text-2xl" aria-label="Закрыть">✕</button>
        </div>
      )}

      {/* Награды */}
      {project.rewards.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><Gift className="w-4 h-4 text-amber-400" /> Награды</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {project.rewards.map((r) => {
              const soldOut = r.quantity != null && r.claimed >= r.quantity;
              return (
                <div key={r.id} className="glass rounded-xl p-4 border border-white/5 space-y-2">
                  <div className="text-sm font-bold text-white">{r.title}</div>
                  {r.description && <div className="text-xs text-slate-400">{r.description}</div>}
                  <div className="text-xs text-amber-300 font-mono">взнос от {fmtMoney(r.minContribution)}</div>
                  <div className="text-[11px] text-slate-500">
                    {r.quantity != null ? `Осталось: ${Math.max(0, r.quantity - r.claimed)} из ${r.quantity}` : 'Количество не ограничено'}
                    {r.deliveryDate ? ` · доставка: ${fmtDate(r.deliveryDate)}` : ''}
                  </div>
                  {viewer.canPledge && !soldOut && (
                    <button
                      onClick={() => openPledge(r.id, r.minContribution)}
                      className="w-full py-2 bg-amber-600/20 border border-amber-500/30 text-amber-300 text-xs font-medium rounded-lg hover:bg-amber-600/30 transition"
                    >
                      Поддержать
                    </button>
                  )}
                  {soldOut && <div className="text-xs text-slate-500 text-center py-1">Награды закончились</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Обновления */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Megaphone className="w-4 h-4 text-amber-400" /> Новости проекта ({project.updates.length})</h3>
        {viewer.isAuthor && ['active', 'funded', 'completed'].includes(project.status) && (
          <div className="glass rounded-xl p-4 border border-white/5 space-y-2">
            <input value={updateTitle} onChange={(e) => setUpdateTitle(e.target.value)} placeholder="Заголовок новости" maxLength={120} className={inputCls} />
            <textarea value={updateContent} onChange={(e) => setUpdateContent(e.target.value)} rows={3} placeholder="Что нового у проекта?" className={`${inputCls} resize-none`} />
            <button onClick={submitUpdate} disabled={busy} className="px-4 py-2 bg-amber-600 text-white text-xs font-medium rounded-lg hover:bg-amber-700 transition disabled:opacity-50">
              Опубликовать новость
            </button>
          </div>
        )}
        {project.updates.length === 0 ? (
          <div className="glass rounded-xl p-5 border border-white/5 text-center text-xs text-slate-500">Новостей пока нет</div>
        ) : (
          project.updates.map((u) => (
            <div key={u.id} className="glass rounded-xl p-4 border border-white/5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-white">{u.title}</div>
                <div className="text-[10px] text-slate-500 shrink-0">{fmtDate(u.publishedAt)}</div>
              </div>
              <p className="text-xs text-slate-300 mt-1.5 whitespace-pre-wrap">{u.content}</p>
              {!u.isPublic && <span className="text-[10px] text-slate-500">Видно только автору</span>}
            </div>
          ))
        )}
      </div>

      {/* Спонсоры */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Users className="w-4 h-4 text-amber-400" /> Спонсоры ({project.pledges.length})</h3>
        {project.pledges.length === 0 ? (
          <div className="glass rounded-xl p-5 border border-white/5 text-center text-xs text-slate-500">Станьте первым спонсором!</div>
        ) : (
          <div className="glass rounded-xl border border-white/5 divide-y divide-white/5">
            {project.pledges.map((pl) => (
              <div key={pl.id} className="flex items-center justify-between p-3 text-sm">
                <div>
                  <span className="text-slate-300">{pl.user.phone}</span>
                  {pl.reward && <span className="text-[10px] text-slate-500 block">награда: {pl.reward.title}</span>}
                </div>
                <span className="text-amber-300 font-mono">{fmtMoney(pl.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Партнёры */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Handshake className="w-4 h-4 text-amber-400" /> Партнёры ({acceptedPartners.length})</h3>
        {acceptedPartners.length > 0 && (
          <div className="glass rounded-xl border border-white/5 divide-y divide-white/5">
            {acceptedPartners.map((p) => (
              <div key={p.id} className="flex items-center justify-between p-3 text-sm">
                <div>
                  <span className="text-slate-300">{p.user.phone}</span>
                  <span className="text-[10px] text-slate-500 block">{p.role || 'Партнёр'}{p.share != null ? ` · доля ${p.share}%` : ''}</span>
                </div>
                {viewer.isAuthor && (
                  <button onClick={() => removePartner(p.userId)} disabled={busy} className="text-slate-500 hover:text-red-400 transition" aria-label="Удалить партнёра">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Заявки в партнёры (автор) */}
        {viewer.isAuthor && pendingPartners.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs text-slate-400">Заявки в партнёры:</div>
            {pendingPartners.map((p) => (
              <div key={p.id} className="glass rounded-xl p-3 border border-white/5 space-y-2">
                <div className="text-sm text-slate-300">{p.user.phone}{p.role ? ` · ${p.role}` : ''}</div>
                {p.message && <div className="text-xs text-slate-500">{p.message}</div>}
                <div className="flex gap-2">
                  <button onClick={() => respondPartner(p.userId, true)} disabled={busy} className="flex-1 py-2 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition disabled:opacity-50 flex items-center justify-center gap-1">
                    <Check className="w-3 h-3" /> Принять
                  </button>
                  <button onClick={() => respondPartner(p.userId, false)} disabled={busy} className="flex-1 py-2 bg-white/5 border border-white/10 text-slate-300 text-xs rounded-lg hover:bg-white/10 transition disabled:opacity-50 flex items-center justify-center gap-1">
                    <X className="w-3 h-3" /> Отклонить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {viewer.isAuthor && invitedPartners.length > 0 && (
          <div className="text-xs text-slate-500">
            Приглашены (ожидают ответа): {invitedPartners.map((p) => p.user.phone).join(', ')}
          </div>
        )}

        {/* Приглашение партнёра (автор) */}
        {viewer.isAuthor && ['active', 'funded'].includes(project.status) && (
          <div className="glass rounded-xl p-4 border border-white/5 space-y-2">
            <div className="text-xs text-slate-400 flex items-center gap-1"><UserPlus className="w-3.5 h-3.5" /> Пригласить партнёра (по телефону)</div>
            <input value={invitePhone} onChange={(e) => setInvitePhone(e.target.value)} placeholder="+7XXXXXXXXXX" className={inputCls} />
            <div className="grid grid-cols-2 gap-2">
              <input value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} placeholder="Роль (например: маркетолог)" className={inputCls} />
              <input type="number" min="0" max="100" value={inviteShare} onChange={(e) => setInviteShare(e.target.value)} placeholder="Доля, %" className={inputCls} />
            </div>
            <button onClick={invitePartner} disabled={busy} className="px-4 py-2 bg-amber-600 text-white text-xs font-medium rounded-lg hover:bg-amber-700 transition disabled:opacity-50">
              Отправить приглашение
            </button>
          </div>
        )}
      </div>

      {/* Модалка взноса */}
      {pledgeOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setPledgeOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Поддержать проект</h3>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Сумма взноса, ₽</label>
              <input type="number" min="1" step="100" value={pledgeAmount} onChange={(e) => setPledgeAmount(e.target.value)} placeholder="1000" className={inputCls} autoFocus />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Награда (необязательно)</label>
              <select value={pledgeRewardId} onChange={(e) => {
                setPledgeRewardId(e.target.value);
                const r = project.rewards.find((x) => String(x.id) === e.target.value);
                if (r && (!pledgeAmount || Number(pledgeAmount) < r.minContribution)) setPledgeAmount(String(r.minContribution));
              }} className={inputCls}>
                <option value="" className="bg-dark-900">Без награды</option>
                {project.rewards.map((r) => (
                  <option key={r.id} value={r.id} className="bg-dark-900" disabled={r.quantity != null && r.claimed >= r.quantity}>
                    {r.title} — от {fmtMoney(r.minContribution)}
                  </option>
                ))}
              </select>
              {selectedReward && (
                <p className="text-[11px] text-slate-500 mt-1">Минимальный взнос за награду: {fmtMoney(selectedReward.minContribution)}</p>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              MVP: взнос фиксируется сразу. Если проект не достигнет цели к дедлайну (и цель не гибкая), взнос будет возвращён.
            </p>
            <div className="flex gap-2">
              <button onClick={submitPledge} disabled={busy} className="flex-1 py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 transition">
                {busy ? 'Отправка…' : `Внести ${pledgeAmount ? fmtMoney(Number(pledgeAmount)) : ''}`}
              </button>
              <button onClick={() => setPledgeOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка «Стать партнёром» */}
      {joinOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setJoinOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Стать партнёром</h3>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Ваша роль (необязательно)</label>
              <input value={joinRole} onChange={(e) => setJoinRole(e.target.value)} placeholder="Например: разработчик, маркетолог" className={inputCls} />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1.5">Сообщение автору</label>
              <textarea value={joinMessage} onChange={(e) => setJoinMessage(e.target.value)} rows={3} placeholder="Чем можете быть полезны проекту?" className={`${inputCls} resize-none`} />
            </div>
            <div className="flex gap-2">
              <button onClick={submitJoin} disabled={busy} className="flex-1 py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 transition">
                {busy ? 'Отправка…' : 'Отправить заявку'}
              </button>
              <button onClick={() => setJoinOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка жалобы */}
      {complaintOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setComplaintOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2"><Flag className="w-5 h-5 text-red-400" /> Пожаловаться на проект</h3>
            <p className="text-xs text-slate-500">Жалоба будет направлена в техподдержку. Не более 3 жалоб на проект за 30 дней.</p>
            <textarea
              value={complaintText}
              onChange={(e) => setComplaintText(e.target.value)}
              rows={4}
              placeholder="Опишите нарушение (минимум 10 символов)"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-red-500 transition text-sm resize-none"
              autoFocus
            />
            <div className="flex gap-2">
              <button onClick={submitComplaint} disabled={busy} className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">
                {busy ? 'Отправка…' : 'Отправить жалобу'}
              </button>
              <button onClick={() => setComplaintOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка сообщения автору */}
      {messageOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setMessageOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2"><MessageCircle className="w-5 h-5 text-amber-400" /> Написать автору</h3>
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value.slice(0, 500))}
              rows={4}
              placeholder="Ваш вопрос автору проекта (до 500 символов, не более 5 сообщений в сутки)"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 transition text-sm resize-none"
              autoFocus
            />
            <div className="text-xs text-slate-600 text-right">{messageText.length}/500</div>
            <div className="flex gap-2">
              <button onClick={submitMessage} disabled={busy} className="flex-1 py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 transition">
                {busy ? 'Отправка…' : 'Отправить'}
              </button>
              <button onClick={() => setMessageOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
