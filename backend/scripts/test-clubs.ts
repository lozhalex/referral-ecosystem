// Приёмочные тесты 26.docx (ТЗ 2): клубы в модуле «Билеты».
// Запуск: npx tsx scripts/test-clubs.ts (backend на :3000).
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

const P = {
  admin: '+79000000110',
  manager: '+79000000111',
  member1: '+79000000112',
  member2: '+79000000113',
  outsider: '+79000000114',
  manager2: '+79000000115',
};
const ALL = Object.values(P);
const CLUB_NAME = 'ТестКлуб26';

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

const futureDate = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const clubs = await prisma.club.findMany({ where: { createdBy: { in: ids } }, select: { id: true } });
  const clubIds = clubs.map((c) => c.id);
  // Билеты удаляем до клубов: у Ticket.clubEvent при удалении события SetNull
  await prisma.ticket.deleteMany({ where: { userId: { in: ids } } });
  await prisma.clubMember.deleteMany({ where: { clubId: { in: clubIds } } });
  await prisma.clubEvent.deleteMany({ where: { clubId: { in: clubIds } } });
  await prisma.club.deleteMany({ where: { id: { in: clubIds } } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.pushSubscription.deleteMany({ where: { userId: { in: ids } } });
  const wallets = await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { walletId: { in: wallets.map((w) => w.id) } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function main() {
  console.log('=== Билеты 26.docx: клубы ===');
  await cleanup();

  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });
  const manager = await mkUser(P.manager);
  const member1 = await mkUser(P.member1);
  const member2 = await mkUser(P.member2);
  const outsider = await mkUser(P.outsider);
  const manager2 = await mkUser(P.manager2);

  // --- Создание клуба админом (multipart без обложки) ---
  const fd = new FormData();
  fd.append('name', CLUB_NAME);
  fd.append('description', 'Закрытый клуб для приёмочных тестов');
  const createRes = await fetch(`${BASE}/api/admin/clubs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${admin.token}`, 'X-Requested-With': 'XMLHttpRequest' },
    body: fd,
  });
  const createData = await createRes.json().catch(() => null) as any;
  const clubId = createData?.club?.id;
  const inviteCode = createData?.club?.inviteCode;
  check('Админ создал клуб с кодом приглашения', createRes.status === 200 && !!clubId && !!inviteCode, createData);

  const createForbidden = await api('POST', '/api/admin/clubs', { token: outsider.token, body: { name: 'Взлом' } });
  check('Создание клуба не-админом → 403', createForbidden.status === 403, createForbidden.data);

  // --- Назначение управляющего ---
  const assign = await api('POST', `/api/admin/clubs/${clubId}/admins`, { token: admin.token, body: { phone: P.manager } });
  check('Админ назначил управляющего по телефону', assign.status === 200, assign.data);
  const managerMember = await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId: manager.id } } });
  check('Управляющий имеет роль admin', managerMember?.role === 'admin', managerMember);

  // --- Приглашение участника управляющим ---
  const invite = await api('POST', `/api/clubs/${clubId}/invite`, { token: manager.token, body: { phone: P.member1 } });
  check('Управляющий пригласил участника', invite.status === 200, invite.data);
  const inviteByOutsider = await api('POST', `/api/clubs/${clubId}/invite`, { token: outsider.token, body: { phone: P.member2 } });
  check('Приглашение не-управляющим → 403', inviteByOutsider.status === 403, inviteByOutsider.data);

  // --- Список моих клубов ---
  const myClubs = await api('GET', '/api/clubs', { token: member1.token });
  check('Участник видит свой клуб с ролью member', myClubs.data?.clubs?.length === 1 && myClubs.data.clubs[0].role === 'member' && myClubs.data.clubs[0].unreadEventsCount === 0, myClubs.data);

  // --- Приватность: события только для участников ---
  const detailsOutsider = await api('GET', `/api/clubs/${clubId}`, { token: outsider.token });
  check('Чужой не видит детали клуба → 403', detailsOutsider.status === 403, detailsOutsider.data);
  const eventsOutsider = await api('GET', `/api/clubs/${clubId}/events`, { token: outsider.token });
  check('Чужой не видит события клуба → 403', eventsOutsider.status === 403, eventsOutsider.data);

  // --- Событие клуба ---
  const eventCreate = await api('POST', `/api/clubs/${clubId}/events`, {
    token: manager.token,
    body: { title: 'Встреча клуба', description: 'Тестовое событие', date: futureDate(7), location: 'Антикафе', ticketPrice: 100 },
  });
  const eventId = eventCreate.data?.event?.id;
  check('Управляющий создал событие', eventCreate.status === 200 && !!eventId, eventCreate.data);
  const eventByMember = await api('POST', `/api/clubs/${clubId}/events`, { token: member1.token, body: { title: 'Не положено', date: futureDate(7) } });
  check('Рядовой участник не может создавать события → 403', eventByMember.status === 403, eventByMember.data);
  const pastEvent = await api('POST', `/api/clubs/${clubId}/events`, { token: manager.token, body: { title: 'Прошлое', date: futureDate(-1) } });
  check('Событие в прошлом → 400', pastEvent.status === 400, pastEvent.data);
  const badPrice = await api('POST', `/api/clubs/${clubId}/events`, { token: manager.token, body: { title: 'Отрицательная цена', date: futureDate(7), ticketPrice: -5 } });
  check('Отрицательная цена билета → 400', badPrice.status === 400, badPrice.data);

  const myClubsAfterEvent = await api('GET', '/api/clubs', { token: member1.token });
  check('Счётчик новых событий увеличился', myClubsAfterEvent.data?.clubs?.[0]?.unreadEventsCount === 1, myClubsAfterEvent.data?.clubs);

  const memberEvents = await api('GET', `/api/clubs/${clubId}/events`, { token: member1.token });
  check('Участник видит события клуба', memberEvents.data?.events?.length === 1 && memberEvents.data.events[0].title === 'Встреча клуба', memberEvents.data);

  // --- Покупка билета: только участники ---
  const buyOutsider = await api('POST', `/api/clubs/${clubId}/events/${eventId}/buy`, { token: outsider.token });
  check('Покупка не-участником → 403 «Доступно только участникам клуба»', buyOutsider.status === 403 && /только участникам клуба/.test(buyOutsider.data?.message || ''), buyOutsider.data);
  const buy = await api('POST', `/api/clubs/${clubId}/events/${eventId}/buy`, { token: member1.token });
  check('Участник купил билет (ACTIVE, QR)', buy.status === 200 && buy.data?.ticket?.status === 'ACTIVE' && !!buy.data?.ticket?.qrCode, buy.data);
  const buyAgain = await api('POST', `/api/clubs/${clubId}/events/${eventId}/buy`, { token: member1.token });
  check('Повторная покупка → 400', buyAgain.status === 400, buyAgain.data);

  // --- Билет клуба в «Мои билеты» ---
  const myTickets = await api('GET', '/api/tickets/my', { token: member1.token });
  const clubTicket = (myTickets.data?.tickets || []).find((t: any) => t.clubEventId === eventId);
  check('Клубный билет виден в «Мои билеты» с названием события', !!clubTicket && clubTicket.event?.title === 'Встреча клуба' && clubTicket.clubName === CLUB_NAME, clubTicket);

  // --- Отмена и повторная покупка ---
  const cancel = await api('POST', `/api/tickets/${clubTicket.id}/cancel`, { token: member1.token });
  check('Клубный билет отменён', cancel.status === 200, cancel.data);
  const rebuy = await api('POST', `/api/clubs/${clubId}/events/${eventId}/buy`, { token: member1.token });
  check('После отмены билет можно купить снова', rebuy.status === 200 && rebuy.data?.ticket?.status === 'ACTIVE', rebuy.data);

  // --- Вступление по коду ---
  const joinBad = await api('POST', '/api/clubs/join-by-code', { token: member2.token, body: { code: 'НЕТКОДА' } });
  check('Неверный код → 404', joinBad.status === 404, joinBad.data);
  const join = await api('POST', '/api/clubs/join-by-code', { token: member2.token, body: { code: inviteCode } });
  check('Вступление по коду работает', join.status === 200 && join.data?.clubId === clubId, join.data);
  const joinAgain = await api('POST', '/api/clubs/join-by-code', { token: member2.token, body: { code: inviteCode } });
  check('Повторное вступление → 400', joinAgain.status === 400, joinAgain.data);

  // --- Бесплатное событие ---
  const freeEvent = await api('POST', `/api/clubs/${clubId}/events`, { token: manager.token, body: { title: 'Бесплатная встреча', date: futureDate(10), ticketPrice: 0 } });
  const freeBuy = await api('POST', `/api/clubs/${clubId}/events/${freeEvent.data?.event?.id}/buy`, { token: member2.token });
  check('Бесплатный билет получен (цена 0)', freeBuy.status === 200 && freeBuy.data?.details?.ticketPrice === 0, freeBuy.data);

  // --- Управление участниками ---
  const members = await api('GET', `/api/clubs/${clubId}/members`, { token: manager.token });
  check('Управляющий видит список участников (телефоны замаскированы)', members.data?.members?.length === 3 && members.data.members.some((m: any) => m.phone.includes('*******')), members.data);
  const membersByMember = await api('GET', `/api/clubs/${clubId}/members`, { token: member1.token });
  check('Список участников не-управляющему → 403', membersByMember.status === 403, membersByMember.data);
  const kick = await api('DELETE', `/api/clubs/${clubId}/members/${member2.id}`, { token: manager.token });
  check('Управляющий исключил участника', kick.status === 200, kick.data);
  const kickedDetails = await api('GET', `/api/clubs/${clubId}`, { token: member2.token });
  check('Исключённый больше не видит клуб → 403', kickedDetails.status === 403, kickedDetails.data);

  // --- Выход из клуба ---
  const leave = await api('POST', `/api/clubs/${clubId}/leave`, { token: member1.token });
  check('Участник вышел из клуба сам', leave.status === 200, leave.data);
  const myClubsAfterLeave = await api('GET', '/api/clubs', { token: member1.token });
  check('После выхода список клубов пуст', myClubsAfterLeave.data?.clubs?.length === 0, myClubs.data);

  // --- Админка: список, снятие управляющего ---
  const adminList = await api('GET', '/api/admin/clubs', { token: admin.token });
  const listed = (adminList.data?.clubs || []).find((c: any) => c.id === clubId);
  check('Админка: клуб в списке с управляющими и счётчиками', !!listed && listed.admins?.length === 1 && listed.admins[0].phone === P.manager && listed.eventsCount === 2, listed);
  const demote = await api('DELETE', `/api/admin/clubs/${clubId}/admins/${manager.id}`, { token: admin.token });
  check('Админ снял управляющего', demote.status === 200, demote.data);
  const inviteAfterDemote = await api('POST', `/api/clubs/${clubId}/invite`, { token: manager.token, body: { phone: P.member2 } });
  check('Снятый управляющий больше не управляет → 403', inviteAfterDemote.status === 403, inviteAfterDemote.data);

  // --- Несколько клубов и несколько управляющих ---
  const fd2 = new FormData();
  fd2.append('name', `${CLUB_NAME}-2`);
  const create2Res = await fetch(`${BASE}/api/admin/clubs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${admin.token}`, 'X-Requested-With': 'XMLHttpRequest' },
    body: fd2,
  });
  const create2Data = await create2Res.json().catch(() => null) as any;
  const club2Id = create2Data?.club?.id;
  // В клубе 1 управляющий был снят выше — возвращаем роль для проверки «два клуба одновременно»
  await api('POST', `/api/admin/clubs/${clubId}/admins`, { token: admin.token, body: { phone: P.manager } });
  await api('POST', `/api/admin/clubs/${club2Id}/admins`, { token: admin.token, body: { phone: P.manager } });
  await api('POST', `/api/admin/clubs/${club2Id}/admins`, { token: admin.token, body: { phone: P.manager2 } });
  const managerClubs = await api('GET', '/api/clubs', { token: manager.token });
  check('Пользователь управляет двумя клубами одновременно', managerClubs.data?.clubs?.length === 2 && managerClubs.data.clubs.every((c: any) => c.role === 'admin'), managerClubs.data);
  const manager2Clubs = await api('GET', '/api/clubs', { token: manager2.token });
  check('В клубе может быть несколько управляющих', manager2Clubs.data?.clubs?.length === 1 && manager2Clubs.data.clubs[0].role === 'admin', manager2Clubs.data);
  const eventByManager2 = await api('POST', `/api/clubs/${club2Id}/events`, { token: manager2.token, body: { title: 'Событие второго управляющего', date: futureDate(5) } });
  check('Второй управляющий создаёт события', eventByManager2.status === 200, eventByManager2.data);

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