import { PrismaClient } from '@prisma/client';

function buildDatasourceUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (!u.searchParams.has('connect_timeout')) u.searchParams.set('connect_timeout', '20');
    if (!u.searchParams.has('pool_timeout')) u.searchParams.set('pool_timeout', '20');
    return u.toString();
  } catch {
    return raw;
  }
}

const url = buildDatasourceUrl();
export const prisma = new PrismaClient(url ? { datasources: { db: { url } } } : undefined);
