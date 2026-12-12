const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

p.$executeRawUnsafe('DROP TABLE IF EXISTS "UserTicketsSettings"')
  .then(() => console.log('✅ Таблица удалена'))
  .catch(e => console.error('❌ Ошибка:', e.message))
  .finally(() => p.$disconnect());