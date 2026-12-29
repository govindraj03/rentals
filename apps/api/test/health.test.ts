import request from 'supertest';
import { startApp } from './app';

let ctx: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { ctx = await startApp(); });
afterAll(() => ctx.app.close());

test('the server is up and can reach the database', async () => {
  const res = await request(ctx.http).get('/api/health').expect(200);
  expect(res.body).toEqual({ ok: true });
  expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('an unknown API address is a 404', () => request(ctx.http).get('/api/nope').expect(404));
