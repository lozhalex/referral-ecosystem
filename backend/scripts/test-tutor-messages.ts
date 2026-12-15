// Приёмочные тесты переписки «Связаться с репетитором» (17.docx).
// Запуск: npx tsx scripts/test-tutor-messages.ts (backend на :3000).
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';

const STUDENT = '+79000000030';
const TUTOR = '+79000000031';
const EXTRA_TUTORS = ['+79000000032', '+79000000033', '+79000000034', '+79000000035', '+79000000036'];
const PENDING = '+79000000037';
const ALL_PHONES = [STUDENT, TUTOR, ...EXTRA_TUTORS, PENDING];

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

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL_PHONES } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.tutorMessage.deleteMany({ where: { OR: [{ studentId: { in: ids } }, { tutorUserId: { in: ids } }] } });
  await prisma.tutorSubjectProfile.deleteMany({ where: { profile: { userId: { in: ids } } } });
  await prisma.tutorProfile.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.tutorSubject.deleteMany({ where: { name: 'Тест переписки 17docx' } });
}

async function main() {
  console.log('=== Переписка «Связаться с репетитором» (17.docx) ===');
  await cleanup();

  const student = await mkUser(STUDENT);
  const tutor = await mkUser(TUTOR);
  const extras = [];
  for (const phone of EXTRA_TUTORS) extras.push(await mkUser(phone));
  const pending = await mkUser(PENDING);

  const subject = await prisma.tutorSubject.create({ data: { name: 'Тест переписки 17docx' } });
  const mkApproved = async (userId: number) => {
    const p = await prisma.tutorProfile.create({ data: { userId, status: 'approved' } });
    await prisma.tutorSubjectProfile.create({ data: { profileId: p.id, subjectId: subject.id, ratePerHour: 1200 } });
    return p;
  };
  await mkApproved(tutor.id);
  for (const e of extras) await mkApproved(e.id);
  await prisma.tutorProfile.create({ data: { userId: pending.id, status: 'pending' } });

  const TEXT = 'Здравствуйте! Меня интересуют занятия по предмету. Подскажите, есть ли свободное время?';

  // --- Валидации отправки ---
  const toPending = await api('POST', `/api/tutor/${pending.id}/messages`, { token: student.token, body: { text: TEXT } });
  check('Сообщение не-approved репетитору → 404', toPending.status === 404, toPending.data);
  const short = await api('POST', `/api/tutor/${tutor.id}/messages`, { token: student.token, body: { text: 'коротко' } });
  check('Текст <10 символов → 400', short.status === 400, short.data);
  const long = await api('POST', `/api/tutor/${tutor.id}/messages`, { token: student.token, body: { text: 'x'.repeat(501) } });
  check('Текст >500 символов → 400', long.status === 400, long.data);

  const send1 = await api('POST', `/api/tutor/${tutor.id}/messages`, { token: student.token, body: { text: TEXT, subjectId: subject.id } });
  check('POST /:userId/messages — сообщение создано', send1.status === 200 && send1.data?.message?.isFromTutor === false && send1.data?.message?.subjectId === subject.id, send1.data);

  // --- Списки диалогов ---
  const tutorInbox = await api('GET', '/api/tutor/messages', { token: tutor.token });
  check('GET /messages репетитора: 1 диалог, hasUnread', tutorInbox.status === 200 && tutorInbox.data?.tutorDialogs?.length === 1 && tutorInbox.data.tutorDialogs[0].hasUnread === true, tutorInbox.data);
  check('Телефон ученика замаскирован', String(tutorInbox.data?.tutorDialogs?.[0]?.phone || '').includes('*******'), tutorInbox.data?.tutorDialogs?.[0]);
  check('Предмет диалога определён', tutorInbox.data?.tutorDialogs?.[0]?.subject === 'Тест переписки 17docx', tutorInbox.data?.tutorDialogs?.[0]);
  const studentInbox = await api('GET', '/api/tutor/messages', { token: student.token });
  check('GET /messages ученика: 1 диалог, без ответа', studentInbox.data?.studentDialogs?.length === 1 && studentInbox.data.studentDialogs[0].hasReply === false, studentInbox.data);
  check('Телефон репетитора замаскирован', String(studentInbox.data?.studentDialogs?.[0]?.phone || '').includes('*******'), studentInbox.data?.studentDialogs?.[0]);

  // --- Лента ---
  const feedStudent = await api('GET', `/api/tutor/${tutor.id}/messages`, { token: student.token });
  check('Лента диалога у ученика: 1 сообщение', feedStudent.status === 200 && feedStudent.data?.messages?.length === 1, feedStudent.data);
  const feedTutor = await api('GET', `/api/tutor/${student.id}/messages`, { token: tutor.token });
  check('Лента диалога у репетитора: 1 сообщение', feedTutor.status === 200 && feedTutor.data?.messages?.length === 1, feedTutor.data);
  const feedStranger = await api('GET', `/api/tutor/${tutor.id}/messages`, { token: extras[0].token });
  check('Посторонний не видит чужой диалог (404)', feedStranger.status === 404, feedStranger.data);

  // --- Ответ репетитора ---
  const replyByStranger = await api('POST', `/api/tutor/${tutor.id}/messages/reply`, { token: student.token, body: { text: 'ответ не от репетитора', studentId: student.id } });
  check('Ответ не от репетитора диалога → 403', replyByStranger.status === 403, replyByStranger.data);
  const replyShort = await api('POST', `/api/tutor/${tutor.id}/messages/reply`, { token: tutor.token, body: { text: 'мало', studentId: student.id } });
  check('Ответ <10 символов → 400', replyShort.status === 400, replyShort.data);
  const reply = await api('POST', `/api/tutor/${tutor.id}/messages/reply`, { token: tutor.token, body: { text: 'Здравствуйте! Да, есть свободное время на этой неделе.', studentId: student.id } });
  check('POST /reply — ответ репетитора создан', reply.status === 200 && reply.data?.message?.isFromTutor === true, reply.data);
  const studentInbox2 = await api('GET', '/api/tutor/messages', { token: student.token });
  check('Статус ученика: Ответ получен', studentInbox2.data?.studentDialogs?.[0]?.hasReply === true, studentInbox2.data?.studentDialogs?.[0]);
  const feed2 = await api('GET', `/api/tutor/${tutor.id}/messages`, { token: student.token });
  check('Лента отсортирована asc, 2 сообщения', feed2.data?.messages?.length === 2 && new Date(feed2.data.messages[0].createdAt).getTime() <= new Date(feed2.data.messages[1].createdAt).getTime(), feed2.data);

  // --- Анти-спам (18.docx): 5 сообщений УЧЕНИКА одному репетитору за 24ч, ответы репетитора не считаются ---
  for (let i = 2; i <= 5; i++) {
    const r = await api('POST', `/api/tutor/${tutor.id}/messages`, { token: student.token, body: { text: `Сообщение ${i} репетитору по предмету.` } });
    check(`Сообщение ученика ${i} принято (ответ репетитора не расходует лимит)`, r.status === 200, r.data);
  }
  const send6 = await api('POST', `/api/tutor/${tutor.id}/messages`, { token: student.token, body: { text: 'Шестое сообщение репетитору по предмету.' } });
  check('Лимит 5 сообщений ученика/репетитор/сутки → 429', send6.status === 429, send6.data);
  check('Текст 429 обновлён (18.docx)', send6.data?.message === 'Вы уже отправили 5 сообщений этому репетитору сегодня. Подождите до завтра или дождитесь ответа.', send6.data);

  // --- Анти-спам: 5 новых диалогов в сутки ---
  for (let i = 0; i < 4; i++) {
    const r = await api('POST', `/api/tutor/${extras[i].id}/messages`, { token: student.token, body: { text: TEXT } });
    check(`Диалог с репетитором ${i + 2} создан`, r.status === 200, r.data);
  }
  const sixth = await api('POST', `/api/tutor/${extras[4].id}/messages`, { token: student.token, body: { text: TEXT } });
  check('Лимит 5 диалогов/сутки → 429', sixth.status === 429, sixth.data);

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
