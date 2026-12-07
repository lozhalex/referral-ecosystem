// Демо-данные для UI-потока «Обслуживание жилья» (локальная dev.db).
// Запуск: node scripts/seed-demo-housing.mjs
// Идемпотентно: мастер +79000000001/1234 (Казань, Сантехника 600/Электрика 700),
// квартира мастера, заявка без отклика и заявка с откликом от мастера.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const MASTER_PHONE = '+79000000001';
const OWNER_PHONE = '+79274204313';

async function main() {
  const city = await prisma.city.findFirst({ where: { name: 'Казань', isActive: true } });
  if (!city) throw new Error('Город Казань не найден — сначала выполните seed-housing.mjs');
  const plumbing = await prisma.housingServiceCategory.findFirst({ where: { name: 'Сантехника' } });
  const electric = await prisma.housingServiceCategory.findFirst({ where: { name: 'Электрика' } });
  if (!plumbing || !electric) throw new Error('Категории не найдены — сначала выполните seed-housing.mjs');

  // Мастер
  const hash = await bcrypt.hash('1234', 10);
  const master = await prisma.user.upsert({
    where: { phone: MASTER_PHONE },
    update: { phoneShareConsent: true },
    create: { phone: MASTER_PHONE, passwordHash: hash, phoneShareConsent: true },
  });
  const profile = await prisma.housingMasterProfile.upsert({
    where: { userId: master.id },
    update: { cityId: city.id, status: 'approved', ratePerHour: 600, experience: 'Демо-мастер, опыт 5 лет' },
    create: { userId: master.id, cityId: city.id, status: 'approved', ratePerHour: 600, experience: 'Демо-мастер, опыт 5 лет' },
  });
  for (const [cat, price] of [[plumbing, 600], [electric, 700]]) {
    await prisma.housingMasterCategory.upsert({
      where: { profileId_categoryId: { profileId: profile.id, categoryId: cat.id } },
      update: { pricePerHour: price },
      create: { profileId: profile.id, categoryId: cat.id, pricePerHour: price },
    });
  }
  console.log(`Мастер: ${MASTER_PHONE} / 1234 (профиль approved, Казань)`);

  // Квартира мастера + счётчик (для полноценного дашборда)
  let apt = await prisma.apartment.findFirst({ where: { userId: master.id, comment: 'Квартира мастера (Казань)' } });
  if (!apt) {
    apt = await prisma.apartment.create({ data: { userId: master.id, comment: 'Квартира мастера (Казань)', billingDay: 25 } });
    await prisma.meter.create({ data: { userId: master.id, apartmentId: apt.id, type: 'HWS', comment: 'Холодная вода', serialNumber: 'DEMO-001', initialReading: 10 } });
    console.log('Квартира мастера создана');
  }

  // Владелец заявок
  const owner = await prisma.user.findUnique({ where: { phone: OWNER_PHONE } });
  if (!owner) throw new Error(`Владелец ${OWNER_PHONE} не найден`);

  // Заявка 1: без отклика (мастер может откликнуться через UI)
  const addr1 = 'Демо: ул. Баумана, д. 10, кв. 5';
  let req1 = await prisma.housingServiceRequest.findFirst({ where: { userId: owner.id, address: addr1 } });
  if (!req1) {
    req1 = await prisma.housingServiceRequest.create({
      data: { userId: owner.id, cityId: city.id, categoryId: plumbing.id, address: addr1, description: 'Течёт кран на кухне, нужна замена смесителя', priority: 'normal', budget: 600, status: 'created' },
    });
    console.log(`Заявка №${req1.id} (без отклика) создана`);
  }

  // Заявка 2: с откликом мастера (владелец может выбрать мастера через UI)
  const addr2 = 'Демо: ул. Пушкина, д. 3, кв. 12';
  let req2 = await prisma.housingServiceRequest.findFirst({ where: { userId: owner.id, address: addr2 } });
  if (!req2) {
    req2 = await prisma.housingServiceRequest.create({
      data: { userId: owner.id, cityId: city.id, categoryId: electric.id, address: addr2, description: 'Не работает розетка в комнате, искрит', priority: 'urgent', budget: 700, status: 'created' },
    });
    console.log(`Заявка №${req2.id} (с откликом) создана`);
  }
  const existingResp = await prisma.housingServiceResponse.findUnique({ where: { requestId_masterId: { requestId: req2.id, masterId: master.id } } });
  if (!existingResp) {
    await prisma.housingServiceResponse.create({ data: { requestId: req2.id, masterId: master.id, message: 'Готов приехать сегодня после 18:00', status: 'pending' } });
    await prisma.housingServiceRequest.update({ where: { id: req2.id }, data: { status: 'has_responses' } });
    console.log(`Отклик мастера на заявку №${req2.id} создан`);
  }

  console.log('\nГотово. Вход: владелец +79274204313/1234, мастер +79000000001/1234.');
  await prisma.$disconnect();
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
