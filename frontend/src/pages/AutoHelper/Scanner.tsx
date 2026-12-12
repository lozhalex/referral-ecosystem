import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import QrScanner from '../../components/QrScanner';
import { validateServiceQR, recordViaServiceQR } from '../../api/auto';
import {
  ArrowLeft, Car, User, Wrench, CheckCircle2, XCircle,
  AlertTriangle, FileText, Clock
} from 'lucide-react';

interface CarInfo {
  id: number;
  marka: string;
  model: string;
  year: string;
  gosnomer: string;
  mileage: number;
}

interface ClientInfo {
  id: number;
  phone: string;
}

interface ServiceRecord {
  id: number;
  date: string;
  mileage: number;
  category: string;
  work: string;
  cost: number;
  comment: string;
  source: string;
  author?: { phone: string };
}

interface QRValidationResult {
  success: boolean;
  car?: CarInfo;
  client?: ClientInfo;
  recentRecords?: ServiceRecord[];
  qrId?: number;
  message?: string;
}

export default function AutoScanner() {
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(null);
  const [car, setCar] = useState<CarInfo | null>(null);
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [recentRecords, setRecentRecords] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    category: '',
    work: '',
    cost: '',
    comment: ''
  });

  const handleScan = async (code: string) => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await validateServiceQR(code);
      if (res.success) {
        setToken(code);
        setCar(res.car);
        setClient(res.client);
        setRecentRecords(res.recentRecords || []);
        setSuccess('✅ QR-код принят. Доступ к журналу открыт.');
      } else {
        setError(res.message || 'QR-код недействителен или истёк');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка проверки QR-кода');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await recordViaServiceQR(token, formData);
      if (res.success) {
        setSuccess('✅ Запись добавлена в журнал клиента');
        setShowForm(false);
        setFormData({
          date: new Date().toISOString().split('T')[0],
          category: '',
          work: '',
          cost: '',
          comment: ''
        });
      } else {
        setError(res.message || 'Ошибка сохранения записи');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка сохранения записи');
    } finally {
      setLoading(false);
    }
  };

  const handleCloseAccess = () => {
    setToken(null);
    setCar(null);
    setClient(null);
    setRecentRecords([]);
    setShowForm(false);
    setError('');
    setSuccess('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate('/auto/profile')}
          className="flex items-center gap-2 text-gray-400 hover:text-white mb-8 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад в профиль
        </button>

        <h1 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
          <Wrench className="w-6 h-6 text-cyan-400" />
          Сканер мастера СТО
        </h1>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex items-start gap-2">
            <XCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg mb-6 flex items-start gap-2">
            <CheckCircle2 className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Если QR ещё не отсканирован — показываем сканер */}
        {!token ? (
          <QrScanner
            onScan={handleScan}
            title="Сканирование QR-кода клиента"
            description="Наведите камеру на QR-код, который показывает клиент на СТО"
          />
        ) : (
          /* Если QR отсканирован — показываем данные авто и форму */
          <div className="space-y-6">
            {/* Данные авто */}
            <div className="bg-slate-900 border border-white/10 rounded-xl p-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Car className="w-5 h-5 text-cyan-400" />
                Автомобиль
              </h3>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-400">Марка:</span>
                  <span className="text-white ml-2">{car?.marka}</span>
                </div>
                <div>
                  <span className="text-gray-400">Модель:</span>
                  <span className="text-white ml-2">{car?.model}</span>
                </div>
                <div>
                  <span className="text-gray-400">Год:</span>
                  <span className="text-white ml-2">{car?.year}</span>
                </div>
                <div>
                  <span className="text-gray-400">Номер:</span>
                  <span className="text-white ml-2">{car?.gosnomer}</span>
                </div>
                <div>
                  <span className="text-gray-400">Пробег:</span>
                  <span className="text-cyan-400 ml-2 font-bold">{car?.mileage?.toLocaleString('ru-RU')} км</span>
                </div>
              </div>
            </div>

            {/* Данные клиента */}
            <div className="bg-slate-900 border border-white/10 rounded-xl p-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <User className="w-5 h-5 text-purple-400" />
                Клиент
              </h3>
              <p className="text-gray-300">{client?.phone}</p>
            </div>

            {/* Последние записи */}
            {recentRecords.length > 0 && (
              <div className="bg-slate-900 border border-white/10 rounded-xl p-6">
                <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-cyan-400" />
                  Последние записи в журнале
                </h3>
                <div className="space-y-3">
                  {recentRecords.map(rec => (
                    <div key={rec.id} className="bg-slate-800/50 border border-white/10 rounded-lg p-3">
                      <div className="flex justify-between items-start">
                        <span className="text-sm text-white font-medium">{rec.work}</span>
                        <span className="text-xs text-gray-400">{new Date(rec.date).toLocaleDateString('ru-RU')}</span>
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        {rec.mileage?.toLocaleString('ru-RU')} км
                        {rec.cost > 0 && ` • ${rec.cost} ₽`}
                        {rec.source === 'service_master' && (
                          <span className="text-purple-400 ml-2">(мастер)</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Форма добавления записи */}
            {!showForm ? (
              <button
                onClick={() => setShowForm(true)}
                className="w-full py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold hover:shadow-lg transition flex items-center justify-center gap-2"
              >
                <Wrench className="w-5 h-5" />
                Добавить запись в журнал
              </button>
            ) : (
              <form onSubmit={handleSubmitRecord} className="bg-slate-900 border border-white/10 rounded-xl p-6 space-y-4">
                <h3 className="text-lg font-bold text-white mb-4">Новая запись</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Дата</label>
                    <input
                      type="date"
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Категория</label>
                    <input
                      type="text"
                      required
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      placeholder="Напр. oil, brake_pads"
                      className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-1">Выполненные работы</label>
                  <textarea
                    required
                    rows={2}
                    value={formData.work}
                    onChange={(e) => setFormData({ ...formData, work: e.target.value })}
                    placeholder="Например: Замена масла и фильтра"
                    className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Стоимость (₽)</label>
                    <input
                      type="number"
                      value={formData.cost}
                      onChange={(e) => setFormData({ ...formData, cost: e.target.value })}
                      placeholder="0"
                      className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Комментарий</label>
                    <input
                      type="text"
                      value={formData.comment}
                      onChange={(e) => setFormData({ ...formData, comment: e.target.value })}
                      placeholder="Необязательно"
                      className="w-full px-4 py-2 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none"
                    />
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="flex-1 py-3 bg-slate-800 text-gray-300 rounded-lg hover:bg-slate-700 transition border border-white/10"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-semibold hover:shadow-lg transition disabled:opacity-50"
                  >
                    {loading ? 'Сохранение...' : 'Сохранить запись'}
                  </button>
                </div>
              </form>
            )}

            {/* Закрыть доступ */}
            <button
              onClick={handleCloseAccess}
              className="w-full py-3 bg-red-500/20 text-red-400 border border-red-500/30 rounded-lg font-medium hover:bg-red-500/30 transition flex items-center justify-center gap-2"
            >
              <AlertTriangle className="w-4 h-4" />
              Закрыть доступ
            </button>
          </div>
        )}
      </div>
    </div>
  );
}