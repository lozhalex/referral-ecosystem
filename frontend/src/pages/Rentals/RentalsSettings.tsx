import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { Bell, MapPin, Phone, Save, ArrowLeft } from 'lucide-react';

interface City { id: number; name: string }
interface Settings { pushEnabled: boolean; cityId: number | null; phoneShareConsent: boolean }

export const RENTALS_CITY_KEY = 'rentals_default_city';

export default function RentalsSettings() {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [settings, setSettings] = useState<Settings>({ pushEnabled: true, cityId: null, phoneShareConsent: false });
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [settingsRes, citiesRes] = await Promise.all([
          apiClient.get('/api/rentals/settings'),
          apiClient.get('/api/cities'),
        ]);
        if (settingsRes.data.success) {
          const s = settingsRes.data.settings;
          // Город из localStorage приоритетнее (ТЗ 27_2: хранится локально)
          const localCity = localStorage.getItem(RENTALS_CITY_KEY);
          setSettings({ ...s, cityId: localCity ? Number(localCity) : s.cityId });
        }
        if (citiesRes.data.success) setCities(citiesRes.data.cities);
      } catch {
        showError('Не удалось загрузить настройки');
      } finally {
        setLoading(false);
      }
    })();
  }, [showError]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await apiClient.put('/api/rentals/settings', settings);
      if (res.data.success) {
        if (settings.cityId != null) localStorage.setItem(RENTALS_CITY_KEY, String(settings.cityId));
        else localStorage.removeItem(RENTALS_CITY_KEY);
        success('Настройки сохранены');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  const toggleCls = 'w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[\'\'] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600';

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/rentals')} className="flex items-center gap-2 text-slate-400 hover:text-white transition text-sm">
        <ArrowLeft className="w-4 h-4" /> Назад
      </button>
      <h2 className="text-xl font-bold text-white font-display">Настройки модуля</h2>

      {/* Город */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-teal-400" /> Мой город
        </h3>
        <select
          value={settings.cityId ?? ''}
          onChange={(e) => setSettings({ ...settings, cityId: e.target.value ? Number(e.target.value) : null })}
          className="w-full px-4 py-2.5 bg-dark-900 border border-white/20 text-white rounded-lg outline-none focus:border-teal-400 text-sm"
        >
          <option value="">— Не выбран —</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <p className="text-xs text-slate-500 mt-2">Используется как фильтр по умолчанию в ленте объявлений.</p>
      </div>

      {/* Уведомления */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Bell className="w-4 h-4 text-teal-400" /> Уведомления
        </h3>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-300">Push-уведомления модуля</p>
            <p className="text-xs text-slate-500 mt-1">Договоры, статусы объявлений, действия администратора</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" checked={settings.pushEnabled} onChange={(e) => setSettings({ ...settings, pushEnabled: e.target.checked })} className="sr-only peer" />
            <div className={toggleCls}></div>
          </label>
        </div>
      </div>

      {/* Приватность */}
      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Phone className="w-4 h-4 text-teal-400" /> Приватность
        </h3>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-300">Показывать мой телефон</p>
            <p className="text-xs text-slate-500 mt-1">Арендаторы с тарифом ФРИ/СМАРТ увидят номер в ваших объявлениях. Иначе — связь через техподдержку.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" checked={settings.phoneShareConsent} onChange={(e) => setSettings({ ...settings, phoneShareConsent: e.target.checked })} className="sr-only peer" />
            <div className={toggleCls}></div>
          </label>
        </div>
      </div>

      <button
        onClick={save}
        disabled={saving}
        className="w-full py-3 bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Save className="w-4 h-4" /> {saving ? 'Сохранение...' : 'Сохранить настройки'}
      </button>
    </div>
  );
}