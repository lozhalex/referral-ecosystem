import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';
import { superRefUrl, startEscalation } from '../utils/rcbEscalation';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const router = Router();
const prisma = new PrismaClient();

const VALID_TYPES = ['registration', 'smart', 'no_referrer_link'];
const VALID_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

// 🆕 20.docx: загрузка скриншота профиля РЦБ (ФРИ)
const RCB_SCREENSHOTS_DIR = path.join(__dirname, '../../uploads/rcb/screenshots');
if (!fs.existsSync(RCB_SCREENSHOTS_DIR)) fs.mkdirSync(RCB_SCREENSHOTS_DIR, { recursive: true });

const rcbUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG или PNG'));
  },
});

// Валидация реферальной ссылки РЦБ: https://rcpay.ru/r/XXXXXXXX (8 символов)
const RCB_LINK_RE = /^https:\/\/rcpay\.ru\/r\/([A-Za-z0-9]{8})$/;
// Валидация голого кода: 8 символов
const RCB_CODE_RE = /^([A-Za-z0-9]{8})$/;

// Извлекает код из ссылки ИЛИ из голого кода. Принимает оба варианта.
const extractRcbCode = (input: unknown): string | null => {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const linkMatch = trimmed.match(RCB_LINK_RE);
  if (linkMatch) return linkMatch[1].toUpperCase();
  const codeMatch = trimmed.match(RCB_CODE_RE);
  if (codeMatch) return codeMatch[1].toUpperCase();
  return null;
};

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

    const existingPending = await prisma.rcbRequest.findFirst({
      where: { userId, type, status: 'PENDING' }
    });
    if (existingPending) {
      return res.status(400).json({
        success: false,
        message: 'У вас уже есть незакрытая заявка этого типа. Дождитесь проверки.'
      });
    }

    if (type === 'registration') {
      if (!rcbId || !validateRcbId(rcbId)) {
        return res.status(400).json({ success: false, message: 'ID в РЦБ должен содержать минимум 3 символа' });
      }
    }
    if (type === 'smart') {
      if (!rcbReferralLink || !validateRcbLink(rcbReferralLink)) {
        return res.status(400).json({ success: false, message: 'Некорректная реферальная ссылка РЦБ' });
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user?.rcbTariff === 'none') {
        return res.status(400).json({ success: false, message: 'Сначала подтвердите регистрацию в РЦБ (Шаг 1)' });
      }
    }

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

// GET /api/rcb/referral-link — «Перейти к регистрации» (20.docx, задача 4.1)
router.get('/referral-link', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { rcbTariff: true, referredById: true },
    });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    if (user.rcbTariff !== 'none') {
      return res.status(400).json({ success: false, message: 'Вы уже зарегистрированы в РЦБ' });
    }

    if (!user.referredById) {
      return res.json({ success: true, url: superRefUrl(), mode: 'fallback' });
    }

    const referrer = await prisma.user.findUnique({
      where: { id: user.referredById },
      select: { id: true, rcbTariff: true, rcbCode: true },
    });
    if (referrer?.rcbTariff === 'smart' && referrer.rcbCode) {
      return res.json({ success: true, url: `https://rcpay.ru/r/${referrer.rcbCode}`, mode: 'direct' });
    }

    const latest = await prisma.rcbEscalation.findFirst({
      where: { initiatorId: userId },
      orderBy: { createdAt: 'desc' },
    });
    if (latest?.status === 'fallback') {
      return res.json({ success: true, url: superRefUrl(), mode: 'fallback' });
    }
    if (latest?.status === 'captured' && latest.capturedBy) {
      const capturer = await prisma.user.findUnique({ where: { id: latest.capturedBy }, select: { rcbTariff: true, rcbCode: true } });
      if (capturer?.rcbTariff === 'smart' && capturer.rcbCode) {
        return res.json({ success: true, url: `https://rcpay.ru/r/${capturer.rcbCode}`, mode: 'direct' });
      }
    }
    const esc = latest?.status === 'active' ? latest : await startEscalation(userId);
    if (esc?.status === 'fallback') {
      return res.json({ success: true, url: superRefUrl(), mode: 'fallback' });
    }
    return res.json({
      success: true,
      mode: 'waiting',
      escalationId: esc?.id,
      message: 'Ваш реферер получил уведомление. Ожидайте до 48 часов. Если он не активирует СМАРТ, регистрация пройдёт по ссылке основателя.',
    });
  } catch (err) {
    console.error('Referral link error:', err);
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
// 🆕 20.docx: ЗАЯВКА НА ПОДТВЕРЖДЕНИЕ ТАРИФА (задача 5)
// ============================================================

// POST /api/rcb/screenshot — загрузка скриншота профиля РЦБ (jpg/png ≤5 МБ → jpg ≤1920px)
router.post('/screenshot', authenticateToken, rcbUpload.single('screenshot'), async (req: any, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });

    let compressed = await sharp(req.file.buffer)
      .rotate()
      .resize(1920, null, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    let quality = 85;
    while (compressed.length > 1024 * 1024 && quality > 30) {
      quality -= 10;
      compressed = await sharp(req.file.buffer)
        .rotate()
        .resize(1920, null, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
    }

    const filename = `${req.user.userId}_${Date.now()}.jpg`;
    fs.writeFileSync(path.join(RCB_SCREENSHOTS_DIR, filename), compressed);
    res.json({ success: true, path: `rcb/screenshots/${filename}` });
  } catch (err) {
    console.error('Rcb screenshot upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки скриншота' });
  }
});

// POST /api/rcb/application — заявка ФРИ (скриншот) или СМАРТ (ссылка)
router.post('/application', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { claimedTariff, rcbReferralLink, screenshot } = req.body;

    if (!['free', 'smart'].includes(claimedTariff)) {
      return res.status(400).json({ success: false, message: 'Тариф должен быть free или smart' });
    }

    const existingPending = await prisma.rcbApplication.findFirst({ where: { userId, status: 'pending' } });
    if (existingPending) {
      return res.status(400).json({ success: false, message: 'У вас уже есть заявка на проверке. Дождитесь решения.' });
    }

    let rcbCode: string | null = null;
    let screenshotPath: string | null = null;

    if (claimedTariff === 'smart') {
      const m = typeof rcbReferralLink === 'string' ? rcbReferralLink.trim().match(RCB_LINK_RE) : null;
      if (!m) {
        return res.status(400).json({ success: false, message: 'Ссылка должна быть формата https://rcpay.ru/r/XXXXXXXX (8 символов)' });
      }
      rcbCode = m[1];
    } else {
      if (!screenshot || typeof screenshot !== 'string' || !screenshot.startsWith('rcb/screenshots/')) {
        return res.status(400).json({ success: false, message: 'Загрузите скриншот профиля РЦБ с тарифом ФРИ' });
      }
      screenshotPath = screenshot;
    }

    const application = await prisma.rcbApplication.create({
      data: { userId, claimedTariff, rcbCode, screenshot: screenshotPath, status: 'pending' },
    });
    res.json({ success: true, application, message: 'Заявка отправлена на проверку' });
  } catch (err) {
    console.error('Rcb application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/rcb/my-application — последняя заявка пользователя
router.get('/my-application', authenticateToken, async (req: any, res: Response) => {
  try {
    const application = await prisma.rcbApplication.findFirst({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, application });
  } catch (err) {
    console.error('My application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 🆕 24.docx: POST /api/rcb/save-code — прямое сохранение кода (только для smart)
// Принимает и полную ссылку https://rcpay.ru/r/XXXXXXXX, и голый код XXXXXXXX
router.post('/save-code', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { rcbCode } = req.body;

    const code = extractRcbCode(rcbCode);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Ссылка должна быть формата https://rcpay.ru/r/XXXXXXXX (8 символов)' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { rcbTariff: true } });
    if (user?.rcbTariff !== 'smart') {
      return res.status(403).json({ success: false, message: 'Ссылка доступна только после активации СМАРТ' });
    }

    await prisma.user.update({
      where: { id: userId },
      data: { rcbCode: code, rcbReferralLink: `https://rcpay.ru/r/${code}` },
    });

    res.json({ success: true, message: 'Ссылка сохранена' });
  } catch (err) {
    console.error('Save rcb code error:', err);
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

    const updatedRequest = await prisma.rcbRequest.update({
      where: { id },
      data: {
        status: 'APPROVED',
        adminComment: adminComment || null,
        resolvedAt: new Date()
      }
    });

    if (request.type === 'registration') {
      await prisma.user.update({
        where: { id: request.userId },
        data: {
          rcbTariff: 'free',
          rcbCode: request.rcbId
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
      const pendingReferrals = await prisma.rcbRequest.findMany({
        where: {
          referredById: request.userId,
          type: 'no_referrer_link',
          status: 'PENDING'
        },
        include: { user: { select: { id: true } } }
      });
      if (pendingReferrals.length > 0) {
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