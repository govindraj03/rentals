import request from 'supertest';
import { type Ctx, startApp } from './app';
import type { Person } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await startApp(); });
beforeEach(async () => { await ctx.db.hubEvent.deleteMany(); await ctx.db.hubProfile.deleteMany(); });
afterAll(() => ctx.app.close());

const form = { adult: true, share: true, person: 'WOMAN', sameOnly: false, city: 'Pune', area: 'Baner', workArea: null, company: 'Infosys', college: null, homeState: null };
const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const event = { kind: 'PARTY', title: 'Rooftop evening', about: 'Music and snacks for everyone.', city: 'Pune', area: 'Baner', place: 'Flat 12, Secret Towers', startsAt: soon(48), spots: 1, sameOnly: false };
const join = async (name: string, extra: object = {}) => {
  const p = await ctx.as('TENANT', name);
  const { body } = await p.put('/api/hub/me').send({ ...form, ...extra }).expect(200);
  return Object.assign(p, { card: body.me.id as string });
};
const look = async (who: Person, q = '') => (await who.get(`/api/hub/people${q}`).expect(200)).body;
const names = async (who: Person) => (await look(who)).people.map((p: { name: string }) => p.name).sort();
const answer = (who: Person, id: string, yes: boolean) => who.post(`/api/hub/people/${id}/answer`).send({ yes });
const events = async (who: Person) => (await who.get('/api/hub/events').expect(200)).body;
const host = async (who: Person, extra: object = {}) => (await who.post('/api/hub/events').send({ ...event, ...extra }).expect(201)).body.id as string;
const mails = (to: string) => ctx.mailer.outbox.filter((m) => m.to === to).map((m) => m.subject);

describe('permission', () => {
  test('it works only for tenants who agreed to share their area and their work or college', async () => {
    await join('Asha One');
    const p = await ctx.as('TENANT', 'New Person');
    for (const bad of [{ share: false }, { adult: false }, { area: '' }, { area: 'Hebbal' }, { company: null }, { company: ' ' }, { homeState: 'Atlantis' }, { workArea: 'Hebbal' }, { company: 'Call 98765 43210' }, { latitude: 18.5 }]) {
      await p.put('/api/hub/me').send({ ...form, ...bad }).expect(400);
    }
    for (const path of ['people', 'events']) await p.get(`/api/hub/${path}`).expect(409);
    await p.post('/api/hub/events').send(event).expect(409);
    await p.put('/api/hub/me').send({ ...form, company: null, college: 'COEP' }).expect(200);
    for (const role of ['OWNER', 'ADMIN'] as const) await (await ctx.as(role)).get('/api/hub/people').expect(403);
    await request(ctx.http).get('/api/hub/people').expect(401);
    await request(ctx.http).get('/api/hub/events').expect(401);
  });

  test('hiding stops it both ways, and leaving deletes what was shared', async () => {
    const a = await join('Asha One'), b = await join('Bela Two');
    expect(await names(a)).toEqual(['Bela']);
    await b.put('/api/hub/me/on').send({ on: false }).expect(200);
    expect(await names(a)).toEqual([]);
    await b.get('/api/hub/people').expect(409);
    await b.put('/api/hub/me/on').send({ on: true }).expect(200);
    const id = await host(b);
    await b.put('/api/hub/me/on').send({ on: false }).expect(409);
    await a.post(`/api/hub/events/${id}/ask`).expect(200);
    await b.delete('/api/hub/me').expect(200);
    expect(await ctx.db.hubProfile.count({ where: { userId: b.user.id } })).toBe(0);
    expect(await names(a)).toEqual([]);
    expect(await events(a)).toEqual([]);
    expect(mails(a.user.email)).toContain('Rooftop evening is cancelled');
  });
});

describe('people', () => {
  test('only people with something in common are shown, best first, and the map counts exactly them', async () => {
    const a = await join('Asha One', { homeState: 'Kerala', workArea: 'Kharadi' });
    await join('Bela Two', { company: 'infosys ', area: 'Wakad', homeState: 'Kerala', workArea: 'Kharadi' });
    await join('Chitra Three', { area: 'Wakad' });
    await join('Divya Four', { company: 'Other Firm' });
    await join('Esha Five', { city: 'Kochi', area: 'Kaloor' });
    const seen = await look(a);
    expect(seen.people.map((p: { name: string }) => p.name)).toEqual(['Bela', 'Chitra']);
    expect(seen.people[0]).toMatchObject({ area: 'Wakad', same: ['company', 'homeState'], reasons: ['Works at infosys too', 'From Kerala too', 'Also works in Kharadi'], state: 'none' });
    expect(seen.areas).toEqual([{ area: 'Wakad', people: 2, friends: 0 }]);
    expect(seen.live).toEqual([{ tie: 'company', name: 'Infosys', areas: [{ area: 'Wakad', count: 2 }] }, { tie: 'homeState', name: 'Kerala', areas: [{ area: 'Wakad', count: 1 }] }]);
    expect((await look(a, '?city=Kochi')).people.map((p: { name: string }) => p.name)).toEqual(['Esha']);
  });

  test('others never get contact details, full names or details the viewer doesn’t share', async () => {
    const a = await join('Asha Surname', { college: 'COEP', homeState: 'Kerala' }), b = await join('Bela Two');
    const raw = JSON.stringify(await look(b));
    expect(raw).toContain('Asha');
    for (const secret of ['Surname', 'COEP', 'Kerala', a.user.email, a.user.phone, a.user.id]) expect(raw).not.toContain(secret);
  });

  test('"only the same" and suspended people are never shown', async () => {
    const a = await join('Asha One', { sameOnly: true }), m = await join('Manu Two', { person: 'MAN' }), b = await join('Bela Three');
    expect([await names(a), await names(m)]).toEqual([['Bela'], ['Bela']]);
    await answer(m, a.card, true).expect(404);
    await (await ctx.as('ADMIN')).post(`/api/admin/users/${b.user.id}/suspend`).send({ reason: 'Being rude to people' }).expect(200);
    expect([await names(a), await names(m)]).toEqual([[], []]);
  });

  test('two yeses make friends and open one chat; a stranger with nothing in common can’t be asked', async () => {
    const a = await join('Asha One'), b = await join('Bela Two'), d = await join('Divya Four', { company: 'Other Firm' });
    await answer(a, d.card, true).expect(404);
    expect((await answer(a, b.card, true).expect(200)).body).toEqual({ state: 'asked', chatId: null });
    expect((await answer(a, b.card, true).expect(200)).body.state).toBe('asked');
    expect((await look(b)).people[0].state).toBe('asksMe');
    const { chatId } = (await answer(b, a.card, true).expect(200)).body;
    await a.post(`/api/chats/${chatId}/messages`).send({ text: 'Hello!' }).expect(201);
    // A friend still shows after changing jobs, on the area they move to.
    await b.put('/api/hub/me').send({ ...form, company: 'New Firm' }).expect(200);
    await b.put('/api/hub/me/area').send({ city: 'Pune', area: 'Kothrud' }).expect(200);
    expect(await look(a)).toMatchObject({ areas: [{ area: 'Kothrud', people: 1, friends: 1 }], people: [{ state: 'friend' }] });
  });

  test('a no is for good, here and among roommates, and ends the chat and any shared event', async () => {
    const a = await join('Asha One'), b = await join('Zubina Two');
    // Her name is used nowhere else, as other tests leave people looking in the same city.
    const mate = { adult: true, person: 'WOMAN', sameOnly: false, city: 'Pune', areas: ['Baner'], budgetPaise: 1000000, moveBy: null, veg: true, smokes: false, hours: 'EARLY', about: '', company: null, college: null, hometown: null };
    for (const p of [a, b]) await p.put('/api/roommates/me').send(mate).expect(200);
    const roommates = async () => (await a.get('/api/roommates').expect(200)).body.people.map((p: { name: string }) => p.name);
    expect(await roommates()).toContain('Zubina');
    await answer(a, b.card, true); const { chatId } = (await answer(b, a.card, true).expect(200)).body;
    const id = await host(a);
    await b.post(`/api/hub/events/${id}/ask`).expect(200);
    await answer(a, b.card, false).expect(200);
    expect([await names(a), await names(b), await events(b)]).toEqual([[], [], []]);
    expect((await events(a))[0].guests).toEqual([]);
    await b.post(`/api/chats/${chatId}/messages`).send({ text: 'Hello?' }).expect(409);
    await answer(b, a.card, true).expect(404);
    await b.post(`/api/hub/events/${id}/ask`).expect(404);
    expect(await roommates()).not.toContain('Zubina');
  });
});

describe('events', () => {
  test('the exact place and the guests stay private until the host says yes', async () => {
    const a = await join('Asha One'), b = await join('Bela Two'), c = await join('Chitra Three', { company: 'Other Firm' });
    const id = await host(a);
    for (const p of [b, c]) {
      const [e] = await events(p);
      expect(e).toMatchObject({ title: 'Rooftop evening', host: 'Asha', place: null, guests: null, going: 0 });
      await p.post(`/api/hub/events/${id}/ask`).expect(200);
      expect((await events(p))[0]).toMatchObject({ state: 'ASKED', place: null });
    }
    const [mine] = await events(a), guest = (name: string) => mine.guests.find((g: { name: string }) => g.name === name).id;
    await b.post(`/api/hub/guests/${guest('Bela')}/answer`).send({ yes: true }).expect(404); // Guests can't let themselves in.
    // One place, two people at the same moment.
    const both = await Promise.all(['Bela', 'Chitra'].map((n) => a.post(`/api/hub/guests/${guest(n)}/answer`).send({ yes: true })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const seen = [(await events(b))[0], (await events(c))[0]];
    expect(seen.map((e) => e.place).sort()).toEqual(['Flat 12, Secret Towers', null]);
    for (const e of seen) expect(e.guests).toBeNull();
    // Taking a place back hides the address again, and they can't ask twice.
    const winner = seen[0].place ? b : c, name = seen[0].place ? 'Bela' : 'Chitra';
    await a.post(`/api/hub/guests/${guest(name)}/answer`).send({ yes: false }).expect(200);
    await winner.delete(`/api/hub/events/${id}/ask`).expect(200);
    await winner.post(`/api/hub/events/${id}/ask`).expect(200);
    expect((await events(winner))[0]).toMatchObject({ state: 'NO', place: null });
  });

  test('only sensible events can be posted, three at a time, and only the host can cancel', async () => {
    const a = await join('Asha One'), b = await join('Bela Two');
    for (const bad of [{ startsAt: soon(0) }, { startsAt: soon(24 * 61) }, { startsAt: '' }, { spots: 0 }, { spots: 51 }, { area: 'Hebbal' }, { about: 'Pay me on 98765 43210 to come' }, { kind: 'RAVE' }]) await a.post('/api/hub/events').send({ ...event, ...bad }).expect(400);
    const id = await host(a); await host(a); await host(a);
    await a.post('/api/hub/events').send(event).expect(409);
    await b.delete(`/api/hub/events/${id}`).expect(404);
    await a.delete(`/api/hub/events/${id}`).expect(200);
    expect(await events(b)).toHaveLength(2);
    await b.post(`/api/hub/events/${id}/ask`).expect(404);
  });

  test('an event for women is seen only by women', async () => {
    const a = await join('Asha One'), b = await join('Bela Two'), m = await join('Manu Three', { person: 'MAN' });
    const id = await host(a, { sameOnly: true });
    expect((await events(b))[0].only).toBe('WOMAN');
    expect(await events(m)).toEqual([]);
    await m.post(`/api/hub/events/${id}/ask`).expect(404);
    await m.post('/api/reports').send({ kind: 'EVENT', targetId: id, reason: 'I should not see this' }).expect(404);
  });

  test('a reported event can be removed by an admin, and suspending the host ends their events', async () => {
    const a = await join('Asha One'), b = await join('Bela Two'), admin = await ctx.as('ADMIN');
    const id = await host(a), other = await host(a);
    for (const e of [id, other]) await b.post(`/api/hub/events/${e}/ask`).expect(200);
    await b.post('/api/reports').send({ kind: 'EVENT', targetId: id, reason: 'This looks unsafe to me' }).expect(201);
    await b.post('/api/reports').send({ kind: 'PERSON', targetId: a.card, reason: 'This person is not real' }).expect(201);
    const { body } = await admin.get('/api/admin/reports').expect(200);
    expect(body.find((r: { kind: string; event?: { id: string } }) => r.event?.id === id).event).toMatchObject({ title: 'Rooftop evening', place: event.place, host: { email: a.user.email } });
    expect(body.find((r: { person?: { user: { email: string } } }) => r.person?.user.email === a.user.email)).toBeTruthy();
    await b.post(`/api/admin/events/${id}/remove`).expect(403);
    await admin.post(`/api/admin/events/${id}/remove`).expect(200);
    expect((await events(b)).map((e: { id: string }) => e.id)).toEqual([other]);
    await admin.post(`/api/admin/users/${a.user.id}/suspend`).send({ reason: 'Unsafe events posted' }).expect(200);
    expect(await events(b)).toEqual([]);
    expect(mails(b.user.email).filter((s) => s === 'Rooftop evening is cancelled')).toHaveLength(2);
  });
});
