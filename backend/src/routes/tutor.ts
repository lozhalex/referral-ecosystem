import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';
import { checkAndUnlockAchievements } from '../utils/achievements';

const router = Router();
const adminTutorRouter = Router();
const prisma = new PrismaClient();

const ACTIVE_STATUSES = ['created', 'in_contact', 'awaiting_confirmation'];
const getTutorProfile = (userId: number) =>
  prisma.tutorProfile.findUnique({ where: { userId }, include: { subjects: true } });
const maskPhone = (p: string) => (p ? `${p.slice(0, 2)}*******${p.slice(-2)}` : '');

// ===================== ПУБЛИЧНЫЕ =====================

// GET /subjects — иерархия предметов
router.get('/subjects', async (_req: Request, res: Response) => {
  try {
    const subjects = await prisma.tutorSubject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
    const map = new Map<number, any>(subjects.map((s) => [s.id, { ...s, children: [] as any[] }]));
    const roots: any[] = [];
    for (const s of map.values()) {
      if (s.parentId && map.has(s.parentId)) map.get(s.parentId).children.push(s);
      else roots.push(s);
    }
    res.json({ success: true, subjects: roots });
  } catch (err) {
    console.error('Tutor subjects error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /subjects/:id/tutors-count — количество одобренных репетиторов по предмету
router.get('/subjects/:id/tutors-count', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const count = await prisma.tutorSubjectProfile.count({ where: { subjectId: id, profile: { status: 'approved' } } });
    res.json({ success: true, count });
  } catch (err) {
    console.error('Tutors count error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ЗАЯВКИ (УЧЕНИК) =====================

// POST /requests — создать заявку (лимит 3 активных)
router.post('/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { subjectId, grade, goal, format, address, description, budget } = req.body;
    if (!subjectId || !description || !String(description).trim() || budget == null) {
      return res.status(400).json({ success: false, message: 'Укажите предмет, описание и бюджет' });
    }
    const subject = await prisma.tutorSubject.findUnique({ where: { id: Number(subjectId) } });
    if (!subject || !subject.isActive) return res.status(400).json({ success: false, message: 'Предмет не найден или неактивен' });
    if (Number(budget) <= 0) return res.status(400).json({ success: false, message: 'Бюджет должен быть больше 0' });
    const fmt = format === 'offline' ? 'offline' : 'online';
    if (fmt === 'offline' && (!address || !String(address).trim())) {
      return res.status(400).json({ success: false, message: 'Для офлайн-формата укажите адрес' });
    }
    const activeCount = await prisma.tutorRequest.count({ where: { userId, status: { in: ACTIVE_STATUSES } } });
    if (activeCount >= 3) return res.status(429).json({ success: false, message: 'Лимит 3 активных заявки исчерпан' });

    const request = await prisma.tutorRequest.create({
      data: {
        userId, subjectId: Number(subjectId), grade: grade != null ? Number(grade) : null,
        goal: goal ? String(goal).trim() : null, format: fmt, address: address ? String(address).trim() : null,
        description: String(description).trim(), budget: Number(budget), status: 'created',
      },
    });
    const unlocked = await checkAndUnlockAchievements(userId, 'sync');
    res.json({ success: true, request, unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Create tutor request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /requests — мои заявки
router.get('/requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const requests = await prisma.tutorRequest.findMany({
      where: { userId: req.user.userId },
      include: { subject: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('My tutor requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /requests/:id — детали (владелец или откликнувшийся репетитор)
router.get('/requests/:id', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const userId = req.user.userId;
    const request = await prisma.tutorRequest.findUnique({
      where: { id },
      include: {
        subject: true,
        user: { select: { id: true, phone: true } },
        responses: { include: { tutor: { select: { id: true, phone: true, tutorProfile: { select: { education: true, experience: true, about: true } } } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    const isOwner = request.userId === userId;
    const myResponse = request.responses.find((r) => r.tutorId === userId);
    if (!isOwner && !myResponse) return res.status(403).json({ success: false, message: 'Нет доступа' });

    const accepted = request.responses.find((r) => r.status === 'accepted');
    const phonesOpen = ['in_contact', 'awaiting_confirmation', 'completed'].includes(request.status);
    const responses = request.responses.map((r) => {
      const visible = phonesOpen && r.status === 'accepted';
      return {
        id: r.id, tutorId: r.tutorId, message: r.message, rate: r.rate, status: r.status, createdAt: r.createdAt,
        tutor: {
          id: r.tutor.id,
          phone: visible ? r.tutor.phone : maskPhone(r.tutor.phone),
          phoneVisible: visible,
          education: r.tutor.tutorProfile?.education ?? null,
          experience: r.tutor.tutorProfile?.experience ?? null,
          about: r.tutor.tutorProfile?.about ?? null,
        },
      };
    });
    const ownerPhone = !isOwner && accepted && accepted.tutorId === userId && phonesOpen ? request.user.phone : null;
    res.json({
      success: true,
      request: { ...request, responses, user: undefined },
      viewer: isOwner ? 'student' : 'tutor',
      myResponse: myResponse ? { id: myResponse.id, status: myResponse.status, rate: myResponse.rate, message: myResponse.message } : null,
      ownerPhone,
    });
  } catch (err) {
    console.error('Tutor request details error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/responses — отклик репетитора
router.post('/requests/:id/responses', authenticateToken, async (req: any, res: Response) => {
  try {
    const tutorId = req.user.userId;
    const profile = await getTutorProfile(tutorId);
    if (!profile || profile.status !== 'approved') return res.status(403).json({ success: false, message: 'Доступно только одобренным репетиторам' });
    const id = Number(req.params.id);
    const request = await prisma.tutorRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    if (request.userId === tutorId) return res.status(400).json({ success: false, message: 'Нельзя откликаться на свою заявку' });
    if (request.status !== 'created') return res.status(400).json({ success: false, message: 'Заявка недоступна для отклика' });
    if (!profile.subjects.some((s) => s.subjectId === request.subjectId)) return res.status(400).json({ success: false, message: 'Вы не преподаёте этот предмет' });
    const { message, rate } = req.body;
    if (rate == null || Number(rate) <= 0) return res.status(400).json({ success: false, message: 'Укажите ставку' });
    const existing = await prisma.tutorResponse.findUnique({ where: { requestId_tutorId: { requestId: id, tutorId } } });
    if (existing) return res.status(400).json({ success: false, message: 'Вы уже откликнулись на эту заявку' });
    const response = await prisma.tutorResponse.create({
      data: { requestId: id, tutorId, message: message ? String(message).trim() : null, rate: Number(rate), status: 'pending' },
    });
    const unlocked = await checkAndUnlockAchievements(tutorId, 'sync');
    res.json({ success: true, response, unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Tutor respond error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /responses/:id/accept — принять отклик (ученик) → in_contact, оба получают телефоны
router.post('/responses/:id/accept', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const response = await prisma.tutorResponse.findUnique({ where: { id }, include: { request: true, tutor: { select: { id: true, phone: true } } } });
    if (!response) return res.status(404).json({ success: false, message: 'Отклик не найден' });
    if (response.request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (response.request.status !== 'created') return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    await prisma.$transaction(async (tx) => {
      await tx.tutorResponse.update({ where: { id }, data: { status: 'accepted' } });
      await tx.tutorResponse.updateMany({ where: { requestId: response.requestId, id: { not: id } }, data: { status: 'rejected' } });
      await tx.tutorRequest.update({ where: { id: response.requestId }, data: { status: 'in_contact' } });
    });
    const updated = await prisma.tutorRequest.findUnique({ where: { id: response.requestId } });
    await checkAndUnlockAchievements(response.request.userId, 'sync');
    await checkAndUnlockAchievements(response.tutorId, 'sync');
    res.json({ success: true, request: updated, tutorPhone: response.tutor.phone });
  } catch (err) {
    console.error('Accept tutor response error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /responses/:id/reject — отклонить отклик (ученик)
router.post('/responses/:id/reject', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const response = await prisma.tutorResponse.findUnique({ where: { id }, include: { request: true } });
    if (!response) return res.status(404).json({ success: false, message: 'Отклик не найден' });
    if (response.request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (response.status !== 'pending') return res.status(400).json({ success: false, message: 'Отклик уже обработан' });
    const updated = await prisma.tutorResponse.update({ where: { id }, data: { status: 'rejected' } });
    res.json({ success: true, response: updated });
  } catch (err) {
    console.error('Reject tutor response error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/complete — завершить работу (репетитор) → awaiting_confirmation
router.post('/requests/:id/complete', authenticateToken, async (req: any, res: Response) => {
  try {
    const tutorId = req.user.userId;
    const id = Number(req.params.id);
    const request = await prisma.tutorRequest.findUnique({ where: { id }, include: { responses: true } });
    if (!request) return res.status(404).json({ success: false, message: 'Заявка не найдена' });
    const accepted = request.responses.find((r) => r.status === 'accepted');
    if (!accepted || accepted.tutorId !== tutorId) return res.status(403).json({ success: false, message: 'Завершить может только выбранный репетитор' });
    if (request.status !== 'in_contact') return res.status(400).json({ success: false, message: 'Заявка не в статусе «в контакте»' });
    const updated = await prisma.tutorRequest.update({ where: { id }, data: { status: 'awaiting_confirmation', completedAt: new Date() } });
    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('Complete tutor request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/confirm — подтвердить завершение (ученик) → completed
router.post('/requests/:id/confirm', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const request = await prisma.tutorRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (request.status !== 'awaiting_confirmation') return res.status(400).json({ success: false, message: 'Заявка не ожидает подтверждения' });
    const updated = await prisma.tutorRequest.update({ where: { id }, data: { status: 'completed', confirmedAt: new Date() } });
    const unlocked = await checkAndUnlockAchievements(req.user.userId, 'sync');
    const accepted = await prisma.tutorResponse.findFirst({ where: { requestId: id, status: 'accepted' } });
    if (accepted) await checkAndUnlockAchievements(accepted.tutorId, 'sync');
    res.json({ success: true, request: updated, unlockedAchievements: unlocked });
  } catch (err) {
    console.error('Confirm tutor request error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /requests/:id/dispute — отклонить завершение (ученик) → спор moduleId:'tutor'
router.post('/requests/:id/dispute', authenticateToken, async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body;
    const request = await prisma.tutorRequest.findUnique({ where: { id } });
    if (!request || request.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Нет доступа' });
    if (request.status !== 'awaiting_confirmation') return res.status(400).json({ success: false, message: 'Отклонить можно только после завершения работы' });
    if (!reason || String(reason).trim().length < 5) return res.status(400).json({ success: false, message: 'Опишите причину (минимум 5 символов)' });
    const dispute = await prisma.$transaction(async (tx) => {
      const d = await tx.serviceDispute.create({ data: { moduleId: 'tutor', requestId: id, raisedBy: req.user.userId, reason: String(reason).trim() } });
      await tx.tutorRequest.update({ where: { id }, data: { status: 'disputed' } });
      return d;
    });
    res.json({ success: true, dispute });
  } catch (err) {
    console.error('Tutor dispute error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /my-responses — мои отклики (для учительской)
router.get('/my-responses', authenticateToken, async (req: any, res: Response) => {
  try {
    const tutorId = req.user.userId;
    const responses = await prisma.tutorResponse.findMany({
      where: { tutorId },
      include: { request: { include: { subject: true, user: { select: { id: true, phone: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    const result = responses.map((r) => {
      const phonesOpen = r.status === 'accepted' && ['in_contact', 'awaiting_confirmation', 'completed'].includes(r.request.status);
      return {
        id: r.id, status: r.status, rate: r.rate, message: r.message, createdAt: r.createdAt,
        request: {
          id: r.request.id, status: r.request.status, grade: r.request.grade,
          subject: r.request.subject, studentPhone: phonesOpen ? r.request.user.phone : null,
        },
      };
    });
    res.json({ success: true, responses: result });
  } catch (err) {
    console.error('My tutor responses error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ПРОФИЛЬ РЕПЕТИТОРА =====================

// GET /profile — мой профиль
router.get('/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    const profile = await prisma.tutorProfile.findUnique({
      where: { userId: req.user.userId },
      include: { subjects: { include: { subject: true } } },
    });
    res.json({ success: true, profile });
  } catch (err) {
    console.error('Tutor profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /profile — создать/обновить профиль
router.post('/profile', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { education, experience, about, formatOnline, formatOffline, offlineCityId, offlineDistricts, ratePerHour, subjects } = req.body;
    const data: any = {
      education: education != null ? String(education).trim() : null,
      experience: experience != null ? String(experience).trim() : null,
      about: about != null ? String(about).trim() : null,
      formatOnline: formatOnline !== false,
      formatOffline: !!formatOffline,
      offlineCityId: offlineCityId != null ? Number(offlineCityId) : null,
      offlineDistricts: offlineDistricts != null ? String(offlineDistricts).trim() : null,
    };
    if (ratePerHour != null) data.ratePerHour = Number(ratePerHour);
    const profile = await prisma.tutorProfile.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data, status: 'pending' },
    });
    if (Array.isArray(subjects)) {
      const rows = subjects.map((s: any) => ({ profileId: profile.id, subjectId: Number(s.subjectId), ratePerHour: Number(s.ratePerHour ?? ratePerHour ?? 1000) }));
      await prisma.tutorSubjectProfile.deleteMany({ where: { profileId: profile.id } });
      if (rows.length) await prisma.tutorSubjectProfile.createMany({ data: rows });
    }
    const full = await prisma.tutorProfile.findUnique({ where: { id: profile.id }, include: { subjects: { include: { subject: true } } } });
    res.json({ success: true, profile: full });
  } catch (err) {
    console.error('Save tutor profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /profile/apply — подать заявку на верификацию
router.post('/profile/apply', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const profile = await prisma.tutorProfile.findUnique({ where: { userId } });
    if (!profile) return res.status(400).json({ success: false, message: 'Сначала создайте профиль репетитора' });
    if (profile.status === 'approved') return res.status(400).json({ success: false, message: 'Вы уже одобренный репетитор' });
    const updated = await prisma.tutorProfile.update({ where: { userId }, data: { status: 'pending' } });
    res.json({ success: true, profile: updated });
  } catch (err) {
    console.error('Tutor apply error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /available-requests — доступные заявки по предметам репетитора
router.get('/available-requests', authenticateToken, async (req: any, res: Response) => {
  try {
    const profile = await getTutorProfile(req.user.userId);
    if (!profile || profile.status !== 'approved') return res.status(403).json({ success: false, message: 'Доступно только одобренным репетиторам' });
    const subjectIds = profile.subjects.map((s) => s.subjectId);
    const requests = await prisma.tutorRequest.findMany({
      where: { subjectId: { in: subjectIds }, status: 'created', userId: { not: req.user.userId } },
      include: { subject: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const responded = await prisma.tutorResponse.findMany({ where: { tutorId: req.user.userId, requestId: { in: requests.map((r) => r.id) } }, select: { requestId: true } });
    const respondedSet = new Set(responded.map((r) => r.requestId));
    res.json({ success: true, requests: requests.map((r) => ({ ...r, responded: respondedSet.has(r.id) })) });
  } catch (err) {
    console.error('Available tutor requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /consent — согласие на передачу телефона
router.get('/consent', authenticateToken, async (req: any, res: Response) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.userId }, select: { phoneShareConsent: true } });
    res.json({ success: true, phoneShareConsent: !!user?.phoneShareConsent });
  } catch (err) {
    console.error('Get tutor consent error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// PUT /consent — обновить согласие на передачу телефона
router.put('/consent', authenticateToken, async (req: any, res: Response) => {
  try {
    const consent = !!req.body.consent;
    await prisma.user.update({ where: { id: req.user.userId }, data: { phoneShareConsent: consent } });
    res.json({ success: true, phoneShareConsent: consent });
  } catch (err) {
    console.error('Update tutor consent error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== ПУБЛИЧНЫЕ РЕПЕТИТОРЫ =====================

const serializeTutor = (p: any) => ({
  id: p.id,
  userId: p.userId,
  phone: p.user?.phone ? `${p.user.phone.slice(0, 2)}*******${p.user.phone.slice(-2)}` : '',
  education: p.education,
  experience: p.experience,
  about: p.about ?? null,
  formatOnline: p.formatOnline ?? true,
  formatOffline: p.formatOffline ?? false,
  subjects: (p.subjects || []).map((sp: any) => ({
    subjectId: sp.subjectId,
    name: sp.subject?.name || '',
    ratePerHour: sp.ratePerHour,
  })),
});

// GET /tutors?subject=ID — одобренные репетиторы по предмету
router.get('/tutors', authenticateToken, async (req: any, res: Response) => {
  try {
    const subjectId = Number(req.query.subject);
    if (!subjectId) return res.status(400).json({ success: false, message: 'Укажите предмет' });
    const profiles = await prisma.tutorProfile.findMany({
      where: { status: 'approved', subjects: { some: { subjectId } } },
      include: { user: { select: { phone: true } }, subjects: { include: { subject: true } } },
      orderBy: { id: 'asc' },
    });
    res.json({ success: true, tutors: profiles.map(serializeTutor) });
  } catch (err) {
    console.error('Tutors by subject error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /tutors/:userId — публичный профиль одобренного репетитора
router.get('/tutors/:userId', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const profile = await prisma.tutorProfile.findUnique({
      where: { userId },
      include: { user: { select: { phone: true } }, subjects: { include: { subject: true } } },
    });
    if (!profile || profile.status !== 'approved') {
      return res.status(404).json({ success: false, message: 'Репетитор не найден' });
    }
    res.json({ success: true, tutor: serializeTutor(profile) });
  } catch (err) {
    console.error('Public tutor profile error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== АЧИВКИ =====================

// GET /achievements — ачивки модуля с sync-пересчётом по факту данных в БД
router.get('/achievements', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    await checkAndUnlockAchievements(userId, 'sync');

    const allAchievements = await prisma.achievement.findMany({
      where: { module: 'tutor' },
      orderBy: { id: 'asc' },
    });
    const unlocked = await prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true, unlockedAt: true },
    });
    const unlockedMap = new Map(unlocked.map(u => [u.achievementId, u.unlockedAt]));
    const result = allAchievements.map(a => ({
      code: a.code,
      title: a.title,
      description: a.description,
      icon: a.icon,
      unlocked: unlockedMap.has(a.id),
      unlockedAt: unlockedMap.get(a.id) ?? null,
    }));
    res.json({ success: true, achievements: result });
  } catch (err) {
    console.error('Tutor achievements error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ===================== АДМИНКА =====================
adminTutorRouter.use(requireAdmin);

// GET /applications — заявки на верификацию (pending-профили)
adminTutorRouter.get('/applications', async (_req: Request, res: Response) => {
  try {
    const applications = await prisma.tutorProfile.findMany({
      where: { status: 'pending' },
      include: { user: { select: { id: true, phone: true } }, subjects: { include: { subject: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, applications });
  } catch (err) {
    console.error('Tutor applications error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /applications/:id/approve — одобрить репетитора (role НЕ меняем)
adminTutorRouter.post('/applications/:id/approve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const profile = await prisma.tutorProfile.findUnique({ where: { id } });
    if (!profile || profile.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.tutorProfile.update({ where: { id }, data: { status: 'approved' } });
    res.json({ success: true, message: 'Репетитор одобрен' });
  } catch (err) {
    console.error('Approve tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /applications/:id/reject — отклонить репетитора
adminTutorRouter.post('/applications/:id/reject', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const profile = await prisma.tutorProfile.findUnique({ where: { id } });
    if (!profile || profile.status !== 'pending') return res.status(400).json({ success: false, message: 'Заявка не найдена или уже обработана' });
    await prisma.tutorProfile.update({ where: { id }, data: { status: 'revoked' } });
    res.json({ success: true, message: 'Заявка отклонена' });
  } catch (err) {
    console.error('Reject tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /users/:userId/master-profile — прямое назначение репетитора
adminTutorRouter.post('/users/:userId/master-profile', async (req: any, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = req.user.userId;
    const { subjects, education, experience, about, formatOnline, formatOffline, offlineCityId, ratePerHour } = req.body;
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    if (!Array.isArray(subjects) || subjects.length === 0) return res.status(400).json({ success: false, message: 'Укажите хотя бы один предмет' });
    const existing = await prisma.tutorProfile.findUnique({ where: { userId } });
    if (existing && existing.status === 'approved') return res.status(409).json({ success: false, message: 'У пользователя уже есть активный профиль репетитора' });
    const rows = subjects.map((s: any) => ({ subjectId: Number(s.subjectId), ratePerHour: Number(s.ratePerHour ?? ratePerHour ?? 1000) }));
    const profile = await prisma.$transaction(async (tx) => {
      const p = await tx.tutorProfile.upsert({
        where: { userId },
        update: { status: 'approved', education: education ?? null, experience: experience ?? null, about: about ?? null, formatOnline: formatOnline !== false, formatOffline: !!formatOffline, offlineCityId: offlineCityId != null ? Number(offlineCityId) : null, ratePerHour: Number(ratePerHour ?? 1000) },
        create: { userId, status: 'approved', education: education ?? null, experience: experience ?? null, about: about ?? null, formatOnline: formatOnline !== false, formatOffline: !!formatOffline, offlineCityId: offlineCityId != null ? Number(offlineCityId) : null, ratePerHour: Number(ratePerHour ?? 1000) },
      });
      await tx.tutorSubjectProfile.deleteMany({ where: { profileId: p.id } });
      await tx.tutorSubjectProfile.createMany({ data: rows.map((r: any) => ({ profileId: p.id, subjectId: r.subjectId, ratePerHour: r.ratePerHour })) });
      await tx.domovoyAuditLog.create({ data: { adminId, action: 'direct_assign_tutor', entityType: 'TutorProfile', entityId: p.id, targetUserId: userId, newData: JSON.stringify({ subjects: rows }), justification: 'Прямое назначение администратором' } });
      return p;
    });
    res.json({ success: true, profileId: profile.id });
  } catch (err) {
    console.error('Direct assign tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /profiles/:id/revoke — отозвать репетитора
adminTutorRouter.post('/profiles/:id/revoke', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const adminId = req.user.userId;
    const { reason } = req.body;
    if (!reason || String(reason).trim().length < 10 || String(reason).trim().length > 500) return res.status(400).json({ success: false, message: 'Причина отзыва: от 10 до 500 символов' });
    const profile = await prisma.tutorProfile.findUnique({ where: { id } });
    if (!profile) return res.status(404).json({ success: false, message: 'Профиль не найден' });
    if (profile.status !== 'approved') return res.status(400).json({ success: false, message: 'Отозвать можно только активный профиль' });
    await prisma.$transaction(async (tx) => {
      await tx.tutorProfile.update({ where: { id }, data: { status: 'revoked' } });
      await tx.domovoyAuditLog.create({ data: { adminId, action: 'revoke_tutor', entityType: 'TutorProfile', entityId: id, targetUserId: profile.userId, justification: String(reason).trim() } });
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Revoke tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /disputes — споры модуля репетиторов
adminTutorRouter.get('/disputes', async (_req: Request, res: Response) => {
  try {
    const disputes = await prisma.serviceDispute.findMany({ where: { moduleId: 'tutor', status: 'open' }, orderBy: { createdAt: 'desc' } });
    const withRequests = await Promise.all(disputes.map(async (d) => {
      const request = await prisma.tutorRequest.findUnique({ where: { id: d.requestId }, include: { subject: true, user: { select: { id: true, phone: true } } } });
      return { ...d, request };
    }));
    res.json({ success: true, disputes: withRequests });
  } catch (err) {
    console.error('Tutor disputes error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /disputes/:id/resolve — решить спор
adminTutorRouter.post('/disputes/:id/resolve', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { resolution, requestStatus } = req.body;
    if (!resolution || String(resolution).trim().length < 5) return res.status(400).json({ success: false, message: 'Опишите решение (минимум 5 символов)' });
    const dispute = await prisma.serviceDispute.findUnique({ where: { id } });
    if (!dispute || dispute.status !== 'open') return res.status(400).json({ success: false, message: 'Спор не найден или уже решён' });
    if (dispute.moduleId !== 'tutor') return res.status(400).json({ success: false, message: 'Спор не относится к модулю репетиторов' });
    await prisma.$transaction(async (tx) => {
      await tx.serviceDispute.update({ where: { id }, data: { status: 'resolved', resolution: String(resolution).trim(), resolvedBy: req.user.userId } });
      if (requestStatus && ['completed', 'cancelled', 'created'].includes(requestStatus)) {
        await tx.tutorRequest.update({ where: { id: dispute.requestId }, data: { status: requestStatus } });
      }
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Resolve tutor dispute error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /statistics — статистика по предметам
adminTutorRouter.get('/statistics', async (_req: Request, res: Response) => {
  try {
    const subjects = await prisma.tutorSubject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
    const stats = await Promise.all(subjects.map(async (s) => {
      const tutors = await prisma.tutorSubjectProfile.count({ where: { subjectId: s.id, profile: { status: 'approved' } } });
      const requests = await prisma.tutorRequest.count({ where: { subjectId: s.id } });
      const completed = await prisma.tutorRequest.count({ where: { subjectId: s.id, status: 'completed' } });
      return { subjectId: s.id, subjectName: s.name, tutors, requests, completed };
    }));
    res.json({ success: true, statistics: stats });
  } catch (err) {
    console.error('Tutor statistics error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// === ПРЕДМЕТЫ (админ) ===
adminTutorRouter.get('/subjects', async (_req: Request, res: Response) => {
  try {
    const subjects = await prisma.tutorSubject.findMany({ orderBy: { name: 'asc' } });
    res.json({ success: true, subjects });
  } catch (err) {
    console.error('Admin tutor subjects error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

adminTutorRouter.post('/subjects', async (req: any, res: Response) => {
  try {
    const { name, parentId } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Укажите название предмета' });
    const trimmed = String(name).trim();
    const exists = await prisma.tutorSubject.findUnique({ where: { name: trimmed } });
    if (exists) return res.status(409).json({ success: false, message: 'Предмет уже существует' });
    const subject = await prisma.tutorSubject.create({ data: { name: trimmed, parentId: parentId != null && parentId !== '' ? Number(parentId) : null } });
    res.json({ success: true, subject });
  } catch (err) {
    console.error('Create tutor subject error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

adminTutorRouter.delete('/subjects/:id', async (req: any, res: Response) => {
  try {
    const id = Number(req.params.id);
    await prisma.tutorSubject.update({ where: { id }, data: { isActive: false } });
    res.json({ success: true });
  } catch (err) {
    console.error('Delete tutor subject error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;
export { adminTutorRouter };
