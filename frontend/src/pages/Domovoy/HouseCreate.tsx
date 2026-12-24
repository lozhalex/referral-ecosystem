import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { Building2, Plus, X } from 'lucide-react';

interface City {
  id: number;
  name: string;
}

export default function HouseCreate() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();

  const [cities, setCities] = useState<City[]>([]);
  const [address, setAddress] = useState('');
  const [cityId, setCityId] = useState('');
  const [managementCompany, setManagementCompany] = useState('');
  const [apartmentInputs, setApartmentInputs] = useState<string[]>(['']);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiClient.get('/api/cities')
      .then((res) => { if (res.data.success) setCities(res.data.cities); })
      .catch(() => showError('Ошибка загрузки списка городов'));
  }, [showError]);

  const setApartmentInput = (idx: number, value: string) => {
    setApartmentInputs((prev) => prev.map((v, i) => (i === idx ? value : v)));
  };
  const addApartmentInput = () => setApartmentInputs((prev) => [...prev, '']);
  const removeApartmentInput = (idx: number) => {
    setApartmentInputs((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const submit = async () => {
    if (!address.trim()) { showError('Укажите адрес дома'); return; }
    if (!cityId) { showError('Выберите город'); return; }
    // Номера можно ввести через запятую в одном поле — парсинг продублирован на бэке
    const apartmentNumbers = apartmentInputs
      .flatMap((v) => v.split(','))
      .map((v) => v.trim())
      .filter(Boolean);
    if (apartmentNumbers.length === 0) { showError('Укажите хотя бы один номер квартиры'); return; }
    setSubmitting(true);
    try {
      const res = await apiClient.post('/api/houses', {
        address: address.trim(),
        cityId: Number(cityId),
        managementCompany: managementCompany.trim() || undefined,
        apartmentNumbers,
      });
      if (res.data.success) {
        success('Заявка создана и отправлена на модерацию');
        navigate('/domovoy/house');
      }
    } catch (e) {
      showError((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Ошибка создания дома');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/domovoy/house')} className="text-slate-400 hover:text-white transition">← Назад</button>
        <h2 className="text-xl font-bold text-white font-display flex items-center gap-2">
          <Building2 className="w-6 h-6 text-purple-400" />
          Создание дома
        </h2>
      </div>

      <div className="glass rounded-xl p-5 border border-white/5 space-y-4">
        <div>
          <label className="text-sm text-slate-400 block mb-1">Адрес дома</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white outline-none transition"
            placeholder="ул. Фрунзе, 15"
          />
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1">Город</label>
          <select
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
            className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white outline-none transition"
          >
            <option value="">Выберите город</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1">Управляющая компания (опционально)</label>
          <input
            value={managementCompany}
            onChange={(e) => setManagementCompany(e.target.value)}
            className="w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white outline-none transition"
            placeholder="ТСЖ Ромашка"
          />
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1">
            Номера квартир <span className="text-slate-500">· по одному или через запятую</span>
          </label>
          <div className="space-y-2">
            {apartmentInputs.map((value, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  value={value}
                  onChange={(e) => setApartmentInput(idx, e.target.value)}
                  className="flex-1 bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-2.5 text-white outline-none transition"
                  placeholder={idx === 0 ? '42, 43, 44, 45' : '46'}
                />
                {apartmentInputs.length > 1 && (
                  <button
                    onClick={() => removeApartmentInput(idx)}
                    className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg bg-white/5 text-slate-400 hover:text-red-400 hover:bg-white/10 transition"
                    title="Убрать поле"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            onClick={addApartmentInput}
            className="mt-2 px-3 py-1.5 bg-white/5 border border-dashed border-white/20 text-slate-400 rounded-lg text-sm hover:text-white hover:bg-white/10 transition flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Добавить поле
          </button>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        После создания заявка уходит на модерацию администратору. Как только её одобрят,
        в нижнем меню появится вкладка «Мой дом».
      </p>

      <button
        onClick={submit}
        disabled={submitting}
        className="w-full py-4 bg-neon-purple text-white font-bold rounded-xl hover:bg-purple-600 transition disabled:opacity-50"
      >
        {submitting ? 'Создание...' : 'Создать дом'}
      </button>
    </div>
  );
}