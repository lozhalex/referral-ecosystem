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
    const trimmed = String(name).trim();
    const exists = await prisma.city.findUnique({ where: { name: trimmed } });
    if (exists) return res.status(409).json({ success: false, message: 'Город уже существует' });
    const city = await prisma.city.create({ data: { name: trimmed } });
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
    const trimmed = String(name).trim();
    const exists = await prisma.housingServiceCategory.findUnique({ where: { name: trimmed } });
    if (exists) return res.status(409).json({ success: false, message: 'Категория уже существует' });
    const category = await prisma.housingServiceCategory.create({ data: { name: trimmed } });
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
    const disputes = await prisma.serviceDispute.findMany({
      where: { moduleId: 'housing', status: 'open' },
      orderBy: { createdAt: 'desc' },
    });
    // Загружаем request отдельно (в ServiceDispute нет relation)
    const withRequests = await Promise.all(disputes.map(async (d) => {
      const request = await prisma.housingServiceRequest.findUnique({
        where: { id: d.requestId },
        include: { category: true, city: true, user: { select: { id: true, phone: true } } },
      });
      return { ...d, request };
    }));
    res.json({ success: true, disputes: withRequests });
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
    const dispute = await prisma.serviceDispute.findUnique({ where: { id } });
    if (!dispute || dispute.status !== 'open') return res.status(400).json({ success: false, message: 'Спор не найден или уже решён' });
    if (dispute.moduleId !== 'housing') return res.status(400).json({ success: false, message: 'Спор не относится к модулю жилья' });
    await prisma.$transaction(async (tx) => {
      await tx.serviceDispute.update({ where: { id }, data: { status: 'resolved', resolution: String(resolution).trim(), resolvedBy: req.user.userId } });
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

// === ПРЯМОЕ НАЗНАЧЕНИЕ МАСТЕРА АДМИНИСТРАТОРОМ (без заявки) ===
router.post('/housing-service/users/:userId/master-profile', async (req: any, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = req.user.userId;
    const { cityId, categories, experience } = req.body;
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    if (!cityId || !Array.isArray(categories) || categories.length === 0) {
      return res.status(400).json({ success: false, message: 'Укажите город и хотя бы одну категорию' });
    }
    const city = await prisma.city.findUnique({ where: { id: Number(cityId) } });
    if (!city || !city.isActive) return res.status(400).json({ success: false, message: 'Город не найден или неактивен' });
    const norm = categories.map((c: any) => ({ categoryId: Number(c.categoryId), pricePerHour: Number(c.pricePerHour) }));
    if (norm.some((c: any) => !c.categoryId || Number.isNaN(c.pricePerHour) || c.pricePerHour < 100)) {
      return res.status(400).json({ success: false, message: 'Расценка каждой категории должна быть не менее 100 ₽' });
    }
    const catIds = norm.map((c: any) => c.categoryId);
    const validCats = await prisma.housingServiceCategory.count({ where: { id: { in: catIds }, isActive: true } });
    if (validCats !== catIds.length) return res.status(400).json({ success: false, message: 'Некоторые категории не найдены или неактивны' });
    const exp = experience ? String(experience).trim() : null;
    if (exp && exp.length > 500) return res.status(400).json({ success: false, message: 'Опыт — не более 500 символов' });
    const existing = await prisma.housingMasterProfile.findUnique({ where: { userId } });
    if (existing && existing.status === 'approved') {
      return res.status(409).json({ success: false, message: 'У пользователя уже есть активный профиль мастера' });
    }
    const ratePerHour = Math.round(norm.reduce((s: number, c: any) => s + c.pricePerHour, 0) / norm.length);
    const profile = await prisma.$transaction(async (tx) => {
      const p = await tx.housingMasterProfile.upsert({
        where: { userId },
        update: { cityId: Number(cityId), ratePerHour, experience: exp, status: 'approved', lastEditedAt: new Date() },
        create: { userId, cityId: Number(cityId), ratePerHour, experience: exp, status: 'approved', lastEditedAt: new Date() },
      });
      await tx.housingMasterCategory.deleteMany({ where: { profileId: p.id } });
      await tx.housingMasterCategory.createMany({ data: norm.map((c: any) => ({ profileId: p.id, categoryId: c.categoryId, pricePerHour: c.pricePerHour })) });
      await tx.domovoyAuditLog.create({
        data: {
          adminId, action: 'direct_assign_master', entityType: 'HousingMasterProfile', entityId: p.id,
          targetUserId: userId, newData: JSON.stringify({ cityId: Number(cityId), categories: norm, experience: exp }),
          justification: 'Прямое назначение администратором',
        },
      });
      return p;
    });
    res.json({ success: true, profileId: profile.id });
  } catch (err) {
    console.error('Direct assign master error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === ОТЗЫВ МАСТЕРА (с причиной) ===
router.post('/housing-service/master-profiles/:id/revoke', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const adminId = req.user.userId;
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 10 || String(reason).trim().length > 500) {
      return res.status(400).json({ success: false, message: 'Причина отзыва: от 10 до 500 символов' });
    }
    const profile = await prisma.housingMasterProfile.findUnique({ where: { id } });
    if (!profile) return res.status(404).json({ success: false, message: 'Профиль не найден' });
    if (profile.status !== 'approved') return res.status(400).json({ success: false, message: 'Отозвать можно только активный профиль' });
    await prisma.$transaction(async (tx) => {
      await tx.housingMasterProfile.update({ where: { id }, data: { status: 'revoked' } });
      await tx.domovoyAuditLog.create({
        data: {
          adminId, action: 'revoke_master', entityType: 'HousingMasterProfile', entityId: id,
          targetUserId: profile.userId, justification: String(reason).trim(),
        },
      });
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Revoke master error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;