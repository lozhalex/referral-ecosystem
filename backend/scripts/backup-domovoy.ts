// Бэкап данных модуля Домовой (ЖКХ) в JSON.
// Запуск:
//   npx tsx scripts/backup-domovoy.ts
//   npx tsx scripts/backup-domovoy.ts --user +79274204313
//   npx tsx scripts/backup-domovoy.ts --output ./backups/domovoy-2026-12-07.json
// Аргументы: --output <path>, --user <phone>, --pretty (по умолчанию true), --no-pretty.
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userPhone = getArg('--user');
  const pretty = !process.argv.includes('--no-pretty');
  const dateStr = new Date().toISOString().slice(0, 10);
  const output = getArg('--output') || `./backup-domovoy-${dateStr}.json`;

  let targetIds: number[];
  let singleUser = false;

  if (userPhone) {
    const u = await prisma.user.findUnique({ where: { phone: userPhone } });
    if (!u) {
      console.error(`Пользователь ${userPhone} не найден`);
      process.exit(1);
    }
    targetIds = [u.id];
    singleUser = true;
  } else {
    const withApts = await prisma.user.findMany({ where: { apartments: { some: {} } }, select: { id: true } });
    targetIds = withApts.map((u) => u.id);
  }

  const users = await prisma.user.findMany({
    where: { id: { in: targetIds } },
    select: { id: true, phone: true, rcbTariff: true, subscriptionPaid: true, phoneShareConsent: true, createdAt: true },
    orderBy: { id: 'asc' },
  });
  const apartments = await prisma.apartment.findMany({ where: { userId: { in: targetIds } }, orderBy: { id: 'asc' } });
  const meters = await prisma.meter.findMany({ where: { userId: { in: targetIds } }, orderBy: { id: 'asc' } });
  const meterReadings = await prisma.meterReading.findMany({ where: { meter: { userId: { in: targetIds } } }, orderBy: { id: 'asc' } });
  const meterChangeRequests = await prisma.meterChangeRequest.findMany({ where: { userId: { in: targetIds } }, orderBy: { id: 'asc' } });
  const achievements = await prisma.achievement.findMany({ orderBy: { id: 'asc' } });
  const userAchievements = await prisma.userAchievement.findMany({ where: { userId: { in: targetIds } } });
  const domovoyAuditLogs = await prisma.domovoyAuditLog.findMany({
    where: singleUser ? { targetUserId: { in: targetIds } } : {},
    orderBy: { id: 'asc' },
  });

  const data = {
    success: true,
    exportedAt: new Date().toISOString(),
    users,
    apartments,
    meters,
    meterReadings,
    meterChangeRequests,
    achievements,
    userAchievements,
    domovoyAuditLogs,
  };

  const outPath = path.resolve(output);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(data, null, pretty ? 2 : 0), 'utf-8');

  console.log(`Бэкап Домового сохранён: ${outPath}`);
  console.log('Статистика записей:');
  console.log(`  users:               ${users.length}`);
  console.log(`  apartments:          ${apartments.length}`);
  console.log(`  meters:              ${meters.length}`);
  console.log(`  meterReadings:       ${meterReadings.length}`);
  console.log(`  meterChangeRequests: ${meterChangeRequests.length}`);
  console.log(`  achievements:        ${achievements.length}`);
  console.log(`  userAchievements:    ${userAchievements.length}`);
  console.log(`  domovoyAuditLogs:    ${domovoyAuditLogs.length}`);

  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e) => {
  console.error('Ошибка бэкапа:', e);
  await prisma.$disconnect();
  process.exit(1);
});
