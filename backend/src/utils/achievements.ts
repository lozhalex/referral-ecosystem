import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Action =
  | 'ticket_purchased'
  | 'ticket_scanned'
  | 'event_created'
  | 'referral_discount_used'
  | 'free_ticket_obtained'
  | 'car_added'
  | 'service_record_added'
  | 'master_record_added'
  | 'photo_uploaded'
  | 'sync';

/**
 * Проверяет условия ачивок и разблокирует выполненные.
 * action='sync' — пересчёт только счётчиковых ачивок.
 */
export async function checkAndUnlockAchievements(
  userId: number,
  action: Action
): Promise<{ code: string; title: string }[]> {
  const allAchievements = await prisma.achievement.findMany({
    orderBy: { id: 'asc' },
  });

  const unlocked = await prisma.userAchievement.findMany({
    where: { userId },
    select: { achievementId: true },
  });
  const unlockedIds = new Set(unlocked.map((u) => u.achievementId));

  const newlyUnlocked: { code: string; title: string }[] = [];

  for (const ach of allAchievements) {
    if (unlockedIds.has(ach.id)) continue;

    let shouldUnlock = false;

    // === МОДУЛЬ БИЛЕТЫ ===
    if (ach.module === 'tickets') {
      switch (ach.code) {
        case 'FIRST_TICKET': {
          const count = await prisma.ticket.count({ where: { userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'CULTURE_VULTURE': {
          const count = await prisma.ticket.count({ where: { userId } });
          shouldUnlock = count >= 10;
          break;
        }
        case 'ORGANIZER': {
          const count = await prisma.event.count({ where: { organizerId: userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'EARLY_ACCESS':
          shouldUnlock = action === 'ticket_purchased';
          break;
        case 'SAVVY_BUYER':
          shouldUnlock = action === 'referral_discount_used';
          break;
        case 'FREE_TICKET':
          shouldUnlock = action === 'free_ticket_obtained';
          break;
      }
    }

    // === МОДУЛЬ АВТО ===
    if (ach.module === 'auto') {
      switch (ach.code) {
        case 'FIRST_CAR': {
          const count = await prisma.car.count({ where: { userId, isDeleted: false } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'GARAGE_MASTER': {
          const count = await prisma.car.count({ where: { userId, isDeleted: false } });
          shouldUnlock = count >= 3;
          break;
        }
        case 'FIRST_SERVICE_RECORD': {
          const count = await prisma.serviceRecord.count({ where: { userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'SERVICE_DIARY': {
          const count = await prisma.serviceRecord.count({ where: { userId } });
          shouldUnlock = count >= 10;
          break;
        }
        case 'MASTER_PRO': {
          const count = await prisma.serviceRecord.count({
            where: { authorId: userId, source: 'service_master' },
          });
          shouldUnlock = count >= 10;
          break;
        }
        case 'PHOTO_EVIDENCE': {
          const count = await prisma.servicePhoto.count({
            where: { record: { userId } },
          });
          shouldUnlock = count >= 5;
          break;
        }
      }
    }

    if (shouldUnlock) {
      await prisma.userAchievement.create({
        data: { userId, achievementId: ach.id },
      });
      newlyUnlocked.push({ code: ach.code, title: ach.title });
    }
  }

  return newlyUnlocked;
}