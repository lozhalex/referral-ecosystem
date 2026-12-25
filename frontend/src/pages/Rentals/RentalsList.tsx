import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { Heart, Plus, Key, Copy, Eye, Pencil } from 'lucide-react';
import { RentalListing, TYPE_LABEL, PURPOSE_LABEL, fmtMoney } from './types';

interface City { id: number; name: string }

export default function RentalsList() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [listings, setListings] = useState<RentalListing[]>([]);
  const [total, setTotal] = useState(0);
  const [cities, setCities] = useState<City[]>([]);
  const [tariff, setTariff] = useState('none');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const [type, setType] = useState('');
  const [cityId, setCityId] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [smartOnly, setSmartOnly] = useState(false);

  // Контакт (Вариант А: текст + кнопка копирования)
  const [contactFor, setContactFor] = useState<number | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [contactMessage, setContactMessage] = useState('');

  const canContact = tariff === 'free' || tariff === 'smart';

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => setTariff(res.data.user?.rcbTariff || 'none')).catch(() => {});
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities); }).catch(() => {});
    // 🆕 27_2.docx: город по умолчанию — из localStorage, затем из настроек модуля
    const localCity = localStorage.getItem('rentals_default_city');
    if (localCity) {
      setCityId(localCity);
    } else {
      apiClient.get('/api/rentals/settings')
        .then((res) => { if (res.data.success && res.data.settings?.cityId) setCityId(String(res.data.settings.cityId)); })
        .catch(() => {});
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = { page: String(page), limit: '12' };
      if (type) params.type = type;
      if (cityId) params.cityId = cityId;
      if (minPrice) params.minPrice = minPrice;
      if (maxPrice) params.maxPrice = maxPrice;
      if (smartOnly) params.smartOnly = '1';
      const res = await apiClient.get('/api/rentals', { params });
      if (res.data.success) {
        setListings(res.data.listings);
        setTotal(res.data.total);
      }
    } catch {
      showError('Ошибка загрузки объявлений');
    } finally {
      setLoading(false);
    }
  }, [type, cityId, minPrice, maxPrice, smartOnly, page, showError]);

  useEffect(() => { load(); }, [load]);

  const toggleFavorite = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    try {
      const res = await apiClient.post(`/api/rentals/favorites/${id}`, {});
      if (res.data.success) {
        setListings((prev) => prev.map((l) => (l.id === id ? { ...l, isFavorite: res.data.favorited } : l)));
        success(res.data.favorited ? 'Добавлено в избранное' : 'Убрано из избранного');
      }
    } catch (err) {
      const e2 = err as { response?: { data?: { message?: string } } };
      showError(e2.response?.data?.message || 'Ошибка избранного');
    }
  };

  const showContact = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!canContact) { navigate('/rcb'); return; }
    try {
      const res = await apiClient.get(`/api/rentals/${id}/contact`);
      if (res.data.success) {
        setContactFor(id);
        setContactPhone(res.data.phone || null);
        setContactMessage(res.data.message || '');
      }
    } catch (err) {
      const e2 = err as { response?: { data?: { message?: string } } };
      showError(e2.response?.data?.message || 'Ошибка получения контакта');
    }
  };

  const copyPhone = () => {
    if (!contactPhone) return;
    navigator.clipboard.writeText(contactPhone)
      .then(() => success(`Скопировано: ${contactPhone}`))
      .catch(() => showError('Не удалось скопировать'));
  };

  const selectCls = 'px-3 py-2 bg-dark-900 border border-white/20 text-white rounded-lg text-sm outline-none focus:border-teal-400';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white font-display">Объявления</h2>
        <button
          onClick={() => navigate('/rentals/create')}
          className="px-3 py-2 bg-gradient-to-r from-teal-600 to-cyan-600 text-white rounded-lg text-sm font-bold hover:shadow-lg transition flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Разместить
        </button>
      </div>

      {/* Фильтры */}
      <div className="glass rounded-xl p-3 border border-white/5 flex flex-wrap items-center gap-2">
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">Все типы</option>
          <option value="apartment">Квартира</option>
          <option value="room">Комната</option>
          <option value="coliving">Только коливинги</option>
        </select>
        <select value={cityId} onChange={(e) => { setCityId(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">Все города</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input value={minPrice} onChange={(e) => { setMinPrice(e.target.value); setPage(1); }} placeholder="Цена от" className={`${selectCls} w-24`} inputMode="numeric" />
        <input value={maxPrice} onChange={(e) => { setMaxPrice(e.target.value); setPage(1); }} placeholder="до" className={`${selectCls} w-24`} inputMode="numeric" />
        <label className="flex items-center gap-1.5 text-sm text-slate-300 cursor-pointer px-2">
          <input type="checkbox" checked={smartOnly} onChange={(e) => { setSmartOnly(e.target.checked); setPage(1); }} className="w-4 h-4 accent-teal-500" />
          Только СМАРТ
        </label>
      </div>

      <div className="text-xs text-slate-500">Найдено: {total}</div>

      {loading && <div className="text-center text-slate-400 py-8">Загрузка...</div>}
      {!loading && listings.length === 0 && (
        <div className="glass rounded-xl p-8 border border-white/5 text-center text-slate-500 text-sm">
          Объявлений не найдено. Измените фильтры или разместите своё.
        </div>
      )}

      <div className="space-y-3">
        {listings.map((l) => (
          <div
            key={l.id}
            onClick={() => navigate(`/rentals/${l.id}`)}
            className={`glass rounded-xl border overflow-hidden cursor-pointer transition hover:shadow-lg ${
              l.type === 'coliving'
                ? 'border-teal-500/40 bg-gradient-to-r from-teal-500/5 to-purple-500/5 hover:border-teal-400/60'
                : 'border-white/5 hover:border-teal-500/30'
            }`}
          >
            <div className="flex">
              <div className="w-28 h-28 shrink-0 bg-gradient-to-br from-teal-500/20 to-cyan-600/20">
                {l.photos[0] ? (
                  <img src={l.photos[0]} alt={l.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center"><Key className="w-8 h-8 text-teal-400/50" /></div>
                )}
              </div>
              <div className="p-3 flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-white truncate">{l.title}</span>
                      {l.isEditedByAdmin && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-500/20 text-slate-400 border border-white/10 flex items-center gap-0.5 shrink-0" title="Отредактировано администратором">
                          <Pencil className="w-2.5 h-2.5" /> редакт.
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {l.city?.name}, {l.address}
                    </div>
                  </div>
                  <button
                    onClick={(e) => toggleFavorite(e, l.id)}
                    className={`shrink-0 transition ${l.isFavorite ? 'text-red-400' : 'text-slate-500 hover:text-red-400'}`}
                    title={l.isFavorite ? 'Убрать из избранного' : 'В избранное'}
                  >
                    <Heart className={`w-5 h-5 ${l.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="text-teal-300 font-bold text-sm">{fmtMoney(l.price)} ₽/мес</span>
                  {l.deposit != null && l.deposit > 0 && <span className="text-xs text-slate-500">залог {fmtMoney(l.deposit)} ₽</span>}
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${l.type === 'coliving' ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30' : 'bg-white/5 text-slate-400 border border-white/10'}`}>
                    {TYPE_LABEL[l.type]}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-slate-400 border border-white/10">{PURPOSE_LABEL[l.purpose]}</span>
                  {l.isSmartOnly && <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">СМАРТ</span>}
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-[10px] text-slate-600 flex items-center gap-1"><Eye className="w-3 h-3" /> {l.views}</span>
                  {canContact ? (
                    <button
                      onClick={(e) => showContact(e, l.id)}
                      className="px-3 py-1.5 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded-lg text-xs font-medium hover:bg-teal-500/30 transition"
                    >
                      Показать контакт
                    </button>
                  ) : (
                    <button
                      onClick={(e) => { e.stopPropagation(); navigate('/rcb'); }}
                      className="px-3 py-1.5 bg-white/5 text-slate-400 border border-white/10 rounded-lg text-xs hover:bg-white/10 transition"
                      title="Контакты доступны в тарифе ФРИ или СМАРТ"
                    >
                      Посмотреть детали
                    </button>
                  )}
                </div>
                {contactFor === l.id && (
                  <div className="mt-2 bg-white/5 border border-white/10 rounded-lg p-2 text-sm" onClick={(e) => e.stopPropagation()}>
                    {contactPhone ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white font-mono">{contactPhone}</span>
                        <button onClick={copyPhone} className="text-teal-400 hover:text-teal-300 flex items-center gap-1 text-xs" title="Скопировать">
                          <Copy className="w-3.5 h-3.5" /> Копировать
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400">
                        {contactMessage}{' '}
                        <button onClick={() => navigate('/support')} className="text-teal-400 underline underline-offset-2">Написать в ТП</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Пагинация */}
      {total > 12 && (
        <div className="flex items-center justify-center gap-3">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-4 py-2 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-sm disabled:opacity-40 hover:bg-white/10 transition">← Назад</button>
          <span className="text-sm text-slate-400">стр. {page} из {Math.ceil(total / 12)}</span>
          <button disabled={page >= Math.ceil(total / 12)} onClick={() => setPage((p) => p + 1)} className="px-4 py-2 bg-white/5 border border-white/10 text-slate-300 rounded-lg text-sm disabled:opacity-40 hover:bg-white/10 transition">Вперёд →</button>
        </div>
      )}
    </div>
  );
}