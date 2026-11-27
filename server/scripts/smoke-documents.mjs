// Focused smoke test for Document Management. API must be running: npm run test:documents
// Login is rate-limited to 10 attempts / 15 min; this script uses 2 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;
const DAY = 864e5;
const plus = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 0x20)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 1)]);

function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${extra}`}`);
  if (!cond) failed += 1;
}
async function call(method, path, body, token, headers = {}) {
  const isRaw = Buffer.isBuffer(body);
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(isRaw ? { 'Content-Type': 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: isRaw ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = res.status === 204 ? null : ct.includes('json') ? await res.json().catch(() => ({})) : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}
const upload = (token, buf, qs) => call('POST', `/documents?${new URLSearchParams(qs)}`, buf, token);
const loginAs = (email, password) => call('POST', '/auth/login', { email, password });

const a = await loginAs(process.env.SEED_ADMIN_EMAIL || 'admin@awenue.local', process.env.SEED_ADMIN_PASSWORD);
check('admin login', a.status === 200);
const admin = a.data.token;
const A = (m, p, b) => call(m, p, b, admin);

// ---- Setup: two employees; only the first has a login
const roles = (await A('GET', '/employees/lookup/roles')).data;
const pw = `Pw-${tag}-12345`;
const emailE = `emp.${tag}@example.com`;
const E0 = (await A('POST', '/employees', { firstName: 'Docs', lastName: `E${tag}`, workEmail: emailE, category: 'FULL_TIME', joiningDate: '2024-01-10', account: { roleId: roles.find((r) => r.name === 'Employee').id, password: pw } })).data;
const O = (await A('POST', '/employees', { firstName: 'Other', lastName: `O${tag}`, workEmail: `other.${tag}@example.com`, category: 'FULL_TIME', joiningDate: '2024-01-10' })).data;
check('setup employees', !!E0.user && !!O.id);
const E = (await loginAs(emailE, pw)).data.token;

// ---- Upload rules
const company = await upload(admin, PDF, { fileName: '../../Leave policy 2026.pdf', title: 'Leave policy 2026', category: 'POLICY' });
check('upload company PDF (201) with sanitised name', company.status === 201 && company.data.fileName === 'Leave policy 2026.pdf' && company.data.owner === 'Company', JSON.stringify(company.data));
check('stored size matches upload', company.data.sizeBytes === PDF.length);
check('file type detected from bytes', company.data.mimeType === 'application/pdf');
check('disguised executable rejected (400)', (await upload(admin, Buffer.from('MZ\x90\x00 fake exe body'), { fileName: 'invoice.pdf' })).status === 400);
check('empty upload rejected (400)', (await upload(admin, Buffer.alloc(0), { fileName: 'x.pdf' })).status === 400);
check('oversized upload rejected (413)', (await upload(admin, Buffer.alloc(10 * 1024 * 1024 + 1, 0x41), { fileName: 'big.pdf' })).status === 413);
check('unknown category rejected (400)', (await upload(admin, PDF, { fileName: 'x.pdf', category: 'JUNK' })).status === 400);
check('file name required (400)', (await upload(admin, PDF, {})).status === 400);
check('employee cannot upload (403)', (await upload(E, PDF, { fileName: 'mine.pdf' })).status === 403);
check('unauthenticated upload rejected (401)', (await call('POST', '/documents?fileName=x.pdf', PDF, null)).status === 401);
const personal = await upload(admin, PNG, { fileName: 'id-card.png', title: 'ID card', category: 'IDENTITY', employeeId: E0.id, expiresOn: plus(10) });
check('upload personal PNG for employee', personal.status === 201 && personal.data.owner.includes('Docs'), JSON.stringify(personal.data));
const otherDoc = await upload(admin, PDF, { fileName: 'other.pdf', employeeId: O.id });
check('upload personal document for another employee', otherDoc.status === 201);
check('upload for unknown employee rejected (400)', (await upload(admin, PDF, { fileName: 'x.pdf', employeeId: 'nope' })).status === 400);

// ---- Access
const eList = await call('GET', '/documents?scope=company', null, E);
check('employee sees company documents', eList.status === 200 && eList.data.items.some((d) => d.id === company.data.id));
const ePersonal = await call('GET', '/documents?scope=personal', null, E);
check('employee sees own personal document', ePersonal.data.items.some((d) => d.id === personal.data.id));
check('employee does not see other employee documents', !ePersonal.data.items.some((d) => d.id === otherDoc.data.id) && !eList.data.items.some((d) => d.id === otherDoc.data.id));
check('employee cannot list all documents (403)', (await call('GET', '/documents?scope=all', null, E)).status === 403);
check('employee cannot filter by another employee (403)', (await call('GET', `/documents?scope=all&employeeId=${O.id}`, null, E)).status === 403);
const aAll = await A('GET', `/documents?scope=all&q=${encodeURIComponent(tag)}`);
check('HR list search by file name works', aAll.status === 200);
const aList = await A('GET', `/documents?scope=all&employeeId=${O.id}`);
check('HR can filter by employee', aList.data.items.length === 1 && aList.data.items[0].id === otherDoc.data.id);
const soon = await A('GET', '/documents?scope=all&expiringSoon=true');
check('expiring-soon filter includes documents ending within 30 days', soon.data.items.some((d) => d.id === personal.data.id && d.expiringSoon === true));

// ---- Download
const dl = await call('GET', `/documents/${company.data.id}/download`, null, E);
check('employee downloads company document', dl.status === 200 && Buffer.compare(dl.data, PDF) === 0, `status ${dl.status}`);
check('download headers: type, attachment, nosniff, no-store', dl.headers.get('content-type') === 'application/pdf' && (dl.headers.get('content-disposition') || '').startsWith('attachment') && dl.headers.get('x-content-type-options') === 'nosniff' && (dl.headers.get('cache-control') || '').includes('no-store'));
check('employee downloads own personal document', (await call('GET', `/documents/${personal.data.id}/download`, null, E)).status === 200);
check('employee cannot download another employee document (404)', (await call('GET', `/documents/${otherDoc.data.id}/download`, null, E)).status === 404);
check('download of unknown id (404)', (await A('GET', '/documents/does-not-exist/download')).status === 404);
const stored = (await A('GET', `/documents?scope=all&employeeId=${E0.id}`)).data.items[0];
check('storage key is never exposed in listings', !JSON.stringify(stored).includes('storageKey'));

// ---- Notifications, delete
check('employee notified about personal upload', (await call('GET', '/notifications', null, E)).data.some((n) => n.title === 'New document in your records'));
check('employee cannot delete (403)', (await call('DELETE', `/documents/${company.data.id}`, null, E)).status === 403);
check('HR deletes a document (204)', (await A('DELETE', `/documents/${otherDoc.data.id}`)).status === 204);
check('deleted document is gone from lists and downloads', (await A('GET', `/documents?scope=all&employeeId=${O.id}`)).data.items.length === 0 && (await A('GET', `/documents/${otherDoc.data.id}/download`)).status === 404);
check('deleting twice (404)', (await A('DELETE', `/documents/${otherDoc.data.id}`)).status === 404);

// ---- Cleanup
await A('POST', `/employees/${E0.id}/deactivate`);
await A('POST', `/employees/${O.id}/deactivate`);
await A('DELETE', `/documents/${company.data.id}`);
await A('DELETE', `/documents/${personal.data.id}`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
