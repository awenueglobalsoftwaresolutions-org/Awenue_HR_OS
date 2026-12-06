import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { createCrud } from './org.crud.js';

const activeEmployees = { employees: { where: { deletedAt: null } } };
const countLabel = (n, label) => (n ? `${n} ${label}` : null);

export const departments = createCrud({
  model: 'department',
  entity: 'Department',
  searchFields: ['name', 'code'],
  filterFields: ['parentId'],
  orderBy: { name: 'asc' },
  include: { parent: { select: { id: true, name: true } }, _count: { select: { ...activeEmployees } } },
  duplicateWhere: (d) => ({ name: d.name }),
  async beforeSave(data, id) {
    if (!data.parentId) return;
    const parent = await prisma.department.findFirst({ where: { id: data.parentId, deletedAt: null } });
    if (!parent) throw new HttpError(400, 'Parent department not found');
    // Reject cycles: walk up from the new parent; hitting this department means a loop.
    let cur = data.parentId;
    for (let i = 0; cur && i < 100; i += 1) {
      if (cur === id) throw new HttpError(400, 'A department cannot be its own ancestor');
      cur = (await prisma.department.findUnique({ where: { id: cur }, select: { parentId: true } }))?.parentId;
    }
  },
  deleteBlockers: async (id) => {
    const [children, teams, emps] = await Promise.all([
      prisma.department.count({ where: { parentId: id, deletedAt: null } }),
      prisma.team.count({ where: { departmentId: id, deletedAt: null } }),
      prisma.employee.count({ where: { departmentId: id, deletedAt: null } }),
    ]);
    return [countLabel(children, 'sub-departments'), countLabel(teams, 'teams'), countLabel(emps, 'employees')];
  },
});

export const designations = createCrud({
  model: 'designation',
  entity: 'Designation',
  searchFields: ['title'],
  orderBy: [{ level: 'asc' }, { title: 'asc' }],
  include: { _count: { select: { ...activeEmployees } } },
  duplicateWhere: (d) => ({ title: d.title }),
  deleteBlockers: async (id) => [countLabel(await prisma.employee.count({ where: { designationId: id, deletedAt: null } }), 'employees')],
});

export const locations = createCrud({
  model: 'location',
  entity: 'Location',
  searchFields: ['name', 'city', 'country'],
  orderBy: { name: 'asc' },
  include: { _count: { select: { ...activeEmployees } } },
  duplicateWhere: (d) => ({ name: d.name }),
  deleteBlockers: async (id) => [countLabel(await prisma.employee.count({ where: { locationId: id, deletedAt: null } }), 'employees')],
});

export const teams = createCrud({
  model: 'team',
  entity: 'Team',
  searchFields: ['name'],
  filterFields: ['departmentId'],
  orderBy: { name: 'asc' },
  include: { department: { select: { id: true, name: true } }, _count: { select: { ...activeEmployees } } },
  duplicateWhere: (d) => ({ departmentId: d.departmentId, name: d.name }),
  async beforeSave(data) {
    if (!data.departmentId) return;
    const dept = await prisma.department.findFirst({ where: { id: data.departmentId, deletedAt: null } });
    if (!dept) throw new HttpError(400, 'Department not found');
  },
  deleteBlockers: async (id) => [countLabel(await prisma.employee.count({ where: { teamId: id, deletedAt: null } }), 'employees')],
});

// Department tree with headcount and team count, for the hierarchy view.
export async function hierarchy() {
  const rows = await prisma.department.findMany({
    where: { deletedAt: null },
    orderBy: { name: 'asc' },
    select: {
      id: true, name: true, code: true, parentId: true,
      _count: { select: { employees: { where: { deletedAt: null } }, teams: { where: { deletedAt: null } } } },
    },
  });
  const nodes = new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, code: r.code, employees: r._count.employees, teams: r._count.teams, children: [] }]));
  const roots = [];
  for (const r of rows) {
    const node = nodes.get(r.id);
    const parent = r.parentId && nodes.get(r.parentId);
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

// Full organisation structure: departments nested under their parents, each with its teams and headcount.
export async function orgTree() {
  const [depts, teams, byDept] = await Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, parentId: true } }),
    prisma.team.findMany({
      where: { deletedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true, departmentId: true, _count: { select: { employees: { where: { deletedAt: null, isActive: true } } } } },
    }),
    prisma.employee.groupBy({ by: ['departmentId'], where: { deletedAt: null, isActive: true }, _count: { _all: true } }),
  ]);
  const people = Object.fromEntries(byDept.filter((c) => c.departmentId).map((c) => [c.departmentId, c._count._all]));
  const nodes = new Map(depts.map((d) => [d.id, { id: d.id, name: d.name, code: d.code, parentId: d.parentId, people: people[d.id] ?? 0, teams: [], children: [] }]));
  for (const t of teams) nodes.get(t.departmentId)?.teams.push({ id: t.id, name: t.name, people: t._count.employees });
  const roots = [];
  for (const d of depts) {
    const node = nodes.get(d.id);
    const parent = d.parentId && nodes.get(d.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const total = (n) => { n.total = n.people + n.children.reduce((s, c) => s + total(c), 0); return n.total; };
  roots.forEach(total);
  return { roots, unassigned: people[null] ?? byDept.find((c) => c.departmentId === null)?._count._all ?? 0 };
}

// Reporting lines: who reports to whom. Everyone is shown under their manager; people without one are roots.
export async function reportingTree() {
  const LIMIT = 2000;
  const emps = await prisma.employee.findMany({
    where: { deletedAt: null, isActive: true }, orderBy: { employeeCode: 'asc' }, take: LIMIT,
    select: { id: true, firstName: true, lastName: true, employeeCode: true, managerId: true, designation: { select: { title: true } }, department: { select: { name: true } } },
  });
  const byId = new Map(emps.map((e) => [e.id, { id: e.id, name: `${e.firstName} ${e.lastName}`, code: e.employeeCode, title: e.designation?.title ?? null, department: e.department?.name ?? null, children: [] }]));
  const roots = [];
  for (const e of emps) {
    const node = byId.get(e.id);
    const manager = e.managerId && byId.get(e.managerId);
    (manager ? manager.children : roots).push(node);
  }
  return { roots, total: emps.length, truncated: emps.length >= LIMIT };
}
