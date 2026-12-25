import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { Key, ImagePlus, Trash2, X, Crown } from 'lucide-react';
import { AMENITIES } from './types';

interface City { id: number; name: string }

const MAX_PHOTOS = 10;
const inputCls = 'w-full bg-dark-900 border border-white/20 focus:border-teal-400 rounded-xl px-4 py-3 text-white outline-none transition text-sm';
const labelCls = 'text-sm text-slate-400 block mb-1';

export default function CreateListing() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [tariff, setTariff] = useState<string | null>(null);
  const [cities, setCities] = useState<City[]>([]);

  const [action, setAction] = useState<'offer' | 'seek' | 'coliving'>('offer');
  const [type, setType] = useState('apartment');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [cityId, setCityId] = useState('');
  const [address, setAddress] = useState('');
  const [rooms, setRooms] = useState('');
  const [totalArea, setTotalArea] = useState('');
  const [floor, setFloor] = useState('');
  const [floorsTotal, setFloorsTotal] = useState('');
  const [houseRules, setHouseRules] = useState('');
  const [amenities, setAmenities] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [smartModal, setSmartModal] = useState(false);

  const isColiving = action === 'coliving';
  const effectiveType = isColiving ? 'coliving' : type;
  const canPost = tariff === 'free' || tariff === 'smart';

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => setTariff(res.data.user?.rcbTariff || 'none')).catch(() => setTariff('none'));
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities); }).catch(() => {});
  }, []);

  const chooseAction = (a: 'offer' | 'seek' | 'coliving') => {
    if (a === 'coliving' && tariff !== 'smart') {
      setSmartModal(true);
      return;
    }
    setAction(a);
    if (a === 'coliving') setType('apartment');
  };

  const toggleAmenity = (key: string) => {
    setAmenities((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const uploadFiles = async (files: File[]) => {
    const valid = files.filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 5 * 1024 * 1024);
    if (valid.length !== files.length) showError('Только JPG/PNG/WebP до 5 МБ');
    const room = MAX_PHOTOS - photos.length;
    if (valid.length > room) showError(`Лимит: ${MAX_PHOTOS} фото`);
    const toUpload = valid.slice(0, Math.max(0, room));
    if (toUpload.length === 0) return;
    setUploading(true);
    for (const file of toUpload) {
      try {
        const fd = new FormData();
        fd.append('photo', file);
        const res = await apiClient.post('/api/rentals/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        if (res.data.success) setPhotos((prev) => [...prev, res.data.url]);
      } catch (err) {
        const e = err as { response?: { data?: { message?: string } } };
        showError(e.response?.data?.message || 'Ошибка загрузки фото');
        break;
      }
    }
    setUploading(false);
  };

  const submit = async () => {
    if (!canPost) { showError('Размещение доступно в тарифе ФРИ или СМАРТ'); return; }
    if (title.trim().length < 3) { showError('Название: минимум 3 символа'); return; }
    const p = Number(price);
    if (!Number.isInteger(p) || p <= 0) { showError('Цена: целое число больше 0'); return; }
    if (!cityId) { showError('Выберите город'); return; }
    if (!address.trim()) { showError('Укажите адрес'); return; }
    if (isColiving && !houseRules.trim()) { showError('Для коливинга укажите правила дома'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post('/api/rentals', {
        type: effectiveType,
        purpose: isColiving ? 'coliving' : action === 'offer' ? 'rent_out' : 'rent_in',
        title: title.trim(),
        description: description.trim() || null,
        price: p,
        deposit: deposit ? Number(deposit) : null,
        cityId: Number(cityId),
        address: address.trim(),
        rooms: rooms ? Number(rooms) : null,
        totalArea: totalArea ? Number(totalArea) : null,
        floor: floor ? Number(floor) : null,
        floorsTotal: floorsTotal ? Number(floorsTotal) : null,
        amenities,
        photos,
        houseRules: houseRules.trim() || null,
      });
      if (res.data.success) {
        success('Объявление размещено');
        navigate('/rentals/my');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка создания объявления');
    } finally {
      setBusy(false);
    }
  };

  if (tariff === null) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-white font-display flex items-center gap-2">
        <Key className="w-6 h-6 text-teal-400" /> Новое объявление
      </h2>

      {!canPost && (
        <div className="glass rounded-xl p-5 border border-yellow-500/30 bg-yellow-500/5 text-center space-y-3">
          <Crown className="w-8 h-8 text-yellow-400 mx-auto" />
          <p className="text-sm text-slate-300">Размещение объявлений доступно в тарифе ФРИ или СМАРТ.</p>
          <button onClick={() => navigate('/rcb')} className="px-6 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl text-sm font-bold">Оформить тариф</button>
        </div>
      )}

      {/* Выбор действия */}
      <div className="grid grid-cols-3 gap-2">
        {([['offer', 'Сдать'], ['seek', 'Снять'], ['coliving', 'Коливинг']] as const).map(([a, label]) => (
          <button
            key={a}
            onClick={() => chooseAction(a)}
            className={`py-3 rounded-xl font-bold text-sm transition border ${
              action === a
                ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
            } ${a === 'coliving' ? 'bg-gradient-to-r from-teal-500/10 to-purple-500/10' : ''}`}
          >
            {label}{a === 'coliving' && <span className="block text-[10px] font-normal text-slate-500">только СМАРТ</span>}
          </button>
        ))}
      </div>

      {/* Тип (не для коливинга) */}
      {!isColiving && (
        <div className="flex gap-2">
          {[['apartment', 'Квартира'], ['room', 'Комната']].map(([t, label]) => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition border ${type === t ? 'bg-white/10 text-white border-teal-500/40' : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className={`glass rounded-xl p-5 border border-white/5 space-y-4 ${!canPost ? 'opacity-50 pointer-events-none' : ''}`}>
        <div>
          <label className={labelCls}>Название *</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={isColiving ? 'Коливинг на 4 человек, ищем соседей' : '2-комнатная квартира у метро'} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Описание</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Расскажите о жилье, соседях, условиях..." className={`${inputCls} resize-none`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>{action === 'seek' ? 'Бюджет, ₽/мес *' : 'Цена, ₽/мес *'}</label>
            <input type="number" min="1" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Залог, ₽</label>
            <input type="number" min="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Город *</label>
            <select value={cityId} onChange={(e) => setCityId(e.target.value)} className={inputCls}>
              <option value="">Выберите город</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Комнат</label>
            <input type="number" min="0" value={rooms} onChange={(e) => setRooms(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Адрес *</label>
          <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="ул. Фрунзе, 15" className={inputCls} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Площадь, м²</label>
            <input type="number" min="1" value={totalArea} onChange={(e) => setTotalArea(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Этаж</label>
            <input type="number" min="0" value={floor} onChange={(e) => setFloor(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Этажей</label>
            <input type="number" min="0" value={floorsTotal} onChange={(e) => setFloorsTotal(e.target.value)} className={inputCls} />
          </div>
        </div>

        {/* Удобства */}
        <div>
          <label className={labelCls}>Удобства</label>
          <div className="grid grid-cols-2 gap-2">
            {AMENITIES.map((a) => (
              <label key={a.key} className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer bg-white/5 border border-white/10 rounded-lg px-3 py-2 hover:bg-white/10 transition">
                <input type="checkbox" checked={amenities.includes(a.key)} onChange={() => toggleAmenity(a.key)} className="w-4 h-4 accent-teal-500" />
                {a.label}
              </label>
            ))}
          </div>
        </div>

        {/* Правила дома */}
        <div>
          <label className={labelCls}>Правила дома {isColiving ? '*' : '(опционально)'}</label>
          <textarea value={houseRules} onChange={(e) => setHouseRules(e.target.value)} rows={3} placeholder="Без вечеринок, гости до 22:00, уборка по графику..." className={`${inputCls} resize-none`} />
        </div>

        {/* Фото drag&drop */}
        <div>
          <label className={labelCls}>Фото (до {MAX_PHOTOS}, первое — обложка)</label>
          <label className="block cursor-pointer">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); uploadFiles(Array.from(e.dataTransfer.files)); }}
              className={`rounded-xl border border-dashed bg-white/5 p-3 transition ${dragOver ? 'border-teal-400 bg-teal-500/10' : 'border-white/15 hover:border-teal-500/40'}`}
            >
              <div className="grid grid-cols-4 gap-2">
                {photos.map((url, idx) => (
                  <div key={url} className="relative h-20 rounded-lg overflow-hidden border border-white/10">
                    <img src={url} alt={`Фото ${idx + 1}`} className="w-full h-full object-cover" />
                    {idx === 0 && <span className="absolute bottom-0 left-0 right-0 text-[9px] bg-black/60 text-teal-300 text-center py-0.5">обложка</span>}
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); setPhotos((prev) => prev.filter((_, i) => i !== idx)); }}
                      className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-red-600 transition"
                      aria-label="Убрать фото"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <div className="h-20 rounded-lg border border-dashed border-white/15 flex items-center justify-center text-slate-500">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-2">{uploading ? 'Загрузка...' : 'Перетащите фото или нажмите для выбора'}</p>
            </div>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => { uploadFiles(Array.from(e.target.files || [])); e.target.value = ''; }} />
          </label>
        </div>
      </div>

      <button
        onClick={submit}
        disabled={busy || !canPost || uploading}
        className="w-full py-4 bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition disabled:opacity-50"
      >
        {busy ? 'Публикация...' : 'Разместить объявление'}
      </button>

      {/* Модалка «Коливинг только СМАРТ» */}
      {smartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setSmartModal(false)}>
          <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button onClick={() => setSmartModal(false)} className="text-slate-400 hover:text-white transition"><X className="w-5 h-5" /></button>
            </div>
            <Crown className="w-10 h-10 text-yellow-400 mx-auto" />
            <h3 className="text-lg font-bold text-white font-display">Коливинг доступен только в тарифе СМАРТ</h3>
            <p className="text-sm text-slate-400">Оформите СМАРТ, чтобы создавать коливинги и получить приоритет в выдаче объявлений.</p>
            <button onClick={() => navigate('/rcb')} className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl">Оформить СМАРТ</button>
          </div>
        </div>
      )}
    </div>
  );
}