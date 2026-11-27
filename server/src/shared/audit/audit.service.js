import { prisma } from '../../config/db.js';

// Shared audit service: every module records mutations through this.
export async function audit({ actorId = null, action, entity, entityId = null, before = null, after = null, ip = null }) {
  try {
    await prisma.auditLog.create({ data: { actorId, action, entity, entityId, before, after, ip } });
  } catch (err) {
    console.error('audit log failed:', err.message); // never break the main operation
  }
}
