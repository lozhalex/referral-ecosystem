import { PDF_FONT_BASE64 } from './pdfFont';

// ============================================================
// ТИПЫ
// ============================================================

export interface Reading {
  id: number;
  periodKey: string;
  t1: number;
  t2?: number | null;
  t3?: number | null;
  prevT1: number;
  prevT2?: number | null;
  prevT3?: number | null;
  createdAt: string;
  meter: {
    id: number;
    type: string;
    serialNumber: string;
    comment: string;
    tariffType: string;
  };
}

// ============================================================
// КОНСТАНТЫ
// ============================================================

export const RESOURCE_NAMES: Record<string, string> = {
  HWS: 'Холодная вода',
  GWS: 'Горячая вода',
  DRINKING_WATER: 'Питьевая вода',
  ELECTRICITY: 'Электроэнергия',
  GAS: 'Газ',
  HEAT: 'Тепло',
};

export const RESOURCE_UNITS: Record<string, string> = {
  HWS: 'м³',
  GWS: 'м³',
  DRINKING_WATER: 'м³',
  ELECTRICITY: 'кВт·ч',
  GAS: 'м³',
  HEAT: 'Гкал',
};

// ============================================================
// УТИЛИТЫ ФОРМАТИРОВАНИЯ
// ============================================================

export const formatReadings = (item: {
  t1: number;
  t2?: number | null;
  t3?: number | null;
  meter: { tariffType: string };
}): string => {
  let s = String(item.t1);
  const multi = item.meter.tariffType === 'TWO_TARIFF' || item.meter.tariffType === 'THREE_TARIFF';
  if (multi) {
    if (item.t2 != null) s += `(Т2: ${item.t2}`;
    if (item.t3 != null) s += `${item.t2 != null ? ', ' : ' ('}Т3: ${item.t3}`;
    if (item.t2 != null || item.t3 != null) s += ')';
  }
  return s;
};

export const entryDate = (item: { createdAt?: string }): string =>
  item.createdAt ? new Date(item.createdAt).toLocaleDateString('ru-RU') : '—';

// ============================================================
// PDF ДЛЯ УК (последний месяц)
// ============================================================

export const generateUkPdf = async (
  readings: Reading[],
  filterLabel: string
): Promise<void> => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable/es');

  const doc = new jsPDF();
  doc.addFileToVFS('Arial.ttf', PDF_FONT_BASE64);
  doc.addFont('Arial.ttf', 'Arial', 'normal');
  doc.setFont('Arial');

  doc.setFontSize(14);
  doc.text('Показания счётчиков за последний месяц', 14, 16);

  doc.setFontSize(10);
  doc.text(
    `Ресурс: ${filterLabel} · Сформировано: ${new Date().toLocaleDateString('ru-RU')}`,
    14,
    23
  );

  const rows = readings.map((item) => {
    const m = item.meter;
    return [
      entryDate(item),
      RESOURCE_NAMES[m.type] || m.type,
      m.serialNumber,
      formatReadings(item),
    ];
  });

  autoTable(doc, {
    startY: 28,
    head: [['Дата ввода', 'Ресурс', '№ счётчика', 'Показания']],
    body: rows,
    styles: { font: 'Arial', fontSize: 9 },
    headStyles: { font: 'Arial', fontStyle: 'normal', fillColor: [124, 58, 237] },
  });

  doc.save(`pokazaniya_${new Date().toISOString().slice(0, 10)}.pdf`);
};

// ============================================================
// ПОЛНЫЙ ОТЧЁТ (вся история + QR-код)
// ============================================================

export const generateFullReportPdf = async (
  history: Reading[],
  apartmentName: string,
  filterType: string,
  userPhone: string
): Promise<void> => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable/es');
  const QRCode = (await import('qrcode')).default;

  // Фильтрация по типу ресурса
  const filteredHistory =
    filterType === 'all'
      ? history
      : history.filter((h) => h.meter.type === filterType);

  if (filteredHistory.length === 0) {
    throw new Error('Нет данных для отчёта');
  }

  // Уникальные счётчики из истории
  const uniqueMeters = Array.from(
    new Map(filteredHistory.map((h) => [h.meter.id, h.meter])).values()
  );

  // Ориентация: ≤4 счётчиков → книжная, 5+ → альбомная
  const isLandscape = uniqueMeters.length > 4;
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.addFileToVFS('Arial.ttf', PDF_FONT_BASE64);
  doc.addFont('Arial.ttf', 'Arial', 'normal');
  doc.setFont('Arial');

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;

  // ---------- Шапка ----------
  doc.setFontSize(16);
  doc.setTextColor(0, 0, 0);
  doc.text('Бумеранг · Домовой', margin, 15);

  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`Полный отчёт по квартире "${apartmentName}"`, margin, 22);
  doc.text(`Дата формирования: ${new Date().toLocaleDateString('ru-RU')}`, margin, 28);

  // ---------- Группировка по периодам ----------
  const byPeriod: Record<string, Reading[]> = {};
  for (const r of filteredHistory) {
    if (!byPeriod[r.periodKey]) byPeriod[r.periodKey] = [];
    byPeriod[r.periodKey].push(r);
  }
  const sortedPeriods = Object.keys(byPeriod).sort();
  const reversedPeriods = [...sortedPeriods].reverse();

  // ---------- Заголовки колонок (ДВУХУРОВНЕВЫЕ) ----------
  const head = [
    ['Дата', ...uniqueMeters.map((m) => `${RESOURCE_NAMES[m.type] || m.type} (${RESOURCE_UNITS[m.type] || ''})`)],
    ['', ...uniqueMeters.map((m) => `№ ${m.serialNumber}`)],
  ];

  // ---------- Тело таблицы (ДВЕ строки на каждый период) ----------
  const body: string[][] = [];

  for (let periodIndex = 0; periodIndex < reversedPeriods.length; periodIndex++) {
    const periodKey = reversedPeriods[periodIndex];
    const periodReadings = byPeriod[periodKey];
    const prevPeriodKey = sortedPeriods[sortedPeriods.indexOf(periodKey) - 1];
    const prevReadings = prevPeriodKey ? byPeriod[prevPeriodKey] : [];

    // Строка 1: Дата + показания (светло-серый фон)
    const readingsRow: string[] = [
      periodReadings.length > 0
        ? new Date(periodReadings[0].createdAt).toLocaleDateString('ru-RU')
        : '—',
    ];

    // Строка 2: пусто + расход (белый фон)
    const consumptionRow: string[] = [''];

    for (const meter of uniqueMeters) {
      const reading = periodReadings.find((r) => r.meter.id === meter.id);
      const prevReading = prevReadings.find((r) => r.meter.id === meter.id);

      if (!reading) {
        readingsRow.push('—');
        consumptionRow.push('');
        continue;
      }

      // Показания
      let readingsText = '';
      if (meter.tariffType === 'SINGLE') {
        readingsText = `${reading.t1}`;
      } else if (meter.tariffType === 'TWO_TARIFF') {
        readingsText = `${reading.t1} / ${reading.t2 ?? 0}`;
      } else if (meter.tariffType === 'THREE_TARIFF') {
        readingsText = `${reading.t1} / ${reading.t2 ?? 0} / ${reading.t3 ?? 0}`;
      }

      readingsRow.push(readingsText);

      // Расход (пусто под первыми показаниями)
      let consumptionText = '';
      if (prevReading && periodIndex !== reversedPeriods.length - 1) {
        if (meter.tariffType === 'SINGLE') {
          const diff = reading.t1 - prevReading.t1;
          consumptionText = diff > 0 ? `${diff}` : '';
        } else if (meter.tariffType === 'TWO_TARIFF') {
          const d1 = reading.t1 - prevReading.t1;
          const d2 = (reading.t2 ?? 0) - (prevReading.t2 ?? 0);
          consumptionText = `${d1} / ${d2}`;
        } else if (meter.tariffType === 'THREE_TARIFF') {
          const d1 = reading.t1 - prevReading.t1;
          const d2 = (reading.t2 ?? 0) - (prevReading.t2 ?? 0);
          const d3 = (reading.t3 ?? 0) - (prevReading.t3 ?? 0);
          consumptionText = `${d1} / ${d2} / ${d3}`;
        }
      }

      consumptionRow.push(consumptionText);
    }

    body.push(readingsRow);
    body.push(consumptionRow);
  }

  // ---------- Таблица ----------
  autoTable(doc, {
    startY: 35,
    head,
    body,
    theme: 'plain',
    styles: {
      font: 'Arial',
      fontSize: 9,
      cellPadding: 2,
      textColor: [0, 0, 0],
      halign: 'center',
      valign: 'middle',
      lineWidth: 0,
    },
    headStyles: {
      font: 'Arial',
      fillColor: [124, 58, 237],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      // Чётные строки (показания) — светло-серый фон, жирный чёрный текст
      if (data.section === 'body' && data.row.index % 2 === 0) {
        data.cell.styles.fillColor = [240, 240, 240];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [0, 0, 0];
      }
      // Нечётные строки (расход) — белый фон, серый обычный текст
      if (data.section === 'body' && data.row.index % 2 === 1) {
        data.cell.styles.fillColor = [255, 255, 255];
        data.cell.styles.fontStyle = 'normal';
        data.cell.styles.textColor = [128, 128, 128];
      }
    },
  });

  // ---------- QR-код ----------
  const referralLink = `${window.location.origin}/register?ref=${encodeURIComponent(userPhone)}&from=domovoy`;
  const qrDataUrl = await QRCode.toDataURL(referralLink, {
  width: 400,
  margin: 4,
  errorCorrectionLevel: 'H',
  color: { dark: '#000000', light: '#ffffff' },
});

  const qrSize = 40;
  const qrX = pageWidth - margin - qrSize;
  const qrY = pageHeight - margin - qrSize - 15;

  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

  doc.setFontSize(16);
doc.setTextColor(0, 0, 0);
const textY = qrY + qrSize / 2;
doc.text('Хочешь такой же отчёт?', margin, textY - 4);
doc.text('Присоединяйся к Бумеранг!', margin, textY + 6);

  // ---------- Сохранение ----------
  doc.save(`full-report-${apartmentName}-${new Date().toISOString().slice(0, 10)}.pdf`);
};