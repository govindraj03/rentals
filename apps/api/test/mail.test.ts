import { sendWithResend } from '../src/mail/resend';

const message = { to: 'asha@example.test', subject: 'Visit request', text: 'A <b>home</b> & you', link: 'https://renttent.test/reset-password#secret-token' };
function fake(...answers: (number | Error)[]) {
  const calls: RequestInit[] = [];
  const run = sendWithResend(message, {
    key: 'test-key', from: 'RentTent <hello@example.test>', wait: async () => {},
    fetch: (async (_url: string, init: RequestInit) => {
      calls.push(init);
      const next = answers.shift()!;
      if (next instanceof Error) throw next;
      return new Response('{}', { status: next });
    }) as typeof fetch,
  });
  return { calls, run };
}

test('an email is sent once, with the link in both versions and people’s text made safe', async () => {
  const { calls, run } = fake(200);
  await run;
  expect(calls).toHaveLength(1);
  const body = JSON.parse(calls[0].body as string);
  expect(body).toMatchObject({ from: 'RentTent <hello@example.test>', to: [message.to], subject: message.subject });
  expect(body.text).toContain(message.link);
  expect(body.html).toContain(`href="${message.link}"`);
  expect(body.html).not.toContain('<b>home</b>');
});

test('a busy or unreachable service is tried again without sending twice', async () => {
  const { calls, run } = fake(503, new Error('socket closed'), 200);
  await run;
  const keys = calls.map((c) => (c.headers as Record<string, string>)['Idempotency-Key']);
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
});

test('a refused email isn’t retried, and the error doesn’t reveal who it was for', async () => {
  const { calls, run } = fake(403);
  const error = await run.catch((e: Error) => e.message);
  expect(calls).toHaveLength(1);
  expect(error).toBe('Resend answered 403');
});
