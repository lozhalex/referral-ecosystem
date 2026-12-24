// Приёмочные тесты 24.docx: модуль «Сбор показаний для дома».
// Запуск: npx tsx scripts/test-houses.ts (backend на :3000).
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as XLSX from 'xlsx';

for (const line of fs.readFileSync(path.join(__dirname, '../.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';

const P = {
  rep: '+79000000090',
  resident1: '+79000000091',
  resident2: '+79000000092',
  rep2: '+79000000093',
  stranger: '+79000000094',
  admin: '+79000000095',
  dupResident: '+79000000096',
};
const ALL = Object.values(P);
const CITY_1 = 'ТестГородДом24А';
const CITY_2 = 'ТестГородДом24Б';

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

async function mkUser(phone: string, opts: { role?: string } = {}) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({ data: { phone, passwordHash: hash, role: opts.role || 'user' } });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

const currentPeriodKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const houses = await prisma.house.findMany({
    where: { representatives: { some: { userId: { in: ids } } } },
    select: { id: true },
  });
  const houseIds = houses.map((h) => h.id);
  await prisma.houseApartmentLink.deleteMany({ where: { houseId: { in: houseIds } } });
  await prisma.houseRepresentative.deleteMany({ where: { userId: { in: ids } } });
  await prisma.house.deleteMany({ where: { id: { in: houseIds } } });
  const meters = await prisma.meter.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  const meterIds = meters.map((m) => m.id);
  await prisma.meterChangeRequest.deleteMany({ where: { readingId: { in: (await prisma.meterReading.findMany({ where: { meterId: { in: meterIds } }, select: { id: true } })).map((r) => r.id) } } });
  await prisma.meterReading.deleteMany({ where: { meterId: { in: meterIds } } });
  await prisma.meter.deleteMany({ where: { userId: { in: ids } } });
  await prisma.apartment.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.pushSubscription.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.city.deleteMany({ where: { name: { in: [CITY_1, CITY_2] } } });
}

async function main() {
  console.log('=== Домовой 24.docx: сбор показаний для дома ===');
  await cleanup();

  const city1 = await prisma.city.create({ data: { name: CITY_1 } });
  const city2 = await prisma.city.create({ data: { name: CITY_2 } });
  const rep = await mkUser(P.rep);
  const resident1 = await mkUser(P.resident1);
  const resident2 = await mkUser(P.resident2);
  const rep2 = await mkUser(P.rep2);
  const stranger = await mkUser(P.stranger);
  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });
  const dupResident = await mkUser(P.dupResident);
  const period = currentPeriodKey();

  // --- 25.docx: счётчики pending-заявок для бейджей админки ---
  const countsBaseline = await api('GET', '/api/admin/pending-counts', { token: admin.token });
  const bc = countsBaseline.data?.counts;
  check('Счётчики: эндпоинт отдаёт все 5 счётчиков числами',
    countsBaseline.status === 200 && ['houses', 'tutors', 'projects', 'housingMasters', 'supportTickets'].every((k) => typeof bc?.[k] === 'number'), bc);
  const countsForbidden = await api('GET', '/api/admin/pending-counts', { token: stranger.token });
  check('Счётчики: не-админ → 403', countsForbidden.status === 403, countsForbidden.data);
  const countsNoAuth = await api('GET', '/api/admin/pending-counts');
  check('Счётчики: без токена → 401', countsNoAuth.status === 401, countsNoAuth.data);

  const ticket = await prisma.supportTicket.create({ data: { userId: resident1.id, subject: 'tech', message: 'тест счётчика', status: 'new' } });
  const countsTicket = await api('GET', '/api/admin/pending-counts', { token: admin.token });
  check('Счётчики: тикет со статусом new учтён в supportTickets', countsTicket.data?.counts?.supportTickets === bc.supportTickets + 1, countsTicket.data?.counts);
  await prisma.supportTicket.delete({ where: { id: ticket.id } });

  // --- Создание дома (заявка) ---
  const create = await api('POST', '/api/houses', {
    token: rep.token,
    body: { address: 'ул. Фрунзе, 15', cityId: city1.id, managementCompany: 'ТСЖ Ромашка', apartmentNumbers: '42, 43, 44, 45' },
  });
  check('Создание: дом создан (pending), номера через запятую распарсены', create.status === 200 && !!create.data?.houseId, create.data);
  const houseId = create.data?.houseId;
  const houseRow = await prisma.house.findUnique({ where: { id: houseId } });
  check('Создание: статус дома pending', houseRow?.status === 'pending', houseRow);
  check('Создание: список квартир сохранён', houseRow?.apartmentNumbers === JSON.stringify(['42', '43', '44', '45']), houseRow?.apartmentNumbers);
  const repRow = await prisma.houseRepresentative.findFirst({ where: { userId: rep.id, houseId } });
  check('Создание: представитель создан (pending)', repRow?.status === 'pending', repRow);

  const countsAfterCreate = await api('GET', '/api/admin/pending-counts', { token: admin.token });
  check('Счётчики: pending-дом увеличил houses на 1 (бейдж в админке)', countsAfterCreate.data?.counts?.houses === bc.houses + 1, countsAfterCreate.data?.counts);

  const createDup = await api('POST', '/api/houses', { token: rep.token, body: { address: 'ул. Другая, 1', cityId: city1.id, apartmentNumbers: ['1'] } });
  check('Создание: повторная pending-заявка → 400', createDup.status === 400, createDup.data);

  const roleBefore = await api('GET', '/api/houses/my-role', { token: rep.token });
  check('Роль: до одобрения isRepresentative=false + заявка pending', roleBefore.data?.isRepresentative === false && roleBefore.data?.application?.status === 'pending', roleBefore.data);

  const readingsForbidden = await api('GET', `/api/houses/${houseId}/readings`, { token: stranger.token });
  check('Приватность: чужой пользователь не видит показания дома → 403', readingsForbidden.status === 403, readingsForbidden.data);

  // --- Админка: список и одобрение ---
  const adminList = await api('GET', '/api/admin/houses', { token: admin.token });
  const listed = (adminList.data?.houses || []).find((h: any) => h.id === houseId);
  check('Админка: заявка в списке с телефоном заявителя и городом', listed?.applicantPhone === P.rep && listed?.city === CITY_1, listed);
  const adminForbidden = await api('GET', '/api/admin/houses', { token: stranger.token });
  check('Админка: не-админ → 403', adminForbidden.status === 403, adminForbidden.data);

  const approve = await api('POST', `/api/admin/houses/${houseId}/approve`, { token: admin.token });
  check('Админка: одобрение заявки', approve.status === 200, approve.data);
  const approveAgain = await api('POST', `/api/admin/houses/${houseId}/approve`, { token: admin.token });
  check('Админка: повторное одобрение → 400', approveAgain.status === 400, approveAgain.data);

  const countsAfterApprove = await api('GET', '/api/admin/pending-counts', { token: admin.token });
  check('Счётчики: после одобрения houses вернулся к базовому (бейдж исчезает)', countsAfterApprove.data?.counts?.houses === bc.houses, countsAfterApprove.data?.counts);

  const roleAfter = await api('GET', '/api/houses/my-role', { token: rep.token });
  check('Роль: после одобрения isRepresentative=true + данные дома', roleAfter.data?.isRepresentative === true && roleAfter.data?.house?.address === 'ул. Фрунзе, 15', roleAfter.data);

  const createSecond = await api('POST', '/api/houses', { token: rep.token, body: { address: 'ул. Вторая, 2', cityId: city1.id, apartmentNumbers: ['1'] } });
  check('Лимит: представитель не может создать второй дом → 400', createSecond.status === 400, createSecond.data);

  // Второй дом другого представителя (для проверки привязки к чужому дому)
  const create2 = await api('POST', '/api/houses', { token: rep2.token, body: { address: 'ул. Соседняя, 3', cityId: city1.id, apartmentNumbers: ['1', '2'] } });
  await api('POST', `/api/admin/houses/${create2.data?.houseId}/approve`, { token: admin.token });
  const house2Id = create2.data?.houseId;

  // --- Счётчики жильцов + уникальность серийника в городе ---
  const apt1 = await prisma.apartment.create({ data: { userId: resident1.id, cityId: city1.id, comment: 'Кв 42' } });
  const apt2 = await prisma.apartment.create({ data: { userId: resident2.id, cityId: city1.id, comment: 'Кв 43' } });
  const aptDupSame = await prisma.apartment.create({ data: { userId: dupResident.id, cityId: city1.id, comment: 'Кв дубль' } });
  const aptDupOther = await prisma.apartment.create({ data: { userId: dupResident.id, cityId: city2.id, comment: 'Кв другой город' } });

  const mkMeter = async (token: string, apartmentId: number, type: string, serialNumber: string) =>
    api('POST', '/api/meters', { token, body: { apartmentId, type, comment: type, serialNumber, initialReading: 0 } });

  const m1 = await mkMeter(resident1.token, apt1.id, 'HWS', 'H24-0001');
  const m2 = await mkMeter(resident1.token, apt1.id, 'GWS', 'H24-0002');
  const m3 = await mkMeter(resident1.token, apt1.id, 'ELECTRICITY', 'H24-0003');
  check('Счётчики: три счётчика жильца созданы', m1.status === 200 && m2.status === 200 && m3.status === 200, [m1.data, m2.data, m3.data]);

  const dupSameCity = await mkMeter(dupResident.token, aptDupSame.id, 'HWS', 'H24-0001');
  check('Уникальность: дубль серийника в том же городе → 400', dupSameCity.status === 400 && dupSameCity.data?.code === 'SERIAL_NOT_UNIQUE', dupSameCity.data);
  const dupOtherCity = await mkMeter(dupResident.token, aptDupOther.id, 'HWS', 'H24-0001');
  check('Уникальность: тот же серийник в другом городе разрешён', dupOtherCity.status === 200, dupOtherCity.data);

  const m4 = await mkMeter(resident2.token, apt2.id, 'ELECTRICITY', 'H24-0004');
  check('Счётчики: счётчик второго жильца создан', m4.status === 200, m4.data);

  // --- Привязка счётчиков ---
  const link = async (token: string, hid: number, apartmentNumber: string, meterSerialNumber: string, accountNumber?: string) =>
    api('POST', `/api/houses/${hid}/link-meter`, { token, body: { apartmentNumber, meterSerialNumber, accountNumber } });

  const l1 = await link(rep.token, houseId, '42', 'H24-0001', '1234567890');
  check('Привязка: ХВС кв.42 привязан с лицевым счётом', l1.status === 200, l1.data);
  await link(rep.token, houseId, '42', 'H24-0002');
  await link(rep.token, houseId, '42', 'H24-0003');
  const l4 = await link(rep.token, houseId, '43', 'H24-0004');
  check('Привязка: электро кв.43 привязан', l4.status === 200, l4.data);

  const linkUnknown = await link(rep.token, houseId, '42', 'НЕТ-ТАКОГО');
  check('Привязка: неизвестный серийник → 404', linkUnknown.status === 404, linkUnknown.data);
  const linkBadApt = await link(rep.token, houseId, '99', 'H24-0002');
  check('Привязка: незаявленная квартира → 400', linkBadApt.status === 400, linkBadApt.data);
  const linkDup = await link(rep.token, houseId, '44', 'H24-0001');
  check('Привязка: повторная привязка того же счётчика → 400', linkDup.status === 400, linkDup.data);
  const linkOtherHouse = await link(rep2.token, house2Id, '1', 'H24-0001');
  check('Привязка: счётчик уже привязан к другому дому → 400', linkOtherHouse.status === 400 && /другому дому/.test(linkOtherHouse.data?.message || ''), linkOtherHouse.data);
  const linkStranger = await link(stranger.token, houseId, '42', 'H24-0002');
  check('Привязка: не представитель → 403', linkStranger.status === 403, linkStranger.data);

  // Неоднозначный серийник в городе дома (создан в обход API) → привязка запрещена
  await prisma.meter.create({ data: { userId: resident2.id, apartmentId: apt2.id, type: 'HWS', comment: 'dup', serialNumber: 'H24-DUP', initialReading: 0 } });
  await prisma.meter.create({ data: { userId: resident2.id, apartmentId: apt2.id, type: 'HWS', comment: 'dup', serialNumber: 'H24-DUP', initialReading: 0 } });
  const linkAmbiguous = await link(rep.token, houseId, '44', 'H24-DUP');
  check('Привязка: неуникальный серийник в городе → 400', linkAmbiguous.status === 400 && /не уникален/.test(linkAmbiguous.data?.message || ''), linkAmbiguous.data);
  await prisma.meter.deleteMany({ where: { serialNumber: 'H24-DUP' } });

  // --- Показания жильца → видны представителю ---
  const submit = async (meterId: number, t1: number) =>
    api('POST', `/api/meters/${meterId}/readings`, { token: resident1.token, body: { t1 } });
  const s1 = await submit(m1.data.meter.id, 10);
  const s2 = await submit(m2.data.meter.id, 8);
  const s3 = await submit(m3.data.meter.id, 250);
  check('Показания: жилец сдал ХВС=10, ГВС=8, Электро=250', s1.status === 200 && s2.status === 200 && s3.status === 200, [s1.data, s2.data, s3.data]);

  const readings = await api('GET', `/api/houses/${houseId}/readings?period=${period}`, { token: rep.token });
  const apts: any[] = readings.data?.apartments || [];
  const apt42 = apts.find((a) => a.number === '42');
  const apt43 = apts.find((a) => a.number === '43');
  check('Показания: все 4 заявленные квартиры в ответе', apts.length === 4 && apts.map((a) => a.number).join(',') === '42,43,44,45', apts.map((a) => a.number));
  check('Показания: кв.42 — три счётчика, все сданы', apt42?.meters?.length === 3 && apt42.meters.every((m: any) => m.submitted), apt42);
  const hws = apt42?.meters?.find((m: any) => m.type === 'HWS');
  const el = apt42?.meters?.find((m: any) => m.type === 'ELECTRICITY');
  check('Показания: значения ХВС=10 и Электро=250 с датой подачи', hws?.reading === 10 && el?.reading === 250 && !!hws?.submittedAt, { hws, el });
  check('Показания: кв.43 — не сдано', apt43?.meters?.length === 1 && apt43.meters[0].submitted === false, apt43);
  check('Показания: лицевой счёт кв.42 виден', apt42?.accountNumber === '1234567890', apt42?.accountNumber);
  const readingsRaw = JSON.stringify(readings.data);
  check('Приватность: в ответе нет телефонов жильцов', !readingsRaw.includes(P.resident1) && !readingsRaw.includes(P.resident2), null);

  const badPeriod = await api('GET', `/api/houses/${houseId}/readings?period=13-2026`, { token: rep.token });
  check('Показания: неверный формат периода → 400', badPeriod.status === 400, badPeriod.data);

  const apartmentsList = await api('GET', `/api/houses/${houseId}/apartments`, { token: rep.token });
  check('Квартиры: отсортированный список 42–45', JSON.stringify(apartmentsList.data?.apartments) === JSON.stringify(['42', '43', '44', '45']), apartmentsList.data);

  // --- Excel-отчёт ---
  const reportRes = await fetch(`${BASE}/api/houses/${houseId}/report`, {
    method: 'POST',
    headers: { 'X-Requested-With': 'XMLHttpRequest', Authorization: `Bearer ${rep.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ period, format: 'xlsx' }),
  });
  const reportBuf = Buffer.from(await reportRes.arrayBuffer());
  check('Отчёт: скачивается xlsx (ZIP-сигнатура PK)', reportRes.status === 200 && reportBuf.slice(0, 2).toString() === 'PK', reportRes.status);
  const wb = XLSX.read(reportBuf);
  const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  const header = rows.find((r) => r[0] === '№ квартиры');
  check('Отчёт: шапка № квартиры | Лицевой счёт | ХВС | ГВС | Электроэнергия | Газ | Тепло',
    JSON.stringify(header) === JSON.stringify(['№ квартиры', 'Лицевой счёт', 'ХВС', 'ГВС', 'Электроэнергия', 'Газ', 'Тепло']), header);
  const row42 = rows.find((r) => String(r[0]) === '42');
  check('Отчёт: кв.42 — счёт 1234567890, ХВС 10, ГВС 8, Электро 250', row42?.[1] === '1234567890' && row42?.[2] === 10 && row42?.[3] === 8 && row42?.[4] === 250, row42);
  const row43 = rows.find((r) => String(r[0]) === '43');
  check('Отчёт: кв.43 — прочерки (не сдано)', row43?.[1] === '—' && row43?.[4] === '—', row43);
  const reportForbidden = await api('POST', `/api/houses/${houseId}/report`, { token: stranger.token, body: { period, format: 'xlsx' } });
  check('Отчёт: не представитель → 403', reportForbidden.status === 403, reportForbidden.data);

  // --- Напоминания ---
  const remind = await api('POST', `/api/houses/${houseId}/remind`, { token: rep.token, body: { period } });
  check('Напоминание: отправлено 1 жильцу из 1 несданного счётчика', remind.status === 200 && remind.data?.sentCount === 1 && remind.data?.totalNotSubmitted === 1, remind.data);
  const remindAgain = await api('POST', `/api/houses/${houseId}/remind`, { token: rep.token, body: { period } });
  check('Напоминание: анти-спам — повторно в тот же день → 429', remindAgain.status === 429, remindAgain.data);

  // --- Отвязка (только админ) ---
  const unlinkStranger = await api('POST', `/api/houses/${houseId}/unlink-meter`, { token: rep.token, body: { meterSerialNumber: 'H24-0004' } });
  check('Отвязка: представитель (не админ) → 403', unlinkStranger.status === 403, unlinkStranger.data);
  const unlink = await api('POST', `/api/houses/${houseId}/unlink-meter`, { token: admin.token, body: { meterSerialNumber: 'H24-0004' } });
  check('Отвязка: админ отвязал счётчик кв.43', unlink.status === 200, unlink.data);
  const readingsAfterUnlink = await api('GET', `/api/houses/${houseId}/readings?period=${period}`, { token: rep.token });
  const apt43After = (readingsAfterUnlink.data?.apartments || []).find((a: any) => a.number === '43');
  check('Отвязка: кв.43 осталась в списке без счётчиков', apt43After?.meters?.length === 0, apt43After);
  const unlinkMissing = await api('POST', `/api/houses/${houseId}/unlink-meter`, { token: admin.token, body: { meterSerialNumber: 'H24-0004' } });
  check('Отвязка: несуществующая привязка → 404', unlinkMissing.status === 404, unlinkMissing.data);

  // --- Редактирование шапки дома ---
  const edit = await api('PUT', `/api/houses/${houseId}`, { token: rep.token, body: { managementCompany: 'ТСЖ Василёк', accountantEmail: 'buh@test.ru' } });
  check('Редактирование: УК и email бухгалтера сохранены', edit.status === 200, edit.data);
  const roleEdited = await api('GET', '/api/houses/my-role', { token: rep.token });
  check('Редактирование: my-role отдаёт новые данные', roleEdited.data?.house?.managementCompany === 'ТСЖ Василёк' && roleEdited.data?.house?.accountantEmail === 'buh@test.ru', roleEdited.data?.house);
  const editBadEmail = await api('PUT', `/api/houses/${houseId}`, { token: rep.token, body: { accountantEmail: 'не-email' } });
  check('Редактирование: битый email → 400', editBadEmail.status === 400, editBadEmail.data);
  const editStranger = await api('PUT', `/api/houses/${houseId}`, { token: stranger.token, body: { managementCompany: 'Взлом' } });
  check('Редактирование: не представитель → 403', editStranger.status === 403, editStranger.data);

  // --- Отклонение заявки и повторная подача ---
  const strangerCreate = await api('POST', '/api/houses', { token: stranger.token, body: { address: 'ул. Отклонённая, 9', cityId: city1.id, apartmentNumbers: ['1'] } });
  const reject = await api('POST', `/api/admin/houses/${strangerCreate.data?.houseId}/reject`, { token: admin.token, body: { reason: 'Не подтверждён статус старшего' } });
  check('Отклонение: заявка отклонена с причиной', reject.status === 200, reject.data);
  const roleRejected = await api('GET', '/api/houses/my-role', { token: stranger.token });
  check('Отклонение: my-role показывает rejected + причину', roleRejected.data?.isRepresentative === false && roleRejected.data?.application?.status === 'rejected' && roleRejected.data?.application?.reason === 'Не подтверждён статус старшего', roleRejected.data);
  const reCreate = await api('POST', '/api/houses', { token: stranger.token, body: { address: 'ул. Новая, 10', cityId: city1.id, apartmentNumbers: ['1'] } });
  check('Отклонение: после отклонения можно подать новую заявку', reCreate.status === 200, reCreate.data);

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