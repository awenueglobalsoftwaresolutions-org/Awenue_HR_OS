// Focused smoke test for Shifts and Onboarding. API must be running: npm run test:shifts-onboarding
// Login is rate-limited to 10 attempts / 15 min; this script uses 3 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const DAY = 864e5;
const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => iso(new Date(Date.now() + n * DAY));

async function call(method, path, body, token) {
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
const loginAs = (email, password) => call('POST', '/auth/login', { email, password }, null);

const a = await loginAs(process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', process.env.SEED_ADMIN_PASSWORD);
check('admin login', a.status === 200);
const admin = a.data.token;
const A = (m, p, b) => call(m, p, b, admin);

// ---- Setup: manager + employee who reports to them (with logins)
const roles = (await A('GET', '/employees/lookup/roles')).data;
const roleId = (n) => roles.find((r) => r.name === n).id;
const pw = `Pw-${tag}-12345`;
const mgrEmail = `mgr.${tag}@example.com`;
const empEmail = `emp.${tag}@example.com`;
const mgr = (await A('POST', '/employees', { firstName: 'Lead', lastName: `S${tag}`, workEmail: mgrEmail, category: 'FULL_TIME', joiningDate: '2024-01-10', account: { roleId: roleId('Manager'), password: pw } })).data;
const emp = (await A('POST', '/employees', { firstName: 'Hire', lastName: `N${tag}`, workEmail: empEmail, category: 'FULL_TIME', joiningDate: plus(0), managerId: mgr.id, account: { roleId: roleId('Employee'), password: pw } })).data;
check('setup manager and new hire', !!mgr.id && !!emp.user);
const M = (await loginAs(mgrEmail, pw)).data.token;
const E = (await loginAs(empEmail, pw)).data.token;

// ---- Shifts
const shift = await A('POST', '/shifts', { name: `Day ${tag}`, code: `D${tag}`.slice(0, 10), startTime: '09:00', endTime: '18:00', breakMinutes: 60, graceMinutes: 10 });
check('create shift', shift.status === 201 && shift.data.graceMinutes === 10, JSON.stringify(shift.data));
check('duplicate shift code rejected (409)', (await A('POST', '/shifts', { name: 'x', code: shift.data.code, startTime: '08:00', endTime: '16:00' })).status === 409);
check('same start and end rejected (400)', (await A('POST', '/shifts', { name: 'x', code: `Z${tag}`.slice(0, 10), startTime: '08:00', endTime: '08:00' })).status === 400);
check('bad time format rejected (400)', (await A('POST', '/shifts', { name: 'x', code: `Y${tag}`.slice(0, 10), startTime: '9am', endTime: '18:00' })).status === 400);
const patched = await A('PATCH', `/shifts/${shift.data.id}`, { name: `Day renamed ${tag}` });
check('partial update keeps other fields', patched.status === 200 && patched.data.graceMinutes === 10 && patched.data.isActive === true, JSON.stringify(patched.data));
check('employee cannot manage shifts (403)', (await call('POST', '/shifts', { name: 'x', code: `X${tag}`.slice(0, 10), startTime: '08:00', endTime: '16:00' }, E)).status === 403);
check('employee cannot read the roster (403)', (await call('GET', `/schedule/roster?from=${plus(0)}&to=${plus(1)}`, null, E)).status === 403);

// ---- Assignment
const from = plus(-1); const to = plus(1); // covers yesterday..tomorrow so check-in works whatever the company-local date is
const as1 = await A('PUT', '/schedule/assign', { employeeIds: [emp.id], shiftId: shift.data.id, from, to, onlyWorkingDays: false });
check('assign shift to employee for 3 days', as1.status === 200 && as1.data.entries === 3, JSON.stringify(as1.data));
check('assign with unknown employee rejected (400)', (await A('PUT', '/schedule/assign', { employeeIds: ['nope'], shiftId: shift.data.id, from, to })).status === 400);
check('assign range reversed rejected (400)', (await A('PUT', '/schedule/assign', { employeeIds: [emp.id], shiftId: shift.data.id, from: to, to: from })).status === 400);
const off = await A('PUT', '/schedule/assign', { employeeIds: [emp.id], shiftId: null, from: plus(2), to: plus(2), onlyWorkingDays: false });
check('assign week off (null shift)', off.status === 200 && off.data.entries === 1);
check('re-assigning overwrites, not duplicates', (await A('PUT', '/schedule/assign', { employeeIds: [emp.id], shiftId: shift.data.id, from: plus(2), to: plus(2), onlyWorkingDays: false })).data.entries === 1);

const roster = await A('GET', `/schedule/roster?from=${from}&to=${to}&q=${encodeURIComponent(`Hire N${tag}`)}`);
const row = roster.data.items?.find((i) => i.employee.id === emp.id);
check('roster shows assigned shift per day', roster.status === 200 && row && roster.data.dates.length === 3 && row.days[roster.data.dates[0]]?.shift?.code === shift.data.code, JSON.stringify(roster.data).slice(0, 300));
check('roster over 31 days rejected (400)', (await A('GET', `/schedule/roster?from=${plus(0)}&to=${plus(40)}`)).status === 400);
const mine = await call('GET', `/schedule/my?from=${from}&to=${to}`, null, E);
check('employee sees own schedule', mine.status === 200 && mine.data.days.length === 3 && mine.data.days.every((d) => d.shift?.code === shift.data.code));
check('manager cannot read my schedule as employee (no own record => 400)', (await call('GET', `/schedule/my?from=${from}&to=${to}`, null, M)).status === 400);

// ---- Attendance uses the schedule for lateness
const ci = await call('POST', '/attendance/check-in', {}, E);
check('check-in on a scheduled day reports lateness (number)', ci.status === 201 && typeof ci.data.lateMinutes === 'number', JSON.stringify(ci.data));
await call('POST', '/attendance/check-out', {}, E);
const mm = await call('GET', `/attendance/my-month?month=${from.slice(0, 7)}`, null, E);
check('monthly summary includes late count', mm.status === 200 && typeof mm.data.summary.late === 'number', JSON.stringify(mm.data.summary));

// ---- Deactivated shifts cannot be newly assigned
await A('PATCH', `/shifts/${shift.data.id}`, { isActive: false });
check('inactive shift cannot be assigned (400)', (await A('PUT', '/schedule/assign', { employeeIds: [emp.id], shiftId: shift.data.id, from: plus(5), to: plus(5), onlyWorkingDays: false })).status === 400);
check('inactive shift hidden from default list', !(await A('GET', '/shifts')).data.some((s) => s.id === shift.data.id));

// ---- Onboarding templates
const tpl = await A('POST', '/onboarding/templates', {
  name: `Std ${tag}`, description: 'test',
  tasks: [
    { title: 'Sign offer letter', category: 'DOCUMENTS', ownerRole: 'HR', dueDays: -2 },
    { title: 'Welcome call', category: 'ADMIN', ownerRole: 'MANAGER', dueDays: 3 },
    { title: 'Read handbook', category: 'TRAINING', ownerRole: 'EMPLOYEE', dueDays: 0 },
  ],
});
check('create template with tasks', tpl.status === 201 && tpl.data.tasks.length === 3, JSON.stringify(tpl.data));
check('duplicate template name rejected (409)', (await A('POST', '/onboarding/templates', { name: `Std ${tag}`, tasks: [{ title: 'a', category: 'OTHER', ownerRole: 'HR', dueDays: 0 }] })).status === 409);
check('template without tasks rejected (400)', (await A('POST', '/onboarding/templates', { name: `Empty ${tag}`, tasks: [] })).status === 400);
check('dueDays out of range rejected (400)', (await A('POST', '/onboarding/templates', { name: `Far ${tag}`, tasks: [{ title: 'a', category: 'OTHER', ownerRole: 'HR', dueDays: 900 }] })).status === 400);
const tu = await A('PATCH', `/onboarding/templates/${tpl.data.id}`, { description: 'updated' });
check('partial template update keeps tasks and active flag', tu.status === 200 && tu.data.tasks.length === 3 && tu.data.isActive === true);

// ---- Plan
const plan = await A('POST', '/onboarding/plans', { employeeId: emp.id, templateId: tpl.data.id });
check('start plan', plan.status === 201 && plan.data.id, JSON.stringify(plan.data));
check('second plan for same employee rejected (409)', (await A('POST', '/onboarding/plans', { employeeId: emp.id, templateId: tpl.data.id })).status === 409);
const hrView = await A('GET', `/onboarding/plans/${plan.data.id}`);
const items = hrView.data.items ?? [];
const hrItem = items.find((i) => i.ownerRole === 'HR');
const mgrItem = items.find((i) => i.ownerRole === 'MANAGER');
const empItem = items.find((i) => i.ownerRole === 'EMPLOYEE');
check('HR view shows all 3 tasks with due dates', items.length === 3 && items.every((i) => i.dueDate));
check('owners resolved: manager task -> manager, employee task -> new hire, HR task -> unowned', mgrItem?.ownerUserId === mgr.user.id && empItem?.ownerUserId === emp.user.id && hrItem?.ownerUserId === null, JSON.stringify(items));
check('due date is joining date plus offset', empItem && mgrItem && new Date(mgrItem.dueDate) > new Date(empItem.dueDate));
check('plan progress starts at 0%', hrView.data.progress.percent === 0 && hrView.data.progress.total === 3);
check('manager was notified of assigned tasks', (await call('GET', '/notifications', null, M)).data.some((n) => n.title === 'Onboarding tasks assigned'));
const mView = await call('GET', `/onboarding/plans/${plan.data.id}`, null, M);
check('manager sees only their own tasks', mView.status === 200 && mView.data.items.length === 1 && mView.data.items[0].id === mgrItem.id);
const eView = await call('GET', `/onboarding/plans/mine`, null, E);
check('new hire sees own plan with all tasks', eView.status === 200 && eView.data.items.length === 3);
check('new hire cannot update manager task (403)', (await call('PATCH', `/onboarding/items/${mgrItem.id}`, { status: 'DONE' }, E)).status === 403);
check('employee cannot start plans (403)', (await call('POST', '/onboarding/plans', { employeeId: emp.id, templateId: tpl.data.id }, E)).status === 403);

const myM = await call('GET', '/onboarding/items/mine?scope=open', null, M);
check('manager "my tasks" lists the open task', myM.status === 200 && myM.data.some((i) => i.id === mgrItem.id));
check('manager completes their task', (await call('PATCH', `/onboarding/items/${mgrItem.id}`, { status: 'DONE', note: 'called' }, M)).data.status === 'DONE');
check('new hire completes their task', (await call('PATCH', `/onboarding/items/${empItem.id}`, { status: 'DONE' }, E)).data.status === 'DONE');
check('empty update rejected (400)', (await call('PATCH', `/onboarding/items/${empItem.id}`, {}, E)).status === 400);
const midway = await A('GET', `/onboarding/plans/${plan.data.id}`);
check('progress updates after tasks are done', midway.data.progress.done === 2 && midway.data.progress.percent === 67, JSON.stringify(midway.data.progress));
check('plan still in progress before HR task', midway.data.status === 'IN_PROGRESS');
const hrDone = await A('PATCH', `/onboarding/items/${hrItem.id}`, { status: 'SKIPPED', note: 'not needed' });
check('HR skips the last task', hrDone.data.status === 'SKIPPED');
const completed = await A('GET', `/onboarding/plans/${plan.data.id}`);
check('plan auto-completes when all tasks are done or skipped', completed.data.status === 'COMPLETED' && !!completed.data.completedAt, JSON.stringify(completed.data.status));
check('reopening a task reopens the plan', (await A('PATCH', `/onboarding/items/${hrItem.id}`, { status: 'PENDING' })).status === 200 && (await A('GET', `/onboarding/plans/${plan.data.id}`)).data.status === 'IN_PROGRESS');

const listed = await A('GET', `/onboarding/plans?q=${encodeURIComponent(`Hire N${tag}`)}`);
check('plans list shows progress and overdue count', listed.status === 200 && listed.data.items.some((p) => p.id === plan.data.id && typeof p.overdue === 'number' && p.progress.total === 3));
check('employee cannot list all plans (403)', (await call('GET', '/onboarding/plans', null, E)).status === 403);

const cancel = await A('POST', `/onboarding/plans/${plan.data.id}/cancel`);
check('cancel plan', cancel.status === 200);
check('cancelled plan items cannot be changed (409)', (await A('PATCH', `/onboarding/items/${hrItem.id}`, { status: 'DONE' })).status === 409);
check('cancelled plan cannot be cancelled twice (409)', (await A('POST', `/onboarding/plans/${plan.data.id}/cancel`)).status === 409);
const restart = await A('POST', '/onboarding/plans', { employeeId: emp.id, templateId: tpl.data.id });
check('a cancelled plan can be restarted', restart.status === 201 && restart.data.id !== plan.data.id);

// ---- Cleanup
await A('POST', `/employees/${emp.id}/deactivate`);
await A('POST', `/employees/${mgr.id}/deactivate`);
await A('PATCH', `/onboarding/templates/${tpl.data.id}`, { isActive: false });
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
