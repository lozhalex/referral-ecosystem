// 🆕 24.docx: модерация заявок на представительство дома
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middleware/authenticateToken';
import { requireAdmin } from '../middleware/requireAdmin';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken);
router.use(requireAdmin);

// GET / — список заявок (адрес, город, телефон заявителя, дата, статус)
router.get('/', async (req: Request, res: Response) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const houses = await prisma.house.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        city: { select: { name: true } },
        representatives: {
          include: { user: { select: { id: true, phone: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      take: 200,
    });
    const rows = houses.map((h) => {
      const applicant = h.representatives[0];
      let apartmentCount = 0;
      try {
        const arr = JSON.parse(h.apartmentNumbers);
        apartmentCount = Array.isArray(arr) ? arr.length : 0;
      } catch { /* пустой список */ }
      return {
        id: h.id,
        address: h.address,
        city: h.city.name,
        managementCompany: h.managementCompany,
        apartmentCount,
        applicantPhone: applicant?.user.phone ?? null,
        applicantId: applicant?.user.id ?? null,
        createdAt: h.createdAt,
        status: h.status,
        reason: applicant?.reason ?? null,
      };
    });
    res.json({ success: true, houses: rows });
  } catch (err) {
    console.error('Admin houses list error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/approve — одобрить заявку
router.post('/:id/approve', async (req: Request, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const house = await prisma.house.findUnique({
      where: { id: houseId },
      include: { representatives: true },
    });
    if (!house) return res.status(404).json({ success: false, message: 'Дом не найден' });
    if (house.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    }
    const applicant = house.representatives[0];
    if (!applicant) return res.status(400).json({ success: false, message: 'У дома нет заявителя' });

    // Один пользователь — один дом
    const otherApproved = await prisma.houseRepresentative.findFirst({
      where: { userId: applicant.userId, status: 'approved', houseId: { not: houseId } },
    });
    if (otherApproved) {
      return res.status(400).json({ success: false, message: 'Заявитель уже является представителем другого дома' });
    }

    await prisma.$transaction([
      prisma.house.update({ where: { id: houseId }, data: { status: 'approved' } }),
      prisma.houseRepresentative.update({ where: { id: applicant.id }, data: { status: 'approved' } }),
    ]);
    res.json({ success: true });
  } catch (err) {
    console.error('Admin house approve error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// POST /:id/reject — отклонить заявку
router.post('/:id/reject', async (req: Request, res: Response) => {
  try {
    const houseId = Number(req.params.id);
    const reason = req.body.reason ? String(req.body.reason).trim().slice(0, 500) : null;
    const house = await prisma.house.findUnique({
      where: { id: houseId },
      include: { representatives: true },
    });
    if (!house) return res.status(404).json({ success: false, message: 'Дом не найден' });
    if (house.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Заявка уже обработана' });
    }
    const applicant = house.representatives[0];
    await prisma.$transaction([
      prisma.house.update({ where: { id: houseId }, data: { status: 'rejected' } }),
      ...(applicant
        ? [prisma.houseRepresentative.update({ where: { id: applicant.id }, data: { status: 'rejected', reason } })]
        : []),
    ]);
    res.json({ success: true });
  } catch (err) {
    console.error('Admin house reject error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

export default router;