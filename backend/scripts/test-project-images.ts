// Приёмочные тесты 26.docx (ТЗ 1): изображения проектов + модерация + права админа.
// Запуск: npx tsx scripts/test-project-images.ts (backend на :3000).
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';

for (const line of fs.readFileSync(path.join(__dirname, '../.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-jwt-tokens-12345';
const UPLOADS_DIR = path.join(__dirname, '../uploads/projects');

const P = { author: '+79000000100', stranger: '+79000000101', admin: '+79000000102' };
const ALL = Object.values(P);
const TITLE = 'ТестПроектКартинки26';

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

async function uploadImage(token: string, projectId: number, type: string, buf: Buffer) {
  const fd = new FormData();
  fd.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'test.png');
  fd.append('type', type);
  const res = await fetch(`${BASE}/api/projects/${projectId}/images`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
    body: fd,
  });
  return { status: res.status, data: await res.json().catch(() => null) as any };
}

async function mkUser(phone: string, opts: { role?: string } = {}) {
  const hash = await bcrypt.hash('1234', 10);
  const user = await prisma.user.create({ data: { phone, passwordHash: hash, role: opts.role || 'user' } });
  const token = jwt.sign({ userId: user.id, phone: user.phone, role: user.role, version: user.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  return { id: user.id, token };
}

const fileOnDisk = (url: string) => path.join(UPLOADS_DIR, path.basename(url));

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: ALL } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const images = await prisma.projectImage.findMany({ where: { project: { authorId: { in: ids } } }, select: { url: true } });
  for (const img of images) {
    const fp = fileOnDisk(img.url);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  await prisma.project.deleteMany({ where: { authorId: { in: ids } } }); // cascade: images, logs, rewards
  await prisma.userAchievement.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function main() {
  console.log('=== Проекты 26.docx: изображения + модерация + права админа ===');
  await cleanup();

  const author = await mkUser(P.author);
  const stranger = await mkUser(P.stranger);
  const admin = await mkUser(P.admin, { role: 'SUPER_ADMIN' });

  // Большая картинка 2000x1000 для проверки ресайза
  const bigPng = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: { r: 120, g: 60, b: 200 } } }).png().toBuffer();
  const smallPng = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 200, g: 100, b: 50 } } }).png().toBuffer();

  // --- Проект: создание и одобрение ---
  const create = await api('POST', '/api/projects', {
    token: author.token,
    body: { title: TITLE, description: 'Тестовый проект для проверки изображений и модерации.', goalAmount: 1000, deadline: new Date(Date.now() + 30 * 86400000).toISOString(), category: 'other' },
  });
  const projectId = create.data?.project?.id;
  check('Проект создан (pending)', create.status === 200 && !!projectId, create.data);
  await api('POST', `/api/admin/projects/${projectId}/approve`, { token: admin.token });

  // --- Загрузка обложки автором → pending ---
  const cover = await uploadImage(author.token, projectId, 'cover', bigPng);
  check('Обложка автора загружена со статусом pending', cover.status === 200 && cover.data?.status === 'pending' && !!cover.data?.imageId, cover.data);
  const coverUrl = cover.data?.url;
  check('Обложка: файл существует на диске', !!coverUrl && fs.existsSync(fileOnDisk(coverUrl)), coverUrl);
  if (coverUrl) {
    const meta = await sharp(fileOnDisk(coverUrl)).metadata();
    check('Обложка: ресайз до 1200px по ширине', meta.width === 1200, meta.width);
  }

  const adminList1 = await api('GET', `/api/admin/projects?q=${encodeURIComponent(TITLE)}`, { token: admin.token });
  check('hasPendingImages=true после загрузки автором', adminList1.data?.projects?.[0]?.hasPendingImages === true, adminList1.data?.projects?.[0]?.hasPendingImages);

  // --- Видимость: чужой не видит pending, автор видит ---
  const strangerImages = await api('GET', `/api/projects/${projectId}/images`, { token: stranger.token });
  check('Чужой пользователь не видит pending-изображения', strangerImages.status === 200 && strangerImages.data?.images?.length === 0, strangerImages.data);
  const authorImages = await api('GET', `/api/projects/${projectId}/images`, { token: author.token });
  check('Автор видит своё pending-изображение', authorImages.data?.images?.length === 1 && authorImages.data.images[0].status === 'pending', authorImages.data);

  // --- Галерея: вторая загрузка автора, третья → лимит 2/сутки ---
  const g1 = await uploadImage(author.token, projectId, 'gallery', smallPng);
  check('Галерея: первое фото автора загружено (pending)', g1.status === 200 && g1.data?.status === 'pending', g1.data);
  const g2 = await uploadImage(author.token, projectId, 'gallery', smallPng);
  check('Лимит: третья загрузка автора за сутки → 429', g2.status === 429, g2.data);

  // --- Админ без лимита: добивает галерею до 3, четвёртая → 400 ---
  const g2a = await uploadImage(admin.token, projectId, 'gallery', smallPng);
  const g3a = await uploadImage(admin.token, projectId, 'gallery', bigPng);
  check('Админ загружает без лимита и сразу approved', g2a.data?.status === 'approved' && g3a.data?.status === 'approved', [g2a.data, g3a.data]);
  const g4a = await uploadImage(admin.token, projectId, 'gallery', smallPng);
  check('Лимит галереи: четвёртое фото → 400', g4a.status === 400, g4a.data);
  if (g3a.data?.url) {
    const meta = await sharp(fileOnDisk(g3a.data.url)).metadata();
    check('Галерея: ресайз до 800px по ширине', meta.width === 800, meta.width);
  }

  // --- Валидация ---
  const badType = await uploadImage(admin.token, projectId, 'avatar', smallPng);
  check('Неверный тип изображения → 400', badType.status === 400, badType.data);
  const strangerUpload = await uploadImage(stranger.token, projectId, 'gallery', smallPng);
  check('Чужой не может загружать изображения → 403', strangerUpload.status === 403, strangerUpload.data);

  // --- Модерация: одобрение обложки ---
  const approveCover = await api('PUT', `/api/projects/${projectId}/images/${cover.data.imageId}/status`, { token: admin.token, body: { status: 'approved' } });
  check('Админ одобрил обложку', approveCover.status === 200, approveCover.data);
  const projAfterCover = await prisma.project.findUnique({ where: { id: projectId } });
  check('Одобренная обложка стала публичной (Project.coverImage)', projAfterCover?.coverImage === coverUrl, projAfterCover?.coverImage);
  const publicImages = await api('GET', `/api/projects/${projectId}/images`, { token: stranger.token });
  check('Публично видны только approved (обложка + 2 фото)', publicImages.data?.images?.length === 3 && publicImages.data.images.every((i: any) => i.status === 'approved'), publicImages.data?.images?.length);

  // --- Модерация: отклонение фото галереи ---
  const reject = await api('PUT', `/api/projects/${projectId}/images/${g1.data.imageId}/status`, { token: admin.token, body: { status: 'rejected', reason: 'Размытое фото, не читается' } });
  check('Админ отклонил фото галереи', reject.status === 200, reject.data);
  const rejectedRow = await prisma.projectImage.findUnique({ where: { id: g1.data.imageId } });
  check('Отклонённая запись осталась в БД с причиной', rejectedRow?.status === 'rejected' && rejectedRow?.rejectReason === 'Размытое фото, не читается', rejectedRow);
  check('Файл отклонённого изображения удалён с диска', !fs.existsSync(fileOnDisk(g1.data.url)), g1.data.url);
  const tpTicket = await prisma.supportTicket.findFirst({ where: { userId: author.id, message: { contains: 'отклонено' } } });
  check('Автор получил уведомление в ТП с причиной', !!tpTicket && tpTicket.message.includes('Размытое фото') && tpTicket.message.includes(TITLE), tpTicket?.message);
  const projAfterReject = await prisma.project.findUnique({ where: { id: projectId } });
  check('Проект остался активным (не ушёл на модерацию)', projAfterReject?.status === 'active', projAfterReject?.status);
  check('hasPendingImages пересчитан в false', projAfterReject?.hasPendingImages === false, projAfterReject?.hasPendingImages);

  const moderateStranger = await api('PUT', `/api/projects/${projectId}/images/${g2a.data.imageId}/status`, { token: stranger.token, body: { status: 'rejected' } });
  check('Модерация не-админом → 403', moderateStranger.status === 403, moderateStranger.data);

  // --- Удаление изображения ---
  const deleteStranger = await api('DELETE', `/api/projects/${projectId}/images/${g2a.data.imageId}`, { token: stranger.token });
  check('Удаление чужим → 403', deleteStranger.status === 403, deleteStranger.data);
  const deleteAuthor = await api('DELETE', `/api/projects/${projectId}/images/${g2a.data.imageId}`, { token: author.token });
  check('Автор удалил своё изображение', deleteAuthor.status === 200, deleteAuthor.data);
  check('Файл удалённого изображения стёрт с диска', !fs.existsSync(fileOnDisk(g2a.data.url)), g2a.data.url);

  // --- Замена обложки админом: старая одобренная удаляется ---
  const cover2 = await uploadImage(admin.token, projectId, 'cover', smallPng);
  check('Новая обложка админа сразу approved', cover2.status === 200 && cover2.data?.status === 'approved', cover2.data);
  const projCover2 = await prisma.project.findUnique({ where: { id: projectId } });
  check('Публичная обложка обновилась на новую', projCover2?.coverImage === cover2.data?.url, projCover2?.coverImage);
  check('Файл старой обложки удалён', !fs.existsSync(fileOnDisk(coverUrl)), coverUrl);
  const oldCoverRow = await prisma.projectImage.findUnique({ where: { id: cover.data.imageId } });
  check('Запись старой обложки удалена', oldCoverRow === null, oldCoverRow);

  // --- Удаление текущей обложки → заглушка ---
  const deleteCover = await api('DELETE', `/api/projects/${projectId}/images/${cover2.data.imageId}`, { token: admin.token });
  check('Админ удалил текущую обложку', deleteCover.status === 200, deleteCover.data);
  const projNoCover = await prisma.project.findUnique({ where: { id: projectId } });
  check('coverImage сброшен в null (заглушка)', projNoCover?.coverImage === null, projNoCover?.coverImage);

  // --- Права админа: редактирование проекта ---
  const edit = await api('PUT', `/api/admin/projects/${projectId}`, {
    token: admin.token,
    body: { title: `${TITLE}-ред`, description: 'Обновлённое администратором описание проекта для теста.', goalAmount: 2000 },
  });
  check('Админ отредактировал проект', edit.status === 200 && edit.data?.project?.title === `${TITLE}-ред`, edit.data);
  const projEdited = await prisma.project.findUnique({ where: { id: projectId } });
  check('Редактирование админом не меняет статус проекта', projEdited?.status === 'active' && projEdited?.goalAmount === 2000, { status: projEdited?.status, goal: projEdited?.goalAmount });
  const editTicket = await prisma.supportTicket.findFirst({ where: { userId: author.id, message: { contains: 'Администратор внес изменения' } } });
  check('Автор уведомлён в ТП об изменениях админа', !!editTicket && editTicket.message.includes(TITLE), editTicket?.message);
  const editLog = await prisma.projectModerationLog.findFirst({ where: { projectId, action: 'admin_edited' } });
  check('Действие админа залогировано в аудит', !!editLog && editLog.adminId === admin.id, editLog);
  const editStranger = await api('PUT', `/api/admin/projects/${projectId}`, { token: stranger.token, body: { title: 'Взлом' } });
  check('Редактирование не-админом → 403', editStranger.status === 403, editStranger.data);
  const editBad = await api('PUT', `/api/admin/projects/${projectId}`, { token: admin.token, body: { title: 'аб' } });
  check('Валидация админского редактирования (короткое название → 400)', editBad.status === 400, editBad.data);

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