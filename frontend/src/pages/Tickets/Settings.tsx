import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, MapPin, CheckCircle2 } from 'lucide-react';

export default function Settings() {
  const navigate = useNavigate();
  const [pushEnabled, setPushEnabled] = useState(false);
  const [city, setCity] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    // TODO: отправить настройки на бэкенд
    // await apiClient.put('/api/tickets/settings', { pushEnabled, city });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/tickets')}
          className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h2 className="text-xl font-bold text-white">Настройки Билетов</h2>
      </div>

      {/* Push-уведомления */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <Bell className="w-5 h-5 text-cyan-400 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-bold text-white mb-1">Push-уведомления о новых мероприятиях</h3>
            <p className="text-sm text-gray-400 mb-3">
              Получайте уведомления, когда появляются новые события в вашем городе.
            </p>
            <button
              onClick={() => setPushEnabled(!pushEnabled)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                pushEnabled ? 'bg-green-600' : 'bg-slate-700'
              }`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                pushEnabled ? 'translate-x-6' : 'translate-x-1'
              }`} />
            </button>
            <span className="ml-2 text-sm text-gray-300">
              {pushEnabled ? '✅ Включены' : '⚪ Выключены'}
            </span>
          </div>
        </div>
      </div>

      {/* Фильтр по городу */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <MapPin className="w-5 h-5 text-purple-400 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-bold text-white mb-1">Мой город</h3>
            <p className="text-sm text-gray-400 mb-3">
              Показывать только мероприятия в этом городе.
            </p>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Например: Казань"
              className="w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none"
            />
          </div>
        </div>
      </div>

      <button
        onClick={handleSave}
        className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-medium hover:shadow-lg transition flex items-center justify-center gap-2"
      >
        {saved ? (
          <>
            <CheckCircle2 className="w-5 h-5" />
            Сохранено
          </>
        ) : (
          'Сохранить настройки'
        )}
      </button>

      <p className="text-xs text-gray-500 text-center">
        ⚠️ Настройки пока не сохраняются на сервере — это заглушка.
      </p>
    </div>
  );
}