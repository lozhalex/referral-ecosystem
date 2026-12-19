// Приёмочные тесты 19.docx: автоочистка push-подписок, пуши в ТП, город мероприятий.
// Запуск: npx tsx scripts/test-push-support-events.ts (backend на :3000).
import fs from 'fs';
import path from 'path';
import https from 'https';
import crypto from 'crypto';

// .env вручную (dotenv в проекте нет)
for (const line of fs.readFileSync(path.join(__dirname, '../.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { sendPushToUser } from '../src/utils/pushSender';
import { sendTelegramMessage } from '../src/utils/telegramSender';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';

const USER_PHONE = '+79000000040';
const ADMIN_PHONE = '+79000000041';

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

async function mkUser(phone: string, role = 'user') {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({ data: { phone, passwordHash: hash, role } });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

// Валидные ключи подписки для web-push (P-256 public + auth)
function makeSubKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: crypto.randomBytes(16).toString('base64url'),
  };
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: [USER_PHONE, ADMIN_PHONE] } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.pushSubscription.deleteMany({ where: { userId: { in: ids } } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  const events = await prisma.event.findMany({ where: { title: { startsWith: 'Тест города 19docx' } }, select: { id: true } });
  await prisma.ticket.deleteMany({ where: { eventId: { in: events.map((e) => e.id) } } });
  await prisma.eventController.deleteMany({ where: { eventId: { in: events.map((e) => e.id) } } });
  await prisma.event.deleteMany({ where: { id: { in: events.map((e) => e.id) } } });
  await prisma.city.deleteMany({ where: { name: { startsWith: 'Тест-город 19docx' } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function main() {
  console.log('=== 19.docx: push-очистка, ТП-пуши, город мероприятий ===');
  await cleanup();
  const user = await mkUser(USER_PHONE);
  const admin = await mkUser(ADMIN_PHONE, 'SUPER_ADMIN');

  // --- Задача 1: автоочистка невалидных подписок (локальный HTTPS-мок push-сервиса) ---
  // web-push ходит только по HTTPS; самоподписанный сертификат + NODE_TLS_REJECT_UNAUTHORIZED=0.
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  let mockStatus = 410;
  let mockBody = 'subscription expired or unsubscribed';
  const mock = https.createServer(
    {
      key: fs.readFileSync(path.join(__dirname, 'fixtures/push-test-key.pem')),
      cert: fs.readFileSync(path.join(__dirname, 'fixtures/push-test-cert.pem')),
    },
    (_req, res) => {
      res.writeHead(mockStatus, { 'Content-Type': 'text/plain' });
      res.end(mockBody);
    }
  );
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const port = (mock.address() as any).port;
  const endpoint = `https://127.0.0.1:${port}/push`;

  const keys = makeSubKeys();
  const sub = await prisma.pushSubscription.create({ data: { userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth } });
  await sendPushToUser(user.id, 'Тест', 'expired');
  const afterExpired = await prisma.pushSubscription.findUnique({ where: { id: sub.id } });
  check('Подписка удалена при expired/unsubscribed', afterExpired === null);

  const sub2 = await prisma.pushSubscription.create({ data: { userId: user.id, endpoint: endpoint + '/2', p256dh: keys.p256dh, auth: keys.auth } });
  mockStatus = 403; mockBody = 'VAPID credentials do not match';
  await sendPushToUser(user.id, 'Тест', 'vapid');
  const afterVapid = await prisma.pushSubscription.findUnique({ where: { id: sub2.id } });
  check('Подписка сохранена при VAPID credentials (только лог)', afterVapid !== null);

  mockStatus = 500; mockBody = 'internal error';
  await sendPushToUser(user.id, 'Тест', 'other');
  const afterOther = await prisma.pushSubscription.findUnique({ where: { id: sub2.id } });
  check('Подписка сохранена при прочей ошибке', afterOther !== null);
  await prisma.pushSubscription.delete({ where: { id: sub2.id } });
  mock.close();
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;

  // --- Задача 3: Telegram без настроек — graceful ---
  const savedToken = process.env.TELEGRAM_BOT_TOKEN;
  const savedChat = process.env.TELEGRAM_CHAT_ID;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  await sendTelegramMessage('тест без настроек');
  check('Telegram без токена/chat_id не падает', true);
  if (savedToken) process.env.TELEGRAM_BOT_TOKEN = savedToken;
  if (savedChat) process.env.TELEGRAM_CHAT_ID = savedChat;

  // --- Задача 4: ТП — создание тикета и ответ админа ---
  const ticketRes = await api('POST', '/api/support/ticket', { token: user.token, body: { subject: 'tech', message: 'Тестовое обращение для проверки пушей 19docx' } });
  check('POST /support/ticket — тикет создан (баг userId исправлен)', ticketRes.status === 200 && ticketRes.data?.ticket?.userId === user.id, ticketRes.data);
  const listRes = await api('GET', '/api/support/tickets', { token: user.token });
  check('GET /support/tickets — список работает', listRes.status === 200 && listRes.data?.tickets?.length === 1, listRes.data);
  const replyRes = await api('PUT', `/api/support/admin/tickets/${ticketRes.data.ticket.id}`, { token: admin.token, body: { adminReply: 'Ответ админа для проверки пуша', status: 'answered' } });
  check('PUT /admin/tickets/:id — ответ сохранён', replyRes.status === 200 && replyRes.data?.ticket?.adminReply === 'Ответ админа для проверки пуша', replyRes.data);

  // --- Задача 6: город мероприятий ---
  const city = await prisma.city.create({ data: { name: 'Тест-город 19docx' } });
  const city2 = await prisma.city.create({ data: { name: 'Тест-город 19docx-2' } });
  const evBody = { title: 'Тест города 19docx', description: 'Мероприятие с городом', location: 'Площадь', cityId: city.id, eventDate: new Date(Date.now() + 7 * 86400000).toISOString(), cashbackAmount: 100, referrerBonus: 50 };
  const evCreate = await api('POST', '/api/events', { token: admin.token, body: evBody });
  check('POST /events — мероприятие с cityId создано', evCreate.status === 200 && evCreate.data?.event?.cityId === city.id, evCreate.data);
  const evId = evCreate.data?.event?.id;

  const evBadCity = await api('POST', '/api/events', { token: admin.token, body: { ...evBody, title: 'Тест города 19docx bad', cityId: 999999 } });
  check('Несуществующий город → 400', evBadCity.status === 400, evBadCity.data);

  const evList = await api('GET', '/api/events', { token: user.token });
  const listed = (evList.data?.events || []).find((e: any) => e.id === evId);
  check('GET /events — город в ответе', listed?.city?.name === 'Тест-город 19docx' && listed?.cityId === city.id, listed);

  const evEdit = await api('PUT', `/api/events/${evId}`, { token: admin.token, body: { ...evBody, cityId: city2.id } });
  check('PUT /events/:id — город изменён', evEdit.status === 200 && evEdit.data?.event?.cityId === city2.id, evEdit.data);
  const evNoCity = await api('PUT', `/api/events/${evId}`, { token: admin.token, body: { ...evBody, cityId: null } });
  check('PUT /events/:id — город сброшен (null)', evNoCity.status === 200 && evNoCity.data?.event?.cityId === null, evNoCity.data);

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
