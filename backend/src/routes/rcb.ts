import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';

const router = Router();
const prisma = new PrismaClient();

const VALID_TYPES = ['registration', 'smart', 'no_referrer_link'];
const VALID_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

// Валидация ID в РЦБ (минимум 3 символа)
const validateRcbId = (rcbId: string): boolean => {
  return typeof rcbId === 'string' && rcbId.trim().length >= 3;
};

// Валидация реферальной ссылки РЦБ
const validateRcbLink = (link: string): boolean => {
  if (typeof link !== 'string' || link.trim().length < 5) return false;
  const lower = link.toLowerCase();
  return lower.includes('http') || lower.includes('rcpay.ru');
};

// ============================================================
// ПОЛЬЗОВАТЕЛЬСКИЕ РОУТЫ
// ============================================================

// POST /api/rcb/request — создать заявку (универсальный)
router.post('/request', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const { type, rcbId, rcbReferralLink } = req.body;

    if (!type || !VALID_TYPES.includes(type)) {
      return res.status(400).json({ success: false, message: 'Недопустимый тип заявки' });
    }

    // Проверка: нет ли уже открытой заявки этого типа
    const existingPending = await prisma.rcbRequest.findFirst({
      where: {
        userId,
        type,
        status: 'PENDING'
      }
    });

    if (existingPending) {
      return res.status(400).json({ 
        success: false, 
        message: 'У вас уже есть незакрытая заявка этого типа. Дождитесь проверки.' 
      });
    }

    // Валидация по типу
    if (type === 'registration') {
      if (!rcbId || !validateRcbId(rcbId)) {
        return res.status(400).json({ success: false, message: 'ID в РЦБ должен содержать минимум 3 символа' });
      }
    }

    if (type === 'smart') {
      if (!rcbReferralLink || !validateRcbLink(rcbReferralLink)) {
        return res.status(400).json({ success: false, message: 'Некорректная реферальная ссылка РЦБ' });
      }
      // Проверка: пользователь должен иметь тариф free или smart
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user?.rcbTariff === 'none') {
        return res.status(400).json({ success: false, message: 'Сначала подтвердите регистрацию в РЦБ (Шаг 1)' });
      }
    }

    // Получаем ID реферера (для связи)
    const user = await prisma.user.findUnique({ 
      where: { id: userId },
      select: { referredById: true }
    });

    const request = await prisma.rcbRequest.create({
      data: {
        userId,
        referredById: user?.referredById || null,
        type,
        status: 'PENDING',
        rcbId: type === 'registration' ? rcbId.trim() : null,
        rcbReferralLink: type === 'smart' ? rcbReferralLink.trim() : null
      }
    });

    res.json({ success: true, request });
  } catch (err) {
    console.error('Rcb request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/rcb/my-referrer-link — получить ссылку реферера (или null)
router.get('/my-referrer-link', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { referredById: true }
    });

    if (!user?.referredById) {
      return res.json({ success: true, referrerLink: null, reason: 'no_referrer' });
    }

    const referrer = await prisma.user.findUnique({
      where: { id: user.referredById },
      select: { rcbReferralLink: true, rcbTariff: true, phone: true }
    });

    if (!referrer?.rcbReferralLink) {
      return res.json({ success: true, referrerLink: null, reason: 'no_link' });
    }

    res.json({ 
      success: true, 
      referrerLink: referrer.rcbReferralLink,
      referrerPhone: referrer.phone
    });
  } catch (err) {
    console.error('My referrer link error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/rcb/my-requests — мои заявки
router.get('/my-requests', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const requests = await prisma.rcbRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('My requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ============================================================
// АДМИНСКИЕ РОУТЫ
// ============================================================

// GET /api/rcb/admin/requests — все заявки (admin/SUPER_ADMIN)
router.get('/admin/requests', authenticateToken, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { type, status } = req.query;
    const where: any = {};
    if (type && VALID_TYPES.includes(type as string)) where.type = type;
    if (status && VALID_STATUSES.includes(status as string)) where.status = status;

    const requests = await prisma.rcbRequest.findMany({
      where,
      include: {
        user: { select: { id: true, phone: true, role: true, rcbTariff: true } },
        referredBy: { select: { id: true, phone: true, rcbReferralLink: true } }
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
    });

    res.json({ success: true, requests });
  } catch (err) {
    console.error('Admin requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /api/rcb/admin/requests/:id/approve — одобрить заявку
router.put('/admin/requests/:id/approve', authenticateToken, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { adminComment } = req.body;

    const request = await prisma.rcbRequest.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, phone: true, referredById: true } }
      }
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    }

    if (request.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    }

    // Обновляем заявку
    const updatedRequest = await prisma.rcbRequest.update({
      where: { id },
      data: {
        status: 'APPROVED',
        adminComment: adminComment || null,
        resolvedAt: new Date()
      }
    });

    // Применяем изменения к пользователю в зависимости от типа
    if (request.type === 'registration') {
      await prisma.user.update({
        where: { id: request.userId },
        data: { 
          rcbTariff: 'free',
          rcbId: request.rcbId
        }
      });
    } else if (request.type === 'smart') {
      await prisma.user.update({
        where: { id: request.userId },
        data: { 
          rcbTariff: 'smart',
          rcbReferralLink: request.rcbReferralLink,
          rcbPaymentRequested: true
        }
      });

      // 🆕 Уведомить рефералов этого пользователя, у которых есть заявка no_referrer_link
      // (ссылка появилась — теперь они могут зарегистрироваться)
      const pendingReferrals = await prisma.rcbRequest.findMany({
        where: {
          referredById: request.userId,
          type: 'no_referrer_link',
          status: 'PENDING'
        },
        include: { user: { select: { id: true } } }
      });

      if (pendingReferrals.length > 0) {
        // Помечаем заявки как "ссылка найдена" — пользователь увидит её в профиле
        await prisma.rcbRequest.updateMany({
          where: {
            id: { in: pendingReferrals.map(r => r.id) }
          },
          data: {
            status: 'APPROVED',
            adminComment: 'Ссылка реферера активирована. Теперь вы можете зарегистрироваться в РЦБ.',
            resolvedAt: new Date()
          }
        });
        
        // 🆕 Push-уведомления рефералам: ссылка реферера активирована
        for (const ref of pendingReferrals) {
          await sendPushToUser(
            ref.user.id,
            'Ссылка реферера активирована',
            'Ваш реферер активировал СМАРТ. Теперь вы можете зарегистрироваться в РЦБ по его ссылке.'
          );
        }
        console.log(`[RCB] Notified ${pendingReferrals.length} referral(s) about new referrer link`);
      }
    }

    res.json({ success: true, request: updatedRequest });
  } catch (err) {
    console.error('Approve request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /api/rcb/admin/requests/:id/reject — отклонить заявку
router.put('/admin/requests/:id/reject', authenticateToken, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { adminComment } = req.body;

    if (!adminComment || adminComment.trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Укажите причину отклонения (мин. 5 символов)' });
    }

    const request = await prisma.rcbRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        adminComment: adminComment.trim(),
        resolvedAt: new Date()
      }
    });

    res.json({ success: true, request });
  } catch (err) {
    console.error('Reject request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /api/rcb/update-link — сохранить реферальную ссылку (для активных СМАРТ)
router.post('/update-link', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const { rcbReferralLink } = req.body;
    if (!validateRcbLink(rcbReferralLink)) {
      return res.status(400).json({ success: false, message: 'Некорректная реферальная ссылка РЦБ' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { rcbTariff: true } });
    if (user?.rcbTariff !== 'smart') {
      return res.status(403).json({ success: false, message: 'Ссылка доступна только после активации СМАРТ' });
    }
    await prisma.user.update({ where: { id: userId }, data: { rcbReferralLink: rcbReferralLink.trim() } });
    res.json({ success: true, message: 'Реферальная ссылка сохранена' });
  } catch (err) {
    console.error('Update link error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;