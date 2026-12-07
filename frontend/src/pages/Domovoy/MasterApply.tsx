import { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';
import { CheckCircle2, X } from 'lucide-react';

interface City {
  id: number;
  name: string;
}
interface Category {
  id: number;
  name: string;
}

export default function MasterApply({ onBack }: { onBack: () => void }) {
  const [cities, setCities] = useState<City[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [cityId, setCityId] = useState<number | ''>('');
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [experience, setExperience] = useState('');
  const [consent, setConsent] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isEdit, setIsEdit] = useState(false);

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catError, setCatError] = useState('');
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catSuccess, setCatSuccess] = useState(false);

  useEffect(() => {
    loadCities();
    loadCategories();
    loadProfile();
  }, []);

  const loadCities = async () => {
    try {
      const res = await apiClient.get('/api/cities');
      if (res.data.success) {
        setCities(res.data.cities || []);
        if (res.data.cities?.length > 0) setCityId(res.data.cities[0].id);
      }
    } catch (err) {
      console.error('Ошибка загрузки городов:', err);
    }
  };

  const loadCategories = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/categories');
      if (res.data.success) setCategories(res.data.categories || []);
    } catch (err) {
      console.error('Ошибка загрузки категорий:', err);
    }
  };

  const loadProfile = async () => {
    try {
      const res = await apiClient.get('/api/housing-service/master/profile');
      if (res.data.success && res.data.profile) {
        const p = res.data.profile;
        setIsEdit(true);
        setCityId(p.cityId);
        setExperience(p.experience || '');
        const sel: Record<number, string> = {};
        (p.categories || []).forEach((c: { categoryId: number; pricePerHour: number }) => { sel[c.categoryId] = String(c.pricePerHour); });
        setSelected(sel);
      }
    } catch {
      // профиля нет — режим подачи заявки
    }
  };

  const toggleCategory = (id: number) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[id] !== undefined) delete next[id];
      else next[id] = '';
      return next;
    });
  };

  const setPrice = (id: number, value: string) => {
    setSelected((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async () => {
    setError('');
    if (!cityId) return setError('Выберите город');
    const ids = Object.keys(selected).map(Number);
    if (ids.length === 0) return setError('Выберите хотя бы одну категорию');
    for (const id of ids) {
      const price = Number(selected[id]);
      if (!selected[id].trim() || Number.isNaN(price) || price < 100) {
        const cat = categories.find((c) => c.id === id);
        return setError(`Укажите расценку ≥100 ₽ для категории «${cat?.name || id}»`);
      }
    }
    if (!isEdit && !consent) return setError('Необходимо согласие на передачу телефона');

    setSubmitting(true);
    try {
      const payload = {
        cityId: Number(cityId),
        categories: ids.map((id) => ({ categoryId: id, pricePerHour: Number(selected[id]) })),
        experience: experience.trim(),
      };
      const res = isEdit
        ? await apiClient.put('/api/housing-service/master/profile', payload)
        : await apiClient.post('/api/housing-service/master/apply', { ...payload, phoneShareConsent: consent });
      if (res.data.success) {
        setSuccess(true);
      } else {
        setError(res.data.message || 'Ошибка отправки');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCategoryRequest = async () => {
    setCatError('');
    if (!catName.trim()) return setCatError('Укажите название категории');
    if (!catDescription.trim()) return setCatError('Опишите, зачем нужна категория');
    setCatSubmitting(true);
    try {
      const res = await apiClient.post('/api/housing-service/category-request', {
        name: catName.trim(),
        description: catDescription.trim(),
      });
      if (res.data.success) {
        setCatSuccess(true);
        setCatName('');
        setCatDescription('');
      } else {
        setCatError(res.data.message || 'Ошибка отправки');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setCatError(e.response?.data?.message || 'Ошибка сервера');
    } finally {
      setCatSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
        <div className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4 text-center">
          <CheckCircle2 className="w-12 h-12 mx-auto text-green-400" />
          <h3 className="text-lg font-bold text-white font-display">{isEdit ? 'Профиль обновлён' : 'Заявка отправлена'}</h3>
          <p className="text-sm text-slate-400">
            {isEdit
              ? 'Профиль отправлен на повторную модерацию. Статус появится на главной.'
              : 'Заявка на верификацию мастера отправлена на рассмотрение. Статус появится на главной.'}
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
        <h2 className="text-lg font-bold text-white font-display">{isEdit ? 'Редактировать профиль' : 'Стать мастером'}</h2>
      </div>

      {/* Город */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Город *</label>
        <select
          value={cityId}
          onChange={(e) => setCityId(e.target.value ? Number(e.target.value) : '')}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
        >
          <option value="" className="bg-dark-900">Выберите город</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>
          ))}
        </select>
      </div>

      {/* Категории + расценки */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">Категории и расценки * <span className="text-slate-600">(минимум 1, ≥100 ₽/час)</span></label>
        <div className="space-y-2">
          {categories.map((c) => {
            const checked = selected[c.id] !== undefined;
            return (
              <div key={c.id} className="bg-white/5 border border-white/10 rounded-lg p-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(c.id)}
                    className="w-4 h-4 accent-purple-500"
                  />
                  <span className="text-sm text-white">{c.name}</span>
                </label>
                {checked && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min="100"
                      step="50"
                      value={selected[c.id]}
                      onChange={(e) => setPrice(c.id, e.target.value)}
                      placeholder="Расценка, ₽/час"
                      className="flex-1 bg-dark-900 border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-neon-cyan transition"
                    />
                    <span className="text-xs text-slate-500">₽/час</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          onClick={() => { setShowCategoryModal(true); setCatSuccess(false); setCatError(''); }}
          className="mt-3 text-sm text-neon-cyan hover:underline"
        >
          + Заявка на добавление категории
        </button>
      </div>

      {/* Опыт */}
      <div>
        <label className="text-sm text-slate-400 block mb-1.5">
          Опыт <span className="text-slate-600">(до 500 символов, необязательно)</span>
        </label>
        <textarea
          value={experience}
          onChange={(e) => setExperience(e.target.value.slice(0, 500))}
          rows={3}
          placeholder="Расскажите об опыте работы"
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition resize-none"
        />
        <div className="text-xs text-slate-600 mt-1 text-right">{experience.length}/500</div>
      </div>

      {/* Согласие (только при подаче заявки) */}
      {!isEdit && (
        <div className="bg-white/5 border border-white/10 rounded-lg p-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <button
              type="button"
              onClick={() => setConsent((v) => !v)}
              className={`w-11 h-6 rounded-full transition relative shrink-0 ${consent ? 'bg-neon-purple' : 'bg-white/15'}`}
              title="Согласие на передачу телефона"
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${consent ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
            <span className="text-sm text-slate-300">
              Согласен на передачу моего телефона заказчикам после отклика *
            </span>
          </label>
        </div>
      )}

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
        {submitting ? 'Отправка…' : isEdit ? 'Сохранить (на модерацию)' : 'Отправить на рассмотрение'}
      </button>

      {/* Модалка заявки на новую категорию */}
      {showCategoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          onClick={() => setShowCategoryModal(false)}
        >
          <div
            className="glass rounded-2xl p-6 border border-white/10 max-w-sm w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white font-display">Новая категория</h3>
              <button onClick={() => setShowCategoryModal(false)} className="text-slate-400 hover:text-white transition" title="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            {catSuccess ? (
              <>
                <p className="text-sm text-green-400">Заявка на категорию отправлена администратору.</p>
                <button
                  onClick={() => setShowCategoryModal(false)}
                  className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition"
                >
                  Закрыть
                </button>
              </>
            ) : (
              <>
                <div>
                  <label className="text-sm text-slate-400 block mb-1.5">Название *</label>
                  <input
                    type="text"
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Например: Сборка мебели"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition"
                  />
                </div>
                <div>
                  <label className="text-sm text-slate-400 block mb-1.5">Зачем нужна *</label>
                  <textarea
                    value={catDescription}
                    onChange={(e) => setCatDescription(e.target.value)}
                    rows={3}
                    placeholder="Опишите, почему нужна эта категория"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-neon-cyan transition resize-none"
                  />
                </div>
                {catError && (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{catError}</div>
                )}
                <button
                  onClick={handleCategoryRequest}
                  disabled={catSubmitting}
                  className="w-full py-2.5 bg-neon-purple text-white font-bold rounded-xl disabled:opacity-50 hover:bg-purple-600 transition"
                >
                  {catSubmitting ? 'Отправка…' : 'Отправить'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
