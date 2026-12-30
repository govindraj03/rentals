import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());
const PASSWORD = 'demo-renttent-only';

async function good(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits the screen').toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}
/** A cheap, full home of its own, so the tests that run at the same time don't change each other's beds. */
async function fullHome(name: string) {
  const { ownerId, photos, licences } = await db.property.findFirstOrThrow({ where: { name: 'Demo: Lakeside Rooms' }, include: { photos: true, licences: { where: { type: 'TRADE' } } } });
  return db.property.create({ include: { rooms: true }, data: {
    ownerId, name, isDemo: true, status: 'APPROVED', city: 'Bengaluru', locality: 'Hebbal', address: 'Demo address', pinCode: '560024', genderType: 'COLIVING', food: 'NONE', description: 'Made for a test.',
    rooms: { create: { sharing: 2, ac: false, attachedBathroom: true, rentPaise: 1000_00, depositPaise: 0, totalBeds: 3, availableBeds: 0 } },
    photos: { create: photos.map(({ file, takenOn, takenBy, position }) => ({ file, takenOn, takenBy, position })) },
    licences: { create: licences.map(({ type, number, file, mime, expiresOn, checkStatus, checkedAt }) => ({ type, number, file, mime, expiresOn, checkStatus, checkedAt })) },
  } });
}

test('a freed bed shows by itself on every open page, and tells the tenant who asked', async ({ page, browser, viewport }, info) => {
  const tag = `${info.project.name}${Date.now()}`;
  const name = `Demo: Full ${tag}`;
  const home = await fullHome(name);
  const [list, front, owner] = await Promise.all([0, 1, 2].map(async () => (await browser.newContext({ viewport })).newPage()));
  try {
    // Signing up on the way to asking.
    await page.goto(`/home/${home.id}`);
    await expect(page.getByRole('button', { name: 'Book a free visit' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Tell me when a bed is free' }).click();
    await page.getByRole('link', { name: 'Create an account' }).click();
    await page.getByLabel('Your name').fill(`Waiting ${tag}`);
    await page.getByLabel('Email').fill(`wait${tag}@example.test`);
    await page.getByLabel('Mobile number').fill('9877777777');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL(/\/home\//);
    const tell = page.getByRole('button', { name: 'Tell me when a bed is free' });
    const cancel = page.getByRole('button', { name: 'We’ll email you. Cancel' });
    await good(page);
    await tell.click();
    await expect(cancel).toBeVisible();
    await cancel.click();
    await tell.click();
    await expect(cancel).toBeVisible();
    await page.reload();
    await expect(cancel).toBeVisible();
    await good(page);

    await list.goto('/search?q=Hebbal&available=1');
    await expect(list.getByText(/^\d+ homes? with a free bed now/)).toBeVisible();
    await front.goto('/');
    await expect(front.getByRole('heading', { name: 'Homes with free beds' })).toBeVisible();
    await owner.goto('/login');
    await owner.getByLabel('Email').fill('owner@demo.test');
    await owner.getByLabel('Password').fill(PASSWORD);
    await owner.getByRole('button', { name: 'Log in' }).click();
    const card = owner.getByRole('listitem').filter({ has: owner.getByRole('heading', { name }) });
    const [inList, inFront] = [list, front].map((p) => p.getByRole('link', { name }).first());
    await expect(card).toBeVisible();
    for (const p of [inList, inFront]) await expect(p).toHaveCount(0);

    await card.getByRole('button', { name: /^Bed vacated/ }).click();
    await expect(page.getByRole('button', { name: 'Book a free visit' })).toBeVisible({ timeout: 3000 });
    await expect(tell).toHaveCount(0);
    for (const p of [inList, inFront]) await expect(p).toBeVisible({ timeout: 3000 });
    const mails = await (await page.request.get('/api/dev/emails')).json() as { to: string; subject: string }[];
    expect(mails.filter((m) => m.to === `wait${tag}@example.test`).map((m) => m.subject)).toEqual([`A bed is free at ${name}`]);

    // It fills up again while they are choosing a time.
    await page.getByRole('button', { name: 'Book a free visit' }).click();
    await expect(page.getByRole('button', { name: 'Ask to visit' })).toBeVisible();
    await card.getByRole('button', { name: /^Bed filled/ }).click();
    await expect(page.getByText('The last free bed here has just been taken.')).toBeVisible({ timeout: 3000 });
    await good(page);
    await page.getByRole('button', { name: 'Back to the home' }).click();
    await expect(tell).toBeVisible(); // They were told once, so they can ask again.
    for (const p of [inList, inFront]) await expect(p).toHaveCount(0, { timeout: 3000 });
  } finally {
    await db.property.delete({ where: { id: home.id } });
    await Promise.all([list, front, owner].map((p) => p.context().close()));
  }
});

test('the free bed switch is beside the results, and stays in the address', async ({ page }) => {
  await page.goto('/search?q=Hennur');
  const full = page.getByRole('link', { name: 'Demo: Hennur Green' });
  await expect(full).toBeVisible();
  await expect(page.getByText(/^1 home, none with a free bed now/)).toBeVisible();
  await good(page);
  const only = page.getByLabel('Only homes with a free bed now');
  await expect(only).toHaveCount(1);
  await only.click(); // It ticks once the address has changed, which is too late for check().
  await expect(page).toHaveURL('/search?q=Hennur&available=1');
  await expect(page.getByRole('heading', { name: 'No home fits all of that' })).toBeVisible();
  await expect(full).toHaveCount(0);
  await page.reload();
  await expect(only).toBeChecked();
  await good(page);
  await page.getByRole('button', { name: 'Include homes that are full' }).click();
  await expect(full).toBeVisible();
  await expect(only).not.toBeChecked();
});
