// Миграция РЦБ по 20.docx (задачи 3.1 и 6.1).
// 1) User.rcbId (непустой) → User.rcbCode; isRcbPaid в схеме нет — пропущено.
// 2) Старые PENDING-заявки RcbRequest → REJECTED с причиной «устаревшая схема».
// Запуск: npx tsx scripts/migrate-rcb-fields.ts (до удаления rcbId из схемы).
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // 1. Копируем rcbId → rcbCode (только непустые, только если rcbCode ещё пуст)
  const users = await prisma.user.findMany({
    where: { rcbId: { not: null } },
    select: { id: true, rcbId: true, rcbCode: true },
  });
  let copied = 0;
  for (const u of users) {
    if (u.rcbId && u.rcbId.trim() && !u.rcbCode) {
      await prisma.user.update({ where: { id: u.id }, data: { rcbCode: u.rcbId.trim() } });
      copied++;
    }
  }
  console.log(`✅ rcbId → rcbCode: скопировано ${copied} (всего с rcbId: ${users.length})`);

  // 2. Старые pending-заявки → rejected «устаревшая схема»
  const oldPending = await prisma.rcbRequest.findMany({ where: { status: 'PENDING' }, select: { id: true } });
  if (oldPending.length > 0) {
    await prisma.rcbRequest.updateMany({
      where: { id: { in: oldPending.map((r) => r.id) } },
      data: { status: 'REJECTED', adminComment: 'устаревшая схема', resolvedAt: new Date() },
    });
  }
  console.log(`✅ Старые PENDING-заявки RcbRequest → REJECTED (устаревшая схема): ${oldPending.length}`);

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('❌ Миграция не выполнена:', e);
  await prisma.$disconnect();
  process.exit(1);
});
