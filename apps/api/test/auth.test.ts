import request from 'supertest';
import { limits } from '../src/common/limits';
import { type Ctx, newPerson, PASSWORD, startApp } from './app';

let ctx: Ctx;
beforeAll(async () => { ctx = await startApp(); });
afterEach(() => { limits.on = false; });
afterAll(() => ctx.app.close());

const post = (path: string, body: object) => request(ctx.http).post(`/api/auth/${path}`).send(body);

test('tenants and owners can sign up, and the cookie is hidden from scripts', async () => {
  for (const [path, role] of [['tenant', 'TENANT'], ['owner', 'OWNER']]) {
    const res = await post(`signup/${path}`, newPerson()).expect(201);
    expect(res.body.user.role).toBe(role);
    expect(JSON.stringify(res.body)).not.toContain('assword');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
  }
});

test('nobody can sign up as an admin', async () => {
  const person = newPerson();
  await post('signup/admin', person).expect(404);
  await post('signup/tenant', { ...person, role: 'ADMIN' }).expect(400);
  await post('signup/tenant', { ...person, suspended: false }).expect(400);
  expect(await ctx.db.user.count({ where: { email: person.email } })).toBe(0);
});

test('sign-up checks every field and refuses a used email', async () => {
  const person = newPerson();
  for (const bad of [{ name: '' }, { email: 'nope' }, { phone: '12345' }, { password: 'short' }]) {
    const res = await post('signup/tenant', { ...person, ...bad }).expect(400);
    expect(Object.keys(res.body.fields)).toEqual(Object.keys(bad));
  }
  await post('signup/tenant', { ...person, name: 'Bad\u0000name' }).expect(400);
  await post('signup/tenant', person).expect(201);
  await post('signup/owner', { ...person, email: person.email.toUpperCase() }).expect(409);
});

test('passwords are stored with argon2 and sessions as a hash', async () => {
  const agent = await ctx.as('TENANT');
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: agent.user.id }, include: { sessions: true } });
  expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  expect(user.sessions[0].tokenHash).toMatch(/^[a-f0-9]{64}$/);
});

test('log out ends the session on the server', async () => {
  const agent = await ctx.as('TENANT');
  expect((await agent.get('/api/auth/me')).body.user.id).toBe(agent.user.id);
  await agent.post('/api/auth/logout').expect(200);
  expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  expect(await ctx.db.session.count({ where: { userId: agent.user.id } })).toBe(0);
});

test('a wrong password and an unknown email get the same answer', async () => {
  const { user } = await ctx.as('OWNER');
  const a = await post('login', { email: user.email, password: 'wrong password' }).expect(401);
  const b = await post('login', { email: 'nobody@example.test', password: 'wrong password' }).expect(401);
  expect(a.body.message).toBe(b.body.message);
});

test('a suspended person is locked out at once', async () => {
  const agent = await ctx.as('TENANT');
  await ctx.db.user.update({ where: { id: agent.user.id }, data: { suspended: true } });
  expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  await post('login', { email: agent.user.email, password: PASSWORD }).expect(403);
});

test('password reset works once, ends old sessions and never reveals who has an account', async () => {
  const agent = await ctx.as('TENANT');
  const before = ctx.mailer.outbox.length;
  const unknown = await post('forgot-password', { email: 'nobody@example.test' }).expect(200);
  expect(ctx.mailer.outbox.length).toBe(before);
  const known = await post('forgot-password', { email: agent.user.email }).expect(200);
  expect(known.body).toEqual(unknown.body);
  const token = ctx.mailer.outbox[0].link.split('#')[1];

  await post('reset-password', { token, password: 'a brand new password' }).expect(200);
  expect(ctx.mailer.outbox[0]).toMatchObject({ to: agent.user.email, subject: 'Your RentTent password was changed' });
  await post('reset-password', { token, password: 'a second new password' }).expect(400);
  expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  await post('login', { email: agent.user.email, password: PASSWORD }).expect(401);
  await post('login', { email: agent.user.email, password: 'a brand new password' }).expect(200);
});

test('an expired reset link is refused', async () => {
  const { user } = await ctx.as('TENANT');
  await post('forgot-password', { email: user.email });
  await ctx.db.passwordReset.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await post('reset-password', { token: ctx.mailer.outbox[0].link.split('#')[1], password: 'a brand new password' }).expect(400);
});

test('requests from another site are refused', async () => {
  await post('login', { email: 'a@b.co', password: 'x' }).set('Origin', 'https://evil.example').expect(403);
});

test('sign-up and password guessing are rate limited', async () => {
  limits.on = true;
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await post('signup/tenant', { name: 'x' })).status);
  expect(codes.slice(0, 10)).toEqual(Array(10).fill(400));
  expect(codes.slice(10)).toEqual([429, 429]);

  const { user } = await ctx.db.session.findFirstOrThrow({ include: { user: true }, where: { user: { suspended: false } } });
  for (let i = 0; i < 10; i++) await post('login', { email: user.email, password: 'wrong password' }).expect(401);
  await post('login', { email: user.email, password: PASSWORD }).expect(429);
});

test('people edit their own details, and a new password logs out other devices', async () => {
  const me = await ctx.as('TENANT');
  await request(ctx.http).put('/api/auth/profile').send({ name: 'New Name', phone: '9876500000' }).expect(401);
  await me.put('/api/auth/profile').send({ name: 'New Name', phone: '123' }).expect(400);
  await me.put('/api/auth/profile').send({ name: 'New Name', phone: '9876500000', role: 'ADMIN' }).expect(400);
  expect((await me.put('/api/auth/profile').send({ name: 'New Name', phone: '9876500000' }).expect(200)).body.user).toMatchObject({ name: 'New Name', phone: '9876500000', role: 'TENANT' });
  const other = request.agent(ctx.http);
  await other.post('/api/auth/login').send({ email: me.user.email, password: PASSWORD }).expect(200);
  await me.post('/api/auth/password').send({ current: 'not my password', password: 'another long one' }).expect(400);
  await me.post('/api/auth/password').send({ current: PASSWORD, password: 'another long one' }).expect(200);
  expect((await other.get('/api/auth/me')).body.user).toBeNull();
  expect((await me.get('/api/auth/me')).body.user.name).toBe('New Name');
});

test('an owner’s first home is saved with the account, as a draft only they can see', async () => {
  const home = { name: 'Lake House', city: 'Bengaluru', locality: 'HBR Layout', genderType: 'COLIVING', statedBeds: 12 };
  const person = newPerson();
  const res = await post('signup/owner', { ...person, home }).expect(201);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const mine = await request(ctx.http).get('/api/owner/properties').set('Cookie', cookie).expect(200);
  expect(mine.body).toHaveLength(1);
  expect(mine.body[0]).toMatchObject({ ...home, id: res.body.homeId, status: 'DRAFT' });
  expect(JSON.stringify(res.body)).not.toContain('assword');
  await request(ctx.http).get(`/api/properties/${res.body.homeId}`).expect(404);

  // A wrong answer about the home makes no account, and says which answer it was.
  for (const [key, bad] of [['name', 'Call 9876543210'], ['city', 'Atlantis'], ['locality', 'Adyar'], ['genderType', 'ANY'], ['statedBeds', 0], ['status', 'APPROVED'], ['ownerId', 'x']] as const) {
    const other = newPerson();
    const wrong = await post('signup/owner', { ...other, home: { ...home, [key]: bad } }).expect(400);
    expect(Object.keys(wrong.body.fields)).toEqual([key in home ? `home.${key}` : 'home']);
    await post('login', { email: other.email, password: other.password }).expect(401);
  }
  // An email that is taken adds no second home, and a tenant can't register one.
  await post('signup/owner', { ...person, home }).expect(409);
  expect((await request(ctx.http).get('/api/owner/properties').set('Cookie', cookie)).body).toHaveLength(1);
  await post('signup/tenant', { ...newPerson(), home }).expect(400);
});

test('a new password is announced by email, and a wrong try isn’t', async () => {
  const me = await ctx.as('TENANT');
  const mails = () => ctx.mailer.outbox.filter((m) => m.to === me.user.email && m.subject === 'Your RentTent password was changed');
  await me.post('/api/auth/password').send({ current: 'not the password', password: 'a brand new password' }).expect(400);
  expect(mails()).toHaveLength(0);
  await me.post('/api/auth/password').send({ current: PASSWORD, password: 'a brand new password' }).expect(200);
  expect(mails()).toHaveLength(1);
  expect(JSON.stringify(mails())).not.toContain('brand new');
});
