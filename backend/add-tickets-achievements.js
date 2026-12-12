const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const achievements = [
  { code: 'FIRST_TICKET', title: 'Первый билет', description: 'Куплен 1-й билет', icon: '🎟️', module: 'tickets' },
  { code: 'CULTURE_VULTURE', title: 'Культурный человек', description: 'Куплено 10 билетов', icon: '🎭', module: 'tickets' },
  { code: 'EARLY_ACCESS', title: 'Ранний птах', description: 'Использовал ранний доступ (СМАРТ)', icon: '⏰', module: 'tickets' },
  { code: 'ORGANIZER', title: 'Организатор', description: 'Создал мероприятие', icon: '🎪', module: 'tickets' },
  { code: 'SAVVY_BUYER', title: 'Выгодный покупатель', description: 'Получил скидку за рефералов', icon: '💰', module: 'tickets' },
  { code: 'FREE_TICKET', title: 'Халявщик', description: 'Бесплатный билет за 5 СМАРТ-рефералов', icon: '🎁', module: 'tickets' },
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