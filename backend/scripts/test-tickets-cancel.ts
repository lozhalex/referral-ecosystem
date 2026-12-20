// Приёмочные тесты отмены билетов (20.docx, задача 2).
// Запуск: npx tsx scripts/test-tickets-cancel.ts (backend на :3000).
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
const DAY = 86400000;

const PHONES = { buyer: '+79000000050', stranger: '+79000000051', controller: '+79000000052', organizer: '+79000000053', viewer: '+79000000054' };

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

async function mkUser(phone: string) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({ data: { phone, passwordHash: hash } });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

async function mkEvent(title: string, organizerId: number, dateOffset: number) {
  return prisma.event.create({
    data: { title, description: 'Тест отмены 20docx', eventDate: new Date(Date.now() + dateOffset), cashbackAmount: 300, referrerBonus: 100, isActive: true, organizerId },
  });
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: Object.values(PHONES) } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const events = await prisma.event.findMany({ where: { title: { startsWith: 'Тест отмены 20docx' } }, select: { id: true } });
  const eids = events.map((e) => e.id);
  await prisma.ticket.deleteMany({ where: { OR: [{ userId: { in: ids } }, { eventId: { in: eids } }] } });
  await prisma.eventController.deleteMany({ where: { OR: [{ userId: { in: ids } }, { eventId: { in: eids } }] } });
  await prisma.event.deleteMany({ where: { id: { in: eids } } });
  const wallets = await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { walletId: { in: wallets.map((w) => w.id) } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function main() {
  console.log('=== Отмена билетов (20.docx, задача 2) ===');
  await cleanup();
  // Ачивка FIRST_TICKET должна существовать
  await prisma.achievement.upsert({ where: { code: 'FIRST_TICKET' }, update: {}, create: { code: 'FIRST_TICKET', title: 'Первый билет', description: 'Получен 1-й билет', icon: '🎫', module: 'tickets' } });

  const buyer = await mkUser(PHONES.buyer);
  const stranger = await mkUser(PHONES.stranger);
  const controller = await mkUser(PHONES.controller);
  const organizer = await mkUser(PHONES.organizer);
  await prisma.wallet.create({ data: { userId: buyer.id, balance: 1000 } });

  const ev1 = await mkEvent('Тест отмены 20docx — будущее', organizer.id, 7 * DAY);
  await prisma.eventController.create({ data: { eventId: ev1.id, userId: controller.id } });

  // Покупка с полной оплатой бонусами (300)
  const buy = await api('POST', '/api/tickets', { token: buyer.token, body: { eventId: ev1.id, bonusAmount: 300 } });
  check('Покупка билета за 300 бонусов', buy.status === 200 && buy.data?.ticket?.status === 'ACTIVE', buy.data);
  const ticketId = buy.data?.ticket?.id;
  const qr = buy.data?.ticket?.qrCode;
  const walletAfterBuy = await prisma.wallet.findUnique({ where: { userId: buyer.id } });
  check('Баланс после покупки: 700', walletAfterBuy?.balance === 700, walletAfterBuy);

  const my = await api('GET', '/api/tickets/my', { token: buyer.token });
  const myTicket = (my.data?.tickets || []).find((t: any) => t.id === ticketId);
  check('GET /my — refundBonuses = 300', myTicket?.refundBonuses === 300, myTicket);

  // Сценарий: чужой билет
  const foreign = await api('POST', `/api/tickets/${ticketId}/cancel`, { token: stranger.token, body: {} });
  check('Отмена чужого билета → 400', foreign.status === 400, foreign.data);

  // Сценарий: успешная отмена + возврат
  const cancel = await api('POST', `/api/tickets/${ticketId}/cancel`, { token: buyer.token, body: {} });
  check('Отмена своего билета → успех', cancel.status === 200 && cancel.data?.refundedBonuses === 300, cancel.data);
  const walletAfterCancel = await prisma.wallet.findUnique({ where: { userId: buyer.id } });
  check('Бонусы возвращены полностью: 1000', walletAfterCancel?.balance === 1000, walletAfterCancel);
  const cancelledTicket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  check('Статус CANCELLED', cancelledTicket?.status === 'CANCELLED', cancelledTicket);
  const refundTx = await prisma.transaction.findFirst({ where: { type: 'TICKET_REFUND', referenceId: `ticket_cancel_${ticketId}` } });
  check('Транзакция возврата создана (+300)', refundTx?.amount === 300, refundTx);

  const cancelAgain = await api('POST', `/api/tickets/${ticketId}/cancel`, { token: buyer.token, body: {} });
  check('Повторная отмена → 400', cancelAgain.status === 400, cancelAgain.data);

  // Сценарий: сканер — красный экран (посещение не засчитано)
  const scan = await api('POST', '/api/scanner/scan', { token: controller.token, body: { qrCode: qr, eventId: ev1.id } });
  check('Скан отменённого → 400 TICKET_CANCELLED', scan.status === 400 && scan.data?.code === 'TICKET_CANCELLED' && scan.data?.message === 'Билет отменён', scan.data);
  const stillCancelled = await prisma.ticket.findUnique({ where: { id: ticketId } });
  check('Посещение не засчитано (scannedAt null)', stillCancelled?.scannedAt === null && stillCancelled?.status === 'CANCELLED', stillCancelled);

  // Сценарий: использованный билет
  const ev2 = await mkEvent('Тест отмены 20docx — использованный', organizer.id, 7 * DAY);
  await prisma.eventController.create({ data: { eventId: ev2.id, userId: controller.id } });
  const buy2 = await api('POST', '/api/tickets', { token: buyer.token, body: { eventId: ev2.id, bonusAmount: 0 } });
  const scan2 = await api('POST', '/api/scanner/scan', { token: controller.token, body: { qrCode: buy2.data?.ticket?.qrCode, eventId: ev2.id } });
  check('Скан активного билета → USED', scan2.status === 200, scan2.data);
  const cancelUsed = await api('POST', `/api/tickets/${buy2.data?.ticket?.id}/cancel`, { token: buyer.token, body: {} });
  check('Отмена использованного → 400', cancelUsed.status === 400, cancelUsed.data);

  // Сценарий: мероприятие уже началось
  const ev3 = await mkEvent('Тест отмены 20docx — прошедшее', organizer.id, -1 * DAY);
  const buy3 = await api('POST', '/api/tickets', { token: buyer.token, body: { eventId: ev3.id, bonusAmount: 0 } });
  const cancelStarted = await api('POST', `/api/tickets/${buy3.data?.ticket?.id}/cancel`, { token: buyer.token, body: {} });
  check('Отмена после начала мероприятия → 400', cancelStarted.status === 400, cancelStarted.data);

  // Ачивки: sync не считает cancelled (чистый пользователь, билеты созданы напрямую в БД,
  // т.к. выданные при покупке ачивки не отзываются — общий дизайн экосистемы)
  const viewer = await mkUser(PHONES.viewer);
  await prisma.ticket.create({ data: { userId: viewer.id, eventId: ev1.id, qrCode: 'test-cancelled-20docx-viewer', status: 'CANCELLED' } });
  const ach0 = await api('GET', '/api/tickets/achievements', { token: viewer.token });
  const first0 = (ach0.data?.achievements || []).find((a: any) => a.code === 'FIRST_TICKET');
  check('FIRST_TICKET не выдаётся по sync, если билет только cancelled', first0?.unlocked === false, first0);
  await prisma.ticket.create({ data: { userId: viewer.id, eventId: ev2.id, qrCode: 'test-active-20docx-viewer', status: 'ACTIVE' } });
  const ach1 = await api('GET', '/api/tickets/achievements', { token: viewer.token });
  const first1 = (ach1.data?.achievements || []).find((a: any) => a.code === 'FIRST_TICKET');
  check('FIRST_TICKET выдаётся по sync при активном билете', first1?.unlocked === true, first1);

  await cleanup();
  console.log(`\n=== Итог: ${passed} OK, ${failed} FAIL ===`);
  await prisma.$disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error('Test crash:', e);
  await prisma.$disconnect();
  process.exit(1);
});
