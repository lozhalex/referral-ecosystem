// Миграция тарифных полей User: isRcbPaid/isRcbRegisteredFree/isPaidMember → rcbTariff/subscriptionPaid.
// Сохраняет данные. Запуск: node scripts/migrate-tariff.js (из backend). Идемпотентна.
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  const cols = await p.$queryRawUnsafe(`PRAGMA table_info("User")`);
  const names = cols.map(c => c.name);

  if (!names.includes('rcbTariff')) {
    await p.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "rcbTariff" TEXT NOT NULL DEFAULT 'none'`);
  }
  if (!names.includes('subscriptionPaid')) {
    await p.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "subscriptionPaid" BOOLEAN NOT NULL DEFAULT 0`);
  }
  if (!names.includes('subscriptionExpiry')) {
    await p.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "subscriptionExpiry" DATETIME`);
  }

  if (names.includes('isRcbPaid')) {
    await p.$executeRawUnsafe(`UPDATE "User" SET "rcbTariff" = CASE WHEN "isRcbPaid" = 1 THEN 'smart' WHEN "isRcbRegisteredFree" = 1 THEN 'free' ELSE 'none' END`);
    await p.$executeRawUnsafe(`UPDATE "User" SET "subscriptionPaid" = "isPaidMember"`);
    await p.$executeRawUnsafe(`ALTER TABLE "User" DROP COLUMN "isRcbPaid"`);
    await p.$executeRawUnsafe(`ALTER TABLE "User" DROP COLUMN "isRcbRegisteredFree"`);
    await p.$executeRawUnsafe(`ALTER TABLE "User" DROP COLUMN "isPaidMember"`);
    console.log('Данные перенесены, старые поля удалены.');
  } else {
    console.log('Старые поля уже отсутствуют — миграция не требуется.');
  }

  const stats = await p.$queryRawUnsafe(`SELECT "rcbTariff", COUNT(*) as n FROM "User" GROUP BY "rcbTariff"`);
  console.log('Статистика тарифов:', JSON.stringify(stats, (k, v) => typeof v === 'bigint' ? v.toString() : v));
  await p.$disconnect();
}

main().catch(e => { console.error('Ошибка миграции:', e); process.exit(1); });