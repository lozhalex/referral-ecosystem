import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { sendPushToUser } from '../utils/pushSender';

// Переписка «Связаться с репетитором» (17.docx).
// Монтируется на /api/tutor ПОСЛЕ основного tutor-роутера.
const router = Router();
const prisma = new PrismaClient();

const maskPhone = (p: string) => (p ? `${p.slice(0, 2)}*******${p.slice(-2)}` : '');

const approvedTutorProfile = (userId: number) =>
  prisma.tutorProfile.findUnique({ where: { userId }, include: { subjects: { include: { subject: true } } } })
    .then((p) => (p && p.status === 'approved' ? p : null));

// POST /:userId/messages — сообщение репетитору (анти-спам: ≤5 сообщений ученика/репетитор/сутки, 5 диалогов/сутки)
router.post('/:userId/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const tutorUserId = Number(req.params.userId);
    const studentId = req.user.userId;
    const { text, subjectId } = req.body;

    const tutorProfile = await approvedTutorProfile(tutorUserId);
    if (!tutorProfile) return res.status(404).json({ success: false, message: 'Репетитор не найден или не одобрен' });

    const clean = String(text || '').trim();
    if (clean.length < 10 || clean.length > 500) {
      return res.status(400).json({ success: false, message: 'Сообщение: от 10 до 500 символов' });
    }

    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    // Считаем только сообщения ученика — ответы репетитора не расходуют лимит
    const messagesToThisTutor = await prisma.tutorMessage.count({
      where: { studentId, tutorUserId, isFromTutor: false, createdAt: { gte: last24h } },
    });
    if (messagesToThisTutor >= 5) {
      return res.status(429).json({ success: false, message: 'Вы уже отправили 5 сообщений этому репетитору сегодня. Подождите до завтра или дождитесь ответа.' });
    }
    const uniqueTutors = await prisma.tutorMessage.findMany({
      where: { studentId, createdAt: { gte: last24h } },
      select: { tutorUserId: true },
      distinct: ['tutorUserId'],
    });
    if (uniqueTutors.length >= 5) {
      return res.status(429).json({ success: false, message: 'Вы уже начали максимум диалогов сегодня (5). Попробуйте завтра.' });
    }

    let subject: { id: number; name: string } | null = null;
    if (subjectId != null) {
      subject = await prisma.tutorSubject.findUnique({ where: { id: Number(subjectId) }, select: { id: true, name: true } });
      if (!subject) return res.status(400).json({ success: false, message: 'Предмет не найден' });
    } else if (tutorProfile.subjects.length > 0) {
      subject = { id: tutorProfile.subjects[0].subjectId, name: tutorProfile.subjects[0].subject.name };
    }

    const message = await prisma.tutorMessage.create({
      data: { studentId, tutorUserId, subjectId: subject?.id ?? null, text: clean, isFromTutor: false },
    });
    await sendPushToUser(tutorUserId, 'Репетиторы', `Новое сообщение от ученика: ${subject?.name || 'без предмета'}`);
    res.json({ success: true, message });
  } catch (err) {
    console.error('Tutor message send error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /messages — диалоги: tutorDialogs (если одобренный репетитор) + studentDialogs
router.get('/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const me = req.user.userId;
    const tutorProfile = await approvedTutorProfile(me);
    const messages = await prisma.tutorMessage.findMany({
      where: { OR: [{ studentId: me }, { tutorUserId: me }] },
      include: {
        student: { select: { id: true, phone: true } },
        tutor: { select: { id: true, phone: true } },
        subject: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const buildDialogs = (rows: typeof messages, counterpart: (m: typeof messages[number]) => { id: number; phone: string }) => {
      const map = new Map<number, any>();
      for (const m of rows) {
        const other = counterpart(m);
        let d = map.get(other.id);
        if (!d) {
          d = {
            userId: other.id,
            phone: maskPhone(other.phone),
            subjectId: null as number | null,
            subject: null as string | null,
            lastMessage: '',
            lastCreatedAt: m.createdAt,
            messagesCount: 0,
            hasUnread: false,
            hasReply: false,
          };
          map.set(other.id, d);
        }
        d.lastMessage = m.text;
        d.lastCreatedAt = m.createdAt;
        d.messagesCount++;
        if (m.subjectId && !d.subjectId) {
          d.subjectId = m.subjectId;
          d.subject = m.subject?.name || null;
        }
        if (!m.isFromTutor) d.hasUnread = true;
        if (m.isFromTutor) d.hasReply = true;
      }
      return [...map.values()].sort((a, b) => new Date(b.lastCreatedAt).getTime() - new Date(a.lastCreatedAt).getTime());
    };

    const tutorDialogs = tutorProfile
      ? buildDialogs(messages.filter((m) => m.tutorUserId === me), (m) => m.student)
      : [];
    const studentDialogs = buildDialogs(messages.filter((m) => m.studentId === me), (m) => m.tutor);
    res.json({ success: true, tutorDialogs, studentDialogs, isTutor: !!tutorProfile });
  } catch (err) {
    console.error('Tutor dialogs error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /:userId/messages — лента диалога (только участники), createdAt asc
router.get('/:userId/messages', authenticateToken, async (req: any, res: Response) => {
  try {
    const me = req.user.userId;
    const other = Number(req.params.userId);
    const messages = await prisma.tutorMessage.findMany({
      where: {
        OR: [
          { studentId: me, tutorUserId: other },
          { studentId: other, tutorUserId: me },
        ],
      },
      include: { subject: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    if (messages.length === 0) return res.status(404).json({ success: false, message: 'Диалог не найден' });
    res.json({
      success: true,
      messages: messages.map((m) => ({
        id: m.id,
        text: m.text,
        isFromTutor: m.isFromTutor,
        fromUserId: m.isFromTutor ? m.tutorUserId : m.studentId,
        subjectId: m.subjectId,
        subject: m.subject?.name || null,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    console.error('Tutor dialog feed error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:userId/messages/reply — ответ репетитора ученику (studentId в теле)
router.post('/:userId/messages/reply', authenticateToken, async (req: any, res: Response) => {
  try {
    const tutorUserId = Number(req.params.userId);
    const callerId = req.user.userId;
    if (callerId !== tutorUserId) {
      return res.status(403).json({ success: false, message: 'Отвечать может только репетитор этого диалога' });
    }
    const { text, studentId } = req.body;
    const student = Number(studentId);
    if (!student) return res.status(400).json({ success: false, message: 'Укажите ученика (studentId)' });
    const clean = String(text || '').trim();
    if (clean.length < 10 || clean.length > 500) {
      return res.status(400).json({ success: false, message: 'Ответ: от 10 до 500 символов' });
    }
    const dialog = await prisma.tutorMessage.findMany({
      where: { studentId: student, tutorUserId },
      orderBy: { createdAt: 'asc' },
      include: { subject: { select: { id: true, name: true } } },
    });
    if (dialog.length === 0) return res.status(404).json({ success: false, message: 'Диалог не найден' });
    const subject = dialog.find((m) => m.subjectId)?.subject || null;
    const message = await prisma.tutorMessage.create({
      data: { studentId: student, tutorUserId, subjectId: subject?.id ?? null, text: clean, isFromTutor: true },
    });
    await sendPushToUser(student, 'Репетиторы', `Репетитор ответил по предмету ${subject?.name || 'без предмета'}`);
    res.json({ success: true, message });
  } catch (err) {
    console.error('Tutor reply error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;
