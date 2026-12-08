import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PERMISSIONS = [
  'users.read', 'users.manage',
  'employees.read', 'employees.create', 'employees.update', 'employees.deactivate',
  'organization.read', 'organization.manage', 'org.restructure',
  'leave.read', 'leave.approve', 'leave.manage', 'leave.self',
  'attendance.self', 'attendance.read', 'attendance.approve', 'attendance.manage',
  'shifts.read', 'shifts.manage', 'shifts.self',
  'onboarding.manage', 'onboarding.self',
  'profile.self', 'documents.read', 'documents.manage', 'documents.classified',
  'chat.use', 'chat.manage',
  'expenses.self', 'expenses.approve', 'expenses.manage',
  'recruitment.read', 'recruitment.manage',
  'announcements.read', 'announcements.manage',
  'reports.read', 'settings.manage', 'audit.read', 'roles.manage',
];
const SELF = ['attendance.self', 'leave.self', 'shifts.self', 'onboarding.self', 'profile.self', 'documents.read', 'expenses.self', 'chat.use', 'announcements.read'];
const ROLES = {
  'Super Admin': PERMISSIONS,
  'HR Admin': PERMISSIONS.filter((p) => !['roles.manage', 'users.manage', 'org.restructure', 'documents.classified'].includes(p)),
  Manager: ['employees.read', 'organization.read', 'attendance.read', 'attendance.approve', 'shifts.read', 'leave.read', 'leave.approve', 'expenses.approve', 'recruitment.read', 'reports.read', ...SELF],
  Employee: SELF,
};

// New permissions are granted once to the default roles; after that, admins decide in the app.
const chatUseIsNew = !(await prisma.permission.findUnique({ where: { key: 'chat.use' } }));
const chatManageIsNew = !(await prisma.permission.findUnique({ where: { key: 'chat.manage' } }));
for (const key of PERMISSIONS) {
  await prisma.permission.upsert({ where: { key }, update: {}, create: { key } });
}
const perms = await prisma.permission.findMany();
const byKey = Object.fromEntries(perms.map((p) => [p.key, p.id]));

for (const [name, keys] of Object.entries(ROLES)) {
  const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
  // Super Admin always gets every permission (including newly added ones). Other roles only get their
  // defaults when empty, so customisations made in the app survive a re-seed.
  const existing = await prisma.rolePermission.count({ where: { roleId: role.id } });
  if (name === 'Super Admin' || existing === 0) {
    await prisma.rolePermission.createMany({ data: keys.map((k) => ({ roleId: role.id, permissionId: byKey[k] })), skipDuplicates: true });
  }
}

const grant = async (roleName, key) => {
  const r = await prisma.role.findUnique({ where: { name: roleName } });
  if (r) await prisma.rolePermission.createMany({ data: [{ roleId: r.id, permissionId: byKey[key] }], skipDuplicates: true });
};
if (chatUseIsNew) for (const r of ['HR Admin', 'Manager', 'Employee']) await grant(r, 'chat.use');
if (chatManageIsNew) await grant('HR Admin', 'chat.manage');

const email = (process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local').toLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD;
if (!password) throw new Error('Set SEED_ADMIN_PASSWORD in .env before seeding');
const superAdmin = await prisma.role.findUnique({ where: { name: 'Super Admin' } });
await prisma.user.upsert({
  where: { email },
  update: {},
  create: { email, passwordHash: await bcrypt.hash(password, 12), roleId: superAdmin.id },
});
console.log(`Seeded ${PERMISSIONS.length} permissions, ${Object.keys(ROLES).length} roles, admin ${email}`);
await prisma.$disconnect();
