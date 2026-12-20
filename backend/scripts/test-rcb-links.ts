// Приёмочные тесты 23.docx: ссылки РЦБ в профиле/админке + тема ТП rcb_link_change.
// Запуск: npx tsx scripts/test-rcb-links.ts (backend на :3000).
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
  smartUser: '+79000000080',
  freeUser: '+79000000081',
  emptyCode: '+79000000082',
  noCode: '+79000000083',
  admin: '+79000000084',
};
const ALL = Object.values(P);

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

async function mkUser(phone: string, opts: { role?: string; tariff?: string; code?: string | null } = {}) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({
    data: { phone, passwordHash: hash, role: opts.role || 'user', rcbTariff: opts.tariff || 'none', rcbCode: opts.code ?? null },
  });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.rcbApplication.deleteMany({ where: { userId: { in: ids } } });
  await prisma.rcbVerificationLog.deleteMany({ where: { OR: [{ userId: { in: ids } }, { verifiedBy: { in: ids } }] } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  const wallets = await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { walletId: { in: wallets.map((w) => w.id) } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function main() {
  console.log('=== РЦБ 23.docx: ссылки в профиле/админке, тема ТП ===');
  await cleanup();

  const smartUser = await mkUser(P.smartUser, { tariff: 'smart', code: 'SMART080' });
  const freeUser = await mkUser(P.freeUser, { tariff: 'free', code: 'FREE0081' });
  await mkUser(P.emptyCode, { tariff: 'free', code: '' });
  const noCode = await mkUser(P.noCode);
  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });

  // --- Задача 1: профиль smart-пользователя ---
  const me = await api('GET', '/api/auth/me', { token: smartUser.token });
  check('Профиль: /api/auth/me отдаёт rcbCode для построения ссылки', me.data?.user?.rcbCode === 'SMART080', me.data);

  const changeReq = await api('POST', '/api/rcb/application', {
    token: smartUser.token,
    body: { claimedTariff: 'smart', rcbReferralLink: 'https://rcpay.ru/r/NEWCODE1' },
  });
  check('Запрос изменения: заявка smart создана (pending)', changeReq.status === 200 && changeReq.data?.application?.status === 'pending', changeReq.data);
  check('Запрос изменения: код извлечён из новой ссылки', changeReq.data?.application?.rcbCode === 'NEWCODE1', changeReq.data);

  const dup = await api('POST', '/api/rcb/application', {
    token: smartUser.token,
    body: { claimedTariff: 'smart', rcbReferralLink: 'https://rcpay.ru/r/NEWCODE2' },
  });
  check('Запрос изменения: повторная pending-заявка → 400', dup.status === 400, dup.data);

  const badLink = await api('POST', '/api/rcb/application', {
    token: freeUser.token,
    body: { claimedTariff: 'smart', rcbReferralLink: 'https://evil.ru/r/123' },
  });
  check('Запрос изменения: битая ссылка → 400', badLink.status === 400, badLink.data);

  // --- Задача 2: админка, таб «Ссылки РЦБ» ---
  const links = await api('GET', '/api/admin/rcb/links?pageSize=100', { token: admin.token });
  const phones = (links.data?.users || []).map((u: any) => u.phone);
  check('Ссылки: список содержит пользователей с rcbCode', phones.includes(P.smartUser) && phones.includes(P.freeUser), phones);
  check('Ссылки: пустой и null rcbCode отфильтрованы', !phones.includes(P.emptyCode) && !phones.includes(P.noCode), phones);

  const search = await api('GET', `/api/admin/rcb/links?search=${P.smartUser.slice(-4)}`, { token: admin.token });
  const searchPhones = (search.data?.users || []).map((u: any) => u.phone);
  check('Ссылки: поиск по телефону находит только совпадения', searchPhones.includes(P.smartUser) && !searchPhones.includes(P.freeUser), searchPhones);

  const paged = await api('GET', '/api/admin/rcb/links?pageSize=1&page=1', { token: admin.token });
  check('Ссылки: пагинация pageSize=1 → 1 строка, total ≥ 2', paged.data?.users?.length === 1 && paged.data?.total >= 2, paged.data);

  const edit = await api('PUT', `/api/admin/rcb/links/${smartUser.id}`, {
    token: admin.token,
    body: { rcbReferralLink: 'https://rcpay.ru/r/CHANGED1' },
  });
  check('Ссылки: редактирование сохраняет новый код', edit.status === 200 && edit.data?.user?.rcbCode === 'CHANGED1', edit.data);
  const afterEdit = await prisma.user.findUnique({ where: { id: smartUser.id }, select: { rcbCode: true, rcbReferralLink: true } });
  check('Ссылки: в БД обновились rcbCode и rcbReferralLink', afterEdit?.rcbCode === 'CHANGED1' && afterEdit?.rcbReferralLink === 'https://rcpay.ru/r/CHANGED1', afterEdit);

  const editBad = await api('PUT', `/api/admin/rcb/links/${smartUser.id}`, { token: admin.token, body: { rcbReferralLink: 'не ссылка' } });
  check('Ссылки: битая ссылка при редактировании → 400', editBad.status === 400, editBad.data);

  const edit404 = await api('PUT', '/api/admin/rcb/links/99999999', { token: admin.token, body: { rcbReferralLink: 'https://rcpay.ru/r/CHANGED2' } });
  check('Ссылки: несуществующий пользователь → 404', edit404.status === 404, edit404.data);

  const forbiddenGet = await api('GET', '/api/admin/rcb/links', { token: noCode.token });
  const forbiddenPut = await api('PUT', `/api/admin/rcb/links/${smartUser.id}`, { token: noCode.token, body: { rcbReferralLink: 'https://rcpay.ru/r/HACKER01' } });
  check('Ссылки: не-админ GET → 403', forbiddenGet.status === 403, forbiddenGet.data);
  check('Ссылки: не-админ PUT → 403', forbiddenPut.status === 403, forbiddenPut.data);

  // --- Задача 4: тема ТП rcb_link_change ---
  const ticket = await api('POST', '/api/support/ticket', {
    token: smartUser.token,
    body: { subject: 'rcb_link_change', message: 'Прошу изменить мою реферальную ссылку РЦБ.' },
  });
  check('ТП: тема rcb_link_change валидна, тикет создан', ticket.status === 200 && ticket.data?.ticket?.subject === 'rcb_link_change', ticket.data);

  const badSubject = await api('POST', '/api/support/ticket', {
    token: smartUser.token,
    body: { subject: 'rcb_link_change_typo', message: 'Проверка недопустимой темы обращения.' },
  });
  check('ТП: недопустимая тема по-прежнему → 400', badSubject.status === 400, badSubject.data);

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
