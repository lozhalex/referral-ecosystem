import { useState, useEffect } from 'react';
import { Bell, MapPin, Save, Heart } from 'lucide-react';
import { apiClient } from '../../api/client';
import { CATEGORIES } from './types';

interface City { id: number; name: string }

export default function Settings({ onBack }: { onBack: () => void }) {
  const [pushEnabled, setPushEnabled] = useState(true);
  const [cityId, setCityId] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [settingsRes, citiesRes] = await Promise.all([
          apiClient.get('/api/projects/settings'),
          apiClient.get('/api/cities'),
        ]);
        if (settingsRes.data.success) {
          const s = settingsRes.data.settings;
          setPushEnabled(s.pushEnabled);
          setCityId(s.cityId != null ? String(s.cityId) : '');
          setInterests(s.interests || []);
        }
        if (citiesRes.data.success) setCities(citiesRes.data.cities || []);
      } catch {
        setError('Не удалось загрузить настройки');
      } finally { setLoading(false); }
    };
    load();
  }, []);

  const toggleInterest = (key: string) => {
    setInterests((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);
  };

  const save = async () => {
    setSaving(true); setError(''); setMsg('');
    try {
      const res = await apiClient.put('/api/projects/settings', {
        pushEnabled,
        cityId: cityId ? Number(cityId) : null,
        interests,
      });
      if (res.data.success) {
        setMsg('✅ Настройки сохранены');
        setTimeout(() => setMsg(''), 3000);
      } else setError(res.data.message || 'Ошибка сохранения');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сохранения');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Настройки</h2>
      </div>

      {/* Push */}
      <div className="glass rounded-xl p-4 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Bell className="w-4 h-4 text-amber-400" /> Уведомления
        </h3>
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-sm text-slate-300">Push о взносах, дедлайнах, партнёрствах и новостях проектов</span>
          <button
            type="button"
            onClick={() => setPushEnabled(!pushEnabled)}
            className={`w-11 h-6 rounded-full transition relative shrink-0 ${pushEnabled ? 'bg-amber-600' : 'bg-white/15'}`}
            aria-label="Push-уведомления"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${pushEnabled ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
        </label>
      </div>

      {/* Город */}
      <div className="glass rounded-xl p-4 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-amber-400" /> Мой город
        </h3>
        <select
          value={cityId}
          onChange={(e) => setCityId(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 transition"
        >
          <option value="" className="bg-dark-900">Не выбран</option>
          {cities.map((c) => <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>)}
        </select>
      </div>

      {/* Категории интересов */}
      <div className="glass rounded-xl p-4 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Heart className="w-4 h-4 text-amber-400" /> Категории интересов
        </h3>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => toggleInterest(c.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                interests.includes(c.key)
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-3 text-sm">{error}</div>}
      {msg && <div className="bg-green-500/10 border border-green-500/30 text-green-400 rounded-lg p-3 text-sm">{msg}</div>}

      <button
        onClick={save}
        disabled={saving}
        className="w-full py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl hover:shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Save className="w-5 h-5" /> {saving ? 'Сохранение...' : 'Сохранить настройки'}
      </button>
    </div>
  );
}
