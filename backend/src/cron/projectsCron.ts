import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import { sendPushToUser } from '../utils/pushSender';
import { checkAndUnlockAchievements } from '../utils/achievements';

const prisma = new PrismaClient();

const pushProjects = async (userId: number, title: string, body: string) => {
  const settings = await prisma.userProjectsSettings.findUnique({ where: { userId } });
  if (settings && !settings.pushEnabled) return;
  await sendPushToUser(userId, title, body);
};

// Ежедневная проверка дедлайнов:
// - цель достигнута (или гибкая цель с ненулевым сбором) → funded + комиссия 3% платформа + 2% РЦБ
// - иначе → failed + автоматический возврат взносов спонсорам
export async function processProjectDeadlines(): Promise<{ funded: number; failed: number }> {
  const now = new Date();
  const expired = await prisma.project.findMany({
    where: { status: 'active', deadline: { lt: now } },
    include: { pledges: { where: { status: 'paid' }, select: { userId: true } } },
  });
  let funded = 0;
  let failed = 0;
  for (const project of expired) {
    const backerIds = [...new Set(project.pledges.map((p) => p.userId))];
    const success = project.currentAmount >= project.goalAmount || (project.flexibleGoal && project.currentAmount > 0);
    if (success) {
      await prisma.project.update({
        where: { id: project.id },
        data: {
          status: 'funded',
          fundedAt: now,
          commissionPlatform: Math.round(project.currentAmount * 0.03),
          commissionRcb: Math.round(project.currentAmount * 0.02),
        },
      });
      await pushProjects(project.authorId, 'Совместные проекты', `🎉 Проект «${project.title}» успешно собрал ${project.currentAmount} ₽!`);
      for (const uid of backerIds) {
        await pushProjects(uid, 'Совместные проекты', `🎉 Проект «${project.title}», который вы поддержали, достиг цели!`);
      }
      await checkAndUnlockAchievements(project.authorId, 'sync');
      funded++;
    } else {
      await prisma.$transaction([
        prisma.projectPledge.updateMany({ where: { projectId: project.id, status: 'paid' }, data: { status: 'refunded', refundedAt: now } }),
        prisma.projectReward.updateMany({ where: { projectId: project.id }, data: { claimed: 0 } }),
        prisma.project.update({ where: { id: project.id }, data: { status: 'failed', currentAmount: 0 } }),
      ]);
      await pushProjects(project.authorId, 'Совместные проекты', `Проект «${project.title}» не достиг цели к дедлайну. Взносы возвращены спонсорам.`);
      for (const uid of backerIds) {
        await pushProjects(uid, 'Совместные проекты', `Проект «${project.title}» не достиг цели. Ваш взнос возвращён.`);
      }
      failed++;
    }
  }
  if (funded || failed) console.log(`[CRON projects] Дедлайны: успешно ${funded}, провалено ${failed}`);
  return { funded, failed };
}

export function registerProjectsCron() {
  // Ежедневно в 3:30 (после других cron-задач проекта)
  cron.schedule('30 3 * * *', async () => {
    try {
      await processProjectDeadlines();
    } catch (e) {
      console.error('[CRON projects] deadline check error:', e);
    }
  });
  console.log('✅ Cron-задача дедлайнов совместных проектов зарегистрирована (ежедневно в 3:30)');
}
