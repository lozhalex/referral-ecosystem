// 🆕 27.docx: Аренда жилья и коливинг.
// Тарифы: просмотр всем, размещение ФРИ/СМАРТ, коливинг только СМАРТ.
// Лимиты активных объявлений: ФРИ=1, СМАРТ без лимита. Избранное: 10.
import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { sendPushToUser } from '../utils/pushSender';
import { checkAndUnlockAchievements } from '../utils/achievements';
import { randomUUID } from 'crypto';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import PDFDocument from 'pdfkit';

const router = Router();
const prisma = new PrismaClient();
router.use(authenticateToken);

const UPLOADS_DIR = path.join(__dirname, '../../uploads/rentals');
const CONTRACTS_DIR = path.join(__dirname, '../../uploads/contracts');
for (const dir of [UPLOADS_DIR, CONTRACTS_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}
// Кириллический шрифт для PDF: локальный assets, на Linux-сервере — DejaVu
const FONT_CANDIDATES = [
  path.join(__dirname, '../../assets/fonts/arial.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
];

const MAX_PHOTOS = 10;
const MAX_FAVORITES = 10;
const FREE_ACTIVE_LIMIT = 1;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Только JPG, PNG или WebP'));
  },
});

const isAdmin = (req: any): boolean => req.user?.role === 'admin' || req.user?.role === 'SUPER_ADMIN';
const parseArr = (s: string): string[] => {
  try { const a = JSON.parse(s); return Array.isArray(a) ? a.map(String) : []; } catch { return []; }
};

const listingView = (l: any, favoriteIds?: Set<number>) => ({
  ...l,
  amenities: parseArr(l.amenities),
  photos: parseArr(l.photos),
  ...(favoriteIds ? { isFavorite: favoriteIds.has(l.id) } : {}),
});

async function getTariff(userId: number): Promise<string> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { rcbTariff: true } });
  return u?.rcbTariff || 'none';
}

async function isBanned(userId: number): Promise<boolean> {
  return !!(await prisma.rentalBan.findUnique({ where: { userId } }));
}

// Push с учётом настроек модуля (27_2.docx)
async function pushRentals(userId: number, title: string, body: string) {
  const settings = await prisma.userRentalsSettings.findUnique({ where: { userId } });
  if (settings && !settings.pushEnabled) return;
  await sendPushToUser(userId, title, body);
}

// Ачивки модуля (синхронизация через action='sync')
const RENTAL_ACHIEVEMENTS: Record<string, { title: string; description: string; icon: string }> = {
  FIRST_LISTING: { title: 'Первое объявление', description: 'Размещено 1-е объявление', icon: '🏠' },
  FIRST_LEASE: { title: 'Первый договор', description: 'Заключена 1-я сделка аренды', icon: '📝' },
  FIRST_REVIEW: { title: 'Первый отзыв', description: 'Оставлен 1-й отзыв о сделке', icon: '⭐' },
  LANDLORD_3: { title: 'Опытный арендодатель', description: 'Размещено 3 объявления', icon: '🔑' },
};

async function userRating(userId: number): Promise<{ rating: number | null; reviewsCount: number }> {
  const agg = await prisma.rentalReview.aggregate({ where: { targetId: userId }, _avg: { rating: true }, _count: { id: true } });
  return { rating: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null, reviewsCount: agg._count.id };
}

// Валидация полей объявления (create/update). Возвращает data или строку-ошибку.
async function validateListingBody(body: any, partial: boolean): Promise<{ data?: any; error?: string }> {
  const data: any = {};
  if (!partial || body.type !== undefined) {
    if (!['apartment', 'room', 'coliving'].includes(body.type)) return { error: 'Тип: apartment, room или coliving' };
    data.type = body.type;
  }
  if (!partial || body.title !== undefined) {
    const t = String(body.title || '').trim();
    if (t.length < 3 || t.length > 120) return { error: 'Название: от 3 до 120 символов' };
    data.title = t;
  }
  if (!partial || body.price !== undefined) {
    const p = Number(body.price);
    if (!Number.isInteger(p) || p <= 0) return { error: 'Цена: целое число больше 0' };
    data.price = p;
  }
  if (!partial || body.cityId !== undefined) {
    const city = await prisma.city.findFirst({ where: { id: Number(body.cityId), isActive: true } });
    if (!city) return { error: 'Город не найден' };
    data.cityId = city.id;
  }
  if (!partial || body.address !== undefined) {
    const a = String(body.address || '').trim();
    if (!a || a.length > 200) return { error: 'Укажите адрес (до 200 символов)' };
    data.address = a;
  }
  if (body.purpose !== undefined) {
    if (!['rent_out', 'rent_in', 'coliving'].includes(body.purpose)) return { error: 'Цель: rent_out (сдать), rent_in (снять) или coliving' };
    data.purpose = body.purpose;
  }
  if (body.description !== undefined) data.description = body.description ? String(body.description).trim().slice(0, 3000) : null;
  if (body.deposit !== undefined) {
    if (body.deposit == null || body.deposit === '') data.deposit = null;
    else {
      const dep = Number(body.deposit);
      if (!Number.isInteger(dep) || dep < 0) return { error: 'Залог: целое число ≥ 0' };
      data.deposit = dep;
    }
  }
  for (const key of ['rooms', 'floor', 'floorsTotal']) {
    if (body[key] !== undefined) {
      if (body[key] == null || body[key] === '') data[key] = null;
      else {
        const n = Number(body[key]);
        if (!Number.isInteger(n) || n < 0) return { error: `${key}: целое число ≥ 0` };
        data[key] = n;
      }
    }
  }
  if (body.totalArea !== undefined) {
    if (body.totalArea == null || body.totalArea === '') data.totalArea = null;
    else {
      const n = Number(body.totalArea);
      if (!(n > 0)) return { error: 'Площадь: число больше 0' };
      data.totalArea = n;
    }
  }
  if (body.amenities !== undefined) {
    if (!Array.isArray(body.amenities)) return { error: 'Удобства: массив' };
    data.amenities = JSON.stringify(body.amenities.map((a: any) => String(a).trim()).filter(Boolean).slice(0, 30));
  }
  if (body.photos !== undefined) {
    if (!Array.isArray(body.photos)) return { error: 'Фото: массив URL' };
    if (body.photos.length > MAX_PHOTOS) return { error: `Не более ${MAX_PHOTOS} фото` };
    data.photos = JSON.stringify(body.photos.map(String));
  }
  if (body.houseRules !== undefined) data.houseRules = body.houseRules ? String(body.houseRules).trim().slice(0, 2000) : null;
  if (body.isSmartOnly !== undefined) data.isSmartOnly = !!body.isSmartOnly;
  return { data };
}

// GET / — лента объявлений (только active; не-СМАРТ не видит isSmartOnly; буст СМАРТ)
router.get('/', async (req: any, res: Response) => {
  try {
    const tariff = await getTariff(req.user.userId);
    const where: any = { status: 'active' };
    if (tariff !== 'smart') where.isSmartOnly = false;
    if (req.query.cityId) where.cityId = Number(req.query.cityId);
    if (req.query.type && ['apartment', 'room', 'coliving'].includes(String(req.query.type))) where.type = String(req.query.type);
    if (req.query.smartOnly === '1') where.author = { rcbTariff: 'smart' };
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);
    if (Number.isFinite(minPrice) && minPrice > 0) where.price = { ...(where.price || {}), gte: minPrice };
    if (Number.isFinite(maxPrice) && maxPrice > 0) where.price = { ...(where.price || {}), lte: maxPrice };

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const [total, listings, favorites] = await Promise.all([
      prisma.rentalListing.count({ where }),
      prisma.rentalListing.findMany({
        where,
        // Буст СМАРТ-объявлений, затем новые, затем популярные
        orderBy: [{ author: { rcbTariff: 'desc' } }, { createdAt: 'desc' }, { views: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { city: { select: { name: true } }, author: { select: { id: true, rcbTariff: true } } },
      }),
      prisma.rentalFavorite.findMany({ where: { userId: req.user.userId }, select: { listingId: true } }),
    ]);
    const favIds = new Set(favorites.map((f) => f.listingId));
    res.json({ success: true, listings: listings.map((l) => listingView(l, favIds)), total, page, limit });
  } catch (err) {
    console.error('Rentals feed error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST / — создать объявление (сразу active, пост-модерация)
router.post('/', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    if (await isBanned(userId)) {
      return res.status(403).json({ success: false, code: 'RENTAL_BANNED', message: 'Вы заблокированы в модуле аренды' });
    }
    const tariff = await getTariff(userId);
    if (tariff !== 'free' && tariff !== 'smart') {
      return res.status(403).json({ success: false, code: 'TARIFF_REQUIRED', message: 'Размещение объявлений доступно в тарифе ФРИ или СМАРТ' });
    }
    if (req.body.type === 'coliving' && tariff !== 'smart') {
      return res.status(403).json({ success: false, code: 'SMART_REQUIRED', message: 'Коливинг доступен только в тарифе СМАРТ' });
    }
    const { data, error } = await validateListingBody(req.body, false);
    if (error) return res.status(400).json({ success: false, message: error });
    if (data.type === 'coliving' && !data.houseRules) {
      return res.status(400).json({ success: false, message: 'Для коливинга укажите правила дома' });
    }
    if (tariff === 'free') {
      const activeCount = await prisma.rentalListing.count({ where: { authorId: userId, status: 'active' } });
      if (activeCount >= FREE_ACTIVE_LIMIT) {
        return res.status(400).json({ success: false, message: 'Лимит тарифа ФРИ: 1 активное объявление. СМАРТ — без лимита.' });
      }
    }
    const listing = await prisma.rentalListing.create({
      data: {
        ...data,
        authorId: userId,
        status: 'active',
        isSmartOnly: data.type === 'coliving' ? true : !!data.isSmartOnly,
        amenities: data.amenities || '[]',
        photos: data.photos || '[]',
      },
    });
    await checkAndUnlockAchievements(userId, 'sync');
    res.json({ success: true, listingId: listing.id });
  } catch (err) {
    console.error('Rental create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /upload — загрузка фото объявления
router.post('/upload', (req: any, res: Response, next: any) => {
  upload.single('photo')(req, res, (err: any) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 5 МБ' : err.message || 'Ошибка загрузки файла';
      return res.status(400).json({ success: false, message });
    }
    next();
  });
}, async (req: any, res: Response) => {
  try {
    if (await isBanned(req.user.userId)) {
      return res.status(403).json({ success: false, message: 'Вы заблокированы в модуле аренды' });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'Файл не загружен' });
    const compressed = await sharp(req.file.buffer).rotate().resize(1200, null, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    const filename = `rental-${req.user.userId}-${Date.now()}-${randomUUID().slice(0, 6)}.jpg`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), compressed);
    res.json({ success: true, url: `/uploads/rentals/${filename}` });
  } catch (err) {
    console.error('Rental photo upload error:', err);
    res.status(500).json({ success: false, message: 'Ошибка загрузки фото' });
  }
});

// GET /my — мои объявления + сделки (арендатор и арендодатель)
router.get('/my', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const [listings, asTenant, asLandlord, myReviews] = await Promise.all([
      prisma.rentalListing.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        include: { city: { select: { name: true } } },
      }),
      prisma.leaseAgreement.findMany({
        where: { tenantId: userId },
        orderBy: { createdAt: 'desc' },
        include: { listing: { select: { id: true, title: true, address: true, city: { select: { name: true } } } } },
      }),
      prisma.leaseAgreement.findMany({
        where: { landlordId: userId },
        orderBy: { createdAt: 'desc' },
        include: { listing: { select: { id: true, title: true, address: true, city: { select: { name: true } } } } },
      }),
      prisma.rentalReview.findMany({ where: { reviewerId: userId }, select: { leaseId: true } }),
    ]);
    const reviewed = new Set(myReviews.map((r) => r.leaseId));
    const withReviewFlag = (leases: any[]) => leases.map((l) => ({ ...l, canReview: !reviewed.has(l.id) }));
    const reviewsReceivedCount = await prisma.rentalReview.count({ where: { targetId: userId } });
    res.json({
      success: true,
      listings: listings.map((l) => listingView(l)),
      leasesAsTenant: withReviewFlag(asTenant),
      leasesAsLandlord: withReviewFlag(asLandlord),
      stats: {
        listingsCount: listings.length,
        leasesCount: asTenant.length + asLandlord.length,
        reviewsReceivedCount,
      },
    });
  } catch (err) {
    console.error('Rentals my error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /favorites — избранное
router.get('/favorites', async (req: any, res: Response) => {
  try {
    const favorites = await prisma.rentalFavorite.findMany({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
      include: { listing: { include: { city: { select: { name: true } }, author: { select: { id: true, rcbTariff: true } } } } },
    });
    const favIds = new Set(favorites.map((f) => f.listingId));
    res.json({ success: true, listings: favorites.map((f) => listingView(f.listing, favIds)) });
  } catch (err) {
    console.error('Rentals favorites error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /favorites/:id — добавить/убрать избранное (лимит 10)
router.post('/favorites/:id', async (req: any, res: Response) => {
  try {
    const listingId = Number(req.params.id);
    const userId = req.user.userId;
    const listing = await prisma.rentalListing.findUnique({ where: { id: listingId } });
    if (!listing || listing.status !== 'active') {
      return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    }
    const existing = await prisma.rentalFavorite.findUnique({ where: { userId_listingId: { userId, listingId } } });
    if (existing) {
      await prisma.rentalFavorite.delete({ where: { id: existing.id } });
      return res.json({ success: true, favorited: false });
    }
    const count = await prisma.rentalFavorite.count({ where: { userId } });
    if (count >= MAX_FAVORITES) {
      return res.status(400).json({ success: false, message: `Лимит избранного: ${MAX_FAVORITES} объявлений` });
    }
    await prisma.rentalFavorite.create({ data: { userId, listingId } });
    res.json({ success: true, favorited: true });
  } catch (err) {
    console.error('Rental favorite error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /settings — настройки модуля (27_2.docx)
router.get('/settings', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const [settings, user] = await Promise.all([
      prisma.userRentalsSettings.findUnique({ where: { userId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { phoneShareConsent: true } }),
    ]);
    res.json({
      success: true,
      settings: {
        pushEnabled: settings?.pushEnabled ?? true,
        cityId: settings?.cityId ?? null,
        phoneShareConsent: !!user?.phoneShareConsent,
      },
    });
  } catch (err) {
    console.error('Rentals settings get error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /settings — город-дефолт, push, приватность телефона
router.put('/settings', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { pushEnabled, cityId, phoneShareConsent } = req.body;
    const data: any = {};
    if (pushEnabled !== undefined) data.pushEnabled = !!pushEnabled;
    if (cityId !== undefined) {
      if (cityId == null || cityId === '') data.cityId = null;
      else {
        const city = await prisma.city.findFirst({ where: { id: Number(cityId), isActive: true } });
        if (!city) return res.status(400).json({ success: false, message: 'Город не найден' });
        data.cityId = city.id;
      }
    }
    await prisma.userRentalsSettings.upsert({ where: { userId }, update: data, create: { userId, ...data } });
    if (phoneShareConsent !== undefined) {
      await prisma.user.update({ where: { id: userId }, data: { phoneShareConsent: !!phoneShareConsent } });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Rentals settings save error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /achievements — ачивки модуля + синхронизация (action='sync')
router.get('/achievements', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    for (const [code, meta] of Object.entries(RENTAL_ACHIEVEMENTS)) {
      await prisma.achievement.upsert({
        where: { code },
        update: { ...meta, module: 'rentals' },
        create: { code, ...meta, module: 'rentals' },
      });
    }
    await checkAndUnlockAchievements(userId, 'sync');
    const all = await prisma.achievement.findMany({ where: { module: 'rentals' }, orderBy: { id: 'asc' } });
    const unlocked = await prisma.userAchievement.findMany({
      where: { userId, achievement: { module: 'rentals' } },
      select: { achievementId: true, unlockedAt: true },
    });
    const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));
    res.json({
      success: true,
      achievements: all.map((a) => ({
        code: a.code, title: a.title, description: a.description, icon: a.icon,
        unlocked: unlockedMap.has(a.id), unlockedAt: unlockedMap.get(a.id) ?? null,
      })),
    });
  } catch (err) {
    console.error('Rentals achievements error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /leases/:id/review — двусторонний отзыв по сделке
router.post('/leases/:id/review', async (req: any, res: Response) => {
  try {
    const leaseId = Number(req.params.id);
    const userId = req.user.userId;
    const lease = await prisma.leaseAgreement.findUnique({ where: { id: leaseId } });
    if (!lease) return res.status(404).json({ success: false, message: 'Сделка не найдена' });
    if (lease.tenantId !== userId && lease.landlordId !== userId) {
      return res.status(403).json({ success: false, message: 'Отзыв могут оставить только участники сделки' });
    }
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Оценка: целое число от 1 до 5' });
    }
    const existing = await prisma.rentalReview.findUnique({ where: { leaseId_reviewerId: { leaseId, reviewerId: userId } } });
    if (existing) return res.status(400).json({ success: false, message: 'Вы уже оставили отзыв по этой сделке' });
    const targetId = userId === lease.tenantId ? lease.landlordId : lease.tenantId;
    const role = userId === lease.tenantId ? 'landlord' : 'tenant';
    await prisma.rentalReview.create({
      data: { leaseId, reviewerId: userId, targetId, rating, role, comment: req.body.comment ? String(req.body.comment).trim().slice(0, 1000) : null },
    });
    const { rating: avg, reviewsCount } = await userRating(targetId);
    await checkAndUnlockAchievements(userId, 'sync');
    res.json({ success: true, targetRating: avg, targetReviewsCount: reviewsCount });
  } catch (err) {
    console.error('Rental review error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /meters/migrate — перенос учёта приборов в Домовой по новому адресу
router.post('/meters/migrate', async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { newApartmentComment, billingDay, meters } = req.body;
    if (!newApartmentComment || String(newApartmentComment).trim() === '') {
      return res.status(400).json({ success: false, message: 'Укажите название новой квартиры' });
    }
    const day = Number(billingDay ?? 20);
    if (!Number.isInteger(day) || day < 1 || day > 28) {
      return res.status(400).json({ success: false, message: 'Расчётный день: от 1 до 28' });
    }
    if (!Array.isArray(meters) || meters.length === 0) {
      return res.status(400).json({ success: false, message: 'Укажите счётчики для переноса' });
    }
    const oldApartments = await prisma.apartment.findMany({
      where: { userId, isActive: true },
      include: { meters: { where: { isActive: true } } },
    });
    const oldMeters = oldApartments.flatMap((a) => a.meters);
    const requested: { old: any; initialReading: number }[] = [];
    for (const m of meters) {
      const serial = String(m.serialNumber || '').trim();
      const old = oldMeters.find((om) => om.serialNumber === serial);
      if (!old) {
        return res.status(400).json({ success: false, message: `Счётчик с серийным номером ${serial} не найден среди ваших активных` });
      }
      const initial = Number(m.initialReading ?? 0);
      if (!(initial >= 0)) return res.status(400).json({ success: false, message: 'Начальное показание: число ≥ 0' });
      requested.push({ old, initialReading: initial });
    }
    const newApartmentId = await prisma.$transaction(async (tx) => {
      const apt = await tx.apartment.create({
        data: { userId, comment: String(newApartmentComment).trim().slice(0, 100), billingDay: day, cityId: oldApartments[0]?.cityId ?? null },
      });
      for (let i = 0; i < requested.length; i++) {
        const { old, initialReading } = requested[i];
        await tx.meter.create({
          data: {
            userId, apartmentId: apt.id, type: old.type, comment: old.comment,
            serialNumber: old.serialNumber, initialReading, sortOrder: i,
            tariffType: old.tariffType,
          },
        });
        // Старый счётчик архивируем: история показаний сохраняется, серийник освобождается
        await tx.meter.update({ where: { id: old.id }, data: { isActive: false } });
      }
      // Старые квартиры → архив
      await tx.apartment.updateMany({ where: { userId, isActive: true, id: { not: apt.id } }, data: { isActive: false } });
      return apt.id;
    });
    res.json({ success: true, apartmentId: newApartmentId, migratedCount: requested.length });
  } catch (err) {
    console.error('Meters migrate error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id — детали объявления + счётчик просмотров
router.get('/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = await prisma.rentalListing.findUnique({
      where: { id },
      include: { city: { select: { name: true } }, author: { select: { id: true, createdAt: true, rcbTariff: true } } },
    });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    const mine = listing.authorId === req.user.userId;
    if (listing.status !== 'active' && !mine && !isAdmin(req)) {
      return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    }
    const tariff = await getTariff(req.user.userId);
    if (listing.isSmartOnly && tariff !== 'smart' && !mine && !isAdmin(req)) {
      return res.status(403).json({ success: false, code: 'SMART_REQUIRED', message: 'Объявление доступно только в тарифе СМАРТ' });
    }
    if (!mine) {
      await prisma.rentalListing.update({ where: { id }, data: { views: { increment: 1 } } });
    }
    const { rating, reviewsCount } = await userRating(listing.authorId);
    const favorite = await prisma.rentalFavorite.findUnique({ where: { userId_listingId: { userId: req.user.userId, listingId: id } } });
    const reviews = await prisma.rentalReview.findMany({
      where: { targetId: listing.authorId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, rating: true, comment: true, role: true, createdAt: true },
    });
    res.json({
      success: true,
      listing: { ...listingView(listing), views: listing.views + (mine ? 0 : 1), isFavorite: !!favorite },
      // Профиль арендодателя: без телефона
      landlord: { id: listing.author.id, registeredAt: listing.author.createdAt, rating, reviewsCount, reviews },
      canContact: tariff === 'free' || tariff === 'smart',
    });
  } catch (err) {
    console.error('Rental detail error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:id/contact — контакт арендодателя (только ФРИ/СМАРТ)
router.get('/:id/contact', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const tariff = await getTariff(req.user.userId);
    if (tariff !== 'free' && tariff !== 'smart') {
      return res.status(403).json({ success: false, code: 'TARIFF_REQUIRED', message: 'Контакт доступен в тарифе ФРИ или СМАРТ', redirect: '/rcb' });
    }
    const listing = await prisma.rentalListing.findUnique({ where: { id }, include: { author: { select: { id: true, phone: true, phoneShareConsent: true } } } });
    if (!listing || listing.status !== 'active') {
      return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    }
    if (listing.author.phoneShareConsent) {
      return res.json({ success: true, phone: listing.author.phone });
    }
    res.json({ success: true, phone: null, message: 'Арендодатель не дал согласие на показ телефона — напишите в техподдержку' });
  } catch (err) {
    console.error('Rental contact error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /:id — редактирование (автор или админ; админ → флаг isEditedByAdmin)
router.put('/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = await prisma.rentalListing.findUnique({ where: { id } });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    const admin = isAdmin(req);
    if (listing.authorId !== req.user.userId && !admin) {
      return res.status(403).json({ success: false, message: 'Редактировать может только автор или администратор' });
    }
    const { data, error } = await validateListingBody(req.body, true);
    if (error) return res.status(400).json({ success: false, message: error });
    const effectiveType = data.type ?? listing.type;
    const effectiveRules = data.houseRules !== undefined ? data.houseRules : listing.houseRules;
    if (effectiveType === 'coliving' && !effectiveRules) {
      return res.status(400).json({ success: false, message: 'Для коливинга укажите правила дома' });
    }
    if (effectiveType === 'coliving') data.isSmartOnly = true;
    // Автор может менять статус только между active/paused
    if (req.body.status !== undefined) {
      if (!admin && !['active', 'paused'].includes(req.body.status)) {
        return res.status(403).json({ success: false, message: 'Недопустимый статус' });
      }
      if (['active', 'paused', 'closed', 'banned'].includes(req.body.status)) data.status = req.body.status;
    }
    if (admin) {
      data.isEditedByAdmin = true;
    } else {
      data.isEditedByAdmin = false; // автор вернул контент под свой контроль
    }
    await prisma.rentalListing.update({ where: { id }, data });
    if (admin && listing.authorId !== req.user.userId) {
      await pushRentals(listing.authorId, 'Аренда и коливинг', `Администратор отредактировал ваше объявление «${listing.title}». Проверьте изменения`);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Rental update error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// DELETE /:id — мягкое удаление (автор или админ)
router.delete('/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = await prisma.rentalListing.findUnique({ where: { id } });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    if (listing.authorId !== req.user.userId && !isAdmin(req)) {
      return res.status(403).json({ success: false, message: 'Удалять может только автор или администратор' });
    }
    await prisma.rentalListing.update({ where: { id }, data: { status: 'paused' } });
    res.json({ success: true });
  } catch (err) {
    console.error('Rental delete error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Генерация PDF договора (кириллический шрифт)
async function generateContractPdf(lease: any, listing: any, tenantPhone: string, landlordPhone: string): Promise<string> {
  const fontPath = FONT_CANDIDATES.find((p) => fs.existsSync(p));
  if (!fontPath) throw new Error('Не найден кириллический шрифт для PDF (assets/fonts/arial.ttf)');
  const filename = `lease-${lease.id}-${Date.now()}.pdf`;
  const filePath = path.join(CONTRACTS_DIR, filename);
  const fmt = (d: Date) => new Date(d).toLocaleDateString('ru-RU');
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', () => resolve());
    stream.on('error', reject);
    doc.pipe(stream);
    doc.registerFont('cyr', fontPath).font('cyr');
    doc.fontSize(16).text('ДОГОВОР АРЕНДЫ ЖИЛОГО ПОМЕЩЕНИЯ', { align: 'center' });
    doc.moveDown();
    doc.fontSize(11).text(`№ ${lease.id} от ${fmt(lease.createdAt)}`, { align: 'right' });
    doc.moveDown();
    doc.text(`Арендодатель: пользователь Бумеранг, тел. ${landlordPhone}`);
    doc.text(`Арендатор: пользователь Бумеранг, тел. ${tenantPhone}`);
    doc.moveDown();
    doc.text(`1. Предмет договора: жилое помещение по адресу: ${listing.city?.name ?? ''}, ${listing.address}.`);
    doc.text(`   Объявление: «${listing.title}» (ID ${listing.id}).`);
    doc.text(`2. Срок аренды: с ${fmt(lease.startDate)}${lease.endDate ? ` по ${fmt(lease.endDate)}` : ' (бессрочно до расторжения)'}.`);
    doc.text(`3. Ежемесячная плата: ${lease.monthlyRent} руб.`);
    doc.text(`4. Обеспечительный платёж (залог): ${lease.depositAmount != null ? `${lease.depositAmount} руб.` : 'не предусмотрен'}.`);
    doc.text('5. Стороны обязуются соблюдать правила дома и условия объявления.');
    doc.text('6. Договор составлен в электронном виде в экосистеме Бумеранг и имеет силу при подтверждении обеими сторонами в системе.');
    doc.moveDown(2);
    doc.text('Подписи сторон:');
    doc.moveDown();
    doc.text(`Арендодатель: _______________ / ${landlordPhone} /`);
    doc.moveDown();
    doc.text(`Арендатор: _______________ / ${tenantPhone} /`);
    doc.end();
  });
  return `/uploads/contracts/${filename}`;
}

// POST /:id/lease — заключить договор (PDF, closed, ТП-уведомление, бонусы с комиссии)
router.post('/:id/lease', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const listing = await prisma.rentalListing.findUnique({ where: { id }, include: { city: { select: { name: true } } } });
    if (!listing) return res.status(404).json({ success: false, message: 'Объявление не найдено' });
    if (listing.authorId !== userId) {
      return res.status(403).json({ success: false, message: 'Договор заключает арендодатель (автор объявления)' });
    }
    if (listing.status !== 'active') {
      return res.status(400).json({ success: false, message: 'Объявление не активно — договор невозможен' });
    }
    // Арендатор задаётся по ID или по телефону (UI арендодателя)
    let tenant = req.body.tenantId
      ? await prisma.user.findUnique({ where: { id: Number(req.body.tenantId) } })
      : req.body.tenantPhone
        ? await prisma.user.findUnique({ where: { phone: String(req.body.tenantPhone).trim() } })
        : null;
    if (!tenant) return res.status(404).json({ success: false, message: 'Арендатор не найден' });
    const tenantId = tenant.id;
    if (tenantId === userId) {
      return res.status(400).json({ success: false, message: 'Арендатор должен быть другим пользователем' });
    }
    const startDate = new Date(req.body.startDate);
    if (!req.body.startDate || Number.isNaN(startDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Укажите дату начала аренды' });
    }
    let endDate: Date | null = null;
    if (req.body.endDate) {
      endDate = new Date(req.body.endDate);
      if (Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        return res.status(400).json({ success: false, message: 'Дата окончания должна быть позже даты начала' });
      }
    }
    const monthlyRent = Number(req.body.monthlyRent ?? listing.price);
    if (!Number.isInteger(monthlyRent) || monthlyRent <= 0) {
      return res.status(400).json({ success: false, message: 'Ежемесячная плата: целое число больше 0' });
    }
    let depositAmount: number | null = null;
    if (req.body.depositAmount != null && req.body.depositAmount !== '') {
      depositAmount = Number(req.body.depositAmount);
      if (!Number.isInteger(depositAmount) || depositAmount < 0) {
        return res.status(400).json({ success: false, message: 'Залог: целое число ≥ 0' });
      }
    }
    const commissionAmount = req.body.commissionAmount != null && req.body.commissionAmount !== '' ? Number(req.body.commissionAmount) : 0;
    if (!Number.isInteger(commissionAmount) || commissionAmount < 0) {
      return res.status(400).json({ success: false, message: 'Комиссия: целое число ≥ 0' });
    }

    const landlord = await prisma.user.findUnique({ where: { id: userId } });
    const lease = await prisma.$transaction(async (tx) => {
      const created = await tx.leaseAgreement.create({
        data: { listingId: id, tenantId, landlordId: userId, startDate, endDate, monthlyRent, depositAmount, status: 'active', signedAt: new Date() },
      });
      await tx.rentalListing.update({ where: { id }, data: { status: 'closed' } });
      // Бонусы с комиссии по реферальной цепочке арендодателя: 10% / 5% / 5%
      if (commissionAmount > 0 && landlord) {
        const percents = [10, 5, 5];
        let referrerId = landlord.referredById;
        for (let level = 0; level < 3 && referrerId; level++) {
          const bonus = Math.floor((commissionAmount * percents[level]) / 100);
          if (bonus > 0) {
            let wallet = await tx.wallet.findUnique({ where: { userId: referrerId } });
            if (!wallet) wallet = await tx.wallet.create({ data: { userId: referrerId, balance: 0 } });
            await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: bonus } } });
            await tx.transaction.create({
              data: {
                walletId: wallet.id, amount: bonus, type: 'RENTAL_COMMISSION_BONUS',
                description: `Бонус ${percents[level]}% с комиссии сделки аренды (уровень ${level + 1}, договор №${created.id})`,
                referenceId: `rental_lease_${created.id}_level_${level + 1}`,
              },
            });
          }
          const referrer = await tx.user.findUnique({ where: { id: referrerId }, select: { referredById: true } });
          referrerId = referrer?.referredById ?? null;
        }
      }
      return created;
    });

    const contractUrl = await generateContractPdf(lease, listing, tenant.phone, landlord!.phone);
    await prisma.leaseAgreement.update({ where: { id: lease.id }, data: { contractUrl } });

    const text = `Ваш договор аренды по адресу «${listing.city?.name ?? ''}, ${listing.address}» создан. Скачайте PDF в разделе «Мои аренды».`;
    await prisma.supportTicket.create({ data: { userId: tenantId, subject: 'other', message: text, adminReply: text, status: 'answered' } });
    await pushRentals(tenantId, 'Аренда и коливинг', text);
    await checkAndUnlockAchievements(userId, 'sync');
    await checkAndUnlockAchievements(tenantId, 'sync');

    res.json({ success: true, leaseId: lease.id, contractUrl });
  } catch (err) {
    console.error('Lease create error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;