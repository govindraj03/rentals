import { randomUUID } from 'node:crypto';

export type Message = { to: string; subject: string; text: string; link: string };
type Options = { key: string; from: string; wait?: (ms: number) => Promise<unknown>; fetch?: typeof fetch };

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Sends one email with Resend, trying three times if the service is busy or unreachable. Errors never include the address or the link. */
export async function sendWithResend(m: Message, { key, from, wait = pause, fetch: call = fetch }: Options) {
  const body = JSON.stringify({
    from, to: [m.to], subject: m.subject, text: `${m.text}\n\n${m.link}\n\nRentTent`,
    html: `<div style="font:17px/1.5 sans-serif;color:#22261f"><p>${escape(m.text)}</p><p><a href="${escape(m.link)}" style="display:inline-block;padding:12px 20px;border-radius:16px;background:#22261f;color:#fff;text-decoration:none">Open RentTent</a></p><p style="font-size:14px;color:#5c594c">If the button doesn’t work, copy this address:<br>${escape(m.link)}</p></div>`,
  });
  // The same key on every try, so a retry can't send the email twice.
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() };
  let problem = '';
  for (const delay of [0, 1_000, 5_000]) {
    if (delay) await wait(delay);
    try {
      const res = await call('https://api.resend.com/emails', { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
      if (res.ok) return;
      problem = `Resend answered ${res.status}`;
      if (res.status !== 429 && res.status < 500) break; // Trying again won't fix a wrong key or an unverified domain.
    } catch {
      problem = 'Resend could not be reached';
    }
  }
  throw new Error(problem);
}
