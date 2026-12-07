import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();
const UPLOAD_DIR = path.join(__dirname, '../../uploads/housing-service');

// Автозакрытие заявок: accepted и updatedAt старше 7 дней → completed
export async function autoCloseHousingRequests(): Promise<number> {
  const cutoff = new Date(Date.now() - 7 * 86400000);
  const closed = await prisma.housingServiceRequest.updateMany({
    where: { status: 'accepted', updatedAt: { lt: cutoff } },
    data: { status: 'completed' },
  });
  // Мастер отметил выполнение, юзер молчит 48ч → completed
  const autoConfirmed = await prisma.housingServiceRequest.updateMany({
    where: { status: 'awaiting_user_confirmation', confirmDeadline: { lt: new Date() } },
    data: { status: 'completed' },
  });
  const total = closed.count + autoConfirmed.count;
  if (total) console.log(`[CRON housing] Автозакрыто: ${closed.count}, автоподтверждено (48ч): ${autoConfirmed.count}`);
  return total;
}

// Удаление фото завершённых/отменённых заявок старше 7 дней
export async function cleanupHousingPhotos(): Promise<number> {
  const cutoff = new Date(Date.now() - 7 * 86400000);
  const photos = await prisma.housingServicePhoto.findMany({
    where: { createdAt: { lt: cutoff }, request: { status: { in: ['completed', 'cancelled'] } } },
  });
  for (const p of photos) {
    const fp = path.join(UPLOAD_DIR, p.filename);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    await prisma.housingServicePhoto.delete({ where: { id: p.id } });
  }
  if (photos.length) console.log(`[CRON housing] Удалено фото: ${photos.length}`);
  return photos.length;
}

export function registerHousingCron() {
  // Раз в час
  cron.schedule('0 * * * *', async () => {
    try {
      await autoCloseHousingRequests();
    } catch (e) {
      console.error('[CRON housing] auto-close error:', e);
    }
  });

  // Раз в день
  cron.schedule('30 4 * * *', async () => {
    try {
      await cleanupHousingPhotos();
    } catch (e) {
      console.error('[CRON housing] photo cleanup error:', e);
    }
  });

  console.log('✅ Cron-задачи Обслуживания жилья зарегистрированы (автозакрытие ежечасно, очистка фото в 4:30)');
}
