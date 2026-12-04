import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';

const router = Router();
const prisma = new PrismaClient();

// Модули, участвующие в голосовании (статус development)
const VOTING_MODULES = [
  { id: 'daylabor', title: 'Разнорабочие' },
  { id: 'gruzchiki', title: 'Грузчики и перевозки' },
  { id: 'carpooling', title: 'Попутчики' },
  { id: 'housing', title: 'Аренда и коливинг' },
  { id: 'travel', title: 'Совместные путешествия' },
  { id: 'glamping', title: 'Глэмпинги' },
  { id: 'tutor', title: 'Репетиторы' },
  { id: 'job', title: 'Работа' },
  { id: 'clubs', title: 'Кружки и секции' },
  { id: 'quest', title: 'Квесты-прогулки' },
  { id: 'food', title: 'Готовая еда' },
];

const VOTE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

async function getModulesWithVotes() {
  const counts = await prisma.moduleVote.groupBy({ by: ['moduleId'], _count: { id: true } });
  const countMap = new Map(counts.map(c => [c.moduleId, c._count.id]));
  return VOTING_MODULES
    .map(m => ({ id: m.id, title: m.title, votes: countMap.get(m.id) || 0 }))
    .sort((a, b) => b.votes - a.votes);
}

// GET /api/roadmap/votes — все модули с голосами (сортировка по убыванию)
router.get('/votes', async (_req: Request, res: Response) => {
  try {
    const modules = await getModulesWithVotes();
    res.json({ success: true, modules });
  } catch (err) {
    console.error('Votes list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/roadmap/top-votes — топ-3 модуля
router.get('/top-votes', async (_req: Request, res: Response) => {
  try {
    const topModules = (await getModulesWithVotes()).slice(0, 3);
    res.json({ success: true, topModules });
  } catch (err) {
    console.error('Top votes error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /api/roadmap/vote — проголосовать (не чаще раза в 24 часа на модуль)
router.post('/vote', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const { moduleId } = req.body;
    if (!moduleId || !VOTING_MODULES.some(m => m.id === moduleId)) {
      return res.status(400).json({ success: false, message: 'Неизвестный модуль' });
    }
    const existing = await prisma.moduleVote.findUnique({ where: { userId_moduleId: { userId, moduleId } } });
    const now = Date.now();
    if (existing) {
      const elapsed = now - new Date(existing.createdAt).getTime();
      if (elapsed < VOTE_COOLDOWN_MS) {
        const canChangeAt = new Date(new Date(existing.createdAt).getTime() + VOTE_COOLDOWN_MS).toISOString();
        return res.status(429).json({ success: false, message: 'Изменить решение можно через 24 часа', canChangeAt });
      }
      await prisma.moduleVote.update({ where: { id: existing.id }, data: { createdAt: new Date() } });
    } else {
      await prisma.moduleVote.create({ data: { userId, moduleId } });
    }
    const votes = await prisma.moduleVote.count({ where: { moduleId } });
    res.json({ success: true, votes });
  } catch (err) {
    console.error('Vote error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/roadmap/my-vote?moduleId=... — статус голоса пользователя
router.get('/my-vote', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const moduleId = String(req.query.moduleId || '');
    const existing = await prisma.moduleVote.findUnique({ where: { userId_moduleId: { userId, moduleId } } });
    if (existing && Date.now() - new Date(existing.createdAt).getTime() < VOTE_COOLDOWN_MS) {
      const canChangeAt = new Date(new Date(existing.createdAt).getTime() + VOTE_COOLDOWN_MS).toISOString();
      return res.json({ success: true, voted: true, canChangeAt });
    }
    res.json({ success: true, voted: false });
  } catch (err) {
    console.error('My vote error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// GET /api/roadmap/my-votes — все moduleId, за которые пользователь голосовал (в пределах 24 ч)
router.get('/my-votes', authenticateToken, async (req: any, res: Response) => {
  try {
    const userId = req.user.userId;
    const since = new Date(Date.now() - VOTE_COOLDOWN_MS);
    const votes = await prisma.moduleVote.findMany({ where: { userId, createdAt: { gte: since } }, select: { moduleId: true } });
    res.json({ success: true, moduleIds: votes.map(v => v.moduleId) });
  } catch (err) {
    console.error('My votes error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;