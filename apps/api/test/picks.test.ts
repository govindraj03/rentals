import request from 'supertest';
import { type Ctx, startApp } from './app';
import { live, type Person } from './helpers';

let ctx: Ctx, owner: Person, admin: Person, tenant: Person, near: string, far: string;
type Pick = { card: { id: string; room: { availableBeds: number } }; good: string[]; off: string[]; more: number };
const picks = async (who = tenant) => (await who.get('/api/picks').expect(200)).body.picks as Pick[];
const ids = async (who = tenant) => (await picks(who)).map((p) => p.card.id);
const hidden = async (who = tenant) => (await who.get('/api/picks/hidden').expect(200)).body as { id: string }[];

beforeAll(async () => {
  ctx = await startApp();
  owner = await ctx.as('OWNER'); admin = await ctx.as('ADMIN');
  near = await live(owner, admin, { city: 'Jaipur', locality: 'Raja Park', pinCode: '302004' });
  far = await live(owner, admin, { city: 'Jaipur', locality: 'Sitapura', pinCode: '302022' });
});
beforeEach(async () => {
  tenant = await ctx.as('TENANT');
  await tenant.put('/api/picks').send({ text: 'two sharing in Raja Park, Jaipur under 10,000' }).expect(200);
});
afterAll(() => ctx.app.close());

test('the best fit comes first, and nothing about how it was worked out is sent', async () => {
  const all = await picks();
  expect(all.map((p) => p.card.id)).toEqual([near, far]);
  expect(all[0]).toMatchObject({ good: ['Within ₹10,000', 'In Raja Park', 'Two sharing'], off: [], more: 0 });
  expect(all[1].off).toEqual(['In Sitapura, not Raja Park']);
  expect(Object.keys(all[0]).sort()).toEqual(['card', 'good', 'more', 'off']);
});

test('when the last bed goes, the home drops below one with a free bed and says so', async () => {
  await ctx.db.roomType.updateMany({ where: { propertyId: near }, data: { availableBeds: 0 } });
  const all = await picks();
  await ctx.db.roomType.updateMany({ where: { propertyId: near }, data: { availableBeds: 2 } });
  expect(all.map((p) => p.card.id)).toEqual([far, near]);
  expect(all[1].off).toEqual(['Full right now']);
});

test('asking for only a city picks the homes there', async () => {
  const { body } = await tenant.put('/api/picks').send({ text: 'anything in Jaipur' }).expect(200);
  expect(body.picks).toHaveLength(2);
  expect(body.picks[0].good).toEqual(['In Jaipur']);
});

test('"not for me" hides a home from that person only, until they bring it back', async () => {
  const other = await ctx.as('TENANT');
  await other.put('/api/picks').send({ text: 'Jaipur' }).expect(200);
  await tenant.put(`/api/picks/hidden/${near}`).expect(200);
  await tenant.put(`/api/picks/hidden/${near}`).expect(200); // Pressing it twice is fine.
  expect(await ids()).toEqual([far]);
  expect(await hidden()).toEqual([{ id: near, name: 'Test Home', locality: 'Raja Park', city: 'Jaipur' }]);
  expect(await ids(other)).toContain(near);
  expect(await hidden(other)).toEqual([]);
  await other.delete(`/api/picks/hidden/${near}`).expect(200);
  expect(await ids()).toEqual([far]);
  // It stays hidden when they ask for something else, and search still has it.
  expect((await tenant.put('/api/picks').send({ text: 'Raja Park' }).expect(200)).body.picks).toEqual([]);
  expect((await tenant.get('/api/properties?city=Jaipur')).body.map((p: { id: string }) => p.id)).toContain(near);
  await tenant.delete(`/api/picks/hidden/${near}`).expect(200);
  expect(await ids()).toEqual([near]);
  expect(await hidden()).toEqual([]);
});

test('only tenants can hide homes, and only homes that are listed', async () => {
  for (const [method, path] of [['get', ''], ['put', `/${near}`], ['delete', `/${near}`]] as const) {
    await request(ctx.http)[method](`/api/picks/hidden${path}`).expect(401);
    await owner[method](`/api/picks/hidden${path}`).expect(403);
  }
  await tenant.put('/api/picks/hidden/nope').expect(404);
  await tenant.put(`/api/picks/hidden/${far}`).expect(200);
  await ctx.db.property.update({ where: { id: far }, data: { status: 'SUSPENDED' } });
  const seen = await hidden();
  const again = await tenant.put(`/api/picks/hidden/${far}`);
  await ctx.db.property.update({ where: { id: far }, data: { status: 'APPROVED' } });
  expect(seen).toEqual([]);
  expect(again.status).toBe(404);
});
