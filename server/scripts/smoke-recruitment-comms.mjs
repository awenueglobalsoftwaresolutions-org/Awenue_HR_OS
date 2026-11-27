// Focused smoke test for Recruitment & ATS and targeted Communication. API must be running: npm run test:recruitment-comms
// Login is rate-limited to 10 attempts / 15 min; this script uses 3 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const DAY = 864e5;
const future = (n) => new Date(Date.now() + n * DAY).toISOString();
const dateOnly = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${extra}`}`);
  if (!cond) failed += 1;
}
async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => ({})) };
}
const loginAs = (email, password) => call('POST', '/auth/login', { email, password });

const a = await loginAs(process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', process.env.SEED_ADMIN_PASSWORD);
check('admin login', a.status === 200);
const admin = a.data.token;
const A = (m, p, b) => call(m, p, b, admin);

// ---- Setup: two departments; manager and employee in department 1, outsider in department 2
const d1 = (await A('POST', '/org/departments', { name: `Hiring ${tag}` })).data;
const d2 = (await A('POST', '/org/departments', { name: `Other ${tag}` })).data;
const roles = (await A('GET', '/employees/lookup/roles')).data;
const pw = `Pw-${tag}-12345`;
const mgrEmail = `mgr.${tag}@example.com`;
const empEmail = `emp.${tag}@example.com`;
const mgr = (await A('POST', '/employees', { firstName: 'Hire', lastName: `M${tag}`, workEmail: mgrEmail, category: 'FULL_TIME', joiningDate: '2024-01-10', departmentId: d1.id, account: { roleId: roles.find((r) => r.name === 'Manager').id, password: pw } })).data;
const emp = (await A('POST', '/employees', { firstName: 'Hire', lastName: `E${tag}`, workEmail: empEmail, category: 'FULL_TIME', joiningDate: '2024-01-10', departmentId: d1.id, managerId: mgr.id, account: { roleId: roles.find((r) => r.name === 'Employee').id, password: pw } })).data;
const out = (await A('POST', '/employees', { firstName: 'Out', lastName: `S${tag}`, workEmail: `out.${tag}@example.com`, category: 'FULL_TIME', joiningDate: '2024-01-10', departmentId: d2.id, account: { roleId: roles.find((r) => r.name === 'Employee').id, password: pw } })).data;
check('setup department and employee accounts', !!mgr.user && !!emp.user && !!out.user);
const M = (await loginAs(mgrEmail, pw)).data.token;
const E = (await loginAs(empEmail, pw)).data.token;
const O = (await loginAs(`out.${tag}@example.com`, pw)).data.token;

// ---- Recruitment: openings
const op = await A('POST', '/recruitment/openings', { title: `Engineer ${tag}`, departmentId: d1.id, openings: 1, employmentType: 'FULL_TIME', description: 'Build things' });
check('create opening as draft', op.status === 201 && op.data.status === 'DRAFT' && op.data.filledCount === 0, JSON.stringify(op.data));
check('empty title rejected (400)', (await A('POST', '/recruitment/openings', { title: '' })).status === 400);
check('applying to a draft opening is blocked (400)', (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: { firstName: 'C', lastName: 'D', email: `c.${tag}@example.com` } })).status === 400);
check('employee cannot see recruitment (403)', (await call('GET', '/recruitment/openings', undefined, E)).status === 403);
check('manager can read openings (200)', (await call('GET', '/recruitment/openings', undefined, M)).status === 200);
check('manager cannot create openings (403)', (await call('POST', '/recruitment/openings', { title: 'x' }, M)).status === 403);
const opened = await A('PATCH', `/recruitment/openings/${op.data.id}`, { status: 'OPEN' });
check('publish opening', opened.status === 200 && opened.data.status === 'OPEN');

// ---- Applications and pipeline
const cand = { firstName: 'Asha', lastName: `K${tag}`, email: `asha.${tag}@example.com`, phone: '+91 90000 00001', source: 'Referral' };
const ap = await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: cand });
check('apply with new candidate details (201)', ap.status === 201, JSON.stringify(ap.data));
const app = ap.data;
check('duplicate application rejected (409)', (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidateId: app.candidateId })).status === 409);
check('invalid candidate email rejected (400)', (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: { ...cand, email: 'nope' } })).status === 400);
const stageBad = await A('POST', `/recruitment/applications/${app.id}/stage`, { to: 'INTERVIEW' });
check('cannot skip screening (409)', stageBad.status === 409, JSON.stringify(stageBad.data));
check('scheduling before the interview stage is blocked (409)', (await A('POST', `/recruitment/applications/${app.id}/interviews`, { scheduledAt: future(2), interviewerId: mgr.user.id })).status === 409);
check('move to screening', (await A('POST', `/recruitment/applications/${app.id}/stage`, { to: 'SCREENING' })).data.stage === 'SCREENING');
check('move to interview', (await A('POST', `/recruitment/applications/${app.id}/stage`, { to: 'INTERVIEW' })).data.stage === 'INTERVIEW');
const pipe = await A('GET', `/recruitment/applications?openingId=${op.data.id}&stage=INTERVIEW`);
check('pipeline filter by stage', pipe.data.items.some((x) => x.id === app.id));
const opStats = await A('GET', `/recruitment/openings/${op.data.id}`);
check('opening shows pipeline counts', opStats.data.pipeline?.INTERVIEW === 1, JSON.stringify(opStats.data.pipeline));

// ---- Interviews
check('interview needs an interviewer (400)', (await A('POST', `/recruitment/applications/${app.id}/interviews`, { scheduledAt: future(2) })).status === 400);
check('interview with an invalid time rejected (400)', (await A('POST', `/recruitment/applications/${app.id}/interviews`, { scheduledAt: 'not-a-date', interviewerId: mgr.user.id })).status === 400);
const iv = await A('POST', `/recruitment/applications/${app.id}/interviews`, { round: 1, scheduledAt: future(2), mode: 'VIDEO', interviewerId: mgr.user.id });
check('schedule interview with the manager', iv.status === 201 && iv.data.result === 'PENDING', JSON.stringify(iv.data));
check('interviewer notified', (await call('GET', '/notifications', undefined, M)).data.some((n) => n.title === 'Interview scheduled'));
const mine = await call('GET', '/recruitment/interviews/mine', undefined, M);
check('interviewer sees their interview', mine.status === 200 && mine.data.some((x) => x.id === iv.data.id));
check('other staff cannot add feedback (403)', (await call('PATCH', `/recruitment/interviews/${iv.data.id}`, { feedback: 'hi' }, E)).status === 403);
const fb = await call('PATCH', `/recruitment/interviews/${iv.data.id}`, { feedback: 'Strong systems thinking', result: 'PASS' }, M);
check('interviewer submits feedback', fb.status === 200 && fb.data.result === 'PASS');
check('empty feedback update rejected (400)', (await call('PATCH', `/recruitment/interviews/${iv.data.id}`, {}, M)).status === 400);
check('rating out of range rejected (400)', (await A('PATCH', `/recruitment/applications/${app.id}/rating`, { rating: 9 })).status === 400);
check('set rating', (await A('PATCH', `/recruitment/applications/${app.id}/rating`, { rating: 4 })).data.rating === 4);

// ---- Offer and hire
check('move to offer', (await A('POST', `/recruitment/applications/${app.id}/stage`, { to: 'OFFER' })).data.stage === 'OFFER');
check('hire needs a joining date (400)', (await A('POST', `/recruitment/applications/${app.id}/hire`, { category: 'FULL_TIME' })).status === 400);
check('employee cannot hire (403)', (await call('POST', `/recruitment/applications/${app.id}/hire`, { joiningDate: dateOnly(7) }, E)).status === 403);
const hired = await A('POST', `/recruitment/applications/${app.id}/hire`, { joiningDate: dateOnly(7), category: 'FULL_TIME', departmentId: d1.id, workEmail: `asha.hired.${tag}@example.com` });
check('hire creates an employee record with a generated ID', hired.status === 201 && /-\d{4,}$/.test(hired.data.employeeCode), JSON.stringify(hired.data));
const afterHire = await A('GET', `/recruitment/applications/${app.id}`);
check('application is HIRED and linked to the employee', afterHire.data.stage === 'HIRED' && afterHire.data.employeeId === hired.data.employeeId);
const openingAfter = await A('GET', `/recruitment/openings/${op.data.id}`);
check('single opening fills up and closes', openingAfter.data.filledCount === 1 && openingAfter.data.status === 'CLOSED');
check('hiring twice is blocked (409)', (await A('POST', `/recruitment/applications/${app.id}/hire`, { joiningDate: dateOnly(7) })).status === 409);
check('closed opening rejects new applications (400)', (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: { firstName: 'Z', lastName: 'Z', email: `z.${tag}@example.com` } })).status === 400);
check('cannot reduce openings below filled count (400)', (await A('PATCH', `/recruitment/openings/${op.data.id}`, { openings: 0 })).status === 400);

// ---- Rejection needs a reason; withdrawal is final
check('applying to a closed opening is blocked (400)', (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: { firstName: 'Ben', lastName: `R${tag}`, email: `ben.${tag}@example.com` } })).status === 400);
await A('PATCH', `/recruitment/openings/${op.data.id}`, { status: 'OPEN', openings: 2 });
const app3 = (await A('POST', `/recruitment/openings/${op.data.id}/applications`, { candidate: { firstName: 'Ben', lastName: `R${tag}`, email: `ben2.${tag}@example.com` } })).data;
check('rejection without a reason blocked (400)', (await A('POST', `/recruitment/applications/${app3.id}/stage`, { to: 'REJECTED' })).status === 400);
check('reject with a reason', (await A('POST', `/recruitment/applications/${app3.id}/stage`, { to: 'REJECTED', note: 'Not a fit for this role' })).data.stage === 'REJECTED');
check('rejected candidate cannot be moved on (409)', (await A('POST', `/recruitment/applications/${app3.id}/stage`, { to: 'SCREENING' })).status === 409);
const hist = (await A('GET', `/recruitment/applications/${app3.id}`)).data.events;
check('stage history is recorded', hist.length >= 2 && hist[hist.length - 1].toStage === 'REJECTED');

// ---- Communication: audience targeting
const targetDept = await A('POST', '/announcements/manage', { title: `Team news ${tag}`, body: 'For the hiring team', publish: true, audience: 'DEPARTMENT', audienceId: d1.id, requiresAck: true, pinned: true });
check('publish to a department', targetDept.status === 201, JSON.stringify(targetDept.data));
const otherDept = await A('POST', '/announcements/manage', { title: `Other team ${tag}`, body: 'Not for you', publish: true, audience: 'DEPARTMENT', audienceId: d2.id });
const company = await A('POST', '/announcements/manage', { title: `Company ${tag}`, body: 'Everyone', publish: true });
check('audience without a target rejected (400)', (await A('POST', '/announcements/manage', { title: 'x', body: 'y', audience: 'TEAM' })).status === 400);
const feedE = (await call('GET', '/announcements', undefined, E)).data;
check('department member sees the targeted post', feedE.items.some((i) => i.id === targetDept.data.id));
check('department member sees company-wide post', feedE.items.some((i) => i.id === company.data.id));
check('other department does not see the targeted post', !(await call('GET', '/announcements', undefined, O)).data.items.some((i) => i.id === targetDept.data.id));
check('other department still sees company-wide post', (await call('GET', '/announcements', undefined, O)).data.items.some((i) => i.id === company.data.id));
check('pinned post sorts first', feedE.items[0]?.id === targetDept.data.id, feedE.items[0]?.title);
check('targeted post notified only to its audience', (await call('GET', '/notifications', undefined, E)).data.some((n) => n.title === `New announcement: Team news ${tag}`) && !(await call('GET', '/notifications', undefined, O)).data.some((n) => n.title === `New announcement: Team news ${tag}`));

// ---- Communication: acknowledgement and stats
check('non-ack post cannot be acknowledged (400)', (await call('POST', `/announcements/${company.data.id}/acknowledge`, undefined, E)).status === 400);
check('employee acknowledges a policy notice', (await call('POST', `/announcements/${targetDept.data.id}/acknowledge`, undefined, E)).status === 204);
const ackFeed = (await call('GET', '/announcements', undefined, E)).data.items.find((i) => i.id === targetDept.data.id);
check('feed shows acknowledged state', ackFeed?.acknowledged === true && ackFeed?.read === true);
const st = await A('GET', `/announcements/manage/${targetDept.data.id}/stats`);
check('HR sees acknowledgement stats for the audience', st.status === 200 && st.data.targetCount >= 1 && st.data.acknowledged >= 1, JSON.stringify(st.data));

// ---- Communication: scheduling
const sched = await A('POST', '/announcements/manage', { title: `Later ${tag}`, body: 'Goes out later', publishAt: future(3), audience: 'ALL' });
check('schedule a post for later', sched.status === 201 && sched.data.publishedAt > new Date().toISOString());
check('scheduled post is hidden from the feed', !(await call('GET', '/announcements', undefined, E)).data.items.some((i) => i.id === sched.data.id));
const schedList = await A('GET', '/announcements/manage?status=scheduled');
check('scheduled posts listed as scheduled', schedList.data.items.some((i) => i.id === sched.data.id && i.status === 'scheduled'));
check('scheduling in the past is blocked (400)', (await A('POST', '/announcements/manage', { title: 'x', body: 'y', publishAt: future(-2) })).status === 400);
check('scheduled post can be rescheduled before it goes live', (await A('PATCH', `/announcements/manage/${sched.data.id}`, { publishAt: future(4) })).status === 200);
check('target can be changed before publishing', (await A('PATCH', `/announcements/manage/${sched.data.id}`, { audience: 'DEPARTMENT', audienceId: d2.id })).status === 200);
check('published post cannot be rescheduled (409)', (await A('PATCH', `/announcements/manage/${company.data.id}`, { publishAt: future(5) })).status === 409);
check('unpublishing a live post is blocked (409)', (await A('PATCH', `/announcements/manage/${company.data.id}`, { publish: false })).status === 409);
check('employees cannot create announcements (403)', (await call('POST', '/announcements/manage', { title: 'x', body: 'y' }, E)).status === 403);

// ---- Cleanup
for (const id of [targetDept.data.id, otherDept.data.id, company.data.id, sched.data.id]) await A('DELETE', `/announcements/manage/${id}`);
await A('POST', `/employees/${emp.id}/deactivate`);
await A('POST', `/employees/${mgr.id}/deactivate`);
await A('POST', `/employees/${out.id}/deactivate`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
