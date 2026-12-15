// Чинит drift индекса EventOrganizer.userId (sqlite_autoindex → именованный индекс).
// Идемпотентен: если autoindex уже отсутствует — ничего не делает.
// Запуск: npx tsx scripts/fix-eventorganizer-index.ts (локально и на сервере перед prisma db push).
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

async function main() {
  const auto = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `SELECT name FROM sqlite_master WHERE name = 'sqlite_autoindex_EventOrganizer_1'`
  );
  if (auto.length === 0) {
    console.log('⏭️  EventOrganizer уже в порядке — autoindex отсутствует');
    return;
  }
  const sqlFile = path.join(__dirname, '../prisma/manual-migrations/20261215_fix-eventorganizer-index.sql');
  const sql = fs.readFileSync(sqlFile, 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    await prisma.$executeRawUnsafe(stmt);
  }
  const count = await prisma.eventOrganizer.count();
  console.log(`✅ EventOrganizer пересоздан, строк сохранено: ${count}`);
}

main()
  .catch((e) => { console.error('❌', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
