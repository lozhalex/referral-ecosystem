import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X, AlertCircle } from 'lucide-react';

interface QrScannerProps {
  onScan: (code: string) => void;
  onClose?: () => void;
  title?: string;
  description?: string;
}

export default function QrScanner({
  onScan,
  onClose,
  title = 'Сканирование QR-кода',
  description = 'Наведите камеру на QR-код'
}: QrScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current.clear();
      }
    };
  }, []);

  const startScanning = async () => {
    setError('');
    try {
      if (!containerRef.current) return;
      
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          // Успешное сканирование
          scanner.stop().catch(() => {});
          scanner.clear();
          setIsScanning(false);
          onScan(decodedText);
        },
        (errorMessage) => {
          // Ошибка распознавания — игнорируем (это нормально при каждом кадре)
        }
      );
      setIsScanning(true);
    } catch (err: any) {
      console.error('Camera error:', err);
      setError('Не удалось получить доступ к камере. Проверьте разрешения браузера или используйте ручной ввод.');
      setIsScanning(false);
    }
  };

  const stopScanning = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setIsScanning(false);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      onScan(manualCode.trim());
      setManualCode('');
    }
  };

  return (
    <div className="bg-slate-900 border border-white/10 rounded-xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Camera className="w-5 h-5 text-cyan-400" />
          {title}
        </h3>
        {onClose && (
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <p className="text-sm text-gray-400">{description}</p>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      {/* Область камеры */}
      <div
        ref={containerRef}
        id="qr-reader"
        className="w-full bg-slate-800/50 border border-white/10 rounded-lg overflow-hidden"
        style={{ minHeight: isScanning ? '300px' : '0' }}
      />

      {/* Кнопки управления */}
      <div className="flex gap-3">
        {!isScanning ? (
          <button
            onClick={startScanning}
            className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-purple-500/25 transition flex items-center justify-center gap-2"
          >
            <Camera className="w-5 h-5" />
            Запустить камеру
          </button>
        ) : (
          <button
            onClick={stopScanning}
            className="flex-1 py-3 bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg font-medium hover:bg-red-500/30 transition flex items-center justify-center gap-2"
          >
            <X className="w-5 h-5" />
            Остановить
          </button>
        )}
        <button
          onClick={() => setShowManual(!showManual)}
          className="px-4 py-3 bg-white/5 text-gray-300 border border-white/10 rounded-lg hover:bg-white/10 transition text-sm"
        >
          {showManual ? 'Скрыть ввод' : 'Ручной ввод'}
        </button>
      </div>

      {/* Ручной ввод */}
      {showManual && (
        <form onSubmit={handleManualSubmit} className="space-y-3 pt-3 border-t border-white/10">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">
              Введите код вручную
            </label>
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Токен или QR-код"
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 outline-none font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Отправить код
          </button>
        </form>
      )}
    </div>
  );
}