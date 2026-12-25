import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import {
  Key, Heart, FileText, Star, Gauge, X, Pencil, Pause, Play, Trash2, Plus,
} from 'lucide-react';
import { RentalListing, TYPE_LABEL, STATUS_LABEL, fmtMoney, fmtDate } from './types';

interface Lease {
  id: number;
  listingId: number;
  tenantId: number;
  landlordId: number;
  startDate: string;
  endDate: string | null;
  monthlyRent: number;
  depositAmount: number | null;
  status: string;
  contractUrl: string | null;
  createdAt: string;
  canReview: boolean;
  listing: { id: number; title: string; address: string; city: { name: string } | null };
}
interface OldMeter { id: number; type: string; comment: string; serialNumber: string }

const LEASE_STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Действует', cls: 'bg-green-500/20 text-green-400' },
  terminated: { label: 'Расторгнут', cls: 'bg-red-500/20 text-red-400' },
  expired: { label: 'Истёк', cls: 'bg-slate-500/20 text-slate-400' },
};
const METER_TYPE: Record<string, string> = {
  HWS: 'ХВС', GWS: 'ГВС', DRINKING_WATER: 'Питьевая вода', ELECTRICITY: 'Электро', GAS: 'Газ', HEAT: 'Тепло',
};

const inputCls = 'w-full bg-dark-900 border border-white/20 focus:border-teal-400 rounded-xl px-4 py-2.5 text-white outline-none transition text-sm';
const labelCls = 'text-sm text-slate-400 block mb-1';

export default function MyRentals() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [tab, setTab] = useState<'listings' | 'leases' | 'favorites'>('listings');
  const [listings, setListings] = useState<RentalListing[]>([]);
  const [leasesTenant, setLeasesTenant] = useState<Lease[]>([]);
  const [leasesLandlord, setLeasesLandlord] = useState<Lease[]>([]);
  const [favorites, setFavorites] = useState<RentalListing[]>([]);
  const [loading, setLoading] = useState(true);

  // Редактирование объявления
  const [editListing, setEditListing] = useState<RentalListing | null>(null);
  const [editForm, setEditForm] = useState({ title: '', price: '', deposit: '', address: '', description: '', houseRules: '' });
  // Договор
  const [leaseFor, setLeaseFor] = useState<RentalListing | null>(null);
  const [leaseForm, setLeaseForm] = useState({ tenantPhone: '', startDate: '', endDate: '', monthlyRent: '', depositAmount: '', commissionAmount: '' });
  // Отзыв
  const [reviewFor, setReviewFor] = useState<Lease | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  // Перенос счётчиков
  const [migrateFor, setMigrateFor] = useState<Lease | null>(null);
  const [oldMeters, setOldMeters] = useState<OldMeter[]>([]);
  const [migrateSelected, setMigrateSelected] = useState<Record<string, string>>({});
  const [migrateComment, setMigrateComment] = useState('');
  const [migrateDay, setMigrateDay] = useState('20');

  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [my, fav] = await Promise.all([
        apiClient.get('/api/rentals/my'),
        apiClient.get('/api/rentals/favorites'),
      ]);
      if (my.data.success) {
        setListings(my.data.listings);
        setLeasesTenant(my.data.leasesAsTenant);
        setLeasesLandlord(my.data.leasesAsLandlord);
      }
      if (fav.data.success) setFavorites(fav.data.listings);
    } catch {
      showError('Ошибка загрузки данных');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => { load(); }, [load]);

  const errMessage = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

  // --- Объявления ---
  const openEdit = (l: RentalListing) => {
    setEditListing(l);
    setEditForm({
      title: l.title, price: String(l.price), deposit: l.deposit != null ? String(l.deposit) : '',
      address: l.address, description: l.description || '', houseRules: l.houseRules || '',
    });
  };

  const saveEdit = async () => {
    if (!editListing) return;
    setBusy(true);
    try {
      await apiClient.put(`/api/rentals/${editListing.id}`, {
        title: editForm.title.trim(),
        price: Number(editForm.price),
        deposit: editForm.deposit ? Number(editForm.deposit) : null,
        address: editForm.address.trim(),
        description: editForm.description.trim() || null,
        houseRules: editForm.houseRules.trim() || null,
      });
      success('Объявление обновлено');
      setEditListing(null);
      load();
    } catch (err) {
      showError(errMessage(err, 'Ошибка сохранения'));
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (l: RentalListing) => {
    try {
      await apiClient.put(`/api/rentals/${l.id}`, { status: l.status === 'active' ? 'paused' : 'active' });
      success(l.status === 'active' ? 'Объявление на паузе' : 'Объявление активировано');
      load();
    } catch (err) {
      showError(errMessage(err, 'Ошибка смены статуса'));
    }
  };

  const removeListing = async (l: RentalListing) => {
    if (!window.confirm('Скрыть объявление?')) return;
    try {
      await apiClient.delete(`/api/rentals/${l.id}`);
      success('Объявление скрыто');
      load();
    } catch (err) {
      showError(errMessage(err, 'Ошибка удаления'));
    }
  };

  // --- Договор ---
  const openLease = (l: RentalListing) => {
    setLeaseFor(l);
    setLeaseForm({ tenantPhone: '', startDate: new Date().toISOString().slice(0, 10), endDate: '', monthlyRent: String(l.price), depositAmount: l.deposit != null ? String(l.deposit) : '', commissionAmount: '' });
  };

  const submitLease = async () => {
    if (!leaseFor) return;
    if (!leaseForm.tenantPhone.trim()) { showError('Укажите телефон арендатора'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/rentals/${leaseFor.id}/lease`, {
        tenantPhone: leaseForm.tenantPhone.trim(),
        startDate: leaseForm.startDate,
        endDate: leaseForm.endDate || null,
        monthlyRent: Number(leaseForm.monthlyRent),
        depositAmount: leaseForm.depositAmount ? Number(leaseForm.depositAmount) : null,
        commissionAmount: leaseForm.commissionAmount ? Number(leaseForm.commissionAmount) : 0,
      });
      if (res.data.success) {
        success('Договор создан, PDF готов. Арендатор уведомлён.');
        setLeaseFor(null);
        load();
      }
    } catch (err) {
      showError(errMessage(err, 'Ошибка создания договора'));
    } finally {
      setBusy(false);
    }
  };

  // --- Отзыв ---
  const submitReview = async () => {
    if (!reviewFor) return;
    setBusy(true);
    try {
      await apiClient.post(`/api/rentals/leases/${reviewFor.id}/review`, { rating: reviewRating, comment: reviewComment.trim() || null });
      success('Отзыв оставлен');
      setReviewFor(null);
      setReviewComment('');
      setReviewRating(5);
      load();
    } catch (err) {
      showError(errMessage(err, 'Ошибка отзыва'));
    } finally {
      setBusy(false);
    }
  };

  // --- Перенос счётчиков ---
  const openMigrate = async (lease: Lease) => {
    setMigrateFor(lease);
    setMigrateComment(lease.listing.address);
    setMigrateSelected({});
    try {
      const res = await apiClient.get('/api/meters');
      const meters: OldMeter[] = res.data.meters || res.data || [];
      setOldMeters(Array.isArray(meters) ? meters : []);
    } catch {
      setOldMeters([]);
    }
  };

  const submitMigrate = async () => {
    if (!migrateFor) return;
    const meters = Object.entries(migrateSelected).map(([serialNumber, initialReading]) => ({
      serialNumber, initialReading: Number(initialReading || 0),
    }));
    if (meters.length === 0) { showError('Выберите хотя бы один счётчик'); return; }
    if (!migrateComment.trim()) { showError('Укажите название новой квартиры'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post('/api/rentals/meters/migrate', {
        newApartmentComment: migrateComment.trim(),
        billingDay: Number(migrateDay),
        meters,
      });
      if (res.data.success) {
        success(`Перенесено счётчиков: ${res.data.migratedCount}. История показаний сохранена в «Домовом».`);
        setMigrateFor(null);
      }
    } catch (err) {
      showError(errMessage(err, 'Ошибка переноса счётчиков'));
    } finally {
      setBusy(false);
    }
  };

  const removeFavorite = async (id: number) => {
    try {
      await apiClient.post(`/api/rentals/favorites/${id}`, {});
      setFavorites((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      showError(errMessage(err, 'Ошибка избранного'));
    }
  };

  const allLeases = [...leasesTenant.map((l) => ({ ...l, myRole: 'арендатор' })), ...leasesLandlord.map((l) => ({ ...l, myRole: 'арендодатель' }))];

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white font-display">Кабинет аренды</h2>
        <button onClick={() => navigate('/rentals/create')} className="px-3 py-2 bg-gradient-to-r from-teal-600 to-cyan-600 text-white rounded-lg text-sm font-bold hover:shadow-lg transition flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> Разместить
        </button>
      </div>

      {/* Вкладки */}
      <div className="flex gap-2">
        {([['listings', `Мои объявления (${listings.length})`], ['leases', `Мои аренды (${allLeases.length})`], ['favorites', `Избранное (${favorites.length})`]] as const).map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2.5 rounded-lg text-xs sm:text-sm font-medium transition border ${tab === t ? 'bg-teal-500/20 text-teal-300 border-teal-500/40' : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* === Мои объявления === */}
      {tab === 'listings' && (
        <div className="space-y-3">
          {listings.length === 0 && <p className="text-sm text-slate-500 text-center py-6">У вас пока нет объявлений.</p>}
          {listings.map((l) => {
            const st = STATUS_LABEL[l.status] || STATUS_LABEL.draft;
            return (
              <div key={l.id} className="glass rounded-xl p-4 border border-white/5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 cursor-pointer" onClick={() => navigate(`/rentals/${l.id}`)}>
                    <div className="font-bold text-white truncate flex items-center gap-1.5">
                      {l.title}
                      {l.isEditedByAdmin && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-500/20 text-slate-400 border border-white/10 shrink-0">✏️ редакт.</span>}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{TYPE_LABEL[l.type]} · {l.city?.name}, {l.address} · {fmtMoney(l.price)} ₽/мес</div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(l.status === 'active' || l.status === 'paused') && (
                    <>
                      <button onClick={() => openEdit(l)} className="px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-xs hover:bg-white/10 transition flex items-center gap-1"><Pencil className="w-3 h-3" /> Редактировать</button>
                      <button onClick={() => toggleStatus(l)} className="px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-xs hover:bg-white/10 transition flex items-center gap-1">
                        {l.status === 'active' ? <><Pause className="w-3 h-3" /> Пауза</> : <><Play className="w-3 h-3" /> Активировать</>}
                      </button>
                      <button onClick={() => removeListing(l)} className="px-3 py-1.5 bg-white/5 border border-white/10 text-red-400 rounded-lg text-xs hover:bg-red-500/10 transition flex items-center gap-1"><Trash2 className="w-3 h-3" /> Скрыть</button>
                    </>
                  )}
                  {l.status === 'active' && (
                    <button onClick={() => openLease(l)} className="px-3 py-1.5 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded-lg text-xs font-medium hover:bg-teal-500/30 transition flex items-center gap-1"><FileText className="w-3 h-3" /> Заключить договор</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* === Мои аренды === */}
      {tab === 'leases' && (
        <div className="space-y-3">
          {allLeases.length === 0 && <p className="text-sm text-slate-500 text-center py-6">Сделок пока нет.</p>}
          {allLeases.map((l) => {
            const st = LEASE_STATUS[l.status] || LEASE_STATUS.active;
            return (
              <div key={`${l.myRole}-${l.id}`} className="glass rounded-xl p-4 border border-white/5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{l.listing.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{l.listing.city?.name}, {l.listing.address}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {fmtDate(l.startDate)}{l.endDate ? ` — ${fmtDate(l.endDate)}` : ''} · {fmtMoney(l.monthlyRent)} ₽/мес · вы {l.myRole}
                    </div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {l.contractUrl && (
                    <a href={l.contractUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-xs hover:bg-white/10 transition flex items-center gap-1">
                      <FileText className="w-3 h-3" /> Скачать договор
                    </a>
                  )}
                  {l.canReview && (
                    <button onClick={() => { setReviewFor(l); setReviewRating(5); setReviewComment(''); }} className="px-3 py-1.5 bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 rounded-lg text-xs hover:bg-yellow-500/30 transition flex items-center gap-1">
                      <Star className="w-3 h-3" /> Оставить отзыв
                    </button>
                  )}
                  {l.myRole === 'арендатор' && l.status === 'active' && (
                    <button onClick={() => openMigrate(l)} className="px-3 py-1.5 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded-lg text-xs font-medium hover:bg-teal-500/30 transition flex items-center gap-1">
                      <Gauge className="w-3 h-3" /> Подключить учет приборов
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* === Избранное === */}
      {tab === 'favorites' && (
        <div className="space-y-3">
          {favorites.length === 0 && <p className="text-sm text-slate-500 text-center py-6">Избранное пусто. Нажимайте ♥ на карточках объявлений (лимит 10).</p>}
          {favorites.map((l) => (
            <div key={l.id} className="glass rounded-xl p-3 border border-white/5 flex items-center gap-3">
              <div className="w-16 h-16 shrink-0 rounded-lg overflow-hidden bg-gradient-to-br from-teal-500/20 to-cyan-600/20 cursor-pointer" onClick={() => navigate(`/rentals/${l.id}`)}>
                {l.photos[0] ? <img src={l.photos[0]} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center"><Key className="w-6 h-6 text-teal-400/50" /></div>}
              </div>
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => navigate(`/rentals/${l.id}`)}>
                <div className="font-bold text-white truncate text-sm">{l.title}</div>
                <div className="text-xs text-slate-400">{l.city?.name}, {l.address} · {fmtMoney(l.price)} ₽/мес</div>
                {l.status !== 'active' && <span className="text-[10px] text-yellow-400">Объявление больше не активно</span>}
              </div>
              <button onClick={() => removeFavorite(l.id)} className="text-red-400 shrink-0" title="Убрать из избранного">
                <Heart className="w-5 h-5 fill-current" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Модалка редактирования */}
      {editListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setEditListing(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-md w-full max-h-[85vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Редактирование</h3>
              <button onClick={() => setEditListing(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div><label className={labelCls}>Название</label><input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className={inputCls} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>Цена, ₽</label><input type="number" value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>Залог, ₽</label><input type="number" value={editForm.deposit} onChange={(e) => setEditForm({ ...editForm, deposit: e.target.value })} className={inputCls} /></div>
            </div>
            <div><label className={labelCls}>Адрес</label><input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Описание</label><textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} rows={3} className={`${inputCls} resize-none`} /></div>
            <div><label className={labelCls}>Правила дома</label><textarea value={editForm.houseRules} onChange={(e) => setEditForm({ ...editForm, houseRules: e.target.value })} rows={2} className={`${inputCls} resize-none`} /></div>
            <button disabled={busy} onClick={saveEdit} className="w-full py-2.5 bg-teal-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-teal-700 transition">Сохранить</button>
          </div>
        </div>
      )}

      {/* Модалка договора */}
      {leaseFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setLeaseFor(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-md w-full max-h-[85vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Договор аренды</h3>
              <button onClick={() => setLeaseFor(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-500">«{leaseFor.title}». PDF договора будет доступен обеим сторонам в «Мои аренды». Объявление закроется.</p>
            <div><label className={labelCls}>Телефон арендатора *</label><input value={leaseForm.tenantPhone} onChange={(e) => setLeaseForm({ ...leaseForm, tenantPhone: e.target.value })} placeholder="+79001234567" className={`${inputCls} font-mono`} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>Начало *</label><input type="date" value={leaseForm.startDate} onChange={(e) => setLeaseForm({ ...leaseForm, startDate: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>Окончание</label><input type="date" value={leaseForm.endDate} onChange={(e) => setLeaseForm({ ...leaseForm, endDate: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>Плата, ₽/мес *</label><input type="number" value={leaseForm.monthlyRent} onChange={(e) => setLeaseForm({ ...leaseForm, monthlyRent: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>Залог, ₽</label><input type="number" value={leaseForm.depositAmount} onChange={(e) => setLeaseForm({ ...leaseForm, depositAmount: e.target.value })} className={inputCls} /></div>
            </div>
            <div>
              <label className={labelCls}>Комиссия платформы, ₽ (опционально)</label>
              <input type="number" value={leaseForm.commissionAmount} onChange={(e) => setLeaseForm({ ...leaseForm, commissionAmount: e.target.value })} placeholder="5000" className={inputCls} />
              <p className="text-[10px] text-slate-600 mt-1">С комиссии начисляются бонусы реферерам арендодателя: 10% / 5% / 5%.</p>
            </div>
            <button disabled={busy} onClick={submitLease} className="w-full py-2.5 bg-teal-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-teal-700 transition">
              {busy ? 'Создание договора...' : 'Заключить договор'}
            </button>
          </div>
        </div>
      )}

      {/* Модалка отзыва */}
      {reviewFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setReviewFor(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Отзыв о сделке</h3>
              <button onClick={() => setReviewFor(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setReviewRating(n)} className={`transition ${n <= reviewRating ? 'text-yellow-400' : 'text-slate-600'}`} title={`${n}`}>
                  <Star className={`w-8 h-8 ${n <= reviewRating ? 'fill-current' : ''}`} />
                </button>
              ))}
            </div>
            <textarea value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} rows={3} placeholder="Комментарий (опционально)" className={`${inputCls} resize-none`} />
            <button disabled={busy} onClick={submitReview} className="w-full py-2.5 bg-teal-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-teal-700 transition">Отправить отзыв</button>
          </div>
        </div>
      )}

      {/* Модалка переноса счётчиков */}
      {migrateFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setMigrateFor(null)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-md w-full max-h-[85vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white font-display">Учет приборов по новому адресу</h3>
              <button onClick={() => setMigrateFor(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-500">
              Счётчики из «Домового» будут перенесены в новую квартиру. История показаний сохранится, старые квартиры уйдут в архив.
            </p>
            <div><label className={labelCls}>Название новой квартиры *</label><input value={migrateComment} onChange={(e) => setMigrateComment(e.target.value)} className={inputCls} /></div>
            <div><label className={labelCls}>Расчётный день (1–28)</label><input type="number" min="1" max="28" value={migrateDay} onChange={(e) => setMigrateDay(e.target.value)} className={inputCls} /></div>
            {oldMeters.length === 0 && <p className="text-sm text-slate-500 text-center py-3">Активных счётчиков в «Домовом» нет.</p>}
            <div className="space-y-2">
              {oldMeters.map((m) => (
                <div key={m.id} className={`rounded-lg border p-3 transition ${migrateSelected[m.serialNumber] !== undefined ? 'border-teal-500/40 bg-teal-500/5' : 'border-white/10 bg-white/5'}`}>
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={migrateSelected[m.serialNumber] !== undefined}
                      onChange={(e) => {
                        setMigrateSelected((prev) => {
                          const next = { ...prev };
                          if (e.target.checked) next[m.serialNumber] = '0';
                          else delete next[m.serialNumber];
                          return next;
                        });
                      }}
                      className="w-4 h-4 accent-teal-500"
                    />
                    <span className="text-white">{METER_TYPE[m.type] || m.type}</span>
                    <span className="text-xs text-slate-500 font-mono">№ {m.serialNumber}</span>
                  </label>
                  {migrateSelected[m.serialNumber] !== undefined && (
                    <div className="mt-2">
                      <label className="text-xs text-slate-400 block mb-1">Начальное показание на новом адресе</label>
                      <input
                        type="number"
                        min="0"
                        value={migrateSelected[m.serialNumber]}
                        onChange={(e) => setMigrateSelected((prev) => ({ ...prev, [m.serialNumber]: e.target.value }))}
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
            <button disabled={busy || oldMeters.length === 0} onClick={submitMigrate} className="w-full py-2.5 bg-teal-600 text-white font-bold rounded-xl disabled:opacity-50 hover:bg-teal-700 transition">
              {busy ? 'Перенос...' : 'Перенести счётчики'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}