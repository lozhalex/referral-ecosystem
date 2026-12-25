import { useState, useEffect } from 'react';
import { apiClient } from '../api/client';
import { Download, Upload, AlertTriangle, CheckCircle2 } from 'lucide-react';

// Кнопки бэкапа модуля в стиле ExportImport: экспорт — всем админам,
// импорт — только SUPER_ADMIN, с тем же подтверждением.
export default function ModuleBackup({ type, label }: { type: 'tutor' | 'projects' | 'rentals'; label: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setIsSuperAdmin(payload.role === 'SUPER_ADMIN');
      } catch { /* ignore */ }
    }
  }, []);

  const handleExport = async () => {
    setBusy(true); setError(''); setMsg('');
    try {
      const res = await apiClient.get(`/api/admin/export/${type}`);
      if (res.data.success) {
        const data = JSON.stringify(res.data, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `export_${type}_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
        setMsg(`Бэкап ${label} скачан`);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка экспорта');
    } finally { setBusy(false); }
  };

  const handleImport = async (file: File) => {
    setBusy(true); setError(''); setMsg('');
    try {
      const text = await file.text();
      const jsonData = JSON.parse(text);
      const res = await apiClient.post(`/api/admin/import/${type}`, jsonData);
      if (res.data.success) setMsg(res.data.message);
      else setError(res.data.message || 'Ошибка импорта');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка импорта (неверный JSON?)');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg flex items-center gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {msg && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg flex items-center gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          onClick={handleExport}
          disabled={busy}
          className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-purple-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" /> {busy ? 'Загрузка...' : `Скачать бэкап ${label}`}
        </button>
        <div className="relative">
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (window.confirm(`ВНИМАНИЕ! Импорт ${label} перезапишет существующие данные. Продолжить?`)) {
                  handleImport(file);
                }
              }
              e.target.value = '';
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            disabled={!isSuperAdmin || busy}
          />
          <button
            disabled={!isSuperAdmin || busy}
            className={`w-full py-3 rounded-lg font-medium transition flex items-center justify-center gap-2 ${
              isSuperAdmin
                ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white hover:shadow-lg hover:shadow-amber-500/25'
                : 'bg-slate-800 text-gray-500 cursor-not-allowed border border-white/10'
            }`}
          >
            <Upload className="w-4 h-4" /> {busy ? 'Загрузка...' : `Загрузить бэкап ${label}`}
          </button>
        </div>
      </div>
      {!isSuperAdmin && (
        <p className="text-xs text-amber-400 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Импорт доступен только SUPER_ADMIN
        </p>
      )}
    </div>
  );
}
