import { prisma } from '../../config/db.js';
import { audit } from '../audit/audit.service.js';

const KEY = 'app';

export const DEFAULTS = {
  company: { name: 'My Company', legalName: null, email: null, phone: null, website: null, address: null, country: null },
  workweek: { workingDays: [1, 2, 3, 4, 5], standardDailyHours: 8 }, // 0 = Sunday
  general: { timezone: 'UTC', fiscalYearStartMonth: 1, employeeIdPrefix: 'AWN-' },
};

const merge = (stored = {}) => Object.fromEntries(
  Object.keys(DEFAULTS).map((section) => [section, { ...DEFAULTS[section], ...(stored[section] || {}) }]),
);

// Shared service: any module reads company configuration through here. `client` may be a transaction.
export async function getSettings(client = prisma) {
  const row = await client.companySetting.findUnique({ where: { key: KEY } });
  return merge(row?.value);
}

export const getEmployeeIdPrefix = async (client = prisma) => (await getSettings(client)).general.employeeIdPrefix;

export async function saveSettings(data, user, ip) {
  const before = await getSettings();
  const value = merge(data);
  await prisma.companySetting.upsert({
    where: { key: KEY },
    update: { value, updatedById: user.id },
    create: { key: KEY, value, updatedById: user.id },
  });
  const sections = Object.keys(value).filter((s) => JSON.stringify(before[s]) !== JSON.stringify(value[s]));
  await audit({
    actorId: user.id, action: 'UPDATE', entity: 'CompanySetting', entityId: KEY, ip,
    before: Object.fromEntries(sections.map((s) => [s, before[s]])),
    after: Object.fromEntries(sections.map((s) => [s, value[s]])),
  });
  return value;
}
