// 🆕 26.docx: изображения проектов (обложка + галерея) с модерацией.
// Проект целиком на повторную модерацию НЕ уходит — модерируется только картинка.
import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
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

const MAX_GALLERY = 3;
const UPLOADS_PER_DAY = 2;
const DAY_MS = 24 * 3600000;

const isAdmin = (req: any): boolean => req.user?.role === 'admin' || req.user?.role === 'SUPER_ADMIN';

const logModeration = (projectId: number, action: string, adminId: number | null, reason: string | null) =>
  prisma.projectModerationLog.create({ data: { projectId, action, adminId, reason } });

const pushProjects = async (userId: number, title: string, body: string) => {
  const settings = await prisma.userProjectsSettings.findUnique({ where: { userId } });
  if (settings && !settings.pushEnabled) return;
  await sendPushToUser(userId, title, body);
};

// Уведомление автору в ТП (тикет сразу с ответом) + push
const notifyAuthorTp = async (authorId: number, text: string) => {
  await prisma.supportTicket.create({
    data: { userId: authorId, subject: 'other', message: text, adminReply: text, status: 'answered' },
  });
  await pushProjects(authorId, 'Совместные проекты', text);
};

const deleteFileByUrl = (url: string) => {
  const filePath = path.join(UPLOADS_DIR, path.basename(url));
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
};

const recalcPendingFlag = async (projectId: number) => {
  const pending = await prisma.projectImage.count({ where: { projectId, status: 'pending' } });
  await prisma.project.update({ where: { id: projectId }, data: { hasPendingImages: pending > 0 } });
};

// Одобренная обложка становится публичной обложкой проекта; старые одобренные обложки удаляются
const applyApprovedCover = async (projectId: number, image: { id: number; url: string }) => {
  const oldCovers = await prisma.projectImage.findMany({
    where: { projectId, type: 'cover', status: 'approved', id: { not: image.id } },
  });
  for (const old of oldCovers) {
    deleteFileByUrl(old.url);
    await prisma.projectImage.delete({ where: { id: old.id } });
  }
  await prisma.project.update({ where: { id: projectId }, data: { coverImage: image.url } });
};

// POST /:id/images — загрузка изображения (автор → pending, админ → approved)
router.post('/:id/images', authenticateToken, (req: any, res: Response, next: any) => {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 5 МБ' : err.message || 'Ошибка загрузки файла';
      return res.status(400).json({ success: false, message });
    }
    next();
  });
}, async (req: any, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const userId = req.user.userId;
    const admin = isAdmin(req);
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    if (project.authorId !== userId && !admin) {
      return res.status(403).json({ success: false, message: 'Загружать изображения может только автор проекта или администратор' });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });
    const type = req.body.type === 'gallery' ? 'gallery' : req.body.type === 'cover' ? 'cover' : null;
    if (!type) return res.status(400).json({ success: false, message: 'Тип изображения: cover или gallery' });

    // Анти-спам: не более 2 загрузок картинок в сутки (админ без лимита)
    if (!admin) {
      const dayAgo = new Date(Date.now() - DAY_MS);
      const uploadedToday = await prisma.projectImage.count({ where: { uploadedBy: userId, createdAt: { gte: dayAgo } } });
      if (uploadedToday >= UPLOADS_PER_DAY) {
        return res.status(429).json({ success: false, message: 'Лимит: не более 2 загрузок изображений в сутки' });
      }
    }

    // Лимиты: 1 обложка + 3 галереи (отклонённые не считаются — автор может загрузить заново)
    if (type === 'gallery') {
      const galleryCount = await prisma.projectImage.count({ where: { projectId, type: 'gallery', status: { in: ['pending', 'approved'] } } });
      if (galleryCount >= MAX_GALLERY) {
        return res.status(400).json({ success: false, message: 'Лимит: не более 3 фото в галерее' });
      }
    } else {
      const pendingCover = await prisma.projectImage.findFirst({ where: { projectId, type: 'cover', status: 'pending' } });
      if (pendingCover) {
        return res.status(400).json({ success: false, message: 'Обложка уже на модерации — дождитесь решения или удалите её' });
      }
    }

    // Ресайз: обложка до 1200px, галерея до 800px по ширине, сжатие quality 80
    const width = type === 'cover' ? 1200 : 800;
    let compressed = await sharp(req.file.buffer).rotate().resize(width, null, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    let quality = 80;
    while (compressed.length > 1024 * 1024 && quality > 30) {
      quality -= 10;
      compressed = await sharp(req.file.buffer).rotate().resize(width, null, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality }).toBuffer();
    }
    const filename = `proj-${projectId}-${type}-${Date.now()}.jpg`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), compressed);
    const url = `/uploads/projects/${filename}`;

    const maxSort = await prisma.projectImage.aggregate({ where: { projectId }, _max: { sortOrder: true } });
    const status = admin ? 'approved' : 'pending';
    const image = await prisma.projectImage.create({
      data: { projectId, url, type, sortOrder: (maxSort._max.sortOrder ?? 0) + 1, status, uploadedBy: userId },
    });
    if (status === 'pending') {
      await prisma.project.update({ where: { id: projectId }, data: { hasPendingImages: true } });
    } else if (type === 'cover') {
      await applyApprovedCover(projectId, image);
    }
    res.json({ success: true, imageId: image.id, url, status });
  } catch (err) {
    console.error('Project image upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки изображения' });
  }
});

// GET /:id/images — список изображений (публично только approved; автору/админу все)
router.get('/:id/images', authenticateToken, async (req: any, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return res.status(404).json({ success: false, message: 'Проект не найден' });
    const canSeeAll = project.authorId === req.user.userId || isAdmin(req);
    const images = await prisma.projectImage.findMany({
      where: { projectId, ...(canSeeAll ? {} : { status: 'approved' }) },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    res.json({ success: true, images });
  } catch (err) {
    console.error('Project images list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id/images/:imageId/status — модерация (только админ)
router.put('/:id/images/:imageId/status', authenticateToken, requireAdmin, async (req: any, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    const { status, reason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Статус: approved или rejected' });
    }
    const image = await prisma.projectImage.findUnique({ where: { id: imageId }, include: { project: true } });
    if (!image || image.projectId !== projectId) return res.status(404).json({ success: false, message: 'Изображение не найдено' });
    if (image.status !== 'pending') return res.status(400).json({ success: false, message: 'Изображение уже прошло модерацию' });

    if (status === 'approved') {
      await prisma.projectImage.update({ where: { id: imageId }, data: { status: 'approved', rejectReason: null } });
      if (image.type === 'cover') await applyApprovedCover(projectId, image);
      await logModeration(projectId, 'image_approved', req.user.userId, null);
    } else {
      const rejectReason = reason ? String(reason).trim().slice(0, 500) : 'Причина не указана';
      // Файл удаляем, запись остаётся для истории; проект НЕ уходит на повторную модерацию
      deleteFileByUrl(image.url);
      await prisma.projectImage.update({ where: { id: imageId }, data: { status: 'rejected', rejectReason } });
      await logModeration(projectId, 'image_rejected', req.user.userId, rejectReason);
      await notifyAuthorTp(
        image.project.authorId,
        `Изображение для проекта «${image.project.title}» отклонено. Причина: ${rejectReason}`
      );
    }
    await recalcPendingFlag(projectId);
    res.json({ success: true });
  } catch (err) {
    console.error('Project image moderation error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /:id/images/:imageId — удаление (автор или админ)
router.delete('/:id/images/:imageId', authenticateToken, async (req: any, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    const image = await prisma.projectImage.findUnique({ where: { id: imageId }, include: { project: true } });
    if (!image || image.projectId !== projectId) return res.status(404).json({ success: false, message: 'Изображение не найдено' });
    if (image.project.authorId !== req.user.userId && !isAdmin(req)) {
      return res.status(403).json({ success: false, message: 'Удалять изображения может только автор проекта или администратор' });
    }
    if (image.status !== 'rejected') deleteFileByUrl(image.url);
    await prisma.projectImage.delete({ where: { id: imageId } });
    // Если удалили текущую публичную обложку — откатываемся к другой одобренной или заглушке
    if (image.project.coverImage === image.url) {
      const replacement = await prisma.projectImage.findFirst({
        where: { projectId, type: 'cover', status: 'approved' },
        orderBy: { sortOrder: 'asc' },
      });
      await prisma.project.update({ where: { id: projectId }, data: { coverImage: replacement?.url ?? null } });
    }
    await recalcPendingFlag(projectId);
    res.json({ success: true });
  } catch (err) {
    console.error('Project image delete error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;