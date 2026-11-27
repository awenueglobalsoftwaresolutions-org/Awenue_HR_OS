import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';

/**
 * Generic soft-delete CRUD used by every organization entity.
 * Adds: pagination/search/filters, duplicate detection (restores soft-deleted
 * rows with the same key), delete guards and audit logging.
 */
export function createCrud({
  model, entity, searchFields, filterFields = [], include, orderBy,
  duplicateWhere, beforeSave, deleteBlockers,
}) {
  const db = () => prisma[model];

  const mustFind = async (id) => {
    const row = await db().findFirst({ where: { id, deletedAt: null }, include });
    if (!row) throw new HttpError(404, `${entity} not found`);
    return row;
  };

  async function list(query) {
    const where = { deletedAt: null };
    for (const f of filterFields) if (query[f]) where[f] = query[f];
    if (query.q) where.OR = searchFields.map((f) => ({ [f]: { contains: query.q, mode: 'insensitive' } }));
    const [items, total] = await Promise.all([
      db().findMany({ where, include, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
      db().count({ where }),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }

  async function create(data, user, ip) {
    if (beforeSave) await beforeSave(data);
    const existing = await db().findFirst({ where: duplicateWhere(data) });
    if (existing && !existing.deletedAt) throw new HttpError(409, `${entity} already exists`);

    if (existing) { // same key was soft-deleted earlier: bring it back with the new data
      const row = await db().update({ where: { id: existing.id }, data: { ...data, deletedAt: null }, include });
      await audit({ actorId: user.id, action: 'RESTORE', entity, entityId: row.id, after: data, ip });
      return row;
    }
    const row = await db().create({ data, include });
    await audit({ actorId: user.id, action: 'CREATE', entity, entityId: row.id, after: data, ip });
    return row;
  }

  async function update(id, data, user, ip) {
    const before = await mustFind(id);
    if (beforeSave) await beforeSave(data, id);
    const dup = await db().findFirst({ where: { ...duplicateWhere({ ...before, ...data }), NOT: { id } } });
    if (dup) throw new HttpError(409, `${entity} with this name already exists`);
    const row = await db().update({ where: { id }, data, include });
    await audit({ actorId: user.id, action: 'UPDATE', entity, entityId: id, before: data && pick(before, data), after: data, ip });
    return row;
  }

  async function remove(id, user, ip) {
    await mustFind(id);
    const blockers = deleteBlockers ? (await deleteBlockers(id)).filter(Boolean) : [];
    if (blockers.length) throw new HttpError(409, `Cannot delete: still has ${blockers.join(', ')}`);
    await db().update({ where: { id }, data: { deletedAt: new Date() } });
    await audit({ actorId: user.id, action: 'DELETE', entity, entityId: id, ip });
  }

  return { list, create, update, remove, get: mustFind };
}

const pick = (obj, ref) => Object.fromEntries(Object.keys(ref).map((k) => [k, obj[k] ?? null]));
