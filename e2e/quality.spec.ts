import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { type Prisma, PrismaClient, type Role } from '@prisma/client';

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const PASSWORD = 'demo-renttent-only';
const LONG = 'Srilakshmivenkateshwaranilayamladiespayingguest';

async function good(page: Page) {
  await expect(page.locator('h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits the screen').toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}
let made = 0;
/** Someone new for each test, so tests side by side don't share messages or matches. */
async function someone(name: string, role: Role = 'TENANT') {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: 'tenant@demo.test' } });
  return db.user.create({ data: { name, role, passwordHash, phone: '9800000000', email: `quality${process.pid}x${Date.now()}x${made++}@example.test` } });
}
async function logIn(page: Page, email: string) {
  expect((await page.request.post('/api/auth/login', { data: { email, password: PASSWORD } })).ok()).toBe(true);
}
const chat = (me: string, other: string, messages: [from: string, text: string][]) => db.chat.create({ data: {
  key: `quality:${me}:${other}`, members: { create: [{ userId: me, readAt: new Date(0) }, { userId: other }] },
  messages: { create: messages.map(([senderId, text], i) => ({ senderId, text, createdAt: new Date(Date.now() - 100_000 + i * 1000) })) },
} });
const looking = (userId: string, more: Partial<Prisma.RoommateUncheckedCreateInput> = {}) => db.roommate.create({ data: { userId, person: 'WOMAN', sameOnly: false, city: 'Jaipur', areas: ['Malviya Nagar'], budgetPaise: 900_000, veg: true, smokes: false, hours: 'EARLY', ...more } });

test('the menu fades where it hides links, and keeps the current page in view', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await logIn(page, (await someone('Menu Tester')).email);
  await page.goto('/search');
  const menu = page.getByRole('navigation', { name: 'Main' });
  const fade = () => menu.evaluate((el) => el.style.maskImage);
  await expect.poll(fade).toMatch(/black 0?.*transparent\)$/);
  expect(await fade()).not.toContain('transparent, black');
  await menu.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect.poll(fade).toMatch(/transparent, black 3rem, black\)$/);
  await page.goto('/roommates');
  await expect(menu.getByRole('link', { name: 'Roommates' })).toBeInViewport({ ratio: 1 });
  // On a tablet everything stays on one line.
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto('/search');
  expect((await page.locator('header').boundingBox())!.height).toBeLessThan(80);
  await good(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect.poll(fade).toBe('');
});

test('a long conversation opens on its newest message and its box, and sending keeps the keyboard there', async ({ page }) => {
  const me = await someone('Anu Q'), other = await someone(`${LONG} K`);
  await chat(me.id, other.id, [...Array.from({ length: 14 }, (_, i): [string, string] => [i % 2 ? me.id : other.id, `Message ${i}`]), [me.id, `https://example.test/${'nospaces'.repeat(30)}`], [other.id, 'The room gets morning light. '.repeat(30)]]);
  await logIn(page, me.email);
  await page.goto('/messages');
  const tag = page.getByText('8 new', { exact: true });
  expect((await tag.boundingBox())!.height, 'the count stays on one line beside a long name').toBeLessThan(40);
  await good(page);
  await page.getByRole('link', { name: LONG }).click();
  const box = page.getByLabel('Your message'), send = page.getByRole('button', { name: 'Send' });
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Messages' })).toHaveAttribute('aria-current', 'page');
  await good(page);
  await box.fill('Can I see it on Sunday?');
  await page.keyboard.press('Tab');
  await expect(send).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('log').getByText('Can I see it on Sunday?')).toBeVisible();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('');
  // An empty message says why, and what someone wrote survives a lost connection.
  await send.click();
  await expect(page.getByText('Enter a message.')).toBeVisible();
  await expect(box).toBeFocused();
  await box.fill('Still here');
  await page.route('**/messages', (r) => (r.request().method() === 'POST' ? r.abort() : r.fallback()));
  await send.click();
  await expect(page.getByRole('alert')).toContainText('We couldn’t reach RentTent');
  await expect(box).toHaveValue('Still here');
  await expect(send).toBeFocused();
  await good(page);
});

test('conversations have clear empty, closed and missing states', async ({ page }) => {
  const me = await someone('Bina R'), other = await someone('Chitra S');
  await logIn(page, me.email);
  await page.goto('/messages');
  await expect(page.getByRole('heading', { name: 'No messages yet' })).toBeVisible();
  await good(page);
  const { id } = await chat(me.id, other.id, []);
  await page.goto(`/messages/${id}`);
  await expect(page.getByText('Say hello')).toBeVisible();
  await page.getByRole('button', { name: 'Close conversation' }).click();
  await expect(page.getByText('You closed this conversation.')).toBeVisible();
  await expect(page.getByLabel('Your message')).toHaveCount(0);
  await good(page);
  await expect(page.getByRole('button', { name: 'Open it again' })).toBeFocused();
  await page.getByRole('button', { name: 'Open it again' }).click();
  await expect(page.getByLabel('Your message')).toBeVisible();
  await db.chat.update({ where: { id }, data: { closedById: other.id } });
  await page.reload();
  await expect(page.getByText('Chitra closed this conversation.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open it again' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Report Chitra' }).click();
  await page.getByLabel('What is wrong?').fill('Asked for money before a visit');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thank you. A person on our team')).toBeFocused();
  await page.goto('/messages/not-a-chat');
  await expect(page.getByText('We couldn’t find that conversation.')).toBeVisible();
  await good(page);
  await page.getByRole('link', { name: 'All messages' }).click();
  await expect(page).toHaveURL('/messages');
});

test('pages keep their title while loading, and an error can be tried again', async ({ page }) => {
  const me = await someone('Dev T'), other = await someone('Esha U');
  const { id } = await chat(me.id, other.id, [[other.id, 'Hello']]);
  await looking(me.id);
  const homes = await db.property.findMany({ where: { name: { in: ['Demo: Rain Tree House', 'Demo: HBR Courtyard'] } } });
  await logIn(page, me.email);
  for (const [path, call, title, ready] of [
    ['/messages', '**/api/chats', 'Messages', page.getByRole('link', { name: 'Esha' })],
    [`/messages/${id}`, `**/api/chats/${id}`, 'Messages', page.getByLabel('Your message')],
    ['/roommates', '**/api/roommates/me', 'Roommates', page.getByRole('heading', { name: 'Your choices' })],
    [`/compare?ids=${homes.map((h) => h.id)}`, '**/api/compare*', 'Compare homes', page.getByRole('table')],
  ] as const) {
    let answer = () => {};
    const waiting = new Promise<void>((done) => { answer = done; });
    await page.route(call, async (r) => { await waiting; await r.fulfill({ status: 500, json: {} }); });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '…' })).toBeVisible();
    await good(page);
    answer();
    await expect(page.getByRole('heading', { name: 'That didn’t load' })).toBeVisible();
    await good(page);
    await page.unroute(call);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(ready).toBeVisible();
  }
});

test('the roommate form goes to the first answer to fix, and each screen starts at its top', async ({ page }) => {
  const me = await someone('Farah V');
  await logIn(page, me.email);
  await page.goto('/roommates');
  await page.getByLabel('City').selectOption('Jaipur');
  await page.getByRole('button', { name: 'Start looking' }).click();
  await expect(page.getByText('Some answers need fixing.')).toBeVisible();
  await expect(page.getByLabel('Woman')).toBeFocused();
  await expect(page.getByRole('group', { name: 'I am a' })).toHaveAccessibleDescription('Choose one.');
  await expect(page.getByRole('group', { name: /^Areas you like/ })).toHaveAccessibleDescription('Choose at least one area.');
  await expect(page.getByLabel(/^I’m 18 or older/)).toHaveAccessibleDescription(/18 or older/);
  await good(page);
  await looking(me.id);
  await page.reload();
  await page.getByRole('button', { name: 'Edit my details' }).click();
  await good(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Roommates' })).toBeInViewport();
  await expect(page.locator('main')).toBeFocused();
});

test('roommates can be hidden and shown, and long names and companies fit', async ({ page }, info) => {
  // Both widths run side by side in one city, so each looks for its own friend.
  const hema = `Hema${info.project.name}`;
  const [me, long, friend] = [await someone('Gita W'), await someone(`${LONG} K`), await someone(hema)];
  // A company of their own keeps the two widths of this test apart.
  await looking(me.id, { company: `Firm ${me.id}` });
  await looking(long.id, { company: `Firm ${me.id}`, hometown: LONG, about: LONG.repeat(3) });
  const { id } = await looking(friend.id);
  await logIn(page, me.email);
  await page.goto(`/roommates?with=${id}`);
  await expect(page.getByRole('heading', { name: 'You were invited' })).toBeVisible();
  await expect(page.getByRole('button', { name: `Report ${hema}` })).toHaveCount(1);
  await page.getByText('Same company').click();
  await expect(page.getByRole('button', { name: `Ask ${LONG} to talk` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Don’t show again: ${LONG}` })).toBeVisible();
  await good(page);
  await page.getByRole('button', { name: 'Hide me for now' }).click();
  await expect(page.getByRole('heading', { name: 'You’re hidden' })).toBeVisible();
  await expect(page.getByText(hema)).toHaveCount(0);
  await good(page);
  await page.getByRole('button', { name: 'Show me again' }).click();
  await expect(page.getByRole('heading', { name: 'You were invited' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete my details' }).click();
  await expect(page.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep them' }).click();
  await expect(page.getByRole('button', { name: 'Delete my details' })).toBeVisible();
});

test('compared homes keep their row names in view, and an empty comparison says what to do', async ({ page }) => {
  await page.goto('/compare');
  await expect(page.getByRole('heading', { name: 'Nothing to compare' })).toBeVisible();
  await good(page);
  const homes = await db.property.findMany({ where: { name: { in: ['Demo: Rain Tree House', 'Demo: HBR Courtyard', 'Demo: Gachibowli Nest'] } } });
  expect(homes).toHaveLength(3);
  await page.goto(`/compare?ids=${homes.map((h) => h.id)}`);
  await page.getByRole('region', { name: 'Comparison table' }).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(page.getByRole('rowheader', { name: 'Deposit' })).toBeInViewport({ ratio: 1 });
  await good(page);
});

test('the profile shows each mistake beside its field and goes to the first', async ({ page }) => {
  await logIn(page, (await someone('Indu Y')).email);
  await page.goto('/profile');
  await page.getByLabel('Your name').fill('');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByLabel('Your name')).toBeFocused();
  await expect(page.getByLabel('Your name')).toHaveAccessibleDescription(/at least 2 characters/);
  // The older mistake above must not pull the keyboard away from the second form.
  await page.getByLabel('Current password').fill('not my password');
  await page.getByLabel('New password').fill('another-long-one');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByLabel('Current password')).toBeFocused();
  await good(page);
});

test('the ask box says who reads it, calls no other site from the page, and goes back to the box when it can’t read something', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (new URL(r.url()).origin !== baseURL) outside.push(r.url()); });
  await page.goto('/search');
  const box = page.getByLabel('Say what you want in your own words');
  await expect(box).toHaveAccessibleDescription(/^For example.*Read by RentTent itself\. Nothing you type goes to another company\.$/);
  await expect(page.getByText(/\bAI\b|Claude|Anthropic/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Find it for me' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription(/at least 3 characters/);
  await good(page);
  await box.fill('single room in Hebbal under 12,000');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/locality=Hebbal/);
  expect(outside).toEqual([]);
});
