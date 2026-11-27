// Focused smoke test for Milestone 2. Run with the API already started: npm run test:org
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let token; let failed = 0;
const tag = `T${Date.now().toString(36)}`;

async function call(method, path, body, auth = true) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => ({})) };
}
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${extra}`}`);
  if (!cond) failed += 1;
}

const login = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', password: process.env.SEED_ADMIN_PASSWORD }, false);
check('admin login', login.status === 200, JSON.stringify(login.data));
token = login.data.token;

check('unauthenticated request blocked', (await call('GET', '/org/departments', null, false)).status === 401);

const parent = await call('POST', '/org/departments', { name: `Eng ${tag}`, code: tag.slice(0, 6).toUpperCase() });
check('create department', parent.status === 201, JSON.stringify(parent.data));
const child = await call('POST', '/org/departments', { name: `Platform ${tag}`, parentId: parent.data.id });
check('create child department', child.status === 201 && child.data.parent?.id === parent.data.id);
check('duplicate name rejected (409)', (await call('POST', '/org/departments', { name: `Eng ${tag}` })).status === 409);
check('validation error (400)', (await call('POST', '/org/departments', { name: '' })).status === 400);

const cycle = await call('PATCH', `/org/departments/${parent.data.id}`, { parentId: child.data.id });
check('hierarchy cycle rejected (400)', cycle.status === 400, JSON.stringify(cycle.data));
check('self-parent rejected (400)', (await call('PATCH', `/org/departments/${parent.data.id}`, { parentId: parent.data.id })).status === 400);

const upd = await call('PATCH', `/org/departments/${child.data.id}`, { name: `Platform2 ${tag}` });
check('update keeps untouched fields', upd.status === 200 && upd.data.name === `Platform2 ${tag}` && upd.data.parentId === parent.data.id);

const team = await call('POST', '/org/teams', { name: `Core ${tag}`, departmentId: child.data.id });
check('create team', team.status === 201);
const des = await call('POST', '/org/designations', { title: `Engineer ${tag}`, level: 3 });
check('create designation', des.status === 201);
const loc = await call('POST', '/org/locations', { name: `HQ ${tag}`, city: 'Prayagraj', country: 'India' });
check('create location', loc.status === 201);

const list = await call('GET', `/org/departments?q=${tag}`);
check('search + pagination shape', list.status === 200 && list.data.total >= 2 && Array.isArray(list.data.items));
const tree = await call('GET', '/org/hierarchy');
const root = tree.data.find?.((n) => n.id === parent.data.id);
check('hierarchy tree nests child', !!root && root.children.some((c) => c.id === child.data.id));

check('delete blocked while team exists (409)', (await call('DELETE', `/org/departments/${child.data.id}`)).status === 409);
check('delete team', (await call('DELETE', `/org/teams/${team.data.id}`)).status === 204);
check('delete child dept', (await call('DELETE', `/org/departments/${child.data.id}`)).status === 204);
check('delete parent dept', (await call('DELETE', `/org/departments/${parent.data.id}`)).status === 204);
check('deleted record is 404', (await call('GET', `/org/departments/${parent.data.id}`)).status === 404);
const again = await call('POST', '/org/departments', { name: `Eng ${tag}` });
check('re-create after delete restores record', again.status === 201 && again.data.id === parent.data.id);

await call('DELETE', `/org/departments/${parent.data.id}`);
await call('DELETE', `/org/designations/${des.data.id}`);
await call('DELETE', `/org/locations/${loc.data.id}`);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
