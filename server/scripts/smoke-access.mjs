// Focused smoke test for Milestone 4 (roles, users, settings, passwords). API must be running: npm run test:access
// Login is rate-limited to 10 attempts / 15 min; this script uses 3 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let admin; let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body, token = admin) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => ({})) };
}
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${extra}`}`);
  if (!cond) failed += 1;
}

const login = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', password: process.env.SEED_ADMIN_PASSWORD }, null);
check('admin login', login.status === 200, JSON.stringify(login.data));
admin = login.data.token;
const adminId = (await call('GET', '/auth/me')).data.user.id;

// ---- Roles
const perms = (await call('GET', '/access/permissions')).data;
check('list permissions', Array.isArray(perms) && perms.includes('employees.read'));
const roles = (await call('GET', '/access/roles')).data;
const byName = (n) => roles.find((r) => r.name === n);
check('system roles present, Super Admin locked', ['Super Admin', 'HR Admin', 'Manager', 'Employee'].every((n) => byName(n)?.isSystem) && byName('Super Admin').locked);
check('Super Admin has every permission', byName('Super Admin').permissions.length === perms.length);

const role = await call('POST', '/access/roles', { name: `Auditor ${tag}`, description: 'test', permissions: ['employees.read', 'audit.read'] });
check('create custom role', role.status === 201 && role.data.permissions.length === 2 && !role.data.isSystem, JSON.stringify(role.data));
check('duplicate role name rejected (409)', (await call('POST', '/access/roles', { name: `Auditor ${tag}`, permissions: [] })).status === 409);
check('unknown permission rejected (400)', (await call('POST', '/access/roles', { name: `Bad ${tag}`, permissions: ['nope.nope'] })).status === 400);
const upd = await call('PATCH', `/access/roles/${role.data.id}`, { permissions: ['employees.read', 'audit.read', 'reports.read'] });
check('update role permissions', upd.status === 200 && upd.data.permissions.includes('reports.read'));
check('system role cannot be renamed (400)', (await call('PATCH', `/access/roles/${byName('Manager').id}`, { name: 'Renamed' })).status === 400);
check('Super Admin cannot be modified (400)', (await call('PATCH', `/access/roles/${byName('Super Admin').id}`, { permissions: [] })).status === 400);
check('system role cannot be deleted (400)', (await call('DELETE', `/access/roles/${byName('Employee').id}`)).status === 400);

// ---- Employee + login with the custom role; permissions apply immediately
const empRes = await call('POST', '/employees', {
  firstName: 'Access', lastName: `Test${tag}`, workEmail: `${tag}@example.com`, category: 'FULL_TIME', joiningDate: '2024-01-15',
  account: { roleId: role.data.id, password: `Pw-${tag}-12345` },
});
check('create employee with custom-role login', empRes.status === 201, JSON.stringify(empRes.data));
const lg = await call('POST', '/auth/login', { email: `${tag}@example.com`, password: `Pw-${tag}-12345` }, null);
let tok = lg.data.token;
check('custom-role user logs in', lg.status === 200, JSON.stringify(lg.data));
check('custom role grants employees.read', (await call('GET', '/employees', null, tok)).status === 200);
check('custom role lacks employees.create (403)', (await call('POST', '/employees', {}, tok)).status === 403);
check('custom role cannot manage roles (403)', (await call('GET', '/access/roles', null, tok)).status === 403);
await call('PATCH', `/access/roles/${role.data.id}`, { permissions: ['audit.read'] });
check('removing permission takes effect immediately (403)', (await call('GET', '/employees', null, tok)).status === 403);
check('cannot delete role while users hold it (409)', (await call('DELETE', `/access/roles/${role.data.id}`)).status === 409);

// ---- Users
const uid = empRes.data.user.id;
const list = await call('GET', `/access/users?q=${tag}`);
check('list/search users with employee link', list.status === 200 && list.data.items.some((u) => u.id === uid && u.employee?.id === empRes.data.id));
check('user list never exposes password hashes', !JSON.stringify(list.data).includes('passwordHash'));
check('cannot deactivate yourself (400)', (await call('PATCH', `/access/users/${adminId}`, { isActive: false })).status === 400);
check('cannot change your own role (400)', (await call('PATCH', `/access/users/${adminId}`, { roleId: byName('Employee').id })).status === 400);

check('deactivate user', (await call('PATCH', `/access/users/${uid}`, { isActive: false })).status === 200);
check('deactivated user token rejected (401)', (await call('GET', '/auth/me', null, tok)).status === 401);
check('reactivate user', (await call('PATCH', `/access/users/${uid}`, { isActive: true })).data.isActive === true);

// ---- Passwords
await sleep(1100); // iat has 1s resolution
check('reset password', (await call('POST', `/access/users/${uid}/reset-password`, { password: `New-${tag}-98765` })).status === 204);
check('old session invalid after reset (401)', (await call('GET', '/auth/me', null, tok)).status === 401);
check('short password rejected (400)', (await call('POST', `/access/users/${uid}/reset-password`, { password: 'short' })).status === 400);
const lg2 = await call('POST', '/auth/login', { email: `${tag}@example.com`, password: `New-${tag}-98765` }, null);
check('login with new password', lg2.status === 200);
tok = lg2.data.token;
check('wrong current password rejected (400)', (await call('POST', '/auth/change-password', { currentPassword: 'wrong', newPassword: 'Another-pass-123' }, tok)).status === 400);
const ch = await call('POST', '/auth/change-password', { currentPassword: `New-${tag}-98765`, newPassword: `Own-${tag}-55555` }, tok);
check('change own password returns working token', ch.status === 200 && (await call('GET', '/auth/me', null, ch.data.token)).status === 200);

// ---- Settings
const s0 = await call('GET', '/settings');
check('settings readable with defaults', s0.status === 200 && s0.data.company?.name && s0.data.workweek.workingDays.length && s0.data.general.timezone);
check('settings readable by non-admin', (await call('GET', '/settings', null, ch.data.token)).status === 200);
check('settings update needs permission (403)', (await call('PUT', '/settings', s0.data, ch.data.token)).status === 403);
check('invalid timezone rejected (400)', (await call('PUT', '/settings', { ...s0.data, general: { ...s0.data.general, timezone: 'Mars/Base' } })).status === 400);
check('invalid ID prefix rejected (400)', (await call('PUT', '/settings', { ...s0.data, general: { ...s0.data.general, employeeIdPrefix: 'bad prefix!' } })).status === 400);
check('no working days rejected (400)', (await call('PUT', '/settings', { ...s0.data, workweek: { ...s0.data.workweek, workingDays: [] } })).status === 400);
const s1 = await call('PUT', '/settings', { ...s0.data, company: { ...s0.data.company, name: `Co ${tag}` }, general: { ...s0.data.general, employeeIdPrefix: 'tst-' } });
check('save settings (prefix upper-cased)', s1.status === 200 && s1.data.company.name === `Co ${tag}` && s1.data.general.employeeIdPrefix === 'TST-', JSON.stringify(s1.data));
const e2 = await call('POST', '/employees', { firstName: 'Prefix', lastName: `Test${tag}`, workEmail: `p.${tag}@example.com`, category: 'INTERN', joiningDate: '2024-02-01' });
check('new employee ID uses configured prefix', e2.status === 201 && e2.data.employeeCode.startsWith('TST-'), e2.data.employeeCode);
await call('PUT', '/settings', s0.data); // restore original settings

// ---- Cleanup: reassign role then delete it
await call('PATCH', `/access/users/${uid}`, { roleId: byName('Employee').id });
check('delete custom role once unused', (await call('DELETE', `/access/roles/${role.data.id}`)).status === 204);
await call('POST', `/employees/${empRes.data.id}/deactivate`);
await call('POST', `/employees/${e2.data.id}/deactivate`);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
