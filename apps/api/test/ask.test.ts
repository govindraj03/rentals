import Anthropic from '@anthropic-ai/sdk';
import request from 'supertest';
import { AskService } from '../src/ask/ask';
import { cleaned } from '../src/ask/wish';
import { readWords } from '../src/ask/words';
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
])('without AI, "%s" is read', (words, wish) => expect(cleaned(readWords(words))).toEqual(wish));

test('only values the search page accepts are kept', () => {
  expect(cleaned({ city: 'Atlantis', max: '-5', gender: 'WOMEN', food: 'x', extra: 'y', has: null, by: '2020-01-01', min: '1' })).toEqual({ gender: 'WOMEN', min: '1' });
  expect(cleaned({ locality: 'Baner' })).toEqual({ city: 'Pune', locality: 'Baner' });
  expect(cleaned({ city: 'Delhi', locality: 'Baner', min: '9000', max: '5000' })).toEqual({ city: 'Delhi', max: '5000' });
});

describe('with the site running', () => {
  let ctx: Ctx, service: AskService, owner: Person, tenant: Person, id: string;
  beforeAll(async () => {
    ctx = await startApp(); service = ctx.app.get(AskService);
    owner = await ctx.as('OWNER'); tenant = await ctx.as('TENANT');
    id = await live(owner, await ctx.as('ADMIN'), { city: 'Kochi', locality: 'Kakkanad', pinCode: '682030' });
  });
  afterEach(() => { service.client = null; service.dailyLimit = 200; });
  afterAll(() => ctx.app.close());
  const ask = (text: string) => request(ctx.http).post('/api/ask').send({ text });

  const none = { city: null, locality: null, max: null, min: null, sharing: null, gender: null, food: null, ac: false, available: false, kind: null, furnishing: null, has: [], by: null, q: null, missed: [] };
  /** The real AI library, with made-up answers in place of the paid service. */
  function fakeAi(answer: object | Error | string, stop = 'end_turn') {
    const sent: string[] = [];
    service.client = new Anthropic({ apiKey: 'test-key', fetch: (async (_url: string, init: RequestInit) => {
      sent.push(init.body as string);
      if (answer instanceof Error) throw answer;
      const text = typeof answer === 'string' ? answer : JSON.stringify({ ...none, ...answer });
      return new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'test', stop_reason: stop, stop_sequence: null, content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch });
    return sent;
  }

  test('with no key nothing is sent, and the answer says it was not AI', async () => {
    expect(service.client).toBeNull();
    expect((await request(ctx.http).get('/api/ask')).body).toEqual({ ai: false });
    expect((await ask('single room in Kochi').expect(200)).body).toEqual({ filters: { city: 'Kochi', sharing: '1' }, missed: [], by: 'WORDS' });
    await ask('hi').expect(400);
    await ask('hello there').expect(400);
    await ask('x'.repeat(301)).expect(400);
  });

  test('AI sets checked filters, says what it could not filter, and never gets phone numbers or emails', async () => {
    const sent = fakeAi({ city: 'Kochi', locality: 'Nowhere', max: 9500.4, sharing: '2', has: ['Wi-Fi', 'Lift'], ac: true, missed: ['a balcony'] });
    expect((await request(ctx.http).get('/api/ask')).body).toEqual({ ai: true });
    const { body } = await ask('kochi il 2 sharing, balcony, call 98765 43210 or me@example.test').expect(200);
    expect(body).toEqual({ filters: { city: 'Kochi', max: '9500', sharing: '2', has: 'Wi-Fi,Lift', ac: '1' }, missed: ['a balcony'], by: 'AI' });
    expect(sent[0]).toContain('balcony');
    expect(sent[0]).not.toMatch(/43210|example\.test/);
    await ask('Kochi il 2 sharing, balcony, call 98765 43210 or me@example.test').expect(200);
    expect(sent).toHaveLength(1); // The same words again cost nothing.
  });

  test.each([['is unreachable', new Error('down'), 'end_turn'], ['refuses', {}, 'refusal'], ['is cut short', '{"city":', 'max_tokens'], ['makes something up', '{"city":"Atlantis"}', 'end_turn']])('the search still works when AI %s', async (_name, answer, stop) => {
    const quiet = jest.spyOn(console, 'warn').mockImplementation(() => {});
    fakeAi(answer, stop);
    expect((await ask(`Kochi under 9000 when it ${_name}`).expect(200)).body).toMatchObject({ filters: { city: 'Kochi', max: '9000' }, by: 'WORDS' });
    expect(quiet.mock.calls.join()).not.toContain('Kochi');
    quiet.mockRestore();
  });

  test('AI stops at the daily limit, and searches carry on without it', async () => {
    const sent = fakeAi({ city: 'Kochi' });
    service.dailyLimit = 0;
    expect((await ask('Kochi, past the limit').expect(200)).body.by).toBe('WORDS');
    expect(sent).toHaveLength(0);
  });

  test('picks are private to the tenant, give true reasons, and can be deleted', async () => {
    await request(ctx.http).get('/api/picks').expect(401);
    await owner.get('/api/picks').expect(403);
    expect((await tenant.get('/api/picks').expect(200)).body).toEqual({ wish: null, picks: [] });
    const { body } = await tenant.put('/api/picks').send({ text: 'two sharing in Kochi under 9,000 with wifi and gym' }).expect(200);
    expect(body.wish).toMatchObject({ by: 'WORDS', filters: { city: 'Kochi', sharing: '2', max: '9000', has: 'Wi-Fi,Gym corner' } });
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
