import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken, requireAdmin);

const pushProjects = async (userId: number, title: string, body: string) => {
  const settings = await prisma.userProjectsSettings.findUnique({ where: { userId } });
  if (settings && !settings.pushEnabled) return;
  await sendPushToUser(userId, title, body);
};

const log = (projectId: number | null, action: string, adminId: number, reason: string | null, userId: number | null = null) =>
  prisma.projectModerationLog.create({ data: { projectId, action, adminId, reason, userId } });

// GET / — все проекты: фильтры status/category/city/authorId, поиск q, пагинация
router.get('/', async (req: Request, res: Response) => {
  try {
    const { status, category, city, authorId, q, page, limit } = req.query;
    const where: any = {};
    if (status) where.status = String(status);
    if (category) where.category = String(category);
    if (city) where.cityId = Number(city);
    if (authorId) where.authorId = Number(authorId);
    if (q && String(q).trim()) where.title = { contains: String(q).trim() };
    const pageNum = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
    const [total, projects] = await Promise.all([
      prisma.project.count({ where }),
      prisma.project.findMany({
        where,
        include: {
          author: { select: { id: true, phone: true, projectsBlocked: true, projectsBlockReason: true } },
          city: true,
          _count: { select: { pledges: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (pageNum - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({
      success: true,
      projects: projects.map((p) => ({ ...p, pledgesCount: p._count.pledges })),
      total,
      page: pageNum,
      pages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    console.error('Admin projects list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id — детально + взносы + лог модерации + сообщения
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, phone: true, projectsBlocked: true, projectsBlockReason: true } },
        city: true,
        rewards: true,
        pledges: { include: { user: { select: { id: true, phone: true } } }, orderBy: { createdAt: 'desc' } },
        moderationLogs: { include: { admin: { select: { id: true, phone: true } } }, orderBy: { createdAt: 'desc' } },
        messages: {
          include: { from: { select: { id: true, phone: true } }, to: { select: { id: true, phone: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    res.json({ success: true, project });
  } catch (err) {
    console.error('Admin project details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/approve — pending → active
router.post('/:id/approve', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.status !== 'pending') return res.status(400).json({ success: false, message: 'Одобрить можно только проект на модерации' });
    const updated = await prisma.project.update({ where: { id }, data: { status: 'active', moderationReason: null } });
    await log(id, 'approved', (req as any).user.userId, null);
    await pushProjects(project.authorId, 'Совместные проекты', `✅ Проект «${project.title}» одобрен и доступен пользователям!`);
    res.json({ success: true, project: updated, message: 'Проект одобрен' });
  } catch (err) {
    console.error('Admin approve project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/reject — pending → draft, обязательна причина
router.post('/:id/reject', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Укажите причину отклонения (минимум 5 символов)' });
    }
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.status !== 'pending') return res.status(400).json({ success: false, message: 'Отклонить можно только проект на модерации' });
    const updated = await prisma.project.update({
      where: { id },
      data: { status: 'draft', moderationReason: String(reason).trim() },
    });
    await log(id, 'rejected', (req as any).user.userId, String(reason).trim());
    await pushProjects(project.authorId, 'Совместные проекты', `Проект «${project.title}» отклонён модератором. Причина: ${String(reason).trim()}`);
    res.json({ success: true, project: updated, message: 'Проект отклонён' });
  } catch (err) {
    console.error('Admin reject project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/block — active → blocked, обязательна причина
router.post('/:id/block', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Укажите причину блокировки (минимум 5 символов)' });
    }
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.status !== 'active') return res.status(400).json({ success: false, message: 'Заблокировать можно только активный проект' });
    const updated = await prisma.project.update({
      where: { id },
      data: { status: 'blocked', blockedReason: String(reason).trim(), blockedAt: new Date() },
    });
    await log(id, 'blocked', (req as any).user.userId, String(reason).trim());
    await pushProjects(project.authorId, 'Совместные проекты', `Проект «${project.title}» временно заблокирован. Причина: ${String(reason).trim()}`);
    res.json({ success: true, project: updated, message: 'Проект заблокирован' });
  } catch (err) {
    console.error('Admin block project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/unblock — blocked → pending (обратно на модерацию)
router.post('/:id/unblock', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.status !== 'blocked') return res.status(400).json({ success: false, message: 'Разблокировать можно только заблокированный проект' });
    const updated = await prisma.project.update({
      where: { id },
      data: { status: 'pending', blockedReason: null, blockedAt: null, submittedAt: new Date() },
    });
    await log(id, 'unblocked', (req as any).user.userId, null);
    await pushProjects(project.authorId, 'Совместные проекты', `Проект «${project.title}» разблокирован и отправлен на повторную модерацию.`);
    res.json({ success: true, project: updated, message: 'Проект разблокирован и отправлен на модерацию' });
  } catch (err) {
    console.error('Admin unblock project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/cancel — active/pending/blocked → cancelled, взносы → refunded
router.post('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    const project = await prisma.project.findUnique({
      where: { id },
      include: { pledges: { where: { status: 'paid' }, select: { userId: true } } },
    });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (!['active', 'pending', 'blocked'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Отменить можно только активный, ожидающий модерации или заблокированный проект' });
    }
    const now = new Date();
    await prisma.$transaction([
      prisma.projectPledge.updateMany({ where: { projectId: id, status: 'paid' }, data: { status: 'refunded', refundedAt: now } }),
      prisma.projectReward.updateMany({ where: { projectId: id }, data: { claimed: 0 } }),
      prisma.project.update({ where: { id }, data: { status: 'cancelled', currentAmount: 0 } }),
    ]);
    await log(id, 'cancelled', (req as any).user.userId, reason ? String(reason).trim() : null);
    await pushProjects(project.authorId, 'Совместные проекты', `Проект «${project.title}» отменён администратором.${reason ? ` Причина: ${String(reason).trim()}` : ''}`);
    for (const uid of [...new Set(project.pledges.map((p) => p.userId))]) {
      await pushProjects(uid, 'Совместные проекты', `Проект «${project.title}» отменён администратором. Ваш взнос возвращён.`);
    }
    res.json({ success: true, message: 'Проект отменён, взносы возвращены' });
  } catch (err) {
    console.error('Admin cancel project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 🆕 26.docx: PUT /:id — админ редактирует любые поля проекта (без повторной модерации),
// автор получает уведомление в ТП, действие логируется
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });

    const { title, description, category, goalAmount, deadline, flexibleGoal, isFree, cityId } = req.body;
    const data: any = {};
    if (title !== undefined) {
      const t = String(title).trim();
      if (t.length < 3 || t.length > 120) return res.status(400).json({ success: false, message: 'Название: от 3 до 120 символов' });
      data.title = t;
    }
    if (description !== undefined) {
      const d = String(description).trim();
      if (d.length < 20) return res.status(400).json({ success: false, message: 'Описание: минимум 20 символов' });
      data.description = d;
    }
    if (category !== undefined) {
      if (!['business', 'creativity', 'sport', 'prototype', 'other'].includes(category)) {
        return res.status(400).json({ success: false, message: 'Недопустимая категория' });
      }
      data.category = category;
    }
    if (goalAmount !== undefined) {
      const g = Number(goalAmount);
      if (!Number.isInteger(g) || g <= 0) return res.status(400).json({ success: false, message: 'Цель должна быть целым числом больше 0' });
      data.goalAmount = g;
    }
    if (deadline !== undefined) {
      const dl = new Date(deadline);
      if (Number.isNaN(dl.getTime())) return res.status(400).json({ success: false, message: 'Некорректный дедлайн' });
      data.deadline = dl;
    }
    if (flexibleGoal !== undefined) data.flexibleGoal = !!flexibleGoal;
    if (isFree !== undefined) data.isFree = !!isFree;
    if (cityId !== undefined) {
      if (cityId == null || cityId === '') {
        data.cityId = null;
      } else {
        const city = await prisma.city.findUnique({ where: { id: Number(cityId) } });
        if (!city) return res.status(400).json({ success: false, message: 'Город не найден' });
        data.cityId = city.id;
      }
    }
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ success: false, message: 'Нет полей для изменения' });
    }

    const updated = await prisma.project.update({ where: { id }, data });
    await log(id, 'admin_edited', (req as any).user.userId, `Изменены поля: ${Object.keys(data).join(', ')}`);
    const text = `Администратор внес изменения в ваш проект «${project.title}». Проверьте обновления`;
    await prisma.supportTicket.create({
      data: { userId: project.authorId, subject: 'other', message: text, adminReply: text, status: 'answered' },
    });
    await pushProjects(project.authorId, 'Совместные проекты', text);
    res.json({ success: true, project: updated, message: 'Проект обновлён, автор уведомлён' });
  } catch (err) {
    console.error('Admin edit project error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /users/:userId/projects-block — блокировка пользователя в модуле
router.post('/users/:userId/projects-block', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Укажите причину блокировки (минимум 5 символов)' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    await prisma.user.update({
      where: { id: userId },
      data: { projectsBlocked: true, projectsBlockReason: String(reason).trim() },
    });
    await log(null, 'user_blocked', (req as any).user.userId, String(reason).trim(), userId);
    await pushProjects(userId, 'Совместные проекты', `Вы заблокированы в модуле «Совместные проекты». Причина: ${String(reason).trim()}`);
    res.json({ success: true, message: 'Пользователь заблокирован в модуле' });
  } catch (err) {
    console.error('Admin block user error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /users/:userId/projects-unblock — разблокировка пользователя в модуле
router.post('/users/:userId/projects-unblock', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    await prisma.user.update({
      where: { id: userId },
      data: { projectsBlocked: false, projectsBlockReason: null },
    });
    await log(null, 'user_unblocked', (req as any).user.userId, null, userId);
    await pushProjects(userId, 'Совместные проекты', 'Вы разблокированы в модуле «Совместные проекты». Создание проектов снова доступно.');
    res.json({ success: true, message: 'Пользователь разблокирован в модуле' });
  } catch (err) {
    console.error('Admin unblock user error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;
