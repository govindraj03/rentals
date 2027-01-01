import request from 'supertest';
import { today } from '../src/common/validate';
import { type Ctx, startApp } from './app';
import { at11, live, type Person } from './helpers';

let ctx: Ctx, owner: Person, tenant: Person, admin: Person;
beforeAll(async () => { ctx = await startApp(); admin = await ctx.as('ADMIN'); });
// A new owner each time, because one owner can list 20 homes at most.
beforeEach(async () => { [tenant, owner] = [await ctx.as('TENANT'), await ctx.as('OWNER')]; });
afterAll(() => ctx.app.close());

const roomOf = async (id: string) => (await owner.get(`/api/owner/properties/${id}`)).body.rooms[0];
const ask = async (who: Person, id: string, extra = {}) => who.post('/api/visits').send({ propertyId: id, roomTypeId: (await roomOf(id)).id, startsAt: at11(2), ...extra });
/** A confirmed visit whose time has passed. */
async function visited(id: string, who = tenant) {
  const { body } = await ask(who, id);
  await owner.post(`/api/visits/${body.id}/confirm`).expect(200);
  await ctx.db.visit.update({ where: { id: body.id }, data: { startsAt: new Date(Date.now() - 86_400_000) } });
  return body.id as string;
}
const moveIn = async (who: Person, visit: string, id: string, extra = {}) => who.put(`/api/visits/${visit}/move-in`).send({ roomTypeId: (await roomOf(id)).id, date: today(), ...extra });
const stars = { cleanliness: 4, food: null, safety: 5, owner: 4, value: 3, facilities: 4, maintenance: 3, location: 5, deposit: null, text: 'Clean rooms and a helpful caretaker.' };

test('phone numbers are shared only after the owner confirms', async () => {
  const id = await live(owner, admin);
  const { body: v } = await ask(tenant, id);
  for (const p of [tenant, owner]) {
    const res = await p.get('/api/visits');
    expect(res.text).not.toContain(tenant.user.phone);
    expect(res.text).not.toContain(owner.user.phone);
  }
  expect(ctx.mailer.outbox[0]).toMatchObject({ to: owner.user.email, subject: expect.stringContaining('Visit request') });
  await owner.post(`/api/visits/${v.id}/confirm`).expect(200);
  expect(ctx.mailer.outbox[0].to).toBe(tenant.user.email);
  expect((await tenant.get('/api/visits')).body[0].with.phone).toBe(owner.user.phone);
  expect((await owner.get('/api/visits')).body.find((x: { id: string }) => x.id === v.id).with.phone).toBe(tenant.user.phone);
  for (const m of ctx.mailer.outbox) expect(JSON.stringify(m)).not.toContain(owner.user.phone);
  await tenant.post(`/api/visits/${v.id}/cancel`).expect(200);
  expect((await tenant.get('/api/visits')).body[0].with.phone).toBeNull();
});

test('either side can cancel, only the owner answers, and answers can’t be repeated', async () => {
  const id = await live(owner, admin);
  const a = (await ask(tenant, id)).body.id;
  await tenant.post(`/api/visits/${a}/confirm`).expect(403);
  await owner.post(`/api/visits/${a}/decline`).expect(200);
  await owner.post(`/api/visits/${a}/confirm`).expect(409);
  const b = (await ask(tenant, id)).body.id;
  await owner.post(`/api/visits/${b}/confirm`).expect(200);
  await owner.post(`/api/visits/${b}/complete`).expect(409); // It hasn't happened yet.
  await owner.post(`/api/visits/${b}/cancel`).expect(200);
});

test('nobody else can see or change a visit', async () => {
  const id = await live(owner, admin);
  const { body: v } = await ask(tenant, id);
  const [t2, o2] = [await ctx.as('TENANT'), await ctx.as('OWNER')];
  for (const p of [t2, o2]) {
    await p.post(`/api/visits/${v.id}/cancel`).expect(404);
    expect((await moveIn(p, v.id, id)).status).toBe(404);
    expect((await p.get('/api/visits')).body).toEqual([]);
  }
  await o2.post(`/api/visits/${v.id}/confirm`).expect(404);
  await t2.put(`/api/visits/${v.id}/review`).send(stars).expect(404);
  await request(ctx.http).get('/api/visits').expect(401);
  await admin.get('/api/visits').expect(403);
});

test('times must be sensible, and hidden or full homes can’t be booked', async () => {
  const id = await live(owner, admin);
  for (const startsAt of [at11(-1), at11(40), new Date(`${today(2)}T22:00:00+05:30`).toISOString(), 'soon']) expect((await ask(tenant, id, { startsAt })).status).toBe(400);
  const elsewhere = (await roomOf(await live(owner, admin))).id;
  expect((await ask(tenant, id, { roomTypeId: elsewhere })).status).toBe(404);
  await ctx.db.roomType.updateMany({ where: { propertyId: id }, data: { availableBeds: 0 } });
  expect((await ask(tenant, id)).status).toBe(409);
  await ctx.db.property.update({ where: { id }, data: { status: 'SUBMITTED' } });
  expect((await ask(tenant, id)).status).toBe(404);
});

test('a tenant can have five open visits, even when asking all at once', async () => {
  const ids = [];
  for (let i = 0; i < 7; i++) ids.push(await live(owner, admin));
  const codes = (await Promise.all(ids.map((id) => ask(tenant, id)))).map((r) => r.status).sort();
  expect(codes).toEqual([201, 201, 201, 201, 201, 409, 409]);
  await tenant.post(`/api/visits/${(await tenant.get('/api/visits')).body[0].id}/cancel`).expect(200);
  expect(await ctx.db.visit.count({ where: { tenantId: tenant.user.id, status: 'REQUESTED' } })).toBe(4);
});

test('one bed is taken only when both sides confirm the same move-in, and only once', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  const free = async () => (await roomOf(id)).availableBeds;
  expect(await free()).toBe(2);
  expect((await moveIn(tenant, visit, id, { date: today(1) })).status).toBe(400);
  expect((await moveIn(tenant, visit, id)).status).toBe(200);
  expect((await moveIn(tenant, visit, id)).status).toBe(200); // Confirming twice yourself isn't enough.
  expect(await free()).toBe(2);
  // A different date replaces the first answer, so the tenant must agree again.
  expect((await moveIn(owner, visit, id, { date: today(-1) })).body.moveIn).toMatchObject({ tenant: false, owner: true });
  expect(await free()).toBe(2);
  const both = await Promise.all([moveIn(tenant, visit, id, { date: today(-1) }), moveIn(tenant, visit, id, { date: today(-1) })]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await free()).toBe(1);
  expect((await moveIn(owner, visit, id)).status).toBe(409);
});

test('a move-in can’t push the free beds below zero', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  await ctx.db.roomType.updateMany({ where: { propertyId: id }, data: { availableBeds: 0 } });
  await moveIn(tenant, visit, id);
  expect((await moveIn(owner, visit, id)).status).toBe(409);
  expect((await roomOf(id)).availableBeds).toBe(0);
  expect((await tenant.get('/api/visits')).body[0].moveIn).toMatchObject({ tenant: true, owner: false });
});

test('a move-out frees the bed at once, exactly once, and only for the two people involved', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  const free = async () => (await request(ctx.http).get(`/api/properties/${id}`)).body.rooms[0].availableBeds;
  const out = (who: Person) => who.put(`/api/visits/${visit}/move-out`);
  await moveIn(tenant, visit, id);
  await out(tenant).expect(409); // The owner hasn't confirmed the move-in yet.
  await moveIn(owner, visit, id);
  expect(await free()).toBe(1);
  await out(await ctx.as('TENANT')).expect(404);
  await out(await ctx.as('OWNER')).expect(404);
  const both = await Promise.all([out(tenant), out(owner)]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await free()).toBe(2);
  expect(ctx.mailer.outbox[0].subject).toBe('A move-out was recorded');
  await tenant.put(`/api/visits/${visit}/review`).send(stars).expect(200); // Someone who left can still review.
});

test('notice shows the bed from a date, without counting it as free before then', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  const shown = async () => (await request(ctx.http).get(`/api/properties/${id}`)).body.rooms[0];
  const leave = (who: Person, date: string | null) => who.put(`/api/visits/${visit}/leaving`).send({ date });
  await leave(tenant, today(20)).expect(409); // Nobody lives there yet.
  await moveIn(tenant, visit, id); await moveIn(owner, visit, id);
  await leave(tenant, today(-1)).expect(400);
  await leave(await ctx.as('TENANT'), today(20)).expect(404);
  expect((await leave(tenant, today(20)).expect(200)).body.moveIn.leavingOn).toContain(today(20));
  await leave(owner, today(25)).expect(200); // A new date replaces the old one.
  expect(await shown()).toMatchObject({ availableBeds: 1, freeOn: [today(25)] });
  const opening = (await roomOf(id)).openings[0];
  await owner.delete(`/api/owner/properties/${id}/openings/${opening.id}`).expect(409); // It belongs to the tenant's notice.
  await leave(tenant, null).expect(200);
  expect(await shown()).toMatchObject({ availableBeds: 1, freeOn: [] });
  await leave(tenant, today(20)).expect(200);
  await tenant.put(`/api/visits/${visit}/move-out`).expect(200);
  expect(await shown()).toMatchObject({ availableBeds: 2, freeOn: [] });
  await leave(tenant, today(20)).expect(409);
});

test('a full home can be visited when a bed is expected, and owners manage those dates', async () => {
  const id = await live(owner, admin);
  const { id: roomId } = await roomOf(id);
  const base = `/api/owner/properties/${id}`;
  await owner.post(`${base}/rooms/${roomId}/beds`).send({ change: -1 }).expect(200); await owner.post(`${base}/rooms/${roomId}/beds`).send({ change: -1 }).expect(200);
  expect((await ask(tenant, id)).status).toBe(409);
  const add = (who: Person, freeOn: string) => who.post(`${base}/rooms/${roomId}/openings`).send({ freeOn });
  await add(owner, today()).expect(400);
  await add(await ctx.as('OWNER'), today(10)).expect(404);
  for (let i = 0; i < 4; i++) await add(owner, today(10 + i)).expect(201);
  await add(owner, today(30)).expect(409); // Only four beds are taken.
  const has = async (q: string) => (await request(ctx.http).get(`/api/properties?${q}`).expect(200)).body.some((p: { id: string }) => p.id === id);
  expect([await has(`by=${today(9)}`), await has(`by=${today(10)}`), await has('available=1')]).toEqual([false, true, false]);
  expect((await ask(tenant, id)).status).toBe(201);
  const [first, second] = (await roomOf(id)).openings;
  await owner.post(`${base}/openings/${first.id}/vacated`).expect(200);
  await owner.post(`${base}/openings/${first.id}/vacated`).expect(404);
  await owner.delete(`${base}/openings/${second.id}`).expect(200);
  expect(await roomOf(id)).toMatchObject({ availableBeds: 1, openings: [{}, {}] });
  // A date that has passed isn't shown to visitors until the owner confirms it.
  await ctx.db.opening.updateMany({ where: { roomTypeId: roomId }, data: { freeOn: new Date(Date.now() - 3 * 86_400_000) } });
  expect((await request(ctx.http).get(`/api/properties/${id}`)).body.rooms[0].freeOn).toEqual([]);
});

test('reviews and homes can be reported once, and only an admin reads the reports', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  await moveIn(tenant, visit, id); await moveIn(owner, visit, id);
  await tenant.put(`/api/visits/${visit}/review`).send({ ...stars, deposit: 6 }).expect(400);
  await tenant.put(`/api/visits/${visit}/review`).send(stars).expect(200);
  const { reviews: [review] } = (await request(ctx.http).get(`/api/properties/${id}`)).body;
  expect(review).toMatchObject({ facilities: 4, maintenance: 3, location: 5, deposit: null });
  const report = (who: Person, body: object) => who.post('/api/reports').send({ kind: 'REVIEW', targetId: review.id, reason: 'This is not about our house.', ...body });
  await report(owner, {}).expect(201);
  await report(owner, {}).expect(409);
  await report(owner, { reason: 'bad' }).expect(400);
  await report(tenant, { kind: 'HOME', targetId: id }).expect(201);
  await report(tenant, { kind: 'HOME', targetId: 'nothing' }).expect(404);
  await request(ctx.http).post('/api/reports').send({ kind: 'HOME', targetId: id, reason: 'This is not a real house.' }).expect(401);
  await owner.get('/api/admin/reports').expect(403);
  const mine = (await admin.get('/api/admin/reports').expect(200)).body.filter((r: { review?: { id: string }; home?: { id: string } }) => r.review?.id === review.id || r.home?.id === id);
  expect(mine).toHaveLength(2);
  await admin.post(`/api/admin/reports/${mine[0].id}/close`).expect(200);
  await admin.post(`/api/admin/reports/${mine[0].id}/close`).expect(404);
});

test('a move-out can’t push the free beds above the total', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  await moveIn(tenant, visit, id); await moveIn(owner, visit, id);
  await ctx.db.roomType.updateMany({ where: { propertyId: id }, data: { availableBeds: 4 } });
  await owner.put(`/api/visits/${visit}/move-out`).expect(200);
  expect((await roomOf(id)).availableBeds).toBe(4);
});

test('an owner marks beds filled or vacated one at a time, within the total, and the home stays live', async () => {
  const id = await live(owner, admin);
  const room = await roomOf(id);
  const beds = (who: Person, change: number) => who.post(`/api/owner/properties/${id}/rooms/${room.id}/beds`).send({ change });
  const shown = async () => (await request(ctx.http).get(`/api/properties/${id}`).expect(200)).body.rooms[0].availableBeds;
  const taps = await Promise.all([beds(owner, -1), beds(owner, -1), beds(owner, -1)]); // Two are free, so the third is refused.
  expect(taps.map((r) => r.status).sort()).toEqual([200, 200, 409]);
  expect(await shown()).toBe(0);
  for (let i = 0; i < 4; i++) await beds(owner, 1).expect(200);
  await beds(owner, 1).expect(409);
  expect(await shown()).toBe(4);
  await beds(owner, 3).expect(400);
  await beds(await ctx.as('OWNER'), -1).expect(404);
  await beds(tenant, -1).expect(403);
});

test('saving an old form doesn’t undo a bed that was filled meanwhile', async () => {
  const id = await live(owner, admin);
  const { id: roomId, sharing, ac, attachedBathroom, rentPaise, depositPaise, totalBeds, availableBeds } = await roomOf(id);
  const form = { id: roomId, sharing, ac, attachedBathroom, rentPaise, depositPaise, totalBeds, availableBeds, seenBeds: availableBeds };
  await owner.post(`/api/owner/properties/${id}/rooms/${roomId}/beds`).send({ change: -1 }).expect(200);
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...form, depositPaise: 500000 }] }).expect(200);
  expect(await roomOf(id)).toMatchObject({ availableBeds: 1, depositPaise: 500000 });
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...form, availableBeds: 3 }] }).expect(200);
  expect((await roomOf(id)).availableBeds).toBe(3);
});

test('open pages hear about a change, without being told what it was', async () => {
  const id = await live(owner, admin);
  const room = await roomOf(id);
  await ctx.app.listen(0, '127.0.0.1');
  const stop = new AbortController();
  const res = await fetch(`${await ctx.app.getUrl()}/api/live`, { signal: stop.signal });
  expect(res.headers.get('content-type')).toContain('text/event-stream');
  const reader = res.body!.getReader();
  await owner.post(`/api/owner/properties/${id}/rooms/${room.id}/beds`).send({ change: -1 }).expect(200);
  let heard = '';
  while (!heard.includes('data: 1')) heard += new TextDecoder().decode((await reader.read()).value);
  expect(heard).toContain('event: change');
  expect(heard).not.toContain(id);
  stop.abort();
  // One visitor can't use up every place.
  const many = await Promise.all(Array.from({ length: 45 }, () => { const c = new AbortController(); return ctx.app.getUrl().then((u) => fetch(`${u}/api/live`, { signal: c.signal })).then((r) => ({ status: r.status, c })); }));
  expect(many.some((m) => m.status === 503)).toBe(true);
  expect(many.filter((m) => m.status === 200).length).toBeGreaterThanOrEqual(39);
  for (const m of many) m.c.abort();
});

test('only a confirmed move-in can be reviewed, once, and an admin can hide it', async () => {
  const id = await live(owner, admin);
  const visit = await visited(id);
  const review = (body = {}) => tenant.put(`/api/visits/${visit}/review`).send({ ...stars, ...body });
  await review().expect(403);
  await moveIn(tenant, visit, id);
  await review().expect(403);
  await moveIn(owner, visit, id);
  await owner.put(`/api/visits/${visit}/review`).send(stars).expect(403);
  await review({ value: 6 }).expect(400);
  await review({ text: 'ok' }).expect(400);
  await review().expect(200);
  await review().expect(409);
  const shown = async () => (await request(ctx.http).get(`/api/properties/${id}`)).body.reviews;
  expect(await shown()).toHaveLength(1);
  expect(JSON.stringify(await shown())).not.toContain(tenant.user.email);
  const row = await ctx.db.review.findFirstOrThrow({ where: { moveIn: { visitId: visit } } });
  await admin.put(`/api/admin/reviews/${row.id}`).send({ status: 'HIDDEN' }).expect(200);
  expect(await shown()).toHaveLength(0);
});

test('pilot numbers count real activity and keep demo homes apart', async () => {
  const get = async () => (await admin.get('/api/admin/numbers').expect(200)).body;
  const before = await get();
  const id = await live(owner, admin);
  const demoId = await live(owner, admin);
  await ctx.db.property.update({ where: { id: demoId }, data: { isDemo: true } });
  const visit = await visited(id);
  await moveIn(tenant, visit, id); await moveIn(owner, visit, id);
  await ask(tenant, demoId);
  const row = await ctx.db.moveIn.findUniqueOrThrow({ where: { visitId: visit } });
  const fee = (body: object) => admin.put(`/api/admin/move-ins/${row.id}/fee`).send(body);

  let now = await get();
  expect(now.real).toMatchObject({ approvedPgs: before.real.approvedPgs + 1, visitsRequested: before.real.visitsRequested + 1, visitsConfirmed: before.real.visitsConfirmed + 1, visitsCompleted: before.real.visitsCompleted + 1, moveIns: before.real.moveIns + 1, feeNotSet: before.real.feeNotSet + 1 });
  expect(now.demo.visitsRequested).toBe(before.demo.visitsRequested + 1);
  await fee({ successFeePaise: null, feePaid: true }).expect(400);
  await fee({ successFeePaise: 200000, feePaid: false }).expect(200);
  now = await get(); expect(now.real.feesDuePaise).toBe(before.real.feesDuePaise + 200000);
  await fee({ successFeePaise: 200000, feePaid: true }).expect(200);
  now = await get(); expect([now.real.feesDuePaise, now.real.feesPaidPaise]).toEqual([before.real.feesDuePaise, before.real.feesPaidPaise + 200000]);
});

test('suspending a home cancels its upcoming visits', async () => {
  const id = await live(owner, admin);
  const { body: v } = await ask(tenant, id);
  await admin.post(`/api/admin/properties/${id}/suspend`).send({ reason: 'Complaint' }).expect(200);
  expect((await ctx.db.visit.findUniqueOrThrow({ where: { id: v.id } })).status).toBe('CANCELLED');
  expect(ctx.mailer.outbox.some((m) => m.to === tenant.user.email && m.subject === 'A visit was cancelled')).toBe(true);
});
