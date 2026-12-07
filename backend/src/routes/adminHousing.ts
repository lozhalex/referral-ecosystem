import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken);
router.use(requireAdmin);

// === ГОРОДА ===
router.post('/cities', async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Укажите название города' });
    const city = await prisma.city.upsert({ where: { name: String(name).trim() }, update: { isActive: true }, create: { name: String(name).trim() } });
    res.json({ success: true, city });
  } catch (err) {
    console.error('Add city error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.delete('/cities/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    await prisma.city.update({ where: { id }, data: { isActive: false } });
    res.json({ success: true });
  } catch (err) {
    console.error('Delete city error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === КАТЕГОРИИ ===
router.post('/housing-service/categories', async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Укажите название категории' });
    const category = await prisma.housingServiceCategory.upsert({ where: { name: String(name).trim() }, update: { isActive: true }, create: { name: String(name).trim() } });
    res.json({ success: true, category });
  } catch (err) {
    console.error('Add category error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.delete('/housing-service/categories/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    await prisma.housingServiceCategory.update({ where: { id }, data: { isActive: false } });
    res.json({ success: true });
  } catch (err) {
    console.error('Delete category error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === ЗАЯВКИ НА ВЕРИФИКАЦИЮ МАСТЕРОВ ===
router.get('/housing-service/applications', async (_req: Request, res: Response) => {
  try {
    const applications = await prisma.housingMasterApplication.findMany({
      include: { user: { select: { id: true, phone: true } }, city: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, applications });
  } catch (err) {
    console.error('Applications error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/housing-service/applications/:id/approve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const application = await prisma.housingMasterApplication.findUnique({ where: { id } });
    if (!application || application.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });

    const parsed = JSON.parse(application.categoryIds);
    const cats = parsed.map((item: any) => typeof item === 'number'
      ? { categoryId: item, pricePerHour: application.ratePerHour }
      : { categoryId: Number(item.categoryId), pricePerHour: Number(item.pricePerHour) });
    await prisma.$transaction(async (tx) => {
      const profile = await tx.housingMasterProfile.upsert({
        where: { userId: application.userId },
        update: { cityId: application.cityId, ratePerHour: application.ratePerHour, experience: application.experience, status: 'approved' },
        create: { userId: application.userId, cityId: application.cityId, ratePerHour: application.ratePerHour, experience: application.experience, status: 'approved' },
      });
      await tx.housingMasterCategory.deleteMany({ where: { profileId: profile.id } });
      await tx.housingMasterCategory.createMany({ data: cats.map((c: any) => ({ profileId: profile.id, categoryId: c.categoryId, pricePerHour: c.pricePerHour })) });
      // Подход 3: «мастер» = одобренный профиль, поле user.role НЕ изменяем
      await tx.housingMasterApplication.update({ where: { id }, data: { status: 'approved' } });
    });
    res.json({ success: true, message: 'Мастер одобрен, профиль создан' });
  } catch (err) {
    console.error('Approve application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/housing-service/applications/:id/reject', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 5) return res.status(400).json({ success: false, message: 'Укажите причину отклонения (минимум 5 символов)' });
    const application = await prisma.housingMasterApplication.findUnique({ where: { id } });
    if (!application || application.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.housingMasterApplication.update({ where: { id }, data: { status: 'rejected', rejectReason: String(reason).trim() } });
    res.json({ success: true });
  } catch (err) {
    console.error('Reject application error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === СПОРЫ ===
router.get('/housing-service/disputes', async (_req: Request, res: Response) => {
  try {
    const disputes = await prisma.housingServiceDispute.findMany({
      where: { status: 'open' },
      include: { request: { include: { category: true, city: true, user: { select: { id: true, phone: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, disputes });
  } catch (err) {
    console.error('Disputes error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/housing-service/disputes/:id/resolve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { resolution, requestStatus } = req.body;
    if (!resolution || String(resolution).trim().length < 5) return res.status(400).json({ success: false, message: 'Опишите решение (минимум 5 символов)' });
    const dispute = await prisma.housingServiceDispute.findUnique({ where: { id } });
    if (!dispute || dispute.status !== 'open') return res.status(400).json({ success: false, message: 'Спор не найден или уже решён' });
    await prisma.$transaction(async (tx) => {
      await tx.housingServiceDispute.update({ where: { id }, data: { status: 'resolved', resolution: String(resolution).trim(), resolvedBy: req.user.userId } });
      if (requestStatus && ['completed', 'cancelled'].includes(requestStatus)) {
        await tx.housingServiceRequest.update({ where: { id: dispute.requestId }, data: { status: requestStatus } });
      }
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Resolve dispute error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === ЗАЯВКИ НА ДОБАВЛЕНИЕ КАТЕГОРИИ ===
router.get('/housing-service/category-requests', async (_req: Request, res: Response) => {
  try {
    const requests = await prisma.housingCategoryRequest.findMany({
      include: { user: { select: { id: true, phone: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('Category requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/housing-service/category-requests/:id/approve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.housingCategoryRequest.findUnique({ where: { id } });
    if (!request || request.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.$transaction(async (tx) => {
      await tx.housingServiceCategory.upsert({ where: { name: request.name }, update: { isActive: true }, create: { name: request.name } });
      await tx.housingCategoryRequest.update({ where: { id }, data: { status: 'approved' } });
    });
    res.json({ success: true, message: 'Категория создана' });
  } catch (err) {
    console.error('Approve category request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/housing-service/category-requests/:id/reject', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.housingCategoryRequest.findUnique({ where: { id } });
    if (!request || request.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.housingCategoryRequest.update({ where: { id }, data: { status: 'rejected' } });
    res.json({ success: true });
  } catch (err) {
    console.error('Reject category request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;