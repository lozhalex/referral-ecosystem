import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/authenticateToken';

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
// Подход 3: мастер = наличие профиля (для операций — со статусом approved), а не роль User
const getMasterProfile = (userId: number) =>
  prisma.housingMasterProfile.findUnique({ where: { userId } });
const maskPhone = (p: string) => (p ? `${p.slice(0, 2)}*******${p.slice(-2)}` : '');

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

// GET /requests — мои заявки (?status=active → только created/has_responses/accepted)
router.get('/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const where: any = { userId: req.user.userId };
    if (req.query.status === 'active') {
      where.status = { in: ['created', 'has_responses', 'accepted'] };
    }
    const requests = await prisma.housingServiceRequest.findMany({
      where,
      include: { category: true, city: true, photos: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('My requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /requests/:id — детали заявки (владелец или откликнувшийся мастер)
router.get('/requests/:id', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const request = await prisma.housingServiceRequest.findUnique({
      where: { id },
      include: {
        category: true, city: true, photos: true,
        user: { select: { id: true, phone: true } },
        responses: {
          include: {
            master: {
              select: {
                id: true, phone: true, phoneShareConsent: true,
                housingMasterProfile: { select: { experience: true, status: true, ratePerHour: true, categories: { select: { pricePerHour: true, category: { select: { id: true, name: true } } } } } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    const isOwner = request.userId === userId;
    const myResponse = request.responses.find((r) => r.masterId === userId);
    if (!isOwner && !myResponse) return res.status(403).json({ success: false, message: 'Нет доступа' });

    // Вариант 1: телефон мастера виден владельцу только после accept И при согласии мастера
    const responses = request.responses.map((r) => {
      const phoneVisible = request.acceptedMasterId === r.masterId && !!r.master.phoneShareConsent;
      return {
        id: r.id, masterId: r.masterId, message: r.message, status: r.status, createdAt: r.createdAt,
        master: {
          id: r.master.id,
          phone: phoneVisible ? r.master.phone : maskPhone(r.master.phone),
          phoneVisible,
          experience: r.master.housingMasterProfile?.experience ?? null,
          ratePerHour: r.master.housingMasterProfile?.ratePerHour ?? null,
          categories: r.master.housingMasterProfile?.categories ?? [],
        },
      };
    });

    res.json({
      success: true,
      request: { ...request, responses, user: undefined },
      viewer: isOwner ? 'owner' : 'master',
      myResponse: myResponse ? { id: myResponse.id, status: myResponse.status, message: myResponse.message, createdAt: myResponse.createdAt } : null,
      ownerPhone: !isOwner && request.acceptedMasterId === userId ? request.user.phone : null,
    });
  } catch (err) {
    console.error('Request details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/accept-response — выбрать мастера (по responseId; остальные отклики → rejected)
router.post('/requests/:id/accept-response', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { responseId, masterId } = req.body;
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['created', 'has_responses'].includes(request.status)) return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    let response = null;
    if (responseId != null) {
      response = await prisma.housingServiceResponse.findUnique({ where: { id: Number(responseId) } });
      if (response && response.requestId !== id) response = null;
    } else if (masterId != null) {
      response = await prisma.housingServiceResponse.findUnique({ where: { requestId_masterId: { requestId: id, masterId: Number(masterId) } } });
    }
    if (!response) return res.status(400).json({ success: false, message: 'Отклик не найден' });
    const acceptedMasterId = response.masterId;
    await prisma.$transaction(async (tx) => {
      await tx.housingServiceRequest.update({ where: { id }, data: { status: 'accepted', acceptedMasterId } });
      await tx.housingServiceResponse.update({ where: { id: response.id }, data: { status: 'accepted' } });
      await tx.housingServiceResponse.updateMany({ where: { requestId: id, id: { not: response.id } }, data: { status: 'rejected' } });
    });
    const updated = await prisma.housingServiceRequest.findUnique({ where: { id } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Accept response error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/confirm — владелец подтверждает выполнение (awaiting_user_confirmation → completed)
router.post('/requests/:id/confirm', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (request.status !== 'awaiting_user_confirmation') return res.status(400).json({ success: false, message: 'Заявка не ожидает подтверждения' });
    const updated = await prisma.housingServiceRequest.update({ where: { id }, data: { status: 'completed' } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Confirm request error:', err);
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
    if (!['accepted', 'awaiting_user_confirmation'].includes(request.status)) return res.status(400).json({ success: false, message: 'Отклонить можно только после выбора мастера' });
    if (!reason || String(reason).trim().length < 5) return res.status(400).json({ success: false, message: 'Опишите причину (минимум 5 символов)' });
    const dispute = await prisma.housingServiceDispute.create({ data: { requestId: id, raisedBy: req.user.userId, reason: String(reason).trim() } });
    res.json({ success: true, dispute });
  } catch (err) {
    console.error('Reject master error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === МАСТЕР ===
// GET /master/requests — заявки в городе мастера (?count=1 → счётчик заявок без отклика мастера)
router.get('/master/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const profile = await getMasterProfile(req.user.userId);
    if (!profile || profile.status !== 'approved') return res.status(403).json({ success: false, message: 'Доступно только одобренным мастерам' });
    const cityWhere: any = { cityId: profile.cityId, status: { in: ['created', 'has_responses'] } };
    if (req.query.count === '1') {
      const count = await prisma.housingServiceRequest.count({
        where: { ...cityWhere, responses: { none: { masterId: req.user.userId } } },
      });
      return res.json({ success: true, count });
    }
    const requests = await prisma.housingServiceRequest.findMany({
      where: cityWhere,
      include: { category: true, city: true, photos: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const masterCats = await prisma.housingMasterCategory.findMany({ where: { profileId: profile.id }, select: { categoryId: true } });
    const myCatIds = new Set(masterCats.map((c) => c.categoryId));
    const respondedRows = await prisma.housingServiceResponse.findMany({ where: { masterId: req.user.userId, requestId: { in: requests.map((r) => r.id) } }, select: { requestId: true } });
    const respondedSet = new Set(respondedRows.map((r) => r.requestId));
    const withFlags = requests.map((r) => ({ ...r, responded: respondedSet.has(r.id), isMyCategory: myCatIds.has(r.categoryId) }));
    res.json({ success: true, requests: withFlags });
  } catch (err) {
    console.error('Master requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /master/requests/:id/respond — откликнуться (лимит 5/день, не своя заявка)
router.post('/master/requests/:id/respond', authenticateToken, async (req: any, res: Response) => {
  try {
    const masterId = req.user.userId;
    const masterProfile = await getMasterProfile(masterId);
    if (!masterProfile || masterProfile.status !== 'approved') return res.status(403).json({ success: false, message: 'Доступно только одобренным мастерам' });
    const id = Number(req.params.id);
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (request.userId === masterId) return res.status(400).json({ success: false, message: 'Нельзя откликаться на свою заявку' });
    if (request.cityId !== masterProfile.cityId) return res.status(400).json({ success: false, message: 'Заявка в другом городе' });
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

// POST /master/requests/:id/complete — мастер отметил выполнение → awaiting_user_confirmation + 48ч
router.post('/master/requests/:id/complete', authenticateToken, async (req: any, res: Response) => {
  try {
    const masterId = req.user.userId;
    const profile = await getMasterProfile(masterId);
    if (!profile || profile.status !== 'approved') return res.status(403).json({ success: false, message: 'Доступно только одобренным мастерам' });
    const id = Number(req.params.id);
    const request = await prisma.housingServiceRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (request.acceptedMasterId !== masterId) return res.status(403).json({ success: false, message: 'Отметить выполнение может только выбранный мастер' });
    if (request.status !== 'accepted') return res.status(400).json({ success: false, message: 'Заявка не в статусе «принята»' });
    const confirmDeadline = new Date(Date.now() + 48 * 3600000);
    const updated = await prisma.housingServiceRequest.update({ where: { id }, data: { status: 'awaiting_user_confirmation', confirmDeadline } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Master complete error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /master/profile
router.get('/master/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    const profile = await prisma.housingMasterProfile.findUnique({
      where: { userId: req.user.userId },
      include: { city: true, categories: { include: { category: true } } },
    });
    if (!profile) return res.status(403).json({ success: false, message: 'Профиль мастера не найден' });
    res.json({ success: true, profile });
  } catch (err) {
    console.error('Master profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /master/profile — обновление (лимит 12ч, редактирование → pending)
router.put('/master/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    const profile = await getMasterProfile(req.user.userId);
    if (!profile) return res.status(404).json({ success: false, message: 'Профиль не найден' });
    if (profile.lastEditedAt && Date.now() - new Date(profile.lastEditedAt).getTime() < 12 * 3600000) {
      return res.status(429).json({ success: false, message: 'Редактировать профиль можно раз в 12 часов' });
    }
    const { cityId, ratePerHour, experience, categoryIds, categories } = req.body;
    const data: any = { lastEditedAt: new Date(), status: 'pending' };
    if (cityId != null) data.cityId = Number(cityId);
    if (ratePerHour != null) data.ratePerHour = Number(ratePerHour);
    if (experience !== undefined) data.experience = experience ? String(experience).trim() : null;
    const updated = await prisma.housingMasterProfile.update({ where: { id: profile.id }, data });
    const catInput = Array.isArray(categories) ? categories : (Array.isArray(categoryIds) ? categoryIds : null);
    if (catInput) {
      const rows = catInput.map((item: any) => typeof item === 'number'
        ? { profileId: profile.id, categoryId: item, pricePerHour: Number(ratePerHour ?? profile.ratePerHour) }
        : { profileId: profile.id, categoryId: Number(item.categoryId), pricePerHour: Number(item.pricePerHour) });
      await prisma.housingMasterCategory.deleteMany({ where: { profileId: profile.id } });
      await prisma.housingMasterCategory.createMany({ data: rows });
    }
    res.json({ success: true, profile: updated, message: 'Профиль обновлён и отправлен на повторную модерацию' });
  } catch (err) {
    console.error('Update master profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /master/apply — заявка на верификацию (категории с расценками, Подход 3)
router.post('/master/apply', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { cityId, categories, categoryIds, ratePerHour, experience, phoneShareConsent } = req.body;

    const rawCats = Array.isArray(categories) ? categories : (Array.isArray(categoryIds) ? categoryIds : null);
    if (!cityId || !rawCats || rawCats.length === 0) {
      return res.status(400).json({ success: false, message: 'Укажите город и хотя бы одну категорию' });
    }
    const norm = rawCats.map((item: any) => typeof item === 'number'
      ? { categoryId: item, pricePerHour: Number(ratePerHour) }
      : { categoryId: Number(item.categoryId), pricePerHour: Number(item.pricePerHour) });
    if (norm.some((c: any) => !c.categoryId || Number.isNaN(c.pricePerHour) || c.pricePerHour < 100)) {
      return res.status(400).json({ success: false, message: 'Расценка каждой категории должна быть не менее 100 ₽' });
    }
    const city = await prisma.city.findUnique({ where: { id: Number(cityId) } });
    if (!city || !city.isActive) return res.status(400).json({ success: false, message: 'Город не найден или неактивен' });
    const catIds = norm.map((c: any) => c.categoryId);
    const validCats = await prisma.housingServiceCategory.count({ where: { id: { in: catIds }, isActive: true } });
    if (validCats !== catIds.length) return res.status(400).json({ success: false, message: 'Некоторые категории не найдены или неактивны' });
    const exp = experience ? String(experience).trim() : null;
    if (exp && exp.length > 500) return res.status(400).json({ success: false, message: 'Опыт — не более 500 символов' });

    const existingProfile = await prisma.housingMasterProfile.findUnique({ where: { userId } });
    if (existingProfile && existingProfile.status === 'approved') {
      return res.status(400).json({ success: false, message: 'Вы уже мастер — редактируйте профиль' });
    }
    const pending = await prisma.housingMasterApplication.findFirst({ where: { userId, status: 'pending' } });
    if (pending) return res.status(400).json({ success: false, message: 'У вас уже есть заявка на рассмотрении' });

    const application = await prisma.housingMasterApplication.create({
      data: {
        userId, cityId: Number(cityId),
        categoryIds: JSON.stringify(norm),
        ratePerHour: Math.min(...norm.map((c: any) => c.pricePerHour)),
        experience: exp,
      },
    });
    if (phoneShareConsent !== undefined) {
      await prisma.user.update({ where: { id: userId }, data: { phoneShareConsent: !!phoneShareConsent } });
    }
    res.json({ success: true, application });
  } catch (err) {
    console.error('Master apply error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /master/application-status — статус заявки на верификацию (pending/approved/rejected/none)
router.get('/master/application-status', authenticateToken, async (req: any, res: Response) => {
  try {
    const application = await prisma.housingMasterApplication.findFirst({ where: { userId: req.user.userId }, orderBy: { createdAt: 'desc' } });
    res.json({
      success: true,
      status: application ? application.status : 'none',
      rejectReason: application?.rejectReason ?? null,
      createdAt: application?.createdAt ?? null,
      application,
    });
  } catch (err) {
    console.error('Application status error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /category-request — заявка на добавление новой категории (модерация в админке)
router.post('/category-request', authenticateToken, async (req: any, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Укажите название категории' });
    if (!description || !String(description).trim()) return res.status(400).json({ success: false, message: 'Опишите, зачем нужна категория' });
    const request = await prisma.housingCategoryRequest.create({
      data: { userId: req.user.userId, name: String(name).trim(), description: String(description).trim() },
    });
    res.json({ success: true, request });
  } catch (err) {
    console.error('Category request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;