import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const requireController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!(req as any).user) {
      return res.status(401).json({ success: false, message: 'Требуется авторизация' });
    }

    const role = (req as any).user.role;
    const userId = (req as any).user.userId;

    // Админ всегда имеет доступ
    if (role === 'admin' || role === 'SUPER_ADMIN') {
      return next();
    }

    // Получаем eventId из params или body
    const eventId = Number(req.params.eventId || req.body.eventId);

    if (!eventId) {
      return res.status(400).json({ success: false, message: 'eventId обязателен' });
    }

    // Проверяем запись EventController
    const controller = await prisma.eventController.findUnique({
      where: { eventId_userId: { eventId, userId } }
    });

    if (!controller) {
      return res.status(403).json({
        success: false,
        message: 'Доступ запрещён. Вы не назначены контролёром на это мероприятие.'
      });
    }

    next();
  } catch (err) {
    console.error('requireController error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при проверке прав' });
  }
};