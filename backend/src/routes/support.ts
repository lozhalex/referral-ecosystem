import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';
import { sendTelegramMessage } from '../utils/telegramSender';

const prisma = new PrismaClient();
const router = Router();

const VALID_SUBJECTS = ['rcb_registration', 'smart_payment', 'tech', 'other', 'projects_complaint', 'projects_suggestion', 'tutor_subject_request'];
const VALID_STATUSES = ['open', 'answered', 'closed'];

// POST /api/support/ticket — создать обращение (любой авторизованный)
router.post('/ticket', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const { subject, message } = req.body;

    if (!subject || !message) {
      return res.status(400).json({ success: false, message: 'Укажите тему и сообщение' });
    }
    if (!VALID_SUBJECTS.includes(subject)) {
      return res.status(400).json({ success: false, message: 'Недопустимая тема' });
    }
    if (message.trim().length < 10) {
      return res.status(400).json({ success: false, message: 'Сообщение слишком короткое (мин. 10 символов)' });
    }

    const ticket = await prisma.supportTicket.create({
      data: { userId, subject, message: message.trim(), status: 'open' }
    });

    // Уведомление суперадмина: браузерный пуш + Telegram (19.docx)
    const adminPhone = process.env.SUPER_ADMIN_PHONE;
    if (adminPhone) {
      const admin = await prisma.user.findUnique({ where: { phone: adminPhone } });
      if (admin) {
        const notifyText = `🆕 Новый тикет в ТП. Тема: ${subject}. От: ${(req as any).user.phone}`;
        await sendPushToUser(admin.id, 'Техподдержка Бумеранг', notifyText);
        await sendTelegramMessage(notifyText);
      }
    }

    res.json({ success: true, ticket });
  } catch (err) {
    console.error('Create ticket error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/support/tickets — мои обращения
router.get('/tickets', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const tickets = await prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, tickets });
  } catch (err) {
    console.error('List tickets error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/support/admin/tickets — все обращения (admin/SUPER_ADMIN)
router.get('/admin/tickets', authenticateToken, requireAdmin, async (req: Request, res: Response) => {
  try {
    const tickets = await prisma.supportTicket.findMany({
      include: { user: { select: { id: true, phone: true, role: true } } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
    });
    res.json({ success: true, tickets });
  } catch (err) {
    console.error('Admin list tickets error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /api/support/admin/tickets/:id — ответить / закрыть (admin/SUPER_ADMIN)
router.put('/admin/tickets/:id', authenticateToken, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { adminReply, status } = req.body;

    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Недопустимый статус' });
    }

    const ticket = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: {
        ...(adminReply !== undefined && { adminReply }),
        ...(status !== undefined && { status })
      }
    });

    // Пуш пользователю при ответе админа (19.docx)
    if (adminReply !== undefined && String(adminReply).trim() !== '') {
      await sendPushToUser(ticket.userId, 'Техподдержка Бумеранг', `✉️ Ответ на ваш тикет. Тема: ${ticket.subject}`);
    }

    res.json({ success: true, ticket });
  } catch (err) {
    console.error('Update ticket error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;