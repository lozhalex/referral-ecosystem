// 🆕 27.docx: админка аренды — баны в модуле, поиск и редактирование объявлений
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { sendPushToUser } from '../utils/pushSender';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken, requireAdmin);

const parseArr = (s: string): string[] => {
  try { const a = JSON.parse(s); return Array.isArray(a) ? a.map(String) : []; } catch { return []; }
};

// GET /bans — список забаненных в модуле
router.get('/bans', async (_req: Request, res: Response) => {
  try {
    const bans = await prisma.rentalBan.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, phone: true } } },
    });
    res.json({
      success: true,
      bans: bans.map((b) => ({ id: b.id, userId: b.userId, phone: b.user.phone, reason: b.reason, bannedBy: b.bannedBy, createdAt: b.createdAt })),
    });
  } catch (err) {
    console.error('Admin rental bans error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /users/:id/ban — бан в модуле аренды
router.post('/users/:id/ban', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ success: false, message: 'Причина бана: минимум 5 символов' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    const existing = await prisma.rentalBan.findUnique({ where: { userId } });
    if (existing) return res.status(400).json({ success: false, message: 'Пользователь уже забанен в модуле' });
    await prisma.rentalBan.create({ data: { userId, reason: reason.slice(0, 500), bannedBy: (req as any).user.userId } });
    // Активные объявления блокируем
    await prisma.rentalListing.updateMany({ where: { authorId: userId, status: 'active' }, data: { status: 'banned' } });
    const settings = await prisma.userRentalsSettings.findUnique({ where: { userId } });
    if (!settings || settings.pushEnabled) {
      await sendPushToUser(userId, 'Аренда и коливинг', `Вы заблокированы в модуле аренды. Причина: ${reason}`);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Admin rental ban error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /users/:id/ban — разбан
router.delete('/users/:id/ban', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const existing = await prisma.rentalBan.findUnique({ where: { userId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Бан не найден' });
    await prisma.rentalBan.delete({ where: { id: existing.id } });
    // Заблокированные баном объявления возвращаем на паузу (автор сам активирует)
    await prisma.rentalListing.updateMany({ where: { authorId: userId, status: 'banned' }, data: { status: 'paused' } });
    res.json({ success: true });
  } catch (err) {
    console.error('Admin rental unban error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /listing/:id — поиск объявления по ID для редактирования
router.get('/listing/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = await prisma.rentalListing.findUnique({
      where: { id },
      include: { city: { select: { name: true } }, author: { select: { id: true, phone: true } } },
    });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    res.json({ success: true, listing: { ...listing, amenities: parseArr(listing.amenities), photos: parseArr(listing.photos) } });
  } catch (err) {
    console.error('Admin rental listing error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /listing/:id — редактирование объявления админом:
// флаг isEditedByAdmin, push автору, объявление остаётся активным
router.put('/listing/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = await prisma.rentalListing.findUnique({ where: { id } });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });

    const data: any = { isEditedByAdmin: true };
    const { title, description, price, deposit, address, rooms, totalArea, floor, floorsTotal, amenities, photos, houseRules, type, purpose } = req.body;
    if (type !== undefined) {
      if (!['apartment', 'room', 'coliving'].includes(type)) return res.status(400).json({ success: false, message: 'Недопустимый тип' });
      data.type = type;
    }
    if (purpose !== undefined) {
      if (!['rent_out', 'rent_in', 'coliving'].includes(purpose)) return res.status(400).json({ success: false, message: 'Недопустимая цель' });
      data.purpose = purpose;
    }
    if (title !== undefined) {
      const t = String(title).trim();
      if (t.length < 3 || t.length > 120) return res.status(400).json({ success: false, message: 'Название: от 3 до 120 символов' });
      data.title = t;
    }
    if (description !== undefined) data.description = description ? String(description).trim().slice(0, 3000) : null;
    if (price !== undefined) {
      const p = Number(price);
      if (!Number.isInteger(p) || p <= 0) return res.status(400).json({ success: false, message: 'Цена: целое число больше 0' });
      data.price = p;
    }
    if (deposit !== undefined) {
      if (deposit == null || deposit === '') data.deposit = null;
      else {
        const dep = Number(deposit);
        if (!Number.isInteger(dep) || dep < 0) return res.status(400).json({ success: false, message: 'Залог: целое число ≥ 0' });
        data.deposit = dep;
      }
    }
    if (address !== undefined) {
      const a = String(address).trim();
      if (!a || a.length > 200) return res.status(400).json({ success: false, message: 'Укажите адрес' });
      data.address = a;
    }
    for (const key of ['rooms', 'floor', 'floorsTotal']) {
      if (req.body[key] !== undefined) {
        if (req.body[key] == null || req.body[key] === '') data[key] = null;
        else {
          const n = Number(req.body[key]);
          if (!Number.isInteger(n) || n < 0) return res.status(400).json({ success: false, message: `${key}: целое число ≥ 0` });
          data[key] = n;
        }
      }
    }
    if (totalArea !== undefined) {
      if (totalArea == null || totalArea === '') data.totalArea = null;
      else {
        const n = Number(totalArea);
        if (!(n > 0)) return res.status(400).json({ success: false, message: 'Площадь: число больше 0' });
        data.totalArea = n;
      }
    }
    if (amenities !== undefined) {
      if (!Array.isArray(amenities)) return res.status(400).json({ success: false, message: 'Удобства: массив' });
      data.amenities = JSON.stringify(amenities.map(String).slice(0, 30));
    }
    if (photos !== undefined) {
      if (!Array.isArray(photos) || photos.length > 10) return res.status(400).json({ success: false, message: 'Фото: массив до 10 URL' });
      data.photos = JSON.stringify(photos.map(String));
    }
    if (houseRules !== undefined) data.houseRules = houseRules ? String(houseRules).trim().slice(0, 2000) : null;

    const effectiveType = data.type ?? listing.type;
    const effectiveRules = data.houseRules !== undefined ? data.houseRules : listing.houseRules;
    if (effectiveType === 'coliving' && !effectiveRules) {
      return res.status(400).json({ success: false, message: 'Для коливинга укажите правила дома' });
    }
    if (effectiveType === 'coliving') data.isSmartOnly = true;

    // Объявление НЕ снимается с публикации — статус не трогаем
    await prisma.rentalListing.update({ where: { id }, data });
    const settings = await prisma.userRentalsSettings.findUnique({ where: { userId: listing.authorId } });
    if (!settings || settings.pushEnabled) {
      await sendPushToUser(listing.authorId, 'Аренда и коливинг', `Администратор отредактировал ваше объявление «${listing.title}». Проверьте изменения`);
    }
    res.json({ success: true, message: 'Объявление обновлено, автор уведомлён' });
  } catch (err) {
    console.error('Admin rental edit error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;