// 🆕 26.docx: админка клубов — создание (по заявке в ТП), список, назначение управляющих
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';
import { randomUUID } from 'crypto';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const router = Router();
const prisma = new PrismaClient();

const UPLOADS_DIR = path.join(__dirname, '../../uploads/clubs');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG, PNG или WebP'));
  },
});

router.use(authenticateToken, requireAdmin);

// GET / — все клубы со счётчиками и управляющими
router.get('/', async (_req: Request, res: Response) => {
  try {
    const clubs = await prisma.club.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        members: { include: { user: { select: { id: true, phone: true } } }, orderBy: { joinedAt: 'asc' } },
        _count: { select: { events: true } },
      },
      take: 200,
    });
    res.json({
      success: true,
      clubs: clubs.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        coverImage: c.coverImage,
        inviteCode: c.inviteCode,
        status: c.status,
        createdAt: c.createdAt,
        membersCount: c.members.length,
        eventsCount: c._count.events,
        admins: c.members.filter((m) => m.role === 'admin').map((m) => ({ userId: m.userId, phone: m.user.phone })),
      })),
    });
  } catch (err) {
    console.error('Admin clubs list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST / — создать клуб (multipart: name, description, cover — опционально)
router.post('/', (req: Request, res: Response, next: any) => {
  upload.single('cover')(req, res, (err: any) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 5 МБ' : err.message || 'Ошибка загрузки файла';
      return res.status(400).json({ success: false, message });
    }
    next();
  });
}, async (req: Request, res: Response) => {
  try {
    const name = String(req.body.name || '').trim();
    if (name.length < 3 || name.length > 100) {
      return res.status(400).json({ success: false, message: 'Название клуба: от 3 до 100 символов' });
    }
    const description = req.body.description ? String(req.body.description).trim() : null;
    const inviteCode = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    const club = await prisma.club.create({
      data: { name, description, inviteCode, createdBy: (req as any).user.userId, status: 'active' },
    });
    if (req.file) {
      const compressed = await sharp(req.file.buffer).rotate().resize(1200, null, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      const filename = `club-${club.id}-${Date.now()}.jpg`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), compressed);
      await prisma.club.update({ where: { id: club.id }, data: { coverImage: `/uploads/clubs/${filename}` } });
    }
    const created = await prisma.club.findUnique({ where: { id: club.id } });
    res.json({ success: true, club: created });
  } catch (err) {
    console.error('Admin club create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/admins — назначить управляющего (userId или phone)
router.post('/:id/admins', async (req: Request, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club) return res.status(404).json({ success: false, message: 'Клуб не найден' });
    const target = req.body.userId != null && req.body.userId !== ''
      ? await prisma.user.findUnique({ where: { id: Number(req.body.userId) } })
      : req.body.phone
        ? await prisma.user.findUnique({ where: { phone: String(req.body.phone).trim() } })
        : null;
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    await prisma.clubMember.upsert({
      where: { clubId_userId: { clubId, userId: target.id } },
      update: { role: 'admin' },
      create: { clubId, userId: target.id, role: 'admin' },
    });
    await sendPushToUser(target.id, 'Билеты', `Вы назначены управляющим клуба «${club.name}»`);
    res.json({ success: true });
  } catch (err) {
    console.error('Admin club assign error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /:id/admins/:userId — снять управляющего (остаётся участником)
router.delete('/:id/admins/:userId', async (req: Request, res: Response) => {
  try {
    const clubId = Number(req.params.id);
    const userId = Number(req.params.userId);
    const member = await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } });
    if (!member || member.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Управляющий не найден' });
    }
    await prisma.clubMember.update({ where: { id: member.id }, data: { role: 'member' } });
    res.json({ success: true });
  } catch (err) {
    console.error('Admin club demote error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;