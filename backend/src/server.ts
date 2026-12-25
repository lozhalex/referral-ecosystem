import express from 'express';
import path from 'path';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import eventsRoutes from './routes/events';
import ticketsRoutes from './routes/tickets';
import scannerRoutes from './routes/scanner';
import statsRoutes from './routes/stats';
import alertsRoutes from './routes/alerts';
import membershipRoutes from './routes/membership';
import autoRoutes from './routes/auto';
import apartmentsRoutes from './routes/apartments';
import metersRoutes from './routes/meters';
import adminDomovoyRoutes from './routes/adminDomovoy';
import housesRoutes from './routes/houses';
import adminHousesRoutes from './routes/adminHouses';
import adminPendingCountsRouter from './routes/adminPendingCounts';
import projectImagesRoutes from './routes/projectImages';
import clubsRoutes from './routes/clubs';
import adminClubsRoutes from './routes/adminClubs';
import rentalsRoutes from './routes/rentals';
import adminRentalsRoutes from './routes/adminRentals';
import { sendPushToUser } from './utils/pushSender';
import supportRoutes from './routes/support';
import rcbRoutes from './routes/rcb';
import adminRcbRoutes from './routes/adminRcb';
import { runRcbEscalationCron } from './utils/rcbEscalation';
import votesRoutes from './routes/votes';
import citiesRoutes from './routes/cities';
import housingServiceRoutes from './routes/housingService';
import adminHousingRoutes from './routes/adminHousing';
import { registerHousingCron } from './cron/housingCron';
import tutorRoutes, { adminTutorRouter } from './routes/tutor';
import tutorMessagesRoutes from './routes/tutorMessages';
import { registerTutorCron } from './cron/tutorAutoConfirm';
import projectsRoutes from './routes/projects';
import adminProjectsRoutes from './routes/adminProjects';
import { registerProjectsCron } from './cron/projectsCron';
import adminEventOrganizers from './routes/adminEventOrganizers';

const app = express();
const PORT: number = Number(process.env.PORT) || 3000;
const prisma = new PrismaClient();


app.set('trust proxy', 1);

const allowedOrigins = [
  'http://localhost:5173',
  'http://177.177.212.220',
  'http://booomerang.ru',
  'https://booomerang.ru',
  'http://www.booomerang.ru',
  'https://www.booomerang.ru'
];

app.use('/api/admin/events', adminEventOrganizers);

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Заблокирован origin: "${origin}"`);
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

app.use(express.json());
// 🆕 Д1: раздача загруженных фото сервисных записей
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

const csrfProtection = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
    if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      return res.status(403).json({
        success: false,
        message: 'CSRF validation failed: Missing required header'
      });
    }
  }
  next();
};
app.use(csrfProtection);

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Слишком много попыток. Попробуйте позже.' }
});

// Rate limiter только для login/register, не для /me
app.use('/api/auth', (req, res, next) => {
  if (req.path === '/me' || req.path.startsWith('/push/')) return next();
  authLimiter(req, res, next);
}, authRoutes);
app.use('/api/admin/houses', adminHousesRoutes);
app.use('/api/admin', adminPendingCountsRouter);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/domovoy', adminDomovoyRoutes);
app.use('/api/admin/membership', membershipRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/scanner', scannerRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/admin/alerts', alertsRoutes);
app.use('/api/auto', autoRoutes);
app.use('/api/apartments', apartmentsRoutes);
app.use('/api/meters', metersRoutes);
app.use('/api/houses', housesRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/rcb', rcbRoutes);
app.use('/api/admin/rcb', adminRcbRoutes);
app.use('/api/roadmap', votesRoutes);
app.use('/api/cities', citiesRoutes);
app.use('/api/housing-service', housingServiceRoutes);
app.use('/api/admin', adminHousingRoutes);
app.use('/api/tutor', tutorRoutes);
app.use('/api/tutor', tutorMessagesRoutes);
app.use('/api/admin/tutor', adminTutorRouter);
app.use('/api/projects', projectsRoutes);
app.use('/api/projects', projectImagesRoutes);
app.use('/api/admin/projects', adminProjectsRoutes);
app.use('/api/clubs', clubsRoutes);
app.use('/api/admin/clubs', adminClubsRoutes);
app.use('/api/rentals', rentalsRoutes);
app.use('/api/admin/rentals', adminRentalsRoutes);

app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'OK', timestamp: new Date().toISOString() });
});

// =================================================================
// 🕒 CRON 1: Ежедневная разморозка бонусов
// =================================================================
cron.schedule('0 3 * * *', async () => {
  try {
    const now = new Date();
    const result = await prisma.transaction.updateMany({
      where: {
        status: 'PENDING',
        unlockDate: { lte: now }
      },
      data: { status: 'AVAILABLE' }
    });
    if (result.count > 0) {
      console.log(`[CRON] ✅ Успешно разморожено ${result.count} транзакций бонусов.`);
    }
  } catch (error) {
    console.error('[CRON] ❌ Ошибка при разморозке бонусов:', error);
  }
});
console.log('✅ Cron-задача разморозки бонусов зарегистрирована (ежедневно в 3:00)');

// Cron ЖКХ: ежедневная проверка в 9:00 утра
cron.schedule('0 9 * * *', async () => {
  console.log('[CRON ЖКХ] Запуск ежедневной проверки напоминаний...');
  try {
    const { sendPushToUser } = require('./utils/pushSender');
    const prisma = new (require('@prisma/client').PrismaClient)();
    
    const today = new Date();
    const targetDay = today.getDate() + 3; // Напоминать за 3 дня до даты подачи
    
    // Получаем квартиры, у которых день подачи совпадает с целевым
    const apartments = await prisma.apartment.findMany({
      where: { billingDay: targetDay },
      include: { user: true }
    });

    let sentCount = 0;
    for (const apt of apartments) {
      if (apt.user) {
        try {
          await sendPushToUser(
            apt.user.id, 
            '🔔 Напоминание ЖКХ', 
            `Пожалуйста, введите показания счетчиков для квартиры "${apt.comment || 'вашей квартиры'}" в ближайшие дни!`
          );
          console.log(`[CRON ЖКХ] ✅ Напоминание отправлено пользователю ${apt.user.id} (квартира "${apt.comment}", billingDay=${apt.billingDay})`);
          sentCount++;
        } catch (err) {
          console.error(`[CRON ЖКХ] ❌ Ошибка отправки пользователю ${apt.user.id}:`, err);
        }
      }
    }

    if (sentCount > 0) {
      console.log(`[CRON ЖКХ] 📬 Всего отправлено напоминаний: ${sentCount}`);
    } else {
      console.log('[CRON ЖКХ] ℹ️ Сегодня напоминаний не требуется (или до подачи не ровно 3 дня)');
    }
    
    await prisma.$disconnect();
  } catch (error) {
    console.error('[CRON ЖКХ] ❌ Ошибка:', error);
  }
});
console.log('✅ Cron-задача напоминаний ЖКХ зарегистрирована (ежедневно в 9:00)');

// 🆕 Д1: очистка фото сервисных записей старше 12 месяцев
cron.schedule('0 4 * * *', async () => {
  try {
    const prisma = new (require('@prisma/client').PrismaClient)();
    const fs = require('fs');
    const path = require('path');
    const expired = await prisma.servicePhoto.findMany({ where: { expiresAt: { lt: new Date() } } });
    for (const p of expired) {
      const fp = path.join(__dirname, '../uploads', p.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      await prisma.servicePhoto.delete({ where: { id: p.id } });
    }
    if (expired.length) console.log(`[CRON фото] Удалено просроченных фото: ${expired.length}`);
    await prisma.$disconnect();
  } catch (error) {
    console.error('[CRON фото] Ошибка:', error);
  }
});
console.log('✅ Cron-задача очистки фото зарегистрирована (ежедневно в 4:00)');

// 🆕 Обслуживание жилья: автозакрытие заявок + очистка фото
registerHousingCron();

// 🆕 Репетиторы: автоподтверждение заявок через 48 часов
registerTutorCron();

// 🆕 Совместные проекты: проверка дедлайнов, возвраты при провале
registerProjectsCron();

// 🆕 РЦБ 20.docx: умный мостик — каждые 30 минут (этапы 24ч, fallback 48ч, автоперехват)
cron.schedule('*/30 * * * *', async () => {
  try {
    await runRcbEscalationCron();
  } catch (e) {
    console.error('[CRON rcb] escalation error:', e);
  }
});
console.log('✅ Cron-задача эскалаций РЦБ зарегистрирована (каждые 30 минут)');

// =================================================================
// 🆕 GLOBAL ERROR HANDLER
// =================================================================
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[ERROR]', err?.message || err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).json({
    success: false,
    message: 'Внутренняя ошибка сервера'
  });
});

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});