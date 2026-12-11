import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { completeness } from '../employees/employee.logic.js';

const profileInclude = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  team: { select: { id: true, name: true } },
  location: { select: { id: true, name: true, city: true } },
  manager: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
  reports: { where: { deletedAt: null, isActive: true }, select: { id: true, employeeCode: true, firstName: true, lastName: true, designation: { select: { title: true } } }, orderBy: { firstName: 'asc' } },
};

export async function profile(user) {
  const employee = await prisma.employee.findFirst({
    where: { userId: user.id, deletedAt: null },
    include: profileInclude,
  });
  if (!employee) return { linked: false };
  const { photoKey, photoMime, photoUpdatedAt, ...base } = employee;
  return {
    linked: true,
    profile: {
      ...base,
      hasPhoto: !!photoKey,
      completeness: completeness(employee),
    },
  };
}

export async function updateContact(data, user, ip) {
  const employee = await prisma.employee.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true, phone: true, address: true },
  });
  if (!employee) throw new HttpError(400, 'Your account is not linked to an employee record');

  const changes = Object.fromEntries(
    Object.entries(data).filter(([field, value]) => value !== undefined && value !== employee[field]),
  );
  if (!Object.keys(changes).length) return { updated: false };

  await prisma.employee.update({ where: { id: employee.id }, data: changes });
  await audit({
    actorId: user.id,
    action: 'PROFILE_CONTACT_UPDATE',
    entity: 'Employee',
    entityId: employee.id,
    before: Object.fromEntries(Object.keys(changes).map((field) => [field, employee[field]])),
    after: changes,
    ip,
  });
  return { updated: true };
}
