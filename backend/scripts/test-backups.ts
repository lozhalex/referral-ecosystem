// Приёмочные тесты бэкапов модулей «Репетиторы» и «Совместные проекты» (16.docx, задача 4).
// Запуск: npx tsx scripts/test-backups.ts (backend на :3000).
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';
const DAY = 86400000;

const PHONES = { superAdmin: '+79000000017', admin: '+79000000018', owner: '+79000000019' };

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

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: Object.values(PHONES) } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.tutorMessage.deleteMany({ where: { OR: [{ studentId: { in: ids } }, { tutorUserId: { in: ids } }] } });
  await prisma.projectMessage.deleteMany({ where: { OR: [{ fromUserId: { in: ids } }, { toUserId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectModerationLog.deleteMany({ where: { OR: [{ userId: { in: ids } }, { adminId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectPledge.deleteMany({ where: { OR: [{ userId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectPartner.deleteMany({ where: { OR: [{ userId: { in: ids } }, { project: { authorId: { in: ids } } }] } });
  await prisma.projectUpdate.deleteMany({ where: { project: { authorId: { in: ids } } } });
  await prisma.projectReward.deleteMany({ where: { project: { authorId: { in: ids } } } });
  await prisma.project.deleteMany({ where: { authorId: { in: ids } } });
  await prisma.tutorResponse.deleteMany({ where: { OR: [{ tutorId: { in: ids } }, { request: { userId: { in: ids } } }] } });
  await prisma.tutorRequest.deleteMany({ where: { userId: { in: ids } } });
  await prisma.tutorSubjectProfile.deleteMany({ where: { profile: { userId: { in: ids } } } });
  await prisma.tutorProfile.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.tutorSubject.deleteMany({ where: { name: 'Бэкап-тест 16docx' } });
}

async function main() {
  console.log('=== Бэкапы Репетиторов и Совместных проектов ===');
  await cleanup();
  const superAdmin = await mkUser(PHONES.superAdmin, 'SUPER_ADMIN');
  const admin = await mkUser(PHONES.admin, 'admin');
  const owner = await mkUser(PHONES.owner);

  // --- Данные для бэкапа ---
  const subject = await prisma.tutorSubject.create({ data: { name: 'Бэкап-тест 16docx' } });
  const profile = await prisma.tutorProfile.create({ data: { userId: owner.id, status: 'approved', education: 'Тестовое образование' } });
  await prisma.tutorSubjectProfile.create({ data: { profileId: profile.id, subjectId: subject.id, ratePerHour: 1500 } });
  const request = await prisma.tutorRequest.create({ data: { userId: owner.id, subjectId: subject.id, description: 'Тестовая заявка для бэкапа', budget: 1500, format: 'online' } });
  await prisma.tutorResponse.create({ data: { requestId: request.id, tutorId: owner.id, rate: 1500, status: 'pending' } });
  const tutorMsg = await prisma.tutorMessage.create({ data: { studentId: owner.id, tutorUserId: superAdmin.id, subjectId: subject.id, text: 'Сообщение для бэкапа переписки', isFromTutor: false } });

  const project = await prisma.project.create({
    data: { authorId: owner.id, title: 'Бэкап-проект 16docx', description: 'Проект для проверки бэкапа и восстановления.', goalAmount: 10000, deadline: new Date(Date.now() + 7 * DAY), status: 'active', submittedAt: new Date() },
  });
  const reward = await prisma.projectReward.create({ data: { projectId: project.id, title: 'Бэкап-награда', minContribution: 1000 } });
  await prisma.projectPledge.create({ data: { projectId: project.id, userId: owner.id, amount: 1000, rewardId: reward.id, status: 'paid', paidAt: new Date() } });
  await prisma.projectPartner.create({ data: { projectId: project.id, userId: owner.id, status: 'accepted', joinedAt: new Date() } });
  await prisma.projectUpdate.create({ data: { projectId: project.id, title: 'Бэкап-новость', content: 'Текст новости для бэкапа.' } });
  await prisma.projectModerationLog.create({ data: { projectId: project.id, action: 'approved', adminId: superAdmin.id } });
  await prisma.projectMessage.create({ data: { projectId: project.id, fromUserId: owner.id, toUserId: owner.id, text: 'Бэкап-сообщение' } });

  // --- Экспорт Репетиторов ---
  const tExport = await api('GET', '/api/admin/export/tutor', { token: superAdmin.token });
  check('GET /export/tutor — все коллекции', tExport.status === 200 && ['subjects', 'profiles', 'subjectProfiles', 'requests', 'responses', 'tutorMessages', 'achievements'].every((k) => Array.isArray(tExport.data?.[k])), Object.keys(tExport.data || {}));
  check('Экспорт содержит созданные данные', tExport.data.subjects.some((s: any) => s.id === subject.id) && tExport.data.requests.some((r: any) => r.id === request.id));
  check('Экспорт содержит tutorMessages (18.docx)', tExport.data.tutorMessages.some((m: any) => m.id === tutorMsg.id), tExport.data.tutorMessages);
  const tBackup = tExport.data;

  // --- Restore Репетиторов: правка + импорт возвращает ---
  await prisma.tutorRequest.update({ where: { id: request.id }, data: { budget: 9999 } });
  await prisma.tutorMessage.update({ where: { id: tutorMsg.id }, data: { text: 'ИСПОРЧЕНО' } });
  const tImport = await api('POST', '/api/admin/import/tutor', { token: superAdmin.token, body: tBackup });
  check('POST /import/tutor — успех', tImport.status === 200 && tImport.data?.success === true, tImport.data);
  const restoredReq = await prisma.tutorRequest.findUnique({ where: { id: request.id } });
  check('Restore вернул исходный бюджет', restoredReq?.budget === 1500, restoredReq);
  const restoredMsg = await prisma.tutorMessage.findUnique({ where: { id: tutorMsg.id } });
  check('Restore вернул текст сообщения (18.docx)', restoredMsg?.text === 'Сообщение для бэкапа переписки', restoredMsg);

  const tBadStruct = await api('POST', '/api/admin/import/tutor', { token: superAdmin.token, body: { subjects: 'не массив' } });
  check('Неверная структура → 400', tBadStruct.status === 400, tBadStruct.data);

  // --- Битые tutorMessages: валидация и атомарность (18.docx) ---
  const tBadMsg = JSON.parse(JSON.stringify(tBackup));
  tBadMsg.tutorMessages = [{ id: 999998, studentId: owner.id, text: 'без обязательных полей' }];
  const tBadMsgRes = await api('POST', '/api/admin/import/tutor', { token: superAdmin.token, body: tBadMsg });
  check('Битая запись tutorMessages → 400', tBadMsgRes.status === 400, tBadMsgRes.data);
  const tFkMsg = JSON.parse(JSON.stringify(tBackup));
  const reqEntry = tFkMsg.requests.find((r: any) => r.id === request.id);
  if (reqEntry) reqEntry.description = 'НЕ ДОЛЖНО ПРИМЕНИТЬСЯ';
  tFkMsg.tutorMessages.push({ id: 999999, studentId: 999999, tutorUserId: superAdmin.id, text: 'битый FK', isFromTutor: false, createdAt: new Date().toISOString() });
  const tFkRes = await api('POST', '/api/admin/import/tutor', { token: superAdmin.token, body: tFkMsg });
  check('tutorMessages с несуществующим user → 500', tFkRes.status === 500, tFkRes.data);
  const afterFk = await prisma.tutorRequest.findUnique({ where: { id: request.id } });
  check('Транзакция: заявка не изменена при битом импорте', afterFk?.description === 'Тестовая заявка для бэкапа', afterFk?.description);
  const ghostMsg = await prisma.tutorMessage.findUnique({ where: { id: 999999 } });
  check('Транзакция: битое сообщение не создано', ghostMsg === null);
  const tByAdmin = await api('POST', '/api/admin/import/tutor', { token: admin.token, body: tBackup });
  check('Импорт не-SUPER_ADMIN → 403', tByAdmin.status === 403, tByAdmin.data);
  const tExportByAdmin = await api('GET', '/api/admin/export/tutor', { token: admin.token });
  check('Экспорт доступен admin', tExportByAdmin.status === 200);
  const tNoAuth = await api('GET', '/api/admin/export/tutor');
  check('Экспорт без токена → 401', tNoAuth.status === 401);

  // --- Экспорт/restore Проектов ---
  const pExport = await api('GET', '/api/admin/export/projects', { token: superAdmin.token });
  check('GET /export/projects — все коллекции', pExport.status === 200 && ['projects', 'rewards', 'pledges', 'partners', 'updates', 'moderationLogs', 'messages', 'cities', 'achievements'].every((k) => Array.isArray(pExport.data?.[k])), Object.keys(pExport.data || {}));
  check('Экспорт содержит проект и взносы', pExport.data.projects.some((p: any) => p.id === project.id) && pExport.data.pledges.length >= 1);
  const pBackup = pExport.data;

  await prisma.project.update({ where: { id: project.id }, data: { title: 'ИСПОРЧЕНО' } });
  const pImport = await api('POST', '/api/admin/import/projects', { token: superAdmin.token, body: pBackup });
  check('POST /import/projects — успех', pImport.status === 200 && pImport.data?.success === true, pImport.data);
  const restoredProj = await prisma.project.findUnique({ where: { id: project.id } });
  check('Restore вернул исходное название', restoredProj?.title === 'Бэкап-проект 16docx', restoredProj?.title);

  const pBadStruct = await api('POST', '/api/admin/import/projects', { token: superAdmin.token, body: { projects: [] } });
  check('Неверная структура проектов → 400', pBadStruct.status === 400, pBadStruct.data);

  // Атомарность: взнос с несуществующим пользователем → ничего не меняется
  const broken = JSON.parse(JSON.stringify(pBackup));
  broken.projects[0].title = 'НЕ ДОЛЖНО ПРИМЕНИТЬСЯ';
  broken.pledges.push({ id: 999999, projectId: project.id, userId: 999999, amount: 100, status: 'paid', createdAt: new Date().toISOString() });
  const pBroken = await api('POST', '/api/admin/import/projects', { token: superAdmin.token, body: broken });
  check('Битый импорт → 500', pBroken.status === 500, pBroken.data);
  const afterBroken = await prisma.project.findUnique({ where: { id: project.id } });
  check('Транзакция: данные не изменены при ошибке', afterBroken?.title === 'Бэкап-проект 16docx', afterBroken?.title);
  const ghostPledge = await prisma.projectPledge.findUnique({ where: { id: 999999 } });
  check('Транзакция: битый взнос не создан', ghostPledge === null);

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
