import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

// GET /api/cities — список активных городов (доступно всем)
router.get('/', async (_req: Request, res: Response) => {
  try {
    const cities = await prisma.city.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
    res.json({ success: true, cities });
  } catch (err) {
    console.error('Cities list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;