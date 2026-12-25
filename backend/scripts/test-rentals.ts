// Приёмочные тесты 27.docx: модуль «Аренда жилья и коливинг».
// Запуск: npx tsx scripts/test-rentals.ts (backend на :3000).
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

for (const line of fs.readFileSync(path.join(__dirname, '../.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';
const CONTRACTS_DIR = path.join(__dirname, '../uploads/contracts');

const P = {
  smart: '+79000000120',
  free: '+79000000121',
  tenant: '+79000000122',
  ref1: '+79000000123',
  ref2: '+79000000124',
  ref3: '+79000000125',
  guest: '+79000000126',
  admin: '+79000000127',
  banned: '+79000000128',
  stranger: '+79000000129',
};
const ALL = Object.values(P);
const CITY = 'ТестГородАренда27';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) { passed++; console.log(`  OK   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra) : ''); }
}

async function api(method: string, url: string, opts: { token?: string; body?: any } = {}) {
  const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let payload: any;
  if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(opts.body); }
  const res = await fetch(BASE + url, { method, headers, body: payload });
  const data = await res.json().catch(() => null);
  return { status: res.status, data: data as any };
}

async function mkUser(phone: string, opts: { role?: string; tariff?: string; referredById?: number } = {}) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({
    data: { phone, passwordHash: hash, role: opts.role || 'user', rcbTariff: opts.tariff || 'none', referredById: opts.referredById ?? null },
  });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

const contractFiles: string[] = [];

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const leases = await prisma.leaseAgreement.findMany({
    where: { OR: [{ tenantId: { in: ids } }, { landlordId: { in: ids } }] },
    select: { id: true, contractUrl: true },
  });
  for (const l of leases) {
    if (l.contractUrl) {
      const fp = path.join(CONTRACTS_DIR, path.basename(l.contractUrl));
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
  }
  for (const f of contractFiles) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  await prisma.rentalReview.deleteMany({ where: { leaseId: { in: leases.map((l) => l.id) } } });
  await prisma.leaseAgreement.deleteMany({ where: { id: { in: leases.map((l) => l.id) } } });
  await prisma.rentalFavorite.deleteMany({ where: { userId: { in: ids } } });
  await prisma.rentalListing.deleteMany({ where: { authorId: { in: ids } } });
  await prisma.rentalBan.deleteMany({ where: { userId: { in: ids } } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  const meters = await prisma.meter.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.meterReading.deleteMany({ where: { meterId: { in: meters.map((m) => m.id) } } });
  await prisma.meter.deleteMany({ where: { userId: { in: ids } } });
  await prisma.apartment.deleteMany({ where: { userId: { in: ids } } });
  const wallets = await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { walletId: { in: wallets.map((w) => w.id) } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.city.deleteMany({ where: { name: CITY } });
}

async function main() {
  console.log('=== Аренда 27.docx: объявления, коливинг, договоры, отзывы, перенос счётчиков ===');
  await cleanup();

  const city = await prisma.city.create({ data: { name: CITY } });
  const ref3 = await mkUser(P.ref3);
  const ref2 = await mkUser(P.ref2, { referredById: ref3.id });
  const ref1 = await mkUser(P.ref1, { referredById: ref2.id });
  const smart = await mkUser(P.smart, { tariff: 'smart', referredById: ref1.id });
  const free = await mkUser(P.free, { tariff: 'free' });
  const tenant = await mkUser(P.tenant, { tariff: 'free' });
  const guest = await mkUser(P.guest);
  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });
  const bannedUser = await mkUser(P.banned, { tariff: 'free' });
  const stranger = await mkUser(P.stranger);

  const baseListing = {
    type: 'apartment', title: 'Тестовая квартира у метро', description: 'Светлая квартира для теста аренды.',
    price: 30000, deposit: 30000, cityId: city.id, address: 'ул. Арендная, 27', rooms: 2, totalArea: 54,
    amenities: ['wifi', 'washing_machine'], photos: [],
  };

  // --- Тарифные ограничения размещения ---
  const guestCreate = await api('POST', '/api/rentals', { token: guest.token, body: baseListing });
  check('Гость (none) не может размещать → 403 TARIFF_REQUIRED', guestCreate.status === 403 && guestCreate.data?.code === 'TARIFF_REQUIRED', guestCreate.data);

  const freeCreate = await api('POST', '/api/rentals', { token: free.token, body: { ...baseListing, title: 'Квартира ФРИ-автора' } });
  const freeListingId = freeCreate.data?.listingId;
  check('ФРИ создаёт объявление (сразу active)', freeCreate.status === 200 && !!freeListingId, freeCreate.data);
  const freeRow = await prisma.rentalListing.findUnique({ where: { id: freeListingId } });
  check('Статус нового объявления active', freeRow?.status === 'active', freeRow?.status);

  const freeSecond = await api('POST', '/api/rentals', { token: free.token, body: { ...baseListing, title: 'Вторая квартира ФРИ' } });
  check('Лимит ФРИ: второе активное объявление → 400', freeSecond.status === 400, freeSecond.data);

  const freeColiving = await api('POST', '/api/rentals', { token: free.token, body: { ...baseListing, type: 'coliving', title: 'Коливинг ФРИ', houseRules: 'Тишина после 22:00' } });
  check('Коливинг не-СМАРТ → 403 SMART_REQUIRED', freeColiving.status === 403 && freeColiving.data?.code === 'SMART_REQUIRED', freeColiving.data);

  const colivingNoRules = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, type: 'coliving', title: 'Коливинг без правил' } });
  check('Коливинг без правил дома → 400', colivingNoRules.status === 400, colivingNoRules.data);

  const coliving = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, type: 'coliving', purpose: 'coliving', title: 'Коливинг на 4 человек', price: 15000, houseRules: 'Без вечеринок, уборка по графику' } });
  const colivingId = coliving.data?.listingId;
  check('СМАРТ создаёт коливинг', coliving.status === 200 && !!colivingId, coliving.data);
  const colivingRow = await prisma.rentalListing.findUnique({ where: { id: colivingId } });
  check('Коливинг автоматически isSmartOnly', colivingRow?.isSmartOnly === true, colivingRow?.isSmartOnly);
  check('purpose коливинга = coliving (27_2)', colivingRow?.purpose === 'coliving', colivingRow?.purpose);

  // --- purpose: rent_out / rent_in / coliving (27_2.docx) ---
  const rentIn = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, title: 'Сниму квартиру для теста', purpose: 'rent_in' } });
  const rentInRow = await prisma.rentalListing.findUnique({ where: { id: rentIn.data?.listingId } });
  check('purpose rent_in сохраняется', rentIn.status === 200 && rentInRow?.purpose === 'rent_in', rentInRow?.purpose);
  const rentOutRow = await prisma.rentalListing.findUnique({ where: { id: freeListingId } });
  check('purpose по умолчанию rent_out', rentOutRow?.purpose === 'rent_out', rentOutRow?.purpose);
  const badPurpose = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, title: 'Битая цель', purpose: 'offer' } });
  check('Старое значение purpose (offer) → 400', badPurpose.status === 400, badPurpose.data);

  const smartApt = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, title: 'Квартира СМАРТ-автора' } });
  const smartAptId = smartApt.data?.listingId;
  const smartRoom = await api('POST', '/api/rentals', { token: smart.token, body: { ...baseListing, type: 'room', title: 'Комната СМАРТ-автора', price: 12000 } });
  check('СМАРТ: 2+ активных объявлений разрешены', smartApt.status === 200 && smartRoom.status === 200, [smartApt.data, smartRoom.data]);

  // --- Лента: видимость, фильтры, буст ---
  const guestFeed = await api('GET', '/api/rentals', { token: guest.token });
  const guestIds = (guestFeed.data?.listings || []).map((l: any) => l.id);
  check('Гость видит обычные объявления, но не коливинг (isSmartOnly)', guestFeed.status === 200 && guestIds.includes(freeListingId) && !guestIds.includes(colivingId), guestIds);
  const smartFeed = await api('GET', '/api/rentals', { token: smart.token });
  const smartIds = (smartFeed.data?.listings || []).map((l: any) => l.id);
  check('СМАРТ видит коливинг в ленте', smartIds.includes(colivingId), smartIds);
  check('Буст: СМАРТ-объявления первыми', smartFeed.data?.listings?.[0]?.author?.rcbTariff === 'smart', smartFeed.data?.listings?.[0]?.author);

  const colivingFilter = await api('GET', '/api/rentals?type=coliving', { token: smart.token });
  check('Фильтр «только коливинги»', colivingFilter.data?.listings?.length >= 1 && colivingFilter.data.listings.every((l: any) => l.type === 'coliving'), colivingFilter.data?.listings?.length);
  const priceFilter = await api('GET', '/api/rentals?minPrice=20000&maxPrice=35000', { token: smart.token });
  check('Фильтр по цене', priceFilter.data?.listings?.every((l: any) => l.price >= 20000 && l.price <= 35000), priceFilter.data?.listings?.map((l: any) => l.price));
  const cityFilter = await api('GET', `/api/rentals?cityId=${city.id}`, { token: guest.token });
  check('Фильтр по городу + total', cityFilter.data?.total >= 1 && cityFilter.data.listings.every((l: any) => l.cityId === city.id), cityFilter.data?.total);

  // --- Детали и просмотры ---
  const detail1 = await api('GET', `/api/rentals/${freeListingId}`, { token: guest.token });
  const detail2 = await api('GET', `/api/rentals/${freeListingId}`, { token: guest.token });
  check('Детали: счётчик просмотров растёт', detail1.status === 200 && detail2.data?.listing?.views === detail1.data?.listing?.views + 1, [detail1.data?.listing?.views, detail2.data?.listing?.views]);
  check('Детали: профиль арендодателя без телефона', detail1.data?.landlord && !('phone' in detail1.data.landlord) && detail1.data.landlord.registeredAt, detail1.data?.landlord);
  const smartOnlyDetail = await api('GET', `/api/rentals/${colivingId}`, { token: guest.token });
  check('Коливинг-детали для не-СМАРТ → 403', smartOnlyDetail.status === 403, smartOnlyDetail.data);

  // --- Контакты ---
  const contactGuest = await api('GET', `/api/rentals/${freeListingId}/contact`, { token: guest.token });
  check('Контакт гостю → 403 с redirect /rcb', contactGuest.status === 403 && contactGuest.data?.redirect === '/rcb', contactGuest.data);
  const contactNoConsent = await api('GET', `/api/rentals/${smartAptId}/contact`, { token: tenant.token });
  check('Контакт ФРИ: без согласия телефона нет, предложена ТП', contactNoConsent.status === 200 && contactNoConsent.data?.phone === null && !!contactNoConsent.data?.message, contactNoConsent.data);
  await prisma.user.update({ where: { id: smart.id }, data: { phoneShareConsent: true } });
  const contactConsent = await api('GET', `/api/rentals/${smartAptId}/contact`, { token: tenant.token });
  check('Контакт ФРИ: с согласием телефон отдаётся', contactConsent.data?.phone === P.smart, contactConsent.data);

  // --- Избранное (лимит 10) ---
  const favToggle = await api('POST', `/api/rentals/favorites/${freeListingId}`, { token: tenant.token });
  check('Избранное: добавление', favToggle.data?.favorited === true, favToggle.data);
  const favToggle2 = await api('POST', `/api/rentals/favorites/${freeListingId}`, { token: tenant.token });
  check('Избранное: повторный клик убирает', favToggle2.data?.favorited === false, favToggle2.data);
  // Добиваем ленту до 11 объявлений для проверки лимита
  for (let i = 0; i < 8; i++) {
    await prisma.rentalListing.create({ data: { authorId: smart.id, type: 'apartment', title: `Доп. объявление ${i}`, price: 20000 + i, cityId: city.id, address: 'ул. Тестовая, 1', status: 'active' } });
  }
  const feedAll = await api('GET', '/api/rentals?limit=50', { token: tenant.token });
  const allIds = (feedAll.data?.listings || []).map((l: any) => l.id);
  for (let i = 0; i < 10; i++) {
    await api('POST', `/api/rentals/favorites/${allIds[i]}`, { token: tenant.token });
  }
  const favList = await api('GET', '/api/rentals/favorites', { token: tenant.token });
  check('Избранное: 10 добавлено, список отдаётся', favList.data?.listings?.length === 10, favList.data?.listings?.length);
  const favOver = await api('POST', `/api/rentals/favorites/${allIds[10]}`, { token: tenant.token });
  check('Избранное: 11-е → 400 (лимит 10)', favOver.status === 400, favOver.data);

  // --- Настройки модуля (27_2.docx) ---
  const settingsGet = await api('GET', '/api/rentals/settings', { token: tenant.token });
  check('Настройки: дефолты (push вкл, город null, телефон скрыт)', settingsGet.status === 200 && settingsGet.data?.settings?.pushEnabled === true && settingsGet.data.settings.cityId === null && settingsGet.data.settings.phoneShareConsent === false, settingsGet.data);
  const settingsPut = await api('PUT', '/api/rentals/settings', { token: tenant.token, body: { cityId: city.id, pushEnabled: false, phoneShareConsent: true } });
  const settingsAfter = await api('GET', '/api/rentals/settings', { token: tenant.token });
  check('Настройки сохраняются: город, push, приватность', settingsPut.status === 200 && settingsAfter.data?.settings?.cityId === city.id && settingsAfter.data.settings.pushEnabled === false && settingsAfter.data.settings.phoneShareConsent === true, settingsAfter.data);
  const settingsBadCity = await api('PUT', '/api/rentals/settings', { token: tenant.token, body: { cityId: 999999 } });
  check('Настройки: несуществующий город → 400', settingsBadCity.status === 400, settingsBadCity.data);
  const consentRow = await prisma.user.findUnique({ where: { id: tenant.id } });
  check('Приватность меняет User.phoneShareConsent', consentRow?.phoneShareConsent === true, consentRow?.phoneShareConsent);

  // --- Редактирование ---
  const authorEdit = await api('PUT', `/api/rentals/${freeListingId}`, { token: free.token, body: { price: 32000 } });
  const afterAuthorEdit = await prisma.rentalListing.findUnique({ where: { id: freeListingId } });
  check('Автор редактирует своё объявление', authorEdit.status === 200 && afterAuthorEdit?.price === 32000 && afterAuthorEdit?.isEditedByAdmin === false, afterAuthorEdit);
  const strangerEdit = await api('PUT', `/api/rentals/${freeListingId}`, { token: stranger.token, body: { price: 1 } });
  check('Чужой не редактирует → 403', strangerEdit.status === 403, strangerEdit.data);
  const adminEdit = await api('PUT', `/api/rentals/${freeListingId}`, { token: admin.token, body: { description: 'Отредактировано администратором для проверки.' } });
  const afterAdminEdit = await prisma.rentalListing.findUnique({ where: { id: freeListingId } });
  check('Админ редактирует: флаг isEditedByAdmin, статус active', adminEdit.status === 200 && afterAdminEdit?.isEditedByAdmin === true && afterAdminEdit?.status === 'active', afterAdminEdit);

  // --- Админка: поиск и редактирование объявления ---
  const adminFind = await api('GET', `/api/admin/rentals/listing/${smartAptId}`, { token: admin.token });
  check('Админка: поиск объявления по ID', adminFind.status === 200 && adminFind.data?.listing?.id === smartAptId, adminFind.data);
  const adminListingEdit = await api('PUT', `/api/admin/rentals/listing/${smartAptId}`, { token: admin.token, body: { price: 31000, title: 'Квартира СМАРТ (ред. админа)' } });
  const afterAdminListingEdit = await prisma.rentalListing.findUnique({ where: { id: smartAptId } });
  check('Админка: редактирование — флаг + остаётся активным', adminListingEdit.status === 200 && afterAdminListingEdit?.isEditedByAdmin === true && afterAdminListingEdit?.status === 'active' && afterAdminListingEdit?.price === 31000, afterAdminListingEdit);
  const adminEditForbidden = await api('PUT', `/api/admin/rentals/listing/${smartAptId}`, { token: stranger.token, body: { price: 1 } });
  check('Админка: не-админ → 403', adminEditForbidden.status === 403, adminEditForbidden.data);

  // --- Мягкое удаление ---
  const del = await api('DELETE', `/api/rentals/${smartRoom.data?.listingId}`, { token: smart.token });
  const afterDel = await prisma.rentalListing.findUnique({ where: { id: smartRoom.data?.listingId } });
  check('Удаление автора → статус paused (soft delete)', del.status === 200 && afterDel?.status === 'paused', afterDel?.status);
  const feedAfterDel = await api('GET', '/api/rentals?limit=50', { token: guest.token });
  check('Paused-объявление исчезло из ленты', !(feedAfterDel.data?.listings || []).some((l: any) => l.id === smartRoom.data?.listingId), null);

  // --- Договор аренды ---
  const leaseSelf = await api('POST', `/api/rentals/${smartAptId}/lease`, { token: smart.token, body: { tenantId: smart.id, startDate: new Date().toISOString() } });
  check('Договор: арендатор = автор → 400', leaseSelf.status === 400, leaseSelf.data);
  const lease = await api('POST', `/api/rentals/${smartAptId}/lease`, {
    token: smart.token,
    body: { tenantPhone: P.tenant, startDate: new Date().toISOString(), endDate: new Date(Date.now() + 365 * 86400000).toISOString(), monthlyRent: 31000, depositAmount: 31000, commissionAmount: 5000 },
  });
  const leaseId = lease.data?.leaseId;
  check('Договор заключён (leaseId + contractUrl)', lease.status === 200 && !!leaseId && !!lease.data?.contractUrl, lease.data);
  const closedRow = await prisma.rentalListing.findUnique({ where: { id: smartAptId } });
  check('Объявление после договора → closed', closedRow?.status === 'closed', closedRow?.status);
  if (lease.data?.contractUrl) {
    const fp = path.join(CONTRACTS_DIR, path.basename(lease.data.contractUrl));
    contractFiles.push(fp);
    const exists = fs.existsSync(fp);
    const header = exists ? fs.readFileSync(fp).slice(0, 5).toString() : '';
    check('PDF договора создан на диске (%PDF)', exists && header === '%PDF-', { exists, header });
  }
  const tenantTicket = await prisma.supportTicket.findFirst({ where: { userId: tenant.id, message: { contains: 'договор аренды' } } });
  check('Арендатор уведомлён в ТП', !!tenantTicket && tenantTicket.message.includes('ул. Арендная, 27'), tenantTicket?.message);

  // Бонусы с комиссии 5000: 10% / 5% / 5% по цепочке арендодателя
  const w1 = await prisma.wallet.findUnique({ where: { userId: ref1.id } });
  const w2 = await prisma.wallet.findUnique({ where: { userId: ref2.id } });
  const w3 = await prisma.wallet.findUnique({ where: { userId: ref3.id } });
  check('Бонус прямому рефереру 10% = 500', w1?.balance === 500, w1?.balance);
  check('Бонус рефереру 2 уровня 5% = 250', w2?.balance === 250, w2?.balance);
  check('Бонус рефереру 3 уровня 5% = 250', w3?.balance === 250, w3?.balance);
  const bonusTx = await prisma.transaction.count({ where: { type: 'RENTAL_COMMISSION_BONUS', referenceId: { startsWith: `rental_lease_${leaseId}` } } });
  check('Транзакции бонусов созданы (3 шт.)', bonusTx === 3, bonusTx);

  const leaseClosed = await api('POST', `/api/rentals/${smartAptId}/lease`, { token: smart.token, body: { tenantPhone: P.guest, startDate: new Date().toISOString() } });
  check('Договор по закрытому объявлению → 400', leaseClosed.status === 400, leaseClosed.data);

  // --- Двусторонние отзывы ---
  const reviewTenant = await api('POST', `/api/rentals/leases/${leaseId}/review`, { token: tenant.token, body: { rating: 5, comment: 'Отличный арендодатель' } });
  check('Арендатор оставляет отзыв арендодателю', reviewTenant.status === 200, reviewTenant.data);
  const reviewDup = await api('POST', `/api/rentals/leases/${leaseId}/review`, { token: tenant.token, body: { rating: 4 } });
  check('Повторный отзыв по сделке → 400', reviewDup.status === 400, reviewDup.data);
  const reviewLandlord = await api('POST', `/api/rentals/leases/${leaseId}/review`, { token: smart.token, body: { rating: 4, comment: 'Аккуратный арендатор' } });
  check('Арендодатель оставляет отзыв арендатору (двусторонний)', reviewLandlord.status === 200, reviewLandlord.data);
  const reviewStranger = await api('POST', `/api/rentals/leases/${leaseId}/review`, { token: stranger.token, body: { rating: 5 } });
  check('Отзыв не-участника → 403', reviewStranger.status === 403, reviewStranger.data);
  const reviewBad = await api('POST', `/api/rentals/leases/${leaseId}/review`, { token: tenant.token, body: { rating: 6 } });
  check('Оценка вне 1–5 → 400', reviewBad.status === 400, reviewBad.data);
  const tenantRating = await prisma.rentalReview.aggregate({ where: { targetId: tenant.id }, _avg: { rating: true } });
  check('Рейтинг арендатора пересчитан (4.0)', tenantRating._avg.rating === 4, tenantRating._avg.rating);

  // --- GET /my ---
  const myTenant = await api('GET', '/api/rentals/my', { token: tenant.token });
  const myLease = (myTenant.data?.leasesAsTenant || []).find((l: any) => l.id === leaseId);
  check('«Мои аренды»: сделка арендатора с договором и canReview=false', !!myLease && !!myLease.contractUrl && myLease.canReview === false, myLease);
  const myLandlord = await api('GET', '/api/rentals/my', { token: smart.token });
  check('«Мои объявления»: список автора + сделка как арендодателя', (myLandlord.data?.listings || []).length >= 3 && (myLandlord.data?.leasesAsLandlord || []).some((l: any) => l.id === leaseId), { listings: myLandlord.data?.listings?.length });
  check('Статистика профиля в /my (27_2)', myLandlord.data?.stats?.listingsCount >= 3 && myLandlord.data.stats.leasesCount >= 1 && myLandlord.data.stats.reviewsReceivedCount >= 1, myLandlord.data?.stats);

  // --- Ачивки модуля (27_2.docx, sync) ---
  const achSmart = await api('GET', '/api/rentals/achievements', { token: smart.token });
  const achList = achSmart.data?.achievements || [];
  check('Ачивки: 4 штуки в модуле rentals', achList.length === 4, achList.map((a: any) => a.code));
  check('Ачивки арендодателя: FIRST_LISTING, FIRST_LEASE, FIRST_REVIEW, LANDLORD_3 открыты (sync)',
    ['FIRST_LISTING', 'FIRST_LEASE', 'FIRST_REVIEW', 'LANDLORD_3'].every((c) => achList.find((a: any) => a.code === c)?.unlocked), achList);
  const achTenant = await api('GET', '/api/rentals/achievements', { token: tenant.token });
  const tenantAch = achTenant.data?.achievements || [];
  check('Ачивки арендатора: FIRST_LEASE и FIRST_REVIEW открыты, FIRST_LISTING закрыта',
    tenantAch.find((a: any) => a.code === 'FIRST_LEASE')?.unlocked && tenantAch.find((a: any) => a.code === 'FIRST_REVIEW')?.unlocked && !tenantAch.find((a: any) => a.code === 'FIRST_LISTING')?.unlocked, tenantAch);

  // --- Перенос счётчиков из Домового ---
  const oldApt = await prisma.apartment.create({ data: { userId: tenant.id, cityId: city.id, comment: 'Старая квартира', billingDay: 20 } });
  const oldMeter1 = await prisma.meter.create({ data: { userId: tenant.id, apartmentId: oldApt.id, type: 'HWS', comment: 'ХВС', serialNumber: 'R27-0001', initialReading: 0 } });
  const oldMeter2 = await prisma.meter.create({ data: { userId: tenant.id, apartmentId: oldApt.id, type: 'ELECTRICITY', comment: 'Электро', serialNumber: 'R27-0002', initialReading: 0 } });
  await prisma.meterReading.create({ data: { meterId: oldMeter1.id, periodKey: '2026-11', prevT1: 0, t1: 42 } });

  const migrateBad = await api('POST', '/api/rentals/meters/migrate', { token: tenant.token, body: { newApartmentComment: 'Новая', meters: [{ serialNumber: 'НЕТ-ТАКОГО', initialReading: 0 }] } });
  check('Перенос: чужой/несуществующий серийник → 400', migrateBad.status === 400, migrateBad.data);

  const migrate = await api('POST', '/api/rentals/meters/migrate', {
    token: tenant.token,
    body: { newApartmentComment: 'Новая квартира (аренда)', billingDay: 15, meters: [{ serialNumber: 'R27-0001', initialReading: 100 }, { serialNumber: 'R27-0002', initialReading: 500 }] },
  });
  const newAptId = migrate.data?.apartmentId;
  check('Перенос счётчиков выполнен', migrate.status === 200 && !!newAptId && migrate.data?.migratedCount === 2, migrate.data);
  const newApt = await prisma.apartment.findUnique({ where: { id: newAptId }, include: { meters: true } });
  check('Новая квартира: billingDay и 2 счётчика с начальными показаниями', newApt?.billingDay === 15 && newApt.meters.length === 2 && newApt.meters.find((m) => m.serialNumber === 'R27-0001')?.initialReading === 100, newApt);
  const oldAptAfter = await prisma.apartment.findUnique({ where: { id: oldApt.id } });
  const oldMeterAfter = await prisma.meter.findUnique({ where: { id: oldMeter1.id } });
  check('Старая квартира и счётчики в архиве (isActive=false)', oldAptAfter?.isActive === false && oldMeterAfter?.isActive === false, { apt: oldAptAfter?.isActive, meter: oldMeterAfter?.isActive });
  const historyKept = await prisma.meterReading.count({ where: { meterId: oldMeter1.id } });
  check('История показаний сохранена', historyKept === 1, historyKept);

  // --- Баны ---
  const banShort = await api('POST', `/api/admin/rentals/users/${bannedUser.id}/ban`, { token: admin.token, body: { reason: 'abc' } });
  check('Бан: короткая причина → 400', banShort.status === 400, banShort.data);
  await api('POST', '/api/rentals', { token: bannedUser.token, body: { ...baseListing, title: 'Объявление до бана' } });
  const ban = await api('POST', `/api/admin/rentals/users/${bannedUser.id}/ban`, { token: admin.token, body: { reason: 'Нарушение правил модуля' } });
  check('Админ банит пользователя в модуле', ban.status === 200, ban.data);
  const bannedListing = await prisma.rentalListing.findFirst({ where: { authorId: bannedUser.id } });
  check('Активные объявления забаненного → banned', bannedListing?.status === 'banned', bannedListing?.status);
  const bannedCreate = await api('POST', '/api/rentals', { token: bannedUser.token, body: { ...baseListing, title: 'После бана' } });
  check('Забаненный не создаёт объявления → 403 RENTAL_BANNED', bannedCreate.status === 403 && bannedCreate.data?.code === 'RENTAL_BANNED', bannedCreate.data);
  const bansList = await api('GET', '/api/admin/rentals/bans', { token: admin.token });
  check('Админка: список банов с телефоном и причиной', (bansList.data?.bans || []).some((b: any) => b.userId === bannedUser.id && b.phone === P.banned), bansList.data);
  const banForbidden = await api('POST', `/api/admin/rentals/users/${stranger.id}/ban`, { token: stranger.token, body: { reason: 'попытка взлома' } });
  check('Бан не-админом → 403', banForbidden.status === 403, banForbidden.data);
  const unban = await api('DELETE', `/api/admin/rentals/users/${bannedUser.id}/ban`, { token: admin.token });
  check('Разбан работает', unban.status === 200, unban.data);
  const afterUnban = await api('POST', '/api/rentals', { token: bannedUser.token, body: { ...baseListing, title: 'После разбана' } });
  check('После разбана создание снова доступно', afterUnban.status === 200, afterUnban.data);

  // --- Бэкапы модуля ---
  const exportRes = await api('GET', '/api/admin/export/rentals', { token: admin.token });
  check('Экспорт: все 5 коллекций модуля', exportRes.status === 200 && ['rentalListings', 'leaseAgreements', 'rentalReviews', 'rentalBans', 'rentalFavorites'].every((k) => Array.isArray(exportRes.data?.[k])), Object.keys(exportRes.data || {}));
  await prisma.rentalListing.update({ where: { id: freeListingId }, data: { title: 'ИСПОРЧЕНО' } });
  const importRes = await api('POST', '/api/admin/import/rentals', { token: admin.token, body: exportRes.data });
  const restored = await prisma.rentalListing.findUnique({ where: { id: freeListingId } });
  check('Импорт восстанавливает объявления', importRes.status === 200 && restored?.title === 'Квартира ФРИ-автора', { msg: importRes.data?.message, title: restored?.title });
  const oldFormat = { rentalListings: exportRes.data.rentalListings };
  const compat = await api('POST', '/api/admin/import/rentals', { token: admin.token, body: oldFormat });
  check('Совместимость: импорт без необязательных коллекций', compat.status === 200, compat.data);

  await cleanup();
  await prisma.$disconnect();
  console.log(`\n=== Итог: ${passed} OK, ${failed} FAIL ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error('❌ Тест не выполнен:', e);
  await cleanup().catch(() => {});
  await prisma.$disconnect();
  process.exit(1);
});