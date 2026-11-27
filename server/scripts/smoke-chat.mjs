// Focused smoke test for chat (direct and group messaging). API must be running: npm run test:chat
// Login is rate-limited to 10 attempts / 15 min; this script uses 4 logins per run.
import 'dotenv/config';

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
let failed = 0;
const tag = `t${Date.now().toString(36)}`;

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

// ---- Setup: three employees in one department, plus one deactivated person
const dept = (await A('POST', '/org/departments', { name: `Chat ${tag}` })).data;
const roles = (await A('GET', '/employees/lookup/roles')).data;
const roleId = roles.find((r) => r.name === 'Employee').id;
const pw = `Pw-${tag}-12345`;
const mk = async (first, withDept = true) => {
  const email = `${first.toLowerCase()}.${tag}@example.com`;
  const r = await A('POST', '/employees', { firstName: first, lastName: `C${tag}`, workEmail: email, category: 'FULL_TIME', joiningDate: '2024-01-10', ...(withDept && { departmentId: dept.id }), account: { roleId, password: pw } });
  return { ...r.data, email };
};
const ua = await mk('Anna'); const ub = await mk('Ben'); const uc = await mk('Cara'); const ud = await mk('Dan', false);
check('setup four employees with logins', [ua, ub, uc, ud].every((u) => u.user?.id));
await A('POST', `/employees/${ud.id}/deactivate`);
const ta = (await loginAs(ua.email, pw)).data.token;
const tb = (await loginAs(ub.email, pw)).data.token;
const tc = (await loginAs(uc.email, pw)).data.token;
const idA = ua.user.id; const idB = ub.user.id; const idC = uc.user.id; const idD = ud.user.id;

// ---- People directory
const search = await call('GET', `/chat/people?q=${encodeURIComponent(`Ben C${tag}`)}`, undefined, ta);
check('people search finds a colleague by name', search.status === 200 && search.data.some((p) => p.userId === idB), JSON.stringify(search.data));
check('people search never lists yourself', !(await call('GET', `/chat/people?q=${tag}`, undefined, ta)).data.some((p) => p.userId === idA));
check('people search hides deactivated people', !(await call('GET', `/chat/people?q=${tag}`, undefined, ta)).data.some((p) => p.userId === idD));
check('unauthenticated chat request rejected (401)', (await call('GET', '/chat/conversations')).status === 401);

// ---- Direct chats
check('cannot chat with yourself (400)', (await call('POST', '/chat/conversations', { type: 'DIRECT', userId: idA }, ta)).status === 400);
check('cannot start a chat with a deactivated person (404)', (await call('POST', '/chat/conversations', { type: 'DIRECT', userId: idD }, ta)).status === 404);
const dm = await call('POST', '/chat/conversations', { type: 'DIRECT', userId: idB }, ta);
check('start a direct chat', dm.status === 201 && dm.data.id && dm.data.created === true, JSON.stringify(dm.data));
const dm2 = await call('POST', '/chat/conversations', { type: 'DIRECT', userId: idA }, tb);
check('the other person opening a chat reuses the same conversation', dm2.data.id === dm.data.id && dm2.data.created === false);
const D = dm.data.id;

check('empty message rejected (400)', (await call('POST', `/chat/conversations/${D}/messages`, { body: '   ' }, ta)).status === 400);
check('over-long message rejected (400)', (await call('POST', `/chat/conversations/${D}/messages`, { body: 'x'.repeat(2001) }, ta)).status === 400);
const m1 = await call('POST', `/chat/conversations/${D}/messages`, { body: 'Hi Ben, got a minute?' }, ta);
check('send a message', m1.status === 201 && m1.data.id);
const m1status = async () => (await call('GET', `/chat/conversations/${D}/messages`, undefined, ta)).data.items.find((i) => i.id === m1.data.id)?.status;
check('new message starts as sent (one tick)', (await m1status()) === 'SENT');

const listB = await call('GET', '/chat/conversations', undefined, tb);
const rowB = listB.data.find((c) => c.id === D);
check('recipient sees the chat titled with the sender, an unread badge and a preview', rowB?.title.startsWith('Anna') && rowB.unread === 1 && rowB.lastMessage?.text === 'Hi Ben, got a minute?', JSON.stringify(rowB));
check('opening the chat list marks the message delivered (two grey ticks)', (await m1status()) === 'DELIVERED');
check('unread summary counts it', (await call('GET', '/chat/unread', undefined, tb)).data.messages === 1);

const readView = await call('GET', `/chat/conversations/${D}/messages`, undefined, tb);
check('recipient reads the thread, sender name is shown', readView.status === 200 && readView.data.items.length === 1 && readView.data.items[0].senderName.startsWith('Anna') && readView.data.items[0].mine === false);
check('mark conversation read', (await call('POST', `/chat/conversations/${D}/read`, undefined, tb)).status === 204);
check('read message shows blue ticks to the sender', (await m1status()) === 'READ');
check('unread count returns to zero', (await call('GET', '/chat/unread', undefined, tb)).data.messages === 0);

const rep = await call('POST', `/chat/conversations/${D}/messages`, { body: 'Sure, what is up?', replyToId: m1.data.id }, tb);
check('reply to a message', rep.status === 201);
const thread = (await call('GET', `/chat/conversations/${D}/messages`, undefined, ta)).data;
const repItem = thread.items.find((i) => i.id === rep.data.id);
check('reply carries a quote of the original', repItem?.replyTo?.id === m1.data.id && repItem.replyTo.body === 'Hi Ben, got a minute?' && repItem.replyTo.senderName.startsWith('Anna'), JSON.stringify(repItem));
check('messages come back oldest first', thread.items[0].id === m1.data.id && thread.items[1].id === rep.data.id);
check('reply to a message that is not in this chat rejected (400)', (await call('POST', `/chat/conversations/${D}/messages`, { body: 'x', replyToId: 'nope' }, ta)).status === 400);

// ---- Pagination
for (let i = 0; i < 5; i += 1) await call('POST', `/chat/conversations/${D}/messages`, { body: `filler ${i}` }, ta);
const p1 = (await call('GET', `/chat/conversations/${D}/messages?limit=3`, undefined, ta)).data;
check('page of latest messages with more available', p1.items.length === 3 && p1.hasMore === true);
const p2 = (await call('GET', `/chat/conversations/${D}/messages?limit=50&before=${encodeURIComponent(p1.items[0].createdAt)}`, undefined, ta)).data;
check('older page ends before the newest page', p2.items.length >= 1 && p2.items.every((i) => i.createdAt < p1.items[0].createdAt) && p2.hasMore === false);

// ---- Privacy and access
check('a non-member cannot read a conversation (404)', (await call('GET', `/chat/conversations/${D}/messages`, undefined, tc)).status === 404);
check('a non-member cannot send to a conversation (404)', (await call('POST', `/chat/conversations/${D}/messages`, { body: 'hi' }, tc)).status === 404);
check('HR admin cannot read other people’s private chats (404)', (await A('GET', `/chat/conversations/${D}/messages`)).status === 404);
check('a non-member cannot mark a chat read (404)', (await call('POST', `/chat/conversations/${D}/read`, undefined, tc)).status === 404);
check('other people’s chats never appear in your list', !(await call('GET', '/chat/conversations', undefined, tc)).data.some((c) => c.id === D));

// ---- Delete for everyone
const del = await call('POST', `/chat/conversations/${D}/messages`, { body: 'oops wrong chat' }, ta);
check('other people cannot delete my message (403)', (await call('DELETE', `/chat/messages/${del.data.id}`, undefined, tb)).status === 403);
check('delete my own message for everyone', (await call('DELETE', `/chat/messages/${del.data.id}`, undefined, ta)).status === 204);
const afterDel = (await call('GET', `/chat/conversations/${D}/messages`, undefined, tb)).data.items.find((i) => i.id === del.data.id);
check('deleted message has no text for the other person', afterDel?.deleted === true && afterDel.body === null);
check('deleting twice is rejected (409)', (await call('DELETE', `/chat/messages/${del.data.id}`, undefined, ta)).status === 409);
const lastAfterDelete = (await call('GET', '/chat/conversations', undefined, ta)).data.find((c) => c.id === D).lastMessage;
check('a deleted last message shows as deleted in the chat list', lastAfterDelete.deleted === true && lastAfterDelete.text === 'This message was deleted', JSON.stringify(lastAfterDelete));

// ---- Groups
check('group needs a name (400)', (await call('POST', '/chat/conversations', { type: 'GROUP', title: '', memberIds: [idB] }, ta)).status === 400);
check('group needs another person (400)', (await call('POST', '/chat/conversations', { type: 'GROUP', title: 'Solo', memberIds: [] }, ta)).status === 400);
check('group with a deactivated person rejected (400)', (await call('POST', '/chat/conversations', { type: 'GROUP', title: 'Bad', memberIds: [idD] }, ta)).status === 400);
check('an employee cannot add a whole department (403)', (await call('POST', '/chat/conversations', { type: 'GROUP', title: 'Everyone', memberIds: [], addDepartmentId: dept.id }, ta)).status === 403);
const g = await call('POST', '/chat/conversations', { type: 'GROUP', title: `Project ${tag}`, memberIds: [idB] }, ta);
check('create a group', g.status === 201 && g.data.id);
const G = g.data.id;
const gv = (await call('GET', `/chat/conversations/${G}/messages`, undefined, tb)).data;
check('group starts with a system message', gv.isGroup === true && gv.items[0].kind === 'SYSTEM' && gv.items[0].body.includes('created the group'), JSON.stringify(gv.items[0]));
check('system messages do not count as unread', (await call('GET', '/chat/conversations', undefined, tb)).data.find((c) => c.id === G).unread === 0);
const info = (await call('GET', `/chat/conversations/${G}`, undefined, ta)).data;
check('group info lists members and admin status', info.isAdmin === true && info.members.length === 2 && info.members.find((m) => m.you).role === 'ADMIN', JSON.stringify(info));
check('a member is not an admin', (await call('GET', `/chat/conversations/${G}`, undefined, tb)).data.isAdmin === false);
check('a member cannot add people (403)', (await call('POST', `/chat/conversations/${G}/members`, { userIds: [idC] }, tb)).status === 403);
check('a member cannot rename the group (403)', (await call('PATCH', `/chat/conversations/${G}`, { title: 'x' }, tb)).status === 403);
check('admin adds a member', (await call('POST', `/chat/conversations/${G}/members`, { userIds: [idC] }, ta)).status === 204);
check('adding someone already in the group rejected (409)', (await call('POST', `/chat/conversations/${G}/members`, { userIds: [idC] }, ta)).status === 409);
check('admin renames the group', (await call('PATCH', `/chat/conversations/${G}`, { title: `Renamed ${tag}` }, ta)).status === 204);

await call('POST', `/chat/conversations/${G}/messages`, { body: 'Kickoff at 10' }, ta);
const gTicks = (await call('GET', `/chat/conversations/${G}/messages`, undefined, ta)).data.items.find((i) => i.body === 'Kickoff at 10');
check('group message stays one tick until everyone has it', gTicks.status === 'SENT' || gTicks.status === 'DELIVERED');
const cList = (await call('GET', '/chat/conversations', undefined, tc)).data.find((c) => c.id === G);
check('new member sees the group with the new message but not earlier history as unread', cList.unread === 1 && cList.title === `Renamed ${tag}`, JSON.stringify(cList));
await call('GET', `/chat/conversations/${G}/messages`, undefined, tb);
await call('POST', `/chat/conversations/${G}/read`, undefined, tb);
await call('GET', `/chat/conversations/${G}/messages`, undefined, tc);
await call('POST', `/chat/conversations/${G}/read`, undefined, tc);
check('blue ticks only after every member has read', (await call('GET', `/chat/conversations/${G}/messages`, undefined, ta)).data.items.find((i) => i.body === 'Kickoff at 10').status === 'READ');

check('a member cannot remove someone else (403)', (await call('DELETE', `/chat/conversations/${G}/members/${idB}`, undefined, tc)).status === 403);
check('admin removes a member', (await call('DELETE', `/chat/conversations/${G}/members/${idC}`, undefined, ta)).status === 204);
check('removed member loses access (404)', (await call('GET', `/chat/conversations/${G}/messages`, undefined, tc)).status === 404);
check('removed member cannot send (404)', (await call('POST', `/chat/conversations/${G}/messages`, { body: 'hi' }, tc)).status === 404);
check('removed member no longer sees the group', !(await call('GET', '/chat/conversations', undefined, tc)).data.some((c) => c.id === G));
check('direct chats cannot be left (400)', (await call('DELETE', `/chat/conversations/${D}/members/${idA}`, undefined, ta)).status === 400);

// ---- The last admin leaving promotes someone
check('admin leaves the group', (await call('DELETE', `/chat/conversations/${G}/members/${idA}`, undefined, ta)).status === 204);
const afterLeave = (await call('GET', `/chat/conversations/${G}`, undefined, tb)).data;
check('remaining member is promoted to admin', afterLeave.isAdmin === true && afterLeave.members.length === 1, JSON.stringify(afterLeave));
check('people who left see nothing (404)', (await call('GET', `/chat/conversations/${G}`, undefined, ta)).status === 404);
check('re-adding a former member works', (await call('POST', `/chat/conversations/${G}/members`, { userIds: [idA] }, tb)).status === 204 && (await call('GET', `/chat/conversations/${G}`, undefined, ta)).status === 200);

// ---- HR can add a whole department
const hrGroup = await A('POST', '/chat/conversations', { type: 'GROUP', title: `Dept ${tag}`, memberIds: [], addDepartmentId: dept.id });
check('HR creates a group from a whole department (deactivated people excluded)', hrGroup.status === 201);
const hrInfo = (await A('GET', `/chat/conversations/${hrGroup.data.id}`)).data;
check('department members were added automatically', hrInfo.members.length === 4 && [ua, ub, uc].every((u) => hrInfo.members.some((m) => m.userId === u.user.id)), JSON.stringify(hrInfo.members.map((m) => m.name)));

// ---- Deactivated person
await A('POST', `/employees/${ub.id}/deactivate`);
check('sending to a person who has since been deactivated is blocked (409)', (await call('POST', `/chat/conversations/${D}/messages`, { body: 'still there?' }, ta)).status === 409);

// ---- Cleanup
for (const u of [ua, uc]) await A('POST', `/employees/${u.id}/deactivate`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
