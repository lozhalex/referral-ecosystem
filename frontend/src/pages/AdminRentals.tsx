import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { Key, Search, Ban, ShieldCheck, Pencil, X } from 'lucide-react';
import { AMENITIES, TYPE_LABEL } from './Rentals/types';

interface BanItem { id: number; userId: number; phone: string; reason: string; createdAt: string }
interface FoundUser { id: number; phone: string; rcbTariff: string }
interface AdminListing {
  id: number; authorId: number; type: string; purpose: string; title: string; description: string | null;
  price: number; deposit: number | null; cityId: number; address: string; rooms: number | null;
  totalArea: number | null; floor: number | null; floorsTotal: number | null;
  amenities: string[]; photos: string[]; houseRules: string | null; status: string;
  isEditedByAdmin: boolean; author: { id: number; phone: string }; city: { name: string } | null;
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
const inputCls = 'w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-sm outline-none focus:border-teal-500';

export default function AdminRentals() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [bans, setBans] = useState<BanItem[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [phoneQuery, setPhoneQuery] = useState('');
  const [foundUsers, setFoundUsers] = useState<FoundUser[]>([]);
  const [banReason, setBanReason] = useState('');
  const [banTarget, setBanTarget] = useState<FoundUser | null>(null);

  const [listingQuery, setListingQuery] = useState('');
  const [listing, setListing] = useState<AdminListing | null>(null);
  const [editForm, setEditForm] = useState({ title: '', description: '', type: 'apartment', purpose: 'rent_out', price: '', deposit: '', address: '', rooms: '', totalArea: '', floor: '', floorsTotal: '', houseRules: '', amenities: [] as string[] });

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      const role = res.data.user?.role;
      setAllowed(role === 'admin' || role === 'SUPER_ADMIN');
    }).catch(() => setAllowed(false));
  }, []);

  const loadBans = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/admin/rentals/bans');
      if (res.data.success) setBans(res.data.bans);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка загрузки банов');
    }
  }, []);

  useEffect(() => { if (allowed) loadBans(); }, [allowed, loadBans]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3500); };
  const errMessage = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

  const searchUsers = async () => {
    if (!phoneQuery.trim()) return;
    try {
      const res = await apiClient.get('/api/admin/users', { params: { phone: phoneQuery.trim() } });
      setFoundUsers(res.data.users || []);
    } catch (err) {
      setError(errMessage(err, 'Ошибка поиска'));
    }
  };

  const banUser = async () => {
    if (!banTarget) return;
    if (banReason.trim().length < 5) { setError('Причина бана: минимум 5 символов'); return; }
    setBusy(true);
    try {
      await apiClient.post(`/api/admin/rentals/users/${banTarget.id}/ban`, { reason: banReason.trim() });
      flash('Пользователь забанен в модуле аренды');
      setBanTarget(null);
      setBanReason('');
      setFoundUsers([]);
      loadBans();
    } catch (err) {
      setError(errMessage(err, 'Ошибка бана'));
    } finally {
      setBusy(false);
    }
  };

  const unbanUser = async (userId: number) => {
    if (!window.confirm('Разбанить пользователя в модуле аренды?')) return;
    setBusy(true);
    try {
      await apiClient.delete(`/api/admin/rentals/users/${userId}/ban`);
      flash('Пользователь разбанен');
      loadBans();
    } catch (err) {
      setError(errMessage(err, 'Ошибка разбана'));
    } finally {
      setBusy(false);
    }
  };

  const findListing = async () => {
    const id = Number(listingQuery);
    if (!id) { setError('Введите ID объявления'); return; }
    try {
      const res = await apiClient.get(`/api/admin/rentals/listing/${id}`);
      if (res.data.success) {
        const l: AdminListing = res.data.listing;
        setListing(l);
        setEditForm({
          title: l.title, description: l.description || '', type: l.type, purpose: l.purpose,
          price: String(l.price), deposit: l.deposit != null ? String(l.deposit) : '',
          address: l.address, rooms: l.rooms != null ? String(l.rooms) : '',
          totalArea: l.totalArea != null ? String(l.totalArea) : '',
          floor: l.floor != null ? String(l.floor) : '', floorsTotal: l.floorsTotal != null ? String(l.floorsTotal) : '',
          houseRules: l.houseRules || '', amenities: l.amenities,
        });
      }
    } catch (err) {
      setListing(null);
      setError(errMessage(err, 'Объявление не найдено'));
    }
  };

  const saveListing = async () => {
    if (!listing) return;
    setBusy(true);
    try {
      await apiClient.put(`/api/admin/rentals/listing/${listing.id}`, {
        title: editForm.title.trim(),
        description: editForm.description.trim() || null,
        type: editForm.type,
        purpose: editForm.purpose,
        price: Number(editForm.price),
        deposit: editForm.deposit ? Number(editForm.deposit) : null,
        address: editForm.address.trim(),
        rooms: editForm.rooms ? Number(editForm.rooms) : null,
        totalArea: editForm.totalArea ? Number(editForm.totalArea) : null,
        floor: editForm.floor ? Number(editForm.floor) : null,
        floorsTotal: editForm.floorsTotal ? Number(editForm.floorsTotal) : null,
        houseRules: editForm.houseRules.trim() || null,
        amenities: editForm.amenities,
      });
      flash('Объявление обновлено, автор уведомлён. Объявление осталось активным.');
      setListing(null);
    } catch (err) {
      setError(errMessage(err, 'Ошибка сохранения'));
    } finally {
      setBusy(false);
    }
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
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/admin')} className="text-slate-400 hover:text-white text-sm">← Админ-панель</button>
          <h1 className="text-2xl font-bold text-gray-100 flex items-center gap-2"><Key className="w-6 h-6 text-teal-400" /> Аренда и коливинг</h1>
        </div>

        {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg">{msg}</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg">{error}</div>}

        {/* Баны */}
        <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2"><Ban className="w-5 h-5 text-red-400" /> Баны в модуле</h2>
          <div className="flex gap-2">
            <input value={phoneQuery} onChange={(e) => setPhoneQuery(e.target.value)} placeholder="Поиск пользователя по телефону" className={inputCls} onKeyDown={(e) => e.key === 'Enter' && searchUsers()} />
            <button onClick={searchUsers} className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-bold hover:bg-teal-700 transition shrink-0 flex items-center gap-1.5"><Search className="w-4 h-4" /> Найти</button>
          </div>
          {foundUsers.length > 0 && (
            <div className="space-y-2">
              {foundUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 bg-white/5 border border-white/10 rounded-lg p-3">
                  <span className="text-sm text-white font-mono">{u.phone} <span className="text-xs text-gray-500">({u.rcbTariff})</span></span>
                  <button onClick={() => { setBanTarget(u); setBanReason(''); }} className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs hover:bg-red-500/20 transition">Забанить в модуле</button>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            {bans.length === 0 && <p className="text-sm text-gray-500">Забаненных нет.</p>}
            {bans.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-2 bg-white/5 border border-white/10 rounded-lg p-3">
                <div>
                  <span className="text-sm text-white font-mono">{b.phone}</span>
                  <div className="text-xs text-gray-500 mt-0.5">{b.reason} · {fmtDate(b.createdAt)}</div>
                </div>
                <button disabled={busy} onClick={() => unbanUser(b.userId)} className="px-3 py-1.5 bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg text-xs hover:bg-green-500/20 transition flex items-center gap-1 shrink-0">
                  <ShieldCheck className="w-3 h-3" /> Разбанить
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Редактирование объявления */}
        <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2"><Pencil className="w-5 h-5 text-teal-400" /> Редактирование объявления</h2>
          <div className="flex gap-2">
            <input value={listingQuery} onChange={(e) => setListingQuery(e.target.value)} placeholder="ID объявления" className={inputCls} onKeyDown={(e) => e.key === 'Enter' && findListing()} />
            <button onClick={findListing} className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-bold hover:bg-teal-700 transition shrink-0 flex items-center gap-1.5"><Search className="w-4 h-4" /> Найти</button>
          </div>

          {listing && (
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="text-xs text-gray-400">
                ID {listing.id} · автор <span className="font-mono">{listing.author.phone}</span> · {listing.city?.name} · статус: {listing.status}
                {listing.isEditedByAdmin && <span className="ml-2 text-slate-400">✏️ уже редактировалось админом</span>}
              </div>
              <p className="text-xs text-gray-500">Объявление НЕ снимается с публикации. Автор получит push «Администратор отредактировал ваше объявление», появится бейдж «редакт.».</p>
              <div><label className="text-xs text-gray-400 block mb-1">Название</label><input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs text-gray-400 block mb-1">Описание</label><textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} rows={4} className={`${inputCls} resize-none`} /></div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Тип</label>
                  <select value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value })} className={inputCls}>
                    {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Цель</label>
                  <select value={editForm.purpose} onChange={(e) => setEditForm({ ...editForm, purpose: e.target.value })} className={inputCls}>
                    <option value="rent_out">Сдать</option>
                    <option value="rent_in">Снять</option>
                    <option value="coliving">Коливинг</option>
                  </select>
                </div>
                <div><label className="text-xs text-gray-400 block mb-1">Цена, ₽</label><input type="number" value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs text-gray-400 block mb-1">Залог, ₽</label><input type="number" value={editForm.deposit} onChange={(e) => setEditForm({ ...editForm, deposit: e.target.value })} className={inputCls} /></div>
              </div>
              <div><label className="text-xs text-gray-400 block mb-1">Адрес</label><input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className={inputCls} /></div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div><label className="text-xs text-gray-400 block mb-1">Комнат</label><input type="number" value={editForm.rooms} onChange={(e) => setEditForm({ ...editForm, rooms: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs text-gray-400 block mb-1">Площадь, м²</label><input type="number" value={editForm.totalArea} onChange={(e) => setEditForm({ ...editForm, totalArea: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs text-gray-400 block mb-1">Этаж</label><input type="number" value={editForm.floor} onChange={(e) => setEditForm({ ...editForm, floor: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs text-gray-400 block mb-1">Этажей</label><input type="number" value={editForm.floorsTotal} onChange={(e) => setEditForm({ ...editForm, floorsTotal: e.target.value })} className={inputCls} /></div>
              </div>
              <div><label className="text-xs text-gray-400 block mb-1">Правила дома</label><textarea value={editForm.houseRules} onChange={(e) => setEditForm({ ...editForm, houseRules: e.target.value })} rows={2} className={`${inputCls} resize-none`} /></div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Удобства</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {AMENITIES.map((a) => (
                    <label key={a.key} className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer bg-white/5 border border-white/10 rounded-lg px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={editForm.amenities.includes(a.key)}
                        onChange={() => setEditForm((prev) => ({
                          ...prev,
                          amenities: prev.amenities.includes(a.key) ? prev.amenities.filter((k) => k !== a.key) : [...prev.amenities, a.key],
                        }))}
                        className="w-3.5 h-3.5 accent-teal-500"
                      />
                      {a.label}
                    </label>
                  ))}
                </div>
              </div>
              {listing.photos.length > 0 && (
                <div className="flex gap-2 overflow-x-auto">
                  {listing.photos.map((p) => <img key={p} src={p} alt="" className="w-20 h-16 object-cover rounded-lg border border-white/10 shrink-0" />)}
                </div>
              )}
              <div className="flex gap-2">
                <button disabled={busy} onClick={saveListing} className="flex-1 py-2.5 bg-teal-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-teal-700 transition">Сохранить изменения</button>
                <button onClick={() => setListing(null)} className="px-4 py-2.5 bg-white/10 text-gray-300 rounded-xl hover:bg-white/20 transition"><X className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Модалка причины бана */}
      {banTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setBanTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">Бан: {banTarget.phone}</h3>
            <p className="text-xs text-gray-500">Активные объявления пользователя будут заблокированы.</p>
            <textarea value={banReason} onChange={(e) => setBanReason(e.target.value)} rows={3} placeholder="Причина (минимум 5 символов)" className={`${inputCls} resize-none`} />
            <div className="flex gap-2">
              <button disabled={busy} onClick={banUser} className="flex-1 py-2.5 bg-red-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-red-700 transition">Забанить</button>
              <button onClick={() => setBanTarget(null)} className="px-4 py-2.5 bg-white/10 text-gray-300 rounded-xl hover:bg-white/20 transition">Отмена</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}