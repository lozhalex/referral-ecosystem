import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';

interface Level {
  userId: number;
  phone: string;
  name: string;
  level: number;
  rcbTariff: string;
  notified: boolean;
  notifiedAt: string | null;
}

interface Escalation {
  id: number;
  initiator: { id: number; phone: string };
  levels: Level[];
  stage: number;
  status: string;
  closedReason: string | null;
  capturedBy: number | null;
  startedAt: string;
  lastStageAt: string;
  nextStageAt: string | null;
  fallbackAt: string | null;
  pendingApplications: { id: number; userId: number }[];
  superRefUrl: string;
}

const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

const remaining = (iso: string | null, now: number) => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'сейчас';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h}ч ${m}м`;
};

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  active: { label: 'Активна', cls: 'bg-amber-500/20 text-amber-300' },
  captured: { label: 'Перехвачена (СМАРТ)', cls: 'bg-green-500/20 text-green-300' },
  fallback: { label: 'Fallback (ссылка основателя)', cls: 'bg-purple-500/20 text-purple-300' },
  closed: { label: 'Закрыта админом', cls: 'bg-gray-500/20 text-gray-400' },
};

const TARIFF_BADGE: Record<string, string> = {
  none: 'bg-gray-500/20 text-gray-400',
  free: 'bg-cyan-500/20 text-cyan-300',
  smart: 'bg-green-500/20 text-green-300',
};

export default function AdminRcbEscalations({ onGoToApplications }: { onGoToApplications?: () => void }) {
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'active' | 'history'>('active');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/api/admin/rcb/escalations?status=${mode}`);
      if (res.data.success) setEscalations(res.data.escalations || []);
      else setError(res.data.message || 'Ошибка загрузки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки эскалаций');
    } finally { setLoading(false); }
  }, [mode]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };

  const act = async (id: number, action: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(id);
    try {
      const res = await apiClient.post(`/api/admin/rcb/escalations/${id}/${action}`, {});
      if (res.data.success) { flash(res.data.message || 'Готово'); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusyId(null); }
  };

  return (
    <div className="bg-slate-900 border border-white/10 rounded-lg overflow-hidden">
      <div className="p-6 border-b border-white/10">
        <h2 className="text-lg font-semibold text-gray-100">Эскалации РЦБ («умный мостик»)</h2>
        <p className="text-sm text-gray-400 mt-1">
          Этап 1 — прямой реферер; каждые 24ч — следующий уровень; через 48ч — ссылка основателя.
          Кто первым активирует СМАРТ — перехватывает реферала.
        </p>
        <div className="flex gap-2 mt-4">
          <button onClick={() => setMode('active')} className={`px-4 py-2 text-sm rounded-lg transition ${mode === 'active' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}>Активные</button>
          <button onClick={() => setMode('history')} className={`px-4 py-2 text-sm rounded-lg transition ${mode === 'history' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}>История</button>
        </div>
      </div>

      {msg && <div className="mx-6 mt-4 bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">{msg}</div>}
      {error && <div className="mx-6 mt-4 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">{error}</div>}

      <div className="p-6 space-y-4">
        {loading ? (
          <p className="text-gray-500 text-center py-6">Загрузка...</p>
        ) : escalations.length === 0 ? (
          <p className="text-gray-500 text-center py-6">{mode === 'active' ? 'Активных эскалаций нет' : 'История пуста'}</p>
        ) : escalations.map((esc) => {
          const st = STATUS_LABEL[esc.status] || STATUS_LABEL.active;
          return (
            <div key={esc.id} className="bg-slate-800/50 border border-white/10 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-gray-300">
                  Инициатор (Петя): <span className="font-mono font-bold text-white">{esc.initiator.phone}</span>
                  <span className="text-gray-500"> · старт {fmtDate(esc.startedAt)}</span>
                </div>
                <span className={`px-2 py-1 text-xs font-semibold rounded-full ${st.cls}`}>{st.label}{esc.closedReason ? ` · ${esc.closedReason}` : ''}</span>
              </div>

              {/* Цепочка уровней */}
              <div className="space-y-1.5">
                {esc.levels.length === 0 && <p className="text-xs text-gray-500">Цепочка рефереров пуста</p>}
                {esc.levels.map((lv) => {
                  const pendingApp = esc.pendingApplications.find((p) => p.userId === lv.userId);
                  return (
                    <div key={lv.userId} className="flex flex-wrap items-center gap-2 text-sm bg-white/5 rounded-lg px-3 py-2">
                      <span className="text-xs text-gray-500 w-16">Ур. {lv.level}</span>
                      <a href={`tel:${lv.phone}`} className="font-mono text-cyan-300 hover:underline">{lv.phone}</a>
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${TARIFF_BADGE[lv.rcbTariff] || TARIFF_BADGE.none}`}>
                        {lv.rcbTariff === 'smart' ? 'СМАРТ' : lv.rcbTariff === 'free' ? 'ФРИ' : 'не в РЦБ'}
                      </span>
                      {lv.notified ? (
                        <span className="text-xs text-green-400">✓ уведомлён {fmtDate(lv.notifiedAt)}</span>
                      ) : (
                        <span className="text-xs text-gray-500">не уведомлён</span>
                      )}
                      {pendingApp && (
                        <span className="text-xs text-amber-300 flex items-center gap-1">
                          ⏳ подал заявку на СМАРТ
                          {onGoToApplications && (
                            <button onClick={onGoToApplications} className="underline underline-offset-2 hover:text-amber-200">[перейти к заявке]</button>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Таймеры */}
              {esc.status === 'active' && (
                <div className="flex flex-wrap gap-4 text-xs text-gray-400">
                  <span>Этап: <b className="text-white">{esc.stage}</b></span>
                  <span>Следующий этап через: <b className="text-amber-300">{remaining(esc.nextStageAt, now)}</b></span>
                  <span>Fallback через: <b className="text-purple-300">{remaining(esc.fallbackAt, now)}</b></span>
                </div>
              )}

              {/* Действия админа */}
              {esc.status === 'active' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button onClick={() => act(esc.id, 'remind')} disabled={busyId === esc.id} className="px-3 py-1.5 bg-amber-500/20 text-amber-300 text-xs font-semibold rounded-lg hover:bg-amber-500/30 transition disabled:opacity-50">🔔 Напомнить</button>
                  <button onClick={() => act(esc.id, 'next')} disabled={busyId === esc.id} className="px-3 py-1.5 bg-cyan-500/20 text-cyan-300 text-xs font-semibold rounded-lg hover:bg-cyan-500/30 transition disabled:opacity-50">⏩ Следующий этап</button>
                  <button onClick={() => act(esc.id, 'fallback', 'Активировать fallback сейчас? Инициатор получит ссылку основателя.')} disabled={busyId === esc.id} className="px-3 py-1.5 bg-purple-500/20 text-purple-300 text-xs font-semibold rounded-lg hover:bg-purple-500/30 transition disabled:opacity-50">🔗 Fallback сейчас</button>
                  <button onClick={() => act(esc.id, 'close', 'Закрыть эскалацию? Инициатор будет уведомлён.')} disabled={busyId === esc.id} className="px-3 py-1.5 bg-red-500/20 text-red-300 text-xs font-semibold rounded-lg hover:bg-red-500/30 transition disabled:opacity-50">✖️ Закрыть</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
