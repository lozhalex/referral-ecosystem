const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const achievements = [
  { code: 'FIRST_CAR', title: 'Первый автомобиль', description: 'Добавлен 1-й автомобиль в гараж', icon: '🚗', module: 'auto' },
  { code: 'GARAGE_MASTER', title: 'Автопарк', description: 'Добавлено 3 автомобиля', icon: '🚙', module: 'auto' },
  { code: 'FIRST_SERVICE_RECORD', title: 'Первая запись', description: 'Внесена 1-я сервисная запись', icon: '🔧', module: 'auto' },
  { code: 'SERVICE_DIARY', title: 'Дневник автомобилиста', description: '10 записей в журнале', icon: '📓', module: 'auto' },
  { code: 'MASTER_PRO', title: 'Мастер СТО', description: 'Мастер добавил 10 записей клиентам', icon: '👨‍🔧', module: 'auto' },
  { code: 'PHOTO_EVIDENCE', title: 'Фотоотчёт', description: 'Загружено 5 фото к записям', icon: '📸', module: 'auto' },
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