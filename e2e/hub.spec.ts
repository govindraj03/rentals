import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';

async function good(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits the screen').toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}
/** A new tenant whose phone says it is in Vyttila, Kochi. */
async function tenant(browser: Browser, viewport: { width: number; height: number } | null, name: string, tag: string, allow = true) {
  const context = await browser.newContext({ viewport, ...(allow && { geolocation: { latitude: 9.9671, longitude: 76.3182 }, permissions: ['geolocation'] }) });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/signup');
  await page.getByLabel('Your name').fill(`${name} ${tag}`);
  await page.getByLabel('Email').fill(`${name}${tag}@example.test`.toLowerCase());
  await page.getByLabel('Mobile number').fill('9877777777');
  await page.getByLabel('Password').fill('demo-renttent-only');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await page.goto('/hub');
  return page;
}
async function join(page: Page, company: string) {
  await page.getByLabel('Company').fill(company);
  await page.getByText('Woman', { exact: true }).click();
  await page.getByLabel(/^I agree to show/).check();
  await page.getByLabel('I’m 18 or older').check();
  await page.getByRole('button', { name: 'Join the hub' }).click();
  await expect(page.getByRole('heading', { name: 'Who lives where' })).toBeVisible();
}

test('two people from one company meet in the hub, and one comes to the other’s party', async ({ browser, viewport }, info) => {
  const tag = `${info.project.name}${Date.now()}`, firm = `Hub Firm ${tag}`;
  const [asha, bela] = await Promise.all([tenant(browser, viewport, 'Asha', tag), tenant(browser, viewport, 'Bela', tag)]);
  const sent: string[] = [];
  asha.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));

  // Nothing works before both permissions are given.
  await asha.getByRole('button', { name: 'Join the hub' }).click();
  await expect(asha.getByText('The hub works only if you agree')).toBeVisible();
  await good(asha);
  await asha.getByRole('button', { name: 'Use my location' }).click();
  await expect(asha.getByText('You seem to be in Vyttila, Kochi.')).toBeVisible();
  await expect(asha.getByLabel('Area', { exact: true })).toHaveValue('Vyttila');
  await join(asha, firm);
  expect(sent.join()).not.toMatch(/9\.96|76\.31/); // The position stayed on the phone.

  await bela.getByLabel('City').selectOption('Kochi');
  await bela.getByLabel('Area', { exact: true }).selectOption('Kaloor');
  await join(bela, firm);
  // Asha's open page changes by itself.
  await expect(asha.getByRole('button', { name: '1 person in Kaloor' })).toBeVisible({ timeout: 5000 });
  await asha.getByRole('button', { name: '1 person in Kaloor' }).click();
  await expect(asha.getByRole('heading', { name: 'People in Kaloor' })).toBeVisible();
  await good(asha);
  await asha.getByRole('button', { name: 'Connect with Bela' }).click();
  await expect(bela.getByText('Wants to connect')).toBeVisible({ timeout: 5000 });
  await bela.getByRole('button', { name: 'Yes, connect' }).click();
  await expect(bela.getByLabel('Your message')).toBeVisible();
  await expect(asha.getByRole('button', { name: /^1 person in Kaloor ?, 1 friend$/ })).toBeVisible({ timeout: 5000 });

  await asha.getByRole('navigation', { name: 'The hub' }).getByRole('link', { name: 'Events' }).click();
  await asha.getByRole('button', { name: 'Host an event' }).click();
  await asha.getByText('Party', { exact: true }).click();
  await asha.getByLabel('Title').fill(`Tea party ${tag}`);
  await asha.getByLabel('What will happen?').fill('Tea, snacks and board games.');
  await asha.getByLabel('Day').fill(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + 3 * 86_400_000));
  await asha.getByLabel('Time').fill('17:30');
  await asha.getByLabel('Exact place').fill('Hidden Cafe, first floor');
  await asha.getByLabel('How many people can come?').fill('5');
  await good(asha);
  await asha.getByRole('button', { name: 'Post event' }).click();
  await expect(asha.getByRole('heading', { name: `Tea party ${tag}` })).toBeVisible();

  await bela.goto('/hub/events');
  const party = bela.getByRole('listitem').filter({ has: bela.getByRole('heading', { name: `Tea party ${tag}` }) });
  await expect(party.getByText('5:30 pm')).toBeVisible();
  await expect(bela.getByText('Hidden Cafe')).toHaveCount(0);
  await party.getByRole('button', { name: /^Ask to come/ }).click();
  await asha.getByRole('button', { name: 'Say yes to Bela' }).click({ timeout: 5000 });
  await expect(party.getByText('Exact place: Hidden Cafe, first floor')).toBeVisible({ timeout: 5000 });
  await good(bela);
  await good(asha);

  await bela.getByRole('button', { name: 'Leave the hub' }).click();
  await bela.getByRole('button', { name: 'Yes, leave and delete' }).click();
  await expect(bela.getByRole('heading', { name: 'Join the hub' })).toBeVisible();
});

test('someone whose phone doesn’t share a location can still choose an area', async ({ browser, viewport }, info) => {
  const page = await tenant(browser, viewport, 'Chitra', `${info.project.name}${Date.now()}`, false);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText('Your phone didn’t share its location. Choose your area instead.')).toBeVisible();
});
