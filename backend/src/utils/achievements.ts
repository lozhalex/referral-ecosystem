import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Action =
  | 'ticket_purchased'
  | 'ticket_scanned'
  | 'event_created'
  | 'referral_discount_used'
  | 'free_ticket_obtained'
  | 'sync';

/**
 * Проверяет условия ачивок module='tickets' и разблокирует выполненные.
 * Возвращает список только что разблокированных.
 *
 * action='sync' — пересчёт только счётчиковых ачивок (FIRST_TICKET, CULTURE_VULTURE, ORGANIZER).
 * Событийные ачивки (EARLY_ACCESS, SAVVY_BUYER, FREE_TICKET) при 'sync' НЕ разблокируются.
 */
export async function checkAndUnlockAchievements(
  userId: number,
  action: Action
): Promise<{ code: string; title: string }[]> {
  const allAchievements = await prisma.achievement.findMany({
    where: { module: 'tickets' },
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

    if (shouldUnlock) {
      await prisma.userAchievement.create({
        data: { userId, achievementId: ach.id },
      });
      newlyUnlocked.push({ code: ach.code, title: ach.title });
    }
  }

  return newlyUnlocked;
}