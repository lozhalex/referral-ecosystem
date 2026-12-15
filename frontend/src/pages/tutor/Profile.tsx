import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { GraduationCap, CheckCircle2, Award, Lock, MessageCircle } from 'lucide-react';
import TryAlso from './TryAlso';
import MessagesPanel, { Dialog } from './Messages';

interface Achievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface Subject { id: number; name: string; parentId: number | null; children: Subject[] }
interface ProfileData {
  id: number;
  status: string;
  education: string | null;
  experience: string | null;
  about: string | null;
  formatOnline: boolean;
  formatOffline: boolean;
  subjects: { subjectId: number; ratePerHour: number; subject: { name: string } }[];
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  approved: { label: 'Одобрен', cls: 'bg-green-500/20 text-green-400 border-green-500/30' },
  pending: { label: 'На рассмотрении', cls: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' },
  revoked: { label: 'Отозван', cls: 'bg-red-500/20 text-red-400 border-red-500/30' },
};

export default function Profile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ created: 0, completed: 0 });
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [dialogs, setDialogs] = useState<{ tutorDialogs: Dialog[]; studentDialogs: Dialog[] }>({ tutorDialogs: [], studentDialogs: [] });
  const [myUserId, setMyUserId] = useState<number | null>(null);
  const [msgTab, setMsgTab] = useState<'profile' | 'messages'>('profile');

  const [education, setEducation] = useState('');
  const [experience, setExperience] = useState('');
  const [about, setAbout] = useState('');
  const [formatOnline, setFormatOnline] = useState(true);
  const [formatOffline, setFormatOffline] = useState(false);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, s, r, a, m, me] = await Promise.all([
        apiClient.get('/api/tutor/profile'),
        apiClient.get('/api/tutor/subjects'),
        apiClient.get('/api/tutor/requests'),
        apiClient.get('/api/tutor/achievements'),
        apiClient.get('/api/tutor/messages'),
        apiClient.get('/api/auth/me'),
      ]);
      setProfile(p.data.profile || null);
      setSubjects(s.data.subjects || []);
      const reqs = r.data.requests || [];
      setStats({ created: reqs.length, completed: reqs.filter((x: { status: string }) => x.status === 'completed').length });
      if (a.data.success) setAchievements(a.data.achievements || []);
      if (m.data.success) setDialogs({ tutorDialogs: m.data.tutorDialogs || [], studentDialogs: m.data.studentDialogs || [] });
      if (me.data.success) setMyUserId(me.data.user?.id ?? null);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, []);

  const reloadMessages = useCallback(async () => {
    try {
      const m = await apiClient.get('/api/tutor/messages');
      if (m.data.success) setDialogs({ tutorDialogs: m.data.tutorDialogs || [], studentDialogs: m.data.studentDialogs || [] });
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  const startEdit = () => {
    setEducation(profile?.education || '');
    setExperience(profile?.experience || '');
    setAbout(profile?.about || '');
    setFormatOnline(profile?.formatOnline ?? true);
    setFormatOffline(profile?.formatOffline ?? false);
    const sel: Record<number, string> = {};
    (profile?.subjects || []).forEach((s) => { sel[s.subjectId] = String(s.ratePerHour); });
    setSelected(sel);
    setError('');
    setEditing(true);
  };

  const subjectOptions = subjects.flatMap((s) => [{ id: s.id, name: s.name }, ...(s.children || []).map((c) => ({ id: c.id, name: `— ${c.name}` }))]);

  const save = async () => {
    const ids = Object.keys(selected).map(Number);
    if (ids.length === 0) return setError('Выберите хотя бы один предмет');
    for (const id of ids) {
      const r = Number(selected[id]);
      if (!selected[id] || Number.isNaN(r) || r < 100) return setError('Ставка каждого предмета ≥100 ₽');
    }
    setBusy(true); setError('');
    try {
      const res = await apiClient.post('/api/tutor/profile', {
        education, experience, about, formatOnline, formatOffline,
        subjects: ids.map((id) => ({ subjectId: id, ratePerHour: Number(selected[id]) })),
      });
      if (res.data.success) { setEditing(false); await load(); }
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  const apply = async () => {
    setBusy(true); setError('');
    try {
      const res = await apiClient.post('/api/tutor/profile/apply', {});
      if (res.data.success) await load();
      else setError(res.data.message || 'Ошибка');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  // ===== Редактирование / создание профиля =====
  if (editing) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button onClick={() => setEditing(false)} className="text-slate-400 hover:text-white text-sm">← Назад</button>
          <h2 className="text-lg font-bold text-white font-display">{profile ? 'Редактировать профиль' : 'Стать репетитором'}</h2>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Образование</label>
          <input value={education} onChange={(e) => setEducation(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition" />
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Опыт</label>
          <input value={experience} onChange={(e) => setExperience(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition" />
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">О себе</label>
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} rows={3} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 resize-none" />
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Форматы работы</label>
          <div className="flex gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer"><input type="checkbox" checked={formatOnline} onChange={(e) => setFormatOnline(e.target.checked)} className="w-4 h-4 accent-emerald-500" /> Онлайн</label>
            <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer"><input type="checkbox" checked={formatOffline} onChange={(e) => setFormatOffline(e.target.checked)} className="w-4 h-4 accent-emerald-500" /> Офлайн</label>
          </div>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1.5">Предметы и ставки (≥100 ₽/час) *</label>
          <div className="space-y-2">
            {subjectOptions.map((s) => {
              const checked = selected[s.id] !== undefined;
              return (
                <div key={s.id} className="bg-white/5 border border-white/10 rounded-lg p-3">
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-white">
                    <input type="checkbox" checked={checked} onChange={() => setSelected((prev) => { const n = { ...prev }; if (n[s.id] !== undefined) delete n[s.id]; else n[s.id] = ''; return n; })} className="w-4 h-4 accent-emerald-500" />
                    {s.name}
                  </label>
                  {checked && <input type="number" min="100" step="50" value={selected[s.id]} onChange={(e) => setSelected((prev) => ({ ...prev, [s.id]: e.target.value }))} placeholder="₽/час" className="mt-2 w-full bg-dark-900 border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-emerald-500" />}
                </div>
              );
            })}
          </div>
        </div>
        <button
          onClick={() => navigate('/support?subject=tutor_subject_request&text=' + encodeURIComponent('Прошу добавить в список предметов репетиторов: '))}
          className="text-xs text-emerald-400 hover:text-emerald-300 underline underline-offset-2 transition text-left"
        >
          Не нашли свой предмет в списке предметов? Напишите заявку в техподдержку
        </button>
        {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}
        <button onClick={save} disabled={busy} className="w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-700 transition">{busy ? 'Сохранение…' : 'Сохранить профиль'}</button>
        {profile && profile.status !== 'approved' && (
          <button onClick={apply} disabled={busy} className="w-full py-3 bg-white/5 border border-emerald-500/30 text-emerald-300 font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-500/10 transition">Подать на верификацию</button>
        )}
      </div>
    );
  }

  // ===== Профиль репетитора =====
  if (profile) {
    const badge = STATUS_BADGE[profile.status] || STATUS_BADGE.pending;
    const unread = dialogs.tutorDialogs.filter((d) => d.hasUnread).length;
    const tabCls = (active: boolean) =>
      `flex-1 py-2 px-3 rounded-lg text-sm font-medium border transition flex items-center justify-center gap-1.5 relative ${
        active ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
      }`;
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-white font-display">Профиль репетитора</h2>
          <span className={`text-xs px-3 py-1 rounded-full border font-medium ${badge.cls}`}>{badge.label}</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setMsgTab('profile')} className={tabCls(msgTab === 'profile')}>Профиль</button>
          <button onClick={() => setMsgTab('messages')} className={tabCls(msgTab === 'messages')}>
            <MessageCircle className="w-4 h-4" /> Сообщения
            {unread > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-emerald-500 text-white text-[10px] font-bold rounded-full">{unread}</span>
            )}
          </button>
        </div>
        {msgTab === 'messages' ? (
          <MessagesPanel mode="tutor" dialogs={dialogs.tutorDialogs} myUserId={myUserId} onChanged={reloadMessages} />
        ) : (
          <>
            <div className="glass rounded-xl p-4 border border-white/5 space-y-2">
              {profile.education && <div className="text-sm text-slate-300"><span className="text-slate-500">Образование:</span> {profile.education}</div>}
              {profile.experience && <div className="text-sm text-slate-300"><span className="text-slate-500">Опыт:</span> {profile.experience}</div>}
              {profile.about && <div className="text-sm text-slate-300"><span className="text-slate-500">О себе:</span> {profile.about}</div>}
              <div className="text-sm text-slate-300"><span className="text-slate-500">Форматы:</span> {[profile.formatOnline && 'Онлайн', profile.formatOffline && 'Офлайн'].filter(Boolean).join(', ') || '—'}</div>
            </div>
            <div className="glass rounded-xl p-4 border border-white/5">
              <h3 className="text-sm font-bold text-white mb-2">Предметы и ставки</h3>
              <div className="space-y-1">
                {profile.subjects.map((s) => (
                  <div key={s.subjectId} className="flex justify-between text-sm text-slate-300"><span>{s.subject.name}</span><span className="text-emerald-300">{s.ratePerHour} ₽/час</span></div>
                ))}
              </div>
            </div>
            <button onClick={startEdit} className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition">Редактировать профиль</button>
            {profile.status !== 'approved' && (
              <button onClick={apply} disabled={busy} className="w-full py-3 bg-white/5 border border-emerald-500/30 text-emerald-300 font-bold rounded-xl disabled:opacity-50 hover:bg-emerald-500/10 transition">Подать на верификацию</button>
            )}
            {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}
          </>
        )}
        <TryAlso />
      </div>
    );
  }

  // ===== Ученик (не репетитор) =====
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white font-display">Профиль</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="glass rounded-xl p-4 border border-white/5 text-center">
          <div className="text-2xl font-bold text-white font-mono">{stats.created}</div>
          <div className="text-xs text-slate-400 mt-1">Создано заявок</div>
        </div>
        <div className="glass rounded-xl p-4 border border-white/5 text-center">
          <div className="text-2xl font-bold text-emerald-400 font-mono">{stats.completed}</div>
          <div className="text-xs text-slate-400 mt-1">Завершено</div>
        </div>
      </div>

      <div className="glass rounded-xl p-4 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2"><Award className="w-4 h-4 text-emerald-400" /> Ачивки модуля</h3>
        <div className="space-y-2">
          {achievements.map((a) => (
            <div key={a.code} className={`flex items-center gap-2 text-sm ${a.unlocked ? 'text-emerald-300' : 'text-slate-500'}`} title={a.description}>
              <CheckCircle2 className={`w-4 h-4 shrink-0 ${a.unlocked ? 'text-emerald-400' : 'text-slate-600'}`} />
              <span>{a.icon} {a.title}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Lock className="w-4 h-4 shrink-0 text-slate-600" />
            <span>Рейтинг 5 звёзд — скоро (после запуска системы рейтинга)</span>
          </div>
        </div>
      </div>

      {/* Мои сообщения (ученик) */}
      {dialogs.studentDialogs.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-400" /> Мои сообщения
          </h3>
          <MessagesPanel mode="student" dialogs={dialogs.studentDialogs} myUserId={myUserId} onChanged={reloadMessages} />
        </div>
      )}

      <button onClick={startEdit} className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-emerald-500/25 transition flex items-center justify-center gap-2">
        <GraduationCap className="w-5 h-5" /> Стать репетитором
      </button>
      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}
      <TryAlso />
    </div>
  );
}
