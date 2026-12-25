import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { Users, Plus, Shield, X, ImagePlus, Copy } from 'lucide-react';

interface ClubAdmin { userId: number; phone: string }
interface AdminClub {
  id: number;
  name: string;
  description: string | null;
  coverImage: string | null;
  inviteCode: string | null;
  status: string;
  createdAt: string;
  membersCount: number;
  eventsCount: number;
  admins: ClubAdmin[];
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function AdminClubs() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [clubs, setClubs] = useState<AdminClub[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', description: '' });
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');

  const [assignClub, setAssignClub] = useState<AdminClub | null>(null);
  const [assignPhone, setAssignPhone] = useState('');

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      const role = res.data.user?.role;
      setAllowed(role === 'admin' || role === 'SUPER_ADMIN');
    }).catch(() => setAllowed(false));
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/admin/clubs');
      if (res.data.success) setClubs(res.data.clubs || []);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки клубов');
    }
  }, []);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };

  const createClub = async () => {
    if (form.name.trim().length < 3) { setError('Название клуба: минимум 3 символа'); return; }
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('name', form.name.trim());
      if (form.description.trim()) fd.append('description', form.description.trim());
      if (coverFile) fd.append('cover', coverFile);
      const res = await apiClient.post('/api/admin/clubs', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (res.data.success) {
        flash(`Клуб «${res.data.club.name}» создан. Код приглашения: ${res.data.club.inviteCode}`);
        setCreateOpen(false);
        setForm({ name: '', description: '' });
        setCoverFile(null);
        setCoverPreview('');
        load();
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка создания клуба');
    } finally {
      setBusy(false);
    }
  };

  const assignAdmin = async () => {
    if (!assignClub) return;
    if (!assignPhone.trim()) { setError('Укажите телефон пользователя'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await apiClient.post(`/api/admin/clubs/${assignClub.id}/admins`, { phone: assignPhone.trim() });
      if (res.data.success) {
        flash('Управляющий назначен');
        setAssignClub(null);
        setAssignPhone('');
        load();
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка назначения');
    } finally {
      setBusy(false);
    }
  };

  const demoteAdmin = async (clubId: number, userId: number) => {
    if (!window.confirm('Снять управляющего? Он останется участником клуба.')) return;
    setBusy(true);
    try {
      await apiClient.delete(`/api/admin/clubs/${clubId}/admins/${userId}`);
      flash('Управляющий снят');
      load();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code).then(() => flash(`Код скопирован: ${code}`)).catch(() => setError('Не удалось скопировать'));
  };

  if (allowed === null) return <div className="min-h-screen bg-slate-950 text-center text-slate-400 py-20">Загрузка...</div>;
  if (!allowed) return (
    <div className="min-h-screen bg-slate-950 text-center py-20 space-y-4">
      <p className="text-red-400">Доступ только для администраторов</p>
      <button onClick={() => navigate('/admin')} className="px-6 py-3 bg-slate-800 text-white rounded-xl">В админ-панель</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-950 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-6 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/admin')} className="text-slate-400 hover:text-white text-sm">← Админ-панель</button>
            <h1 className="text-2xl font-bold text-gray-100 flex items-center gap-2"><Users className="w-6 h-6 text-cyan-400" /> Клубы</h1>
          </div>
          <button onClick={() => setCreateOpen(true)} className="px-4 py-2 bg-cyan-600 text-white rounded-lg text-sm font-bold hover:bg-cyan-700 transition flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Создать клуб
          </button>
        </div>

        <p className="text-xs text-gray-500 mb-4">
          Клубы создаются по заявке в техподдержку. Управляющие назначают события и приглашают участников.
        </p>

        {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-4">{msg}</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">{error}</div>}

        <div className="space-y-3">
          {clubs.length === 0 && <p className="text-gray-500 text-sm">Клубов пока нет.</p>}
          {clubs.map((club) => (
            <div key={club.id} className="bg-slate-900 border border-white/10 rounded-lg p-4 space-y-2">
              <div className="flex items-start gap-3">
                <div className="w-20 h-16 shrink-0 rounded-lg overflow-hidden bg-gradient-to-br from-purple-500/20 to-cyan-600/20">
                  {club.coverImage ? (
                    <img src={club.coverImage} alt={club.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center"><Users className="w-6 h-6 text-cyan-400/50" /></div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-gray-100">{club.name}</div>
                  <div className="text-xs text-gray-400 mt-0.5">
                    Участников: {club.membersCount} · событий: {club.eventsCount} · создан: {fmtDate(club.createdAt)}
                  </div>
                  {club.description && <div className="text-xs text-gray-500 mt-1 line-clamp-2">{club.description}</div>}
                  {club.inviteCode && (
                    <button onClick={() => copyCode(club.inviteCode!)} className="text-xs text-cyan-400 hover:underline mt-1 flex items-center gap-1">
                      <Copy className="w-3 h-3" /> Код: <span className="font-mono">{club.inviteCode}</span>
                    </button>
                  )}
                </div>
                <span className={`text-xs px-2 py-1 rounded-full shrink-0 ${club.status === 'active' ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                  {club.status === 'active' ? 'Активен' : 'Забанен'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {club.admins.map((a) => (
                  <span key={a.userId} className="text-xs px-2 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1.5">
                    <Shield className="w-3 h-3" /> <span className="font-mono">{a.phone}</span>
                    <button disabled={busy} onClick={() => demoteAdmin(club.id, a.userId)} className="text-purple-400 hover:text-red-400 transition" title="Снять управляющего">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <button onClick={() => { setAssignClub(club); setAssignPhone(''); }} className="px-3 py-1.5 bg-white/5 border border-white/10 text-gray-300 rounded-lg text-xs hover:bg-white/10 transition flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Назначить управляющего
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Модалка создания клуба */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setCreateOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Новый клуб</h3>
              <button onClick={() => setCreateOpen(false)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Название *</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={100} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-sm outline-none focus:border-cyan-500" placeholder="Клуб настольных игр" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Описание</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-sm outline-none focus:border-cyan-500 resize-none" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Обложка</label>
              <label className="block cursor-pointer">
                <div className="relative h-28 rounded-xl border border-dashed border-white/15 bg-white/5 overflow-hidden flex items-center justify-center hover:border-cyan-500/40 transition">
                  {coverPreview ? (
                    <img src={coverPreview} alt="Обложка" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs text-gray-500 flex items-center gap-2"><ImagePlus className="w-4 h-4" /> JPG, PNG, WebP до 5 МБ</span>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) { setCoverFile(file); setCoverPreview(URL.createObjectURL(file)); }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <button disabled={busy} onClick={createClub} className="w-full py-2.5 bg-cyan-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-cyan-700 transition">
              {busy ? 'Создание...' : 'Создать клуб'}
            </button>
          </div>
        </div>
      )}

      {/* Модалка назначения управляющего */}
      {assignClub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setAssignClub(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Управляющий: {assignClub.name}</h3>
              <button onClick={() => setAssignClub(null)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <input
              value={assignPhone}
              onChange={(e) => setAssignPhone(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white font-mono text-sm outline-none focus:border-cyan-500"
              placeholder="+79001234567"
            />
            <button disabled={busy} onClick={assignAdmin} className="w-full py-2.5 bg-cyan-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-cyan-700 transition">
              {busy ? 'Назначение...' : 'Назначить'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}