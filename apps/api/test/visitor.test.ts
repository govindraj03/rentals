test('limits count each visitor separately when the host names them in a header', async () => {
  process.env.CLIENT_IP_HEADER = 'cf-connecting-ip'; // Settings are read once, so this comes before the app is loaded.
  const { startApp } = await import('./app');
  const { limits } = await import('../src/common/limits');
  const request = (await import('supertest')).default;
  const ctx = await startApp();
  limits.on = true;
  try {
    const tryAs = async (ip: string, n: number) => (await request(ctx.http).post('/api/auth/login').set('cf-connecting-ip', ip).send({ email: `nobody${n}@example.test`, password: 'wrong' })).status;
    const seen: number[] = [];
    for (let n = 0; n < 40 && seen.at(-1) !== 429; n++) seen.push(await tryAs('2.2.2.2', n));
    expect(seen[0]).toBe(401);
    expect(seen.at(-1)).toBe(429);
    expect(await tryAs('3.3.3.3', 99)).toBe(401);
  } finally {
    limits.on = false;
    delete process.env.CLIENT_IP_HEADER;
    await ctx.app.close();
  }
});
