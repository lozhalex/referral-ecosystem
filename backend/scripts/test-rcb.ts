// Приёмочные тесты РЦБ (20.docx, задачи 4–6): referral-link, заявки, админка, эскалации, крон.
// Запуск: npx tsx scripts/test-rcb.ts (backend на :3000).
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { runRcbEscalationCron } from '../src/utils/rcbEscalation';

for (const line of fs.readFileSync(path.join(__dirname, '../.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';
const HOUR = 3600000;

const P = {
  petya: '+79000000060', vasya: '+79000000061', mentor2: '+79000000062', mentor3: '+79000000063',
  smartRef: '+79000000064', directUser: '+79000000065', noRefUser: '+79000000066', registeredUser: '+79000000067',
  applicantFree: '+79000000068', rejectUser: '+79000000070',
  petya3: '+79000000072', petya4: '+79000000073', petya5: '+79000000074', petya6: '+79000000075', petya7: '+79000000076',
  admin: '+79000000077',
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

async function mkUser(phone: string, opts: { role?: string; tariff?: string; code?: string; referredById?: number | null } = {}) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({
    data: { phone, passwordHash: hash, role: opts.role || 'user', rcbTariff: opts.tariff || 'none', rcbCode: opts.code ?? null, referredById: opts.referredById ?? null },
  });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

// 1x1 PNG для теста загрузки скриншота
const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function uploadScreenshot(token: string) {
  const fd = new FormData();
  fd.append('screenshot', new Blob([PNG_1x1], { type: 'image/png' }), 'shot.png');
  const res = await fetch(BASE + '/api/rcb/screenshot', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
    body: fd,
  });
  return { status: res.status, data: await res.json().catch(() => null) as any };
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.rcbEscalation.deleteMany({ where: { initiatorId: { in: ids } } });
  await prisma.rcbApplication.deleteMany({ where: { userId: { in: ids } } });
  await prisma.rcbVerificationLog.deleteMany({ where: { OR: [{ userId: { in: ids } }, { verifiedBy: { in: ids } }] } });
  const wallets = await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { walletId: { in: wallets.map((w) => w.id) } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  // Откат бонуса суперадмину реального тестового аккаунта (+500 из теста одобрения)
  const saPhone = process.env.SUPER_ADMIN_PHONE;
  if (saPhone) {
    const sa = await prisma.user.findUnique({ where: { phone: saPhone }, include: { wallet: true } });
    if (sa?.wallet) {
      const bonusTx = await prisma.transaction.findMany({ where: { walletId: sa.wallet.id, type: 'RCB_BONUS', referenceId: { startsWith: 'rcb_app_' } } });
      const sum = bonusTx.reduce((s, t) => s + t.amount, 0);
      if (sum > 0) {
        await prisma.wallet.update({ where: { id: sa.wallet.id }, data: { balance: { decrement: sum } } });
        await prisma.transaction.deleteMany({ where: { id: { in: bonusTx.map((t) => t.id) } } });
      }
    }
  }
  // Тестовые скриншоты
  const dir = path.join(__dirname, '../uploads/rcb/screenshots');
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (ids.some((id) => f.startsWith(`${id}_`))) fs.unlinkSync(path.join(dir, f));
    }
  }
}

async function main() {
  console.log('=== РЦБ 20.docx: referral-link, заявки, эскалации, крон ===');
  await cleanup();

  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });
  const mentor3 = await mkUser(P.mentor3);
  const mentor2 = await mkUser(P.mentor2, { referredById: mentor3.id });
  const vasya = await mkUser(P.vasya, { referredById: mentor2.id });
  const petya = await mkUser(P.petya, { referredById: vasya.id });
  const smartRef = await mkUser(P.smartRef, { tariff: 'smart', code: 'SMART123' });
  const directUser = await mkUser(P.directUser, { referredById: smartRef.id });
  const noRefUser = await mkUser(P.noRefUser);
  const registeredUser = await mkUser(P.registeredUser, { tariff: 'free' });
  const applicantFree = await mkUser(P.applicantFree);
  const rejectUser = await mkUser(P.rejectUser);

  // --- referral-link (4.1) ---
  const reg = await api('GET', '/api/rcb/referral-link', { token: registeredUser.token });
  check('referral-link: уже зарегистрирован → 400', reg.status === 400, reg.data);
  const noRef = await api('GET', '/api/rcb/referral-link', { token: noRefUser.token });
  check('referral-link: без реферера → fallback основателя', noRef.data?.mode === 'fallback' && String(noRef.data?.url).includes(process.env.RCB_SUPER_REF_CODE || '9AXH2XX2'), noRef.data);
  const direct = await api('GET', '/api/rcb/referral-link', { token: directUser.token });
  check('referral-link: smart-реферер с кодом → direct', direct.data?.mode === 'direct' && direct.data?.url === 'https://rcpay.ru/r/SMART123', direct.data);
  const wait1 = await api('GET', '/api/rcb/referral-link', { token: petya.token });
  check('referral-link: не-smart реферер → waiting', wait1.data?.mode === 'waiting' && !!wait1.data?.message, wait1.data);
  const escCount1 = await prisma.rcbEscalation.count({ where: { initiatorId: petya.id } });
  const wait2 = await api('GET', '/api/rcb/referral-link', { token: petya.token });
  const escCount2 = await prisma.rcbEscalation.count({ where: { initiatorId: petya.id } });
  check('Идемпотентность: два клика = одна эскалация', escCount1 === 1 && escCount2 === 1 && wait1.data?.escalationId === wait2.data?.escalationId, { escCount1, escCount2 });
  const esc1 = await prisma.rcbEscalation.findFirst({ where: { initiatorId: petya.id } });
  const chain1 = JSON.parse(esc1!.notifiedChain);
  check('Уровень 1 (Вася) уведомлён, stage=1', esc1!.stage === 1 && chain1.length === 1 && chain1[0].userId === vasya.id, chain1);

  // --- Заявки (5.2) ---
  const badLink = await api('POST', '/api/rcb/application', { token: applicantFree.token, body: { claimedTariff: 'smart', rcbReferralLink: 'https://rcpay.ru/r/SHORT' } });
  check('Заявка smart: битая ссылка → 400', badLink.status === 400, badLink.data);
  const noShot = await api('POST', '/api/rcb/application', { token: applicantFree.token, body: { claimedTariff: 'free' } });
  check('Заявка free: без скриншота → 400', noShot.status === 400, noShot.data);

  const up = await uploadScreenshot(applicantFree.token);
  check('POST /screenshot — загрузка jpg', up.status === 200 && String(up.data?.path).startsWith('rcb/screenshots/'), up.data);
  const appFree = await api('POST', '/api/rcb/application', { token: applicantFree.token, body: { claimedTariff: 'free', screenshot: up.data.path } });
  check('Заявка free создана (pending)', appFree.status === 200 && appFree.data?.application?.status === 'pending', appFree.data);
  const dup = await api('POST', '/api/rcb/application', { token: applicantFree.token, body: { claimedTariff: 'free', screenshot: up.data.path } });
  check('Повторная pending-заявка → 400', dup.status === 400, dup.data);

  // Одобрение ФРИ
  const approveFree = await api('POST', `/api/admin/rcb/applications/${appFree.data.application.id}/approve`, { token: admin.token, body: {} });
  check('Одобрение ФРИ', approveFree.status === 200, approveFree.data);
  const freeUser = await prisma.user.findUnique({ where: { id: applicantFree.id } });
  check('Тариф стал free', freeUser?.rcbTariff === 'free', freeUser);
  const logFree = await prisma.rcbVerificationLog.findFirst({ where: { userId: applicantFree.id, action: 'approved_free' } });
  check('Лог approved_free создан', !!logFree);

  // --- Заявка СМАРТ от Васи + перехват эскалации Пети (4.4, 6.1) ---
  const appSmart = await api('POST', '/api/rcb/application', { token: vasya.token, body: { claimedTariff: 'smart', rcbReferralLink: 'https://rcpay.ru/r/VASYA123' } });
  check('Заявка smart создана, код извлечён', appSmart.status === 200 && appSmart.data?.application?.rcbCode === 'VASYA123', appSmart.data);
  const opts = await api('GET', `/api/admin/rcb/applications/${appSmart.data.application.id}/bonus-options`, { token: admin.token });
  const saPhone = process.env.SUPER_ADMIN_PHONE;
  const sa = await prisma.user.findUnique({ where: { phone: saPhone! } });
  check('bonus-options: цепочка пуста → только суперадмин', opts.data?.options?.length === 1 && opts.data?.defaultRecipientId === sa?.id, opts.data);
  const saWalletBefore = (await prisma.wallet.findUnique({ where: { userId: sa!.id } }))?.balance ?? 0;
  const approveSmart = await api('POST', `/api/admin/rcb/applications/${appSmart.data.application.id}/approve`, { token: admin.token, body: {} });
  check('Одобрение СМАРТ', approveSmart.status === 200, approveSmart.data);
  const vasyaAfter = await prisma.user.findUnique({ where: { id: vasya.id }, include: { wallet: true } });
  check('Вася: smart + rcbCode + 100₽', vasyaAfter?.rcbTariff === 'smart' && vasyaAfter?.rcbCode === 'VASYA123' && vasyaAfter?.wallet?.balance === 100, { tariff: vasyaAfter?.rcbTariff, balance: vasyaAfter?.wallet?.balance });
  const saWalletAfter = (await prisma.wallet.findUnique({ where: { userId: sa!.id } }))?.balance ?? 0;
  check('Суперадмин получил +500₽', saWalletAfter === saWalletBefore + 500, { saWalletBefore, saWalletAfter });
  const logSmart = await prisma.rcbVerificationLog.findFirst({ where: { userId: vasya.id, action: 'approved_smart' } });
  check('Лог approved_smart с кодом', logSmart?.rcbCode === 'VASYA123', logSmart);
  const esc1After = await prisma.rcbEscalation.findFirst({ where: { initiatorId: petya.id } });
  check('Эскалация Пети перехвачена (captured Васей)', esc1After?.status === 'captured' && esc1After?.capturedBy === vasya.id && esc1After?.closedReason === 'captured_by_smart', esc1After);

  // --- Отклонение с причиной + повтор сразу ---
  const appRej = await api('POST', '/api/rcb/application', { token: rejectUser.token, body: { claimedTariff: 'free', screenshot: up.data.path } });
  const rejNoReason = await api('POST', `/api/admin/rcb/applications/${appRej.data.application.id}/reject`, { token: admin.token, body: {} });
  check('Отклонение без причины → 400', rejNoReason.status === 400, rejNoReason.data);
  const rej = await api('POST', `/api/admin/rcb/applications/${appRej.data.application.id}/reject`, { token: admin.token, body: { reason: 'Скриншот нечитаемый' } });
  check('Отклонение с причиной', rej.status === 200, rej.data);
  const rejApp = await prisma.rcbApplication.findUnique({ where: { id: appRej.data.application.id } });
  check('Статус rejected + причина сохранена', rejApp?.status === 'rejected' && rejApp?.rejectReason === 'Скриншот нечитаемый', rejApp);
  const reApply = await api('POST', '/api/rcb/application', { token: rejectUser.token, body: { claimedTariff: 'free', screenshot: up.data.path } });
  check('Повторная заявка после отклонения — сразу, без лимита', reApply.status === 200, reApply.data);

  // --- Действия админа над эскалациями (6.2) ---
  const petya3 = await mkUser(P.petya3, { referredById: mentor2.id });
  const e2link = await api('GET', '/api/rcb/referral-link', { token: petya3.token });
  const e2id = e2link.data?.escalationId;
  const next1 = await api('POST', `/api/admin/rcb/escalations/${e2id}/next`, { token: admin.token, body: {} });
  const e2after1 = await prisma.rcbEscalation.findUnique({ where: { id: e2id } });
  check('Промотка этапа: stage 1→2, уведомлён mentor3', next1.status === 200 && e2after1?.stage === 2 && JSON.parse(e2after1!.notifiedChain).some((e: any) => e.userId === mentor3.id), e2after1);
  const next2 = await api('POST', `/api/admin/rcb/escalations/${e2id}/next`, { token: admin.token, body: {} });
  const e2after2 = await prisma.rcbEscalation.findUnique({ where: { id: e2id } });
  check('Промотка до конца цепочки → fallback', next2.status === 200 && e2after2?.status === 'fallback', e2after2);

  const petya4 = await mkUser(P.petya4, { referredById: mentor2.id });
  const e3link = await api('GET', '/api/rcb/referral-link', { token: petya4.token });
  const e3id = e3link.data?.escalationId;
  const remind = await api('POST', `/api/admin/rcb/escalations/${e3id}/remind`, { token: admin.token, body: {} });
  const logRemind = await prisma.rcbVerificationLog.findFirst({ where: { userId: petya4.id, action: 'escalation_remind' } });
  check('Напоминание отправлено + лог', remind.status === 200 && !!logRemind, remind.data);
  const forced = await api('POST', `/api/admin/rcb/escalations/${e3id}/fallback`, { token: admin.token, body: {} });
  const e3after = await prisma.rcbEscalation.findUnique({ where: { id: e3id } });
  check('Force-fallback админом', forced.status === 200 && e3after?.status === 'fallback' && e3after?.closedReason === 'admin_fallback', e3after);
  const e3linkAfter = await api('GET', '/api/rcb/referral-link', { token: petya4.token });
  check('После fallback ссылка основателя', e3linkAfter.data?.mode === 'fallback', e3linkAfter.data);

  const petya5 = await mkUser(P.petya5, { referredById: mentor2.id });
  const e4link = await api('GET', '/api/rcb/referral-link', { token: petya5.token });
  const closed = await api('POST', `/api/admin/rcb/escalations/${e4link.data?.escalationId}/close`, { token: admin.token, body: {} });
  const e4after = await prisma.rcbEscalation.findUnique({ where: { id: e4link.data?.escalationId } });
  check('Закрытие эскалации админом', closed.status === 200 && e4after?.status === 'closed' && e4after?.closedReason === 'admin_closed', e4after);

  // --- Крон (4.3): 24ч stage 1→2, 48ч → fallback ---
  const petya6 = await mkUser(P.petya6, { referredById: mentor2.id });
  const e5link = await api('GET', '/api/rcb/referral-link', { token: petya6.token });
  const e5id = e5link.data?.escalationId;
  await prisma.rcbEscalation.update({ where: { id: e5id }, data: { lastStageAt: new Date(Date.now() - 25 * HOUR) } });
  await runRcbEscalationCron();
  const e5after = await prisma.rcbEscalation.findUnique({ where: { id: e5id } });
  check('Крон: 24ч → stage 2 (mentor3 уведомлён)', e5after?.stage === 2 && JSON.parse(e5after!.notifiedChain).some((e: any) => e.userId === mentor3.id), e5after);
  await prisma.rcbEscalation.update({ where: { id: e5id }, data: { lastStageAt: new Date(Date.now() - 25 * HOUR) } });
  await runRcbEscalationCron();
  const e5after2 = await prisma.rcbEscalation.findUnique({ where: { id: e5id } });
  check('Крон: цепочка кончилась → fallback', e5after2?.status === 'fallback' && e5after2?.closedReason === 'timeout_fallback', e5after2);

  const petya7 = await mkUser(P.petya7, { referredById: mentor2.id });
  const e6link = await api('GET', '/api/rcb/referral-link', { token: petya7.token });
  const e6id = e6link.data?.escalationId;
  await prisma.rcbEscalation.update({ where: { id: e6id }, data: { startedAt: new Date(Date.now() - 49 * HOUR), lastStageAt: new Date() } });
  await runRcbEscalationCron();
  const e6after = await prisma.rcbEscalation.findUnique({ where: { id: e6id } });
  check('Крон: 48ч от startedAt → fallback', e6after?.status === 'fallback' && e6after?.closedReason === 'timeout_fallback', e6after);

  // --- Список эскалаций для админки ---
  const listActive = await api('GET', '/api/admin/rcb/escalations?status=active', { token: admin.token });
  const listHistory = await api('GET', '/api/admin/rcb/escalations?status=history', { token: admin.token });
  check('Админ-список: active и history', listActive.status === 200 && Array.isArray(listActive.data?.escalations) && listHistory.status === 200 && listHistory.data.escalations.length >= 4, { active: listActive.data?.escalations?.length, history: listHistory.data?.escalations?.length });
  const histCard = listHistory.data.escalations.find((e: any) => e.id === esc1After!.id);
  check('Карточка истории: уровни, статус, причина', histCard?.levels?.length === 3 && histCard?.status === 'captured' && histCard?.closedReason === 'captured_by_smart', histCard);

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
