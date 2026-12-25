import { Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// 🆕 26.docx: управление клубом доступно только его управляющему (ClubMember.role = admin).
// Суперадмин платформы тоже имеет доступ. Ожидает authenticateToken перед собой.
export const requireClubAdmin = async (req: any, res: Response, next: NextFunction) => {
  try {
    const clubId = Number(req.params.id);
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Не авторизован' });
    if (req.user.role === 'admin' || req.user.role === 'SUPER_ADMIN') return next();
    const member = await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } });
    if (!member || member.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Доступно только управляющему клуба' });
    }
    next();
  } catch (err) {
    console.error('requireClubAdmin error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
};