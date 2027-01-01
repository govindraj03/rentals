import request from 'supertest';
import { suggest, type Studied } from '../src/agents/suggester';
import { type Ctx, startApp } from './app';
import { at11, live } from './helpers';

const home = (id: string, extra: Partial<Studied> = {}, price = 10000, sharing = 2): Studied => ({
  id, city: 'Pune', locality: 'Baner', kind: 'PG', furnishing: 'FULL', genderType: 'COLIVING', food: 'VEG', amenities: ['Wi-Fi'], all: `${id} baner pune`, interest: 0,
  rooms: [{ sharing, ac: false, allInPaise: price * 100, availableBeds: 1, freeOn: [] }], ...extra,
});
const labels = (homes: Studied[], f: Parameters<typeof suggest>[1], liked: Studied[] = []) => suggest(homes, f, liked).map((s) => `${s.label}: ${s.why}`);

test('few results: it says what to give up, and what that brings', () => {
  const homes = [home('a', {}, 9000), home('b', {}, 10700), home('c', {}, 12000), home('d', { locality: 'Wakad' }, 9000)];
  expect(suggest(homes, { city: 'Pune', locality: 'Baner', max: 10000 })).toEqual([
    { label: 'Up to ₹11,000', set: { max: '11000' }, homes: 2, why: '2 homes, not 1' }, { label: 'Anywhere in Pune', set: { locality: '' }, homes: 2, why: '2 homes, not 1' },
  ]);
  expect(labels(homes, { has: ['Wi-Fi', 'Lift'] })).toEqual(['Without Lift: 4 homes']);
  // Neither change is enough alone.
  expect(suggest(homes, { has: ['Lift'], sharing: 4 })[0]).toMatchObject({ set: { has: '', sharing: '' }, homes: 4 });
});

test('it never suggests giving up who can stay', () => {
  const homes = [home('a'), home('b', { genderType: 'MEN' }), home('c')];
  expect(suggest(homes, { gender: 'WOMEN' })).toEqual([]);
  for (const s of suggest(homes, { gender: 'WOMEN', max: 5000 })) expect(s.set).not.toHaveProperty('gender');
});

test('many results: it suggests what splits them, from what people are interested in', () => {
  const homes = [...Array(4)].flatMap((_, i) => [home(`a${i}`, { amenities: ['Wi-Fi', 'Lift'], interest: 9 }), home(`b${i}`, { amenities: ['Wi-Fi', 'Fridge'] })]);
  expect(labels(homes, {})).toEqual(['Lift: 4 homes']); // Everyone has Wi-Fi, so it helps nobody choose, and people prefer the ones with a lift.
  expect(suggest([], {})).toEqual([]);
});

test('a tenant’s own saved homes come first, and need more than one home to say anything', () => {
  const homes = [...Array(4)].flatMap((_, i) => [home(`a${i}`, { amenities: ['Lift'], interest: 9 }), home(`b${i}`, { food: 'NONE', amenities: ['Fridge'] })]);
  const mine = homes.filter((h) => h.food === 'NONE');
  expect(labels(homes, {}, mine.slice(0, 2))[0]).toContain('like ones you saved or visited');
  expect(labels(homes, {}, mine.slice(0, 1)).join()).not.toContain('like ones');
});

describe('on the site', () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await startApp(); });
  afterAll(() => ctx.app.close());

  test('each suggestion brings exactly the homes it promises, and reveals nobody', async () => {
    const owner = await ctx.as('OWNER'), admin = await ctx.as('ADMIN'), tenant = await ctx.as('TENANT', 'Secret Person');
    const spots = [['Edappally', 'VEG'], ['Edappally', 'NONE'], ['Aluva', 'NONE'], ['Aluva', 'NONE'], ['Kaloor', 'NONE']] as const;
    const ids: string[] = [];
    for (const [locality] of spots) ids.push(await live(owner, admin, { city: 'Kochi', locality, pinCode: '682024', amenities: locality === 'Aluva' ? ['Lift'] : ['Wi-Fi'] }));
    await tenant.put(`/api/saved/${ids[2]}`).expect(200); await tenant.put(`/api/saved/${ids[3]}`).expect(200);
    const { rooms: [room] } = (await owner.get(`/api/owner/properties/${ids[2]}`)).body;
    await tenant.post('/api/visits').send({ propertyId: ids[2], roomTypeId: room.id, startsAt: at11(2) }).expect(201);
    let checked = 0;
    for (const q of ['city=Kochi', 'city=Kochi&locality=Kaloor', 'city=Kochi&max=5000', 'city=Kochi&has=Gym%20corner&sharing=4', '']) {
      for (const who of [request(ctx.http), tenant]) {
        const { body } = await who.get(`/api/suggest?${q}`).expect(200);
        expect(JSON.stringify(body)).not.toMatch(/Secret|example\.test/);
        for (const s of body) {
          const p = new URLSearchParams(q);
          for (const [k, v] of Object.entries(s.set as Record<string, string>)) if (v) p.set(k, v); else p.delete(k);
          expect((await request(ctx.http).get(`/api/properties?${p}`).expect(200)).body).toHaveLength(s.homes);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(8);
    const mine = (await tenant.get('/api/suggest?city=Kochi')).body;
    expect(mine[0].why).toContain('like ones you saved or visited');
    expect(JSON.stringify((await request(ctx.http).get('/api/suggest?city=Kochi')).body)).not.toContain('you saved');
    await request(ctx.http).get('/api/suggest?city=Atlantis').expect(400);
  });
});
