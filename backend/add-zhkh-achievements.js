const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const achievements = [
  { code: 'FIRST_METER', title: 'Первый счетчик', description: 'Добавлен первый счетчик', icon: '🥉', module: 'zhkh' },
  { code: 'FIRST_READING', title: 'Первые показания', description: 'Внесены первые показания', icon: '📝', module: 'zhkh' },
  { code: 'RESPONSIBLE_3', title: 'Ответственный', description: 'Показания 3 месяца подряд', icon: '🔥', module: 'zhkh' },
  { code: 'REPORT_EXPORTED', title: 'Аналитик', description: 'Выгружен отчет для УК', icon: '📊', module: 'zhkh' },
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