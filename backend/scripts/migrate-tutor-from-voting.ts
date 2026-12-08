// Миграция модуля «Репетиторы» из голосования в работающие:
// удаляет голоса за модуль 'tutor' (модуль больше не участвует в голосовании).
// Запуск: npx tsx scripts/migrate-tutor-from-voting.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Удаляем голоса за модуль "tutor"...');
  const result = await prisma.moduleVote.deleteMany({
    where: { moduleId: 'tutor' },
  });
  console.log(`Удалено голосов: ${result.count}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
