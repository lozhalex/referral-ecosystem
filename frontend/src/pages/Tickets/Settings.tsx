import { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';
import { Bell, MapPin, Save, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';


interface City {
  id: number;
  name: string;
}

interface Settings {
  pushEnabled: boolean;
  cityId: number | null;
}

export default function Settings() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<Settings>({ pushEnabled: true, cityId: null });
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [settingsRes, citiesRes] = await Promise.all([
        apiClient.get('/api/tickets/settings'),
        apiClient.get('/api/cities')
      ]);
      if (settingsRes.data.success) setSettings(settingsRes.data.settings);
      if (citiesRes.data.success) setCities(citiesRes.data.cities);
    } catch (err) {
      setError('Не удалось загрузить настройки');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiClient.put('/api/tickets/settings', settings);
      if (res.data.success) {
        setSuccess('✅ Настройки сохранены');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-center text-slate-400 py-8">Загрузка...</div>;
  }

  return (
    <div>
      <button
        onClick={() => navigate('/tickets')}
        className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Назад
      </button>

    <div className="space-y-6">
      {/* Уведомления */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Bell className="w-5 h-5 text-cyan-400" />
          Уведомления
        </h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-300">Push-уведомления о новых мероприятиях</p>
            <p className="text-xs text-gray-500 mt-1">Получать уведомления о мероприятиях в вашем городе</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={settings.pushEnabled}
              onChange={(e) => setSettings({ ...settings, pushEnabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-cyan-500/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></div>
          </label>
        </div>
      </div>
</div>
      {/* Город */}
      <div className="glass rounded-xl p-6 border border-white/5">
        <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <MapPin className="w-5 h-5 text-purple-400" />
          Мой город
        </h3>
        <select
          value={settings.cityId || ''}
          onChange={(e) => setSettings({ ...settings, cityId: e.target.value ? Number(e.target.value) : null })}
          className="w-full px-4 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
        >
          <option value="">-- Выберите город --</option>
          {cities.map(city => (
            <option key={city.id} value={city.id}>{city.name}</option>
          ))}
        </select>
        <p className="text-xs text-gray-500 mt-2">
          Показывать только мероприятия в выбранном городе
        </p>
      </div>

      {/* Сообщения */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg">
          {success}
        </div>
      )}

      {/* Кнопка сохранения */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-medium hover:shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Save className="w-5 h-5" />
        {saving ? 'Сохранение...' : 'Сохранить настройки'}
      </button>
    </div>
  );
}