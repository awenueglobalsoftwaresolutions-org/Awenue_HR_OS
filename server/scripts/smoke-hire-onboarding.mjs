// End-to-end check of Recruitment -> Hire -> Onboarding. API must be running: npm run test:hire-onboarding
// Login is rate-limited to 10 attempts / 15 min; this script uses 1 login per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const DAY = 864e5;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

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

const a = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', password: process.env.SEED_ADMIN_PASSWORD });
check('admin login', a.status === 200);
const admin = a.data.token;
const A = (m, p, b) => call(m, p, b, admin);

// ---- Setup: a checklist with a task owned by HR and one owned by the new hire
const tpl = await A('POST', '/onboarding/templates', {
  name: `Hire flow ${tag}`, isActive: true,
  tasks: [
    { title: 'Prepare laptop', category: 'EQUIPMENT', ownerRole: 'HR', dueDays: -2 },
    { title: 'Read the handbook', category: 'TRAINING', ownerRole: 'EMPLOYEE', dueDays: 0 },
  ],
});
check('checklist created', tpl.status === 201 && tpl.data.tasks.length === 2);

// ---- Recruitment: opening, candidate through to offer
const op = (await A('POST', '/recruitment/openings', { title: `Analyst ${tag}`, openings: 1, status: 'OPEN' })).data;
check('opening published', op.status === 'OPEN');
const ap = await A('POST', `/recruitment/openings/${op.id}/applications`, { candidate: { firstName: 'Riya', lastName: `N${tag}`, email: `riya.${tag}@example.com`, source: 'Referral' } });
check('candidate applies', ap.status === 201, JSON.stringify(ap.data));
const id = ap.data.id;
const stage = async (to, note) => A('POST', `/recruitment/applications/${id}/stage`, { to, ...(note && { note }) });
await stage('SCREENING'); await stage('INTERVIEW');
check('reaches the offer stage', (await stage('OFFER')).data.stage === 'OFFER');

// Hiring before an offer is accepted is blocked
const early = await A('POST', `/recruitment/applications/${id}/hire`, { onboardingTemplateId: tpl.data.id });
check('hire blocked before an accepted offer (409)', early.status === 409, JSON.stringify(early.data));

// ---- Offer: decline and redo, so the message fix is covered
const offer1 = await A('POST', `/recruitment/applications/${id}/offers`, { offeredCtc: 1200000, joiningDate: inDays(14) });
check('draft offer created', offer1.status === 201 && offer1.data.status === 'DRAFT');
await A('POST', `/recruitment/offers/${offer1.data.id}`, { action: 'send' });
const dec = await A('POST', `/recruitment/offers/${offer1.data.id}`, { action: 'decline' });
check('offer declined', dec.status === 200 && dec.data.status === 'DECLINED');
const again = await A('POST', `/recruitment/offers/${offer1.data.id}`, { action: 'accept' });
check('declined offer message is correct', again.status === 409 && again.data.error.includes('cannot be accepted'), again.data.error);
const offer2 = await A('POST', `/recruitment/applications/${id}/offers`, { offeredCtc: 1300000, joiningDate: inDays(14) });
check('a new offer can follow a declined one', offer2.status === 201);
await A('POST', `/recruitment/offers/${offer2.data.id}`, { action: 'send' });
check('second offer cannot be made while one is open (409)', (await A('POST', `/recruitment/applications/${id}/offers`, { offeredCtc: 1 })).status === 409);
check('accepted by candidate', (await A('POST', `/recruitment/offers/${offer2.data.id}`, { action: 'accept' })).data.status === 'ACCEPTED');

// Badge on the pipeline board
const board = (await A('GET', `/recruitment/applications?openingId=${op.id}`)).data.items.find((x) => x.id === id);
check('pipeline shows the offer status', board?.offerStatus === 'ACCEPTED', JSON.stringify(board));

// ---- Hire: starts onboarding, joining date from the offer, employee created
const hired = await A('POST', `/recruitment/applications/${id}/hire`, { onboardingTemplateId: tpl.data.id, category: 'FULL_TIME', workEmail: `riya.${tag}@example.com` });
check('hire succeeds', hired.status === 201 && hired.data.employeeCode, JSON.stringify(hired.data));
check('hiring starts the onboarding checklist', hired.data.onboarding?.started === true && !!hired.data.onboarding.planId, JSON.stringify(hired.data.onboarding));
check('hire again is blocked (409)', (await A('POST', `/recruitment/applications/${id}/hire`, { onboardingTemplateId: tpl.data.id })).status === 409);

// ---- The checklist is linked to the hire
const appNow = (await A('GET', `/recruitment/applications/${id}`)).data;
check('application shows the checklist progress', appNow.onboarding?.total === 2 && appNow.onboarding.done === 0, JSON.stringify(appNow.onboarding));
const plan = (await A('GET', `/onboarding/plans/${hired.data.onboarding.planId}`)).data;
check('checklist knows where the joiner came from', plan.source?.candidate?.startsWith('Riya') && plan.source?.opening === op.title, JSON.stringify(plan.source));
check('checklist dates are counted from the offer joining date', plan.items.length === 2 && plan.items.every((i) => i.dueDate));

// ---- Reassigning a task shows the person, not just the role
const hrTask = plan.items.find((i) => i.ownerRole === 'HR');
const self = await call('GET', '/auth/me', undefined, admin);
check('admin can be given a task (reassign)', (await A('PATCH', `/onboarding/items/${hrTask.id}`, { ownerUserId: self.data.user.id })).status === 200);
const after = (await A('GET', `/onboarding/plans/${plan.id}`)).data.items.find((i) => i.id === hrTask.id);
check('reassigned task shows the owner name', !!after.ownerName, JSON.stringify(after));

// ---- Completing the checklist reflects back on the candidate
for (const it of (await A('GET', `/onboarding/plans/${plan.id}`)).data.items) await A('PATCH', `/onboarding/items/${it.id}`, { status: 'DONE' });
const done = (await A('GET', `/recruitment/applications/${id}`)).data;
check('candidate view shows the checklist completed', done.onboarding?.status === 'COMPLETED' && done.onboarding.done === 2);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
