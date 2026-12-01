import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAdmin } from '../middleware/requireAdmin';
import { authenticateToken } from '../middleware/authenticateToken';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { requireEventsAdmin } from '../middleware/requireAdmin';

const UPLOADS_DIR = path.join(__dirname, '../../uploads/events');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG, PNG или WebP'));
  },
});

const router = Router();
const prisma = new PrismaClient();

// 🆕 Подключаем аутентификацию ко ВСЕМ роутам
router.use(authenticateToken);

// GET /api/events — список активных мероприятий с контролерами
router.get('/', async (req: Request, res: Response) => {
  try {
    const events = await prisma.event.findMany({
      where: { isActive: true },
      orderBy: { eventDate: 'asc' },
      include: {
        _count: { select: { tickets: true, controllers: true } },
        controllers: {
          include: {
            user: { select: { id: true, phone: true, role: true } }
          }
        }
      }
    });
    const result = events.map(e => ({
      id: e.id,
      title: e.title,
      description: e.description,
      location: e.location,
      eventDate: e.eventDate,
      cashbackAmount: e.cashbackAmount,
      referrerBonus: e.referrerBonus,
      isActive: e.isActive,
      posterUrl: e.posterUrl,
      isFree: e.isFree,
      maxTickets: e.maxTickets,
      ticketsCount: e._count.tickets,
      controllersCount: e._count.controllers,
      controllers: e.controllers
    }));
    res.json({ success: true, events: result });
  } catch (err) {
    console.error('❌ Events list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при загрузке мероприятий' });
  }
});

// POST /api/events — создание мероприятия (только admin)
router.post('/', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const { title, description, location, eventDate, cashbackAmount, referrerBonus, posterUrl, isFree, maxTickets } = req.body;
    if (!title || !eventDate) {
      return res.status(400).json({ success: false, message: 'Название и дата обязательны' });
    }
    const event = await prisma.event.create({
      data: {
        title,
        description: description || null,
        location: location || null,
        eventDate: new Date(eventDate),
        cashbackAmount: cashbackAmount !== undefined ? Number(cashbackAmount) : 50,
        referrerBonus: referrerBonus !== undefined ? Number(referrerBonus) : 100,
        posterUrl: posterUrl || null,
        isFree: isFree || false,
        maxTickets: maxTickets !== undefined && maxTickets !== '' ? Number(maxTickets) : null
      }
    });
    res.json({ success: true, event });
  } catch (err) {
    console.error('❌ Event create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при создании мероприятия' });
  }
});

// 🆕 PUT /api/events/:id — редактирование мероприятия (только admin)
router.put('/:id', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.id);
    const { title, description, location, eventDate, cashbackAmount, referrerBonus, posterUrl, isFree, maxTickets } = req.body;
    
    const event = await prisma.event.update({
      where: { id: eventId },
      data: {
        title,
        description: description !== undefined ? description : undefined,
        location: location !== undefined ? location : undefined,
        eventDate: eventDate ? new Date(eventDate) : undefined,
        cashbackAmount: cashbackAmount !== undefined ? Number(cashbackAmount) : undefined,
        referrerBonus: referrerBonus !== undefined ? Number(referrerBonus) : undefined,
        posterUrl: posterUrl !== undefined ? posterUrl : undefined,
        isFree: isFree !== undefined ? isFree : undefined,
        maxTickets: maxTickets !== undefined ? (maxTickets === '' ? null : Number(maxTickets)) : undefined
      }
    });
    res.json({ success: true, event });
  } catch (err) {
    console.error('❌ Event update error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при редактировании мероприятия' });
  }
});

// POST /api/events/:id/controllers — назначение контролера
router.post('/:id/controllers', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.id);
    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'userId обязателен' });
    }
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return res.status(404).json({ success: false, message: 'Мероприятие не найдено' });
    }
    const user = await prisma.user.findUnique({ where: { id: Number(userId) } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    }
    if (user.role !== 'controller' && user.role !== 'admin') {
      await prisma.user.update({ where: { id: Number(userId) }, data: { role: 'controller' } });
    }
    const controller = await prisma.eventController.create({
      data: { eventId, userId: Number(userId) }
    });
    res.json({ success: true, controller });
  } catch (err: any) {
    if (err.code === 'P2002') {
      return res.status(400).json({ success: false, message: 'Этот контролер уже назначен' });
    }
    console.error('❌ Event controller error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /api/events/:eventId/controllers/:userId
router.delete('/:eventId/controllers/:userId', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.eventId);
    const userId = Number(req.params.userId);
    await prisma.eventController.delete({
      where: {
        eventId_userId: { eventId, userId }
      }
    });
    res.json({ success: true, message: 'Контролер успешно удален' });
  } catch (err: any) {
    if (err.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Назначение не найдено' });
    }
    console.error('❌ Event controller delete error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// ЗАГРУЗКА КАРТИНОК МЕРОПРИЯТИЙ
// ==========================================

// POST /api/events/:id/poster — загрузка афиши
router.post('/:id/poster', requireEventsAdmin, upload.single('poster'), async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.id);
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return res.status(404).json({ success: false, message: 'Мероприятие не найдено' });

    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });

    // Сжатие через sharp
    let compressed = await sharp(req.file.buffer)
      .rotate()
      .resize(800, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    // Если всё ещё больше 1MB — уменьшаем качество
    let quality = 85;
    while (compressed.length > 1024 * 1024 && quality > 30) {
      quality -= 10;
      compressed = await sharp(req.file.buffer)
        .rotate()
        .resize(800, 1200, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
    }

    // Удаляем старую картинку если есть
    if (event.posterUrl) {
      const oldPath = path.join(UPLOADS_DIR, path.basename(event.posterUrl));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    // Сохраняем файл
    const filename = `event-${eventId}-${Date.now()}.jpg`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), compressed);

    // Обновляем URL в БД
    const posterUrl = `/uploads/events/${filename}`;
    await prisma.event.update({
      where: { id: eventId },
      data: { posterUrl }
    });

    res.json({ success: true, posterUrl });
  } catch (err) {
    console.error('Event poster upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки картинки' });
  }
});

// DELETE /api/events/:id/poster — удаление афиши
router.delete('/:id/poster', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const eventId = Number(req.params.id);
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return res.status(404).json({ success: false, message: 'Мероприятие не найдено' });

    if (event.posterUrl) {
      const filePath = path.join(UPLOADS_DIR, path.basename(event.posterUrl));
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    await prisma.event.update({
      where: { id: eventId },
      data: { posterUrl: null }
    });

    res.json({ success: true, message: 'Картинка удалена' });
  } catch (err) {
    console.error('Event poster delete error:', err);
    res.status(500).json({ success: false, message: 'Ошибка удаления картинки' });
  }
});

// GET /api/events/users — список пользователей для назначения контролёров
// Доступно: admin, SUPER_ADMIN, event_organizer
router.get('/users', requireEventsAdmin, async (req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, phone: true, role: true },
      orderBy: { phone: 'asc' }
    });
    res.json({ success: true, users });
  } catch (err) {
    console.error('Events users list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;