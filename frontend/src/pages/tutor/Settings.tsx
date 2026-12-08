import { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';

interface City { id: number; name: string }

export default function Settings({ onBack }: { onBack: () => void }) {
  const [consent, setConsent] = useState(false);
  const [cities, setCities] = useState<City[]>([]);
  const [cityId, setCityId] = useState<string>(localStorage.getItem('tutor_city') || '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiClient.get('/api/tutor/consent').then((res) => { if (res.data.success) setConsent(res.data.phoneShareConsent); }).catch(() => {});
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities || []); }).catch(() => {});
  }, []);

  const toggleConsent = async () => {
    const next = !consent;
    setBusy(true); setMsg('');
    try {
      const res = await apiClient.put('/api/tutor/consent', { consent: next });
      if (res.data.success) { setConsent(next); setMsg('Сохранено'); setTimeout(() => setMsg(''), 2000); }
    } catch { setMsg('Ошибка сохранения'); } finally { setBusy(false); }
  };

  const saveCity = (id: string) => {
    setCityId(id);
    localStorage.setItem('tutor_city', id);
    setMsg('Город сохранён'); setTimeout(() => setMsg(''), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display">Настройки</h2>
      </div>

      <div className="glass rounded-xl p-4 border border-white/5">
        <label className="flex items-center gap-3 cursor-pointer">
          <button
            type="button"
            onClick={toggleConsent}
            disabled={busy}
            className={`w-11 h-6 rounded-full transition relative shrink-0 ${consent ? 'bg-emerald-600' : 'bg-white/15'}`}
            title="Согласие на передачу телефона"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${consent ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
          <span className="text-sm text-slate-300">Согласие на передачу моего телефона ученикам/репетиторам после принятия отклика</span>
        </label>
      </div>

      <div className="glass rounded-xl p-4 border border-white/5">
        <label className="text-sm text-slate-400 block mb-1.5">Мой город</label>
        <select value={cityId} onChange={(e) => saveCity(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition">
          <option value="" className="bg-dark-900">Не выбран</option>
          {cities.map((c) => <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>)}
        </select>
      </div>

      {msg && <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-lg p-3 text-sm">{msg}</div>}
    </div>
  );
}
