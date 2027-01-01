import request from 'supertest';
import { finishesContact } from '../src/agents/privacy-guard';
import { type Ctx, startApp } from './app';
import { at11, live, type Person } from './helpers';

let ctx: Ctx, owner: Person, tenant: Person, admin: Person, id: string, visit: string, chat: string;
beforeAll(async () => { ctx = await startApp(); admin = await ctx.as('ADMIN'); owner = await ctx.as('OWNER', 'Ravi Kumar'); id = await live(owner, admin); });
beforeEach(async () => {
  tenant = await ctx.as('TENANT', 'Meera Nair');
  const { rooms: [room] } = (await owner.get(`/api/owner/properties/${id}`)).body;
  visit = (await tenant.post('/api/visits').send({ propertyId: id, roomTypeId: room.id, startsAt: at11(2) }).expect(201)).body.id;
  chat = (await tenant.post('/api/chats').send({ visitId: visit }).expect(200)).body.id;
});
afterAll(() => ctx.app.close());
const say = (who: Person, text: string) => who.post(`/api/chats/${chat}/messages`).send({ text });
const unread = async (who: Person) => (await who.get('/api/chats/unread').expect(200)).body.count;

test('a tenant and an owner share one chat about a home, and nobody else can open it', async () => {
  expect((await owner.post('/api/chats').send({ visitId: visit }).expect(200)).body.id).toBe(chat);
  await say(tenant, 'Is there parking?').expect(201);
  for (const p of [await ctx.as('TENANT'), await ctx.as('OWNER')]) {
    await p.post('/api/chats').send({ visitId: visit }).expect(404);
    await p.get(`/api/chats/${chat}`).expect(404);
    await say(p, 'Hello').expect(404);
    await p.put(`/api/chats/${chat}/read`).expect(404);
    await p.put(`/api/chats/${chat}/closed`).send({ closed: true }).expect(404);
    await p.post('/api/reports').send({ kind: 'CHAT', targetId: chat, reason: 'I want to read this.' }).expect(404);
    expect((await p.get('/api/chats')).body).toEqual([]);
  }
  await admin.get(`/api/chats/${chat}`).expect(403);
  await request(ctx.http).get('/api/chats').expect(401);
  await say(tenant, '   ').expect(400);
});

test('numbers and emails wait until the visit is confirmed', async () => {
  for (const text of ['Call 9876543210', 'my number is 98765 43210', '+91-98765-43210', 'write to me@example.test', 'wa.me/x']) await say(tenant, text).expect(400);
  // In pieces: the message that would finish the number is refused.
  await say(tenant, 'my no is 98765').expect(201);
  await say(tenant, 'ok?').expect(201);
  await say(tenant, '43210').expect(400);
  await say(tenant, 'four three two one zero').expect(400);
  await say(tenant, 'Is 9500 plus 2500 the full price for 2 people from 10-01-2027?').expect(201);
  expect(JSON.stringify((await owner.get(`/api/chats/${chat}`)).body)).not.toContain(tenant.user.phone);
  await owner.post(`/api/visits/${visit}/confirm`).expect(200);
  await say(tenant, 'Call 9876543210').expect(201);
});

test('a number in pieces is noticed, and ordinary messages with numbers are not', () => {
  for (const [earlier, now] of [[['98765'], '43210'], [['98', '76', '54', '32'], '10'], [[...'987654321'], '0'], [['nine eight seven six five', 'hello'], 'then 43210'], [['call me +91', '98765 4'], '3210'], [['९८७६५'], '४३२१०']] as [string[], string][]) expect([earlier, now, finishesContact(earlier, now)]).toEqual([earlier, now, true]);
  for (const [earlier, now] of [[['98765'], 'thank you'], [['Is 9500 the full price?', 'For 2 people', 'from 15 January'], 'At 10 30 am'], [['8000', '10000'], '12000'], [['I can come at 7 30', 'or 9'], 'on the 14'], [[], '98765'], [['PIN code 560043', 'flat 12'], 'block 4']] as [string[], string][]) expect([earlier, now, finishesContact(earlier, now)]).toEqual([earlier, now, false]);
});

test('unread messages are counted, and only the first sends an email', async () => {
  const mails = () => ctx.mailer.outbox.filter((m) => m.to === owner.user.email && m.link.endsWith(chat));
  await say(tenant, 'A private question').expect(201); await say(tenant, 'And one more').expect(201);
  expect((await owner.get('/api/chats')).body.find((c: { id: string }) => c.id === chat)).toMatchObject({ with: 'Meera', unread: 2, last: { text: 'And one more', mine: false } });
  expect(await unread(tenant)).toBe(0);
  expect(mails()).toHaveLength(1);
  expect(JSON.stringify(mails())).not.toContain('private question');
  const before = await unread(owner);
  await owner.put(`/api/chats/${chat}/read`).expect(200);
  expect(await unread(owner)).toBe(before - 2);
  await say(tenant, 'Third').expect(201);
  expect(mails()).toHaveLength(2);
});

test('a chat ends when the visit is declined, and either person can close it', async () => {
  await owner.put(`/api/chats/${chat}/closed`).send({ closed: true }).expect(200);
  await say(tenant, 'Hello?').expect(409);
  expect((await tenant.put(`/api/chats/${chat}/closed`).send({ closed: false })).body.closed).toBe('them');
  await say(tenant, 'Hello?').expect(409);
  await owner.put(`/api/chats/${chat}/closed`).send({ closed: false }).expect(200);
  await say(tenant, 'Hello?').expect(201);
  await owner.post(`/api/visits/${visit}/decline`).expect(200);
  await say(tenant, 'Why?').expect(409);
  expect((await tenant.get(`/api/chats/${chat}`).expect(200)).body).toMatchObject({ allowed: false, messages: [{ text: 'Hello?', mine: true }] });
});

test('an admin reads a chat only after one of the two reports it', async () => {
  await say(tenant, 'Something unkind').expect(201);
  expect(JSON.stringify((await admin.get('/api/admin/reports')).body)).not.toContain('Something unkind');
  await owner.post('/api/reports').send({ kind: 'CHAT', targetId: chat, reason: 'This person is rude to me.' }).expect(201);
  expect(JSON.stringify((await admin.get('/api/admin/reports')).body)).toContain('Something unkind');
});

test('only the two people are told that a message arrived', async () => {
  await ctx.app.listen(0, '127.0.0.1');
  const url = await ctx.app.getUrl();
  const listen = async (who: Person) => {
    const login = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: who.user.email, password: 'a long password' }) });
    const stop = new AbortController();
    const res = await fetch(`${url}/api/live`, { headers: { cookie: login.headers.get('set-cookie')!.split(';')[0] }, signal: stop.signal });
    const got = { text: '', stop };
    void (async () => { try { for await (const c of res.body!) got.text += new TextDecoder().decode(c); } catch { /* stopped */ } })();
    return got;
  };
  const [them, stranger] = [await listen(owner), await listen(await ctx.as('TENANT'))];
  await say(tenant, 'Are you there?').expect(201);
  for (let i = 0; i < 50 && !them.text.includes('change'); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 400));
  expect(them.text).toContain('event: change');
  expect(stranger.text).not.toContain('event: change');
  them.stop.abort(); stranger.stop.abort();
});

test('a closed report can be made again, and the admin still sees the first one', async () => {
  const [me, a] = [await ctx.as('TENANT'), admin];
  const { body: p } = await request(ctx.http).get('/api/properties');
  const id = (p.items ?? p.pgs ?? p.results ?? p)[0].id as string;
  const report = (reason: string) => me.post('/api/reports').send({ kind: 'HOME', targetId: id, reason });
  const mine = async () => ((await a.get('/api/admin/reports')).body as { id: string; reason: string }[]).filter((r) => r.reason.includes('Kettle'));
  await report('Kettle one is broken').expect(201);
  await report('Kettle two is broken').expect(409);
  await a.post(`/api/admin/reports/${(await mine())[0].id}/close`).expect(200);
  expect(await mine()).toEqual([]);
  await report('Kettle three is broken').expect(201);
  const [again, ...more] = await mine();
  expect(more).toEqual([]);
  expect(again.reason).toMatch(/^Kettle three is broken[^]*Reported before, on \d{4}-\d\d-\d\d: Kettle one is broken$/);
  await report('Kettle four is broken').expect(409);
});
