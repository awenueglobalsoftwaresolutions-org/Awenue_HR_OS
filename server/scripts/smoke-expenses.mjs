// Focused smoke test for Expense & Reimbursement. API must be running: npm run test:expenses
// Uses the seeded admin login and leaves tagged records for traceability.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 0x20)]);
const date = new Date().toISOString().slice(0, 10);
const past = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10);
const future = new Date(Date.now() + 864e5).toISOString().slice(0, 10);

function check(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  ${extra}`}`);
  if (!condition) failed += 1;
}

async function call(method, path, body, token, headers = {}) {
  const isRaw = Buffer.isBuffer(body);
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(isRaw ? { 'Content-Type': 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: isRaw ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = response.headers.get('content-type') || '';
  const data = response.status === 204 ? null : contentType.includes('json') ? await response.json().catch(() => ({})) : Buffer.from(await response.arrayBuffer());
  return { status: response.status, data, headers: response.headers };
}

const loginAs = (email, password) => call('POST', '/auth/login', { email, password });
const adminResult = await loginAs(process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', process.env.SEED_ADMIN_PASSWORD);
check('admin login', adminResult.status === 200);
if (adminResult.status !== 200) process.exit(1);
const admin = adminResult.data.token;
const A = (method, path, body, headers) => call(method, path, body, admin, headers);

const roles = (await A('GET', '/employees/lookup/roles')).data;
const roleId = (name) => roles.find((role) => role.name === name).id;
const password = `Pw-${tag}-12345`;
const managerEmail = `expense-manager.${tag}@example.com`;
const employeeEmail = `expense-employee.${tag}@example.com`;
const manager = (await A('POST', '/employees', {
  firstName: 'Expense', lastName: `Manager${tag}`, workEmail: managerEmail,
  category: 'FULL_TIME', joiningDate: '2024-01-10',
  account: { roleId: roleId('Manager'), password },
})).data;
const employee = (await A('POST', '/employees', {
  firstName: 'Expense', lastName: `Employee${tag}`, workEmail: employeeEmail,
  category: 'FULL_TIME', joiningDate: '2024-01-10', managerId: manager.id,
  account: { roleId: roleId('Employee'), password },
})).data;
check('setup manager and employee accounts', !!manager.user && !!employee.user);
const managerLogin = await loginAs(managerEmail, password);
const employeeLogin = await loginAs(employeeEmail, password);
check('manager and employee login', managerLogin.status === 200 && employeeLogin.status === 200);
if (managerLogin.status !== 200 || employeeLogin.status !== 200) process.exit(1);
const M = managerLogin.data.token;
const E = employeeLogin.data.token;

const category = await A('POST', '/expenses/categories', {
  name: `Receipt category ${tag}`, maxAmountMinor: 50000, requiresReceipt: true,
});
check('HR creates category with a receipt requirement and cap', category.status === 201, JSON.stringify(category.data));
const C = (method, path, body, token = E, headers) => call(method, path, body, token, headers);
const claim = await C('POST', '/expenses/claims', { title: `Travel ${tag}` });
check('employee creates a draft claim', claim.status === 201 && claim.data.status === 'DRAFT', JSON.stringify(claim.data));
const claimId = claim.data.id;
const itemPayload = { categoryId: category.data.id, expenseDate: date, description: `Taxi ${tag}`, amountMinor: 12500 };
const item = await C('POST', `/expenses/claims/${claimId}/items`, itemPayload);
check('employee adds a line item in paise', item.status === 201 && item.data.totalMinor === itemPayload.amountMinor, JSON.stringify(item.data));
check('future expenses are rejected', (await C('POST', `/expenses/claims/${claimId}/items`, { ...itemPayload, expenseDate: future })).status === 400);
check('expenses older than 365 days are rejected', (await C('POST', `/expenses/claims/${claimId}/items`, { ...itemPayload, expenseDate: past })).status === 400);
check('category per-item cap is enforced', (await C('POST', `/expenses/claims/${claimId}/items`, { ...itemPayload, amountMinor: 50001 })).status === 400);
check('required receipt blocks submission', (await C('POST', `/expenses/claims/${claimId}/submit`)).status === 400);
check('unsupported receipt bytes are rejected', (await C('POST', `/expenses/claims/${claimId}/items/${item.data.items[0].id}/receipt?fileName=receipt.pdf`, Buffer.from('not a PDF'))).status === 400);
const receipt = await C('POST', `/expenses/claims/${claimId}/items/${item.data.items[0].id}/receipt?${new URLSearchParams({ fileName: 'taxi.pdf' })}`, PDF);
check('receipt is stored as a personal document', receipt.status === 201 && !!receipt.data.items[0].receipt, JSON.stringify(receipt.data));
const receiptId = receipt.data.items[0].receipt?.id;
const claimSubmit = await C('POST', `/expenses/claims/${claimId}/submit`);
check('employee submits complete claim', claimSubmit.status === 200 && claimSubmit.data.status === 'SUBMITTED');
const team = await C('GET', '/expenses/claims?scope=team&status=SUBMITTED', undefined, M);
check('manager sees only submitted team claims', team.status === 200 && team.data.items.some((row) => row.id === claimId));
const managerClaim = await C('GET', `/expenses/claims/${claimId}`, undefined, M);
check('manager can review a direct report claim', managerClaim.status === 200 && managerClaim.data.canDecide);
const attachment = await C('GET', `/expenses/claims/${claimId}/items/${item.data.items[0].id}/receipt`, undefined, M);
check('manager downloads attached receipt', attachment.status === 200 && Buffer.compare(attachment.data, PDF) === 0);
check('manager cannot manage categories', (await C('POST', '/expenses/categories', { name: `Forbidden ${tag}` }, M)).status === 403);
check('rejection requires a reason', (await C('POST', `/expenses/claims/${claimId}/reject`, {}, M)).status === 400);
const rejected = await C('POST', `/expenses/claims/${claimId}/reject`, { note: 'Need a clearer business purpose' }, M);
check('manager rejects with a reason', rejected.status === 200 && rejected.data.status === 'REJECTED');
const revised = await C('POST', `/expenses/claims/${claimId}/revise`);
check('employee can revise a rejected claim', revised.status === 200 && revised.data.status === 'DRAFT');
const resubmitted = await C('POST', `/expenses/claims/${claimId}/submit`);
check('revised claim can be resubmitted', resubmitted.status === 200 && resubmitted.data.status === 'SUBMITTED');
const approved = await C('POST', `/expenses/claims/${claimId}/approve`, { note: 'Approved' }, M);
check('manager approves direct report claim', approved.status === 200 && approved.data.status === 'APPROVED');
const paid = await A('POST', `/expenses/claims/${claimId}/paid`, { paymentRef: `PAY-${tag}` });
check('HR records payment reference', paid.status === 200 && paid.data.status === 'PAID' && paid.data.paymentRef === `PAY-${tag}`);
check('employee sees receipt among personal documents', (await C('GET', '/documents?scope=personal')).data.items.some((doc) => doc.id === receiptId));
check('employee cannot see another claim scope', (await C('GET', '/expenses/claims?scope=all')).status === 403);
check('unauthenticated claim list is rejected', (await call('GET', '/expenses/claims')).status === 401);

await A('PATCH', `/expenses/categories/${category.data.id}`, { isActive: false });
await A('DELETE', `/documents/${receiptId}`);
await A('POST', `/employees/${employee.id}/deactivate`);
await A('POST', `/employees/${manager.id}/deactivate`);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll expense checks passed');
process.exit(failed ? 1 : 0);
