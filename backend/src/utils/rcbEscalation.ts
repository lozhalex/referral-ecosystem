import { PrismaClient } from '@prisma/client';
import { sendPushToUser } from './pushSender';

// Движок «умного мостика» РЦБ (20.docx, задача 4)
const prisma = new PrismaClient();
const HOUR = 3600000;

export const superRefUrl = () => `https://rcpay.ru/r/${process.env.RCB_SUPER_REF_CODE || '9AXH2XX2'}`;

export interface ChainEntry {
  userId: number;
  level: number;
  name: string;
  phone: string;
  notifiedAt: string;
}

export const parseChain = (raw: string): ChainEntry[] => {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
};

export interface ChainUser {
  id: number;
  phone: string;
  rcbTariff: string;
  rcbCode: string | null;
  referredById: number | null;
}

// Цепочка рефереров вверх от пользователя (уровень 1 = прямой реферер)
export async function buildReferrerChain(userId: number, maxLevels = 10): Promise<ChainUser[]> {
  const chain: ChainUser[] = [];
  const start = await prisma.user.findUnique({ where: { id: userId }, select: { referredById: true } });
  let refId = start?.referredById ?? null;
  while (refId && chain.length < maxLevels) {
    const u = await prisma.user.findUnique({
      where: { id: refId },
      select: { id: true, phone: true, rcbTariff: true, rcbCode: true, referredById: true },
    });
    if (!u) break;
    chain.push(u);
    refId = u.referredById;
  }
  return chain;
}

const initiatorName = async (initiatorId: number) => {
  const u = await prisma.user.findUnique({ where: { id: initiatorId }, select: { phone: true } });
  return u?.phone || 'реферал';
};

// Уведомить уровень level (1-based). Возвращает false, если уровень отсутствует в цепочке.
export async function notifyLevel(escId: number, level: number): Promise<boolean> {
  const esc = await prisma.rcbEscalation.findUnique({ where: { id: escId } });
  if (!esc) return false;
  const chain = await buildReferrerChain(esc.initiatorId);
  const target = chain[level - 1];
  if (!target) return false;
  const entries = parseChain(esc.notifiedChain);
  if (entries.some((e) => e.userId === target.id)) {
    await prisma.rcbEscalation.update({ where: { id: escId }, data: { stage: level, lastStageAt: new Date() } });
    return true;
  }
  const name = await initiatorName(esc.initiatorId);
  const text = level === 1
    ? `Твой реферал ${name} хочет зарегистрироваться в РЦБ. Купи СМАРТ за 1990₽, чтобы ${name} закрепился за тобой. Иначе через 48ч он уйдёт к твоему наставнику.`
    : `В твоей ветке ${name} хочет в РЦБ. Прямой реферер молчит 24ч. Купи СМАРТ, чтобы ${name} закрепился за тобой.`;
  await sendPushToUser(target.id, 'РЦБ', text);
  entries.push({ userId: target.id, level, name: target.phone, phone: target.phone, notifiedAt: new Date().toISOString() });
  await prisma.rcbEscalation.update({
    where: { id: escId },
    data: { notifiedChain: JSON.stringify(entries), stage: level, lastStageAt: new Date() },
  });
  return true;
}

// Идемпотентный запуск эскалации (повторный клик не создаёт новую)
export async function startEscalation(initiatorId: number) {
  const existing = await prisma.rcbEscalation.findFirst({ where: { initiatorId, status: 'active' } });
  if (existing) return existing;
  const esc = await prisma.rcbEscalation.create({ data: { initiatorId, stage: 1, notifiedChain: '[]' } });
  const ok = await notifyLevel(esc.id, 1);
  if (!ok) {
    // цепочка пуста — сразу fallback
    await prisma.rcbEscalation.update({
      where: { id: esc.id },
      data: { status: 'fallback', stage: 4, closedReason: 'timeout_fallback' },
    });
    await sendPushToUser(initiatorId, 'РЦБ', `Регистрация пройдёт по ссылке основателя: ${superRefUrl()}`);
  }
  return prisma.rcbEscalation.findUnique({ where: { id: esc.id } });
}

// Перехват: уведомлённый пользователь стал СМАРТ → captured + уведомления
export async function captureEscalationsByUser(userId: number) {
  const active = await prisma.rcbEscalation.findMany({ where: { status: 'active' } });
  for (const esc of active) {
    const entries = parseChain(esc.notifiedChain);
    if (!entries.some((e) => e.userId === userId)) continue;
    await prisma.rcbEscalation.update({
      where: { id: esc.id },
      data: { status: 'captured', capturedBy: userId, closedReason: 'captured_by_smart' },
    });
    const capturer = await prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    const X = capturer?.phone || 'реферер';
    const name = await initiatorName(esc.initiatorId);
    for (const e of entries) {
      if (e.userId === userId) continue;
      await sendPushToUser(e.userId, 'РЦБ', `${name} уже закреплён за ${X}, эскалация отменена.`);
    }
    await sendPushToUser(esc.initiatorId, 'РЦБ', `${X} активировал СМАРТ. Нажми «Перейти к регистрации» — ссылка обновлена.`);
  }
}

export async function forceFallback(escId: number, reason: 'admin_fallback' | 'timeout_fallback', adminId?: number) {
  const esc = await prisma.rcbEscalation.findUnique({ where: { id: escId } });
  if (!esc || esc.status !== 'active') return;
  await prisma.rcbEscalation.update({
    where: { id: escId },
    data: { status: 'fallback', stage: 4, closedReason: reason },
  });
  await sendPushToUser(esc.initiatorId, 'РЦБ', `Регистрация пройдёт по ссылке основателя: ${superRefUrl()}`);
  await prisma.rcbVerificationLog.create({
    data: { userId: esc.initiatorId, action: 'escalation_fallback', verifiedBy: adminId ?? 0, note: reason },
  });
}

// Следующий этап; если цепочка закончилась — fallback
export async function advanceStage(escId: number, adminId?: number) {
  const esc = await prisma.rcbEscalation.findUnique({ where: { id: escId } });
  if (!esc || esc.status !== 'active') return;
  const nextLevel = esc.stage + 1;
  const ok = await notifyLevel(escId, nextLevel);
  if (!ok) {
    await forceFallback(escId, adminId ? 'admin_fallback' : 'timeout_fallback', adminId);
    return;
  }
  await prisma.rcbVerificationLog.create({
    data: { userId: esc.initiatorId, action: 'escalation_next', verifiedBy: adminId ?? 0, note: `stage ${nextLevel}` },
  });
}

// Напоминание текущему ожидающему рефереру (последний уведомлённый)
export async function remindCurrent(escId: number, adminId: number) {
  const esc = await prisma.rcbEscalation.findUnique({ where: { id: escId } });
  if (!esc || esc.status !== 'active') return;
  const entries = parseChain(esc.notifiedChain);
  const current = entries[entries.length - 1];
  if (!current) return;
  const name = await initiatorName(esc.initiatorId);
  const hours = Math.floor((Date.now() - new Date(esc.startedAt).getTime()) / HOUR);
  await sendPushToUser(current.userId, 'РЦБ', `Напоминание: ${name} ждёт тебя в РЦБ уже ${hours} часов. Активируй СМАРТ, чтобы он закрепился за тобой.`);
  await prisma.rcbVerificationLog.create({
    data: { userId: esc.initiatorId, action: 'escalation_remind', verifiedBy: adminId, note: `уровень ${current.level}` },
  });
}

// Крон каждые 30 минут (20.docx 4.3)
export async function runRcbEscalationCron() {
  const active = await prisma.rcbEscalation.findMany({ where: { status: 'active' } });
  const now = Date.now();
  for (const esc of active) {
    // Автозакрытие: любой уведомлённый стал СМАРТ (в т.ч. вне одобрения заявки)
    const entries = parseChain(esc.notifiedChain);
    const ids = entries.map((e) => e.userId);
    if (ids.length > 0) {
      const smart = await prisma.user.findFirst({ where: { id: { in: ids }, rcbTariff: 'smart' }, select: { id: true } });
      if (smart) {
        await captureEscalationsByUser(smart.id);
        continue;
      }
    }
    // 48ч от startedAt → fallback
    if (now - new Date(esc.startedAt).getTime() >= 48 * HOUR) {
      await forceFallback(esc.id, 'timeout_fallback');
      continue;
    }
    // 24ч от lastStageAt → следующий уровень (или fallback, если цепочка кончилась)
    if (now - new Date(esc.lastStageAt).getTime() >= 24 * HOUR) {
      await advanceStage(esc.id);
    }
  }
}
