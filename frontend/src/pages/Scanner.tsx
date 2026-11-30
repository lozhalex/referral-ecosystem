import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Camera, Ticket, ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';

interface ScanResult {
  success: boolean;
  allowed: boolean;
  eventTitle?: string;
  userName?: string;
  message?: string;
}

export default function Scanner() {
  const navigate = useNavigate();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState('');

  const handleStartScan = () => {
    setScanning(true);
    setResult(null);
    setError('');
    // TODO: интеграция с камерой
    setTimeout(() => {
      setScanning(false);
      setError('Сканер камеры будет доступен после настройки HTTPS');
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-400 hover:text-white mb-8 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад
        </button>

        <h1 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
          <Camera className="w-6 h-6 text-cyan-400" />
          Сканер
        </h1>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-6 flex items-center gap-2">
            <XCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {result && (
          <div className={`border rounded-xl p-6 mb-6 ${result.allowed ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
            <div className="flex items-center gap-3 mb-3">
              {result.allowed ? <CheckCircle2 className="w-6 h-6 text-green-400" /> : <XCircle className="w-6 h-6 text-red-400" />}
              <h3 className="text-lg font-bold text-white">{result.allowed ? 'Доступ разрешён' : 'Доступ запрещён'}</h3>
            </div>
            {result.eventTitle && <p className="text-sm text-gray-300"><Ticket className="w-4 h-4 inline mr-1" />Мероприятие: {result.eventTitle}</p>}
            {result.userName && <p className="text-sm text-gray-300 mt-1">Участник: {result.userName}</p>}
            {result.message && <p className="text-sm text-gray-400 mt-2">{result.message}</p>}
          </div>
        )}

        <div className="text-center">
          <button
            onClick={handleStartScan}
            disabled={scanning}
            className="w-full py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-lg hover:shadow-purple-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Camera className="w-5 h-5" />
            {scanning ? 'Сканирование...' : 'Запустить камеру'}
          </button>
        </div>
      </div>
    </div>
  );
}
