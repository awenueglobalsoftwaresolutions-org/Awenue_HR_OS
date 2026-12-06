import { prisma } from '../../config/db.js';
import { todayUTC, iso } from '../leave/leave.dates.js';
import { text } from './employee.logic.js';

// Directory export. Sensitive personal fields (date of birth, gender, address) are never exported.
const HEAD = ['Employee ID', 'First name', 'Last name', 'Work email', 'Phone', 'Category', 'Department', 'Job title', 'Location', 'Reports to', 'Joining date', 'Status'];
const esc = (v) => { const s = text(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function directoryCsv(query) {
  const where = { deletedAt: null };
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.designationId) where.designationId = query.designationId;
  if (query.locationId) where.locationId = query.locationId;
  if (query.category) where.category = query.category;
  if (query.status) where.isActive = query.status === 'active';
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) where.AND = tokens.map((t) => ({ OR: ['firstName', 'lastName', 'employeeCode', 'workEmail'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) }));
  const rows = await prisma.employee.findMany({
    where, orderBy: { employeeCode: 'asc' }, take: 5000,
    include: {
      department: { select: { name: true } }, designation: { select: { title: true } },
      location: { select: { name: true } }, manager: { select: { firstName: true, lastName: true } },
    },
  });
  const lines = rows.map((e) => [
    e.employeeCode, e.firstName, e.lastName, e.workEmail, e.phone, e.category,
    e.department?.name, e.designation?.title, e.location?.name,
    e.manager ? `${e.manager.firstName} ${e.manager.lastName}` : '',
    iso(e.joiningDate), e.isActive ? 'Active' : 'Inactive',
  ].map(esc).join(','));
  return [HEAD.join(','), ...lines].join('\r\n');
}

// Employee ids that are on approved leave today, for greying out in the directory.
export async function onLeaveTodayIds(ids) {
  const today = todayUTC();
  const rows = await prisma.leaveRequest.findMany({
    where: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today }, employeeId: { in: ids } },
    select: { employeeId: true },
  });
  return new Set(rows.map((r) => r.employeeId));
}
