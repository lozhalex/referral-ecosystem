import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { checkAndUnlockAchievements } from '../utils/achievements';
import { sendPushToUser } from '../utils/pushSender';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const router = Router();
const prisma = new PrismaClient();

const UPLOADS_DIR = path.join(__dirname, '../../uploads/projects');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG, PNG или WebP'));
  },
});

const CATEGORIES = ['business', 'creativity', 'sport', 'prototype', 'other'];
const FREE_GOAL_LIMIT = 50000;
const DAY_MS = 24 * 3600000;

const maskPhone = (p: string) => (p ? `${p.slice(0, 2)}*******${p.slice(-2)}` : '');

const isAdmin = (req: any): boolean => req.user?.role === 'admin' || req.user?.role === 'SUPER_ADMIN';

const logModeration = (projectId: number | null, action: string, adminId: number | null, reason: string | null, userId: number | null = null) =>
  prisma.projectModerationLog.create({ data: { projectId, action, adminId, reason, userId } });

const isSmart = async (userId: number): Promise<boolean> => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { rcbTariff: true } });
  return user?.rcbTariff === 'smart';
};

// Push с учётом настроек модуля пользователя
const pushProjects = async (userId: number, title: string, body: string) => {
  const settings = await prisma.userProjectsSettings.findUnique({ where: { userId } });
  if (settings && !settings.pushEnabled) return;
  await sendPushToUser(userId, title, body);
};

// Популярность = спонсоры×2 + собрано/1000 + обновления×3 + партнёры×5 + дни до дедлайна×0.5
function popularityScore(p: { currentAmount: number; deadline: Date }, backers: number, updates: number, partners: number): number {
  const daysLeft = Math.max(0, Math.ceil((new Date(p.deadline).getTime() - Date.now()) / DAY_MS));
  return backers * 2 + p.currentAmount / 1000 + updates * 3 + partners * 5 + daysLeft * 0.5;
}

// Добавляет к проектам счётчики и популярность
async function attachStats(projects: any[]) {
  const ids = projects.map((p) => p.id);
  if (!ids.length) return projects;
  const [pledgeStats, partnerStats, updateStats] = await Promise.all([
    prisma.projectPledge.groupBy({
      by: ['projectId'],
      where: { projectId: { in: ids }, status: 'paid' },
      _count: { id: true },
    }),
    prisma.projectPartner.groupBy({
      by: ['projectId'],
      where: { projectId: { in: ids }, status: 'accepted' },
      _count: { id: true },
    }),
    prisma.projectUpdate.groupBy({
      by: ['projectId'],
      where: { projectId: { in: ids } },
      _count: { id: true },
    }),
  ]);
  const backersMap = new Map(pledgeStats.map((s) => [s.projectId, s._count.id]));
  const partnersMap = new Map(partnerStats.map((s) => [s.projectId, s._count.id]));
  const updatesMap = new Map(updateStats.map((s) => [s.projectId, s._count.id]));
  return projects.map((p) => {
    const backersCount = backersMap.get(p.id) || 0;
    const partnersCount = partnersMap.get(p.id) || 0;
    const updatesCount = updatesMap.get(p.id) || 0;
    return {
      ...p,
      author: p.author ? { id: p.author.id, phone: maskPhone(p.author.phone) } : undefined,
      backersCount,
      partnersCount,
      updatesCount,
      popularity: popularityScore(p, backersCount, updatesCount, partnersCount),
    };
  });
}

function validateProjectBody(body: any): { error?: string; data?: any } {
  const { title, description, category, goalAmount, deadline, flexibleGoal, isFree, cityId, rewards } = body;
  if (!title || String(title).trim().length < 3 || String(title).trim().length > 120) {
    return { error: 'Название: от 3 до 120 символов' };
  }
  if (!description || String(description).trim().length < 20) {
    return { error: 'Описание: минимум 20 символов' };
  }
  const cat = CATEGORIES.includes(category) ? category : 'other';
  const goal = Number(goalAmount);
  if (!Number.isInteger(goal) || goal <= 0) return { error: 'Цель должна быть целым числом больше 0' };
  const dl = new Date(deadline);
  if (!deadline || Number.isNaN(dl.getTime()) || dl.getTime() <= Date.now()) {
    return { error: 'Дедлайн должен быть в будущем' };
  }
  let rewardRows: any[] = [];
  if (Array.isArray(rewards)) {
    for (const r of rewards) {
      if (!r.title || !String(r.title).trim()) return { error: 'У каждой награды должно быть название' };
      const min = Number(r.minContribution);
      if (!Number.isInteger(min) || min <= 0) return { error: 'Минимальный взнос награды должен быть больше 0' };
      const qty = r.quantity == null || r.quantity === '' ? null : Number(r.quantity);
      if (qty !== null && (!Number.isInteger(qty) || qty < 1)) return { error: 'Количество награды: целое ≥ 1 или без лимита' };
      const delivery = r.deliveryDate ? new Date(r.deliveryDate) : null;
      if (r.deliveryDate && Number.isNaN(delivery!.getTime())) return { error: 'Некорректная дата доставки награды' };
      rewardRows.push({
        title: String(r.title).trim(),
        description: r.description ? String(r.description).trim() : null,
        minContribution: min,
        quantity: qty,
        deliveryDate: delivery,
      });
    }
  }
  return {
    data: {
      title: String(title).trim(),
      description: String(description).trim(),
      category: cat,
      goalAmount: goal,
      deadline: dl,
      flexibleGoal: !!flexibleGoal,
      isFree: isFree !== false,
      cityId: cityId != null && cityId !== '' ? Number(cityId) : null,
      rewardRows,
    },
  };
}

// ===================== АЧИВКИ =====================

// GET /achievements — ачивки модуля с sync-пересчётом по факту данных в БД
router.get('/achievements', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    await checkAndUnlockAchievements(userId, 'sync');

    const allAchievements = await prisma.achievement.findMany({
      where: { module: 'projects' },
      orderBy: { id: 'asc' },
    });
    const unlocked = await prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true, unlockedAt: true },
    });
    const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));
    const result = allAchievements.map((a) => ({
      code: a.code,
      title: a.title,
      description: a.description,
      icon: a.icon,
      unlocked: unlockedMap.has(a.id),
      unlockedAt: unlockedMap.get(a.id) ?? null,
    }));
    res.json({ success: true, achievements: result });
  } catch (err) {
    console.error('Projects achievements error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== НАСТРОЙКИ =====================

// GET /settings — настройки модуля
router.get('/settings', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    let settings = await prisma.userProjectsSettings.findUnique({ where: { userId } });
    if (!settings) settings = await prisma.userProjectsSettings.create({ data: { userId } });
    let interests: string[] = [];
    try { interests = JSON.parse(settings.interests); } catch { /* повреждённый JSON — считаем пустым */ }
    res.json({
      success: true,
      settings: { pushEnabled: settings.pushEnabled, cityId: settings.cityId, interests },
    });
  } catch (err) {
    console.error('Projects settings error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /settings — сохранить настройки
router.put('/settings', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { pushEnabled, cityId, interests } = req.body;
    const cleanInterests = Array.isArray(interests) ? interests.filter((c: any) => CATEGORIES.includes(c)) : [];
    const settings = await prisma.userProjectsSettings.upsert({
      where: { userId },
      update: {
        pushEnabled: pushEnabled !== false,
        cityId: cityId != null && cityId !== '' ? Number(cityId) : null,
        interests: JSON.stringify(cleanInterests),
      },
      create: {
        userId,
        pushEnabled: pushEnabled !== false,
        cityId: cityId != null && cityId !== '' ? Number(cityId) : null,
        interests: JSON.stringify(cleanInterests),
      },
    });
    res.json({
      success: true,
      settings: { pushEnabled: settings.pushEnabled, cityId: settings.cityId, interests: cleanInterests },
    });
  } catch (err) {
    console.error('Save projects settings error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== МОИ ПРОЕКТЫ / ВЗНОСЫ / ПАРТНЁРСТВА =====================

// GET /my — мои проекты (автор), мои взносы, мои партнёрства
router.get('/my', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const [projects, pledges, partnerships] = await Promise.all([
      prisma.project.findMany({
        where: { authorId: userId },
        include: { author: { select: { id: true, phone: true } }, city: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.projectPledge.findMany({
        where: { userId },
        include: {
          project: { select: { id: true, title: true, status: true, coverImage: true, goalAmount: true, currentAmount: true } },
          reward: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.projectPartner.findMany({
        where: { userId },
        include: { project: { select: { id: true, title: true, status: true, coverImage: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const unreadMessagesCount = await prisma.projectMessage.count({ where: { toUserId: userId, isRead: false } });
    res.json({ success: true, projects: await attachStats(projects), pledges, partnerships, unreadMessagesCount });
  } catch (err) {
    console.error('My projects error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== СООБЩЕНИЯ (СКВОЗНЫЕ ДЛЯ АВТОРА) =====================

// GET /messages — все сообщения по проектам автора (входящие и ответы)
router.get('/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const messages = await prisma.projectMessage.findMany({
      where: { project: { authorId: userId } },
      include: {
        project: { select: { id: true, title: true } },
        from: { select: { id: true, phone: true } },
        to: { select: { id: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      success: true,
      messages: messages.map((m) => ({
        id: m.id, projectId: m.projectId, project: m.project, text: m.text, isRead: m.isRead, createdAt: m.createdAt,
        fromUserId: m.fromUserId, toUserId: m.toUserId,
        from: { id: m.from.id, phone: m.fromUserId === userId ? m.from.phone : maskPhone(m.from.phone) },
        to: { id: m.to.id, phone: m.toUserId === userId ? m.to.phone : maskPhone(m.to.phone) },
      })),
    });
  } catch (err) {
    console.error('Author messages error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /messages/read-all — отметить все входящие сообщения автора прочитанными
router.put('/messages/read-all', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const result = await prisma.projectMessage.updateMany({ where: { toUserId: userId, isRead: false }, data: { isRead: true } });
    res.json({ success: true, updated: result.count });
  } catch (err) {
    console.error('Read-all messages error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== CRUD ПРОЕКТОВ =====================

// POST / — создание проекта → сразу на модерацию (pending). ФРИ: 1 активный проект, цель до 50 000 ₽
router.post('/', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const author = await prisma.user.findUnique({ where: { id: userId }, select: { projectsBlocked: true, projectsBlockReason: true } });
    if (author?.projectsBlocked) {
      return res.status(403).json({
        success: false,
        code: 'PROJECTS_BLOCKED',
        message: author.projectsBlockReason || 'Вы заблокированы в модуле «Совместные проекты»',
      });
    }
    const { error, data } = validateProjectBody(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    const smart = await isSmart(userId);
    if (!smart) {
      const activeCount = await prisma.project.count({ where: { authorId: userId, status: { in: ['pending', 'active'] } } });
      if (activeCount >= 1) {
        return res.status(429).json({ success: false, message: 'Лимит тарифа ФРИ: 1 активный проект. Оформите СМАРТ для безлимита.' });
      }
      if (data!.goalAmount > FREE_GOAL_LIMIT) {
        return res.status(400).json({ success: false, message: `Тариф ФРИ: цель проекта до ${FREE_GOAL_LIMIT.toLocaleString('ru-RU')} ₽` });
      }
    }
    if (data!.cityId != null) {
      const city = await prisma.city.findUnique({ where: { id: data!.cityId } });
      if (!city) return res.status(400).json({ success: false, message: 'Город не найден' });
    }
    const project = await prisma.project.create({
      data: {
        authorId: userId,
        title: data!.title,
        description: data!.description,
        category: data!.category,
        goalAmount: data!.goalAmount,
        deadline: data!.deadline,
        flexibleGoal: data!.flexibleGoal,
        isFree: data!.isFree,
        cityId: data!.cityId,
        status: 'pending',
        submittedAt: new Date(),
        rewards: { create: data!.rewardRows },
      },
      include: { rewards: true },
    });
    await logModeration(project.id, 'submitted', null, null);
    const unlocked = await checkAndUnlockAchievements(userId, 'sync');
    res.json({ success: true, project, message: 'Проект отправлен на модерацию', unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Create project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET / — список с фильтрами: category, cityId, status, search, isFree, sort=new|popular, limit
router.get('/', authenticateToken, async (req: any, res: Response) => {
  try {
    const { category, cityId, status, search, isFree, sort, limit } = req.query;
    const where: any = {};
    if (status && status !== 'all') {
      if (status === 'draft') return res.status(400).json({ success: false, message: 'Черновики доступны только в «Мои проекты»' });
      where.status = String(status);
    } else {
      where.status = status === 'all' ? { in: ['active', 'funded', 'failed', 'completed', 'cancelled'] } : 'active';
    }
    if (category && CATEGORIES.includes(String(category))) where.category = String(category);
    if (cityId) where.cityId = Number(cityId);
    if (isFree === 'true') where.isFree = true;
    if (isFree === 'false') where.isFree = false;
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [{ title: { contains: q } }, { description: { contains: q } }];
    }
    // pending/blocked видны только автору и админам
    if (!isAdmin(req)) {
      where.AND = [
        ...(where.AND || []),
        { OR: [{ status: { notIn: ['pending', 'blocked'] } }, { authorId: req.user.userId }] },
      ];
    }
    const take = Math.min(Number(limit) || 50, 100);
    const projects = await prisma.project.findMany({
      where,
      include: { author: { select: { id: true, phone: true } }, city: true },
      orderBy: { createdAt: 'desc' },
      take: sort === 'popular' ? 100 : take,
    });
    let withStats = await attachStats(projects);
    if (sort === 'popular') {
      withStats = withStats.sort((a, b) => b.popularity - a.popularity).slice(0, take);
    }
    res.json({ success: true, projects: withStats });
  } catch (err) {
    console.error('Projects list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id — детали проекта (просмотр доступен всем авторизованным; черновик — только автору)
router.get('/:id', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, phone: true } },
        city: true,
        rewards: { orderBy: { minContribution: 'asc' } },
        pledges: {
          where: { status: 'paid' },
          include: { user: { select: { id: true, phone: true } }, reward: { select: { id: true, title: true } } },
          orderBy: { createdAt: 'desc' },
        },
        partners: { include: { user: { select: { id: true, phone: true } } }, orderBy: { createdAt: 'asc' } },
        updates: { orderBy: { publishedAt: 'desc' } },
      },
    });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const isAuthor = project.authorId === userId;
    if (project.status === 'draft' && !isAuthor) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (['pending', 'blocked'].includes(project.status) && !isAuthor && !isAdmin(req)) {
      return res.status(404).json({ success: false, message: 'Проект временно недоступен' });
    }

    const smart = await isSmart(userId);
    const myPledges = project.pledges.filter((p) => p.userId === userId);
    const myPartner = project.partners.find((p) => p.userId === userId) || null;
    const backersCount = project.pledges.length;
    const partnersAccepted = project.partners.filter((p) => p.status === 'accepted');
    const updatesVisible = isAuthor ? project.updates : project.updates.filter((u) => u.isPublic);

    res.json({
      success: true,
      project: {
        ...project,
        author: { id: project.author.id, phone: isAuthor ? project.author.phone : maskPhone(project.author.phone) },
        pledges: project.pledges.map((p) => ({
          id: p.id, userId: p.userId, amount: p.amount, createdAt: p.createdAt,
          reward: p.reward, user: { id: p.user.id, phone: maskPhone(p.user.phone) },
        })),
        partners: (isAuthor ? project.partners : [...partnersAccepted, ...(myPartner && myPartner.status !== 'accepted' ? [myPartner] : [])])
          .map((p) => ({
            id: p.id, userId: p.userId, role: p.role, share: p.share, status: p.status,
            message: isAuthor ? p.message : null, joinedAt: p.joinedAt, createdAt: p.createdAt,
            user: { id: p.user.id, phone: p.userId === userId ? p.user.phone : maskPhone(p.user.phone) },
          })),
        updates: updatesVisible,
        backersCount,
        partnersCount: partnersAccepted.length,
        updatesCount: updatesVisible.length,
        popularity: popularityScore(project, backersCount, updatesVisible.length, partnersAccepted.length),
      },
      viewer: {
        isAuthor,
        isSmart: smart,
        myPledgeTotal: myPledges.reduce((sum, p) => sum + p.amount, 0),
        myPartner: myPartner ? { id: myPartner.id, status: myPartner.status, role: myPartner.role, share: myPartner.share } : null,
        canPledge: project.status === 'active' && !isAuthor && (project.isFree || smart),
      },
    });
  } catch (err) {
    console.error('Project details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id — редактирование (только автор). active/blocked после сохранения → pending (модерация)
router.put('/:id', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id }, include: { _count: { select: { pledges: true } } } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['draft', 'pending', 'active', 'blocked'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Редактировать можно только черновик, активный или заблокированный проект' });
    }
    const { error, data } = validateProjectBody({ ...req.body, deadline: req.body.deadline ?? project.deadline });
    if (error) return res.status(400).json({ success: false, message: error });
    const smart = await isSmart(userId);
    if (!smart && data!.goalAmount > FREE_GOAL_LIMIT) {
      return res.status(400).json({ success: false, message: `Тариф ФРИ: цель проекта до ${FREE_GOAL_LIMIT.toLocaleString('ru-RU')} ₽` });
    }
    const rewardsProvided = Array.isArray(req.body.rewards);
    if (rewardsProvided && project._count.pledges > 0) {
      return res.status(400).json({ success: false, message: 'Нельзя менять награды после первых взносов' });
    }
    const needsModeration = ['active', 'blocked'].includes(project.status);
    const updated = await prisma.$transaction(async (tx) => {
      if (rewardsProvided) {
        await tx.projectReward.deleteMany({ where: { projectId: id } });
      }
      return tx.project.update({
        where: { id },
        data: {
          title: data!.title,
          description: data!.description,
          category: data!.category,
          goalAmount: data!.goalAmount,
          deadline: data!.deadline,
          flexibleGoal: data!.flexibleGoal,
          isFree: data!.isFree,
          cityId: data!.cityId,
          ...(needsModeration ? { status: 'pending', submittedAt: new Date(), blockedReason: null, blockedAt: null } : {}),
          ...(rewardsProvided && data!.rewardRows.length ? { rewards: { create: data!.rewardRows } } : {}),
        },
        include: { rewards: true },
      });
    });
    if (needsModeration) await logModeration(id, 'submitted', null, null);
    res.json({
      success: true,
      project: updated,
      ...(needsModeration ? { message: 'Изменения отправлены на модерацию' } : {}),
    });
  } catch (err) {
    console.error('Update project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/publish — подача черновика на модерацию (draft → pending)
router.post('/:id/publish', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (project.status !== 'draft') return res.status(400).json({ success: false, message: 'На модерацию можно подать только черновик' });
    if (new Date(project.deadline).getTime() <= Date.now()) {
      return res.status(400).json({ success: false, message: 'Дедлайн уже прошёл — измените срок перед подачей' });
    }
    const smart = await isSmart(userId);
    if (!smart) {
      const activeCount = await prisma.project.count({ where: { authorId: userId, status: { in: ['pending', 'active'] }, id: { not: id } } });
      if (activeCount >= 1) return res.status(429).json({ success: false, message: 'Лимит тарифа ФРИ: 1 активный проект' });
    }
    const updated = await prisma.project.update({
      where: { id },
      data: { status: 'pending', submittedAt: new Date(), moderationReason: null },
    });
    await logModeration(id, 'submitted', null, null);
    res.json({ success: true, project: updated, message: 'Проект отправлен на модерацию' });
  } catch (err) {
    console.error('Publish project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/cancel — отмена проекта с возвратом взносов спонсорам
router.post('/:id/cancel', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({
      where: { id },
      include: { pledges: { where: { status: 'paid' }, select: { userId: true } } },
    });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['draft', 'pending', 'active', 'blocked', 'funded'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Отменить можно только черновик, активный или собранный проект' });
    }
    const now = new Date();
    await prisma.$transaction([
      prisma.projectPledge.updateMany({ where: { projectId: id, status: 'paid' }, data: { status: 'refunded', refundedAt: now } }),
      prisma.projectReward.updateMany({ where: { projectId: id }, data: { claimed: 0 } }),
      prisma.project.update({ where: { id }, data: { status: 'cancelled', currentAmount: 0 } }),
    ]);
    const backerIds = [...new Set(project.pledges.map((p) => p.userId))];
    for (const uid of backerIds) {
      await pushProjects(uid, 'Совместные проекты', `Проект «${project.title}» отменён. Ваш взнос возвращён.`);
    }
    res.json({ success: true, message: 'Проект отменён, взносы возвращены' });
  } catch (err) {
    console.error('Cancel project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/complete — завершение проекта (автор, после успешного сбора)
router.post('/:id/complete', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (project.status !== 'funded') return res.status(400).json({ success: false, message: 'Завершить можно только проект с успешным сбором' });
    const updated = await prisma.project.update({ where: { id }, data: { status: 'completed' } });
    res.json({ success: true, project: updated });
  } catch (err) {
    console.error('Complete project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== КРАУДФАНДИНГ =====================

// POST /:id/pledge — взнос. Платные проекты (isFree=false) — только СМАРТ
router.post('/:id/pledge', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const { amount, rewardId } = req.body;
    const sum = Number(amount);
    if (!Number.isInteger(sum) || sum <= 0) return res.status(400).json({ success: false, message: 'Сумма взноса должна быть целым числом больше 0' });
    const project = await prisma.project.findUnique({ where: { id }, include: { rewards: true } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (['pending', 'blocked'].includes(project.status)) {
      return res.status(409).json({ success: false, message: 'Проект на модерации или заблокирован — взносы недоступны' });
    }
    if (project.status !== 'active') return res.status(400).json({ success: false, message: 'Сбор по проекту завершён или ещё не начался' });
    if (project.authorId === userId) return res.status(400).json({ success: false, message: 'Нельзя поддерживать свой проект' });
    if (!project.isFree) {
      const smart = await isSmart(userId);
      if (!smart) return res.status(403).json({ success: false, message: 'Поддержка платных проектов доступна только тарифу СМАРТ' });
    }
    let reward: any = null;
    if (rewardId != null) {
      reward = project.rewards.find((r) => r.id === Number(rewardId));
      if (!reward) return res.status(400).json({ success: false, message: 'Награда не найдена' });
      if (sum < reward.minContribution) {
        return res.status(400).json({ success: false, message: `Минимальный взнос за награду: ${reward.minContribution} ₽` });
      }
      if (reward.quantity != null && reward.claimed >= reward.quantity) {
        return res.status(400).json({ success: false, message: 'Награды закончились' });
      }
    }
    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const pledge = await tx.projectPledge.create({
        data: { projectId: id, userId, amount: sum, rewardId: reward ? reward.id : null, status: 'paid', paidAt: now },
      });
      if (reward) {
        await tx.projectReward.update({ where: { id: reward.id }, data: { claimed: { increment: 1 } } });
      }
      let updated = await tx.project.update({ where: { id }, data: { currentAmount: { increment: sum } } });
      // «Всё или ничего»: цель достигнута → успешный сбор, комиссия 3% платформа + 2% РЦБ
      if (updated.currentAmount >= updated.goalAmount) {
        updated = await tx.project.update({
          where: { id },
          data: {
            status: 'funded',
            fundedAt: now,
            commissionPlatform: Math.round(updated.currentAmount * 0.03),
            commissionRcb: Math.round(updated.currentAmount * 0.02),
          },
        });
      }
      return { pledge, project: updated };
    });
    await pushProjects(userId, 'Совместные проекты', `Взнос ${sum} ₽ принят: «${project.title}». Спасибо за поддержку!`);
    if (result.project.status === 'funded') {
      await pushProjects(project.authorId, 'Совместные проекты', `🎉 Проект «${project.title}» достиг цели! Собрано ${result.project.currentAmount} ₽.`);
      const backers = await prisma.projectPledge.findMany({ where: { projectId: id, status: 'paid' }, select: { userId: true } });
      for (const uid of [...new Set(backers.map((b) => b.userId))]) {
        if (uid !== userId) await pushProjects(uid, 'Совместные проекты', `🎉 Проект «${project.title}», который вы поддержали, достиг цели!`);
      }
    }
    const unlocked = await checkAndUnlockAchievements(userId, 'sync');
    await checkAndUnlockAchievements(project.authorId, 'sync');
    res.json({ success: true, pledge: result.pledge, project: result.project, unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Pledge error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/cover — обложка проекта (только автор, draft/active)
router.post('/:id/cover', authenticateToken, upload.single('cover'), async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['draft', 'active'].includes(project.status)) return res.status(400).json({ success: false, message: 'Обложку можно менять только у черновика или активного проекта' });
    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });

    let compressed = await sharp(req.file.buffer)
      .rotate()
      .resize(1200, 675, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    let quality = 85;
    while (compressed.length > 1024 * 1024 && quality > 30) {
      quality -= 10;
      compressed = await sharp(req.file.buffer)
        .rotate()
        .resize(1200, 675, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
    }
    if (project.coverImage) {
      const oldPath = path.join(UPLOADS_DIR, path.basename(project.coverImage));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const filename = `project-${id}-${Date.now()}.jpg`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), compressed);
    const coverImage = `/uploads/projects/${filename}`;
    await prisma.project.update({ where: { id }, data: { coverImage } });
    res.json({ success: true, coverImage });
  } catch (err) {
    console.error('Project cover upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки картинки' });
  }
});

// ===================== ОБНОВЛЕНИЯ ПРОЕКТА =====================

// POST /:id/updates — обновление от автора (лента проекта)
router.post('/:id/updates', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['active', 'funded', 'completed'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Обновления можно публиковать только у активного проекта' });
    }
    const { title, content, isPublic } = req.body;
    if (!title || String(title).trim().length < 3 || String(title).trim().length > 120) {
      return res.status(400).json({ success: false, message: 'Заголовок: от 3 до 120 символов' });
    }
    if (!content || String(content).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Текст обновления: минимум 5 символов' });
    }
    const update = await prisma.projectUpdate.create({
      data: { projectId: id, title: String(title).trim(), content: String(content).trim(), isPublic: isPublic !== false },
    });
    if (update.isPublic) {
      const backers = await prisma.projectPledge.findMany({ where: { projectId: id, status: 'paid' }, select: { userId: true } });
      for (const uid of [...new Set(backers.map((b) => b.userId))]) {
        await pushProjects(uid, 'Совместные проекты', `Новость проекта «${project.title}»: ${update.title}`);
      }
    }
    res.json({ success: true, update });
  } catch (err) {
    console.error('Create project update error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ПАРТНЁРЫ =====================

// POST /:id/partners — приглашение партнёра (автор, по телефону)
router.post('/:id/partners', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (!['active', 'funded'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Приглашать партнёров можно только в активный проект' });
    }
    const { phone, role, share } = req.body;
    if (!phone) return res.status(400).json({ success: false, message: 'Укажите телефон партнёра' });
    const target = await prisma.user.findUnique({ where: { phone: String(phone).trim() } });
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь с таким телефоном не найден' });
    if (target.id === userId) return res.status(400).json({ success: false, message: 'Нельзя пригласить самого себя' });
    const shareNum = share != null && share !== '' ? Number(share) : null;
    if (shareNum !== null && (!Number.isInteger(shareNum) || shareNum < 0 || shareNum > 100)) {
      return res.status(400).json({ success: false, message: 'Доля партнёра: целое число от 0 до 100' });
    }
    const existing = await prisma.projectPartner.findUnique({ where: { projectId_userId: { projectId: id, userId: target.id } } });
    if (existing && existing.status !== 'declined') {
      return res.status(400).json({ success: false, message: 'Пользователь уже приглашён или является партнёром' });
    }
    const partner = existing
      ? await prisma.projectPartner.update({
          where: { id: existing.id },
          data: { status: 'invited', role: role ? String(role).trim() : null, share: shareNum, message: null },
        })
      : await prisma.projectPartner.create({
          data: { projectId: id, userId: target.id, role: role ? String(role).trim() : null, share: shareNum, status: 'invited' },
        });
    await pushProjects(target.id, 'Совместные проекты', `Вас приглашают в партнёры проекта «${project.title}». Откройте «Мои проекты» → Партнёрства.`);
    res.json({ success: true, partner });
  } catch (err) {
    console.error('Invite partner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/partners/join — заявка «Стать партнёром» (любой пользователь)
router.post('/:id/partners/join', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (!['active', 'funded'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Стать партнёром можно только в активном проекте' });
    }
    if (project.authorId === userId) return res.status(400).json({ success: false, message: 'Вы автор проекта' });
    const existing = await prisma.projectPartner.findUnique({ where: { projectId_userId: { projectId: id, userId } } });
    if (existing) return res.status(400).json({ success: false, message: 'Заявка уже существует или вы уже партнёр' });
    const { role, message } = req.body;
    const partner = await prisma.projectPartner.create({
      data: {
        projectId: id, userId, status: 'pending',
        role: role ? String(role).trim() : null,
        message: message ? String(message).trim() : null,
      },
    });
    await pushProjects(project.authorId, 'Совместные проекты', `Новая заявка в партнёры проекта «${project.title}». Откройте страницу проекта.`);
    res.json({ success: true, partner });
  } catch (err) {
    console.error('Join partner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id/partners — список партнёров (автор видит все заявки, остальные — принятых)
router.get('/:id/partners', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const isAuthor = project.authorId === userId;
    const partners = await prisma.projectPartner.findMany({
      where: { projectId: id, ...(isAuthor ? {} : { OR: [{ status: 'accepted' }, { userId }] }) },
      include: { user: { select: { id: true, phone: true } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      success: true,
      partners: partners.map((p) => ({
        id: p.id, userId: p.userId, role: p.role, share: p.share, status: p.status,
        message: isAuthor ? p.message : null, joinedAt: p.joinedAt, createdAt: p.createdAt,
        user: { id: p.user.id, phone: p.userId === userId ? p.user.phone : maskPhone(p.user.phone) },
      })),
    });
  } catch (err) {
    console.error('Partners list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id/partners/:userId/accept — принятие: приглашённый принимает invite, автор принимает заявку pending
router.put('/:id/partners/:userId/accept', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const callerId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const partner = await prisma.projectPartner.findUnique({ where: { projectId_userId: { projectId: id, userId: targetUserId } } });
    if (!partner) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    const isAuthor = project.authorId === callerId;
    const canAccept = (partner.status === 'invited' && callerId === targetUserId) || (partner.status === 'pending' && isAuthor);
    if (!canAccept) return res.status(403).json({ success: false, message: 'Нет доступа к принятию этой заявки' });
    const updated = await prisma.projectPartner.update({
      where: { id: partner.id },
      data: { status: 'accepted', joinedAt: new Date() },
    });
    const unlocked = await checkAndUnlockAchievements(targetUserId, 'sync');
    await pushProjects(project.authorId, 'Совместные проекты', `Партнёр принят в проект «${project.title}».`);
    res.json({ success: true, partner: updated, unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Accept partner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id/partners/:userId/decline — отклонение: приглашённый отклоняет invite, автор отклоняет заявку pending
router.put('/:id/partners/:userId/decline', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const callerId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const partner = await prisma.projectPartner.findUnique({ where: { projectId_userId: { projectId: id, userId: targetUserId } } });
    if (!partner) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    const isAuthor = project.authorId === callerId;
    const canDecline = (partner.status === 'invited' && callerId === targetUserId) || (partner.status === 'pending' && isAuthor);
    if (!canDecline) return res.status(403).json({ success: false, message: 'Нет доступа' });
    const updated = await prisma.projectPartner.update({ where: { id: partner.id }, data: { status: 'declined' } });
    res.json({ success: true, partner: updated });
  } catch (err) {
    console.error('Decline partner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /:id/partners/:userId — автор исключает партнёра; партнёр выходит сам
router.delete('/:id/partners/:userId', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const callerId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const isAuthor = project.authorId === callerId;
    if (!isAuthor && callerId !== targetUserId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    const partner = await prisma.projectPartner.findUnique({ where: { projectId_userId: { projectId: id, userId: targetUserId } } });
    if (!partner) return res.status(404).json({ success: false, message: 'Партнёр не найден' });
    await prisma.projectPartner.delete({ where: { id: partner.id } });
    res.json({ success: true });
  } catch (err) {
    console.error('Remove partner error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ЖАЛОБЫ =====================

// POST /:id/complaint — жалоба на проект → тикет ТП (projects_complaint). Лимит: 3 жалобы на проект за 30 дней
router.post('/:id/complaint', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id }, include: { author: { select: { phone: true } } } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.authorId === userId) return res.status(400).json({ success: false, message: 'Нельзя жаловаться на свой проект' });
    const { text } = req.body;
    if (!text || String(text).trim().length < 10) {
      return res.status(400).json({ success: false, message: 'Опишите жалобу подробнее (минимум 10 символов)' });
    }
    const since = new Date(Date.now() - 30 * 24 * 3600000);
    const recentCount = await prisma.supportTicket.count({
      where: { userId, subject: 'projects_complaint', createdAt: { gte: since }, message: { contains: `(ID ${id},` } },
    });
    if (recentCount >= 3) {
      return res.status(429).json({ success: false, message: 'Лимит: не более 3 жалоб на этот проект за 30 дней' });
    }
    const ticket = await prisma.supportTicket.create({
      data: {
        userId,
        subject: 'projects_complaint',
        message: `Жалоба на проект «${project.title}» (ID ${id}, автор: ${project.author.phone})\n${String(text).trim()}`,
        status: 'open',
      },
    });
    res.json({ success: true, ticket, message: 'Жалоба отправлена в техподдержку' });
  } catch (err) {
    console.error('Project complaint error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ПЕРЕПИСКА ПО ПРОЕКТУ =====================

// POST /:id/messages — сообщение автору (проект active, не автор, ≤500 символов, ≤5 сообщений/сутки)
router.post('/:id/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.status !== 'active') return res.status(400).json({ success: false, message: 'Писать автору можно только по активному проекту' });
    if (project.authorId === userId) return res.status(400).json({ success: false, message: 'Вы автор проекта' });
    const { text } = req.body;
    if (!text || !String(text).trim()) return res.status(400).json({ success: false, message: 'Введите текст сообщения' });
    if (String(text).trim().length > 500) return res.status(400).json({ success: false, message: 'Сообщение: максимум 500 символов' });
    const dayAgo = new Date(Date.now() - 24 * 3600000);
    const sentToday = await prisma.projectMessage.count({ where: { projectId: id, fromUserId: userId, createdAt: { gte: dayAgo } } });
    if (sentToday >= 5) return res.status(429).json({ success: false, message: 'Лимит: не более 5 сообщений по проекту в сутки' });
    const message = await prisma.projectMessage.create({
      data: { projectId: id, fromUserId: userId, toUserId: project.authorId, text: String(text).trim() },
    });
    await pushProjects(project.authorId, 'Совместные проекты', `Вам сообщение по проекту "${project.title}": ${message.text.slice(0, 50)}`);
    res.json({ success: true, message });
  } catch (err) {
    console.error('Send project message error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id/messages — автору: все; отправителю: свои; админу: все
router.get('/:id/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const isAuthor = project.authorId === userId;
    const where: any = { projectId: id };
    // не автор и не админ видит только свои сообщения
    if (!isAuthor && !isAdmin(req)) where.fromUserId = userId;
    const messages = await prisma.projectMessage.findMany({
      where,
      include: { from: { select: { id: true, phone: true } }, to: { select: { id: true, phone: true } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      success: true,
      messages: messages.map((m) => ({
        id: m.id, projectId: m.projectId, text: m.text, isRead: m.isRead, createdAt: m.createdAt,
        fromUserId: m.fromUserId, toUserId: m.toUserId,
        from: { id: m.from.id, phone: m.fromUserId === userId ? m.from.phone : maskPhone(m.from.phone) },
        to: { id: m.to.id, phone: m.toUserId === userId ? m.to.phone : maskPhone(m.to.phone) },
      })),
    });
  } catch (err) {
    console.error('Project messages error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id/messages/:messageId/read — отметить прочитанным (только автор проекта)
router.put('/:id/messages/:messageId/read', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const messageId = Number(req.params.messageId);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Только автор проекта может отмечать прочитанным' });
    const message = await prisma.projectMessage.findUnique({ where: { id: messageId } });
    if (!message || message.projectId !== id || message.toUserId !== userId) {
      return res.status(404).json({ success: false, message: 'Сообщение не найдено' });
    }
    const updated = await prisma.projectMessage.update({ where: { id: messageId }, data: { isRead: true } });
    res.json({ success: true, message: updated });
  } catch (err) {
    console.error('Read message error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/messages/:messageId/reply — ответ автора спонсору
router.post('/:id/messages/:messageId/reply', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const messageId = Number(req.params.messageId);
    const userId = req.user.userId;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.authorId !== userId) return res.status(403).json({ success: false, message: 'Отвечать может только автор проекта' });
    const original = await prisma.projectMessage.findUnique({ where: { id: messageId } });
    if (!original || original.projectId !== id || original.toUserId !== userId) {
      return res.status(404).json({ success: false, message: 'Сообщение не найдено' });
    }
    const { text } = req.body;
    if (!text || !String(text).trim()) return res.status(400).json({ success: false, message: 'Введите текст ответа' });
    if (String(text).trim().length > 500) return res.status(400).json({ success: false, message: 'Ответ: максимум 500 символов' });
    const reply = await prisma.projectMessage.create({
      data: { projectId: id, fromUserId: userId, toUserId: original.fromUserId, text: String(text).trim() },
    });
    await prisma.projectMessage.update({ where: { id: messageId }, data: { isRead: true } });
    await pushProjects(original.fromUserId, 'Совместные проекты', `Автор проекта "${project.title}" ответил на ваше сообщение`);
    res.json({ success: true, message: reply });
  } catch (err) {
    console.error('Reply message error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;
