import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

/** The page fits its width and has no accessibility problems axe can find. */
async function good(page: Page) {
  await expect(page.locator('h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits the screen').toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}
async function signUp(page: Page, name: string) {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase().replace(/\W/g, '')}@example.test`);
  await page.getByLabel('Mobile number').fill('9866666666');
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}
const card = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
async function want(page: Page, text: string) {
  await page.getByLabel('What are you looking for?').fill(text);
  await page.getByRole('button', { name: 'Pick homes for me' }).click();
}

test('picks: a home someone says is not for them goes away, and can come back', async ({ page }, info) => {
  await signUp(page, `Hides ${info.project.name}${Date.now()}`);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Picked for you' })).toBeVisible();
  await good(page);
  await page.getByRole('link', { name: 'Say what you want' }).click();
  await want(page, 'two sharing for women in Bengaluru under 14,000 with wifi');
  await expect(card(page, 'Demo: Rain Tree House').getByText('Within ₹14,000')).toBeVisible();
  await good(page);
  await page.screenshot({ path: info.outputPath('picks.png'), fullPage: true });

  await page.getByRole('button', { name: 'Not for me: Demo: Rain Tree House' }).click();
  await expect(page).toHaveURL('/picks'); // The button isn't part of the card's link.
  await expect(card(page, 'Demo: Rain Tree House')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Not for you' })).toBeVisible();
  await good(page);
  await page.screenshot({ path: info.outputPath('hidden.png') });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Demo: Rain Tree House')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not for you' })).toHaveCount(0);

  await page.goto('/');
  await page.getByRole('button', { name: 'Not for me: Demo: Rain Tree House' }).click();
  await expect(page.getByRole('button', { name: 'Not for me: Demo: Rain Tree House' })).toHaveCount(0);
  await good(page);
  await page.goto('/picks');
  await page.getByRole('button', { name: 'Bring back Demo: Rain Tree House' }).click();
  await expect(card(page, 'Demo: Rain Tree House')).toBeVisible();
});

test('picks: loading, errors and nothing to show each say so', async ({ page }, info) => {
  await signUp(page, `States ${info.project.name}${Date.now()}`);
  let answer = () => {};
  const waiting = new Promise<void>((done) => { answer = done; });
  await page.route('**/api/picks', async (r) => { await waiting; await r.fulfill({ status: 500, json: {} }); });
  for (const path of ['/', '/picks']) {
    await page.goto(path);
    if (path === '/') { await expect(page.getByText('Finding homes for you…')).toBeVisible(); answer(); }
    await expect(page.getByRole('alert').getByText('Something went wrong on our side.')).toBeVisible();
    await good(page);
  }
  await page.unroute('**/api/picks');
  await page.getByRole('button', { name: 'Try again' }).click();
  await want(page, 'villa in Vaishali Nagar, Jaipur');
  await expect(page.getByRole('heading', { name: 'Nothing suits you right now' })).toBeVisible();
  await good(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Nothing suits you right now' })).toBeVisible();
  await good(page);
});

test('picks: a bed that fills or frees up changes an open page by itself', async ({ page, browser }, info) => {
  // Its own home in its own city, so this can't disturb a test running beside it.
  const city = info.project.name === 'phone' ? { city: 'Ahmedabad', locality: 'Bopal', pinCode: '380058' } : { city: 'Kolkata', locality: 'Salt Lake', pinCode: '700064' };
  const owner = await db.user.findUniqueOrThrow({ where: { email: 'owner@demo.test' } });
  const home = await db.property.create({ data: {
    ownerId: owner.id, isDemo: true, name: `Demo: Live pick ${info.project.name}`, address: 'Demo address', ...city, genderType: 'COLIVING', food: 'NONE', status: 'APPROVED',
    rooms: { create: { sharing: 1, ac: false, attachedBathroom: true, rentPaise: 900000, depositPaise: 900000, totalBeds: 1, availableBeds: 1 } },
    licences: { create: { type: 'TRADE', number: 'DEMO', file: 'none', mime: 'image/jpeg', expiresOn: new Date(Date.now() + 90 * 86_400_000), checkStatus: 'PASSED', checkedAt: new Date() } },
  } });
  try {
    await signUp(page, `Live ${info.project.name}${Date.now()}`);
    await page.goto('/picks');
    await want(page, `single room in ${city.locality} ${city.city}`);
    await expect(card(page, home.name).getByText('1 bed free')).toBeVisible();
    const boss = await (await browser.newContext()).newPage();
    await boss.goto('/login');
    await boss.getByLabel('Email').fill('owner@demo.test');
    await boss.getByLabel('Password').fill('demo-renttent-only');
    await boss.getByRole('button', { name: 'Log in' }).click();
    const row = boss.getByRole('listitem').filter({ hasText: home.name });
    await row.getByRole('button', { name: /filled/i }).first().click();
    await expect(card(page, home.name).getByText('But: Full right now')).toBeVisible();
    await row.getByRole('button', { name: /vacated/i }).first().click();
    await expect(card(page, home.name).getByText('1 bed free')).toBeVisible();
    await boss.context().close();
  } finally { await db.property.delete({ where: { id: home.id } }); }
});
