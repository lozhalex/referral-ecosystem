import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Автоподтверждение заявок репетиторов: awaiting_confirmation и completedAt старше 48 часов → completed
export async function autoConfirmTutorRequests(): Promise<number> {
  const cutoff = new Date(Date.now() - 48 * 3600000);
  const result = await prisma.tutorRequest.updateMany({
    where: { status: 'awaiting_confirmation', completedAt: { lt: cutoff } },
    data: { status: 'completed', confirmedAt: new Date() },
  });
  if (result.count) console.log(`[CRON tutor] Автоподтверждено заявок: ${result.count}`);
  return result.count;
}

export function registerTutorCron() {
  // Ежедневно в 3:00 (как другие cron-задачи проекта)
  cron.schedule('0 3 * * *', async () => {
    try {
      await autoConfirmTutorRequests();
    } catch (e) {
      console.error('[CRON tutor] auto-confirm error:', e);
    }
  });
  console.log('✅ Cron-задача автоподтверждения репетиторов зарегистрирована (ежедневно в 3:00)');
}
