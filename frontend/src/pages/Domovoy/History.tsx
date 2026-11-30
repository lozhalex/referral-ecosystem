import { useState, useEffect, useRef } from 'react';
import { apiClient } from '../../api/client';
import { PDF_FONT_BASE64 } from '../../utils/pdfFont';
import {
  CheckCircle2, Download, FileText, Lock, ChevronDown
} from 'lucide-react';

const RESOURCE_NAMES: Record<string, string> = {
  HWS: 'Холодная вода',
  GWS: 'Горячая вода',
  DRINKING_WATER: 'Питьевая вода',
  ELECTRICITY: 'Электроэнергия',
  GAS: 'Газ',
  HEAT: 'Тепло',
};
const FILTER_OPTIONS = [
  { value: 'all', label: 'Все ресурсы' },
  { value: 'HWS', label: 'Холодная вода' },
  { value: 'GWS', label: 'Горячая вода' },
  { value: 'DRINKING_WATER', label: 'Питьевая вода' },
  { value: 'ELECTRICITY', label: 'Электроэнергия' },
  { value: 'GAS', label: 'Газ' },
  { value: 'HEAT', label: 'Тепло' },
];

export default function History() {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all');
  const [copied, setCopied] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [subscriptionPaid, setSubscriptionPaid] = useState(false);
  const [rcbTariff, setRcbTariff] = useState<string>('none');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadHistory();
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

  const getLastMonthReadings = () => {
    if (history.length === 0) return [];
    const latestPeriod = history.reduce((max, h) => (h.periodKey > max ? h.periodKey : max), history[0].periodKey);
    const lastMonth = history.filter(h => h.periodKey === latestPeriod);
    return filterType === 'all' ? lastMonth : lastMonth.filter(h => h.meter.type === filterType);
  };

  const formatReadings = (item: { t1: number; t2?: number | null; t3?: number | null; meter: { tariffType: string } }) => {
    let s = String(item.t1);
    const multi = item.meter.tariffType === 'TWO_TARIFF' || item.meter.tariffType === 'THREE_TARIFF';
    if (multi) {
      if (item.t2 != null) s += `(Т2: ${item.t2}`;
      if (item.t3 != null) s += `${item.t2 != null ? ', ' : ' ('}Т3: ${item.t3}`;
      if (item.t2 != null || item.t3 != null) s += ')';
    }
    return s;
  };

  const entryDate = (item: { createdAt?: string }) =>
    item.createdAt ? new Date(item.createdAt).toLocaleDateString('ru-RU') : '—';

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

  const generatePDF = async () => {
    const { jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable/es');
    const readings = getLastMonthReadings();
    const doc = new jsPDF();
    doc.addFileToVFS('Arial.ttf', PDF_FONT_BASE64);
    doc.addFont('Arial.ttf', 'Arial', 'normal');
    doc.setFont('Arial');
    doc.setFontSize(14);
    doc.text('Показания счётчиков за последний месяц', 14, 16);
    doc.setFontSize(10);
    const filterLabel = FILTER_OPTIONS.find(o => o.value === filterType)?.label || 'Все ресурсы';
    doc.text(`Ресурс: ${filterLabel} · Сформировано: ${new Date().toLocaleDateString('ru-RU')}`, 14, 23);
    const rows = readings.map((item) => {
      const m = item.meter;
      return [entryDate(item), RESOURCE_NAMES[m.type] || m.type, m.serialNumber, formatReadings(item)];
    });
    autoTable(doc, {
      startY: 28,
      head: [['Дата ввода', 'Ресурс', '№ счётчика', 'Показания']],
      body: rows,
      styles: { font: 'Arial', fontSize: 9 },
      headStyles: { font: 'Arial', fontStyle: 'normal', fillColor: [124, 58, 237] },
    });
    doc.save(`pokazaniya_${new Date().toISOString().slice(0, 10)}.pdf`);
    apiClient.post('/api/meters/report-exported').catch(() => {});
  };

  const generateFullReportPDF = () => {
    // TODO: полный сводный отчёт за всё время (таблица + QR-код) — в разработке
    alert('Полный отчёт в PDF — в разработке. Функция будет доступна в ближайшем обновлении.');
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
                  filterType === opt.value
                    ? 'bg-neon-purple/20 text-white'
                    : 'text-slate-300 hover:bg-white/5'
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

      <div className="sticky bottom-20 pt-4 flex gap-2">
        <button
          onClick={copyForUK}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 ${
            copied
              ? 'bg-green-500/20 text-green-400 border border-green-500/30'
              : 'bg-white/10 hover:bg-white/20 text-white'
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
          onClick={isFullReportAvailable ? generateFullReportPDF : undefined}
          disabled={!isFullReportAvailable}
          title={isFullReportAvailable ? 'Скачать полный отчёт' : 'Полный отчёт доступен в тарифе СМАРТ или по абонплате'}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 ${
            isFullReportAvailable
              ? 'bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 hover:bg-neon-purple/30'
              : 'bg-white/5 text-slate-600 border border-white/10 cursor-not-allowed'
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
          onClick={subscriptionPaid ? generatePDF : undefined}
          disabled={!subscriptionPaid}
          title={subscriptionPaid ? 'Скачать PDF-отчёт' : 'PDF-отчёт доступен по абонплате (100 ₽/мес)'}
          className={`flex-1 py-3 rounded-xl font-medium transition flex items-center justify-center gap-2 ${
            subscriptionPaid
              ? 'bg-neon-purple/20 text-neon-cyan border border-neon-cyan/30 hover:bg-neon-purple/30'
              : 'bg-white/5 text-slate-600 border border-white/10 cursor-not-allowed'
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