import { useState, useEffect, useRef } from 'react';
import { apiClient } from '../../api/client';
import { Camera, X, CheckCircle2 } from 'lucide-react';

interface Category {
  id: number;
  name: string;
}
interface City {
  id: number;
  name: string;
}
interface PhotoItem {
  file: Blob;
  url: string;
}

const PRIORITIES = [
  { value: 'normal', label: 'Обычно' },
  { value: 'urgent', label: 'Срочно' },
  { value: 'critical', label: 'Критично' },
];

const MAX_PHOTOS = 3;

const compressImage = async (file: File): Promise<Blob> => {
  const { default: imageCompression } = await import('browser-image-compression');
  const out = await imageCompression(file, {
    maxSizeMB: 1,
    maxWidthOrHeight: 1280,
    useWebWorker: true,
    fileType: 'image/jpeg',
  });
  return out as Blob;
};

export default function CreateRequest({ onBack }: { onBack: () => void }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [city, setCity] = useState<City | null>(null);

  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('normal');
  const [budget, setBudget] = useState('');
  const [photos, setPhotos] = useState<PhotoItem[]>([]);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadCategories();
    loadCity();
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCategories = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/categories');
      if (res.data.success) setCategories(res.data.categories || []);
    } catch (err) {
      console.error('Ошибка загрузки категорий:', err);
    }
  };

  const loadCity = async () => {
    try {
      const res = await apiClient.get('/api/cities');
      if (res.data.success && res.data.cities?.length > 0) setCity(res.data.cities[0]);
    } catch (err) {
      console.error('Ошибка загрузки города:', err);
    }
  };

  const handlePickPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;
    setError('');
    const slots = MAX_PHOTOS - photos.length;
    if (slots <= 0) {
      setError(`Максимум ${MAX_PHOTOS} фото`);
      return;
    }
    const picked = files.slice(0, slots);
    const added: PhotoItem[] = [];
    for (const file of picked) {
      try {
        const compressed = await compressImage(file);
        added.push({ file: compressed, url: URL.createObjectURL(compressed) });
      } catch (err) {
        console.error('Ошибка сжатия фото:', err);
        setError('Не удалось обработать фото. Попробуйте другое изображение.');
      }
    }
    if (added.length > 0) setPhotos((prev) => [...prev, ...added]);
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSubmit = async () => {
    setError('');
    if (!categoryId) return setError('Выберите категорию');
    if (!city) return setError('Город не определён — обратитесь в поддержку');
    if (!address.trim()) return setError('Укажите адрес (улица, дом)');
    if (!description.trim()) return setError('Опишите проблему');
    const budgetNum = Number(budget);
    if (!budget.trim() || Number.isNaN(budgetNum) || budgetNum < 100) {
      return setError('Бюджет должен быть не менее 100 ₽');
    }

    setSubmitting(true);
    try {
      const filenames: string[] = [];
      for (const photo of photos) {
        const formData = new FormData();
        formData.append('photo', photo.file, 'photo.jpg');
        const up = await apiClient.post('/api/housing-service/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (!up.data.success || !up.data.filename) {
          setError(up.data.message || 'Ошибка загрузки фото');
          setSubmitting(false);
          return;
        }
        filenames.push(up.data.filename);
      }

      const res = await apiClient.post('/api/housing-service/requests', {
        cityId: city.id,
        categoryId: Number(categoryId),
        address: address.trim(),
        description: description.trim(),
        priority,
        budget: budgetNum,
        photos: filenames,
      });

      if (res.data.success) {
        setSuccess(true);
      } else {
        setError(res.data.message || 'Ошибка создания заявки');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
        <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4 text-center">
          <CheckCircle2 className="w-12 h-12 mx-auto text-green-400" />
          <h3 className="text-lg font-bold text-white font-display">Заявка создана</h3>
          <p className="text-sm text-slate-400">
            Мастера увидят вашу заявку и смогут откликнуться
          </p>
          <button
            onClick={onBack}
            className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition"
          >
            На главную
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Новая заявка на ремонт</h2>
      </div>

      {/* Категория */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Категория *</label>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
        >
          <option value="" className="bg-dark-900">Выберите категорию</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>
          ))}
        </select>
      </div>

      {/* Город (readonly) */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Город</label>
        <div className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-slate-300">
          {city ? city.name : 'Определяется…'}
        </div>
      </div>

      {/* Адрес */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Адрес (улица, дом) *</label>
        <input
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Например: ул. Ленина, д. 10, кв. 5"
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
        />
      </div>

      {/* Описание */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">
          Описание * <span className="text-slate-600">(до 1000 символов)</span>
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
          rows={4}
          placeholder="Что случилось? Опишите проблему подробнее"
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition resize-none"
        />
        <div className="text-xs text-slate-600 mt-1 text-right">{description.length}/1000</div>
      </div>

      {/* Фото */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">
          Фото <span className="text-slate-600">(до {MAX_PHOTOS} шт., необязательно)</span>
        </label>
        <div className="flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <div key={p.url} className="relative w-24 h-24">
              <img src={p.url} alt={`Фото ${i + 1}`} className="w-24 h-24 object-cover rounded-lg border border-white/10" />
              <button
                onClick={() => removePhoto(i)}
                className="absolute -top-2 -right-2 w-6 h-6 flex items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-600 transition"
                title="Удалить фото"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-24 h-24 flex flex-col items-center justify-center gap-1 bg-white/5 border border-dashed border-white/20 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition"
            >
              <Camera className="w-6 h-6" />
              <span className="text-xs">Добавить</span>
            </button>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handlePickPhotos}
          className="hidden"
        />
      </div>

      {/* Приоритет */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Приоритет *</label>
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
        >
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value} className="bg-dark-900">{p.label}</option>
          ))}
        </select>
      </div>

      {/* Бюджет */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Бюджет (₽/час) *</label>
        <input
          type="number"
          min="100"
          step="50"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          placeholder="100"
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
        />
        <div className="text-xs text-slate-600 mt-1">Минимум 100 ₽</div>
      </div>

      {/* Ошибка */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Отправка */}
      <button
        onClick={handleSubmit}
        disabled={submitting}
        className="w-full py-3.5 bg-neon-purple text-white font-bold rounded-xl disabled:opacity-50 hover:bg-purple-600 transition mt-4"
      >
        {submitting ? 'Отправка…' : 'Отправить заявку'}
      </button>
    </div>
  );
}
