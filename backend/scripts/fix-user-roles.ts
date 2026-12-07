// Приведение User.role к базовым (Подход 3): только user / admin / SUPER_ADMIN.
// Все остальные роли (housing_master, service_master, masterdom, controller, cashier,
// event_organizer, partner и т.п.) конвертируются в 'user' — модульные «роли»
// определяются профилями/записями модулей, а не полем role.
//
// Запуск (только по явной команде администратора):
//   npx tsx scripts/fix-user-roles.ts            — dry-run (предпросмотр, ничего не меняет)
//   npx tsx scripts/fix-user-roles.ts --apply    — применить изменения
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const BASE_ROLES = ['user', 'admin', 'SUPER_ADMIN'];

async function main() {
  const apply = process.argv.includes('--apply');

  const offenders = await prisma.user.findMany({
    where: { role: { notIn: BASE_ROLES } },
    select: { id: true, phone: true, role: true },
    orderBy: { id: 'asc' },
  });

  const byRole: Record<string, number> = {};
  for (const u of offenders) byRole[u.role] = (byRole[u.role] || 0) + 1;

  // Прямые назначения мастеров: approved-профиль без одобренной заявки
  const directAssigns = await prisma.housingMasterProfile.count({
    where: { status: 'approved', user: { housingApplications: { none: { status: 'approved' } } } },
  });

  console.log(`Режим: ${apply ? 'ПРИМЕНЕНИЕ' : 'dry-run (предпросмотр)'}`);
  console.log(`Пользователей с не-базовой ролью: ${offenders.length}`);
  console.log('По ролям:');
  for (const [role, count] of Object.entries(byRole)) console.log(`  ${role}: ${count}`);
  console.log(`Прямых назначений мастеров (без заявки): ${directAssigns}`);

  if (offenders.length === 0) {
    console.log('Все роли уже базовые. Изменений не требуется.');
    await prisma.$disconnect();
    process.exit(0);
  }

  if (!apply) {
    console.log('\nDry-run: изменения НЕ применены. Для применения запустите с --apply');
    await prisma.$disconnect();
    process.exit(0);
  }

  const result = await prisma.user.updateMany({
    where: { role: { notIn: BASE_ROLES } },
    data: { role: 'user' },
  });
  console.log(`\nИсправлено пользователей: ${result.count}`);
  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e) => {
  console.error('Ошибка fix-user-roles:', e);
  await prisma.$disconnect();
  process.exit(1);
});
