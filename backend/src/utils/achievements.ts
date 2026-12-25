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
  | 'meter_added'
  | 'reading_submitted'
  | 'report_exported'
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
      // Отменённые билеты не учитываются (20.docx)
      const activeTickets = () => prisma.ticket.count({ where: { userId, status: { not: 'CANCELLED' } } });
      switch (ach.code) {
        case 'FIRST_TICKET': {
          const count = await activeTickets();
          shouldUnlock = count >= 1;
          break;
        }
        case 'CULTURE_VULTURE': {
          const count = await activeTickets();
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
          shouldUnlock = action === 'referral_discount_used' && (await activeTickets()) >= 1;
          break;
        case 'FREE_TICKET':
          shouldUnlock = action === 'free_ticket_obtained' && (await activeTickets()) >= 1;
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

    // === МОДУЛЬ ЖКХ (ДОМОВОЙ) ===
    if (ach.module === 'zhkh') {
      switch (ach.code) {
        case 'FIRST_METER': {
          const count = await prisma.meter.count({ where: { userId, isActive: true } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_READING': {
          const count = await prisma.meterReading.count({
            where: { meter: { userId, isActive: true } },
          });
          shouldUnlock = count >= 1;
          break;
        }
        case 'RESPONSIBLE_3': {
          // Проверяем показания за 3 последних месяца подряд
          const now = new Date();
          const currentPeriodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
          const keys = [
            currentPeriodKey,
            shiftPeriodKey(currentPeriodKey, 1),
            shiftPeriodKey(currentPeriodKey, 2),
          ];
          const monthsWithReadings = await prisma.meterReading.findMany({
            where: { meter: { userId, isActive: true }, periodKey: { in: keys } },
            select: { periodKey: true },
          });
          const uniqueMonths = new Set(monthsWithReadings.map(r => r.periodKey)).size;
          shouldUnlock = uniqueMonths >= 3;
          break;
        }
        case 'REPORT_EXPORTED':
          // Событийная ачивка — при sync не разблокируется
          shouldUnlock = false;
          break;
      }
    }

    // === МОДУЛЬ РЕПЕТИТОРЫ ===
    if (ach.module === 'tutor') {
      switch (ach.code) {
        case 'FIRST_REQUEST': {
          const count = await prisma.tutorRequest.count({ where: { userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_RESPONSE': {
          const count = await prisma.tutorResponse.count({ where: { tutorId: userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_LESSON': {
          const count = await prisma.tutorRequest.count({ where: { userId, status: 'completed' } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'TEN_COMPLETED': {
          const count = await prisma.tutorRequest.count({ where: { userId, status: 'completed' } });
          shouldUnlock = count >= 10;
          break;
        }
      }
    }

    // === МОДУЛЬ СОВМЕСТНЫЕ ПРОЕКТЫ ===
    if (ach.module === 'projects') {
      switch (ach.code) {
        case 'FIRST_PROJECT': {
          const count = await prisma.project.count({ where: { authorId: userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FUNDED_PROJECT': {
          const count = await prisma.project.count({ where: { authorId: userId, status: { in: ['funded', 'completed'] } } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_BACKER': {
          const count = await prisma.projectPledge.count({ where: { userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'MECENAT': {
          const count = await prisma.projectPledge.count({ where: { userId } });
          shouldUnlock = count >= 10;
          break;
        }
        case 'PARTNER': {
          const count = await prisma.projectPartner.count({ where: { userId, status: 'accepted' } });
          shouldUnlock = count >= 3;
          break;
        }
        case 'SERIES_CREATOR': {
          const count = await prisma.project.count({ where: { authorId: userId, status: { in: ['funded', 'completed'] } } });
          shouldUnlock = count >= 5;
          break;
        }
      }
    }

    // === МОДУЛЬ АРЕНДА И КОЛИВИНГ (27_2.docx) ===
    if (ach.module === 'rentals') {
      switch (ach.code) {
        case 'FIRST_LISTING': {
          const count = await prisma.rentalListing.count({ where: { authorId: userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_LEASE': {
          const count = await prisma.leaseAgreement.count({ where: { OR: [{ landlordId: userId }, { tenantId: userId }] } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'FIRST_REVIEW': {
          const count = await prisma.rentalReview.count({ where: { reviewerId: userId } });
          shouldUnlock = count >= 1;
          break;
        }
        case 'LANDLORD_3': {
          const count = await prisma.rentalListing.count({ where: { authorId: userId, status: { in: ['active', 'closed'] } } });
          shouldUnlock = count >= 3;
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

// Вспомогательная функция для сдвига периода
function shiftPeriodKey(key: string, monthsBack: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 - monthsBack, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}