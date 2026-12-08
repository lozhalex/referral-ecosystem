import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken);
router.use(requireAdmin);

// Назначить организатора мероприятий
router.post('/users/:userId/organizer', async (req: any, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = req.user.userId;

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });

    const existing = await prisma.eventOrganizer.findUnique({ where: { userId } });
    if (existing && existing.status === 'approved') {
      return res.status(409).json({ success: false, message: 'Пользователь уже является организатором' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.eventOrganizer.upsert({
        where: { userId },
        update: { status: 'approved' },
        create: { userId, status: 'approved' },
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'assign_organizer',
          newData: JSON.stringify({ userId }),
        },
      });
    });

    res.json({ success: true, message: 'Организатор назначен' });
  } catch (err) {
    console.error('Assign organizer error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Отозвать организатора мероприятий
router.post('/organizers/:userId/revoke', async (req: any, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = req.user.userId;

    const organizer = await prisma.eventOrganizer.findUnique({ where: { userId } });
    if (!organizer || organizer.status !== 'approved') {
      return res.status(400).json({ success: false, message: 'Пользователь не является организатором' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.eventOrganizer.update({
        where: { userId },
        data: { status: 'revoked' },
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'revoke_organizer',
          newData: JSON.stringify({ userId }),
        },
      });
    });

    res.json({ success: true, message: 'Организатор отозван' });
  } catch (err) {
    console.error('Revoke organizer error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;