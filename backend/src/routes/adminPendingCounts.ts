// 🆕 25.docx: счётчики pending-заявок для бейджей в админке
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';

const router = Router();
const prisma = new PrismaClient();

router.get('/pending-counts', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [houses, tutors, projects, housingMasters, supportTickets] = await Promise.all([
      // Дома со статусом pending
      prisma.house.count({ where: { status: 'pending' } }),

      // Анкеты репетиторов со статусом pending
      prisma.tutorProfile.count({ where: { status: 'pending' } }),

      // Проекты на модерации
      prisma.project.count({ where: { status: 'pending' } }),

      // Заявки мастеров ЖКХ со статусом pending
      prisma.housingMasterApplication.count({ where: { status: 'pending' } }),

      // Тикеты поддержки со статусом open/new
      prisma.supportTicket.count({ where: { status: { in: ['open', 'new'] } } })
    ]);

    res.json({
      success: true,
      counts: {
        houses,
        tutors,
        projects,
        housingMasters,
        supportTickets
      }
    });
  } catch (error) {
    console.error('Error fetching pending counts:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;