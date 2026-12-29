import request from 'supertest';
import { today } from '../src/common/validate';
import { type Ctx, startApp } from './app';
import type { Person } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await startApp(); });
beforeEach(() => ctx.db.roommate.deleteMany());
afterAll(() => ctx.app.close());

const form = {
  adult: true, person: 'WOMAN', sameOnly: false, city: 'Pune', areas: ['Baner', 'Aundh'], budgetPaise: 1000000, moveBy: null, veg: true, smokes: false, hours: 'EARLY', about: 'Quiet.',
  company: null, college: null, hometown: null,
};
type Card = { id: string; name: string; company: string | null; same: string[]; reasons: string[]; state: string };
const join = async (name: string, extra: object = {}) => {
  const p = await ctx.as('TENANT', name);
  const { body } = await p.put('/api/roommates/me').send({ ...form, ...extra }).expect(200);
  return Object.assign(p, { card: body.me.id as string });
};
const people = async (who: Person, q = '') => (await who.get(`/api/roommates${q}`).expect(200)).body.people as Card[];
const names = async (who: Person) => (await people(who)).map((p) => p.name);
const answer = (who: Person, id: string, yes: boolean) => who.post(`/api/roommates/${id}/answer`).send({ yes });

test('nobody is shown until they join, and only people who joined can look', async () => {
  const a = await join('Asha One');
  const outsider = await ctx.as('TENANT', 'Outsider');
  expect(await names(a)).toEqual([]);
  expect(await names(outsider)).toEqual([]);
  await answer(outsider, a.card, true).expect(409);
  await (await ctx.as('OWNER')).get('/api/roommates').expect(403);
  await request(ctx.http).get('/api/roommates').expect(401);
  await outsider.put('/api/roommates/me').send({ ...form, adult: false }).expect(400);
  await outsider.put('/api/roommates/me').send({ ...form, areas: ['Hebbal'] }).expect(400);
  await outsider.put('/api/roommates/me').send({ ...form, about: 'Call 98765 43210' }).expect(400);
});

test('what others see leaves out contact details, and personal details are shared both ways or not at all', async () => {
  const a = await join('Asha One', { company: 'Infosys Ltd.', hometown: 'Kochi' });
  const b = await join('Bela Two', { company: 'infosys ltd', moveBy: today(10) });
  await join('Chitra Three');
  const seen = (await people(a)).find((p) => p.id === b.card)!;
  expect(seen).toMatchObject({ name: 'Bela', company: 'infosys ltd', same: ['company'], state: 'none' });
  expect(seen.reasons).toEqual(expect.arrayContaining(['Works at infosys ltd too', 'Also looking in Baner, Aundh', 'A similar budget']));
  expect((await people(a))[0].id).toBe(b.card); // The best match comes first.
  const raw = JSON.stringify((await b.get('/api/roommates')).body);
  for (const secret of [a.user.email, a.user.phone, a.user.id, 'One', 'Kochi']) expect(raw).not.toContain(secret);
});

test('someone who chose "only the same" is never shown to anyone else, in either direction', async () => {
  const a = await join('Asha One', { sameOnly: true });
  const m = await join('Manu Two', { person: 'MAN' });
  const b = await join('Bela Three');
  expect(await names(a)).toEqual(['Bela']);
  expect(await names(m)).toEqual(['Bela']);
  await answer(m, a.card, true).expect(404);
  expect((await m.get(`/api/roommates?with=${a.card}`)).body.invited).toBeNull();
  expect((await names(b)).sort()).toEqual(['Asha', 'Manu']);
});

test('two yeses open one chat, even at the same moment', async () => {
  const a = await join('Asha One'), b = await join('Bela Two');
  expect((await answer(a, b.card, true).expect(200)).body).toEqual({ state: 'asked', chatId: null });
  expect((await answer(a, b.card, true).expect(200)).body.chatId).toBeNull(); // Asking again isn't a yes from the other side.
  expect((await people(b))[0]).toMatchObject({ name: 'Asha', state: 'asksMe' });
  const chat = (await answer(b, a.card, true).expect(200)).body.chatId;
  await a.post(`/api/chats/${chat}/messages`).send({ text: 'Hello, I am on 9876543210' }).expect(201);
  expect((await b.get(`/api/chats/${chat}`)).body).toMatchObject({ with: 'Asha', property: null, messages: [{ mine: false }] });
  expect(await names(a)).toEqual([]);

  const c = await join('Chitra Three'), d = await join('Divya Four');
  const both = await Promise.all([answer(c, d.card, true), answer(d, c.card, true)]);
  expect(both.map((r) => r.body.state).sort()).toEqual(['asked', 'yes']);
  expect((await ctx.db.chatMember.count({ where: { userId: c.user.id } }))).toBe(1);
});

test('a no hides both people for good', async () => {
  const a = await join('Asha One'), b = await join('Bela Two');
  await answer(a, b.card, true).expect(200);
  await answer(b, a.card, false).expect(200);
  expect(await names(a)).toEqual([]);
  expect(await names(b)).toEqual([]);
  await answer(a, b.card, true).expect(404);
  await b.delete('/api/roommates/me').expect(200);
  await b.put('/api/roommates/me').send(form).expect(200);
  expect(await names(a)).toEqual([]);
});

test('hiding, deleting and suspension take someone off at once', async () => {
  const a = await join('Asha One'), b = await join('Bela Two', { college: 'Test College' });
  await answer(a, b.card, true).expect(200);
  await b.put('/api/roommates/me/on').send({ on: false }).expect(200);
  expect(await names(a)).toEqual([]);
  expect(await names(b)).toEqual([]);
  await b.put('/api/roommates/me/on').send({ on: true }).expect(200);
  expect(await names(a)).toEqual(['Bela']);
  await ctx.db.user.update({ where: { id: b.user.id }, data: { suspended: true } });
  expect(await names(a)).toEqual([]);
  await ctx.db.user.update({ where: { id: b.user.id }, data: { suspended: false } });
  await b.delete('/api/roommates/me').expect(200);
  expect((await b.get('/api/roommates/me')).body.me).toBeNull();
  expect(await ctx.db.roommate.count({ where: { userId: b.user.id } }) + await ctx.db.match.count({ where: { toId: b.user.id } })).toBe(0);
});

test('an invite link works across cities, and a person can be reported by someone who sees them', async () => {
  const a = await join('Asha One'), far = await join('Farah Two', { city: 'Delhi', areas: ['Saket'] });
  expect(await names(far)).toEqual([]);
  expect((await far.get(`/api/roommates?with=${a.card}`)).body.invited).toMatchObject({ name: 'Asha' });
  const report = (who: Person) => who.post('/api/reports').send({ kind: 'PERSON', targetId: a.card, reason: 'These details look false.' });
  await report(far).expect(201);
  await report(await ctx.as('TENANT')).expect(404);
  await report(await ctx.as('OWNER')).expect(404);
  expect(JSON.stringify((await (await ctx.as('ADMIN')).get('/api/admin/reports')).body)).toContain(a.user.email);
});
