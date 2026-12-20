import { useState, useEffect, useRef } from 'react';
import { apiClient } from '../../api/client';
import {
  generateUkPdf,
  generateFullReportPdf,
  RESOURCE_NAMES,
  formatReadings,
  entryDate,
  type Reading,
} from '../../utils/domovoyPdf';
import {
  CheckCircle2, Download, FileText, Lock, ChevronDown
} from 'lucide-react';

const FILTER_OPTIONS = [
  { value: 'all', label: 'Все ресурсы' },
  { value: 'HWS', label: 'Холодная вода' },
  { value: 'GWS', label: 'Горячая вода' },
  { value: 'DRINKING_WATER', label: 'Питьевая вода' },
  { value: 'ELECTRICITY', label: 'Электроэнергия' },
  { value: 'GAS', label: 'Газ' },
  { value: 'HEAT', label: 'Тепло' },
];

interface Apartment {
  id: number;
  comment: string;
}

export default function History() {
  const [history, setHistory] = useState<Reading[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all');
  const [copied, setCopied] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [subscriptionPaid, setSubscriptionPaid] = useState(false);
  const [rcbTariff, setRcbTariff] = useState<string>('none');
  const [apartments, setApartments] = useState<Apartment[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadHistory();
    loadApartments();
    apiClient.get('/api/auth/me').then(res => {
      if (res.data.success) {
        setSubscriptionPaid(!!res.data.user.subscriptionPaid);
        setRcbTariff(res.data.user.rcbTariff || 'none');
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadHistory = async () => {
    try {
      const res = await apiClient.get('/api/meters/history');
      if (res.data.success) {
        setHistory(res.data.readings);
      }
    } catch (err) {
      console.error('Ошибка загрузки истории:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadApartments = async () => {
    try {
      const res = await apiClient.get('/api/apartments');
      if (res.data.success) {
        setApartments(res.data.apartments);
      }
    } catch (err) {
      console.error('Ошибка загрузки квартир:', err);
    }
  };

  const getLastMonthReadings = () => {
    if (history.length === 0) return [];
    const latestPeriod = history.reduce(
      (max, h) => (h.periodKey > max ? h.periodKey : max),
      history[0].periodKey
    );
    const lastMonth = history.filter(h => h.periodKey === latestPeriod);
    return filterType === 'all' ? lastMonth : lastMonth.filter(h => h.meter.type === filterType);
  };

  const copyForUK = () => {
    const readings = getLastMonthReadings();
    const lines: string[] = [];
    readings.forEach((item) => {
      const m = item.meter;
      lines.push(`Дата ввода: ${entryDate(item)}`);
      lines.push(`Ресурс: ${RESOURCE_NAMES[m.type] || m.type}`);
      lines.push(`Номер счетчика: ${m.serialNumber}`);
      lines.push(`Показания: ${formatReadings(item)}`);
      lines.push('');
    });
    navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    apiClient.post('/api/meters/report-exported').catch(() => {});
  };

  const handleGenerateUkPdf = async () => {
    try {
      const readings = getLastMonthReadings();
      const filterLabel = FILTER_OPTIONS.find(o => o.value === filterType)?.label || 'Все ресурсы';
      await generateUkPdf(readings, filterLabel);
      apiClient.post('/api/meters/report-exported').catch(() => {});
    } catch (err) {
      console.error('PDF error:', err);
      alert('Ошибка генерации PDF');
    }
  };

  const handleGenerateFullReport = async () => {
    try {
      const userPhone = (() => {
        try {
          const user = JSON.parse(localStorage.getItem('user') || '{}');
          return user.phone || '';
        } catch {
          return '';
        }
      })();
      // TODO: добавить переключатель квартир (сейчас берётся первая)
      const apartmentName = apartments.length > 0 ? apartments[0].comment : 'Квартира';
      await generateFullReportPdf(history, apartmentName, filterType, userPhone);
      apiClient.post('/api/meters/report-exported').catch(() => {});
    } catch (err: any) {
      console.error('Full report error:', err);
      alert(err.message || 'Ошибка генерации отчёта');
    }
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  const filteredHistory = filterType === 'all'
    ? history
    : history.filter(h => h.meter.type === filterType);

  const currentFilterLabel = FILTER_OPTIONS.find(o => o.value === filterType)?.label || 'Все ресурсы';
  const isFullReportAvailable = subscriptionPaid || rcbTariff === 'smart';

  return (
    <div className="space-y-4 pb-20">
      <div className="sticky top-0 bg-dark-900/95 backdrop-blur-md z-10 py-2" ref={dropdownRef}>
        <button
          onClick={() => setDropdownOpen(!dropdownOpen)}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white text-left flex items-center justify-between hover:bg-white/10 transition"
        >
          <span>{currentFilterLabel}</span>
          <ChevronDown className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
        </button>
        {dropdownOpen && (
          <div className="absolute left-4 right-4 mt-1 bg-dark-900 border border-white/10 rounded-lg shadow-2xl overflow-hidden z-20">
            {FILTER_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => {
                  setFilterType(opt.value);
                  setDropdownOpen(false);
                }}
                className={`w-full px-4 py-3 text-left flex items-center justify-between transition ${
                  filterType === opt.value ? 'bg-neon-purple/20 text-white' : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <span>{opt.label}</span>
                {filterType === opt.value && <span className="text-neon-cyan">●</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {filteredHistory.length === 0 ? (
        <div className="text-center text-slate-500 py-10">История пока пуста</div>
      ) : (
        filteredHistory.map((item: any, idx: number) => (
          <div key={idx} className="glass rounded-xl p-4 border border-white/5">
            <div className="text-sm text-slate-400 mb-2">{item.periodKey}</div>
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <div className="font-medium text-white">{item.meter.comment}</div>
                <div className="text-xs text-slate-500">{RESOURCE_NAMES[item.meter.type]} · №{item.meter.serialNumber}</div>
              </div>
              <div className="text-right">
                <div className="text-neon-cyan font-mono text-lg">{item.t1}</div>
                <div className="text-xs text-slate-500">
                  было {item.prevT1} → расход {(item.t1 - item.prevT1).toFixed(1)}
                </div>
              </div>
            </div>
          </div>
        ))
      )}

      <div className="sticky bottom-20 pt-4 pb-2 flex gap-2 bg-dark-900/95 backdrop-blur-md">
        <button
          onClick={copyForUK}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 border ${
            copied
              ? 'bg-green-600 text-white border-green-400/50'
              : 'bg-slate-700 hover:bg-slate-600 text-white border-white/10'
          }`}
        >
          {copied ? (
            <>
              <CheckCircle2 className="w-5 h-5" />
              Скопировано!
            </>
          ) : (
            <>
              <Download className="w-5 h-5" />
              Скопировать для УК
            </>
          )}
        </button>
        <button
          onClick={isFullReportAvailable ? handleGenerateFullReport : undefined}
          disabled={!isFullReportAvailable}
          title={isFullReportAvailable ? 'Скачать полный отчёт' : 'Полный отчёт доступен в тарифе СМАРТ или по абонплате'}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 border ${
            isFullReportAvailable
              ? 'bg-neon-purple text-white border-purple-400/40 hover:bg-purple-500'
              : 'bg-slate-800 text-slate-500 border-white/10 cursor-not-allowed'
          }`}
        >
          {isFullReportAvailable ? (
            <>
              <FileText className="w-5 h-5" />
              Полный отчёт в PDF
            </>
          ) : (
            <>
              <Lock className="w-5 h-5" />
              Полный отчёт в PDF
            </>
          )}
        </button>
        <button
          onClick={subscriptionPaid ? handleGenerateUkPdf : undefined}
          disabled={!subscriptionPaid}
          title={subscriptionPaid ? 'Скачать PDF-отчёт' : 'PDF-отчёт доступен по абонплате (100 ₽/мес)'}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 border ${
            subscriptionPaid
              ? 'bg-neon-purple text-white border-purple-400/40 hover:bg-purple-500'
              : 'bg-slate-800 text-slate-500 border-white/10 cursor-not-allowed'
          }`}
        >
          {subscriptionPaid ? (
            <>
              <FileText className="w-5 h-5" />
              PDF для УК
            </>
          ) : (
            <>
              <Lock className="w-5 h-5" />
              PDF для УК
            </>
          )}
        </button>
      </div>
    </div>
  );
}