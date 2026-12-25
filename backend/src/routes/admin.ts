import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAdmin } from '../middleware/requireAdmin';
import { protectFounder } from '../middleware/protectFounder';
import { authenticateToken } from '../middleware/authenticateToken';
import bcrypt from 'bcryptjs';
import { protectSelf } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticateToken);

const SUPER_ADMIN_PHONE = '+79274204313';
const ADMIN_PHONE = '+79503278027';

const safeParse = (str: string | null): any => {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
};

const checkForCycle = async (tx: any, targetUserId: number, newReferredById: number): Promise<boolean> => {
  if (newReferredById === null) return false;
  const queue: number[] = [newReferredById];
  const visited = new Set<number>();
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (currentId === targetUserId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    const children = await tx.user.findMany({
      where: { referredById: currentId },
      select: { id: true }
    });
    for (const child of children) {
      queue.push(child.id);
    }
  }
  return false;
};

// ==========================================
// ПОЛЬЗОВАТЕЛИ
// ==========================================
router.get('/users', requireAdmin, async (req: Request, res: Response) => {
  try {
    const phoneFilter = req.query.phone as string | undefined;
    const where = phoneFilter ? { phone: { contains: phoneFilter.replace(/\D/g, '') } } : {};
    const users = await prisma.user.findMany({
      where,
      include: {
        wallet: { select: { balance: true } },
        _count: { select: { referrals: true } },
        housingMasterProfile: { select: { status: true } },
        masters: { select: { id: true } },
        eventsAsController: { select: { id: true } },
        eventOrganizer: { select: { status: true } },  // 🆕
        tutorProfile: { select: { status: true } }     // 🆕
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
    const result = users.map(u => ({
      id: u.id,
      phone: u.phone,
      role: u.role,
      rcbTariff: u.rcbTariff,
      subscriptionPaid: u.subscriptionPaid,
      isFounder: u.isFounder,
      balance: u.wallet?.balance ?? 0,
      referralCount: u._count.referrals,
      createdAt: u.createdAt,
      housingMasterStatus: u.housingMasterProfile?.status ?? null,
      mastersCount: u.masters.length,
      controllerCount: u.eventsAsController.length,
      eventOrganizerStatus: u.eventOrganizer?.status ?? null,  // 🆕
      tutorProfileStatus: u.tutorProfile?.status ?? null       // 🆕
    }));
    res.json({ success: true, users: result });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/users/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        wallet: { include: { transactions: { orderBy: { createdAt: 'desc' }, take: 50 } } },
        referredBy: { select: { id: true, phone: true } },
        referrals: { select: { id: true, phone: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
        housingMasterProfile: { select: { id: true, status: true, cityId: true } },
        masters: { select: { id: true, name: true } },
        eventsAsController: { select: { id: true, eventId: true } },
        scannedTickets: { select: { id: true } },
        housingApplications: { where: { status: 'pending' }, select: { id: true, status: true } },
        eventOrganizer: true,
        tutorProfile: { select: { id: true, status: true } }
      }
    });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    res.json({
      success: true,
      user: {
        id: user.id,
        phone: user.phone,
        role: user.role,
        subscriptionPaid: user.subscriptionPaid,
        rcbTariff: user.rcbTariff,
        isFounder: user.isFounder,
        createdAt: user.createdAt,
        balance: user.wallet?.balance ?? 0,
        referredBy: user.referredBy,
        referrals: user.referrals,
        transactions: user.wallet?.transactions ?? [],
        housingMasterProfile: user.housingMasterProfile,
        masters: user.masters,
        eventsAsController: user.eventsAsController,
        scannedTicketsCount: user.scannedTickets.length,
        pendingHousingApplication: user.housingApplications[0] ?? null,
        eventOrganizer: user.eventOrganizer,
        tutorProfile: user.tutorProfile
      }
    });
  } catch (err) {
    console.error('Admin user detail error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/users/:id/wallet/adjust', requireAdmin, protectFounder, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const { amount, type, description, referenceId } = req.body;
    if (typeof amount !== 'number' || amount === 0) {
      return res.status(400).json({ success: false, message: 'Сумма должна быть числом и не равна 0' });
    }
    if (typeof description !== 'string' || description.trim().length < 10) {
      return res.status(400).json({ success: false, message: 'Описание обязательно и минимум 10 символов' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { wallet: true } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    let walletId = user.wallet?.id;
    if (!walletId) {
      const newWallet = await prisma.wallet.create({ data: { userId: user.id, balance: 0 } });
      walletId = newWallet.id;
    }
    await prisma.$transaction(async (tx) => {
      const updatedWallet = await tx.wallet.update({
        where: { id: walletId, ...(amount < 0 ? { balance: { gte: Math.abs(amount) } } : {}) },
        data: { balance: { increment: amount } }
      });
      if (!updatedWallet && amount < 0) {
        throw new Error('Недостаточно средств на балансе для списания');
      }
      await tx.transaction.create({
        data: {
          walletId,
          amount,
          type: type || 'MANUAL_ADJUSTMENT',
          description: description.trim(),
          referenceId: referenceId || null,
          status: 'AVAILABLE'
        }
      });
    });
    console.log(`[ADMIN ACTION] Admin adjusted wallet of user ${userId} by ${amount}.`);
    res.json({ success: true, message: 'Баланс успешно обновлен' });
  } catch (err: any) {
    console.error('Admin wallet adjust error:', err);
    if (err.message === 'Недостаточно средств на балансе для списания') {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Ошибка сервера при изменении баланса' });
  }
});

// ==========================================
// УПРАВЛЕНИЕ РОЛЯМИ И ПАРОЛЯМИ
// ==========================================
router.put('/users/:id/role', requireAdmin, protectFounder, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const { role } = req.body;
    const admin = (req as any).user!;
    const adminId = admin.userId;
    const validRoles = ['user', 'admin', 'SUPER_ADMIN'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ success: false, message: 'Недопустимая роль. Базовые роли: user, admin, SUPER_ADMIN.' });
    }
    if (role === 'SUPER_ADMIN' && admin.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Назначить SUPER_ADMIN может только SUPER_ADMIN.' });
    }
    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    if (targetUser.phone === SUPER_ADMIN_PHONE || targetUser.phone === ADMIN_PHONE) {
      return res.status(403).json({ success: false, message: 'Нельзя изменить роль защищённого администратора.' });
    }
    if (targetUser.role === 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Роль SUPER_ADMIN не может быть изменена.' });
    }
    const oldRole = targetUser.role;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { role, tokenVersion: { increment: 1 } }
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'change_role',
          oldData: JSON.stringify({ role: oldRole }),
          newData: JSON.stringify({ role, reason: req.body.reason || 'Без причины' })
        }
      });
    });
    res.json({ success: true, message: `Роль успешно изменена на ${role}` });
  } catch (err) {
    console.error('Admin role change error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при смене роли' });
  }
});

router.post('/users/:id/reset-password', requireAdmin, protectFounder, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const adminId = (req as any).user!.userId;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    if (user.phone === SUPER_ADMIN_PHONE || user.phone === ADMIN_PHONE) {
      return res.status(403).json({ success: false, message: 'Нельзя сбросить пароль защищённого администратора' });
    }
    const newPassword = Math.floor(100000 + Math.random() * 900000).toString();
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash, tokenVersion: { increment: 1 } }
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'PASSWORD_RESET',
          oldData: null,
          newData: JSON.stringify({ message: 'Пароль сброшен администратором' })
        }
      });
    });
    res.json({ success: true, message: 'Пароль успешно сброшен', newPassword });
  } catch (err) {
    console.error('Admin password reset error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера при сбросе пароля' });
  }
});

// ==========================================
// ДЕРЕВО РЕФЕРАЛОВ И АУДИТ
// ==========================================
router.post('/tree/move', requireAdmin, protectFounder, async (req: Request, res: Response) => {
  try {
    const { targetUserId, newReferredById } = req.body;
    const adminId = (req as any).user!.userId;
    if (targetUserId === undefined || newReferredById === undefined) {
      return res.status(400).json({ success: false, message: 'targetUserId и newReferredById обязательны' });
    }
    if (targetUserId === newReferredById) {
      return res.status(400).json({ success: false, message: 'Пользователь не может быть своим собственным реферером' });
    }
    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) return res.status(404).json({ success: false, message: 'Целевой пользователь не найден' });
    if (newReferredById !== null) {
      const newReferrer = await prisma.user.findUnique({ where: { id: newReferredById } });
      if (!newReferrer) return res.status(404).json({ success: false, message: 'Новый реферер не найден' });
      const willCreateCycle = await checkForCycle(prisma, targetUserId, newReferredById);
      if (willCreateCycle) {
        return res.status(400).json({ success: false, message: 'Ошибка: нельзя переместить пользователя под его собственного потомка.' });
      }
    }
    const oldReferredById = targetUser.referredById;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: targetUserId }, data: { referredById: newReferredById === null ? null : newReferredById } });
      if (oldReferredById !== null) {
        await tx.user.update({ where: { id: oldReferredById }, data: { referralCount: { decrement: 1 } } });
      }
      if (newReferredById !== null) {
        await tx.user.update({ where: { id: newReferredById }, data: { referralCount: { increment: 1 } } });
      }
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId,
          action: 'MOVE',
          oldData: JSON.stringify({ referredById: oldReferredById }),
          newData: JSON.stringify({ referredById: newReferredById })
        }
      });
    });
    res.json({ success: true, message: 'Реферер успешно изменен' });
  } catch (err: any) {
    console.error('Admin tree move error:', err);
    res.status(500).json({ success: false, message: err.message || 'Ошибка сервера' });
  }
});

router.get('/tree/logs', requireAdmin, async (req: Request, res: Response) => {
  try {
    const logs = await prisma.treeAuditLog.findMany({
      include: {
        admin: { select: { id: true, phone: true } },
        targetUser: { select: { id: true, phone: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 200
    });
    const formattedLogs = logs.map(log => ({
      id: log.id,
      adminPhone: log.admin.phone,
      targetPhone: log.targetUser?.phone || 'ВСЕ',
      action: log.action,
      oldData: safeParse(log.oldData),
      newData: safeParse(log.newData),
      createdAt: log.createdAt
    }));
    res.json({ success: true, logs: formattedLogs });
  } catch (err) {
    console.error('Admin tree logs error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/tree/logs/export', requireAdmin, async (req: Request, res: Response) => {
  try {
    const logs = await prisma.treeAuditLog.findMany({
      include: {
        admin: { select: { phone: true } },
        targetUser: { select: { phone: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    const csvRows: string[][] = [['ID', 'Дата', 'Админ', 'Целевой пользователь', 'Действие', 'Старые данные', 'Новые данные']];
    logs.forEach(log => {
      csvRows.push([
        String(log.id),
        log.createdAt.toISOString(),
        log.admin.phone,
        log.targetUser?.phone || 'ВСЕ',
        log.action,
        log.oldData || '',
        log.newData || ''
      ]);
    });
    const csvContent = csvRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=tree_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`);
    res.send('\uFEFF' + csvContent);
  } catch (err) {
    console.error('Admin tree export error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/tree/export', requireAdmin, async (req: Request, res: Response) => {
  try {
    const treeData = await prisma.user.findMany({
      select: { id: true, phone: true, referredById: true }
    });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=tree_backup_${new Date().toISOString().slice(0, 10)}.json`);
    res.json(treeData);
  } catch (err) {
    console.error('Admin tree backup error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/tree/import', requireAdmin, async (req: Request, res: Response) => {
  try {
    const treeData = req.body;
    const adminId = (req as any).user!.userId;
    if (!Array.isArray(treeData)) {
      return res.status(400).json({ success: false, message: 'Неверный формат данных' });
    }
    const nodeMap = new Map<number, number | null>();
    treeData.forEach(node => nodeMap.set(node.id, node.referredById));
    for (const node of treeData) {
      let current = node.id;
      const visited = new Set<number>();
      while (current !== null) {
        if (visited.has(current)) {
          return res.status(400).json({ success: false, message: `Обнаружена циклическая ссылка (ID ${current}). Импорт отменен.` });
        }
        visited.add(current);
        current = nodeMap.get(current) ?? null;
      }
    }
    const userIdsInDb = await prisma.user.findMany({ select: { id: true } });
    const validIds = new Set(userIdsInDb.map(u => u.id));
    for (const node of treeData) {
      if (node.referredById !== null && !validIds.has(node.referredById)) {
        return res.status(400).json({ success: false, message: `Ссылка на несуществующего реферера ID ${node.referredById}` });
      }
    }
    await prisma.$transaction(async (tx) => {
      const targetIds = treeData.map(n => n.id);
      const oldReferrers = await tx.user.findMany({ where: { id: { in: targetIds } }, select: { id: true } });
      for (const ref of oldReferrers) {
        await tx.user.update({ where: { id: ref.id }, data: { referralCount: 0 } });
      }
      for (const node of treeData) {
        await tx.user.update({ where: { id: node.id }, data: { referredById: node.referredById } });
        if (node.referredById !== null) {
          await tx.user.update({ where: { id: node.referredById }, data: { referralCount: { increment: 1 } } });
        }
      }
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: null,
          action: 'IMPORT',
          oldData: null,
          newData: JSON.stringify(treeData)
        }
      });
    });
    res.json({ success: true, message: `Дерево успешно восстановлено (${treeData.length} узлов)` });
  } catch (err: any) {
    console.error('Admin tree import error:', err);
    res.status(500).json({ success: false, message: err.message || 'Ошибка сервера' });
  }
});

// ==========================================
// ЗАЯВКИ РЦБ
// ==========================================
router.get('/rcb-requests', requireAdmin, async (req: Request, res: Response) => {
  try {
    const requests = await prisma.user.findMany({
      where: { rcbPaymentRequested: true, rcbTariff: { not: 'smart' } },
      select: { id: true, phone: true, rcbCode: true, rcbReferralLink: true, createdAt: true },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, requests });
  } catch (err) {
    console.error('Admin rcb requests error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/rcb-requests/:id/approve', requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const adminId = (req as any).user!.userId;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { rcbTariff: 'smart', rcbPaymentRequested: false, role: 'partner' }
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'RCB_APPROVE',
          oldData: JSON.stringify({ rcbTariff: 'free' }),
          newData: JSON.stringify({ rcbTariff: 'smart', role: 'partner' })
        }
      });
    });
    res.json({ success: true, message: 'Пользователь успешно переведен в статус Партнера РЦБ' });
  } catch (err) {
    console.error('Admin rcb approve error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// МОДУЛЬ AUTOHELPER (Администрирование)
// ==========================================
router.get('/auto/cars', requireAdmin, async (req: Request, res: Response) => {
  try {
    const cars = await prisma.car.findMany({
      where: { isDeleted: false },
      include: { user: { select: { phone: true, id: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, cars });
  } catch (err) {
    console.error('Admin auto cars error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/auto/records', requireAdmin, async (req: Request, res: Response) => {
  try {
    const records = await prisma.serviceRecord.findMany({
      include: {
        user: { select: { phone: true, id: true } },
        car: { select: { marka: true, model: true, gosnomer: true } },
        author: { select: { phone: true } }
      },
      orderBy: { date: 'desc' }
    });
    res.json({ success: true, records });
  } catch (err) {
    console.error('Admin auto records error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.put('/auto/records/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const recordId = Number(req.params.id);
    const { date, mileage, category, work, cost, comment } = req.body;
    const adminId = (req as any).user!.userId;
    const originalRecord = await prisma.serviceRecord.findUnique({
      where: { id: recordId },
      include: { user: { select: { id: true } } }
    });
    if (!originalRecord) {
      return res.status(404).json({ success: false, message: 'Запись не найдена' });
    }
    const updatedRecord = await prisma.serviceRecord.update({
      where: { id: recordId },
      data: {
        date: date || originalRecord.date,
        mileage: Number(mileage) || originalRecord.mileage,
        category: category || originalRecord.category,
        work: work || originalRecord.work,
        cost: Number(cost) || originalRecord.cost,
        comment: comment || originalRecord.comment
      }
    });
    await prisma.treeAuditLog.create({
      data: {
        adminId,
        targetUserId: originalRecord.userId,
        action: 'UPDATE_SERVICE_RECORD',
        oldData: JSON.stringify(originalRecord),
        newData: JSON.stringify(updatedRecord)
      }
    });
    res.json({ success: true, record: updatedRecord });
  } catch (err) {
    console.error('Admin auto update record error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.delete('/auto/records/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const recordId = Number(req.params.id);
    const adminId = (req as any).user!.userId;
    const originalRecord = await prisma.serviceRecord.findUnique({
      where: { id: recordId },
      include: { user: { select: { id: true } } }
    });
    if (!originalRecord) {
      return res.status(404).json({ success: false, message: 'Запись не найдена' });
    }
    await prisma.serviceRecord.delete({ where: { id: recordId } });
    await prisma.treeAuditLog.create({
      data: {
        adminId,
        targetUserId: originalRecord.userId,
        action: 'DELETE_SERVICE_RECORD',
        oldData: JSON.stringify(originalRecord),
        newData: 'DELETED'
      }
    });
    res.json({ success: true, message: 'Запись удалена' });
  } catch (err) {
    console.error('Admin auto delete record error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 🆕 Назначение мастера СТО (модульная роль через таблицу Master)
router.post('/auto/users/:userId/master', requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = (req as any).user!.userId;
    const { name, contact } = req.body;
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Укажите имя мастера (минимум 2 символа)' });
    }
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    await prisma.$transaction(async (tx) => {
      await tx.master.deleteMany({ where: { userId } });
      await tx.master.create({
        data: { userId, name: String(name).trim(), contact: contact ? String(contact).trim() : '' },
      });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'ASSIGN_MASTER_STO',
          oldData: null,
          newData: JSON.stringify({ name: String(name).trim(), contact: contact ? String(contact).trim() : '' }),
        },
      });
    });
    res.json({ success: true, message: 'Мастер СТО назначен' });
  } catch (err) {
    console.error('Assign master STO error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// 🆕 Отзыв мастера СТО
router.delete('/auto/users/:userId/master', requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    const adminId = (req as any).user!.userId;
    const existing = await prisma.master.findFirst({ where: { userId } });
    if (!existing) return res.status(400).json({ success: false, message: 'Пользователь не является мастером СТО' });
    await prisma.$transaction(async (tx) => {
      await tx.master.deleteMany({ where: { userId } });
      await tx.treeAuditLog.create({
        data: {
          adminId,
          targetUserId: userId,
          action: 'REVOKE_MASTER_STO',
          oldData: JSON.stringify({ name: existing.name }),
          newData: null,
        },
      });
    });
    res.json({ success: true, message: 'Мастер СТО отозван' });
  } catch (err) {
    console.error('Revoke master STO error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// ВИЗУАЛЬНОЕ ДЕРЕВО РЕФЕРАЛОВ
// ==========================================
interface TreeNode {
  id: number;
  phone: string;
  role: string;
  referralCount: number;
  totalDescendants: number;
  balance: number;
  subscriptionPaid: boolean;
  children: TreeNode[];
  hasMore: boolean;
}

const countDescendants = async (tx: any, userId: number): Promise<number> => {
  const kids = await tx.user.findMany({ where: { referredById: userId }, select: { id: true } });
  let count = kids.length;
  for (const kid of kids) {
    count += await countDescendants(tx, kid.id);
  }
  return count;
};

const buildTreeNode = async (
  tx: any,
  userId: number,
  currentDepth: number,
  maxDepth: number,
  allUsersMap: Map<number, any>
): Promise<TreeNode> => {
  const user = allUsersMap.get(userId);
  const children = await tx.user.findMany({
    where: { referredById: userId },
    select: { id: true }
  });
  const hasMore = currentDepth >= maxDepth && children.length > 0;
  const childrenToProcess = hasMore ? [] : children;
  const childNodes: TreeNode[] = [];
  for (const child of childrenToProcess) {
    const childNode = await buildTreeNode(tx, child.id, currentDepth + 1, maxDepth, allUsersMap);
    childNodes.push(childNode);
  }
  const totalDescendants = await countDescendants(tx, userId);
  return {
    id: user.id,
    phone: user.phone,
    role: user.role,
    referralCount: children.length,
    totalDescendants,
    balance: user.wallet?.balance || 0,
    subscriptionPaid: user.subscriptionPaid,
    children: childNodes,
    hasMore
  };
};

router.get('/tree/visual', requireAdmin, async (req: Request, res: Response) => {
  try {
    const depth = Number(req.query.depth) || 3;
    const searchPhone = req.query.searchPhone as string | undefined;
    const allUsers = await prisma.user.findMany({
      include: { wallet: { select: { balance: true } } }
    });
    const allUsersMap = new Map<number, any>();
    allUsers.forEach(u => allUsersMap.set(u.id, u));
    if (searchPhone) {
      const targetUser = allUsers.find(u => u.phone.includes(searchPhone.replace(/\D/g, '')));
      if (!targetUser) {
        return res.json({ success: true, tree: [], stats: null, message: 'Пользователь не найден' });
      }
      const path: number[] = [];
      let current = targetUser.id;
      while (current !== null) {
        path.unshift(current);
        const user = allUsersMap.get(current);
        current = user?.referredById || null;
      }
      const rootNodes: TreeNode[] = [];
      for (const rootNodeId of path) {
        const rootNode = await buildTreeNode(prisma, rootNodeId, 0, depth, allUsersMap);
        rootNodes.push(rootNode);
      }
      res.json({ success: true, tree: rootNodes, stats: null });
    } else {
      const rootUsers = allUsers.filter(u => u.referredById === null);
      const rootNodes: TreeNode[] = [];
      for (const root of rootUsers) {
        const rootNode = await buildTreeNode(prisma, root.id, 0, depth, allUsersMap);
        rootNodes.push(rootNode);
      }
      const totalUsers = allUsers.length;
      const paidMembers = allUsers.filter(u => u.subscriptionPaid).length;
      const founders = allUsers.filter(u => u.isFounder).length;
      const getMaxDepth = async (uid: number): Promise<number> => {
        const kids = await prisma.user.findMany({ where: { referredById: uid }, select: { id: true } });
        if (kids.length === 0) return 0;
        const depths = await Promise.all(kids.map(k => getMaxDepth(k.id)));
        return 1 + Math.max(...depths);
      };
      const depths = await Promise.all(rootUsers.map(r => getMaxDepth(r.id)));
      const maxDepth = depths.length > 0 ? Math.max(...depths) : 0;
      const topByDirect = allUsers
        .map(u => ({ phone: u.phone, count: u.referralCount }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      const topByTotal = await Promise.all(
        allUsers.map(async u => ({
          phone: u.phone,
          count: await countDescendants(prisma, u.id)
        }))
      );
      topByTotal.sort((a, b) => b.count - a.count);
      const stats = {
        totalUsers,
        maxDepth,
        paidMembers,
        founders,
        topByDirect: topByDirect.slice(0, 5),
        topByTotal: topByTotal.slice(0, 5)
      };
      res.json({ success: true, tree: rootNodes, stats });
    }
  } catch (err) {
    console.error('Admin tree visual error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// ЭКСПОРТ/ИМПОРТ ДАННЫХ
// ==========================================
router.get('/export/users', requireAdmin, async (req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      include: {
        wallet: {
          include: {
            transactions: {
              orderBy: { createdAt: 'desc' }
            }
          }
        },
        referredBy: { select: { id: true, phone: true } },
        referrals: { select: { id: true, phone: true } }
      }
    });
    const exportData = users.map(u => ({
      id: u.id,
      phone: u.phone,
      role: u.role,
      subscriptionPaid: u.subscriptionPaid,
      isFounder: u.isFounder,
      balance: u.wallet?.balance || 0,
      transactions: u.wallet?.transactions || [],
      referredById: u.referredById,
      referredByPhone: u.referredBy?.phone || null,
      referralCount: u.referrals.length
    }));
    res.json({ success: true, users: exportData });
  } catch (err) {
    console.error('Export users error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/export/cars', requireAdmin, async (req: Request, res: Response) => {
  try {
    const cars = await prisma.car.findMany({
      where: { isDeleted: false },
      include: {
        user: { select: { id: true, phone: true } },
        records: {
          orderBy: { date: 'desc' },
          include: {
            author: { select: { phone: true } }
          }
        }
      }
    });
    const exportData = cars.map(c => ({
      id: c.id,
      userId: c.userId,
      userPhone: c.user.phone,
      marka: c.marka,
      model: c.model,
      year: c.year,
      gosnomer: c.gosnomer,
      vin: c.vin,
      mileage: c.mileage,
      records: c.records
    }));
    res.json({ success: true, cars: exportData });
  } catch (err) {
    console.error('Export cars error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/export/events', requireAdmin, async (req: Request, res: Response) => {
  try {
    const events = await prisma.event.findMany({
      include: {
        tickets: {
          include: {
            user: { select: { id: true, phone: true } },
            scannedBy: { select: { id: true, phone: true } }
          }
        },
        controllers: {
          include: {
            user: { select: { id: true, phone: true, role: true } }
          }
        }
      },
      orderBy: { eventDate: 'desc' }
    });
    // 🆕 26.docx (бэкап): клубы и клубные билеты (у них eventId=null, в events.tickets не попадают)
    const [clubs, clubMembers, clubEvents, clubTickets] = await Promise.all([
      prisma.club.findMany({ orderBy: { id: 'asc' } }),
      prisma.clubMember.findMany({ orderBy: { id: 'asc' } }),
      prisma.clubEvent.findMany({ orderBy: { id: 'asc' } }),
      prisma.ticket.findMany({
        where: { clubEventId: { not: null } },
        include: {
          user: { select: { id: true, phone: true } },
          scannedBy: { select: { id: true, phone: true } }
        },
        orderBy: { id: 'asc' },
      }),
    ]);
    res.json({ success: true, events, clubs, clubMembers, clubEvents, clubTickets });
  } catch (err) {
    console.error('Export events error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.get('/export/domovoy', requireAdmin, async (req: Request, res: Response) => {
  try {
    const [apartments, meters, readings, userAchievements, houses, houseRepresentatives, houseApartmentLinks] = await Promise.all([
      prisma.apartment.findMany({ orderBy: { id: 'asc' } }),
      prisma.meter.findMany({ orderBy: { id: 'asc' } }),
      prisma.meterReading.findMany({ orderBy: { id: 'asc' } }),
      prisma.userAchievement.findMany({ where: { achievement: { module: 'zhkh' } }, include: { achievement: true } }),
      // 🆕 26.docx (бэкап): сбор показаний для дома из 24.docx
      prisma.house.findMany({ orderBy: { id: 'asc' } }),
      prisma.houseRepresentative.findMany({ orderBy: { id: 'asc' } }),
      prisma.houseApartmentLink.findMany({ orderBy: { id: 'asc' } }),
    ]);
    res.json({
      success: true,
      apartments,
      meters,
      readings,
      houses,
      houseRepresentatives,
      houseApartmentLinks,
      achievements: userAchievements.map(ua => ({ userId: ua.userId, code: ua.achievement.code, unlockedAt: ua.unlockedAt })),
    });
  } catch (err) {
    console.error('Export domovoy error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/domovoy', requireAdmin, async (req: Request, res: Response) => {
  try {
    if ((req as any).user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { apartments, meters, readings, achievements, houses, houseRepresentatives, houseApartmentLinks } = req.body;
    const ACH_META: Record<string, { title: string; description: string; icon: string }> = {
      FIRST_METER: { title: 'Первый счетчик', description: 'Добавлен первый счетчик', icon: '🥉' },
      FIRST_READING: { title: 'Первые показания', description: 'Внесены первые показания', icon: '📝' },
      RESPONSIBLE_3: { title: 'Ответственный', description: 'Показания 3 месяца подряд', icon: '🔥' },
      REPORT_EXPORTED: { title: 'Аналитик', description: 'Выгружен отчет для УК', icon: '📊' },
    };
    const counts = { apartments: 0, meters: 0, readings: 0, achievements: 0, houses: 0, houseRepresentatives: 0, houseApartmentLinks: 0 };
    await prisma.$transaction(async (tx) => {
      for (const a of apartments || []) {
        const data = { userId: a.userId, comment: a.comment || '', billingDay: a.billingDay || 20, isActive: a.isActive ?? true };
        await tx.apartment.upsert({ where: { id: a.id }, update: data, create: { id: a.id, ...data } });
        counts.apartments++;
      }
      for (const m of meters || []) {
        const data = { apartmentId: m.apartmentId, userId: m.userId, type: m.type, tariffType: m.tariffType || 'SINGLE', comment: m.comment || '', serialNumber: m.serialNumber || '', initialReading: m.initialReading || 0, nextVerificationDate: m.nextVerificationDate ? new Date(m.nextVerificationDate) : null, sortOrder: m.sortOrder || 0, isActive: m.isActive ?? true };
        await tx.meter.upsert({ where: { id: m.id }, update: data, create: { id: m.id, ...data } });
        counts.meters++;
      }
      for (const r of readings || []) {
        const data = { meterId: r.meterId, periodKey: r.periodKey, prevT1: r.prevT1 || 0, t1: r.t1, prevT2: r.prevT2 ?? null, t2: r.t2 ?? null, prevT3: r.prevT3 ?? null, t3: r.t3 ?? null, status: r.status || 'submitted', lockedAt: r.lockedAt ? new Date(r.lockedAt) : null };
        await tx.meterReading.upsert({ where: { id: r.id }, update: data, create: { id: r.id, ...data } });
        counts.readings++;
      }
      // 🆕 26.docx (бэкап): дома, представители, привязки счётчиков (необязательные массивы — совместимость со старыми бэкапами)
      for (const h of houses || []) {
        const data = {
          address: h.address, cityId: h.cityId, managementCompany: h.managementCompany ?? null,
          accountantEmail: h.accountantEmail ?? null, apartmentNumbers: h.apartmentNumbers || '[]',
          status: h.status || 'pending', lastRemindAt: h.lastRemindAt ? new Date(h.lastRemindAt) : null,
        };
        await tx.house.upsert({ where: { id: h.id }, update: data, create: { id: h.id, ...data } });
        counts.houses++;
      }
      for (const hr of houseRepresentatives || []) {
        const data = { userId: hr.userId, houseId: hr.houseId, status: hr.status || 'pending', reason: hr.reason ?? null, adminComment: hr.adminComment ?? null };
        await tx.houseRepresentative.upsert({ where: { id: hr.id }, update: data, create: { id: hr.id, ...data } });
        counts.houseRepresentatives++;
      }
      for (const hl of houseApartmentLinks || []) {
        const data = { houseId: hl.houseId, apartmentNumber: hl.apartmentNumber, meterSerialNumber: hl.meterSerialNumber, accountNumber: hl.accountNumber ?? null };
        await tx.houseApartmentLink.upsert({ where: { id: hl.id }, update: data, create: { id: hl.id, ...data } });
        counts.houseApartmentLinks++;
      }
      for (const ach of achievements || []) {
        const meta = ACH_META[ach.code];
        if (!meta) continue;
        const achievement = await tx.achievement.upsert({ where: { code: ach.code }, update: { ...meta, module: 'zhkh' }, create: { code: ach.code, ...meta, module: 'zhkh' } });
        await tx.userAchievement.upsert({ where: { userId_achievementId: { userId: ach.userId, achievementId: achievement.id } }, update: {}, create: { userId: ach.userId, achievementId: achievement.id, unlockedAt: ach.unlockedAt ? new Date(ach.unlockedAt) : new Date() } });
        counts.achievements++;
      }
      await tx.domovoyAuditLog.create({ data: { adminId: (req as any).user.userId, action: 'import', entityType: 'module', entityId: 0, targetUserId: null, oldData: null, newData: JSON.stringify(counts), justification: 'Импорт данных модуля Домовой' } });
    });
    res.json({ success: true, message: `Импорт Домового: квартир ${counts.apartments}, счётчиков ${counts.meters}, показаний ${counts.readings}, ачивок ${counts.achievements}, домов ${counts.houses}, представителей ${counts.houseRepresentatives}, привязок ${counts.houseApartmentLinks}` });
  } catch (err) {
    console.error('Import domovoy error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера (проверьте, что пользователи импортированы)' });
  }
});

// ===================== БЭКАПЫ: РЕПЕТИТОРЫ =====================

router.get('/export/tutor', requireAdmin, async (req: Request, res: Response) => {
  try {
    const [subjects, profiles, subjectProfiles, requests, responses, tutorMessages, userAchievements] = await Promise.all([
      prisma.tutorSubject.findMany({ orderBy: { id: 'asc' } }),
      prisma.tutorProfile.findMany({ orderBy: { id: 'asc' } }),
      prisma.tutorSubjectProfile.findMany({ orderBy: { id: 'asc' } }),
      prisma.tutorRequest.findMany({ orderBy: { id: 'asc' } }),
      prisma.tutorResponse.findMany({ orderBy: { id: 'asc' } }),
      prisma.tutorMessage.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.userAchievement.findMany({ where: { achievement: { module: 'tutor' } }, include: { achievement: true } }),
    ]);
    res.json({
      success: true,
      subjects, profiles, subjectProfiles, requests, responses, tutorMessages,
      achievements: userAchievements.map(ua => ({ userId: ua.userId, code: ua.achievement.code, unlockedAt: ua.unlockedAt })),
    });
  } catch (err) {
    console.error('Export tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/tutor', requireAdmin, async (req: Request, res: Response) => {
  try {
    if ((req as any).user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { subjects, profiles, subjectProfiles, requests, responses, tutorMessages, achievements } = req.body;
    for (const [name, arr] of Object.entries({ subjects, profiles, subjectProfiles, requests, responses })) {
      if (!Array.isArray(arr)) return res.status(400).json({ success: false, message: `Неверная структура бэкапа: отсутствует массив ${name}` });
    }
    // tutorMessages — необязательное поле (совместимость со старыми бэкапами), но если есть — валидируем
    if (tutorMessages !== undefined) {
      if (!Array.isArray(tutorMessages)) return res.status(400).json({ success: false, message: 'Неверная структура бэкапа: tutorMessages не массив' });
      for (const m of tutorMessages) {
        if (!m || typeof m.studentId !== 'number' || typeof m.tutorUserId !== 'number' || typeof m.text !== 'string' || typeof m.isFromTutor !== 'boolean' || !m.createdAt) {
          return res.status(400).json({ success: false, message: 'Неверная структура бэкапа: запись tutorMessages без studentId/tutorUserId/text/isFromTutor/createdAt' });
        }
      }
    }
    const ACH_META: Record<string, { title: string; description: string; icon: string }> = {
      FIRST_REQUEST: { title: 'Первая заявка', description: 'Создана 1-я заявка на репетитора', icon: '📝' },
      FIRST_RESPONSE: { title: 'Первый отклик', description: 'Оставлен 1-й отклик на заявку', icon: '✋' },
      FIRST_LESSON: { title: 'Первый урок', description: 'Завершена 1-я заявка', icon: '📚' },
      TEN_COMPLETED: { title: '10 завершённых заявок', description: 'Завершено 10 заявок', icon: '🎓' },
    };
    const counts = { subjects: 0, profiles: 0, subjectProfiles: 0, requests: 0, responses: 0, tutorMessages: 0, achievements: 0 };
    await prisma.$transaction(async (tx) => {
      for (const s of subjects) {
        const data = { name: s.name, parentId: s.parentId ?? null, isActive: s.isActive ?? true };
        await tx.tutorSubject.upsert({ where: { id: s.id }, update: data, create: { id: s.id, ...data } });
        counts.subjects++;
      }
      for (const p of profiles) {
        const data = { userId: p.userId, status: p.status || 'pending', education: p.education ?? null, experience: p.experience ?? null };
        await tx.tutorProfile.upsert({ where: { id: p.id }, update: data, create: { id: p.id, ...data, createdAt: p.createdAt ? new Date(p.createdAt) : undefined } });
        counts.profiles++;
      }
      for (const sp of subjectProfiles) {
        const data = { profileId: sp.profileId, subjectId: sp.subjectId, ratePerHour: sp.ratePerHour };
        await tx.tutorSubjectProfile.upsert({ where: { id: sp.id }, update: data, create: { id: sp.id, ...data } });
        counts.subjectProfiles++;
      }
      for (const r of requests) {
        const data = {
          userId: r.userId, subjectId: r.subjectId, grade: r.grade ?? null, goal: r.goal ?? null,
          format: r.format || 'online', address: r.address ?? null, description: r.description,
          budget: r.budget, status: r.status || 'created',
          completedAt: r.completedAt ? new Date(r.completedAt) : null,
          confirmedAt: r.confirmedAt ? new Date(r.confirmedAt) : null,
        };
        await tx.tutorRequest.upsert({ where: { id: r.id }, update: data, create: { id: r.id, ...data, createdAt: r.createdAt ? new Date(r.createdAt) : undefined } });
        counts.requests++;
      }
      for (const r of responses) {
        const data = { requestId: r.requestId, tutorId: r.tutorId, message: r.message ?? null, rate: r.rate, status: r.status || 'pending' };
        await tx.tutorResponse.upsert({ where: { id: r.id }, update: data, create: { id: r.id, ...data, createdAt: r.createdAt ? new Date(r.createdAt) : undefined } });
        counts.responses++;
      }
      for (const m of tutorMessages || []) {
        const data = { studentId: m.studentId, tutorUserId: m.tutorUserId, subjectId: m.subjectId ?? null, text: m.text, isFromTutor: m.isFromTutor };
        await tx.tutorMessage.upsert({ where: { id: m.id }, update: data, create: { id: m.id, ...data, createdAt: new Date(m.createdAt) } });
        counts.tutorMessages++;
      }
      for (const ach of achievements || []) {
        const meta = ACH_META[ach.code];
        if (!meta) continue;
        const achievement = await tx.achievement.upsert({ where: { code: ach.code }, update: { ...meta, module: 'tutor' }, create: { code: ach.code, ...meta, module: 'tutor' } });
        await tx.userAchievement.upsert({ where: { userId_achievementId: { userId: ach.userId, achievementId: achievement.id } }, update: {}, create: { userId: ach.userId, achievementId: achievement.id, unlockedAt: ach.unlockedAt ? new Date(ach.unlockedAt) : new Date() } });
        counts.achievements++;
      }
    });
    console.log('[ADMIN] Импорт Репетиторов:', counts);
    res.json({ success: true, message: `Импорт Репетиторов: предметов ${counts.subjects}, профилей ${counts.profiles}, связок ${counts.subjectProfiles}, заявок ${counts.requests}, откликов ${counts.responses}, сообщений ${counts.tutorMessages}, ачивок ${counts.achievements}` });
  } catch (err) {
    console.error('Import tutor error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера (проверьте, что пользователи уже в базе). Данные не изменены.' });
  }
});

// ===================== БЭКАПЫ: СОВМЕСТНЫЕ ПРОЕКТЫ =====================

router.get('/export/projects', requireAdmin, async (req: Request, res: Response) => {
  try {
    const [projects, rewards, pledges, partners, updates, moderationLogs, messages, cities, userAchievements, projectImages] = await Promise.all([
      prisma.project.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectReward.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectPledge.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectPartner.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectUpdate.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectModerationLog.findMany({ orderBy: { id: 'asc' } }),
      prisma.projectMessage.findMany({ orderBy: { id: 'asc' } }),
      prisma.city.findMany({ orderBy: { id: 'asc' } }),
      prisma.userAchievement.findMany({ where: { achievement: { module: 'projects' } }, include: { achievement: true } }),
      // 🆕 26.docx (бэкап): изображения проектов
      prisma.projectImage.findMany({ orderBy: { id: 'asc' } }),
    ]);
    res.json({
      success: true,
      projects, rewards, pledges, partners, updates, moderationLogs, messages, cities, projectImages,
      achievements: userAchievements.map(ua => ({ userId: ua.userId, code: ua.achievement.code, unlockedAt: ua.unlockedAt })),
    });
  } catch (err) {
    console.error('Export projects error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/projects', requireAdmin, async (req: Request, res: Response) => {
  try {
    if ((req as any).user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { projects, rewards, pledges, partners, updates, moderationLogs, messages, cities, achievements, projectImages } = req.body;
    for (const [name, arr] of Object.entries({ projects, rewards, pledges, partners, updates })) {
      if (!Array.isArray(arr)) return res.status(400).json({ success: false, message: `Неверная структура бэкапа: отсутствует массив ${name}` });
    }
    // projectImages — необязательное поле (совместимость со старыми бэкапами)
    if (projectImages !== undefined && !Array.isArray(projectImages)) {
      return res.status(400).json({ success: false, message: 'Неверная структура бэкапа: projectImages не массив' });
    }
    const ACH_META: Record<string, { title: string; description: string; icon: string }> = {
      FIRST_PROJECT: { title: 'Первый проект', description: 'Создан 1-й проект', icon: '🚀' },
      FUNDED_PROJECT: { title: 'Успешный сбор', description: 'Проект достиг цели', icon: '🎯' },
      FIRST_BACKER: { title: 'Первый спонсор', description: 'Поддержан 1-й проект', icon: '💝' },
      MECENAT: { title: 'Меценат', description: 'Поддержано 10 проектов', icon: '🏅' },
      PARTNER: { title: 'Надёжный партнёр', description: 'Партнёрство в 3 проектах', icon: '🤝' },
      SERIES_CREATOR: { title: 'Серийный создатель', description: '5 успешных проектов', icon: '🏆' },
    };
    const d = (v: any) => (v ? new Date(v) : null);
    const counts = { projects: 0, rewards: 0, pledges: 0, partners: 0, updates: 0, moderationLogs: 0, messages: 0, cities: 0, achievements: 0, projectImages: 0 };
    await prisma.$transaction(async (tx) => {
      for (const c of cities || []) {
        const data = { name: c.name, isActive: c.isActive ?? true };
        await tx.city.upsert({ where: { id: c.id }, update: data, create: { id: c.id, ...data } });
        counts.cities++;
      }
      for (const p of projects) {
        const data = {
          authorId: p.authorId, title: p.title, description: p.description, category: p.category || 'other',
          goalAmount: p.goalAmount, currentAmount: p.currentAmount || 0, deadline: new Date(p.deadline),
          flexibleGoal: p.flexibleGoal ?? false, status: p.status || 'draft', cityId: p.cityId ?? null,
          coverImage: p.coverImage ?? null, isFree: p.isFree ?? true, hasPendingImages: p.hasPendingImages ?? false,
          commissionPlatform: p.commissionPlatform || 0, commissionRcb: p.commissionRcb || 0,
          fundedAt: d(p.fundedAt), moderationReason: p.moderationReason ?? null,
          blockedReason: p.blockedReason ?? null, blockedAt: d(p.blockedAt), submittedAt: d(p.submittedAt),
        };
        await tx.project.upsert({ where: { id: p.id }, update: data, create: { id: p.id, ...data, createdAt: p.createdAt ? new Date(p.createdAt) : undefined } });
        counts.projects++;
      }
      for (const r of rewards) {
        const data = { projectId: r.projectId, title: r.title, description: r.description ?? null, minContribution: r.minContribution, quantity: r.quantity ?? null, claimed: r.claimed || 0, deliveryDate: d(r.deliveryDate) };
        await tx.projectReward.upsert({ where: { id: r.id }, update: data, create: { id: r.id, ...data } });
        counts.rewards++;
      }
      for (const pl of pledges) {
        const data = { projectId: pl.projectId, userId: pl.userId, amount: pl.amount, rewardId: pl.rewardId ?? null, status: pl.status || 'paid', paidAt: d(pl.paidAt), refundedAt: d(pl.refundedAt) };
        await tx.projectPledge.upsert({ where: { id: pl.id }, update: data, create: { id: pl.id, ...data, createdAt: pl.createdAt ? new Date(pl.createdAt) : undefined } });
        counts.pledges++;
      }
      for (const pa of partners) {
        const data = { projectId: pa.projectId, userId: pa.userId, role: pa.role ?? null, share: pa.share ?? null, status: pa.status || 'invited', message: pa.message ?? null, joinedAt: d(pa.joinedAt) };
        await tx.projectPartner.upsert({ where: { id: pa.id }, update: data, create: { id: pa.id, ...data, createdAt: pa.createdAt ? new Date(pa.createdAt) : undefined } });
        counts.partners++;
      }
      for (const u of updates) {
        const data = { projectId: u.projectId, title: u.title, content: u.content, isPublic: u.isPublic ?? true };
        await tx.projectUpdate.upsert({ where: { id: u.id }, update: data, create: { id: u.id, ...data, publishedAt: u.publishedAt ? new Date(u.publishedAt) : undefined } });
        counts.updates++;
      }
      for (const l of moderationLogs || []) {
        const data = { projectId: l.projectId ?? null, userId: l.userId ?? null, action: l.action, adminId: l.adminId ?? null, reason: l.reason ?? null };
        await tx.projectModerationLog.upsert({ where: { id: l.id }, update: data, create: { id: l.id, ...data, createdAt: l.createdAt ? new Date(l.createdAt) : undefined } });
        counts.moderationLogs++;
      }
      for (const m of messages || []) {
        const data = { projectId: m.projectId, fromUserId: m.fromUserId, toUserId: m.toUserId, text: m.text, isRead: m.isRead ?? false };
        await tx.projectMessage.upsert({ where: { id: m.id }, update: data, create: { id: m.id, ...data, createdAt: m.createdAt ? new Date(m.createdAt) : undefined } });
        counts.messages++;
      }
      // 🆕 26.docx (бэкап): изображения проектов (файлы картинок лежат в uploads/ и бэкапятся с исходниками)
      for (const img of projectImages || []) {
        const data = { projectId: img.projectId, url: img.url, type: img.type || 'cover', sortOrder: img.sortOrder || 0, status: img.status || 'approved', rejectReason: img.rejectReason ?? null, uploadedBy: img.uploadedBy ?? null };
        await tx.projectImage.upsert({ where: { id: img.id }, update: data, create: { id: img.id, ...data, createdAt: img.createdAt ? new Date(img.createdAt) : undefined } });
        counts.projectImages++;
      }
      for (const ach of achievements || []) {
        const meta = ACH_META[ach.code];
        if (!meta) continue;
        const achievement = await tx.achievement.upsert({ where: { code: ach.code }, update: { ...meta, module: 'projects' }, create: { code: ach.code, ...meta, module: 'projects' } });
        await tx.userAchievement.upsert({ where: { userId_achievementId: { userId: ach.userId, achievementId: achievement.id } }, update: {}, create: { userId: ach.userId, achievementId: achievement.id, unlockedAt: ach.unlockedAt ? new Date(ach.unlockedAt) : new Date() } });
        counts.achievements++;
      }
    });
    console.log('[ADMIN] Импорт Совместных проектов:', counts);
    res.json({ success: true, message: `Импорт Совместных проектов: проектов ${counts.projects}, наград ${counts.rewards}, взносов ${counts.pledges}, партнёров ${counts.partners}, новостей ${counts.updates}, логов ${counts.moderationLogs}, сообщений ${counts.messages}, ачивок ${counts.achievements}, изображений ${counts.projectImages}` });
  } catch (err) {
    console.error('Import projects error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера (проверьте, что пользователи уже в базе). Данные не изменены.' });
  }
});

router.post('/import/users', requireAdmin, async (req: Request, res: Response) => {
  try {
    const adminRole = (req as any).user!.role;
    if (adminRole !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { users } = req.body;
    if (!Array.isArray(users)) {
      return res.status(400).json({ success: false, message: 'Неверный формат данных' });
    }
    let created = 0;
    let updated = 0;
    await prisma.$transaction(async (tx) => {
      for (const userData of users) {
        const existingUser = await tx.user.findUnique({
          where: { phone: userData.phone }
        });
        if (existingUser) {
          await tx.user.update({
            where: { id: existingUser.id },
            data: {
              role: userData.role || existingUser.role,
              subscriptionPaid: userData.subscriptionPaid ?? existingUser.subscriptionPaid,
              isFounder: userData.isFounder ?? existingUser.isFounder
            }
          });
          if (userData.balance !== undefined) {
            const wallet = await tx.wallet.findUnique({
              where: { userId: existingUser.id }
            });
            if (wallet) {
              await tx.wallet.update({
                where: { id: wallet.id },
                data: { balance: userData.balance }
              });
            } else {
              await tx.wallet.create({
                data: {
                  userId: existingUser.id,
                  balance: userData.balance
                }
              });
            }
          }
          updated++;
        } else {
          const newUser = await tx.user.create({
            data: {
              phone: userData.phone,
              passwordHash: await bcrypt.hash('123456', 10),
              role: userData.role || 'user',
              subscriptionPaid: userData.subscriptionPaid || false,
              isFounder: userData.isFounder || false
            }
          });
          if (userData.balance !== undefined) {
            await tx.wallet.create({
              data: {
                userId: newUser.id,
                balance: userData.balance
              }
            });
          }
          created++;
        }
      }
    });
    res.json({ success: true, message: `Импорт завершён: создано ${created}, обновлено ${updated}` });
  } catch (err) {
    console.error('Import users error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/cars', requireAdmin, async (req: Request, res: Response) => {
  try {
    const adminRole = (req as any).user!.role;
    if (adminRole !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { cars } = req.body;
    if (!Array.isArray(cars)) {
      return res.status(400).json({ success: false, message: 'Неверный формат данных' });
    }
    let created = 0;
    let updated = 0;
    await prisma.$transaction(async (tx) => {
      for (const carData of cars) {
        const existingCar = await tx.car.findFirst({
          where: {
            userId: carData.userId,
            gosnomer: carData.gosnomer
          }
        });
        if (existingCar) {
          await tx.car.update({
            where: { id: existingCar.id },
            data: {
              marka: carData.marka,
              model: carData.model,
              year: carData.year,
              vin: carData.vin,
              mileage: carData.mileage
            }
          });
          updated++;
        } else {
          await tx.car.create({
            data: {
              userId: carData.userId,
              marka: carData.marka,
              model: carData.model,
              year: carData.year,
              gosnomer: carData.gosnomer,
              vin: carData.vin,
              mileage: carData.mileage
            }
          });
          created++;
        }
      }
    });
    res.json({ success: true, message: `Импорт завершён: создано ${created}, обновлено ${updated}` });
  } catch (err) {
    console.error('Import cars error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/events', requireAdmin, async (req: Request, res: Response) => {
  try {
    const adminRole = (req as any).user!.role;
    if (adminRole !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Импорт доступен только SUPER_ADMIN' });
    }
    const { events, clubs, clubMembers, clubEvents, clubTickets } = req.body;
    if (!Array.isArray(events)) {
      return res.status(400).json({ success: false, message: 'Неверный формат данных' });
    }
    // 🆕 26.docx (бэкап): клубы — необязательные поля (совместимость со старыми бэкапами)
    for (const [name, arr] of Object.entries({ clubs, clubMembers, clubEvents, clubTickets })) {
      if (arr !== undefined && !Array.isArray(arr)) {
        return res.status(400).json({ success: false, message: `Неверная структура бэкапа: ${name} не массив` });
      }
    }
    let created = 0;
    let updated = 0;
    const clubCounts = { clubs: 0, clubEvents: 0, clubMembers: 0, clubTickets: 0 };
    await prisma.$transaction(async (tx) => {
      for (const eventData of events) {
        const existingEvent = await tx.event.findUnique({
          where: { id: eventData.id }
        });
        if (existingEvent) {
          await tx.event.update({
            where: { id: eventData.id },
            data: {
              title: eventData.title,
              description: eventData.description,
              location: eventData.location,
              eventDate: new Date(eventData.eventDate),
              cashbackAmount: eventData.cashbackAmount,
              referrerBonus: eventData.referrerBonus,
              isActive: eventData.isActive,
              posterUrl: eventData.posterUrl
            }
          });
          updated++;
        } else {
          await tx.event.create({
            data: {
              id: eventData.id,
              title: eventData.title,
              description: eventData.description,
              location: eventData.location,
              eventDate: new Date(eventData.eventDate),
              cashbackAmount: eventData.cashbackAmount,
              referrerBonus: eventData.referrerBonus,
              isActive: eventData.isActive,
              posterUrl: eventData.posterUrl
            }
          });
          created++;
        }
      }
      // 🆕 26.docx (бэкап): восстановление клубов, событий, участников и клубных билетов
      for (const c of clubs || []) {
        const data = { name: c.name, description: c.description ?? null, coverImage: c.coverImage ?? null, inviteCode: c.inviteCode ?? null, status: c.status || 'active', createdBy: c.createdBy };
        await tx.club.upsert({ where: { id: c.id }, update: data, create: { id: c.id, ...data, createdAt: c.createdAt ? new Date(c.createdAt) : undefined } });
        clubCounts.clubs++;
      }
      for (const ce of clubEvents || []) {
        const data = { clubId: ce.clubId, title: ce.title, description: ce.description ?? null, date: new Date(ce.date), location: ce.location ?? null, ticketPrice: ce.ticketPrice || 0, visibility: ce.visibility || 'club_only' };
        await tx.clubEvent.upsert({ where: { id: ce.id }, update: data, create: { id: ce.id, ...data, createdAt: ce.createdAt ? new Date(ce.createdAt) : undefined } });
        clubCounts.clubEvents++;
      }
      for (const cm of clubMembers || []) {
        const data = { clubId: cm.clubId, userId: cm.userId, role: cm.role || 'member' };
        await tx.clubMember.upsert({ where: { id: cm.id }, update: data, create: { id: cm.id, ...data, joinedAt: cm.joinedAt ? new Date(cm.joinedAt) : undefined } });
        clubCounts.clubMembers++;
      }
      for (const t of clubTickets || []) {
        const data = { userId: t.userId, clubEventId: t.clubEventId, qrCode: t.qrCode, status: t.status || 'ACTIVE', scannedAt: t.scannedAt ? new Date(t.scannedAt) : null, scannedById: t.scannedById ?? null };
        await tx.ticket.upsert({ where: { id: t.id }, update: data, create: { id: t.id, ...data, createdAt: t.createdAt ? new Date(t.createdAt) : undefined } });
        clubCounts.clubTickets++;
      }
    });
    const clubMsg = clubCounts.clubs + clubCounts.clubEvents + clubCounts.clubMembers + clubCounts.clubTickets > 0
      ? `; клубов ${clubCounts.clubs}, событий клубов ${clubCounts.clubEvents}, участников ${clubCounts.clubMembers}, клубных билетов ${clubCounts.clubTickets}`
      : '';
    res.json({ success: true, message: `Импорт завершён: создано ${created}, обновлено ${updated}${clubMsg}` });
  } catch (err) {
    console.error('Import events error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// УПРАВЛЕНИЕ ТАРИФОМ РЦБ (только SUPER_ADMIN)
// ==========================================
router.put('/users/:id/rcb-tariff', requireAdmin, protectSelf, async (req: Request, res: Response) => {
  try {
    if ((req as any).user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Доступно только супер-администратору' });
    }
    const userId = Number(req.params.id);
    const { rcbTariff } = req.body;
    const validTariffs = ['none', 'free', 'smart'];
    if (!validTariffs.includes(rcbTariff)) {
      return res.status(400).json({ success: false, message: 'Недопустимое значение тарифа' });
    }
    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    const oldTariff = targetUser.rcbTariff || 'none';
    await prisma.user.update({
      where: { id: userId },
      data: { rcbTariff }
    });
    console.log(`[ADMIN ACTION] Super-admin changed rcbTariff of user ${userId} from ${oldTariff} to ${rcbTariff}`);
    res.json({ success: true, message: `Тариф РЦБ изменён на ${rcbTariff}` });
  } catch (err) {
    console.error('Admin rcb-tariff change error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ==========================================
// УПРАВЛЕНИЕ АБОНПЛАТОЙ (только SUPER_ADMIN)
// ==========================================
router.put('/users/:id/subscription', requireAdmin, protectSelf, async (req: Request, res: Response) => {
  try {
    if ((req as any).user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Доступно только супер-администратору' });
    }
    const userId = Number(req.params.id);
    const { subscriptionPaid } = req.body;
    if (typeof subscriptionPaid !== 'boolean') {
      return res.status(400).json({ success: false, message: 'subscriptionPaid должен быть boolean' });
    }
    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) return res.status(404).json({ success: false, message: 'Пользователь не найден' });
    await prisma.user.update({
      where: { id: userId },
      data: { subscriptionPaid }
    });
    console.log(`[ADMIN ACTION] Super-admin changed subscriptionPaid of user ${userId} to ${subscriptionPaid}`);
    res.json({ success: true, message: `Абонплата ${subscriptionPaid ? 'включена' : 'отключена'}` });
  } catch (err) {
    console.error('Admin subscription change error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// ============================================================
// 🆕 27.docx: Бэкап модуля «Аренда жилья и коливинг»
// ============================================================
router.get('/export/rentals', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const [rentalListings, leaseAgreements, rentalReviews, rentalBans, rentalFavorites] = await Promise.all([
      prisma.rentalListing.findMany({ orderBy: { id: 'asc' } }),
      prisma.leaseAgreement.findMany({ orderBy: { id: 'asc' } }),
      prisma.rentalReview.findMany({ orderBy: { id: 'asc' } }),
      prisma.rentalBan.findMany({ orderBy: { id: 'asc' } }),
      prisma.rentalFavorite.findMany({ orderBy: { id: 'asc' } }),
    ]);
    res.json({ success: true, rentalListings, leaseAgreements, rentalReviews, rentalBans, rentalFavorites });
  } catch (err) {
    console.error('Export rentals error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

router.post('/import/rentals', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { rentalListings, leaseAgreements, rentalReviews, rentalBans, rentalFavorites } = req.body;
    if (!Array.isArray(rentalListings)) {
      return res.status(400).json({ success: false, message: 'Неверная структура бэкапа: отсутствует массив rentalListings' });
    }
    for (const [name, arr] of Object.entries({ leaseAgreements, rentalReviews, rentalBans, rentalFavorites })) {
      if (arr !== undefined && !Array.isArray(arr)) {
        return res.status(400).json({ success: false, message: `Неверная структура бэкапа: ${name} не массив` });
      }
    }
    const counts = { rentalListings: 0, leaseAgreements: 0, rentalReviews: 0, rentalBans: 0, rentalFavorites: 0 };
    await prisma.$transaction(async (tx) => {
      for (const l of rentalListings) {
        const data = {
          authorId: l.authorId, type: l.type, purpose: l.purpose || 'rent_out', title: l.title,
          description: l.description ?? null, price: l.price, deposit: l.deposit ?? null,
          cityId: l.cityId, address: l.address, rooms: l.rooms ?? null, totalArea: l.totalArea ?? null,
          floor: l.floor ?? null, floorsTotal: l.floorsTotal ?? null,
          amenities: l.amenities || '[]', photos: l.photos || '[]', houseRules: l.houseRules ?? null,
          status: l.status || 'draft', isSmartOnly: l.isSmartOnly ?? false,
          views: l.views || 0, isEditedByAdmin: l.isEditedByAdmin ?? false,
        };
        await tx.rentalListing.upsert({ where: { id: l.id }, update: data, create: { id: l.id, ...data, createdAt: l.createdAt ? new Date(l.createdAt) : undefined } });
        counts.rentalListings++;
      }
      for (const a of leaseAgreements || []) {
        const data = {
          listingId: a.listingId, tenantId: a.tenantId, landlordId: a.landlordId,
          startDate: new Date(a.startDate), endDate: a.endDate ? new Date(a.endDate) : null,
          monthlyRent: a.monthlyRent, depositAmount: a.depositAmount ?? null,
          status: a.status || 'active', signedAt: a.signedAt ? new Date(a.signedAt) : null,
          contractUrl: a.contractUrl ?? null,
        };
        await tx.leaseAgreement.upsert({ where: { id: a.id }, update: data, create: { id: a.id, ...data, createdAt: a.createdAt ? new Date(a.createdAt) : undefined } });
        counts.leaseAgreements++;
      }
      for (const r of rentalReviews || []) {
        const data = { leaseId: r.leaseId, reviewerId: r.reviewerId, targetId: r.targetId, rating: r.rating, comment: r.comment ?? null, role: r.role };
        await tx.rentalReview.upsert({ where: { id: r.id }, update: data, create: { id: r.id, ...data, createdAt: r.createdAt ? new Date(r.createdAt) : undefined } });
        counts.rentalReviews++;
      }
      for (const b of rentalBans || []) {
        const data = { userId: b.userId, reason: b.reason, bannedBy: b.bannedBy };
        await tx.rentalBan.upsert({ where: { id: b.id }, update: data, create: { id: b.id, ...data, createdAt: b.createdAt ? new Date(b.createdAt) : undefined } });
        counts.rentalBans++;
      }
      for (const f of rentalFavorites || []) {
        const data = { userId: f.userId, listingId: f.listingId };
        await tx.rentalFavorite.upsert({ where: { id: f.id }, update: data, create: { id: f.id, ...data, createdAt: f.createdAt ? new Date(f.createdAt) : undefined } });
        counts.rentalFavorites++;
      }
    });
    res.json({ success: true, message: `Импорт Аренды: объявлений ${counts.rentalListings}, договоров ${counts.leaseAgreements}, отзывов ${counts.rentalReviews}, банов ${counts.rentalBans}, избранного ${counts.rentalFavorites}` });
  } catch (err) {
    console.error('Import rentals error:', err);
    res.status(500).json({ success: false, message: 'Ошибка сервера. Проверьте, что пользователи и города импортированы.' });
  }
});

export default router;