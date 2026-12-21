import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';
import {
  buildReferrerChain, parseChain, captureEscalationsByUser,
  remindCurrent, advanceStage, forceFallback, superRefUrl,
} from '../utils/rcbEscalation';

// Админка РЦБ 20.docx (задача 6): заявки RcbApplication + эскалации
// 24.docx: начисления 100₽/500₽ убраны — они происходят внутри РЦБ, Бумеранг только подтверждает статус
const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken, requireAdmin);

const HOUR = 3600000;

// ===================== ЗАЯВКИ =====================

// GET /applications?status=pending|approved|rejected|all
router.get('/applications', async (req: Request, res: Response) => {
  try {
    const status = String(req.query.status || 'pending');
    const where: any = status === 'all' ? {} : { status };
    const applications = await prisma.rcbApplication.findMany({
      where,
      include: {
        user: { select: { id: true, phone: true, rcbTariff: true, referredById: true, referredBy: { select: { id: true, phone: true, rcbTariff: true } } } },
        reviewer: { select: { id: true, phone: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ success: true, applications });
  } catch (err) {
    console.error('Admin rcb applications error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /applications/:id/approve — одобрение (ФРИ / СМАРТ).
// Начислений нет: 100₽ и 500₽ выдаёт система РЦБ при оплате тарифа.
router.post('/applications/:id/approve', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const adminId = (req as any).user.userId;

    const application = await prisma.rcbApplication.findUnique({
      where: { id },
      include: { user: { select: { id: true, phone: true } } },
    });
    if (!application) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (application.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка уже обработана' });

    if (application.claimedTariff === 'free') {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: application.userId }, data: { rcbTariff: 'free' } });
        await tx.rcbApplication.update({ where: { id }, data: { status: 'approved', reviewerId: adminId } });
        await tx.rcbVerificationLog.create({ data: { userId: application.userId, action: 'approved_free', verifiedBy: adminId } });
      });
      await sendPushToUser(application.userId, 'РЦБ', 'Статус ФРИ подтверждён');
      return res.json({ success: true, message: 'Тариф ФРИ подтверждён' });
    }

    // СМАРТ — только подтверждение статуса и сохранение кода
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: application.userId },
        data: { rcbTariff: 'smart', rcbCode: application.rcbCode, rcbReferralLink: `https://rcpay.ru/r/${application.rcbCode}` },
      });
      await tx.rcbApplication.update({ where: { id }, data: { status: 'approved', reviewerId: adminId } });
      await tx.rcbVerificationLog.create({ data: { userId: application.userId, action: 'approved_smart', rcbCode: application.rcbCode, verifiedBy: adminId } });
    });
    await sendPushToUser(application.userId, 'РЦБ', '✅ Тариф СМАРТ активирован!');
    // Перехват эскалаций, где этот пользователь был уведомлён (20.docx 4.4)
    await captureEscalationsByUser(application.userId);
    res.json({ success: true, message: 'СМАРТ активирован' });
  } catch (err) {
    console.error('Approve rcb application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /applications/:id/reject — отклонение с причиной (повтор сразу, без лимита)
router.post('/applications/:id/reject', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const adminId = (req as any).user.userId;
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Укажите причину отклонения (минимум 5 символов)' });
    }
    const application = await prisma.rcbApplication.findUnique({ where: { id } });
    if (!application) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (application.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка уже обработана' });

    await prisma.$transaction(async (tx) => {
      await tx.rcbApplication.update({ where: { id }, data: { status: 'rejected', rejectReason: String(reason).trim(), reviewerId: adminId } });
      await tx.rcbVerificationLog.create({ data: { userId: application.userId, action: 'rejected', verifiedBy: adminId, note: String(reason).trim() } });
    });
    await sendPushToUser(application.userId, 'РЦБ', `Заявка отклонена. Причина: ${String(reason).trim()}. Вы можете подать новую заявку.`);
    res.json({ success: true, message: 'Заявка отклонена' });
  } catch (err) {
    console.error('Reject rcb application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ЭСКАЛАЦИИ =====================

// GET /escalations?status=active|history
router.get('/escalations', async (req: Request, res: Response) => {
  try {
    const mode = String(req.query.status || 'active');
    const where: any = mode === 'history' ? { status: { in: ['captured', 'fallback', 'closed'] } } : { status: 'active' };
    const escalations = await prisma.rcbEscalation.findMany({ where, orderBy: { createdAt: 'desc' } });

    const result = [];
    for (const esc of escalations) {
      const initiator = await prisma.user.findUnique({ where: { id: esc.initiatorId }, select: { id: true, phone: true } });
      const chain = await buildReferrerChain(esc.initiatorId);
      const entries = parseChain(esc.notifiedChain);
      const levels = chain.map((u, i) => {
        const entry = entries.find((e) => e.userId === u.id);
        return {
          userId: u.id, phone: u.phone, name: u.phone, level: i + 1,
          rcbTariff: u.rcbTariff, notified: !!entry, notifiedAt: entry?.notifiedAt ?? null,
        };
      });
      // Плашка «подал заявку на СМАРТ» (20.docx 6.3)
      const notifiedIds = entries.map((e) => e.userId);
      const pendingApps = notifiedIds.length
        ? await prisma.rcbApplication.findMany({ where: { userId: { in: notifiedIds }, status: 'pending', claimedTariff: 'smart' }, select: { id: true, userId: true } })
        : [];
      result.push({
        id: esc.id,
        initiator,
        levels,
        stage: esc.stage,
        status: esc.status,
        closedReason: esc.closedReason,
        capturedBy: esc.capturedBy,
        startedAt: esc.startedAt,
        lastStageAt: esc.lastStageAt,
        nextStageAt: esc.status === 'active' ? new Date(new Date(esc.lastStageAt).getTime() + 24 * HOUR) : null,
        fallbackAt: esc.status === 'active' ? new Date(new Date(esc.startedAt).getTime() + 48 * HOUR) : null,
        pendingApplications: pendingApps,
        superRefUrl: superRefUrl(),
      });
    }
    res.json({ success: true, escalations: result });
  } catch (err) {
    console.error('Admin escalations error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /escalations/:id/remind — напоминание текущему ожидающему
router.post('/escalations/:id/remind', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const esc = await prisma.rcbEscalation.findUnique({ where: { id } });
    if (!esc || esc.status !== 'active') return res.status(400).json({ success: false, message: 'Эскалация не активна' });
    await remindCurrent(id, (req as any).user.userId);
    res.json({ success: true, message: 'Напоминание отправлено' });
  } catch (err) {
    console.error('Remind escalation error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /escalations/:id/next — промотка этапа
router.post('/escalations/:id/next', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const esc = await prisma.rcbEscalation.findUnique({ where: { id } });
    if (!esc || esc.status !== 'active') return res.status(400).json({ success: false, message: 'Эскалация не активна' });
    await advanceStage(id, (req as any).user.userId);
    const updated = await prisma.rcbEscalation.findUnique({ where: { id } });
    res.json({ success: true, message: updated?.status === 'fallback' ? 'Цепочка закончилась — fallback' : 'Этап повышен', escalation: updated });
  } catch (err) {
    console.error('Next stage error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /escalations/:id/fallback — fallback сейчас
router.post('/escalations/:id/fallback', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const esc = await prisma.rcbEscalation.findUnique({ where: { id } });
    if (!esc || esc.status !== 'active') return res.status(400).json({ success: false, message: 'Эскалация не активна' });
    await forceFallback(id, 'admin_fallback', (req as any).user.userId);
    res.json({ success: true, message: 'Fallback активирован, инициатор уведомлён' });
  } catch (err) {
    console.error('Force fallback error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /escalations/:id/close — закрыть
router.post('/escalations/:id/close', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const adminId = (req as any).user.userId;
    const esc = await prisma.rcbEscalation.findUnique({ where: { id } });
    if (!esc || esc.status !== 'active') return res.status(400).json({ success: false, message: 'Эскалация не активна' });
    await prisma.rcbEscalation.update({ where: { id }, data: { status: 'closed', closedReason: 'admin_closed' } });
    await prisma.rcbVerificationLog.create({ data: { userId: esc.initiatorId, action: 'escalation_closed', verifiedBy: adminId } });
    await sendPushToUser(esc.initiatorId, 'РЦБ', 'Эскалация закрыта администратором. Регистрация пройдёт по ссылке основателя.');
    res.json({ success: true, message: 'Эскалация закрыта' });
  } catch (err) {
    console.error('Close escalation error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ССЫЛКИ РЦБ (23.docx, задача 2) =====================

const RCB_LINK_RE = /^https:\/\/rcpay\.ru\/r\/([A-Za-z0-9]{8})$/;

// GET /links?search=&page=&pageSize= — пользователи с rcbCode (поиск по телефону, пагинация)
router.get('/links', async (req: Request, res: Response) => {
  try {
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const where: any = { AND: [{ rcbCode: { not: null } }, { rcbCode: { not: '' } }] };
    if (search) where.phone = { contains: search };
    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: { id: true, phone: true, rcbCode: true, rcbTariff: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ success: true, users, total, page, pageSize });
  } catch (err) {
    console.error('Admin rcb links error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /links/:userId — обновить rcbCode пользователя по новой ссылке (admin/SUPER_ADMIN)
router.put('/links/:userId', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const { rcbReferralLink } = req.body;
    const m = typeof rcbReferralLink === 'string' ? rcbReferralLink.trim().match(RCB_LINK_RE) : null;
    if (!m) {
      return res.status(400).json({ success: false, message: 'Ссылка должна быть формата https://rcpay.ru/r/XXXXXXXX (8 символов)' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { rcbCode: m[1], rcbReferralLink: `https://rcpay.ru/r/${m[1]}` },
      select: { id: true, phone: true, rcbCode: true },
    });
    res.json({ success: true, user: updated, message: 'Ссылка обновлена' });
  } catch (err) {
    console.error('Admin rcb link update error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;