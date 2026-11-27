// Focused smoke test for Milestone 6 (attendance). API must be running: npm run test:attendance
// Login is rate-limited to 10 attempts / 15 min; this script uses 3 logins per run.
// Note: check-in/out uses the real clock, so the script is written to work at any time of day.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, data: res.status === 204 ? null : ct.includes('json') ? await res.json().catch(() => ({})) : await res.text() };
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

// ---- Setup: a manager and an employee reporting to them
const roles = (await A('GET', '/employees/lookup/roles')).data;
const roleId = (n) => roles.find((r) => r.name === n).id;
const pw = `Pw-${tag}-12345`;
const mgrEmail = `mgr.${tag}@example.com`;
const mgr = (await A('POST', '/employees', { firstName: 'Lead', lastName: `A${tag}`, workEmail: mgrEmail, category: 'FULL_TIME', joiningDate: '2024-01-10', account: { roleId: roleId('Manager'), password: pw } })).data;
const empEmail = `emp.${tag}@example.com`;
const emp = (await A('POST', '/employees', { firstName: 'Staff', lastName: `B${tag}`, workEmail: empEmail, category: 'FULL_TIME', joiningDate: '2024-01-10', managerId: mgr.id, account: { roleId: roleId('Employee'), password: pw } })).data;
check('setup manager and employee', !!mgr.id && !!emp.id && !!emp.user);
const M = (await loginAs(mgrEmail, pw)).data.token;
const E = (await loginAs(empEmail, pw)).data.token;
const settings = (await A('GET', '/settings')).data;

// ---- Self check-in / check-out (real clock)
const t0 = await call('GET', '/attendance/today', null, E);
check('today shows no record initially', t0.status === 200 && t0.data.record === null, JSON.stringify(t0.data));
const co0 = await call('POST', '/attendance/check-out', {}, E);
check('check-out before check-in rejected (409)', co0.status === 409);
const ci = await call('POST', '/attendance/check-in', {}, E);
check('check-in', ci.status === 201 && ci.data.checkIn && !ci.data.checkOut, JSON.stringify(ci.data));
check('second check-in rejected (409)', (await call('POST', '/attendance/check-in', {}, E)).status === 409);
const co = await call('POST', '/attendance/check-out', { note: 'smoke test' }, E);
check('check-out computes worked minutes', co.status === 200 && co.data.checkOut && typeof co.data.workedMinutes === 'number', JSON.stringify(co.data));
check('second check-out rejected (409)', (await call('POST', '/attendance/check-out', {}, E)).status === 409);
check('check-in once more after today is closed is still 409', (await call('POST', '/attendance/check-in', {}, E)).status === 409);

// ---- Self-service month view
const mm = await call('GET', '/attendance/my-month', null, E);
check('my-month returns a day for every date', mm.status === 200 && mm.data.days.length >= 28 && mm.data.days.length <= 31, JSON.stringify(mm.data).slice(0, 200));
const todayRow = mm.data.days?.find((d) => d.checkIn && d.checkOut);
check('my-month shows today with check-in and out', !!todayRow, JSON.stringify(mm.data.days?.slice(-2)));
check('my-month summary present', typeof mm.data.summary.present === 'number' && typeof mm.data.summary.absent === 'number');
check('month past the joining date has no pre-joining days', mm.data.days.every((d) => d.date >= '2024-01-10' || d.status === null));
check('invalid month rejected (400)', (await call('GET', '/attendance/my-month?month=2026-13', null, E)).status === 400);

// ---- Corrections
const d1 = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const bad = await call('POST', '/attendance/corrections', { date: d1, requestedCheckIn: '09:00', requestedCheckOut: '08:00', reason: 'typo in time' }, E);
check('correction with check-out before check-in rejected (400)', bad.status === 400);
const future = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
check('correction for a future date rejected (400)', (await call('POST', '/attendance/corrections', { date: future, requestedCheckIn: '09:00', reason: 'future' }, E)).status === 400);
const far = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
check('correction older than 60 days rejected (400)', (await call('POST', '/attendance/corrections', { date: far, requestedCheckIn: '09:00', reason: 'too old' }, E)).status === 400);
const c1 = await call('POST', '/attendance/corrections', { date: d1, requestedCheckIn: '09:00', requestedCheckOut: '18:00', reason: 'forgot to clock in properly' }, E);
check('submit correction', c1.status === 201 && c1.data.status === 'PENDING', JSON.stringify(c1.data));
check('duplicate pending correction rejected (409)', (await call('POST', '/attendance/corrections', { date: d1, requestedCheckIn: '09:00', reason: 'again' }, E)).status === 409);
check('manager notified of correction', (await call('GET', '/notifications', null, M)).data.some((n) => n.title.includes('correction requested')));
check('employee cannot approve own correction (403)', (await call('POST', `/attendance/corrections/${c1.data.id}/approve`, {}, E)).status === 403);
check('manager sees team corrections', (await call('GET', '/attendance/corrections?scope=team&status=PENDING', null, M)).data.items.some((c) => c.id === c1.data.id));
const rj = await call('POST', `/attendance/corrections/${c1.data.id}/reject`, { note: 'no' }, M);
check('reject needs a reason of 3+ chars', (await call('POST', `/attendance/corrections/${c1.data.id}/reject`, {}, M)).status === 400);
check('manager rejects with reason', rj.status === 200);
check('employee notified of rejection', (await call('GET', '/notifications', null, E)).data.some((n) => n.title.includes('rejected') && n.title.includes('correction')));
check('decided correction cannot be decided again (409)', (await call('POST', `/attendance/corrections/${c1.data.id}/approve`, {}, M)).status === 409);

const c2 = await call('POST', '/attendance/corrections', { date: d1, requestedCheckIn: '09:00', requestedCheckOut: '18:00', reason: 'forgot to clock in properly' }, E);
check('new correction after rejection allowed', c2.status === 201);
const ap = await call('POST', `/attendance/corrections/${c2.data.id}/approve`, {}, M);
check('manager approves correction', ap.status === 200);
const mm2 = (await call('GET', '/attendance/my-month', null, E)).data;
const fixed = mm2.days.find((d) => d.date === d1);
check('approved correction applied to the day', fixed?.checkIn && fixed?.checkOut && fixed.source === 'CORRECTION' && fixed.workedMinutes === 540, JSON.stringify(fixed));

// ---- HR manual entry and daily view
const d2 = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
check('manual entry requires a reason (400)', (await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, checkIn: '09:00', checkOut: '17:00', note: 'x' })).status === 400);
check('manual entry needs status or check-in (400)', (await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, note: 'missed punch' })).status === 400);
check('manual entry rejects check-out before check-in (400)', (await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, checkIn: '17:00', checkOut: '09:00', note: 'bad times' })).status === 400);
const me1 = await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, checkIn: '09:00', checkOut: '17:00', note: 'office was offline' });
check('HR manual entry with times (derived present)', me1.status === 200 && me1.data.workedMinutes === 480 && me1.data.status === 'PRESENT' && me1.data.source === 'HR_MANUAL', JSON.stringify(me1.data));
const me2 = await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, checkIn: '09:00', checkOut: '11:00', note: 'short day, confirmed' });
check('HR manual entry derives half day from hours', me2.data.status === 'HALF_DAY', JSON.stringify(me2.data));
const me3 = await A('POST', '/attendance/manual', { employeeId: emp.id, date: d2, status: 'ABSENT', note: 'no-show confirmed' });
check('HR can set a status explicitly', me3.status === 200 && me3.data.status === 'ABSENT');
check('employee cannot make manual entries (403)', (await call('POST', '/attendance/manual', { employeeId: emp.id, date: d2, status: 'PRESENT', note: 'self edit' }, E)).status === 403);
check('employee cannot read the daily view (403)', (await call('GET', '/attendance/daily', null, E)).status === 403);

const daily = await A('GET', `/attendance/daily?date=${d2}&q=${encodeURIComponent(`Staff B${tag}`)}`);
const row = daily.data.items?.find((i) => i.employee.id === emp.id);
check('daily view lists the employee with status', daily.status === 200 && row?.status === 'ABSENT', JSON.stringify(daily.data).slice(0, 300));
check('daily view has counts', daily.data.counts && typeof daily.data.counts === 'object');
const teamDaily = await call('GET', `/attendance/daily?date=${d2}`, null, M);
check('manager cannot read company-wide daily view (403)', teamDaily.status === 403);

// ---- Monthly report and CSV
const month = d2.slice(0, 7);
const rep = await A('GET', `/attendance/report?month=${month}&q=${encodeURIComponent(`B${tag}`)}`);
const rr = rep.data.items?.find((i) => i.employee.id === emp.id);
check('monthly report row for employee', rep.status === 200 && rr && typeof rr.present === 'number', JSON.stringify(rep.data).slice(0, 300));
check('monthly report counts days deterministically (absent >= 1 from manual entry)', rr?.absent >= 1);
const csv = await A('GET', `/attendance/report.csv?month=${month}&q=${encodeURIComponent(`B${tag}`)}`);
check('CSV export has header and row', csv.status === 200 && String(csv.data).startsWith('Employee ID,Name') && String(csv.data).includes(emp.employeeCode), String(csv.data).slice(0, 200));
const csvRes = await fetch(`${BASE}/attendance/report.csv?month=${month}`, { headers: { Authorization: `Bearer ${admin}` } });
check('CSV served as attachment', (csvRes.headers.get('content-disposition') || '').includes('attachment'));
check('employee cannot export report (403)', (await call('GET', `/attendance/report.csv?month=${month}`, null, E)).status === 403);
check('invalid report month rejected (400)', (await A('GET', '/attendance/report?month=March')).status === 400);

// ---- Clean up
await A('POST', `/employees/${emp.id}/deactivate`);
await A('POST', `/employees/${mgr.id}/deactivate`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
console.log(`(test data tagged "${tag}" is left behind: deactivated employees and their attendance rows)`);
process.exit(failed ? 1 : 0);
