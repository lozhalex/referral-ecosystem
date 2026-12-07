import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/authenticateToken';
import { ROLES } from '../constants/roles';

const router = Router();
const prisma = new PrismaClient();

const UPLOAD_DIR = path.join(__dirname, '../../uploads/housing-service');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG/PNG'));
  },
});

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const isMaster = (req: any) => req.user?.role === ROLES.HOUSING_MASTER;

// GET /categories — активные категории (доступно всем)
router.get('/categories', async (_req: Request, res: Response) => {
  try {
    const categories = await prisma.housingServiceCategory.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } });
    res.json({ success: true, categories });
  } catch (err) {
    console.error('Categories error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /upload — загрузка фото (multer)
router.post('/upload', authenticateToken, upload.single('photo'), async (req: any, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });
    const filename = `${uuidv4()}.jpg`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer);
    res.json({ success: true, filename });
  } catch (err) {
    console.error('Housing upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки фото' });
  }
});

// POST /requests — создать заявку (лимиты: 2/день, срочно+критично 1/день)
router.post('/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { cityId, categoryId, address, description, priority = 'normal', budget, photos = [] } = req.body;
    if (!cityId || !categoryId || !address || !description) {
      return res.status(400).json({ success: false, message: 'Заполните город, категорию, адрес и описание' });
    }
    if (!['normal', 'urgent', 'critical'].includes(priority)) {
      return res.status(400).json({ success: false, message: 'Некорректный приоритет' });
    }
    const since = startOfDay();
    const todayCount = await prisma.housingServiceRequest.count({ where: { userId, createdAt: { gte: since } } });
    if (todayCount >= 2) {
      return res.status(429).json({ success: false, message: 'Лимит 2 заявки в день исчерпан' });
    }
    if (priority === 'urgent' || priority === 'critical') {
      const urgentCount = await prisma.housingServiceRequest.count({ where: { userId, createdAt: { gte: since }, priority: { in: ['urgent', 'critical'] } } });
      if (urgentCount >= 1) {
        return res.status(429).json({ success: false, message: 'Лимит срочных заявок (1 в день) исчерпан' });
      }
    }
    const request = await prisma.housingServiceRequest.create({
      data: {
        userId, cityId: Number(cityId), categoryId: Number(categoryId),
        address: String(address).trim(), description: String(description).trim(),
        priority, budget: budget != null ? Number(budget) : null,
        photos: { create: (photos as string[]).slice(0, 3).map(filename => ({ filename })) },
      },
      include: { photos: true, category: true, city: true },
    });
    res.json({ success: true, request });
  } catch (err) {
    console.error('Create request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /requests — мои заявки
router.get('/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const requests = await prisma.housingServiceRequest.findMany({
      where: { userId: req.user.userId },
      include: { category: true, city: true, photos: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('My requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /requests/:id — детали заявки + отклики (владелец)
router.get('/requests/:id', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.housingServiceRequest.findUnique({
      where: { id },
      include: {
        category: true, city: true, photos: true,
        responses: { include: { master: { select: { id: true, phone: true, housingMasterProfile: { include: { categories: { include: { category: true } } } } } } } },
      },
    });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    res.json({ success: true, request });
  } catch (err) {
    console.error('Request details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/accept-response — принять отклик мастера
router.post('/requests/:id/accept-response', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { masterId } = req.body;
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['created', 'has_responses'].includes(request.status)) return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    const response = await prisma.housingServiceResponse.findUnique({ where: { requestId_masterId: { requestId: id, masterId: Number(masterId) } } });
    if (!response) return res.status(400).json({ success: false, message: 'Отклик не найден' });
    const updated = await prisma.housingServiceRequest.update({ where: { id }, data: { status: 'accepted', acceptedMasterId: Number(masterId) } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Accept response error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/complete — отметить выполненной
router.post('/requests/:id/complete', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    const updated = await prisma.housingServiceRequest.update({ where: { id }, data: { status: 'completed' } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Complete request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/reject-master — жалоба → модерация
router.post('/requests/:id/reject-master', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!reason || String(reason).trim().length < 5) return res.status(400).json({ success: false, message: 'Опишите причину (минимум 5 символов)' });
    const dispute = await prisma.housingServiceDispute.create({ data: { requestId: id, raisedBy: req.user.userId, reason: String(reason).trim() } });
    res.json({ success: true, dispute });
  } catch (err) {
    console.error('Reject master error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === МАСТЕР ===
// GET /master/requests — заявки в городе мастера
router.get('/master/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: 'Доступно только мастерам' });
    const profile = await prisma.housingMasterProfile.findUnique({ where: { userId: req.user.userId } });
    if (!profile) return res.status(400).json({ success: false, message: 'Профиль мастера не найден' });
    const requests = await prisma.housingServiceRequest.findMany({
      where: { cityId: profile.cityId, status: { in: ['created', 'has_responses'] } },
      include: { category: true, city: true, photos: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('Master requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /master/requests/:id/respond — откликнуться (лимит 5/день, не своя заявка)
router.post('/master/requests/:id/respond', authenticateToken, async (req: any, res: Response) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: 'Доступно только мастерам' });
    const id = Number(req.params.id);
    const masterId = req.user.userId;
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (request.userId === masterId) return res.status(400).json({ success: false, message: 'Нельзя откликаться на свою заявку' });
    if (!['created', 'has_responses'].includes(request.status)) return res.status(400).json({ success: false, message: 'Заявка недоступна для отклика' });
    const since = startOfDay();
    const todayCount = await prisma.housingServiceResponse.count({ where: { masterId, createdAt: { gte: since } } });
    if (todayCount >= 5) return res.status(429).json({ success: false, message: 'Лимит 5 откликов в день исчерпан' });
    const existing = await prisma.housingServiceResponse.findUnique({ where: { requestId_masterId: { requestId: id, masterId } } });
    if (existing) return res.status(400).json({ success: false, message: 'Вы уже откликнулись' });
    const response = await prisma.housingServiceResponse.create({ data: { requestId: id, masterId, message: req.body.message ? String(req.body.message).trim() : null } });
    if (request.status === 'created') await prisma.housingServiceRequest.update({ where: { id }, data: { status: 'has_responses' } });
    res.json({ success: true, response });
  } catch (err) {
    console.error('Respond error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /master/profile
router.get('/master/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: 'Доступно только мастерам' });
    const profile = await prisma.housingMasterProfile.findUnique({
      where: { userId: req.user.userId },
      include: { city: true, categories: { include: { category: true } } },
    });
    res.json({ success: true, profile });
  } catch (err) {
    console.error('Master profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /master/profile — обновление (лимит 12ч, редактирование → pending)
router.put('/master/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: 'Доступно только мастерам' });
    const profile = await prisma.housingMasterProfile.findUnique({ where: { userId: req.user.userId } });
    if (!profile) return res.status(404).json({ success: false, message: 'Профиль не найден' });
    if (profile.lastEditedAt && Date.now() - new Date(profile.lastEditedAt).getTime() < 12 * 3600000) {
      return res.status(429).json({ success: false, message: 'Редактировать профиль можно раз в 12 часов' });
    }
    const { cityId, ratePerHour, experience, categoryIds } = req.body;
    const data: any = { lastEditedAt: new Date(), status: 'pending' };
    if (cityId != null) data.cityId = Number(cityId);
    if (ratePerHour != null) data.ratePerHour = Number(ratePerHour);
    if (experience !== undefined) data.experience = experience ? String(experience).trim() : null;
    const updated = await prisma.housingMasterProfile.update({ where: { id: profile.id }, data });
    if (Array.isArray(categoryIds)) {
      await prisma.housingMasterCategory.deleteMany({ where: { profileId: profile.id } });
      await prisma.housingMasterCategory.createMany({ data: categoryIds.map((cid: number) => ({ profileId: profile.id, categoryId: Number(cid) })) });
    }
    res.json({ success: true, profile: updated, message: 'Профиль обновлён и отправлен на повторную модерацию' });
  } catch (err) {
    console.error('Update master profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /master/apply — заявка на верификацию
router.post('/master/apply', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { cityId, categoryIds, ratePerHour, experience } = req.body;
    if (!cityId || !Array.isArray(categoryIds) || categoryIds.length === 0 || ratePerHour == null) {
      return res.status(400).json({ success: false, message: 'Укажите город, категории и расценку' });
    }
    const pending = await prisma.housingMasterApplication.findFirst({ where: { userId, status: 'pending' } });
    if (pending) return res.status(400).json({ success: false, message: 'У вас уже есть заявка на рассмотрении' });
    const application = await prisma.housingMasterApplication.create({
      data: { userId, cityId: Number(cityId), categoryIds: JSON.stringify(categoryIds), ratePerHour: Number(ratePerHour), experience: experience ? String(experience).trim() : null },
    });
    res.json({ success: true, application });
  } catch (err) {
    console.error('Master apply error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /master/application-status
router.get('/master/application-status', authenticateToken, async (req: any, res: Response) => {
  try {
    const application = await prisma.housingMasterApplication.findFirst({ where: { userId: req.user.userId }, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, application });
  } catch (err) {
    console.error('Application status error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;