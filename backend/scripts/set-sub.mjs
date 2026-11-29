import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const expiry = new Date(Date.now() + 30 * 86400000);
await p.user.update({ where: { phone: '+79274204313' }, data: { rcbTariff: 'smart', subscriptionPaid: true, subscriptionExpiry: expiry } });
const u = await p.user.findUnique({ where: { phone: '+79274204313' }, select: { phone: true, rcbTariff: true, subscriptionPaid: true, subscriptionExpiry: true } });
console.log(JSON.stringify(u));
await p.$disconnect();