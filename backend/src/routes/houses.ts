// 🆕 24.docx: Сбор показаний для дома.
// Приватность: связь «квартира ↔ жилец» только через серийный номер счётчика,
// телефоны и ФИО жильцов представителю не отдаются.
import { Router, Response } from 'express';
import path from 'path';
import os from 'os';
import fs from 'fs';
import * as XLSX from 'xlsx';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';

const router = Router();
const prisma = new PrismaClient();
router.use(authenticateToken);

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const REMIND_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_APARTMENTS = 2000;

function currentPeriodKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Номера квартир: массив или строка «42, 43, 44» (парсинг на бэке по ТЗ)
function parseApartmentNumbers(input: unknown): string[] {
  const raw: string[] = [];
  if (Array.isArray(input)) {
    for (const v of input) raw.push(...String(v).split(','));
  } else if (typeof input === 'string') {
    raw.push(...input.split(','));
  }
  const cleaned = raw.map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= 20);
  return [...new Set(cleaned)].slice(0, MAX_APARTMENTS);
}

function declaredApartments(house: { apartmentNumbers: string }): string[] {
  try {
    const arr = JSON.parse(house.apartmentNumbers);
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

function sortApartments(numbers: string[]): string[] {
  return [...numbers].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
}

async function getApprovedRepresentative(userId: number, houseId: number) {
  return prisma.houseRepresentative.findFirst({
    where: { userId, houseId, status: 'approved' },
    include: { house: true },
  });
}

interface MeterRow {
  id: number;
  type: string;
  serialNumber: string;
  apartment: { cityId: number | null; userId: number };
}

// Серийник может встречаться в разных городах — выбираем счётчик города дома
function pickMeterBySerial(meters: MeterRow[], serial: string, cityId: number): MeterRow | undefined {
  const candidates = meters.filter((m) => m.serialNumber === serial);
  return candidates.find((m) => m.apartment.cityId === cityId) || candidates[0];
}

async function collectHouseData(houseId: number, cityId: number, periodKey: string) {
  const links = await prisma.houseApartmentLink.findMany({ where: { houseId }, orderBy: { id: 'asc' } });
  const serials = links.map((l) => l.meterSerialNumber);
  const meters = serials.length
    ? await prisma.meter.findMany({
        where: { serialNumber: { in: serials }, isActive: true },
        include: { apartment: { select: { cityId: true, userId: true } } },
      })
    : [];
  const meterBySerial = new Map<string, MeterRow>();
  for (const serial of serials) {
    const m = pickMeterBySerial(meters, serial, cityId);
    if (m) meterBySerial.set(serial, m);
  }
  const meterIds = [...meterBySerial.values()].map((m) => m.id);
  const readings = meterIds.length
    ? await prisma.meterReading.findMany({ where: { meterId: { in: meterIds }, periodKey } })
    : [];
  const readingByMeterId = new Map(readings.map((r) => [r.meterId, r]));
  return { links, meterBySerial, readingByMeterId };
}

// 3.1. POST / — создать дом (заявка на модерацию)
router.post('/', async (req: any, res: Response) => {
  try {
    const { address, cityId, managementCompany, apartmentNumbers } = req.body;
    if (!address || String(address).trim() === '') {
      return res.status(400).json({ success: false, message: 'Укажите адрес дома' });
    }
    const city = await prisma.city.findFirst({ where: { id: Number(cityId), isActive: true } });
    if (!city) return res.status(400).json({ success: false, message: 'Город не найден' });
    const numbers = parseApartmentNumbers(apartmentNumbers);
    if (numbers.length === 0) {
      return res.status(400).json({ success: false, message: 'Укажите хотя бы один номер квартиры' });
    }

    const existingApproved = await prisma.houseRepresentative.findFirst({
      where: { userId: req.user.userId, status: 'approved' },
    });
    if (existingApproved) {
      return res.status(400).json({ success: false, message: 'Вы уже являетесь представителем другого дома' });
    }
    const existingPending = await prisma.houseRepresentative.findFirst({
      where: { userId: req.user.userId, status: 'pending' },
    });
    if (existingPending) {
      return res.status(400).json({ success: false, message: 'Ваша заявка уже на рассмотрении' });
    }

    const house = await prisma.house.create({
      data: {
        address: String(address).trim().slice(0, 200),
        cityId: city.id,
        managementCompany: managementCompany ? String(managementCompany).trim().slice(0, 200) : null,
        apartmentNumbers: JSON.stringify(numbers),
        status: 'pending',
        representatives: { create: { userId: req.user.userId, status: 'pending' } },
      },
    });
    res.json({ success: true, houseId: house.id });
  } catch (err) {
    console.error('House create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.2. GET /my-role — роль пользователя (для вкладки «Мой дом»)
router.get('/my-role', async (req: any, res: Response) => {
  try {
    const approved = await prisma.houseRepresentative.findFirst({
      where: { userId: req.user.userId, status: 'approved' },
      include: { house: true },
    });
    if (approved) {
      return res.json({
        success: true,
        isRepresentative: true,
        houseId: approved.houseId,
        house: {
          id: approved.house.id,
          address: approved.house.address,
          status: approved.house.status,
          managementCompany: approved.house.managementCompany,
          accountantEmail: approved.house.accountantEmail,
        },
      });
    }
    // Не представитель: отдаём статус последней заявки (pending/rejected), чтобы показать экран ожидания
    const lastApplication = await prisma.houseRepresentative.findFirst({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
      include: { house: { select: { id: true, address: true, status: true } } },
    });
    res.json({
      success: true,
      isRepresentative: false,
      application: lastApplication
        ? { houseId: lastApplication.houseId, address: lastApplication.house.address, status: lastApplication.status, reason: lastApplication.reason }
        : null,
    });
  } catch (err) {
    console.error('House my-role error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id — редактирование шапки дома (УК, email бухгалтера) представителем
router.put('/:id', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Только представитель одобренного дома может редактировать данные' });
    }
    const { managementCompany, accountantEmail } = req.body;
    const data: any = {};
    if (managementCompany !== undefined) data.managementCompany = managementCompany ? String(managementCompany).trim().slice(0, 200) : null;
    if (accountantEmail !== undefined) {
      const email = accountantEmail ? String(accountantEmail).trim() : '';
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, message: 'Некорректный email бухгалтера' });
      }
      data.accountantEmail = email || null;
    }
    await prisma.house.update({ where: { id: houseId }, data });
    res.json({ success: true });
  } catch (err) {
    console.error('House update error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.3. POST /:id/link-meter — привязка счётчика к квартире по серийнику
router.post('/:id/link-meter', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Только представитель одобренного дома может привязывать счётчики' });
    }
    const house = rep.house;
    const { apartmentNumber, meterSerialNumber, accountNumber } = req.body;
    const aptNumber = String(apartmentNumber || '').trim();
    const serial = String(meterSerialNumber || '').trim();
    if (!aptNumber || !serial) {
      return res.status(400).json({ success: false, message: 'Укажите номер квартиры и серийный номер счётчика' });
    }
    if (!declaredApartments(house).includes(aptNumber)) {
      return res.status(400).json({ success: false, message: 'Квартира с таким номером не заявлена в этом доме' });
    }

    const meters = await prisma.meter.findMany({
      where: { serialNumber: serial, isActive: true },
      include: { apartment: { select: { cityId: true, userId: true } } },
    });
    if (meters.length === 0) {
      return res.status(404).json({ success: false, message: 'Счётчик с таким серийным номером не найден. Попросите жильца добавить счётчик в Домовом.' });
    }
    // Уникальность серийника в пределах города дома
    const sameCity = meters.filter((m) => m.apartment.cityId === house.cityId);
    if (sameCity.length > 1) {
      return res.status(400).json({ success: false, message: 'Серийный номер не уникален в пределах города — привязка невозможна' });
    }

    const existingLink = await prisma.houseApartmentLink.findFirst({ where: { meterSerialNumber: serial } });
    if (existingLink) {
      return res.status(400).json({
        success: false,
        message: existingLink.houseId === houseId
          ? 'Этот счётчик уже привязан к данному дому'
          : 'Этот счётчик уже привязан к другому дому',
      });
    }

    await prisma.houseApartmentLink.create({
      data: {
        houseId,
        apartmentNumber: aptNumber,
        meterSerialNumber: serial,
        accountNumber: accountNumber ? String(accountNumber).trim().slice(0, 50) : null,
      },
    });
    res.json({ success: true });
  } catch (err) {
    console.error('House link-meter error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.4. POST /:id/unlink-meter — отвязка счётчика (только админ)
router.post('/:id/unlink-meter', requireAdmin, async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const serial = String(req.body.meterSerialNumber || '').trim();
    if (!serial) return res.status(400).json({ success: false, message: 'Укажите серийный номер счётчика' });
    const deleted = await prisma.houseApartmentLink.deleteMany({ where: { houseId, meterSerialNumber: serial } });
    if (deleted.count === 0) {
      return res.status(404).json({ success: false, message: 'Привязка не найдена' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('House unlink-meter error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.5. GET /:id/readings?period=YYYY-MM — показания по дому для представителя
router.get('/:id/readings', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Доступно только представителю дома' });
    }
    const house = rep.house;
    const period = String(req.query.period || currentPeriodKey());
    if (!PERIOD_RE.test(period)) {
      return res.status(400).json({ success: false, message: 'Неверный период. Формат: YYYY-MM' });
    }

    const { links, meterBySerial, readingByMeterId } = await collectHouseData(houseId, house.cityId, period);
    const numbers = sortApartments([...new Set([...declaredApartments(house), ...links.map((l) => l.apartmentNumber)])]);

    const apartments = numbers.map((number) => {
      const aptLinks = links.filter((l) => l.apartmentNumber === number);
      const meters = aptLinks.map((l) => {
        const meter = meterBySerial.get(l.meterSerialNumber);
        const reading = meter ? readingByMeterId.get(meter.id) : undefined;
        return {
          serialNumber: l.meterSerialNumber,
          type: meter?.type ?? null,
          reading: reading ? reading.t1 : null,
          submitted: !!reading,
          submittedAt: reading ? reading.createdAt.toISOString() : null,
        };
      });
      return {
        number,
        accountNumber: aptLinks.find((l) => l.accountNumber)?.accountNumber ?? null,
        meters,
      };
    });

    res.json({ success: true, houseId, address: house.address, period, apartments });
  } catch (err) {
    console.error('House readings error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.6. POST /:id/report — Excel-отчёт для бухгалтера ТСЖ
router.post('/:id/report', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Доступно только представителю дома' });
    }
    const house = rep.house;
    const { period, format } = req.body;
    const periodKey = String(period || currentPeriodKey());
    if (!PERIOD_RE.test(periodKey)) {
      return res.status(400).json({ success: false, message: 'Неверный период. Формат: YYYY-MM' });
    }
    if (format && format !== 'xlsx') {
      return res.status(400).json({ success: false, message: 'Поддерживается только формат xlsx' });
    }

    const { links, meterBySerial, readingByMeterId } = await collectHouseData(houseId, house.cityId, periodKey);
    const numbers = sortApartments([...new Set([...declaredApartments(house), ...links.map((l) => l.apartmentNumber)])]);

    const REPORT_COLUMNS: { title: string; types: string[] }[] = [
      { title: 'ХВС', types: ['HWS'] },
      { title: 'ГВС', types: ['GWS'] },
      { title: 'Электроэнергия', types: ['ELECTRICITY'] },
      { title: 'Газ', types: ['GAS'] },
      { title: 'Тепло', types: ['HEAT'] },
    ];

    const rows: (string | number)[][] = [
      [`Дом: ${house.address}`],
      [`Период: ${periodKey}`],
      [],
      ['№ квартиры', 'Лицевой счёт', ...REPORT_COLUMNS.map((c) => c.title)],
    ];
    for (const number of numbers) {
      const aptLinks = links.filter((l) => l.apartmentNumber === number);
      const accountNumber = aptLinks.find((l) => l.accountNumber)?.accountNumber ?? '—';
      const values = REPORT_COLUMNS.map((col) => {
        let sum: number | null = null;
        for (const l of aptLinks) {
          const meter = meterBySerial.get(l.meterSerialNumber);
          if (!meter || !col.types.includes(meter.type)) continue;
          const reading = readingByMeterId.get(meter.id);
          if (reading) sum = (sum ?? 0) + reading.t1;
        }
        return sum ?? '—';
      });
      rows.push([number, accountNumber, ...values]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, { wch: 18 }, ...REPORT_COLUMNS.map(() => ({ wch: 16 }))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Показания');
    const filePath = path.join(os.tmpdir(), `house-report-${houseId}-${periodKey}-${Date.now()}.xlsx`);
    XLSX.writeFile(wb, filePath);
    res.download(filePath, `pokazaniya-dom-${houseId}-${periodKey}.xlsx`, () => {
      fs.unlink(filePath, () => {});
    });
  } catch (err) {
    console.error('House report error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.7. POST /:id/remind — push-напоминание жильцам, кто не сдал (1 раз в день на дом)
router.post('/:id/remind', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Доступно только представителю дома' });
    }
    const house = rep.house;
    const periodKey = String(req.body.period || currentPeriodKey());
    if (!PERIOD_RE.test(periodKey)) {
      return res.status(400).json({ success: false, message: 'Неверный период. Формат: YYYY-MM' });
    }
    if (house.lastRemindAt && Date.now() - house.lastRemindAt.getTime() < REMIND_COOLDOWN_MS) {
      return res.status(429).json({ success: false, message: 'Напоминание уже отправлялось сегодня. Повторите завтра.' });
    }

    const { links, meterBySerial, readingByMeterId } = await collectHouseData(houseId, house.cityId, periodKey);
    const notSubmittedMeters = links
      .map((l) => meterBySerial.get(l.meterSerialNumber))
      .filter((m): m is MeterRow => !!m && !readingByMeterId.has(m.id));
    const ownerIds = [...new Set(notSubmittedMeters.map((m) => m.apartment.userId))];

    for (const userId of ownerIds) {
      await sendPushToUser(
        userId,
        '🏠 Главный по дому напоминает',
        `Вы не сдали показания за ${periodKey}. Откройте Домовой → Счётчики.`
      );
    }
    if (ownerIds.length > 0) {
      await prisma.house.update({ where: { id: houseId }, data: { lastRemindAt: new Date() } });
    }
    res.json({ success: true, sentCount: ownerIds.length, totalNotSubmitted: notSubmittedMeters.length });
  } catch (err) {
    console.error('House remind error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 3.8. GET /:id/apartments — список квартир дома
router.get('/:id/apartments', async (req: any, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const rep = await getApprovedRepresentative(req.user.userId, houseId);
    if (!rep || rep.house.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Доступно только представителю дома' });
    }
    const links = await prisma.houseApartmentLink.findMany({ where: { houseId }, select: { apartmentNumber: true } });
    const numbers = sortApartments([...new Set([...declaredApartments(rep.house), ...links.map((l) => l.apartmentNumber)])]);
    res.json({ success: true, houseId, apartments: numbers });
  } catch (err) {
    console.error('House apartments error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;