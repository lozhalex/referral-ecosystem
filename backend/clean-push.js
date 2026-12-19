const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.pushSubscription.deleteMany().then(r => {
  console.log('Удалено:', r.count);
  return p.$disconnect();
}).catch(err => {
  console.error('Ошибка:', err);
  p.$disconnect();
});