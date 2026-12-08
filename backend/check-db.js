const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // 1. Таблица EventOrganizer
  try {
    const count = await prisma.eventOrganizer.count();
    console.log('✅ EventOrganizer:', count, 'записей');
  } catch (e) {
    console.log('❌ EventOrganizer:', e.message);
  }

  // 2. Колонка organizerId в Event
  try {
    const event = await prisma.event.findFirst({ select: { organizerId: true } });
    console.log('✅ Event.organizerId: поле есть');
  } catch (e) {
    console.log('❌ Event.organizerId:', e.message);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());