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
