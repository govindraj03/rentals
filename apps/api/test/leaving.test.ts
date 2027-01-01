import request from 'supertest';
import { today } from '../src/common/validate';
import { type Ctx, PASSWORD, startApp } from './app';
import { at11, draft, live, type Person } from './helpers';

let ctx: Ctx, owner: Person, tenant: Person, admin: Person;
beforeAll(async () => { ctx = await startApp(); admin = await ctx.as('ADMIN'); });
let n = 0;
beforeEach(async () => { n++; [tenant, owner] = [await ctx.as('TENANT', `Tenantia${n} Leaver${n}x`), await ctx.as('OWNER', `Ownerio${n} Leaver${n}y`)]; });
afterAll(() => ctx.app.close());

const leave = (who: Person, password = PASSWORD) => who.post('/api/account/delete').send({ password });
const ask = async (id: string, days = 2) => {
  const room = await ctx.db.roomType.findFirstOrThrow({ where: { propertyId: id } });
  return { room: room.id, visit: (await tenant.post('/api/visits').send({ propertyId: id, roomTypeId: room.id, startsAt: at11(days), notes: 'Zebra note' }).expect(201)).body.id as string };
};
/** Both sides have confirmed the move-in. */
async function movedIn(id: string) {
  const { room, visit } = await ask(id);
  await owner.post(`/api/visits/${visit}/confirm`).expect(200);
  await ctx.db.visit.update({ where: { id: visit }, data: { startsAt: new Date(Date.now() - 86_400_000) } });
  for (const p of [tenant, owner]) await p.put(`/api/visits/${visit}/move-in`).send({ roomTypeId: room, date: today() }).expect(200);
  return visit;
}
const chat = async (visit: string) => {
  const { id } = (await tenant.post('/api/chats').send({ visitId: visit })).body;
  for (const [p, text] of [[tenant, `Walrus${n} from the tenant`], [owner, `Walrus${n} from the owner`]] as const) await p.post(`/api/chats/${id}/messages`).send({ text }).expect((r) => { if (r.status >= 300) throw new Error(r.text); });
  return id as string;
};
test('it needs the right password, and an admin can’t do it', async () => {
  await request(ctx.http).post('/api/account/delete').send({ password: PASSWORD }).expect(401);
  expect((await leave(tenant, 'not the password').expect(400)).body.fields).toEqual({ password: expect.any(String) });
  await leave(admin).expect(403);
  await tenant.get('/api/visits').expect(200);
});

const signUpAgain = (email: string) => request(ctx.http).post('/api/auth/signup/tenant').send({ name: 'New Start', email, phone: '9876501234', password: PASSWORD });

test('a tenant who leaves is off the site, and only an admin still sees who they were', async () => {
  const id = await live(owner, admin), other = await live(owner, admin);
  const visit = await movedIn(id);
  await tenant.put(`/api/visits/${visit}/review`).send({ cleanliness: 4, food: null, safety: 5, owner: 4, value: 3, facilities: 4, maintenance: 3, location: 5, deposit: null, text: 'Clean rooms and a helpful caretaker.' }).expect(200);
  const chatId = await chat(visit);
  const { visit: coming } = await ask(other);
  const friend = await ctx.as('TENANT', `Watcher${n} Friend`);
  for (const p of [tenant, friend]) {
    await p.put('/api/roommates/me').send({ adult: true, person: 'WOMAN', sameOnly: false, city: 'Pune', areas: ['Baner'], budgetPaise: 1000000, moveBy: null, veg: true, smokes: false, hours: 'EARLY', about: '', company: 'Zebra Works', college: null, hometown: null }).expect(200);
    await p.put('/api/hub/me').send({ adult: true, share: true, person: 'WOMAN', sameOnly: false, city: 'Pune', area: 'Baner', workArea: null, company: 'Zebra Works', college: null, homeState: null }).expect(200);
  }
  await tenant.post('/api/hub/events').send({ kind: 'PARTY', title: 'Zebra party', about: 'Music and snacks for everyone.', city: 'Pune', area: 'Baner', place: 'Zebra Towers', startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), spots: 5, sameOnly: false }).expect(201);
  await tenant.put(`/api/saved/${other}`);
  const first = tenant.user.name.split(' ')[0];
  const seenBy = async () => (await Promise.all([friend.get('/api/roommates'), friend.get('/api/hub/people'), friend.get('/api/hub/events'), owner.get('/api/visits'), owner.get('/api/chats'), owner.get(`/api/chats/${chatId}`), owner.get('/api/owner/properties'), request(ctx.http).get(`/api/properties/${id}`)])).map((r) => { expect(r.status).toBe(200); return r.text; }).join();
  for (const word of [first, tenant.user.phone, 'Zebra party']) expect(await seenBy()).toContain(word);
  const second = request.agent(ctx.http); // Another phone that is still logged in.
  await second.post('/api/auth/login').send({ email: tenant.user.email, password: PASSWORD }).expect(200);
  ctx.mailer.outbox.length = 0;
  await leave(tenant).expect(200);

  const now = await seenBy();
  for (const word of [first, tenant.user.name, tenant.user.email, tenant.user.phone, 'Zebra party']) expect(now).not.toContain(word);
  for (const p of [tenant, second]) await p.get('/api/visits').expect(401);
  await request(ctx.http).post('/api/auth/login').send({ email: tenant.user.email, password: PASSWORD }).expect(401);
  const visits = (await owner.get('/api/visits')).body as { id: string; status: string; with: object }[];
  expect(visits.find((v) => v.id === visit)).toMatchObject({ status: 'COMPLETED', with: { name: 'Deleted\u00a0account', phone: null } });
  expect(visits.find((v) => v.id === coming)?.status).toBe('CANCELLED');
  expect(ctx.mailer.outbox.map((m) => [m.to, m.subject]).sort()).toEqual([[owner.user.email, 'A visit was cancelled'], [tenant.user.email, 'Your RentTent account is deleted']].sort());
  // The owner can still free the bed, read the conversation and not write in it.
  await owner.put(`/api/visits/${visit}/move-out`).expect(200);
  expect((await owner.get(`/api/chats/${chatId}`)).body).toMatchObject({ allowed: false, with: 'Deleted\u00a0account', messages: [{ text: `Walrus${n} from the tenant` }, { text: `Walrus${n} from the owner` }] });
  await owner.post(`/api/chats/${chatId}/messages`).send({ text: 'Hello?' }).expect(409);

  // The admin finds them by any of their details, but can't bring them back.
  for (const q of [tenant.user.name, tenant.user.email, tenant.user.phone]) {
    expect((await admin.get(`/api/admin/users?${new URLSearchParams({ q })}`)).body).toEqual([expect.objectContaining({ id: tenant.user.id, name: `${tenant.user.name} (deleted)`, email: tenant.user.email, phone: tenant.user.phone, leftAt: expect.any(String) })]);
    await owner.get(`/api/admin/users?${new URLSearchParams({ q })}`).expect(403);
  }
  await admin.post(`/api/admin/users/${tenant.user.id}/restore`).expect(404);
  expect((await admin.get('/api/admin/log')).body[0]).toMatchObject({ action: 'DELETED_ACCOUNT', actor: { name: `${tenant.user.name} (deleted)` } });
  for (const path of ['move-ins', 'reviews']) expect((await admin.get(`/api/admin/${path}`).expect(200)).text).toContain(`${tenant.user.name} (deleted)`);
  // The same email can register again, as a new person who sees nothing old.
  const again = await signUpAgain(tenant.user.email).expect(201);
  expect(again.body.user.id).not.toBe(tenant.user.id);
});

test('an owner’s homes come off the site, and their papers stay for the admin only', async () => {
  const visitedHome = await live(owner, admin), waiting = await draft(owner);
  await owner.post(`/api/owner/properties/${waiting}/submit`).expect(200);
  const visit = await movedIn(visitedHome);
  const photo = await ctx.db.photo.findFirstOrThrow({ where: { propertyId: visitedHome } });
  await tenant.get(`/api/files/photos/${photo.file}/small`).expect(200);
  await leave(owner).expect(200);

  for (const id of [visitedHome, waiting]) await request(ctx.http).get(`/api/properties/${id}`).expect(404);
  await tenant.get(`/api/files/photos/${photo.file}/small`).expect(404);
  const mine = await tenant.get('/api/visits').expect(200);
  for (const word of [owner.user.name, owner.user.email, owner.user.phone]) expect(mine.text).not.toContain(word);
  expect(mine.body[0]).toMatchObject({ id: visit, with: { name: 'Deleted\u00a0account', phone: null } });
  await tenant.put(`/api/visits/${visit}/move-out`).expect(200);

  await admin.get(`/api/files/photos/${photo.file}/small`).expect(200);
  const home = (await admin.get(`/api/admin/properties/${visitedHome}`).expect(200)).body;
  expect(home).toMatchObject({ status: 'SUSPENDED', owner: { name: `${owner.user.name} (deleted)`, email: owner.user.email, phone: owner.user.phone } });
  const { url } = (await admin.post(`/api/files/licences/${home.licences[0].id}/link`).expect(201)).body;
  await admin.get(url).expect(200);
  for (const id of [visitedHome, waiting]) await admin.post(`/api/admin/properties/${id}/restore`).expect(409);
});

test('someone can still be reported after they left, and the admin sees who it was', async () => {
  const id = await live(owner, admin);
  const { visit } = await ask(id);
  const chatId = await chat(visit);
  await leave(owner).expect(200);
  await tenant.post('/api/reports').send({ kind: 'CHAT', targetId: chatId, reason: 'They asked me for money first.' }).expect(201);
  const open = (await admin.get('/api/admin/reports').expect(200)).body as { messages?: { text: string; sender: { name: string } }[] }[];
  expect(open.flatMap((r) => r.messages ?? [])).toContainEqual(expect.objectContaining({ text: `Walrus${n} from the owner`, sender: expect.objectContaining({ name: `${owner.user.name} (deleted)` }) }));
});
