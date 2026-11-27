// Focused smoke test for Milestone 5 (leave + notifications). API must be running: npm run test:leave
// Login is rate-limited to 10 attempts / 15 min; this script uses 4 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const DAY = 864e5;
const iso = (d) => d.toISOString().slice(0, 10);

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
check('admin login', a.status === 200, JSON.stringify(a.data));
const admin = a.data.token;
const A = (m, p, b) => call(m, p, b, admin);

// ---- Setup: leave types and three employees with logins (manager, employee reporting to manager, unrelated)
const settings = (await A('GET', '/settings')).data;
const workingDays = settings.workweek.workingDays;
const paid = (await A('POST', '/leave/types', { name: `Casual ${tag}`, code: `C${tag}`.slice(0, 10), defaultDays: 2, isPaid: true })).data;
const unpaid = (await A('POST', '/leave/types', { name: `Unpaid ${tag}`, code: `U${tag}`.slice(0, 10), defaultDays: 0, isPaid: false })).data;
check('create leave types', !!paid.id && !!unpaid.id, JSON.stringify(paid));
check('duplicate leave type rejected (409)', (await A('POST', '/leave/types', { name: `Casual ${tag}`, code: 'ZZZ', defaultDays: 1 })).status === 409);

const roles = (await A('GET', '/employees/lookup/roles')).data;
const roleId = (n) => roles.find((r) => r.name === n).id;
const mkEmp = async (first, role, managerId) => {
  const email = `${first.toLowerCase()}.${tag}@example.com`;
  const r = await A('POST', '/employees', { firstName: first, lastName: `L${tag}`, workEmail: email, category: 'FULL_TIME', joiningDate: '2024-01-10', managerId, account: { roleId: roleId(role), password: `Pw-${tag}-12345` } });
  return { ...r.data, email, status: r.status };
};
const mgr = await mkEmp('Boss', 'Manager', null);
const emp = await mkEmp('Worker', 'Employee', mgr.id);
const other = await mkEmp('Other', 'Employee', null);
check('create manager, employee and unrelated employee', [mgr, emp, other].every((e) => e.status === 201));
const M = (await loginAs(mgr.email, `Pw-${tag}-12345`)).data.token;
const E = (await loginAs(emp.email, `Pw-${tag}-12345`)).data.token;
const X = (await loginAs(other.email, `Pw-${tag}-12345`)).data.token;
check('three employee logins work', !!M && !!E && !!X);

// ---- Date helpers: find future ranges with a given number of leave days (skips leave-year boundaries/holidays)
let cursor = new Date(Date.now() + 10 * DAY); cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate()));
async function range(days) {
  for (let i = 0; i < 90; i += 1) {
    const start = new Date(cursor.getTime() + i * DAY);
    for (let k = 0; k <= days + 6; k += 1) {
      const end = new Date(start.getTime() + k * DAY);
      const r = await call('GET', `/leave/calculate?startDate=${iso(start)}&endDate=${iso(end)}`, null, E);
      if (r.status === 200 && r.data.days === days) { cursor = new Date(end.getTime() + 2 * DAY); return { startDate: iso(start), endDate: iso(end) }; }
      if (r.status !== 200 && k === 0 && r.data.error?.includes('no working days')) break; // non-working start: try next start
    }
  }
  throw new Error(`could not find a ${days}-day range`);
}
const one = await range(1);
const calc = await call('GET', `/leave/calculate?startDate=${one.startDate}&endDate=${one.endDate}&halfDay=true`, null, E);
check('half-day counts 0.5', calc.status === 200 && calc.data.days === 0.5, JSON.stringify(calc.data));
const two = await range(2);
check('half-day over several days rejected (400)', (await call('GET', `/leave/calculate?startDate=${two.startDate}&endDate=${two.endDate}&halfDay=true`, null, E)).status === 400);
check('end before start rejected (400)', (await call('GET', `/leave/calculate?startDate=${one.endDate}&endDate=${iso(new Date(Date.parse(one.endDate) - 5 * DAY))}`, null, E)).status === 400);
const off = [0, 1, 2, 3, 4, 5, 6].find((d) => !workingDays.includes(d));
if (off !== undefined) {
  const d = new Date(cursor.getTime()); while (d.getUTCDay() !== off) d.setUTCDate(d.getUTCDate() + 1);
  check('non-working-day-only range rejected (400)', (await call('GET', `/leave/calculate?startDate=${iso(d)}&endDate=${iso(d)}`, null, E)).status === 400);
}

// ---- Balances & applying
const bal0 = (await call('GET', '/leave/my-balances', null, E)).data;
const cb = bal0.balances?.find((b) => b.leaveTypeId === paid.id);
check('balances auto-created from leave type defaults', cb?.allocated === 2 && cb.used === 0 && cb.remaining === 2, JSON.stringify(bal0));

const r1 = await call('POST', '/leave/requests', { leaveTypeId: paid.id, ...one, reason: 'family event' }, E);
check('employee applies for leave (PENDING)', r1.status === 201 && r1.data.status === 'PENDING' && r1.data.days === 1, JSON.stringify(r1.data));
check('overlapping request rejected (409)', (await call('POST', '/leave/requests', { leaveTypeId: paid.id, ...one }, E)).status === 409);
const over = await range(2);
check('request above remaining balance rejected (400)', (await call('POST', '/leave/requests', { leaveTypeId: paid.id, ...over }, E)).status === 400);
check('pending days are reserved in balance', (await call('GET', '/leave/my-balances', null, E)).data.balances.find((b) => b.leaveTypeId === paid.id).remaining === 1);
check('admin without employee record cannot apply (400)', (await A('POST', '/leave/requests', { leaveTypeId: paid.id, ...one })).status === 400);

// ---- Notifications to approver
const nm = (await call('GET', '/notifications', null, M)).data;
check('manager notified of pending request', nm.some((n) => n.title.includes('awaiting approval') && !n.readAt), JSON.stringify(nm));
check('unread count', (await call('GET', '/notifications/unread-count', null, M)).data.count >= 1);

// ---- Authorization of decisions
check('unrelated employee cannot decide (403)', (await call('POST', `/leave/requests/${r1.data.id}/approve`, {}, X)).status === 403);
check('applicant cannot approve own request (403)', (await call('POST', `/leave/requests/${r1.data.id}/approve`, {}, E)).status === 403);
check('unrelated employee cannot read request (403/404)', [403, 404].includes((await call('GET', `/leave/requests/${r1.data.id}`, null, X)).status));
check('team view: manager sees report request', (await call('GET', '/leave/requests?scope=team', null, M)).data.items.some((r) => r.id === r1.data.id));
check('team view needs permission (403)', (await call('GET', '/leave/requests?scope=team', null, X)).status === 403);
check('all view needs HR permission (403)', (await call('GET', '/leave/requests?scope=all', null, M)).status === 403);
check('own view lists own requests', (await call('GET', '/leave/requests?scope=mine', null, E)).data.items.some((r) => r.id === r1.data.id));

const ap = await call('POST', `/leave/requests/${r1.data.id}/approve`, { note: 'enjoy' }, M);
check('manager approves', ap.status === 200 && ap.data.status === 'APPROVED' && ap.data.history.length === 2 && ap.data.history[1].action === 'APPROVED', JSON.stringify(ap.data));
check('approving again rejected (409)', (await call('POST', `/leave/requests/${r1.data.id}/approve`, {}, M)).status === 409);
const bal1 = (await call('GET', '/leave/my-balances', null, E)).data.balances.find((b) => b.leaveTypeId === paid.id);
check('approval deducts balance', bal1.used === 1 && bal1.remaining === 1, JSON.stringify(bal1));
check('employee notified of approval', (await call('GET', '/notifications', null, E)).data.some((n) => n.title === 'Leave approved'));

// ---- Rejection needs a reason, does not touch balance
const second = await range(1);
const r2 = await call('POST', '/leave/requests', { leaveTypeId: paid.id, ...second }, E);
check('second request created', r2.status === 201, JSON.stringify(r2.data));
check('rejection without reason rejected (400)', (await call('POST', `/leave/requests/${r2.data.id}/reject`, {}, M)).status === 400);
const rj = await call('POST', `/leave/requests/${r2.data.id}/reject`, { note: 'project deadline' }, M);
check('manager rejects with reason', rj.status === 200 && rj.data.status === 'REJECTED');
check('rejection leaves balance untouched', (await call('GET', '/leave/my-balances', null, E)).data.balances.find((b) => b.leaveTypeId === paid.id).remaining === 1);

// ---- HR can approve anyone's request (not their own); cancellation restores balance
const third = await range(1);
const r3 = await call('POST', '/leave/requests', { leaveTypeId: paid.id, ...third }, E);
check('HR (admin) approves a report’s request', (await A('POST', `/leave/requests/${r3.data.id}/approve`, {})).data.status === 'APPROVED');
check('balance now exhausted', (await call('GET', '/leave/my-balances', null, E)).data.balances.find((b) => b.leaveTypeId === paid.id).remaining === 0);
const canc = await call('POST', `/leave/requests/${r3.data.id}/cancel`, {}, E);
check('employee cancels future approved leave', canc.status === 200 && canc.data.status === 'CANCELLED');
check('cancellation restores balance', (await call('GET', '/leave/my-balances', null, E)).data.balances.find((b) => b.leaveTypeId === paid.id).remaining === 1);
check('cancelled request cannot be cancelled again (409)', (await call('POST', `/leave/requests/${r3.data.id}/cancel`, {}, E)).status === 409);
check('other employees cannot cancel it (403)', (await call('POST', `/leave/requests/${r1.data.id}/cancel`, {}, X)).status === 403);

// ---- Unpaid leave is not balance-limited
const long = await range(3);
const ru = await call('POST', '/leave/requests', { leaveTypeId: unpaid.id, ...long }, X);
check('unpaid leave allowed without balance', ru.status === 201 && ru.data.days === 3, JSON.stringify(ru.data));
await call('POST', `/leave/requests/${ru.data.id}/cancel`, {}, X);

// ---- HR: balances, adjustments
const bl = await A('GET', `/leave/balances?q=Worker L${tag}`);
const row = bl.data.items?.find((i) => i.employee.id === emp.id);
check('HR sees employee balances', bl.status === 200 && row?.balances.some((b) => b.code === paid.code), JSON.stringify(bl.data).slice(0, 300));
const balId = row.balances.find((b) => b.code === paid.code).id;
check('adjust below used rejected (400)', (await A('PATCH', `/leave/balances/${balId}`, { allocated: 0 })).status === 400);
check('adjust allocation', (await A('PATCH', `/leave/balances/${balId}`, { allocated: 5 })).data.allocated === 5);
check('non-HR cannot adjust (403)', (await call('PATCH', `/leave/balances/${balId}`, { allocated: 9 }, M)).status === 403);
check('employee cannot list all balances (403)', (await call('GET', '/leave/balances', null, E)).status === 403);

// ---- Holidays
const hd = await range(1);
const hol = await A('POST', '/leave/holidays', { name: `Test Day ${tag}`, date: hd.startDate });
check('create holiday', hol.status === 201, JSON.stringify(hol.data));
check('duplicate holiday date rejected (409)', (await A('POST', '/leave/holidays', { name: 'Dup', date: hd.startDate })).status === 409);
check('holiday is excluded from leave days (400 no working days)', (await call('GET', `/leave/calculate?startDate=${hd.startDate}&endDate=${hd.startDate}`, null, E)).status === 400);
check('employees can read holidays', (await call('GET', `/leave/holidays?year=${hd.startDate.slice(0, 4)}`, null, E)).data.some((h) => h.id === hol.data.id));
check('employees cannot create holidays (403)', (await call('POST', '/leave/holidays', { name: 'x', date: hd.startDate }, E)).status === 403);
check('delete holiday', (await A('DELETE', `/leave/holidays/${hol.data.id}`)).status === 204);

// ---- Notifications: mark read
const ne = (await call('GET', '/notifications', null, E)).data;
check('mark one notification read', (await call('POST', `/notifications/${ne[0].id}/read`, null, E)).status === 204);
check('mark all read', (await call('POST', '/notifications/read-all', null, E)).status === 204 && (await call('GET', '/notifications/unread-count', null, E)).data.count === 0);
check('notifications are private (other user sees none of them)', !(await call('GET', '/notifications', null, X)).data.some((n) => n.title === 'Leave approved'));

// ---- Cleanup
await A('PATCH', `/leave/types/${paid.id}`, { isActive: false });
await A('PATCH', `/leave/types/${unpaid.id}`, { isActive: false });
for (const e of [mgr, emp, other]) await A('POST', `/employees/${e.id}/deactivate`);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
console.log(`(test data tagged "${tag}" is left behind: inactive leave types, deactivated employees)`);
process.exit(failed ? 1 : 0);
