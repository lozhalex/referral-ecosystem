import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const categories = ['Сантехника', 'Электрика', 'Мелкий ремонт', 'Бытовая помощь', 'Другое'];
for (const name of categories) {
  await p.housingServiceCategory.upsert({ where: { name }, update: { isActive: true }, create: { name } });
}
await p.city.upsert({ where: { name: 'Казань' }, update: { isActive: true }, create: { name: 'Казань' } });
console.log('Seed housing: 5 категорий + город Казань');
await p.$disconnect();