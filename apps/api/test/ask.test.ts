import request from 'supertest';
import { cleaned } from '../src/agents/wish';
import { readWords } from '../src/agents/reader';
import { today } from '../src/common/validate';
import { type Ctx, startApp } from './app';
import { live, type Person } from './helpers';

const nextYearJan15 = `${Number(today().slice(0, 4)) + (today().slice(5) > '01-15' ? 1 : 0)}-01-15`;

test.each([
  ['Single room in Hebbal under 12,000 with veg food and wifi', { city: 'Bengaluru', locality: 'Hebbal', sharing: '1', max: '12000', food: 'VEG', has: 'Wi-Fi' }],
  ['girls pg near Manyata Tech Park, budget 8k-10k', { gender: 'WOMEN', q: 'manyata tech park', min: '8000', max: '10000' }],
  ['2 sharing ac room bangalore below ₹9500', { sharing: '2', ac: '1', city: 'Bengaluru', max: '9500' }],
  ['non-veg food, no gym, without ac in gurgaon', { food: 'BOTH', city: 'Gurugram' }],
  ['2 BHK semi-furnished in Sector 137 with lift and parking', { kind: 'BHK2', furnishing: 'SEMI', city: 'Noida', locality: 'Sector 137', has: 'Lift,Two-wheeler parking' }],
  ['boys hostel 560045 at least 5000 moving 15 January', { gender: 'MEN', kind: 'HOSTEL', q: '560045', min: '5000', by: nextYearJan15 }],
  ['I am a woman moving to Pune now', { city: 'Pune', available: '1' }],
  ['hello there', {}],
])('"%s" is read', (words, wish) => expect(cleaned(readWords(words))).toEqual(wish));

test('only values the search page accepts are kept', () => {
  expect(cleaned({ city: 'Atlantis', max: '-5', gender: 'WOMEN', food: 'x', extra: 'y', has: null, by: '2020-01-01', min: '1' })).toEqual({ gender: 'WOMEN', min: '1' });
  expect(cleaned({ locality: 'Baner' })).toEqual({ city: 'Pune', locality: 'Baner' });
  expect(cleaned({ city: 'Delhi', locality: 'Baner', min: '9000', max: '5000' })).toEqual({ city: 'Delhi', max: '5000' });
});

describe('with the site running', () => {
  let ctx: Ctx, owner: Person, tenant: Person, id: string;
  beforeAll(async () => {
    ctx = await startApp();
    owner = await ctx.as('OWNER'); tenant = await ctx.as('TENANT');
    id = await live(owner, await ctx.as('ADMIN'), { city: 'Kochi', locality: 'Kakkanad', pinCode: '682030' });
  });
  afterAll(() => ctx.app.close());
  const ask = (text: string) => request(ctx.http).post('/api/ask').send({ text });

  test('a sentence becomes filters, and words that say nothing are refused', async () => {
    expect((await ask('single room in Kochi').expect(200)).body).toEqual({ filters: { city: 'Kochi', sharing: '1' }, missed: [] });
    for (const text of ['hi', 'hello there', 'x'.repeat(301)]) await ask(text).expect(400);
  });

  test('picks are private to the tenant, give true reasons, and can be deleted', async () => {
    await request(ctx.http).get('/api/picks').expect(401);
    await owner.get('/api/picks').expect(403);
    expect((await tenant.get('/api/picks').expect(200)).body).toEqual({ wish: null, picks: [] });
    const { body } = await tenant.put('/api/picks').send({ text: 'two sharing in Kochi under 9,000 with wifi and gym' }).expect(200);
    expect(body.wish).toMatchObject({ filters: { city: 'Kochi', sharing: '2', max: '9000', has: 'Wi-Fi,Gym corner' } });
    const pick = body.picks.find((p: { card: { id: string } }) => p.card.id === id);
    expect(pick.good).toEqual(['Two sharing', 'Wi-Fi']);
    expect(pick.off).toEqual(['₹200 over your price', 'No Gym corner listed']);
    expect(body.picks.every((p: { card: { city: string } }) => p.card.city === 'Kochi')).toBe(true);
    expect((await (await ctx.as('TENANT')).get('/api/picks')).body.wish).toBeNull();
    // A men's home is no use to someone who asked for a women's one, and a hidden home is never picked.
    const men = await tenant.put('/api/picks').send({ text: 'boys only in Kochi' }).expect(200);
    expect(men.body.picks.some((p: { card: { id: string } }) => p.card.id === id)).toBe(false);
    await tenant.put('/api/picks').send({ text: 'Kakkanad' }).expect(200);
    const ids = async () => (await tenant.get('/api/picks')).body.picks.map((p: { card: { id: string } }) => p.card.id);
    expect(await ids()).toContain(id);
    await ctx.db.property.update({ where: { id }, data: { status: 'SUSPENDED' } });
    expect(await ids()).not.toContain(id);
    await tenant.delete('/api/picks').expect(200);
    expect(await ctx.db.wish.count({ where: { userId: tenant.user.id } })).toBe(0);
  });
});
