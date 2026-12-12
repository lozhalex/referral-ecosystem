import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

export const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  const role = (req as any).user?.role;
  if (role !== 'admin' && role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'Доступ запрещён. Требуются права администратора.'
    });
  }
  next();
};

export const requireSuperAdmin = (req: Request, res: Response, next: NextFunction) => {
  const role = (req as any).user?.role;
  if (role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'Доступ запрещён. Требуются права супер-администратора.'
    });
  }
  next();
};

// 🆕 Middleware для управления мероприятиями — async, проверка через таблицу EventOrganizer
export const requireEventsAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const role = (req as any).user?.role;
    const userId = (req as any).user?.userId;
    // Админ всегда имеет доступ
    if (role === 'admin' || role === 'SUPER_ADMIN') {
      return next();
    }
    // Проверяем через таблицу EventOrganizer
    const organizer = await prisma.eventOrganizer.findUnique({ where: { userId } });
    if (organizer?.status === 'approved') {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: 'Доступ запрещён. Требуются права организатора мероприятий.'
    });
  } catch (err) {
    console.error('requireEventsAdmin error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при проверке прав' });
  }
};

// 🆕 Middleware для операций с конкретным мероприятием (редактирование, афиша, контролёры)
// Проверяет: админ → ок; организатор → только свои мероприятия (event.organizerId === userId)
export const requireEventOwner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const role = (req as any).user?.role;
    const userId = (req as any).user?.userId;
    if (role === 'admin' || role === 'SUPER_ADMIN') {
      return next();
    }
    const organizer = await prisma.eventOrganizer.findUnique({ where: { userId } });
    if (!organizer || organizer.status !== 'approved') {
      return res.status(403).json({
        success: false,
        message: 'Доступ запрещён. Требуются права организатора мероприятий.'
      });
    }
    const eventId = Number(req.params.id || req.params.eventId);
    if (eventId) {
      const event = await prisma.event.findUnique({ where: { id: eventId } });
      if (!event || event.organizerId !== userId) {
        return res.status(403).json({
          success: false,
          message: 'Доступ запрещён. Вы можете редактировать только свои мероприятия.'
        });
      }
    }
    next();
  } catch (err) {
    console.error('requireEventOwner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при проверке прав' });
  }
};