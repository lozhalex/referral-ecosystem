// Локальный импорт выгрузок из "Загрузок" в локальную БД для тестирования.
// Запуск: node scripts/import-local.js (из папки backend, после prisma db push)
// Пароли всех пользователей: 1234 (стандартный пароль приложения, для локального теста)
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient();
const DL = 'C:\\Users\\Александр\\Downloads';
const read = (f) => JSON.parse(fs.readFileSync(path.join(DL, f), 'utf8'));

const users = read('export_users_2026-11-26.json').users;
const cars = read('export_cars_2026-11-26.json').cars;
const events = read('export_events_2026-11-26.json').events;
const passwordHash = bcrypt.hashSync('1234', 10);

let ok = 0, fail = 0;
const tryRow = async (label, fn) => {
  try { await fn(); ok++; }
  catch (e) { fail++; console.log(`  ! ${label}: ${String(e.message).replace(/\s+/g, ' ').slice(-260)}`); }
};
const d = (v) => (v ? new Date(v) : undefined);

async function seedZhkh() {
  const userId = 1;
  // тестовый admin — СМАРТ, чтобы проверять платные возможности (2-я квартира и т.д.)
  await prisma.user.update({ where: { id: userId }, data: { rcbTariff: 'smart' } });
  const apt = await prisma.apartment.upsert({
    where: { id: 1 }, update: {},
    create: { id: 1, userId, comment: 'Тестовая квартира', billingDay: 20 },
  });
  const meters = [
    { id: 1, type: 'ELECTRICITY', comment: 'Свет', serialNumber: 'EL-001', initialReading: 1000, nextVerificationDate: new Date(Date.now() + 20 * 86400000) },
    { id: 2, type: 'HWS', comment: 'Холодная вода', serialNumber: 'HW-001', initialReading: 50, nextVerificationDate: null },
    { id: 3, type: 'GWS', comment: 'Горячая вода', serialNumber: 'GW-001', initialReading: 30, nextVerificationDate: null },
  ];
  for (const m of meters) {
    await prisma.meter.upsert({
      where: { id: m.id }, update: {},
      create: { ...m, userId, apartmentId: apt.id, sortOrder: m.id },
    });
  }
  const now = new Date();
  const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  const readings = [
    { meterId: 1, periodKey: prevKey, prevT1: 1000, t1: 1120 },
    { meterId: 1, periodKey: curKey, prevT1: 1120, t1: 1260 },
    { meterId: 2, periodKey: prevKey, prevT1: 50, t1: 53 },
    { meterId: 2, periodKey: curKey, prevT1: 53, t1: 57 },
    { meterId: 3, periodKey: prevKey, prevT1: 30, t1: 32 },
    // GWS за текущий месяц НЕ подан — для проверки статуса "Передано 2 из 3"
  ];
  for (const r of readings) {
    await prisma.meterReading.upsert({
      where: { meterId_periodKey: { meterId: r.meterId, periodKey: r.periodKey } },
      update: {}, create: r,
    });
  }
  const achs = [
    { code: 'FIRST_METER', title: 'Первый счетчик', description: 'Добавлен первый счетчик', icon: '🥉' },
    { code: 'FIRST_READING', title: 'Первые показания', description: 'Внесены первые показания', icon: '📝' },
  ];
  for (const a of achs) {
    const ach = await prisma.achievement.upsert({
      where: { code: a.code }, update: { ...a, module: 'zhkh' }, create: { ...a, module: 'zhkh' },
    });
    await prisma.userAchievement.upsert({
      where: { userId_achievementId: { userId, achievementId: ach.id } }, update: {},
      create: { userId, achievementId: ach.id },
    });
  }
  console.log('  ЖКХ: квартира + 3 счётчика + показания (свет/ХВС поданы, ГВС ожидает) + 2 ачивки');
}

async function main() {
  console.log('Пользователи...');
  for (const u of users) {
    const userData = { phone: u.phone, passwordHash, role: u.role || 'user', rcbTariff: u.isPaidMember ? 'smart' : 'none', subscriptionPaid: !!u.isPaidMember, isFounder: !!u.isFounder, referralCount: u.referralCount || 0 };
    await tryRow(`user ${u.id}`, () => prisma.user.upsert({
      where: { id: u.id }, update: userData,
      create: { id: u.id, ...userData },
    }));
  }
  for (const u of users) {
    if (u.referredById) await tryRow(`ref ${u.id}`, () => prisma.user.update({ where: { id: u.id }, data: { referredById: u.referredById } }));
  }

  console.log('Кошельки...');
  for (const u of users) {
    await tryRow(`wallet ${u.id}`, () => prisma.wallet.upsert({
      where: { userId: u.id }, update: { balance: u.balance || 0 },
      create: { id: u.id, userId: u.id, balance: u.balance || 0 },
    }));
  }

  console.log('Транзакции...');
  for (const u of users) {
    for (const t of (u.transactions || [])) {
      await tryRow(`tx ${t.id}`, () => prisma.transaction.upsert({
        where: { id: String(t.id) }, update: {},
        create: { id: String(t.id), walletId: u.id, amount: t.amount, type: t.type, description: t.description || '', status: t.status || 'AVAILABLE', totalAmount: t.totalAmount || 0, paidWithBonuses: t.paidWithBonuses || 0, realMoneyAmount: t.realMoneyAmount || 0, unlockDate: d(t.unlockDate) || null, referenceId: t.referenceId || null, createdAt: d(t.createdAt) },
      }));
    }
  }

  console.log('Мероприятия...');
  for (const e of events) {
    await tryRow(`event ${e.id}`, () => prisma.event.upsert({
      where: { id: e.id }, update: {},
      create: {
        id: e.id, title: e.title, description: e.description || null, location: e.location || null,
        eventDate: new Date(e.eventDate), price: e.price ?? 1000, cashbackAmount: e.cashbackAmount ?? 50,
        referrerBonus: e.referrerBonus ?? 100, isActive: e.isActive ?? true, posterUrl: e.posterUrl || null,
        isFree: e.isFree ?? false, maxTickets: e.maxTickets ?? null, createdAt: d(e.createdAt),
      },
    }));
    for (const t of (e.tickets || [])) {
      await tryRow(`ticket ${t.id}`, () => prisma.ticket.upsert({
        where: { id: t.id }, update: {},
        create: { id: t.id, userId: t.userId, eventId: t.eventId, qrCode: t.qrCode, status: t.status || 'ACTIVE', scannedAt: d(t.scannedAt) || null, scannedById: t.scannedById || null, createdAt: d(t.createdAt) },
      }));
    }
    for (const c of (e.controllers || [])) {
      await tryRow(`controller ${c.id}`, () => prisma.eventController.upsert({
        where: { id: c.id }, update: {},
        create: { id: c.id, eventId: e.id, userId: c.userId, assignedBy: c.assignedBy || 1, createdAt: d(c.createdAt) },
      }));
    }
  }

  console.log('Машины и журнал...');
  for (const c of cars) {
    await tryRow(`car ${c.id}`, () => prisma.car.upsert({
      where: { id: c.id }, update: {},
      create: { id: c.id, userId: c.userId, marka: c.marka || '', model: c.model || '', year: c.year || '', gosnomer: c.gosnomer || '', vin: c.vin || '', mileage: c.mileage || 0 },
    }));
    for (const r of (c.records || [])) {
      await tryRow(`record ${r.id}`, () => prisma.serviceRecord.upsert({
        where: { id: r.id }, update: {},
        create: { id: r.id, carId: r.carId, userId: r.userId, date: r.date || '', mileage: r.mileage || 0, category: r.category || '', subcat: r.subcat || '', work: r.work || '', cost: r.cost || 0, comment: r.comment || '', source: r.source || 'owner', authorId: r.authorId || null, createdAt: d(r.createdAt) },
      }));
    }
  }

  console.log('Тестовые данные ЖКХ...');
  await seedZhkh();

  console.log(`\nГотово: успешно ${ok}, ошибок ${fail}`);
  console.log('Вход для теста: телефон +79274204313 (SUPER_ADMIN), пароль 1234');
  await prisma.$disconnect();
}

main().catch((e) => { console.error('Ошибка импорта:', e); process.exit(1); });