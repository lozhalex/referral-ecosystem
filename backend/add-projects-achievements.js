const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const achievements = [
  { code: 'FIRST_PROJECT', title: 'Первый проект', description: 'Создан 1-й проект', icon: '🚀', module: 'projects' },
  { code: 'FUNDED_PROJECT', title: 'Успешный сбор', description: 'Проект достиг цели', icon: '🎯', module: 'projects' },
  { code: 'FIRST_BACKER', title: 'Первый спонсор', description: 'Поддержан 1-й проект', icon: '💝', module: 'projects' },
  { code: 'MECENAT', title: 'Меценат', description: 'Поддержано 10 проектов', icon: '🏅', module: 'projects' },
  { code: 'PARTNER', title: 'Надёжный партнёр', description: 'Партнёрство в 3 проектах', icon: '🤝', module: 'projects' },
  { code: 'SERIES_CREATOR', title: 'Серийный создатель', description: '5 успешных проектов', icon: '🏆', module: 'projects' },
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
