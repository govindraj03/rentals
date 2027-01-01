import request from 'supertest';
import { today } from '../src/common/validate';
import { type Ctx, startApp } from './app';
import { approve, details, draft, licence, live, type Person, picture, room } from './helpers';

let ctx: Ctx, owner: Person, other: Person, admin: Person, tenant: Person;
beforeAll(async () => {
  ctx = await startApp();
  [owner, other, admin, tenant] = [await ctx.as('OWNER'), await ctx.as('OWNER'), await ctx.as('ADMIN'), await ctx.as('TENANT')];
});
afterAll(() => ctx.app.close());
const visitor = () => request(ctx.http);
const isLive = async (id: string) => (await visitor().get(`/api/properties/${id}`)).status === 200;

test('a home is public only after an admin approves it', async () => {
  const id = await draft(owner);
  expect(await isLive(id)).toBe(false);
  await approve(admin, id).then((r) => expect(r.status).toBe(409)); // still a draft
  await owner.post(`/api/owner/properties/${id}/submit`).expect(200);
  expect(await isLive(id)).toBe(false);
  expect((await approve(admin, id)).status).toBe(200);
  expect(await isLive(id)).toBe(true);
  const { body } = await visitor().get('/api/properties');
  expect(body.map((c: { id: string }) => c.id)).toContain(id);
});

test('the all-in price is rent plus compulsory monthly charges only, in whole paise', async () => {
  const id = await live(owner, admin);
  const { body } = await visitor().get(`/api/properties/${id}`);
  expect(body.rooms[0].allInPaise).toBe(920000);
  expect(body.charges).toHaveLength(3);
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...room, rentPaise: 9000.5 }] }).expect(400);
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...room, availableBeds: 5 }] }).expect(400);
});

test('public answers never include the owner’s details or licence files', async () => {
  const id = await live(owner, admin);
  for (const path of ['/api/properties', `/api/properties/${id}`]) {
    const { text } = await visitor().get(path);
    for (const secret of [owner.user.email, owner.user.phone, owner.user.id, 'TL-123', 'passwordHash', '.pdf']) expect(text).not.toContain(secret);
  }
});

test('an incomplete home can’t be submitted', async () => {
  const { body: { id } } = await owner.post('/api/owner/properties').send({ name: 'Empty' });
  const res = await owner.post(`/api/owner/properties/${id}/submit`).expect(400);
  expect(res.body.message).toContain('trade licence');
});

test('approval needs every checklist item, and a food licence when food is served', async () => {
  const id = await draft(owner, { food: 'VEG' });
  await owner.post(`/api/owner/properties/${id}/submit`).expect(400);
  await licence(owner, id, 'FSSAI');
  await owner.post(`/api/owner/properties/${id}/submit`).expect(200);
  const { body: p } = await admin.get(`/api/admin/properties/${id}`);
  const send = (checks: unknown) => admin.post(`/api/admin/properties/${id}/approve`).send({ revision: p.revision, checks });
  const all = ['name', 'address', 'number', 'expiry', 'readable'];
  const [a, b] = p.licences;
  await send([]).expect(400);
  await send([{ licenceId: a.id, checklist: all }]).expect(400);
  await send([{ licenceId: a.id, checklist: all }, { licenceId: b.id, checklist: ['name'] }]).expect(400);
  await send([{ licenceId: a.id, checklist: all }, { licenceId: b.id, checklist: all }]).expect(200);
  const log = await ctx.db.auditLog.findMany({ where: { entityId: id } });
  expect(log.map((l) => l.action).sort()).toEqual(['APPROVED', 'CHECKED_LICENCE', 'CHECKED_LICENCE']);
  expect(log.every((l) => l.actorId === admin.user.id)).toBe(true);
});

test('an admin can’t approve something the owner changed meanwhile', async () => {
  const id = await draft(owner);
  await owner.post(`/api/owner/properties/${id}/submit`).expect(200);
  const { body: seen } = await admin.get(`/api/admin/properties/${id}`);
  await owner.put(`/api/owner/properties/${id}/details`).send({ ...details, address: 'Somewhere else' }).expect(200);
  await admin.post(`/api/admin/properties/${id}/approve`).send({ revision: seen.revision, checks: [] }).expect(409);
});

test('changing the address, licence, rent or a compulsory charge hides a live home until it’s reviewed again', async () => {
  const id = await live(owner, admin);
  const url = `/api/owner/properties/${id}`;
  const { body: p } = await owner.get(url);
  // Small edits stay live.
  await owner.put(`${url}/details`).send({ ...details, description: 'New words' }).expect(200);
  await owner.put(`${url}/rooms`).send({ rooms: [{ ...room, id: p.rooms[0].id, availableBeds: 1 }] }).expect(200);
  expect(await isLive(id)).toBe(true);

  const changes = [
    () => owner.put(`${url}/details`).send({ ...details, address: `${Math.random()}` }),
    () => owner.put(`${url}/rooms`).send({ rooms: [{ ...room, id: p.rooms[0].id, rentPaise: 990000 }] }),
    () => owner.put(`${url}/charges`).send({ charges: [{ name: 'Water', amountPaise: 90000, compulsory: true, frequency: 'MONTHLY' }] }),
    () => licence(owner, id),
  ];
  for (const change of changes) {
    expect((await change()).body.status).toBe('SUBMITTED');
    expect(await isLive(id)).toBe(false);
    expect((await approve(admin, id)).status).toBe(200);
  }
});

test('a rejected home tells the owner why and can be sent again', async () => {
  const id = await draft(owner);
  await owner.post(`/api/owner/properties/${id}/submit`);
  const { body: p } = await admin.get(`/api/admin/properties/${id}`);
  await admin.post(`/api/admin/properties/${id}/reject`).send({ revision: p.revision, reason: '' }).expect(400);
  await admin.post(`/api/admin/properties/${id}/reject`).send({ revision: p.revision, reason: 'The licence photo is blurred.', failedLicenceIds: [p.licences[0].id] }).expect(200);
  expect((await owner.get(`/api/owner/properties/${id}`)).body).toMatchObject({ status: 'REJECTED', rejectionReason: 'The licence photo is blurred.' });
  await owner.post(`/api/owner/properties/${id}/submit`).expect(200);
});

test('a home disappears when its trade licence expires, and works through its last day', async () => {
  const id = await live(owner, admin);
  const set = (day: string) => ctx.db.licence.updateMany({ where: { propertyId: id }, data: { expiresOn: new Date(`${day}T00:00:00Z`) } });
  await set(today()); expect(await isLive(id)).toBe(true);
  await set(today(-1)); expect(await isLive(id)).toBe(false);
  expect((await visitor().get('/api/properties')).text).not.toContain(id);
});

test('suspending an owner or a home hides it at once', async () => {
  const bad = await ctx.as('OWNER');
  const id = await live(bad, admin);
  await admin.post(`/api/admin/users/${bad.user.id}/suspend`).send({ reason: 'Fake papers' }).expect(200);
  expect(await isLive(id)).toBe(false);
  await bad.get('/api/owner/properties').expect(401);

  const id2 = await live(owner, admin);
  await admin.post(`/api/admin/properties/${id2}/suspend`).send({ reason: 'Complaint' }).expect(200);
  expect(await isLive(id2)).toBe(false);
  await owner.put(`/api/owner/properties/${id2}/details`).send(details).expect(409);
  await owner.post(`/api/owner/properties/${id2}/submit`).expect(409);
  await admin.post(`/api/admin/users/${admin.user.id}/suspend`).send({ reason: 'Oops, me' }).expect(404);
});

test('owners can’t see or touch another owner’s home', async () => {
  const id = await draft(owner);
  const url = `/api/owner/properties/${id}`;
  await other.get(url).expect(404);
  await other.put(`${url}/details`).send(details).expect(404);
  await other.put(`${url}/rooms`).send({ rooms: [] }).expect(404);
  await other.put(`${url}/charges`).send({ charges: [] }).expect(404);
  await other.post(`${url}/submit`).expect(404);
  await other.post(`${url}/photos`).field('takenOn', today()).attach('file', await picture(), 'a.jpg').expect(404);
  expect((await licence(other, id)).status).toBe(404);
  expect((await other.get('/api/owner/properties')).text).not.toContain(id);
  // Someone else's room can't be pulled into your own home.
  const mine = await draft(other);
  const { body: p } = await owner.get(url);
  await other.put(`/api/owner/properties/${mine}/rooms`).send({ rooms: [{ ...room, id: p.rooms[0].id }] }).expect(400);
  await owner.delete(`${url}/photos/${(await other.get(`/api/owner/properties/${mine}`)).body.photos[0].id}`).expect(404);
});

test('status, owner and approval can’t be set through the form', async () => {
  const id = await draft(owner);
  for (const extra of [{ status: 'APPROVED' }, { ownerId: other.user.id }, { isDemo: true }, { approvedAt: '2026-01-01' }]) {
    await owner.put(`/api/owner/properties/${id}/details`).send({ ...details, ...extra }).expect(400);
  }
});

test('licence files open only for that owner and admins, through a link that expires', async () => {
  const id = await draft(owner);
  const licenceId = (await owner.get(`/api/owner/properties/${id}`)).body.licences[0].id;
  const link = `/api/files/licences/${licenceId}/link`;
  await visitor().post(link).expect(401);
  await tenant.post(link).expect(403);
  await other.post(link).expect(404);
  const { body: { url } } = await owner.post(link).expect(201);
  await owner.get(url).expect(200).expect('content-type', /webp/).expect('cache-control', 'no-store');
  await visitor().get(url).expect(401);
  await other.get(url).expect(403);
  await admin.get(url).expect(403); // Admins need their own link, which is logged.
  await owner.get(`/api/files/licences/${licenceId}`).expect(403);
  await owner.get(url.replace(/expires=\d+/, `expires=${Date.now() + 9e9}`)).expect(403);
  const now = Date.now();
  const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 6 * 60_000);
  await owner.get(url).expect(403);
  spy.mockRestore();
  await admin.get((await admin.post(link).expect(201)).body.url).expect(200);
  expect(await ctx.db.auditLog.count({ where: { action: 'OPENED_LICENCE', entityId: id, actorId: admin.user.id } })).toBe(1);
});

test('photos of a home that isn’t live are private', async () => {
  const id = await draft(owner);
  const url = `/api/files/photos/${(await owner.get(`/api/owner/properties/${id}`)).body.photos[0].file}/small`;
  await visitor().get(url).expect(404);
  await other.get(url).expect(404);
  await owner.get(url).expect(200);
  await owner.post(`/api/owner/properties/${id}/submit`);
  await approve(admin, id);
  await visitor().get(url).expect(200).expect('content-type', /webp/);
  await visitor().get(url.replace('small', '..%2F..%2F..%2F.env')).expect(404);
});

test('unsafe uploads are refused, and pictures lose hidden data', async () => {
  const id = await draft(owner);
  const send = (file: Buffer, name: string) => owner.post(`/api/owner/properties/${id}/photos`).field('takenOn', today()).attach('file', file, name);
  await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'a.jpg').expect(400);
  await send(Buffer.from('<html><script>alert(1)</script></html>'), 'a.png').expect(400);
  await send(Buffer.alloc(11 * 1024 * 1024), 'a.jpg').expect(413);
  await owner.post(`/api/owner/properties/${id}/photos`).field('takenOn', today(1)).attach('file', await picture(), 'a.jpg').expect(400);
  const lic = await owner.put(`/api/owner/properties/${id}/licences/TRADE`).field('number', 'X-1').field('expiresOn', today(9)).attach('file', Buffer.from('MZ not a pdf'), '../../evil.pdf');
  expect(lic.status).toBe(400);

  const sharp = (await import('sharp')).default;
  const tagged = await sharp(await picture()).withExif({ IFD0: { Copyright: 'SECRET-PLACE' } }).jpeg().toBuffer();
  expect(tagged.includes('SECRET-PLACE')).toBe(true);
  const res = await send(tagged, 'a.jpg').expect(201);
  const saved = await owner.get(`/api/files/photos/${res.body.photos.at(-1).file}/large`).expect(200);
  expect((await sharp(saved.body).metadata()).exif).toBeUndefined();
});

test('every admin route refuses visitors, tenants and owners', async () => {
  const routes: ['get' | 'post' | 'put', string][] = [
    ['get', 'properties'], ['get', 'properties/x'], ['post', 'properties/x/approve'], ['post', 'properties/x/reject'], ['post', 'properties/x/suspend'], ['post', 'properties/x/restore'],
    ['get', 'users'], ['post', 'users/x/suspend'], ['post', 'users/x/restore'], ['get', 'numbers'], ['get', 'move-ins'], ['put', 'move-ins/x/fee'], ['get', 'reviews'], ['put', 'reviews/x'], ['get', 'log'],
  ];
  for (const [method, path] of routes) {
    await visitor()[method](`/api/admin/${path}`).expect(401);
    await tenant[method](`/api/admin/${path}`).expect(403);
    await owner[method](`/api/admin/${path}`).expect(403);
  }
  await tenant.get('/api/owner/properties').expect(403);
  await owner.get('/api/saved').expect(403);
});

test('every filter narrows the search', async () => {
  const area = await ctx.as('OWNER');
  const id = await live(area, admin, { locality: 'Jakkur' });
  await area.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [{ ...room, availableBeds: 0 }, { ...room, sharing: 1, ac: true, rentPaise: 1500000 }] }).expect(200);
  expect((await approve(admin, id)).status).toBe(200);
  const find = async (q: string) => (await visitor().get(`/api/properties?locality=Jakkur&${q}`).expect(200)).body.length;
  // Two sharing, no AC, full, ₹9,200 all-in. Single, AC, free, ₹15,200 all-in.
  const cases: [string, number][] = [
    ['', 1], ['max=9200', 1], ['max=9199', 0], ['sharing=1', 1], ['sharing=3', 0], ['gender=WOMEN', 1], ['gender=MEN', 0], ['food=NONE', 1], ['food=VEG', 0],
    ['ac=1', 1], ['available=1', 1], ['available=1&max=9200', 0], ['ac=1&sharing=2', 0],
  ];
  for (const [q, n] of cases) expect([q, await find(q)]).toEqual([q, n]);
  await visitor().get('/api/properties?max=lots').expect(400);
  await visitor().get('/api/properties?status=DRAFT').expect(400);
});

test('tenants save only live homes, and see only their own list', async () => {
  const id = await live(owner, admin);
  await tenant.put(`/api/saved/${id}`).expect(200);
  await tenant.put(`/api/saved/${await draft(owner)}`).expect(404);
  expect((await tenant.get('/api/saved')).body.cards.map((c: { id: string }) => c.id)).toEqual([id]);
  expect((await (await ctx.as('TENANT')).get('/api/saved')).body.cards).toEqual([]);
  await tenant.delete(`/api/saved/${id}`).expect(200);
  expect((await tenant.get(`/api/properties/${id}`)).body.saved).toBe(false);
});

test('the locality and PIN code must belong to the city, and search keeps cities apart', async () => {
  const owner = await ctx.as('OWNER'), admin = await ctx.as('ADMIN');
  const id = await draft(owner);
  const save = (extra: object) => owner.put(`/api/owner/properties/${id}/details`).send({ ...details, ...extra });
  expect((await save({ city: 'Hyderabad' }).expect(400)).body.fields).toEqual({ locality: 'Choose a locality in Hyderabad.', pinCode: 'PIN codes in Hyderabad start with 50.' });
  await save({ city: 'Atlantis' }).expect(400);
  await save({ city: '' }).expect(400);
  const there = await live(owner, admin, { city: 'Hyderabad', locality: 'Gachibowli', pinCode: '500032' });
  const ids = async (query: string) => (await request(ctx.http).get(`/api/properties?${query}`).expect(200)).body.map((p: { id: string }) => p.id);
  expect(await ids('city=Hyderabad')).toContain(there);
  expect(await ids('city=Hyderabad&locality=Gachibowli')).toContain(there);
  expect(await ids('city=Bengaluru')).not.toContain(there);
  await request(ctx.http).get('/api/properties?city=Atlantis').expect(400);
});

test('search by words, facilities, kind, furniture and lowest price, and compare up to three', async () => {
  const owner = await ctx.as('OWNER', 'Asha Rao'), admin = await ctx.as('ADMIN');
  const id = await live(owner, admin, { locality: 'RT Nagar', pinCode: '560032', amenities: ['Wi-Fi', 'Lift'], kind: 'HOSTEL', furnishing: 'SEMI', nearby: ['Orchid Test College'] } as object);
  const has = async (q: string) => (await request(ctx.http).get(`/api/properties?${q}`).expect(200)).body.some((p: { id: string }) => p.id === id);
  for (const q of ['q=560032', 'q=orchid%20college', 'q=rt%20nagar', 'has=Wi-Fi,Lift', 'kind=HOSTEL', 'furnishing=SEMI', 'min=9200']) expect([q, await has(q)]).toEqual([q, true]);
  for (const q of ['q=orchid%20airport', 'has=Wi-Fi,Fridge', 'kind=HOUSE', 'furnishing=FULL', 'min=9201']) expect([q, await has(q)]).toEqual([q, false]);
  const { body } = await request(ctx.http).get(`/api/compare?ids=${id},gone`).expect(200);
  expect(body).toHaveLength(1);
  expect(body[0]).toMatchObject({ id, reviews: 0, owner: { name: 'Asha' } });
  expect(JSON.stringify(body)).not.toContain(owner.user.phone);
  await request(ctx.http).get('/api/compare?ids=a,b,c,d').expect(400);
  await request(ctx.http).get('/api/compare').expect(400);
});
