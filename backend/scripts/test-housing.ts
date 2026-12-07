// Приёмочные тесты Спринта 1 «Обслуживание жилья» (7.docx, раздел 6).
// Запуск: npx tsx scripts/test-housing.ts (backend должен работать на :3000).
// Тест очищает таблицы модуля в локальной dev.db перед прогоном.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { autoCloseHousingRequests, cleanupHousingPhotos } from '../src/cron/housingCron';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const UPLOAD_DIR = path.join(__dirname, '../uploads/housing-service');
const TEST_PHONE = '+79000000001';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) { passed++; console.log(`  OK   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra) : ''); }
}

async function api(method: string, url: string, opts: { token?: string; body?: any; form?: FormData } = {}) {
  const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let payload: any;
  if (opts.form) payload = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(opts.body); }
  const res = await fetch(BASE + url, { method, headers, body: payload });
  const data = await res.json().catch(() => null);
  return { status: res.status, data: data as any };
}

async function cleanup() {
  await prisma.housingMasterCategory.deleteMany({});
  await prisma.housingServiceResponse.deleteMany({});
  await prisma.housingServicePhoto.deleteMany({});
  await prisma.housingServiceDispute.deleteMany({});
  await prisma.housingServiceRequest.deleteMany({});
  await prisma.housingMasterProfile.deleteMany({});
  await prisma.housingMasterApplication.deleteMany({});
  await prisma.user.deleteMany({ where: { phone: TEST_PHONE } });
  await prisma.city.deleteMany({ where: { name: 'Тест-город' } });
  await prisma.housingServiceCategory.deleteMany({ where: { name: 'Тест-категория' } });
}

async function main() {
  console.log('=== Спринт 1 «Обслуживание жилья»: приёмочные тесты ===');
  await cleanup();

  // 1. Города и категории (публичные)
  const cities = await api('GET', '/api/cities');
  const kazan = cities.data?.cities?.find((c: any) => c.name === 'Казань');
  check('GET /api/cities возвращает Казань', cities.status === 200 && !!kazan, cities);

  const cats = await api('GET', '/api/housing-service/categories');
  check('GET /categories возвращает 5 категорий', cats.status === 200 && cats.data?.categories?.length === 5, cats);
  const catPlumbing = cats.data.categories.find((c: any) => c.name === 'Сантехника');
  const catElectric = cats.data.categories.find((c: any) => c.name === 'Электрика');

  // 2. Вход: A — тестовый SUPER_ADMIN, B — будущий мастер, C — admin (для спора)
  const loginA = await api('POST', '/api/auth/login', { body: { phone: '+79274204313', password: '1234' } });
  check('Вход тестового пользователя', loginA.status === 200 && !!loginA.data?.token, loginA);
  const tokenA = loginA.data?.token;

  const hash = await bcrypt.hash('1234', 10);
  const userB = await prisma.user.create({ data: { phone: TEST_PHONE, passwordHash: hash } });
  const loginB = await api('POST', '/api/auth/login', { body: { phone: TEST_PHONE, password: '1234' } });
  const tokenB = loginB.data?.token;
  const loginC = await api('POST', '/api/auth/login', { body: { phone: '+79503278027', password: '1234' } });
  const tokenC = loginC.data?.token;
  const userC = loginC.data?.user;

  // 3. Загрузка фото
  const jpegBytes = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
  const form = new FormData();
  form.append('photo', new Blob([jpegBytes], { type: 'image/jpeg' }), 'test.jpg');
  const up = await api('POST', '/api/housing-service/upload', { token: tokenA, form });
  check('POST /upload возвращает filename', up.status === 200 && !!up.data?.filename, up);
  const photoFile = path.join(UPLOAD_DIR, up.data?.filename ?? 'missing');
  check('Файл фото сохранён в uploads/housing-service', fs.existsSync(photoFile));

  // 4. Создание заявок и лимиты юзера
  const mkReq = (token: string, priority = 'normal', photos: string[] = []) =>
    api('POST', '/api/housing-service/requests', { token, body: { cityId: kazan.id, categoryId: catPlumbing.id, address: 'ул. Тестовая, д. 1, кв. 1', description: 'Течёт кран на кухне', priority, budget: 1500, photos } });

  const r1 = await mkReq(tokenA, 'normal', [up.data.filename]);
  check('Заявка 1 создана (status created)', r1.status === 200 && r1.data?.request?.status === 'created', r1);
  const req1 = r1.data?.request;
  const r2 = await mkReq(tokenA);
  check('Заявка 2 создана (лимит 2/день не превышен)', r2.status === 200, r2);
  const r3 = await mkReq(tokenA);
  check('Заявка 3 отклонена — лимит 2/день', r3.status === 429, r3);

  const u1 = await mkReq(tokenB, 'urgent');
  check('B: срочная заявка создана', u1.status === 200, u1);
  const u2 = await mkReq(tokenB, 'critical');
  check('B: критичная отклонена — лимит срочно+критично 1/день', u2.status === 429, u2);

  // 5. Верификация мастера
  const apply = await api('POST', '/api/housing-service/master/apply', { token: tokenB, body: { cityId: kazan.id, categoryIds: [catPlumbing.id, catElectric.id], ratePerHour: 1000, experience: 'Опыт 5 лет' } });
  check('POST /master/apply — заявка pending', apply.status === 200 && apply.data?.application?.status === 'pending', apply);
  const appId = apply.data?.application?.id;
  const appStatus = await api('GET', '/api/housing-service/master/application-status', { token: tokenB });
  check('GET /master/application-status — pending', appStatus.status === 200 && appStatus.data?.application?.status === 'pending', appStatus);
  const beforeProfile = await api('GET', '/api/housing-service/master/profile', { token: tokenB });
  check('Мастерские endpoints закрыты для не-мастера (403)', beforeProfile.status === 403, beforeProfile);

  const apps = await api('GET', '/api/admin/housing-service/applications', { token: tokenA });
  check('Админ видит заявки на верификацию', apps.status === 200 && apps.data?.applications?.some((a: any) => a.id === appId), apps);
  const approve = await api('POST', `/api/admin/housing-service/applications/${appId}/approve`, { token: tokenA });
  check('Админ одобряет заявку', approve.status === 200, approve);
  const profileB = await prisma.housingMasterProfile.findUnique({ where: { userId: userB.id }, include: { categories: true } });
  const roleB = await prisma.user.findUnique({ where: { id: userB.id } });
  check('HousingMasterProfile создан (approved, 2 категории)', !!profileB && profileB.status === 'approved' && profileB.categories.length === 2, profileB);
  check('Роль housing_master назначена', roleB?.role === 'housing_master', roleB);

  // 5b. Отклонение заявки на верификацию (пользователь C)
  const applyC = await api('POST', '/api/housing-service/master/apply', { token: tokenC, body: { cityId: kazan.id, categoryIds: [catPlumbing.id], ratePerHour: 800, experience: 'Опыт 1 год' } });
  check('C: заявка на верификацию создана', applyC.status === 200 && applyC.data?.application?.status === 'pending', applyC);
  const appIdC = applyC.data?.application?.id;
  const rejectShort = await api('POST', `/api/admin/housing-service/applications/${appIdC}/reject`, { token: tokenA, body: { reason: 'мало' } });
  check('Отклонение с причиной <5 символов отклонено (400)', rejectShort.status === 400, rejectShort);
  const rejectC = await api('POST', `/api/admin/housing-service/applications/${appIdC}/reject`, { token: tokenA, body: { reason: 'Недостаточно опыта для верификации' } });
  check('Админ отклоняет заявку C', rejectC.status === 200, rejectC);
  const appCAfter = await prisma.housingMasterApplication.findUnique({ where: { id: appIdC } });
  check('Заявка C → rejected с причиной', appCAfter?.status === 'rejected' && !!appCAfter?.rejectReason, appCAfter);
  const profileC = await prisma.housingMasterProfile.findUnique({ where: { userId: userC.id } });
  const roleC = await prisma.user.findUnique({ where: { id: userC.id } });
  check('Профиль C не создан, роль не изменена', !profileC && roleC?.role === 'admin', { profileC, role: roleC?.role });

  // 6. Мастер: заявки в городе и отклики
  const masterReqs = await api('GET', '/api/housing-service/master/requests', { token: tokenB });
  check('GET /master/requests — заявки в Казани', masterReqs.status === 200 && masterReqs.data?.requests?.some((r: any) => r.id === req1.id), masterReqs);
  const resp1 = await api('POST', `/api/housing-service/master/requests/${req1.id}/respond`, { token: tokenB, body: { message: 'Готов приехать сегодня' } });
  check('POST respond — отклик создан', resp1.status === 200, resp1);
  const req1After = await prisma.housingServiceRequest.findUnique({ where: { id: req1.id } });
  check('Статус заявки → has_responses', req1After?.status === 'has_responses', req1After);
  const respDup = await api('POST', `/api/housing-service/master/requests/${req1.id}/respond`, { token: tokenB });
  check('Повторный отклик отклонён', respDup.status === 400, respDup);
  const respOwn = await api('POST', `/api/housing-service/master/requests/${u1.data?.request?.id}/respond`, { token: tokenB });
  check('Отклик на свою заявку отклонён', respOwn.status === 400, respOwn);

  const extraIds: number[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await prisma.housingServiceRequest.create({ data: { userId: userC.id, cityId: kazan.id, categoryId: catPlumbing.id, address: `ул. Тестовая, д. ${i + 2}`, description: 'Тестовая заявка для лимита откликов' } });
    extraIds.push(r.id);
  }
  for (let i = 0; i < 4; i++) {
    const rr = await api('POST', `/api/housing-service/master/requests/${extraIds[i]}/respond`, { token: tokenB });
    if (rr.status !== 200) check(`Отклик ${i + 2}/5 создан`, false, rr);
  }
  check('У B ровно 5 откликов за день', (await prisma.housingServiceResponse.count({ where: { masterId: userB.id } })) === 5);
  const resp6 = await api('POST', `/api/housing-service/master/requests/${extraIds[4]}/respond`, { token: tokenB });
  check('6-й отклик отклонён — лимит 5/день', resp6.status === 429, resp6);

  // 7. Детали заявки, принятие отклика, завершение
  const details = await api('GET', `/api/housing-service/requests/${req1.id}`, { token: tokenA });
  check('GET /requests/:id — детали + отклики', details.status === 200 && details.data?.request?.responses?.length === 1, details);
  const detailsForeign = await api('GET', `/api/housing-service/requests/${req1.id}`, { token: tokenB });
  check('Детали чужой заявки закрыты (403)', detailsForeign.status === 403, detailsForeign);
  const accept = await api('POST', `/api/housing-service/requests/${req1.id}/accept-response`, { token: tokenA, body: { masterId: userB.id } });
  check('POST accept-response — accepted', accept.status === 200 && accept.data?.request?.status === 'accepted' && accept.data?.request?.acceptedMasterId === userB.id, accept);

  // 8. Автозакрытие (cron): accepted + updatedAt 8 дней назад → completed
  // Prisma хранит DateTime в SQLite как INTEGER-миллисекунды, поэтому пишем ms, а не ISO-строку.
  const past = Date.now() - 8 * 86400000;
  await prisma.$executeRawUnsafe('UPDATE HousingServiceRequest SET updatedAt = ? WHERE id = ?', past, req1.id);
  const closed = await autoCloseHousingRequests();
  const req1Closed = await prisma.housingServiceRequest.findUnique({ where: { id: req1.id } });
  check('Cron автозакрытия: accepted + 8 дней → completed', closed >= 1 && req1Closed?.status === 'completed', req1Closed);
  const complete2 = await api('POST', `/api/housing-service/requests/${r2.data?.request?.id}/complete`, { token: tokenA });
  check('POST /complete — completed', complete2.status === 200 && complete2.data?.request?.status === 'completed', complete2);

  // 9. Спор: жалоба юзера → модерация админом
  const disputeReqId = extraIds[0];
  const acceptC = await api('POST', `/api/housing-service/requests/${disputeReqId}/accept-response`, { token: tokenC, body: { masterId: userB.id } });
  check('C принимает мастера', acceptC.status === 200, acceptC);
  const reject = await api('POST', `/api/housing-service/requests/${disputeReqId}/reject-master`, { token: tokenC, body: { reason: 'Мастер не выполнил работу' } });
  check('POST reject-master — спор создан (open)', reject.status === 200 && reject.data?.dispute?.status === 'open', reject);
  const disputeId = reject.data?.dispute?.id;
  const disputes = await api('GET', '/api/admin/housing-service/disputes', { token: tokenA });
  check('Админ видит споры', disputes.status === 200 && disputes.data?.disputes?.some((d: any) => d.id === disputeId), disputes);
  const resolve = await api('POST', `/api/admin/housing-service/disputes/${disputeId}/resolve`, { token: tokenA, body: { resolution: 'Жалоба подтверждена, заявка отменена', requestStatus: 'cancelled' } });
  check('Админ решает спор', resolve.status === 200, resolve);
  const reqCancelled = await prisma.housingServiceRequest.findUnique({ where: { id: disputeReqId } });
  check('Заявка → cancelled после спора', reqCancelled?.status === 'cancelled', reqCancelled);

  // 10. Редактирование профиля мастера: 12ч + повторная модерация
  const edit1 = await api('PUT', '/api/housing-service/master/profile', { token: tokenB, body: { ratePerHour: 1200 } });
  check('PUT /master/profile — обновлён', edit1.status === 200, edit1);
  const profileAfter = await prisma.housingMasterProfile.findUnique({ where: { userId: userB.id } });
  check('После редактирования статус → pending', profileAfter?.status === 'pending', profileAfter);
  const edit2 = await api('PUT', '/api/housing-service/master/profile', { token: tokenB, body: { ratePerHour: 1300 } });
  check('Повторное редактирование раньше 12ч отклонено (429)', edit2.status === 429, edit2);

  // 11. Админ: города и категории (soft delete)
  const newCity = await api('POST', '/api/admin/cities', { token: tokenA, body: { name: 'Тест-город' } });
  check('Админ добавляет город', newCity.status === 200 && !!newCity.data?.city?.id, newCity);
  const delCity = await api('DELETE', `/api/admin/cities/${newCity.data?.city?.id}`, { token: tokenA });
  const citiesAfter = await api('GET', '/api/cities');
  check('Город soft-deleted и скрыт из списка', delCity.status === 200 && !citiesAfter.data?.cities?.some((c: any) => c.id === newCity.data?.city?.id), citiesAfter);
  const newCat = await api('POST', '/api/admin/housing-service/categories', { token: tokenA, body: { name: 'Тест-категория' } });
  check('Админ добавляет категорию', newCat.status === 200, newCat);
  const delCat = await api('DELETE', `/api/admin/housing-service/categories/${newCat.data?.category?.id}`, { token: tokenA });
  const catsAfter = await api('GET', '/api/housing-service/categories');
  check('Категория soft-deleted и скрыта из списка', delCat.status === 200 && !catsAfter.data?.categories?.some((c: any) => c.id === newCat.data?.category?.id), catsAfter);

  // 12. Очистка фото (cron): фото завершённой заявки старше 7 дней
  await prisma.$executeRawUnsafe('UPDATE HousingServicePhoto SET createdAt = ? WHERE requestId = ?', past, req1.id);
  const removed = await cleanupHousingPhotos();
  check('Cron удаляет фото завершённых заявок старше 7 дней', removed >= 1 && !fs.existsSync(photoFile), removed);
  const photoRows = await prisma.housingServicePhoto.count({ where: { requestId: req1.id } });
  check('Записи фото удалены из БД', photoRows === 0, photoRows);

  // 13. Права доступа
  const noToken = await api('GET', '/api/housing-service/requests');
  check('Без токена — 401', noToken.status === 401, noToken);
  const masterAdmin = await api('GET', '/api/admin/housing-service/applications', { token: tokenB });
  check('Мастер без прав админа — 403', masterAdmin.status === 403, masterAdmin);

  console.log(`\nИтог: ${passed} passed, ${failed} failed`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
