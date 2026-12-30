import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AskService } from '../src/ask/ask';
import { AuthService } from '../src/auth/auth.service';
import { limits } from '../src/common/limits';
import { type Ctx, newPerson, PASSWORD, startApp } from './app';
import { at11, live, type Person } from './helpers';

let ctx: Ctx, owner: Person, tenant: Person, admin: Person, id: string, visit: string, chat: string;
beforeAll(async () => { ctx = await startApp(); admin = await ctx.as('ADMIN'); owner = await ctx.as('OWNER', 'Ravi Kumar'); id = await live(owner, admin); });
beforeEach(async () => {
  tenant = await ctx.as('TENANT', 'Meera Nair');
  const { rooms: [room] } = (await owner.get(`/api/owner/properties/${id}`)).body;
  visit = (await tenant.post('/api/visits').send({ propertyId: id, roomTypeId: room.id, startsAt: at11(2) }).expect(201)).body.id;
  chat = (await tenant.post('/api/chats').send({ visitId: visit }).expect(200)).body.id;
});
afterEach(() => { limits.on = false; });
afterAll(() => ctx.app.close());

const say = (who: Person, text: string, to = chat) => who.post(`/api/chats/${to}/messages`).send({ text });
const form = {
  adult: true, person: 'WOMAN', sameOnly: false, city: 'Pune', areas: ['Baner'], budgetPaise: 1000000, moveBy: null, veg: true, smokes: false, hours: 'EARLY', about: 'Quiet.', company: null, college: null, hometown: null,
};
const join = async (name: string) => {
  const p = await ctx.as('TENANT', name);
  return Object.assign(p, { card: (await p.put('/api/roommates/me').send(form).expect(200)).body.me.id as string });
};
const answer = (who: Person, card: string, yes: boolean) => who.post(`/api/roommates/${card}/answer`).send({ yes });
const report = (who: Person, kind: string, targetId: string) => who.post('/api/reports').send({ kind, targetId, reason: 'This is not right at all.' });
const suspend = (p: Person) => admin.post(`/api/admin/users/${p.user.id}/suspend`).send({ reason: 'Safety test reason' }).expect(200);

describe('contact details before a visit is confirmed', () => {
  test.each([
    'Call ９８７６５４３２１０', 'मेरा नंबर ९८७६५४३२१०', '98765\u200b43210', '98765,43210', '(98765) 43210', '98765/43210', '98765_43210', '98765–43210', '00919876543210',
    'nine eight seven six five four three two one zero', '9 eight 7 six 5 four 3 two 1 zero', 'me at gmail dot com', 'me @ gmail', 'me (at) example.com', 'me at example dot com', 'https://t.me/someone', 'whatsapp.com/x',
  ])('"%s" is refused', (text) => say(tenant, text).expect(400));

  test.each([
    'Can I come on 9-1-2027 10.30?', 'I can move from 9/1/2027 or 10/1/2027 at 10:30', 'Is the budget 60000-70000 fine for the 2 BHK?', 'Rent is 9,500 1,20,000 is the deposit', 'Is 8,500, 560045 right?',
    'Is it 12, 5th Cross, HSR Layout, Bengaluru 560102?', 'One or two sharing, for 8k to 10k?', 'I work at Yahoo. Is it close?', 'See you at 9.30 am. Room 204 @ Hebbal. Is it on the 2nd floor?', 'Someone said it is 7500 + 1500 food, 2 months deposit',
  ])('"%s" goes through', (text) => say(tenant, text).expect(201));

  test('a first name can’t carry a phone number to someone who hasn’t confirmed', async () => {
    await tenant.put('/api/auth/profile').send({ name: '9876543210 Meera', phone: '9876543210' }).expect(400);
    await request(ctx.http).post('/api/auth/signup/tenant').send({ ...newPerson(), name: 'me@example.test Meera' }).expect(400);
  });

  test('a huge text can’t keep the server busy', async () => {
    const started = Date.now();
    await tenant.put('/api/roommates/me').send({ ...form, about: 'a'.repeat(90_000) }).expect(400);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('chat', () => {
  test('nobody can write to a suspended person, and no email goes to them', async () => {
    const a = await join('Asha One'), b = await join('Bela Two');
    await answer(a, b.card, true).expect(200);
    const { chatId } = (await answer(b, a.card, true).expect(200)).body;
    await ctx.db.visit.update({ where: { id: visit }, data: { status: 'COMPLETED' } });
    await suspend(b); await suspend(tenant);
    const mails = ctx.mailer.outbox.filter((m) => m.to === b.user.email).length;
    await say(a, 'Hello', chatId).expect(409);
    await say(owner, 'Hello').expect(409);
    expect((await a.get(`/api/chats/${chatId}`).expect(200)).body.allowed).toBe(false);
    expect(ctx.mailer.outbox.filter((m) => m.to === b.user.email)).toHaveLength(mails);
    await say(b, 'Hello', chatId).expect(401);
  });

  test('both people opening the chat at the same moment get the same one', async () => {
    for (let i = 0; i < 5; i++) {
      await ctx.db.chat.delete({ where: { id: chat } });
      const all = await Promise.all([tenant, owner, tenant, owner, tenant, owner].map((p) => p.post('/api/chats').send({ visitId: visit })));
      expect(all.map((r) => r.status)).toEqual(Array(6).fill(200));
      expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
      chat = all[0].body.id;
      expect(await ctx.db.chatMember.count({ where: { chatId: chat } })).toBe(2);
    }
  });

  test('a message can’t slip in while the other person is closing the chat', async () => {
    let sent!: Promise<{ status: number }>;
    await ctx.db.$transaction(async (tx) => {
      await tx.chat.update({ where: { id: chat }, data: { closedById: owner.user.id } });
      sent = say(tenant, 'One more thing').then((r) => r);
      await new Promise((r) => setTimeout(r, 500));
    });
    expect((await sent).status).toBe(409);
    expect(await ctx.db.message.count({ where: { chatId: chat } })).toBe(0);
  });
});

describe('roommates and reports', () => {
  test('reporting someone doesn’t reveal that they said no, and the one who said no can still report', async () => {
    const a = await join('Asha One'), b = await join('Bela Two');
    await answer(a, b.card, true).expect(200);
    await answer(b, a.card, false).expect(200);
    await report(a, 'PERSON', b.card).expect(404);
    await report(b, 'PERSON', a.card).expect(201);
  });

  test('a reported person can’t get away by deleting their details', async () => {
    const a = await join('Asha One'), b = await join('Bela Two');
    await report(a, 'PERSON', b.card).expect(201);
    await b.delete('/api/roommates/me').expect(200);
    const { body } = await admin.get('/api/admin/reports').expect(200);
    expect(body.some((r: { person?: { user: { email: string } } }) => r.person?.user.email === b.user.email)).toBe(true);
    expect(JSON.stringify(body)).not.toContain(b.user.phone);
  });

  test('only admins read or close reports', async () => {
    await report(tenant, 'CHAT', chat).expect(201);
    const { id: r } = await ctx.db.report.findFirstOrThrow({ where: { targetId: chat } });
    for (const p of [tenant, owner]) { await p.get('/api/admin/reports').expect(403); await p.post(`/api/admin/reports/${r}/close`).expect(403); }
    const both = await Promise.all([1, 2].map(() => admin.post(`/api/admin/reports/${r}/close`)));
    expect(both.map((x) => x.status).sort()).toEqual([200, 404]);
  });
});

describe('passwords', () => {
  test('two password changes at once: only one works', async () => {
    const next = ['the first new password', 'the second new password'];
    const both = await Promise.all(next.map((password) => tenant.post('/api/auth/password').send({ current: PASSWORD, password })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    const works = next[both.findIndex((r) => r.status === 200)];
    await request(ctx.http).post('/api/auth/login').send({ email: tenant.user.email, password: works }).expect(200);
  });

  test('wrong passwords sent at the same moment are all counted', async () => {
    limits.on = true;
    const auth = ctx.app.get(AuthService);
    const tries = await Promise.allSettled(Array.from({ length: 14 }, () => auth.logIn({ cookie: () => {} } as never, tenant.user.email, 'wrong password')));
    expect(tries.filter((t) => t.status === 'rejected' && t.reason.status === 429)).toHaveLength(4);
  });
});

describe('visitors with an IPv6 address', () => {
  beforeAll(() => { ctx.app.set('trust proxy', true); });
  afterAll(() => { ctx.app.set('trust proxy', 0); });
  test('one connection can’t pass the limits by changing the end of its address', async () => {
    limits.on = true;
    const net = `2001:db8:${randomUUID().slice(0, 4)}:1`;
    const codes: number[] = [];
    for (let n = 1; n <= 12; n++) codes.push((await request(ctx.http).post('/api/auth/signup/tenant').set('x-forwarded-for', `${net}::${n}`).send({ name: 'x' })).status);
    expect(codes.slice(10)).toEqual([429, 429]);
    await request(ctx.http).post('/api/auth/signup/tenant').set('x-forwarded-for', '2001:db8:ffff:2::1').send({ name: 'x' }).expect(400);
  });
});

describe('AI cost and privacy', () => {
  let service: AskService, sent: string[];
  beforeAll(() => { ctx.app.set('trust proxy', true); service = ctx.app.get(AskService); });
  beforeEach(() => {
    sent = [];
    service.client = new Anthropic({ apiKey: 'test-key', fetch: (async (_url: string, init: RequestInit) => {
      sent.push(init.body as string);
      await new Promise((r) => setTimeout(r, 20));
      const text = JSON.stringify({ city: 'Kochi', locality: null, max: null, min: null, sharing: null, gender: null, food: null, ac: false, available: false, kind: null, furnishing: null, has: [], by: null, q: null, missed: [] });
      return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'test', stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch });
  });
  afterAll(() => { ctx.app.set('trust proxy', 0); service.client = null; service.dailyLimit = 200; });
  const ask = (ip: string, text: string) => request(ctx.http).post('/api/ask').set('x-forwarded-for', ip).send({ text });

  test('one visitor can’t use up the day for everyone, whichever page they use, and still gets an answer', async () => {
    service.dailyLimit = 50;
    for (let i = 0; i < 4; i++) await ask('198.51.100.1', `Kochi first ${i}`).expect(200);
    for (let i = 0; i < 4; i++) await tenant.put('/api/picks').set('x-forwarded-for', '198.51.100.1').send({ text: `Kochi second ${i}` }).expect(200);
    expect(sent).toHaveLength(5);
    expect((await ask('198.51.100.1', 'Kochi third').expect(200)).body.by).toBe('WORDS');
    expect((await ask('198.51.100.2', 'Kochi fourth').expect(200)).body.by).toBe('AI');
  });

  test('many questions at once don’t pass the daily limit', async () => {
    service.dailyLimit = 20;
    const before = sent.length;
    await Promise.all(Array.from({ length: 30 }, (_, i) => ask(`203.0.113.${i}`, `Kochi burst ${i}`).expect(200)));
    expect(sent.length - before).toBeLessThanOrEqual(20);
  });

  test('numbers in any form stay here, and aren’t kept with the picks', async () => {
    service.dailyLimit = 1000;
    const { body } = await tenant.put('/api/picks').set('x-forwarded-for', '198.51.100.9').send({ text: 'Kochi from 9-1-2027 under 9,500, call ९८७६५४३२१० or 98765,43210 or me at gmail dot com' }).expect(200);
    for (const text of [sent[0], JSON.stringify(body.wish), JSON.stringify(await ctx.db.wish.findUnique({ where: { userId: tenant.user.id } }))]) {
      expect(text).toContain('9-1-2027 under 9,500');
      expect(text).not.toMatch(/43210|९८७|gmail/);
    }
  });
});
