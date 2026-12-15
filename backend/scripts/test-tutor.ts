// Приёмочные тесты модуля «Репетиторы» (13.docx).
// Запуск: npx tsx scripts/test-tutor.ts (backend на :3000).
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { autoConfirmTutorRequests } from '../src/cron/tutorAutoConfirm';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const TUTOR_PHONE = '+79000000002';
const STUDENT_PHONE = '+79274204313';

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

async function cleanup() {
  await prisma.tutorResponse.deleteMany({});
  await prisma.tutorRequest.deleteMany({});
  await prisma.tutorSubjectProfile.deleteMany({});
  await prisma.tutorProfile.deleteMany({});
  await prisma.serviceDispute.deleteMany({ where: { moduleId: 'tutor' } });
  await prisma.tutorSubject.deleteMany({});
  // Пользователь TUTOR_PHONE не удаляется: телефон общий с тестами других модулей
  // (wallet/ticket/event/master и т.п.), удаление ломает FK. Переиспользуется через upsert.
}

async function main() {
  console.log('=== Модуль «Репетиторы»: приёмочные тесты ===');
  await cleanup();

  // Seed предметов (иерархия)
  const math = await prisma.tutorSubject.create({ data: { name: 'Математика' } });
  const algebra = await prisma.tutorSubject.create({ data: { name: 'Алгебра', parentId: math.id } });
  await prisma.tutorSubject.create({ data: { name: 'Геометрия', parentId: math.id } });
  const russian = await prisma.tutorSubject.create({ data: { name: 'Русский язык' } });

  // Публичные
  const subj = await api('GET', '/api/tutor/subjects');
  const mathNode = subj.data?.subjects?.find((s: any) => s.name === 'Математика');
  check('GET /subjects — иерархия (Математика с детьми)', subj.status === 200 && mathNode?.children?.length === 2, subj.data);
  const cnt0 = await api('GET', `/api/tutor/subjects/${algebra.id}/tutors-count`);
  check('GET /subjects/:id/tutors-count — 0 до одобрения', cnt0.status === 200 && cnt0.data?.count === 0, cnt0.data);

  // Вход: ученик (SUPER_ADMIN) и репетитор
  const loginS = await api('POST', '/api/auth/login', { body: { phone: STUDENT_PHONE, password: '1234' } });
  const tokenS = loginS.data?.token;
  const hash = await bcrypt.hash('1234', 10);
  const tutorUser = await prisma.user.upsert({
    where: { phone: TUTOR_PHONE },
    update: { passwordHash: hash },
    create: { phone: TUTOR_PHONE, passwordHash: hash },
  });
  const loginT = await api('POST', '/api/auth/login', { body: { phone: TUTOR_PHONE, password: '1234' } });
  const tokenT = loginT.data?.token;

  // Профиль репетитора: создать → apply → админ одобряет
  const prof = await api('POST', '/api/tutor/profile', { token: tokenT, body: { education: 'МГУ', experience: '5 лет', about: 'Репетитор', formatOnline: true, formatOffline: false, ratePerHour: 1000, subjects: [{ subjectId: algebra.id, ratePerHour: 1200 }, { subjectId: russian.id, ratePerHour: 1000 }] } });
  check('POST /profile — профиль создан (pending)', prof.status === 200 && prof.data?.profile?.status === 'pending', prof.data);
  const apply = await api('POST', '/api/tutor/profile/apply', { token: tokenT });
  check('POST /profile/apply — pending', apply.status === 200 && apply.data?.profile?.status === 'pending', apply.data);
  const apps = await api('GET', '/api/admin/tutor/applications', { token: tokenS });
  const app = apps.data?.applications?.find((a: any) => a.userId === tutorUser.id);
  check('GET /admin/tutor/applications — заявка видна', apps.status === 200 && !!app, apps.data);
  const approve = await api('POST', `/api/admin/tutor/applications/${app?.id}/approve`, { token: tokenS });
  check('POST approve — репетитор одобрен', approve.status === 200, approve.data);
  const roleT = await prisma.user.findUnique({ where: { id: tutorUser.id } });
  check('Подход 3: User.role НЕ изменён при одобрении', roleT?.role === 'user', roleT);
  const cnt1 = await api('GET', `/api/tutor/subjects/${algebra.id}/tutors-count`);
  check('tutors-count — 1 после одобрения', cnt1.data?.count === 1, cnt1.data);

  // Ученик создаёт заявки (лимит 3)
  const mkReq = (subjectId: number) => api('POST', '/api/tutor/requests', { token: tokenS, body: { subjectId, grade: 9, goal: 'Подготовка к ОГЭ', format: 'online', description: 'Нужна помощь с алгеброй', budget: 1200 } });
  const r1 = await mkReq(algebra.id);
  check('POST /requests — заявка создана (created)', r1.status === 200 && r1.data?.request?.status === 'created', r1.data);
  const req1 = r1.data?.request;
  const r2 = await mkReq(algebra.id);
  const r3 = await mkReq(russian.id);
  check('Заявки 2 и 3 созданы', r2.status === 200 && r3.status === 200, { r2: r2.status, r3: r3.status });
  const r4 = await mkReq(algebra.id);
  check('Заявка 4 отклонена — лимит 3 активных', r4.status === 429, r4.data);
  const myReqs = await api('GET', '/api/tutor/requests', { token: tokenS });
  check('GET /requests — мои заявки (3)', myReqs.status === 200 && myReqs.data?.requests?.length === 3, myReqs.data?.requests?.length);

  // Репетитор: доступные заявки + отклик
  const avail = await api('GET', '/api/tutor/available-requests', { token: tokenT });
  check('GET /available-requests — заявки по предметам репетитора', avail.status === 200 && avail.data?.requests?.some((r: any) => r.id === req1.id), avail.data);
  const resp = await api('POST', `/api/tutor/requests/${req1.id}/responses`, { token: tokenT, body: { message: 'Готов заниматься', rate: 1200 } });
  check('POST /responses — отклик создан', resp.status === 200 && resp.data?.response?.status === 'pending', resp.data);
  const responseId = resp.data?.response?.id;
  const respDup = await api('POST', `/api/tutor/requests/${req1.id}/responses`, { token: tokenT, body: { rate: 1200 } });
  check('Повторный отклик отклонён', respDup.status === 400, respDup.data);

  // Телефон скрыт до accept
  const detBefore = await api('GET', `/api/tutor/requests/${req1.id}`, { token: tokenS });
  const respBefore = detBefore.data?.request?.responses?.find((r: any) => r.id === responseId);
  check('Телефон репетитора скрыт до accept', respBefore?.tutor?.phoneVisible === false, respBefore?.tutor);

  // Ученик принимает отклик → in_contact + телефон
  const accept = await api('POST', `/api/tutor/responses/${responseId}/accept`, { token: tokenS });
  check('POST /accept — in_contact + телефон репетитора', accept.status === 200 && accept.data?.request?.status === 'in_contact' && accept.data?.tutorPhone === TUTOR_PHONE, accept.data);
  const detAfter = await api('GET', `/api/tutor/requests/${req1.id}`, { token: tokenS });
  const respAfter = detAfter.data?.request?.responses?.find((r: any) => r.id === responseId);
  check('Телефон репетитора виден после accept', respAfter?.tutor?.phoneVisible === true && respAfter?.tutor?.phone === TUTOR_PHONE, respAfter?.tutor);
  const detTutor = await api('GET', `/api/tutor/requests/${req1.id}`, { token: tokenT });
  check('Репетитор видит телефон ученика после accept', detTutor.data?.viewer === 'tutor' && detTutor.data?.ownerPhone === STUDENT_PHONE, detTutor.data?.ownerPhone);

  // Репетитор завершает → awaiting_confirmation
  const complete = await api('POST', `/api/tutor/requests/${req1.id}/complete`, { token: tokenT });
  check('POST /complete — awaiting_confirmation + completedAt', complete.status === 200 && complete.data?.request?.status === 'awaiting_confirmation' && !!complete.data?.request?.completedAt, complete.data);
  // Ученик подтверждает → completed
  const confirm = await api('POST', `/api/tutor/requests/${req1.id}/confirm`, { token: tokenS });
  check('POST /confirm — completed + confirmedAt', confirm.status === 200 && confirm.data?.request?.status === 'completed' && !!confirm.data?.request?.confirmedAt, confirm.data);

  // Спор: отдельная заявка (req2)
  const resp2 = await api('POST', `/api/tutor/requests/${r2.data?.request?.id}/responses`, { token: tokenT, body: { rate: 1200 } });
  await api('POST', `/api/tutor/responses/${resp2.data?.response?.id}/accept`, { token: tokenS });
  await api('POST', `/api/tutor/requests/${r2.data?.request?.id}/complete`, { token: tokenT });
  const dispute = await api('POST', `/api/tutor/requests/${r2.data?.request?.id}/dispute`, { token: tokenS, body: { reason: 'Репетитор не провёл занятие' } });
  check('POST /dispute — спор создан (moduleId tutor)', dispute.status === 200 && dispute.data?.dispute?.moduleId === 'tutor', dispute.data);
  const disputeId = dispute.data?.dispute?.id;
  const req2After = await prisma.tutorRequest.findUnique({ where: { id: r2.data?.request?.id } });
  check('Заявка после спора → disputed', req2After?.status === 'disputed', req2After);
  const adminDisputes = await api('GET', '/api/admin/tutor/disputes', { token: tokenS });
  check('GET /admin/tutor/disputes — спор виден', adminDisputes.status === 200 && adminDisputes.data?.disputes?.some((d: any) => d.id === disputeId), adminDisputes.data);
  const resolve = await api('POST', `/api/admin/tutor/disputes/${disputeId}/resolve`, { token: tokenS, body: { resolution: 'Повторное занятие бесплатно', requestStatus: 'created' } });
  check('POST /disputes/:id/resolve — спор решён', resolve.status === 200, resolve.data);
  const req2Resolved = await prisma.tutorRequest.findUnique({ where: { id: r2.data?.request?.id } });
  check('Заявка после решения спора → created (повтор)', req2Resolved?.status === 'created', req2Resolved);

  // Cron 48ч: req3 → complete, completedAt в прошлом → автоподтверждение
  const resp3 = await api('POST', `/api/tutor/requests/${r3.data?.request?.id}/responses`, { token: tokenT, body: { rate: 1000 } });
  await api('POST', `/api/tutor/responses/${resp3.data?.response?.id}/accept`, { token: tokenS });
  await api('POST', `/api/tutor/requests/${r3.data?.request?.id}/complete`, { token: tokenT });
  await prisma.$executeRawUnsafe('UPDATE TutorRequest SET completedAt = ? WHERE id = ?', Date.now() - 49 * 3600000, r3.data?.request?.id);
  const cronCount = await autoConfirmTutorRequests();
  const req3After = await prisma.tutorRequest.findUnique({ where: { id: r3.data?.request?.id } });
  check('Cron 48ч автоподтверждение → completed', cronCount >= 1 && req3After?.status === 'completed', req3After);

  // Админ: прямое назначение + отзыв + статистика
  const directUser = await prisma.user.upsert({
    where: { phone: '+79000000003' },
    update: { passwordHash: hash },
    create: { phone: '+79000000003', passwordHash: hash },
  });
  const direct = await api('POST', `/api/admin/tutor/users/${directUser.id}/master-profile`, { token: tokenS, body: { subjects: [{ subjectId: algebra.id, ratePerHour: 1500 }], experience: 'Эксперт' } });
  check('POST /users/:id/master-profile — прямое назначение', direct.status === 200 && !!direct.data?.profileId, direct.data);
  const directRole = await prisma.user.findUnique({ where: { id: directUser.id } });
  check('Прямое назначение: role НЕ изменён', directRole?.role === 'user', directRole);
  const revoke = await api('POST', `/api/admin/tutor/profiles/${direct.data?.profileId}/revoke`, { token: tokenS, body: { reason: 'Тестовый отзыв репетитора' } });
  check('POST /profiles/:id/revoke — отзыв', revoke.status === 200, revoke.data);
  const revokeShort = await api('POST', `/api/admin/tutor/profiles/${direct.data?.profileId}/revoke`, { token: tokenS, body: { reason: 'коротко' } });
  check('Отзыв с короткой причиной отклонён', revokeShort.status === 400, revokeShort.data);
  const stats = await api('GET', '/api/admin/tutor/statistics', { token: tokenS });
  check('GET /admin/tutor/statistics — статистика по предметам', stats.status === 200 && Array.isArray(stats.data?.statistics) && stats.data.statistics.length > 0, stats.data);

  // Доступ
  const noToken = await api('GET', '/api/tutor/requests');
  check('Без токена — 401', noToken.status === 401, noToken.status);
  const studentAdmin = await api('GET', '/api/admin/tutor/applications', { token: tokenT });
  check('Репетитор без прав админа — 403', studentAdmin.status === 403, studentAdmin.status);

  // --- Кликабельные предметы (16.docx, задача 5) ---
  await prisma.tutorProfile.update({ where: { userId: tutorUser.id }, data: { status: 'approved' } });
  const tutorsList = await api('GET', `/api/tutor/tutors?subject=${algebra.id}`, { token: tokenS });
  check('GET /tutors?subject — 1 одобренный (<10 → список)', tutorsList.status === 200 && tutorsList.data?.tutors?.length === 1, tutorsList.data);
  check('Телефон в списке замаскирован', String(tutorsList.data?.tutors?.[0]?.phone || '').includes('*******'), tutorsList.data?.tutors?.[0]);
  const pubProfile = await api('GET', `/api/tutor/tutors/${tutorUser.id}`, { token: tokenS });
  check('GET /tutors/:userId — публичный профиль approved', pubProfile.status === 200 && (pubProfile.data?.tutor?.subjects || []).length >= 1, pubProfile.data);
  const studentUser = await prisma.user.findUnique({ where: { phone: STUDENT_PHONE } });
  const pub404 = await api('GET', `/api/tutor/tutors/${studentUser!.id}`, { token: tokenS });
  check('Публичный профиль не-репетитора → 404', pub404.status === 404, pub404.data);

  // ≥10 репетиторов по предмету (фронт покажет модалку «создайте заявку»)
  const extraUsers: number[] = [];
  for (let i = 0; i < 9; i++) {
    const u = await prisma.user.create({ data: { phone: `+790000002${String(i).padStart(2, '0')}`, passwordHash: hash } });
    const p = await prisma.tutorProfile.create({ data: { userId: u.id, status: 'approved' } });
    await prisma.tutorSubjectProfile.create({ data: { profileId: p.id, subjectId: algebra.id, ratePerHour: 1000 } });
    extraUsers.push(u.id);
  }
  const count10 = await api('GET', `/api/tutor/subjects/${algebra.id}/tutors-count`, { token: tokenS });
  check('≥10: счётчик предмета = 10', count10.data?.count === 10, count10.data);
  const list10 = await api('GET', `/api/tutor/tutors?subject=${algebra.id}`, { token: tokenS });
  check('GET /tutors — 10 репетиторов по предмету', list10.data?.tutors?.length === 10, list10.data?.tutors?.length);
  await prisma.tutorSubjectProfile.deleteMany({ where: { profile: { userId: { in: extraUsers } } } });
  await prisma.tutorProfile.deleteMany({ where: { userId: { in: extraUsers } } });
  await prisma.user.deleteMany({ where: { id: { in: extraUsers } } });

  await prisma.tutorSubjectProfile.deleteMany({ where: { profile: { userId: directUser.id } } });
  await prisma.tutorProfile.deleteMany({ where: { userId: directUser.id } });
  await prisma.user.deleteMany({ where: { phone: '+79000000003' } });
  console.log(`\nИтог: ${passed} passed, ${failed} failed`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
