import request from 'supertest';
import { Live } from '../src/common/live';
import { today } from '../src/common/validate';
import { type Ctx, startApp } from './app';
import { approve, at11, live, type Person, room as form } from './helpers';

let ctx: Ctx, owner: Person, tenant: Person, admin: Person;
beforeAll(async () => { ctx = await startApp(); admin = await ctx.as('ADMIN'); });
beforeEach(async () => { [tenant, owner] = [await ctx.as('TENANT'), await ctx.as('OWNER')]; });
afterAll(() => ctx.app.close());

const roomOf = async (id: string) => (await owner.get(`/api/owner/properties/${id}`)).body.rooms[0];
const beds = async (id: string, change: 1 | -1) => owner.post(`/api/owner/properties/${id}/rooms/${(await roomOf(id)).id}/beds`).send({ change });
const setFree = (id: string, availableBeds: number) => ctx.db.roomType.updateMany({ where: { propertyId: id }, data: { availableBeds } });
async function full() { const id = await live(owner, admin); await setFree(id, 0); return id; }
const alert = (who: Person, id: string) => who.put(`/api/alerts/${id}`);
const waits = async (who: Person, id: string) => (await who.get(`/api/properties/${id}`).expect(200)).body.alert;
const told = (who: Person) => ctx.mailer.outbox.filter((m) => m.to === who.user.email && m.subject.startsWith('A bed is free'));

test('a tenant can ask to be told about a full home, and take it back', async () => {
  const id = await live(owner, admin);
  await alert(tenant, id).expect(409); // It has free beds.
  await setFree(id, 0);
  await request(ctx.http).put(`/api/alerts/${id}`).expect(401);
  await alert(owner, id).expect(403);
  await alert(tenant, 'nothing').expect(404);
  expect((await request(ctx.http).get(`/api/properties/${id}`)).body.alert).toBe(false);
  expect(await waits(tenant, id)).toBe(false);
  await alert(tenant, id).expect(200);
  await alert(tenant, id).expect(200);
  expect(await waits(tenant, id)).toBe(true);
  const other = await ctx.as('TENANT');
  expect(await waits(other, id)).toBe(false);
  await other.delete(`/api/alerts/${id}`).expect(200); // Takes back only their own.
  expect(await waits(tenant, id)).toBe(true);
  await tenant.delete(`/api/alerts/${id}`).expect(200);
  expect(await waits(tenant, id)).toBe(false);
  await beds(id, 1);
  expect(told(tenant)).toHaveLength(0);
});

test('each way of freeing a bed tells every waiting tenant once, with nothing about anyone else', async () => {
  const id = await live(owner, admin);
  const { id: roomTypeId } = await roomOf(id);
  const [second, resident] = [await ctx.as('TENANT', 'Second Waiting'), await ctx.as('TENANT', 'Resident Leaving')];
  const { body: visit } = await resident.post('/api/visits').send({ propertyId: id, roomTypeId, startsAt: at11(2) }).expect(201);
  await owner.post(`/api/visits/${visit.id}/confirm`).expect(200);
  await ctx.db.visit.update({ where: { id: visit.id }, data: { startsAt: new Date(Date.now() - 86_400_000) } });
  for (const p of [resident, owner]) await p.put(`/api/visits/${visit.id}/move-in`).send({ roomTypeId, date: today() }).expect(200);
  await setFree(id, 0);

  const tell = jest.spyOn(ctx.app.get(Live), 'tell');
  const base = `/api/owner/properties/${id}`;
  const ways: [string, () => Promise<unknown>][] = [
    ['bed vacated', async () => (await beds(id, 1)).status],
    ['rooms form', async () => (await owner.put(`${base}/rooms`).send({ rooms: [{ ...form, id: roomTypeId, availableBeds: 1, seenBeds: 0 }] })).status],
    ['a new room type', async () => (await owner.put(`${base}/rooms`).send({ rooms: [{ ...form, id: roomTypeId, availableBeds: 2, seenBeds: 0 }] })).status],
    ['date marked as vacated', async () => {
      const { body } = await owner.post(`${base}/rooms/${roomTypeId}/openings`).send({ freeOn: today(5) }).expect(201);
      expect(told(tenant)).toHaveLength(3); // A date alone isn't a free bed.
      return (await owner.post(`${base}/openings/${body.rooms[0].openings[0].id}/vacated`)).status;
    }],
    ['move-out', async () => (await resident.put(`/api/visits/${visit.id}/move-out`)).status],
  ];
  for (const [i, [way, free]] of ways.entries()) {
    await alert(tenant, id).expect(200); await alert(second, id).expect(200);
    tell.mockClear();
    expect([way, await free()]).toEqual([way, 200]);
    expect([way, told(tenant).length, told(second).length]).toEqual([way, i + 1, i + 1]);
    expect(tell.mock.calls.flat(2).sort()).toEqual([tenant.user.id, second.user.id].sort());
    expect(await waits(tenant, id)).toBe(false);
    await beds(id, 1); // One more bed tells nobody again.
    expect(told(tenant)).toHaveLength(i + 1);
    await setFree(id, 0);
  }
  tell.mockRestore();
  const mail = JSON.stringify(told(tenant));
  expect(told(tenant)[0].link).toContain(`/home/${id}`);
  for (const p of [owner, second, resident]) for (const secret of [p.user.name, p.user.email, p.user.phone]) expect(mail).not.toContain(secret);
});

test('two beds freed at the same moment still send one email', async () => {
  const id = await full();
  const people = [tenant, await ctx.as('TENANT'), await ctx.as('TENANT')];
  for (const p of people) await alert(p, id).expect(200);
  expect((await Promise.all([beds(id, 1), beds(id, 1), beds(id, 1)])).map((r) => r.status)).toEqual([200, 200, 200]);
  for (const p of people) expect(told(p)).toHaveLength(1);
});

test('asking at the moment a bed is freed never leaves someone waiting for a free bed', async () => {
  const id = await full();
  for (let i = 0; i < 8; i++) {
    const before = told(tenant).length;
    const [asked] = await Promise.all([alert(tenant, id), beds(id, 1)]);
    expect([200, 409]).toContain(asked.status);
    expect(told(tenant).length - before).toBe(asked.status === 200 ? 1 : 0);
    expect(await waits(tenant, id)).toBe(false);
    await setFree(id, 0);
  }
});

test('a hidden home tells nobody until it is public again', async () => {
  const id = await full();
  const { id: roomId } = await roomOf(id);
  await alert(tenant, id).expect(200);
  // A new rent sends the home back for checking, so it's hidden when the bed is freed.
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...form, id: roomId, rentPaise: 950000, availableBeds: 1, seenBeds: 0 }] }).expect(200);
  await beds(id, 1);
  expect(told(tenant)).toHaveLength(0);
  await alert(await ctx.as('TENANT'), id).expect(404);
  expect((await approve(admin, id)).status).toBe(200);
  expect(told(tenant)).toHaveLength(1);

  // The same when the owner is suspended, or the licence has expired.
  await setFree(id, 0);
  await alert(tenant, id).expect(200);
  await ctx.db.licence.updateMany({ where: { propertyId: id }, data: { expiresOn: new Date(Date.now() - 5 * 86_400_000) } });
  await beds(id, 1);
  expect(told(tenant)).toHaveLength(1);
  await ctx.db.licence.updateMany({ where: { propertyId: id }, data: { expiresOn: new Date(Date.now() + 50 * 86_400_000) } });
  await admin.post(`/api/admin/users/${owner.user.id}/suspend`).send({ reason: 'Complaint' }).expect(200);
  expect(told(tenant)).toHaveLength(1);
  await admin.post(`/api/admin/users/${owner.user.id}/restore`).expect(200);
  expect(told(tenant)).toHaveLength(2);
});

test('a suspended tenant gets no email, and an alert goes with its tenant or home', async () => {
  const [id, second] = [await full(), await full()];
  const gone = await ctx.as('TENANT');
  await alert(tenant, id).expect(200); await alert(gone, id).expect(200); await alert(gone, second).expect(200); await alert(tenant, second).expect(200);
  await ctx.db.user.update({ where: { id: tenant.user.id }, data: { suspended: true } });
  await ctx.db.user.delete({ where: { id: gone.user.id } });
  await beds(id, 1);
  expect([told(tenant).length, told(gone).length]).toEqual([0, 0]);
  await ctx.db.property.delete({ where: { id: second } });
  expect(await ctx.db.alert.count({ where: { propertyId: { in: [id, second] } } })).toBe(0);
});

test('a bed change is kept even when telling people fails', async () => {
  const id = await full();
  await alert(tenant, id).expect(200);
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  const broken = jest.spyOn(ctx.db.property, 'findMany').mockRejectedValueOnce(new Error('busy'));
  await beds(id, 1).then((r) => expect(r.status).toBe(200));
  broken.mockRestore(); quiet.mockRestore();
  expect((await roomOf(id)).availableBeds).toBe(1);
  expect(told(tenant)).toHaveLength(0);
  await beds(id, 1);
  expect(told(tenant)).toHaveLength(1);
});
