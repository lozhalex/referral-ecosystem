// Приёмочные тесты модуля «Совместные проекты» (15.docx) + sync-ачивки Репетиторов.
// Запуск: npx tsx scripts/test-projects.ts (backend на :3000).
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { processProjectDeadlines } from '../src/cron/projectsCron';

// JWT напрямую (loginLimiter пропускает только 5 входов/мин с IP)
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const DAY = 86400000;

const PHONES = {
  authorFree: '+79000000010',
  backerFree: '+79000000011',
  smart: '+79000000012',
  smart2: '+79000000014',
  partner: '+79000000015',
  tutorStudent: '+79000000013',
  admin: '+79000000016',
};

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

const PROJECT_ACHIEVEMENTS = [
  { code: 'FIRST_PROJECT', title: 'Первый проект', description: 'Создан 1-й проект', icon: '🚀', module: 'projects' },
  { code: 'FUNDED_PROJECT', title: 'Успешный сбор', description: 'Проект достиг цели', icon: '🎯', module: 'projects' },
  { code: 'FIRST_BACKER', title: 'Первый спонсор', description: 'Поддержан 1-й проект', icon: '💝', module: 'projects' },
  { code: 'MECENAT', title: 'Меценат', description: 'Поддержано 10 проектов', icon: '🏅', module: 'projects' },
  { code: 'PARTNER', title: 'Надёжный партнёр', description: 'Партнёрство в 3 проектах', icon: '🤝', module: 'projects' },
  { code: 'SERIES_CREATOR', title: 'Серийный создатель', description: '5 успешных проектов', icon: '🏆', module: 'projects' },
];

let createdSubjectId: number | null = null;

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: Object.values(PHONES) } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  if (createdSubjectId != null) {
    await prisma.tutorSubject.deleteMany({ where: { id: createdSubjectId } });
    createdSubjectId = null;
  }
  await prisma.projectMessage.deleteMany({ where: { OR: [{ fromUserId: { in: ids } }, { toUserId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectModerationLog.deleteMany({ where: { OR: [{ userId: { in: ids } }, { adminId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  await prisma.projectPledge.deleteMany({ where: { OR: [{ userId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectPartner.deleteMany({ where: { OR: [{ userId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectUpdate.deleteMany({ where: { project: { authorId: { in: ids } } } });
  await prisma.projectReward.deleteMany({ where: { project: { authorId: { in: ids } } } });
  await prisma.project.deleteMany({ where: { authorId: { in: ids } } });
  await prisma.userProjectsSettings.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.tutorResponse.deleteMany({ where: { request: { userId: { in: ids } } } });
  await prisma.tutorRequest.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function mkUser(phone: string, tariff = 'none', role = 'user') {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({ data: { phone, passwordHash: hash, rcbTariff: tariff, role } });
  const token = jwt.sign(
    { userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  return { id: user.id, token };
}

const mkBody = (over: any = {}) => ({
  title: 'Тестовый проект',
  description: 'Описание тестового проекта длиной больше двадцати символов.',
  category: 'business',
  goalAmount: 30000,
  deadline: new Date(Date.now() + 7 * DAY).toISOString(),
  flexibleGoal: false,
  isFree: true,
  ...over,
});

async function main() {
  console.log('=== Модуль «Совместные проекты»: приёмочные тесты ===');
  await cleanup();
  for (const a of PROJECT_ACHIEVEMENTS) {
    await prisma.achievement.upsert({ where: { code: a.code }, update: {}, create: a });
  }

  const author = await mkUser(PHONES.authorFree);
  const backer = await mkUser(PHONES.backerFree);
  const smart = await mkUser(PHONES.smart, 'smart');
  const smart2 = await mkUser(PHONES.smart2, 'smart');
  const partner = await mkUser(PHONES.partner);
  const admin = await mkUser(PHONES.admin, 'none', 'SUPER_ADMIN');

  // --- Ачивки: стартовое состояние ---
  const ach0 = await api('GET', '/api/projects/achievements', { token: author.token });
  check('GET /achievements — 6 ачивок, все закрыты', ach0.status === 200 && ach0.data?.achievements?.length === 6 && ach0.data.achievements.every((a: any) => !a.unlocked), ach0.data);

  // --- Создание проекта (ФРИ) ---
  const create = await api('POST', '/api/projects', { token: author.token, body: mkBody({ rewards: [{ title: 'Награда 1', minContribution: 5000, quantity: 1 }] }) });
  check('POST / — сразу pending + сообщение о модерации', create.status === 200 && create.data?.project?.status === 'pending' && create.data?.message === 'Проект отправлен на модерацию', create.data);
  const p1 = create.data?.project;
  check('submittedAt заполнен', !!p1?.submittedAt, p1);
  check('FIRST_PROJECT разблокирована при создании', (create.data?.unlockedAchievements || []).some((a: any) => a.code === 'FIRST_PROJECT'), create.data?.unlockedAchievements);

  const limit = await api('POST', '/api/projects', { token: author.token, body: mkBody({ title: 'Второй проект' }) });
  check('ФРИ: второй проект отклонён (лимит 1, pending+active)', limit.status === 429, limit.data);

  const cap = await api('POST', '/api/projects', { token: backer.token, body: mkBody({ goalAmount: 60000 }) });
  check('ФРИ: цель > 50 000 отклонена', cap.status === 400, cap.data);

  const list0 = await api('GET', '/api/projects', { token: backer.token });
  check('GET / — pending не виден другим в списке', list0.status === 200 && !(list0.data?.projects || []).some((p: any) => p.id === p1.id), list0.data);

  const draftView = await api('GET', `/api/projects/${p1.id}`, { token: backer.token });
  check('GET /:id — чужой pending скрыт (404)', draftView.status === 404, draftView.data);

  // --- Модерация: reject → draft → publish → pending → approve ---
  const rejectNoReason = await api('POST', `/api/admin/projects/${p1.id}/reject`, { token: admin.token, body: {} });
  check('Reject без причины отклонён (400)', rejectNoReason.status === 400, rejectNoReason.data);
  const reject = await api('POST', `/api/admin/projects/${p1.id}/reject`, { token: admin.token, body: { reason: 'Описание недостаточно подробное' } });
  check('Reject: pending → draft + причина', reject.status === 200 && reject.data?.project?.status === 'draft' && !!reject.data?.project?.moderationReason, reject.data);
  const pub = await api('POST', `/api/projects/${p1.id}/publish`, { token: author.token });
  check('Publish: draft → pending (подача на модерацию)', pub.status === 200 && pub.data?.project?.status === 'pending', pub.data);
  const approve = await api('POST', `/api/admin/projects/${p1.id}/approve`, { token: admin.token });
  check('Approve: pending → active', approve.status === 200 && approve.data?.project?.status === 'active', approve.data);
  const approveByUser = await api('POST', `/api/admin/projects/${p1.id}/approve`, { token: backer.token });
  check('Не-админ не может одобрять (403)', approveByUser.status === 403, approveByUser.data);

  const det = await api('GET', `/api/projects/${p1.id}`, { token: backer.token });
  check('GET /:id — просмотр доступен ФРИ, canPledge=true', det.status === 200 && det.data?.viewer?.canPledge === true, det.data?.viewer);
  check('Телефон автора замаскирован', det.data?.project?.author?.phone?.includes('*******'), det.data?.project?.author);

  // --- Взносы ---
  const rewardId = p1.rewards?.[0]?.id;
  const low = await api('POST', `/api/projects/${p1.id}/pledge`, { token: backer.token, body: { amount: 1000, rewardId } });
  check('Взнос ниже минимума награды отклонён', low.status === 400, low.data);

  const own = await api('POST', `/api/projects/${p1.id}/pledge`, { token: author.token, body: { amount: 1000 } });
  check('Взнос в свой проект отклонён', own.status === 400, own.data);

  const pledge = await api('POST', `/api/projects/${p1.id}/pledge`, { token: backer.token, body: { amount: 10000, rewardId } });
  check('POST /pledge — взнос принят', pledge.status === 200 && pledge.data?.pledge?.status === 'paid', pledge.data);
  check('currentAmount увеличен до 10000', pledge.data?.project?.currentAmount === 10000, pledge.data?.project);
  check('FIRST_BACKER разблокирована', (pledge.data?.unlockedAchievements || []).some((a: any) => a.code === 'FIRST_BACKER'), pledge.data?.unlockedAchievements);

  const soldOut = await api('POST', `/api/projects/${p1.id}/pledge`, { token: backer.token, body: { amount: 5000, rewardId } });
  check('Награда с quantity=1 закончилась', soldOut.status === 400, soldOut.data);

  // --- Партнёры: приглашение + принятие ---
  const invite = await api('POST', `/api/projects/${p1.id}/partners`, { token: author.token, body: { phone: PHONES.partner, role: 'Маркетолог', share: 20 } });
  check('POST /partners — приглашение создано', invite.status === 200 && invite.data?.partner?.status === 'invited', invite.data);

  const myPartners = await api('GET', '/api/projects/my', { token: partner.token });
  check('GET /my — приглашение видно партнёру', (myPartners.data?.partnerships || []).some((p: any) => p.projectId === p1.id && p.status === 'invited'), myPartners.data?.partnerships);

  const accept = await api('PUT', `/api/projects/${p1.id}/partners/${partner.id}/accept`, { token: partner.token });
  check('PUT /accept — приглашение принято', accept.status === 200 && accept.data?.partner?.status === 'accepted' && !!accept.data?.partner?.joinedAt, accept.data);

  const foreignAccept = await api('PUT', `/api/projects/${p1.id}/partners/${partner.id}/accept`, { token: backer.token });
  check('Чужой accept отклонён (403)', foreignAccept.status === 403, foreignAccept.data);

  // --- Партнёры: заявка «Стать партнёром» ---
  const join = await api('POST', `/api/projects/${p1.id}/partners/join`, { token: backer.token, body: { role: 'Помощник', message: 'Хочу помочь' } });
  check('POST /partners/join — заявка pending', join.status === 200 && join.data?.partner?.status === 'pending', join.data);
  const joinAccept = await api('PUT', `/api/projects/${p1.id}/partners/${backer.id}/accept`, { token: author.token });
  check('Автор принимает заявку pending', joinAccept.status === 200 && joinAccept.data?.partner?.status === 'accepted', joinAccept.data);

  // --- Обновления + популярность ---
  const upd = await api('POST', `/api/projects/${p1.id}/updates`, { token: author.token, body: { title: 'Первая новость', content: 'Мы начали работу над проектом!' } });
  check('POST /updates — новость создана', upd.status === 200, upd.data);

  const det2 = await api('GET', `/api/projects/${p1.id}`, { token: backer.token });
  // спонсоры=1 (backer), собрано=10000, новости=1, партнёры=2 (partner+backer), дни=7
  const expectedPop = 1 * 2 + 10000 / 1000 + 1 * 3 + 2 * 5 + 7 * 0.5;
  check('Формула популярности совпадает', Math.abs((det2.data?.project?.popularity ?? 0) - expectedPop) < 0.01, { got: det2.data?.project?.popularity, expectedPop });
  check('Спонсоры видны с суммами и маской телефона', det2.data?.project?.pledges?.length === 1 && det2.data.project.pledges[0].user.phone.includes('*******'), det2.data?.project?.pledges);

  // --- Блокировка / разблокировка / правка активного ---
  const block = await api('POST', `/api/admin/projects/${p1.id}/block`, { token: admin.token, body: { reason: 'Подозрение на мошенничество' } });
  check('Block: active → blocked + причина', block.status === 200 && block.data?.project?.status === 'blocked' && !!block.data?.project?.blockedReason, block.data);
  const pledgeBlocked = await api('POST', `/api/projects/${p1.id}/pledge`, { token: backer.token, body: { amount: 1000 } });
  check('Взнос в blocked → 409', pledgeBlocked.status === 409, pledgeBlocked.data);
  const blockedView = await api('GET', `/api/projects/${p1.id}`, { token: backer.token });
  check('Blocked не виден не-автору (404)', blockedView.status === 404, blockedView.data);
  const unblock = await api('POST', `/api/admin/projects/${p1.id}/unblock`, { token: admin.token });
  check('Unblock: blocked → pending', unblock.status === 200 && unblock.data?.project?.status === 'pending', unblock.data);
  await api('POST', `/api/admin/projects/${p1.id}/approve`, { token: admin.token });
  const editActive = await api('PUT', `/api/projects/${p1.id}`, { token: author.token, body: mkBody({ title: 'Тестовый проект (ред.)' }) });
  check('PUT active → pending + сообщение о модерации', editActive.status === 200 && editActive.data?.project?.status === 'pending' && !!editActive.data?.message, editActive.data);
  await api('POST', `/api/admin/projects/${p1.id}/approve`, { token: admin.token });

  const adminList = await api('GET', '/api/admin/projects?status=active', { token: admin.token });
  check('Админ-список с фильтром и пагинацией', adminList.status === 200 && Array.isArray(adminList.data?.projects) && adminList.data?.total >= 1, adminList.data);
  const adminDetail = await api('GET', `/api/admin/projects/${p1.id}`, { token: admin.token });
  check('Админ-детали: лог модерации ≥ 5 записей', adminDetail.status === 200 && (adminDetail.data?.project?.moderationLogs || []).length >= 5, adminDetail.data?.project?.moderationLogs?.length);

  // --- Переписка ---
  const msgLong = await api('POST', `/api/projects/${p1.id}/messages`, { token: backer.token, body: { text: 'x'.repeat(501) } });
  check('Сообщение >500 символов отклонено', msgLong.status === 400, msgLong.data);
  const msg1 = await api('POST', `/api/projects/${p1.id}/messages`, { token: backer.token, body: { text: 'Здравствуйте! Когда старт проекта?' } });
  check('POST /messages — сообщение автору', msg1.status === 200 && msg1.data?.message?.toUserId === author.id, msg1.data);
  const msgOwn = await api('POST', `/api/projects/${p1.id}/messages`, { token: author.token, body: { text: 'сообщение самому себе' } });
  check('Автор не может писать сам себе', msgOwn.status === 400, msgOwn.data);
  for (let i = 0; i < 4; i++) {
    await api('POST', `/api/projects/${p1.id}/messages`, { token: backer.token, body: { text: `Дополнительное сообщение ${i}` } });
  }
  const msg6 = await api('POST', `/api/projects/${p1.id}/messages`, { token: backer.token, body: { text: 'Шестое сообщение за сутки' } });
  check('Лимит 5 сообщений/сутки по проекту', msg6.status === 429, msg6.data);
  const authorMsgs = await api('GET', `/api/projects/${p1.id}/messages`, { token: author.token });
  check('Автор видит все сообщения проекта (5)', authorMsgs.data?.messages?.length === 5, authorMsgs.data?.messages?.length);
  const backerMsgs = await api('GET', `/api/projects/${p1.id}/messages`, { token: backer.token });
  check('Отправитель видит только свои сообщения', (backerMsgs.data?.messages || []).length === 5 && backerMsgs.data.messages.every((m: any) => m.fromUserId === backer.id), backerMsgs.data);
  const readByStranger = await api('PUT', `/api/projects/${p1.id}/messages/${msg1.data.message.id}/read`, { token: backer.token });
  check('Не-автор не может отметить прочитанным (403)', readByStranger.status === 403, readByStranger.data);
  const read = await api('PUT', `/api/projects/${p1.id}/messages/${msg1.data.message.id}/read`, { token: author.token });
  check('Автор отмечает сообщение прочитанным', read.status === 200 && read.data?.message?.isRead === true, read.data);
  const reply = await api('POST', `/api/projects/${p1.id}/messages/${msg1.data.message.id}/reply`, { token: author.token, body: { text: 'Старт на следующей неделе!' } });
  check('Ответ автора спонсору', reply.status === 200 && reply.data?.message?.toUserId === backer.id, reply.data);
  const replyByStranger = await api('POST', `/api/projects/${p1.id}/messages/${msg1.data.message.id}/reply`, { token: backer.token, body: { text: 'ответ не от автора' } });
  check('Не-автор не может отвечать (403)', replyByStranger.status === 403, replyByStranger.data);
  const inbox = await api('GET', '/api/projects/messages', { token: author.token });
  check('Входящие автора: 5 входящих + 1 ответ', inbox.data?.messages?.length === 6, inbox.data?.messages?.length);
  const myUnread = await api('GET', '/api/projects/my', { token: author.token });
  check('Счётчик непрочитанных = 4', myUnread.data?.unreadMessagesCount === 4, myUnread.data?.unreadMessagesCount);
  const readAll = await api('PUT', '/api/projects/messages/read-all', { token: author.token });
  check('Отметить все как прочитанные', readAll.status === 200 && readAll.data?.updated === 4, readAll.data);

  // --- Жалобы ---
  const complaint = await api('POST', `/api/projects/${p1.id}/complaint`, { token: backer.token, body: { text: 'Проект нарушает правила площадки' } });
  check('Жалоба создаёт тикет projects_complaint', complaint.status === 200 && complaint.data?.ticket?.subject === 'projects_complaint', complaint.data);
  check('Текст жалобы содержит ID и автора', String(complaint.data?.ticket?.message || '').includes(`(ID ${p1.id}, автор:`), complaint.data?.ticket?.message);
  const ownComplaint = await api('POST', `/api/projects/${p1.id}/complaint`, { token: author.token, body: { text: 'жалоба на свой проект' } });
  check('Жалоба на свой проект отклонена', ownComplaint.status === 400, ownComplaint.data);
  await api('POST', `/api/projects/${p1.id}/complaint`, { token: backer.token, body: { text: 'Вторая жалоба на проект' } });
  await api('POST', `/api/projects/${p1.id}/complaint`, { token: backer.token, body: { text: 'Третья жалоба на проект' } });
  const complaint4 = await api('POST', `/api/projects/${p1.id}/complaint`, { token: backer.token, body: { text: 'Четвёртая жалоба на проект' } });
  check('Лимит 3 жалобы на проект за 30 дней', complaint4.status === 429, complaint4.data);

  // --- Платный проект: доступ только СМАРТ ---
  const paidCreate = await api('POST', '/api/projects', { token: smart.token, body: mkBody({ title: 'Платный проект', isFree: false, goalAmount: 10000 }) });
  const p2 = paidCreate.data?.project;
  check('СМАРТ: проект без лимита цели создан', paidCreate.status === 200, paidCreate.data);
  await api('POST', `/api/admin/projects/${p2.id}/approve`, { token: admin.token });

  const paidDet = await api('GET', `/api/projects/${p2.id}`, { token: backer.token });
  check('Платный проект виден ФРИ, но canPledge=false', paidDet.status === 200 && paidDet.data?.viewer?.canPledge === false, paidDet.data?.viewer);

  const paidDenied = await api('POST', `/api/projects/${p2.id}/pledge`, { token: backer.token, body: { amount: 10000 } });
  check('ФРИ: взнос в платный проект отклонён (403)', paidDenied.status === 403, paidDenied.data);

  const paidOk = await api('POST', `/api/projects/${p2.id}/pledge`, { token: smart2.token, body: { amount: 10000 } });
  check('СМАРТ: взнос принят, цель достигнута → funded', paidOk.status === 200 && paidOk.data?.project?.status === 'funded', paidOk.data);
  check('Комиссия 3% + 2% зафиксирована', paidOk.data?.project?.commissionPlatform === 300 && paidOk.data?.project?.commissionRcb === 200, paidOk.data?.project);

  const afterFunded = await api('POST', `/api/projects/${p2.id}/pledge`, { token: smart2.token, body: { amount: 1000 } });
  check('Взнос после funded отклонён', afterFunded.status === 400, afterFunded.data);

  const smartAch = await api('GET', '/api/projects/achievements', { token: smart.token });
  check('FUNDED_PROJECT разблокирована у автора (sync)', (smartAch.data?.achievements || []).find((a: any) => a.code === 'FUNDED_PROJECT')?.unlocked === true, smartAch.data?.achievements);

  const complete = await api('POST', `/api/projects/${p2.id}/complete`, { token: smart.token });
  check('POST /complete — funded → completed', complete.status === 200 && complete.data?.project?.status === 'completed', complete.data);

  // --- PARTNER (3 партнёрства) через sync ---
  await prisma.projectPartner.create({ data: { projectId: p2.id, userId: partner.id, status: 'accepted', joinedAt: new Date() } });
  const p3proj = await prisma.project.create({ data: { authorId: smart2.id, title: 'Проект 3', description: 'Описание проекта номер три для теста.', goalAmount: 1000, deadline: new Date(Date.now() + 5 * DAY), status: 'active' } });
  await prisma.projectPartner.create({ data: { projectId: p3proj.id, userId: partner.id, status: 'accepted', joinedAt: new Date() } });
  const partnerAch = await api('GET', '/api/projects/achievements', { token: partner.token });
  check('PARTNER разблокирована после 3 партнёрств (sync)', (partnerAch.data?.achievements || []).find((a: any) => a.code === 'PARTNER')?.unlocked === true, partnerAch.data?.achievements);

  // --- MECENAT (10 взносов) через sync ---
  for (let i = 0; i < 9; i++) {
    await prisma.projectPledge.create({ data: { projectId: p2.id, userId: backer.id, amount: 100, status: 'paid', paidAt: new Date() } });
  }
  const backerAch = await api('GET', '/api/projects/achievements', { token: backer.token });
  check('MECENAT разблокирована после 10 взносов (sync)', (backerAch.data?.achievements || []).find((a: any) => a.code === 'MECENAT')?.unlocked === true, backerAch.data?.achievements);

  // --- Отмена с возвратом ---
  const cancel = await api('POST', `/api/projects/${p1.id}/cancel`, { token: author.token });
  check('POST /cancel — отменён', cancel.status === 200, cancel.data);
  const cancelled = await prisma.project.findUnique({ where: { id: p1.id }, include: { pledges: true, rewards: true } });
  check('Взносы возвращены (refunded + refundedAt)', cancelled?.status === 'cancelled' && cancelled?.currentAmount === 0 && cancelled?.pledges.every((pl) => pl.status === 'refunded' && !!pl.refundedAt), cancelled);
  check('claimed наград сброшен', cancelled?.rewards.every((r) => r.claimed === 0), cancelled?.rewards);

  // --- Отмена админом с возвратом ---
  const acProj = await api('POST', '/api/projects', { token: smart2.token, body: mkBody({ title: 'Проект для админ-отмены' }) });
  const pa = acProj.data?.project;
  await api('POST', `/api/admin/projects/${pa.id}/approve`, { token: admin.token });
  await api('POST', `/api/projects/${pa.id}/pledge`, { token: backer.token, body: { amount: 700 } });
  const acCancel = await api('POST', `/api/admin/projects/${pa.id}/cancel`, { token: admin.token, body: { reason: 'Нарушение правил площадки' } });
  check('Админ-отмена активного проекта', acCancel.status === 200, acCancel.data);
  const acCancelled = await prisma.project.findUnique({ where: { id: pa.id }, include: { pledges: true } });
  check('Админ-отмена: взносы refunded, currentAmount=0', acCancelled?.status === 'cancelled' && acCancelled?.currentAmount === 0 && acCancelled?.pledges.every((pl) => pl.status === 'refunded'), acCancelled);

  // --- Блокировка пользователя в модуле ---
  const ubNoReason = await api('POST', `/api/admin/projects/users/${author.id}/projects-block`, { token: admin.token, body: {} });
  check('Блокировка пользователя без причины отклонена', ubNoReason.status === 400, ubNoReason.data);
  const ub = await api('POST', `/api/admin/projects/users/${author.id}/projects-block`, { token: admin.token, body: { reason: 'Массовые жалобы' } });
  check('Блокировка пользователя в модуле', ub.status === 200, ub.data);
  const meBlocked = await api('GET', '/api/auth/me', { token: author.token });
  check('projectsBlocked + причина в /api/auth/me', meBlocked.data?.user?.projectsBlocked === true && meBlocked.data?.user?.projectsBlockReason === 'Массовые жалобы', meBlocked.data?.user);
  const blockedCreate = await api('POST', '/api/projects', { token: author.token, body: mkBody({ title: 'Заблокированный проект' }) });
  check('Заблокированный не может создавать (403 + PROJECTS_BLOCKED)', blockedCreate.status === 403 && blockedCreate.data?.code === 'PROJECTS_BLOCKED', blockedCreate.data);
  const uub = await api('POST', `/api/admin/projects/users/${author.id}/projects-unblock`, { token: admin.token });
  check('Разблокировка пользователя в модуле', uub.status === 200, uub.data);

  // --- Cron: провал дедлайна + возврат ---
  const failProj = await api('POST', '/api/projects', { token: smart2.token, body: mkBody({ title: 'Провальный проект', goalAmount: 100000 }) });
  const pf = failProj.data?.project;
  await api('POST', `/api/admin/projects/${pf.id}/approve`, { token: admin.token });
  await api('POST', `/api/projects/${pf.id}/pledge`, { token: backer.token, body: { amount: 500 } });
  await prisma.project.update({ where: { id: pf.id }, data: { deadline: new Date(Date.now() - 3600000) } });
  const cron1 = await processProjectDeadlines();
  const failedProj = await prisma.project.findUnique({ where: { id: pf.id }, include: { pledges: true } });
  check('Cron: дедлайн прошёл, цель не достигнута → failed', failedProj?.status === 'failed', failedProj);
  check('Cron: взносы возвращены автоматически', failedProj?.currentAmount === 0 && failedProj?.pledges.every((pl) => pl.status === 'refunded'), failedProj?.pledges);
  check('Cron: счётчик failed ≥ 1', cron1.failed >= 1, cron1);

  // --- Cron: гибкая цель ---
  const flexProj = await api('POST', '/api/projects', { token: smart2.token, body: mkBody({ title: 'Гибкий проект', goalAmount: 100000, flexibleGoal: true }) });
  const px = flexProj.data?.project;
  await api('POST', `/api/admin/projects/${px.id}/approve`, { token: admin.token });
  await api('POST', `/api/projects/${px.id}/pledge`, { token: backer.token, body: { amount: 1000 } });
  await prisma.project.update({ where: { id: px.id }, data: { deadline: new Date(Date.now() - 3600000) } });
  await processProjectDeadlines();
  const flexed = await prisma.project.findUnique({ where: { id: px.id } });
  check('Cron: гибкая цель с ненулевым сбором → funded', flexed?.status === 'funded' && flexed?.currentAmount === 1000, flexed);
  check('Cron: комиссия гибкого сбора 30 + 20', flexed?.commissionPlatform === 30 && flexed?.commissionRcb === 20, flexed);

  // --- Настройки ---
  const s0 = await api('GET', '/api/projects/settings', { token: author.token });
  check('GET /settings — дефолты', s0.status === 200 && s0.data?.settings?.pushEnabled === true, s0.data);
  const s1 = await api('PUT', '/api/projects/settings', { token: author.token, body: { pushEnabled: false, cityId: null, interests: ['business', 'sport', 'hack'] } });
  check('PUT /settings — интересы отфильтрованы', s1.status === 200 && JSON.stringify(s1.data?.settings?.interests) === JSON.stringify(['business', 'sport']), s1.data);
  const s2 = await api('GET', '/api/projects/settings', { token: author.token });
  check('GET /settings — сохранено', s2.data?.settings?.pushEnabled === false && s2.data?.settings?.interests?.length === 2, s2.data);

  // --- Фильтры списка ---
  const filt = await api('GET', '/api/projects?category=business&status=active', { token: backer.token });
  check('GET / с фильтрами работает', filt.status === 200 && (filt.data?.projects || []).every((p: any) => p.category === 'business' && p.status === 'active'), filt.data);
  const search = await api('GET', `/api/projects?search=${encodeURIComponent('Гибкий')}&status=all`, { token: backer.token });
  check('Поиск по названию находит проект', (search.data?.projects || []).some((p: any) => p.id === px.id), search.data);

  // --- Ачивки Репетиторов (задача 1) ---
  console.log('--- Sync-ачивки Репетиторов ---');
  const tutorAchievements = [
    { code: 'FIRST_REQUEST', title: 'Первая заявка', description: 'Создана 1-я заявка на репетитора', icon: '📝', module: 'tutor' },
    { code: 'FIRST_RESPONSE', title: 'Первый отклик', description: 'Оставлен 1-й отклик на заявку', icon: '✋', module: 'tutor' },
    { code: 'FIRST_LESSON', title: 'Первый урок', description: 'Завершена 1-я заявка', icon: '📚', module: 'tutor' },
    { code: 'TEN_COMPLETED', title: '10 завершённых заявок', description: 'Завершено 10 заявок', icon: '🎓', module: 'tutor' },
  ];
  for (const a of tutorAchievements) {
    await prisma.achievement.upsert({ where: { code: a.code }, update: {}, create: a });
  }
  const student = await mkUser(PHONES.tutorStudent);
  const tAch0 = await api('GET', '/api/tutor/achievements', { token: student.token });
  check('GET /tutor/achievements — 4 ачивки', tAch0.status === 200 && tAch0.data?.achievements?.length === 4, tAch0.data);

  let subject = await prisma.tutorSubject.findFirst({ where: { isActive: true } });
  if (!subject) {
    subject = await prisma.tutorSubject.create({ data: { name: 'Тестовый предмет 15docx' } });
    createdSubjectId = subject.id;
  }
  const tReq = await api('POST', '/api/tutor/requests', { token: student.token, body: { subjectId: subject.id, description: 'Нужна помощь с тестовым предметом', budget: 1000, format: 'online' } });
  check('POST /tutor/requests — заявка создана', tReq.status === 200, tReq.data);
  check('FIRST_REQUEST разблокирована (sync)', (tReq.data?.unlockedAchievements || []).some((a: any) => a.code === 'FIRST_REQUEST'), tReq.data?.unlockedAchievements);

  if (tReq.data?.request?.id) {
    await prisma.tutorRequest.update({ where: { id: tReq.data.request.id }, data: { status: 'completed', confirmedAt: new Date() } });
    const tAch1 = await api('GET', '/api/tutor/achievements', { token: student.token });
    check('FIRST_LESSON разблокирована после completed (sync)', (tAch1.data?.achievements || []).find((a: any) => a.code === 'FIRST_LESSON')?.unlocked === true, tAch1.data?.achievements);
  }

  // --- Итог ---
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
