import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { randomUUID } from 'crypto';
import { sendPushToUser } from '../utils/pushSender';
import { checkAndUnlockAchievements } from '../utils/achievements';

const router = Router();
const prisma = new PrismaClient();

// POST /api/tickets — покупка/генерация билета
router.post('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user!.userId;
    const { eventId, bonusAmount = 0 } = req.body;
    if (!eventId) return res.status(400).json({ success: false, message: 'eventId обязателен' });
    if (typeof bonusAmount !== 'number' || bonusAmount < 0) {
      return res.status(400).json({ success: false, message: 'Некорректная сумма бонусов' });
    }
    const event = await prisma.event.findUnique({ 
      where: { id: eventId },
      include: { _count: { select: { tickets: true } } }
    });
    if (!event || !event.isActive) {
      return res.status(404).json({ success: false, message: 'Мероприятие не найдено или не активно' });
    }
    if (event.maxTickets !== null && event.maxTickets !== undefined && event.maxTickets > 0) {
      if (event._count.tickets >= event.maxTickets) {
        return res.status(400).json({ success: false, message: 'Места закончились' });
      }
    }
    const ticketPrice = event.cashbackAmount;
    if (bonusAmount > ticketPrice) {
      return res.status(400).json({ success: false, message: 'Сумма бонусов не может превышать стоимость билета' });
    }
    const realMoneyAmount = ticketPrice - bonusAmount;
    const referrerBonusAmount = Math.round(event.referrerBonus * (realMoneyAmount / ticketPrice));
    const result = await prisma.$transaction(async (tx) => {
      const existingTicket = await tx.ticket.findUnique({
        where: { userId_eventId: { userId, eventId } }
      });
      if (existingTicket) throw new Error('У вас уже есть билет на это мероприятие');
      let wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) wallet = await tx.wallet.create({ data: { userId, balance: 0 } });
      if (bonusAmount > 0) {
        const updatedWallet = await tx.wallet.update({
          where: { userId, balance: { gte: bonusAmount } },
          data: { balance: { decrement: bonusAmount } }
        });
        if (!updatedWallet) throw new Error('Недостаточно бонусов на балансе');
        await tx.transaction.create({
          data: {
            walletId: wallet.id, amount: -bonusAmount, type: 'TICKET_PURCHASE',
            description: `Списание бонусов за билет: ${event.title}`,
            totalAmount: ticketPrice, paidWithBonuses: bonusAmount, realMoneyAmount: realMoneyAmount,
            status: 'AVAILABLE', referenceId: `ticket_req_${eventId}`
          }
        });
      }
      const ticket = await tx.ticket.create({
        data: { userId, eventId, qrCode: randomUUID(), status: 'ACTIVE' }
      });
      const buyer = await tx.user.findUnique({ where: { id: userId }, select: { referredById: true } });
      if (buyer?.referredById && referrerBonusAmount > 0) {
        const referrerWallet = await tx.wallet.findUnique({ where: { userId: buyer.referredById } });
        if (referrerWallet) {
          await tx.wallet.update({
            where: { userId: buyer.referredById },
            data: { balance: { increment: referrerBonusAmount } }
          });
          const unlockDate = new Date(event.eventDate);
          unlockDate.setDate(unlockDate.getDate() + 14);
          await tx.transaction.create({
            data: {
              walletId: referrerWallet.id, amount: referrerBonusAmount, type: 'REFERRAL_BONUS',
              description: `Бонус за приглашенного на: ${event.title}`,
              totalAmount: ticketPrice, paidWithBonuses: bonusAmount, realMoneyAmount: realMoneyAmount,
              status: 'PENDING', unlockDate: unlockDate, referenceId: ticket.id.toString()
            }
          });
        }
      }
      return ticket;
    });
    await sendPushToUser(userId, 'Билеты', 'Вы получили билет на мероприятие: ' + event.title);
    
    // 🆕 Проверка и разблокировка ачивок
    const unlocked = await checkAndUnlockAchievements(userId, 'ticket_purchased');
    if (unlocked.length > 0) {
      console.log(`🏆 Ачивки разблокированы:`, unlocked.map(a => a.title).join(', '));
    }
    
    res.json({
      success: true, message: 'Билет успешно приобретен', ticket: result,
      details: { ticketPrice, paidWithBonuses: bonusAmount, realMoneyCharged: realMoneyAmount, referrerBonusAccrued: referrerBonusAmount },
      unlockedAchievements: unlocked
    });
  } catch (err: any) {
    console.error('Ticket purchase error:', err);
    if (err.message.includes('уже есть билет') || err.message.includes('Недостаточно бонусов') || err.message.includes('Места закончились')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Ошибка сервера при покупке билета' });
  }
});

// GET /api/tickets/my — мои билеты
router.get('/my', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user!.userId;
    const tickets = await prisma.ticket.findMany({
      where: { userId },
      include: {
        event: { select: { id: true, title: true, eventDate: true, location: true, price: true } },
        // 🆕 26.docx: билеты на события клубов
        clubEvent: { select: { id: true, title: true, date: true, location: true, ticketPrice: true, club: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' }
    });
    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    const now = new Date();
    const ticketsWithExpired = await Promise.all(tickets.map(async t => {
      // Сколько бонусов реально потрачено на этот билет (для возврата при отмене)
      let refundBonuses = 0;
      if (wallet) {
        const referenceId = t.clubEventId != null ? `club_ticket_req_${t.clubEventId}` : `ticket_req_${t.eventId}`;
        const purchase = await prisma.transaction.findFirst({
          where: { walletId: wallet.id, type: 'TICKET_PURCHASE', referenceId },
        });
        refundBonuses = purchase?.paidWithBonuses ?? 0;
      }
      // Клубный билет отдаётся в той же форме event, чтобы интерфейс «Мои билеты» работал без изменений
      const eventInfo = t.event ?? (t.clubEvent ? {
        id: t.clubEvent.id, title: t.clubEvent.title, eventDate: t.clubEvent.date,
        location: t.clubEvent.location, price: t.clubEvent.ticketPrice,
      } : null);
      return {
        ...t,
        event: eventInfo,
        clubName: t.clubEvent?.club.name ?? null,
        isExpired: t.status === 'ACTIVE' && !!eventInfo && new Date(eventInfo.eventDate) < now,
        refundBonuses,
      };
    }));
    res.json({ success: true, tickets: ticketsWithExpired });
  } catch (err) {
    console.error('Tickets list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /api/tickets/:id/cancel — отмена билета с возвратом потраченных бонусов (20.docx)
router.post('/:id/cancel', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user!.userId;
    const ticketId = Number(req.params.id);
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { event: true, clubEvent: true },
    });
    if (!ticket) return res.status(404).json({ success: false, message: 'Билет не найден' });
    if (ticket.userId !== userId) {
      return res.status(400).json({ success: false, message: 'Этот билет принадлежит другому пользователю' });
    }
    if (ticket.status === 'CANCELLED') {
      return res.status(400).json({ success: false, message: 'Билет уже отменён' });
    }
    if (ticket.scannedAt !== null || ticket.status === 'USED') {
      return res.status(400).json({ success: false, message: 'Билет уже использован — отмена невозможна' });
    }
    // 🆕 26.docx: билет может быть на событие клуба
    const eventDate = ticket.event?.eventDate ?? ticket.clubEvent?.date;
    const eventTitle = ticket.event?.title ?? ticket.clubEvent?.title ?? '';
    if (!eventDate || new Date(eventDate) <= new Date()) {
      return res.status(400).json({ success: false, message: 'Мероприятие уже началось — отмена невозможна' });
    }

    // Возврат бонусов, реально потраченных при покупке
    let refunded = 0;
    await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (wallet) {
        const referenceId = ticket.clubEventId != null ? `club_ticket_req_${ticket.clubEventId}` : `ticket_req_${ticket.eventId}`;
        const purchase = await tx.transaction.findFirst({
          where: { walletId: wallet.id, type: 'TICKET_PURCHASE', referenceId },
        });
        refunded = purchase?.paidWithBonuses ?? 0;
        if (refunded > 0) {
          await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: refunded } } });
          await tx.transaction.create({
            data: {
              walletId: wallet.id, amount: refunded, type: 'TICKET_REFUND',
              description: `Возврат бонусов за отмену билета: ${eventTitle}`,
              referenceId: `ticket_cancel_${ticket.id}`,
            },
          });
        }
      }
      await tx.ticket.update({ where: { id: ticket.id }, data: { status: 'CANCELLED' } });
    });

    if (ticket.event?.organizerId) {
      await sendPushToUser(ticket.event.organizerId, 'Билеты', `Пользователь отменил билет на ${eventTitle}`);
    }

    res.json({ success: true, message: 'Билет отменён, бонусы возвращены', refundedBonuses: refunded });
  } catch (err) {
    console.error('Ticket cancel error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/events/:eventId/tickets — список билетов мероприятия (admin)
router.get('/events/:eventId/tickets', requireAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.eventId);
    const tickets = await prisma.ticket.findMany({
      where: { eventId },
      include: { user: { select: { id: true, phone: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, tickets });
  } catch (err) {
    console.error('Event tickets list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /api/events/:eventId/tickets/:ticketId — удаление билета админом
router.delete('/events/:eventId/tickets/:ticketId', requireAdmin, async (req: Request, res: Response) => {
  try {
    const ticketId = Number(req.params.ticketId);
    const eventId = Number(req.params.eventId);
    await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket || ticket.eventId !== eventId) throw new Error('Билет не найден');
      await tx.ticket.delete({ where: { id: ticketId } });
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (event && event.maxTickets !== null && event.maxTickets !== undefined && event.maxTickets >= 0) {
        await tx.event.update({ where: { id: eventId }, data: { maxTickets: { increment: 1 } } });
      }
    });
    res.json({ success: true, message: 'Билет удален, место освобождено' });
  } catch (err: any) {
    console.error('Admin ticket delete error:', err);
    res.status(500).json({ success: false, message: err.message || 'Ошибка сервера' });
  }
});

// GET /api/events/:eventId/tickets/export — экспорт в CSV (admin)
router.get('/events/:eventId/tickets/export', requireAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.eventId);
    const tickets = await prisma.ticket.findMany({
      where: { eventId },
      include: { user: { select: { phone: true } } },
      orderBy: { createdAt: 'desc' }
    });
    const csvRows = [['ID', 'Телефон', 'Статус', 'Дата получения', 'Дата использования']];
    tickets.forEach(t => {
      csvRows.push([
        t.id.toString(), t.user.phone, t.status,
        t.createdAt.toISOString(), t.scannedAt ? t.scannedAt.toISOString() : ''
      ]);
    });
    const csvContent = csvRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=tickets_event_${eventId}.csv`);
    res.send('\uFEFF' + csvContent);
  } catch (err) {
    console.error('Tickets export error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// НАСТРОЙКИ МОДУЛЯ БИЛЕТЫ
// ==========================================

router.get('/settings', authenticateToken, async (req: any, res: Response) => {
  try {
    const settings = await prisma.userTicketsSettings.findUnique({ where: { userId: req.user.userId } });
    res.json({ success: true, settings: settings || { pushEnabled: true, cityId: null } });
  } catch (err) {
    console.error('Tickets settings get error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.put('/settings', authenticateToken, async (req: any, res: Response) => {
  try {
    const { pushEnabled, cityId } = req.body;
    await prisma.userTicketsSettings.upsert({
      where: { userId: req.user.userId },
      update: {
        pushEnabled: typeof pushEnabled === 'boolean' ? pushEnabled : true,
        cityId: cityId ? Number(cityId) : null
      },
      create: {
        userId: req.user.userId,
        pushEnabled: typeof pushEnabled === 'boolean' ? pushEnabled : true,
        cityId: cityId ? Number(cityId) : null
      }
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Tickets settings save error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// АЧИВКИ МОДУЛЯ БИЛЕТЫ
// ==========================================
router.get('/achievements', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;

    // 🆕 Пересчёт счётчиковых ачивок по факту данных в БД
    // (покупка могла произойти до подключения хелпера)
    await checkAndUnlockAchievements(userId, 'sync');

    const allAchievements = await prisma.achievement.findMany({
      where: { module: 'tickets' },
      orderBy: { id: 'asc' },
    });
    const unlocked = await prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true, unlockedAt: true },
    });
    const unlockedMap = new Map(unlocked.map(u => [u.achievementId, u.unlockedAt]));
    const result = allAchievements.map(a => ({
      code: a.code,
      title: a.title,
      description: a.description,
      icon: a.icon,
      unlocked: unlockedMap.has(a.id),
      unlockedAt: unlockedMap.get(a.id) ?? null,
    }));
    res.json({ success: true, achievements: result });
  } catch (err) {
    console.error('Tickets achievements error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;