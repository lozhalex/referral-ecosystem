// 🆕 26.docx: Клубы в модуле «Билеты». Закрытые клубы: события видны только участникам,
// вход по приглашению/коду, монетизация через билеты на события клуба.
import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireClubAdmin } from '../middleware/requireClubAdmin';
import { sendPushToUser } from '../utils/pushSender';
import { checkAndUnlockAchievements } from '../utils/achievements';
import { randomUUID } from 'crypto';

const router = Router();
const prisma = new PrismaClient();
router.use(authenticateToken);

const maskPhone = (p: string) => (p ? `${p.slice(0, 2)}*******${p.slice(-2)}` : '');

const getMembership = (clubId: number, userId: number) =>
  prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } });

const isPlatformAdmin = (req: any): boolean => req.user?.role === 'admin' || req.user?.role === 'SUPER_ADMIN';

const findUserByBody = async (body: any) => {
  if (body.userId != null && body.userId !== '') {
    return prisma.user.findUnique({ where: { id: Number(body.userId) } });
  }
  if (body.phone) {
    return prisma.user.findUnique({ where: { phone: String(body.phone).trim() } });
  }
  return null;
};

// GET / — мои клубы
router.get('/', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const memberships = await prisma.clubMember.findMany({
      where: { userId, club: { status: 'active' } },
      include: { club: true },
      orderBy: { joinedAt: 'desc' },
    });
    const clubs = await Promise.all(memberships.map(async (m) => {
      const unreadEventsCount = await prisma.clubEvent.count({
        where: { clubId: m.clubId, createdAt: { gt: m.joinedAt } },
      });
      return {
        id: m.club.id,
        name: m.club.name,
        coverImage: m.club.coverImage,
        role: m.role,
        unreadEventsCount,
      };
    }));
    res.json({ success: true, clubs });
  } catch (err) {
    console.error('Clubs list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /join-by-code — вступление по коду приглашения (кнопка «+ Вступить по коду»)
router.post('/join-by-code', async (req: any, res: Response) => {
  try {
    const code = String(req.body.code || '').trim();
    if (!code) return res.status(400).json({ success: false, message: 'Введите код приглашения' });
    const club = await prisma.club.findUnique({ where: { inviteCode: code } });
    if (!club || club.status !== 'active') {
      return res.status(404).json({ success: false, message: 'Клуб с таким кодом не найден' });
    }
    const existing = await getMembership(club.id, req.user.userId);
    if (existing) return res.status(400).json({ success: false, message: 'Вы уже состоите в этом клубе' });
    await prisma.clubMember.create({ data: { clubId: club.id, userId: req.user.userId, role: 'member' } });
    res.json({ success: true, clubId: club.id, name: club.name });
  } catch (err) {
    console.error('Club join-by-code error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id — детали клуба (только участники)
router.get('/:id', async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const userId = req.user.userId;
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.status !== 'active') return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const member = await getMembership(clubId, userId);
    if (!member && !isPlatformAdmin(req)) {
      return res.status(403).json({ success: false, message: 'Клуб доступен только участникам' });
    }
    const membersCount = await prisma.clubMember.count({ where: { clubId } });
    const events = await prisma.clubEvent.findMany({
      where: { clubId, date: { gte: new Date() } },
      orderBy: { date: 'asc' },
      include: { tickets: { where: { userId, status: { not: 'CANCELLED' } }, select: { id: true } } },
    });
    res.json({
      success: true,
      club: {
        id: club.id,
        name: club.name,
        description: club.description,
        coverImage: club.coverImage,
        membersCount,
        myRole: member?.role ?? null,
        inviteCode: member?.role === 'admin' || isPlatformAdmin(req) ? club.inviteCode : undefined,
        upcomingEvents: events.map((e) => ({
          id: e.id, title: e.title, description: e.description, date: e.date,
          location: e.location, ticketPrice: e.ticketPrice, hasTicket: e.tickets.length > 0,
        })),
      },
    });
  } catch (err) {
    console.error('Club details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/join — вступление по коду приглашения этого клуба
router.post('/:id/join', async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.status !== 'active') return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const code = String(req.body.inviteCode || '').trim();
    if (!club.inviteCode || code !== club.inviteCode) {
      return res.status(403).json({ success: false, message: 'Вступление только по приглашению — нужен код клуба' });
    }
    const existing = await getMembership(clubId, req.user.userId);
    if (existing) return res.status(400).json({ success: false, message: 'Вы уже состоите в этом клубе' });
    await prisma.clubMember.create({ data: { clubId, userId: req.user.userId, role: 'member' } });
    res.json({ success: true });
  } catch (err) {
    console.error('Club join error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/invite — пригласить участника (управляющий клуба)
router.post('/:id/invite', requireClubAdmin, async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.status !== 'active') return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const target = await findUserByBody(req.body);
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    const existing = await getMembership(clubId, target.id);
    if (existing) return res.status(400).json({ success: false, message: 'Пользователь уже состоит в клубе' });
    await prisma.clubMember.create({ data: { clubId, userId: target.id, role: 'member' } });
    await sendPushToUser(target.id, 'Билеты', `Вас пригласили в клуб «${club.name}». Откройте Билеты → Клубы.`);
    res.json({ success: true });
  } catch (err) {
    console.error('Club invite error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id/members — участники (управляющий клуба)
router.get('/:id/members', requireClubAdmin, async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const members = await prisma.clubMember.findMany({
      where: { clubId },
      include: { user: { select: { id: true, phone: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    res.json({
      success: true,
      members: members.map((m) => ({
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt,
        phone: m.userId === req.user.userId ? m.user.phone : maskPhone(m.user.phone),
      })),
    });
  } catch (err) {
    console.error('Club members error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/events — создать событие клуба (управляющий)
router.post('/:id/events', requireClubAdmin, async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.status !== 'active') return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const { title, description, date, location, ticketPrice } = req.body;
    if (!title || String(title).trim().length < 3 || String(title).trim().length > 120) {
      return res.status(400).json({ success: false, message: 'Название: от 3 до 120 символов' });
    }
    const eventDate = new Date(date);
    if (!date || Number.isNaN(eventDate.getTime()) || eventDate.getTime() <= Date.now()) {
      return res.status(400).json({ success: false, message: 'Дата события должна быть в будущем' });
    }
    const price = ticketPrice == null || ticketPrice === '' ? 0 : Number(ticketPrice);
    if (!Number.isInteger(price) || price < 0) {
      return res.status(400).json({ success: false, message: 'Цена билета: целое число ≥ 0 (0 = бесплатно)' });
    }
    const event = await prisma.clubEvent.create({
      data: {
        clubId,
        title: String(title).trim(),
        description: description ? String(description).trim() : null,
        date: eventDate,
        location: location ? String(location).trim() : null,
        ticketPrice: price,
      },
    });
    // Уведомляем участников о новом событии
    const members = await prisma.clubMember.findMany({ where: { clubId }, select: { userId: true } });
    for (const m of members) {
      if (m.userId !== req.user.userId) {
        await sendPushToUser(m.userId, 'Билеты', `Новое событие клуба «${club.name}»: ${event.title}`);
      }
    }
    res.json({ success: true, event });
  } catch (err) {
    console.error('Club event create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id/events — события клуба (только участники)
router.get('/:id/events', async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const member = await getMembership(clubId, req.user.userId);
    if (!member && !isPlatformAdmin(req)) {
      return res.status(403).json({ success: false, message: 'События клуба видны только участникам' });
    }
    const events = await prisma.clubEvent.findMany({
      where: { clubId },
      orderBy: { date: 'asc' },
      include: { tickets: { where: { userId: req.user.userId, status: { not: 'CANCELLED' } }, select: { id: true } } },
    });
    res.json({
      success: true,
      events: events.map((e) => ({
        id: e.id, title: e.title, description: e.description, date: e.date,
        location: e.location, ticketPrice: e.ticketPrice, visibility: e.visibility,
        createdAt: e.createdAt, hasTicket: e.tickets.length > 0,
      })),
    });
  } catch (err) {
    console.error('Club events error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/events/:eventId/buy — билет на событие клуба (только участники)
router.post('/:id/events/:eventId/buy', async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const eventId = Number(req.params.eventId);
    const userId = req.user.userId;
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.status !== 'active') return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const member = await getMembership(clubId, userId);
    if (!member) {
      return res.status(403).json({ success: false, message: `Доступно только участникам клуба «${club.name}»` });
    }
    const event = await prisma.clubEvent.findUnique({ where: { id: eventId } });
    if (!event || event.clubId !== clubId) return res.status(404).json({ success: false, message: 'Событие не найдено' });
    if (event.date.getTime() <= Date.now()) {
      return res.status(400).json({ success: false, message: 'Событие уже началось — покупка недоступна' });
    }
    const bonusAmount = Number(req.body.bonusAmount ?? 0);
    if (!Number.isInteger(bonusAmount) || bonusAmount < 0) {
      return res.status(400).json({ success: false, message: 'Некорректная сумма бонусов' });
    }
    if (bonusAmount > event.ticketPrice) {
      return res.status(400).json({ success: false, message: 'Сумма бонусов не может превышать стоимость билета' });
    }
    const existing = await prisma.ticket.findUnique({ where: { userId_clubEventId: { userId, clubEventId: eventId } } });
    if (existing && existing.status !== 'CANCELLED') {
      return res.status(400).json({ success: false, message: 'У вас уже есть билет на это событие' });
    }

    const ticket = await prisma.$transaction(async (tx) => {
      if (existing) {
        // Переиспользуем отменённый билет (unique userId+clubEventId)
        if (bonusAmount > 0) {
          const wallet = await tx.wallet.findUnique({ where: { userId } });
          if (!wallet || wallet.balance < bonusAmount) throw new Error('Недостаточно бонусов на балансе');
          await tx.wallet.update({ where: { userId }, data: { balance: { decrement: bonusAmount } } });
          await tx.transaction.create({
            data: {
              walletId: wallet.id, amount: -bonusAmount, type: 'TICKET_PURCHASE',
              description: `Списание бонусов за билет: ${event.title}`,
              totalAmount: event.ticketPrice, paidWithBonuses: bonusAmount, realMoneyAmount: event.ticketPrice - bonusAmount,
              status: 'AVAILABLE', referenceId: `club_ticket_req_${eventId}`,
            },
          });
        }
        return tx.ticket.update({ where: { id: existing.id }, data: { status: 'ACTIVE', qrCode: randomUUID(), scannedAt: null, scannedById: null } });
      }
      if (bonusAmount > 0) {
        let wallet = await tx.wallet.findUnique({ where: { userId } });
        if (!wallet) wallet = await tx.wallet.create({ data: { userId, balance: 0 } });
        if (wallet.balance < bonusAmount) throw new Error('Недостаточно бонусов на балансе');
        await tx.wallet.update({ where: { userId }, data: { balance: { decrement: bonusAmount } } });
        await tx.transaction.create({
          data: {
            walletId: wallet.id, amount: -bonusAmount, type: 'TICKET_PURCHASE',
            description: `Списание бонусов за билет: ${event.title}`,
            totalAmount: event.ticketPrice, paidWithBonuses: bonusAmount, realMoneyAmount: event.ticketPrice - bonusAmount,
            status: 'AVAILABLE', referenceId: `club_ticket_req_${eventId}`,
          },
        });
      }
      return tx.ticket.create({ data: { userId, clubEventId: eventId, qrCode: randomUUID(), status: 'ACTIVE' } });
    });
    await sendPushToUser(userId, 'Билеты', `Вы получили билет на событие клуба «${club.name}»: ${event.title}`);
    const unlocked = await checkAndUnlockAchievements(userId, 'ticket_purchased');
    res.json({
      success: true, message: 'Билет успешно приобретен', ticket,
      details: { ticketPrice: event.ticketPrice, paidWithBonuses: bonusAmount, realMoneyCharged: event.ticketPrice - bonusAmount },
      unlockedAchievements: unlocked,
    });
  } catch (err: any) {
    console.error('Club ticket buy error:', err);
    if (err.message?.includes('Недостаточно бонусов')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Ошибка сервера при покупке билета' });
  }
});

// POST /:id/leave — покинуть клуб
router.post('/:id/leave', async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const member = await getMembership(clubId, req.user.userId);
    if (!member) return res.status(400).json({ success: false, message: 'Вы не состоите в этом клубе' });
    await prisma.clubMember.delete({ where: { id: member.id } });
    res.json({ success: true });
  } catch (err) {
    console.error('Club leave error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /:id/members/:userId — исключить участника (управляющий)
router.delete('/:id/members/:userId', requireClubAdmin, async (req: any, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    if (targetUserId === req.user.userId) {
      return res.status(400).json({ success: false, message: 'Чтобы выйти из клуба, используйте «Покинуть клуб»' });
    }
    const member = await getMembership(clubId, targetUserId);
    if (!member) return res.status(404).json({ success: false, message: 'Участник не найден' });
    await prisma.clubMember.delete({ where: { id: member.id } });
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    await sendPushToUser(targetUserId, 'Билеты', `Вы исключены из клуба «${club?.name ?? ''}»`);
    res.json({ success: true });
  } catch (err) {
    console.error('Club kick error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;