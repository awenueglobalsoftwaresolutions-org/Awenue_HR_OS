// Focused smoke test for Milestone 3. API must be running: npm run test:employees
// Note: login is rate-limited to 10 attempts / 15 min; this script uses 2 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let adminToken; let failed = 0;
const tag = `t${Date.now().toString(36)}`;

async function call(method, path, body, token = adminToken) {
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
const emp = (over = {}) => ({
  firstName: 'Test', lastName: `User${tag}`, workEmail: `${tag}.${Math.random().toString(36).slice(2, 6)}@example.com`,
  category: 'FULL_TIME', joiningDate: '2024-04-01', dateOfBirth: '1992-05-10', gender: 'Female', address: '1 Test Street', ...over,
});

const login = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', password: process.env.SEED_ADMIN_PASSWORD }, null);
check('admin login', login.status === 200, JSON.stringify(login.data));
adminToken = login.data.token;

const dept = (await call('POST', '/org/departments', { name: `D1 ${tag}` })).data;
const dept2 = (await call('POST', '/org/departments', { name: `D2 ${tag}` })).data;
const team2 = (await call('POST', '/org/teams', { name: `T2 ${tag}`, departmentId: dept2.id })).data;
const des = (await call('POST', '/org/designations', { title: `Role ${tag}` })).data;
const loc = (await call('POST', '/org/locations', { name: `Loc ${tag}` })).data;

const a = await call('POST', '/employees', emp({ departmentId: dept.id, designationId: des.id, locationId: loc.id }));
check('create employee with generated ID', a.status === 201 && /^AWN-\d{4,}$/.test(a.data.employeeCode), JSON.stringify(a.data));
const b = await call('POST', '/employees', emp({ managerId: a.data.id, departmentId: dept.id }));
check('create employee with reporting manager', b.status === 201 && b.data.manager?.id === a.data.id);
check('IDs are unique and increasing', a.data.employeeCode < b.data.employeeCode);

check('duplicate email rejected (409)', (await call('POST', '/employees', emp({ workEmail: a.data.workEmail }))).status === 409);
check('invalid email rejected (400)', (await call('POST', '/employees', emp({ workEmail: 'nope' }))).status === 400);
check('future date of birth rejected (400)', (await call('POST', '/employees', emp({ dateOfBirth: '2999-01-01' }))).status === 400);
check('unknown department rejected (400)', (await call('POST', '/employees', emp({ departmentId: 'does-not-exist' }))).status === 400);
check('team from another department rejected (400)', (await call('POST', '/employees', emp({ departmentId: dept.id, teamId: team2.id }))).status === 400);

check('manager = self rejected (400)', (await call('PATCH', `/employees/${a.data.id}`, { managerId: a.data.id })).status === 400);
check('reporting loop rejected (400)', (await call('PATCH', `/employees/${a.data.id}`, { managerId: b.data.id })).status === 400);

const upd = await call('PATCH', `/employees/${b.data.id}`, { phone: '+91 99999 00000', departmentId: dept2.id, teamId: team2.id });
check('update employee (partial)', upd.status === 200 && upd.data.phone === '+91 99999 00000' && upd.data.team?.id === team2.id && upd.data.managerId === a.data.id);

const byName = await call('GET', `/employees?q=${encodeURIComponent(`Test User${tag}`)}`);
check('search by full-name tokens', byName.status === 200 && byName.data.total >= 2);
const byDept = await call('GET', `/employees?departmentId=${dept.id}&status=active`);
check('filter by department + status', byDept.status === 200 && byDept.data.items.every((e) => e.departmentId === dept.id));
const prof = await call('GET', `/employees/${a.data.id}`);
check('profile lists direct reports', prof.status === 200 && prof.data.reports.some((r) => r.id === b.data.id));

// Login account + access control
const roles = (await call('GET', '/employees/lookup/roles')).data;
const managerRole = roles.find((r) => r.name === 'Manager');
const pw = `Pw-${tag}-12345`;
const acc = await call('POST', `/employees/${a.data.id}/account`, { roleId: managerRole.id, password: pw });
check('create login for employee', acc.status === 201 && acc.data.user?.role?.name === 'Manager', JSON.stringify(acc.data));
check('second login for same employee rejected (409)', (await call('POST', `/employees/${a.data.id}/account`, { roleId: managerRole.id, password: pw })).status === 409);

const mLogin = await call('POST', '/auth/login', { email: a.data.workEmail, password: pw }, null);
check('employee can log in with new account', mLogin.status === 200, JSON.stringify(mLogin.data));
const mt = mLogin.data.token;
const asMgr = await call('GET', `/employees/${b.data.id}`, null, mt);
check('manager can read directory fields', asMgr.status === 200 && asMgr.data.firstName === 'Test');
check('confidential fields hidden from manager', asMgr.status === 200 && !('dateOfBirth' in asMgr.data) && !('address' in asMgr.data) && !('gender' in asMgr.data));
const asMgrSelf = await call('GET', `/employees/${a.data.id}`, null, mt);
check('employee sees own confidential fields', asMgrSelf.status === 200 && 'dateOfBirth' in asMgrSelf.data);
check('manager cannot create employees (403)', (await call('POST', '/employees', emp(), mt)).status === 403);
check('manager cannot edit employees (403)', (await call('PATCH', `/employees/${b.data.id}`, { phone: '1' }, mt)).status === 403);
check('manager cannot deactivate (403)', (await call('POST', `/employees/${b.data.id}/deactivate`, null, mt)).status === 403);

// Deactivation blocks login
const deact = await call('POST', `/employees/${a.data.id}/deactivate`);
check('deactivate employee', deact.status === 200 && deact.data.isActive === false && deact.data.user.isActive === false);
check('deactivated user token stops working (401)', (await call('GET', '/auth/me', null, mt)).status === 401);
check('inactive manager cannot be newly assigned (400)', (await call('POST', '/employees', emp({ managerId: a.data.id }))).status === 400);
const react = await call('POST', `/employees/${a.data.id}/activate`);
check('reactivate employee', react.status === 200 && react.data.isActive === true);

await call('POST', `/employees/${b.data.id}/deactivate`);
await call('POST', `/employees/${a.data.id}/deactivate`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
console.log(`(test data tagged "${tag}" is left behind, employees are deactivated)`);
process.exit(failed ? 1 : 0);
