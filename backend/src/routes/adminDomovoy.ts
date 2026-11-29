import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken);
router.use(requireAdmin);

const VERIFICATION_WINDOW_DAYS = 60;
const VALID_TYPES = ['HWS', 'GWS', 'DRINKING_WATER', 'ELECTRICITY', 'GAS', 'HEAT'];
const VALID_TARIFFS = ['SINGLE', 'TWO_TARIFF', 'THREE_TARIFF'];

const ZHKH_ACHIEVEMENTS = [
  { code: 'FIRST_METER', title: 'Первый счетчик', description: 'Добавлен первый счетчик', icon: '🥉' },
  { code: 'FIRST_READING', title: 'Первые показания', description: 'Внесены первые показания', icon: '📝' },
  { code: 'RESPONSIBLE_3', title: 'Ответственный', description: 'Показания 3 месяца подряд', icon: '🔥' },
  { code: 'REPORT_EXPORTED', title: 'Аналитик', description: 'Выгружен отчет для УК', icon: '📊' },
];

const currentPeriodKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const validJustification = (j: unknown): j is string => typeof j === 'string' && j.trim().length >= 10;
const JUSTIFICATION_ERROR = 'Обоснование обязательно для лога (минимум 10 символов)';

async function writeLog(adminId: number, action: string, entityType: string, entityId: number, targetUserId: number | null, oldData: unknown, newData: unknown, justification: string) {
  await prisma.domovoyAuditLog.create({
    data: {
      adminId, action, entityType, entityId, targetUserId,
      oldData: JSON.stringify(oldData ?? null),
      newData: JSON.stringify(newData ?? null),
      justification: justification.trim(),
    },
  });
}

// GET /overview — статистика модуля
router.get('/overview', async (_req: Request, res: Response) => {
  try {
    const periodKey = currentPeriodKey();
    const windowEnd = new Date(Date.now() + VERIFICATION_WINDOW_DAYS * 86400000);
    const [apartments, meters, readings, usersWithApartments, pendingRequests, submittedThisMonth, verificationDue] = await Promise.all([
      prisma.apartment.count({ where: { isActive: true } }),
      prisma.meter.count({ where: { isActive: true } }),
      prisma.meterReading.count(),
      prisma.user.count({ where: { apartments: { some: { isActive: true } } } }),
      prisma.meterChangeRequest.count({ where: { status: 'pending' } }),
      prisma.meterReading.count({ where: { periodKey } }),
      prisma.meter.count({ where: { isActive: true, nextVerificationDate: { lte: windowEnd } } }),
    ]);
    res.json({ success: true, stats: { apartments, meters, readings, usersWithApartments, pendingRequests, submittedThisMonth, verificationDue } });
  } catch (err) {
    console.error('Domovoy overview error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /users?phone= — поиск пользователей с квартирами и счётчиками
router.get('/users', async (req: Request, res: Response) => {
  try {
    const phone = String(req.query.phone || '').trim();
    const users = await prisma.user.findMany({
      where: phone ? { phone: { contains: phone } } : {},
      select: {
        id: true, phone: true, rcbTariff: true, subscriptionPaid: true, phoneShareConsent: true,
        apartments: {
          where: { isActive: true },
          select: {
            id: true, comment: true, billingDay: true,
            meters: {
              where: { isActive: true },
              orderBy: { sortOrder: 'asc' },
              select: { id: true, type: true, comment: true, serialNumber: true, tariffType: true, initialReading: true, nextVerificationDate: true },
            },
          },
        },
      },
      take: 50,
      orderBy: { id: 'asc' },
    });
    res.json({ success: true, users });
  } catch (err) {
    console.error('Domovoy users error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /users/:id/readings — показания пользователя
router.get('/users/:id/readings', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const readings = await prisma.meterReading.findMany({
      where: { meter: { userId } },
      include: { meter: { select: { id: true, comment: true, type: true } } },
      orderBy: { periodKey: 'desc' },
      take: 200,
    });
    res.json({ success: true, readings });
  } catch (err) {
    console.error('Domovoy readings error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /apartments/:id — корректировка квартиры (с логом)
router.put('/apartments/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { comment, billingDay, justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const apt = await prisma.apartment.findUnique({ where: { id } });
    if (!apt) return res.status(404).json({ success: false, message: 'Квартира не найдена' });

    const data: any = {};
    if (comment !== undefined) data.comment = String(comment).trim();
    if (billingDay !== undefined) {
      const bd = Number(billingDay);
      if (Number.isInteger(bd) && bd >= 1 && bd <= 28) data.billingDay = bd;
    }
    const updated = await prisma.apartment.update({ where: { id }, data });
    await writeLog(req.user.userId, 'apartment_edit', 'apartment', id, apt.userId, { comment: apt.comment, billingDay: apt.billingDay }, data, justification);
    res.json({ success: true, apartment: updated });
  } catch (err) {
    console.error('Domovoy apartment edit error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /meters/:id — корректировка счётчика (с логом)
router.put('/meters/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { type, comment, serialNumber, tariffType, initialReading, nextVerificationDate, justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const meter = await prisma.meter.findUnique({ where: { id } });
    if (!meter) return res.status(404).json({ success: false, message: 'Счётчик не найден' });

    const data: any = {};
    if (type !== undefined && VALID_TYPES.includes(type)) data.type = type;
    if (comment !== undefined) data.comment = String(comment).trim();
    if (serialNumber !== undefined) data.serialNumber = String(serialNumber).trim();
    if (tariffType !== undefined && VALID_TARIFFS.includes(tariffType)) data.tariffType = tariffType;
    if (initialReading !== undefined) {
      const ir = Number(initialReading);
      if (!isNaN(ir) && ir >= 0) data.initialReading = ir;
    }
    if (nextVerificationDate !== undefined) data.nextVerificationDate = nextVerificationDate ? new Date(nextVerificationDate) : null;

    const updated = await prisma.meter.update({ where: { id }, data });
    await writeLog(req.user.userId, 'meter_edit', 'meter', id, meter.userId,
      { type: meter.type, comment: meter.comment, serialNumber: meter.serialNumber, tariffType: meter.tariffType, initialReading: meter.initialReading, nextVerificationDate: meter.nextVerificationDate },
      data, justification);
    res.json({ success: true, meter: updated });
  } catch (err) {
    console.error('Domovoy meter edit error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /readings/:id — корректировка показания (с логом)
router.put('/readings/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { t1, t2, t3, justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const reading = await prisma.meterReading.findUnique({ where: { id }, include: { meter: true } });
    if (!reading) return res.status(404).json({ success: false, message: 'Показание не найдено' });

    const data: any = {};
    if (t1 !== undefined) { const v = Number(t1); if (isNaN(v) || v < 0) return res.status(400).json({ success: false, message: 'Некорректное t1' }); data.t1 = v; }
    if (t2 !== undefined) data.t2 = t2 === null ? null : Number(t2);
    if (t3 !== undefined) data.t3 = t3 === null ? null : Number(t3);
    data.lockedAt = null;
    data.status = 'submitted';

    const updated = await prisma.meterReading.update({ where: { id }, data });
    await writeLog(req.user.userId, 'reading_edit', 'reading', id, reading.meter.userId, { t1: reading.t1, t2: reading.t2, t3: reading.t3 }, data, justification);
    res.json({ success: true, reading: updated });
  } catch (err) {
    console.error('Domovoy reading edit error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /verification-queue — счётчики, требующие поверки (телефон только при согласии)
router.get('/verification-queue', async (_req: Request, res: Response) => {
  try {
    const windowEnd = new Date(Date.now() + VERIFICATION_WINDOW_DAYS * 86400000);
    const meters = await prisma.meter.findMany({
      where: { isActive: true, nextVerificationDate: { lte: windowEnd } },
      include: { apartment: { select: { comment: true, user: { select: { id: true, phone: true, rcbTariff: true, phoneShareConsent: true } } } } },
      orderBy: { nextVerificationDate: 'asc' },
    });
    const queue = meters.map(m => {
      const u = m.apartment.user;
      const canShare = u.rcbTariff === 'smart' && u.phoneShareConsent;
      return {
        meterId: m.id, type: m.type, comment: m.comment, serialNumber: m.serialNumber,
        nextVerificationDate: m.nextVerificationDate, apartment: m.apartment.comment,
        userId: u.id, phone: canShare ? u.phone : null, consent: canShare,
      };
    });
    res.json({ success: true, queue });
  } catch (err) {
    console.error('Domovoy verification queue error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /change-requests — заявки на изменение показаний
router.get('/change-requests', async (_req: Request, res: Response) => {
  try {
    const requests = await prisma.meterChangeRequest.findMany({
      where: { status: 'pending' },
      include: { reading: { include: { meter: { select: { id: true, comment: true, type: true, userId: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('Domovoy change requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /change-requests/:id/approve
router.post('/change-requests/:id/approve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const cr = await prisma.meterChangeRequest.findUnique({ where: { id }, include: { reading: true } });
    if (!cr || cr.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });

    await prisma.meterReading.update({
      where: { id: cr.readingId },
      data: {
        t1: cr.requestedT1,
        ...(cr.requestedT2 != null ? { t2: cr.requestedT2 } : {}),
        ...(cr.requestedT3 != null ? { t3: cr.requestedT3 } : {}),
        lockedAt: null, status: 'submitted',
      },
    });
    await prisma.meterChangeRequest.update({ where: { id }, data: { status: 'approved', processedBy: req.user.userId, processedAt: new Date() } });
    await writeLog(req.user.userId, 'change_request_approve', 'reading', cr.readingId, cr.userId, { requestedT1: cr.requestedT1, periodKey: cr.reading.periodKey }, { applied: true }, justification);
    res.json({ success: true });
  } catch (err) {
    console.error('Domovoy approve error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /change-requests/:id/reject
router.post('/change-requests/:id/reject', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const cr = await prisma.meterChangeRequest.findUnique({ where: { id } });
    if (!cr || cr.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.meterChangeRequest.update({ where: { id }, data: { status: 'rejected', processedBy: req.user.userId, processedAt: new Date() } });
    await writeLog(req.user.userId, 'change_request_reject', 'reading', cr.readingId, cr.userId, { requestedT1: cr.requestedT1 }, { rejected: true }, justification);
    res.json({ success: true });
  } catch (err) {
    console.error('Domovoy reject error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /achievements?userId= — ачивки пользователя
router.get('/achievements', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.query.userId);
    const userAchs = await prisma.userAchievement.findMany({ where: { userId, achievement: { module: 'zhkh' } }, include: { achievement: true } });
    const unlockedByCode = new Map(userAchs.map(ua => [ua.achievement.code, ua.unlockedAt]));
    const achievements = ZHKH_ACHIEVEMENTS.map(a => ({ ...a, unlocked: unlockedByCode.has(a.code), unlockedAt: unlockedByCode.get(a.code)?.toISOString() ?? null }));
    res.json({ success: true, achievements });
  } catch (err) {
    console.error('Domovoy achievements error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /achievements/grant — выдать ачивку
router.post('/achievements/grant', async (req: any, res: Response) => {
  try {
    const { userId, code, justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const meta = ZHKH_ACHIEVEMENTS.find(a => a.code === code);
    if (!meta) return res.status(400).json({ success: false, message: 'Неизвестная ачивка' });
    const ach = await prisma.achievement.upsert({ where: { code }, update: { ...meta, module: 'zhkh' }, create: { ...meta, module: 'zhkh' } });
    await prisma.userAchievement.upsert({ where: { userId_achievementId: { userId: Number(userId), achievementId: ach.id } }, update: {}, create: { userId: Number(userId), achievementId: ach.id } });
    await writeLog(req.user.userId, 'achievement_grant', 'achievement', ach.id, Number(userId), null, { code }, justification);
    res.json({ success: true });
  } catch (err) {
    console.error('Domovoy achievement grant error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /achievements/reset — сбросить ачивку
router.post('/achievements/reset', async (req: any, res: Response) => {
  try {
    const { userId, code, justification } = req.body;
    if (!validJustification(justification)) return res.status(400).json({ success: false, message: JUSTIFICATION_ERROR });
    const ach = await prisma.achievement.findUnique({ where: { code } });
    if (!ach) return res.status(404).json({ success: false, message: 'Ачивка не найдена' });
    await prisma.userAchievement.deleteMany({ where: { userId: Number(userId), achievementId: ach.id } });
    await writeLog(req.user.userId, 'achievement_reset', 'achievement', ach.id, Number(userId), { code }, null, justification);
    res.json({ success: true });
  } catch (err) {
    console.error('Domovoy achievement reset error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /logs — журнал корректировок
router.get('/logs', async (_req: Request, res: Response) => {
  try {
    const logs = await prisma.domovoyAuditLog.findMany({
      include: { admin: { select: { phone: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ success: true, logs });
  } catch (err) {
    console.error('Domovoy logs error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;