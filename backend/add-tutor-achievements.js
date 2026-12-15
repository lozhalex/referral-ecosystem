const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const achievements = [
  { code: 'FIRST_REQUEST', title: 'Первая заявка', description: 'Создана 1-я заявка на репетитора', icon: '📝', module: 'tutor' },
  { code: 'FIRST_RESPONSE', title: 'Первый отклик', description: 'Оставлен 1-й отклик на заявку', icon: '✋', module: 'tutor' },
  { code: 'FIRST_LESSON', title: 'Первый урок', description: 'Завершена 1-я заявка', icon: '📚', module: 'tutor' },
  { code: 'TEN_COMPLETED', title: '10 завершённых заявок', description: 'Завершено 10 заявок', icon: '🎓', module: 'tutor' },
];

(async () => {
  for (const a of achievements) {
    try {
      await prisma.achievement.create({ data: a });
      console.log(`✅ ${a.code}`);
    } catch (e) {
      if (e.code === 'P2002') console.log(`⏭️  ${a.code} уже существует`);
      else console.error(`❌ ${a.code}:`, e.message);
    }
  }
  await prisma.$disconnect();
})();
