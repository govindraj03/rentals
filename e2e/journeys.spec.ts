import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { resolve } from 'node:path';

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const PASSWORD = 'demo-renttent-only';
const photo = resolve('e2e/room.jpg');
const inIndia = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + days * 86_400_000);

/** Every page must fit its width, have no accessibility problems axe can find, and log no errors. */
async function good(page: Page) {
  await expect(page.locator('h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits the screen').toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}
async function person(browser: Browser, viewport: { width: number; height: number } | null) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.on('pageerror', (e) => { throw e; });
  return page;
}
async function logIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}
/** Waits until it's done. Opening a page straight away can cancel the request. */
async function logOut(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0);
}
async function signUp(page: Page, path: string, name: string, phone: string) {
  await page.goto(path);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase().replace(/\W/g, '')}@example.test`);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}

test('an owner lists a home, an admin approves it, a tenant visits, moves in and reviews', async ({ browser, viewport }, info) => {
  test.setTimeout(120_000);
  const tag = `${info.project.name}${Date.now()}`;
  const pgName = `Jasmine House ${tag}`;
  const [owner, admin, tenant] = await Promise.all([person(browser, viewport), person(browser, viewport), person(browser, viewport)]);

  // Owner fills in the form.
  await owner.goto('/signup?as=owner');
  await owner.getByRole('button', { name: 'Next: your details' }).click();
  await expect(owner.getByText('Enter how many beds there are.')).toBeVisible();
  await expect(owner.getByLabel('Name of your home')).toBeFocused();
  await good(owner);
  await owner.getByLabel('Name of your home').fill(pgName);
  await owner.getByLabel('City').selectOption('Bengaluru');
  await owner.getByLabel('Locality').selectOption('Sahakar Nagar');
  await owner.getByText('Women only').click();
  await owner.getByLabel('How many beds in total').fill('6');
  await owner.getByRole('button', { name: 'Next: your details' }).click();
  await expect(owner.getByRole('heading', { name: 'Now, your details' })).toBeFocused();
  await good(owner);
  // Going back keeps every answer.
  await owner.getByLabel('Your name').fill(`Owner ${tag}`);
  await owner.goBack();
  await expect(owner.getByLabel('Locality')).toHaveValue('Sahakar Nagar');
  // The server's answer about the home shows on step 1.
  await owner.getByLabel('Name of your home').fill('Call 9876543210');
  await owner.getByRole('button', { name: 'Next: your details' }).click();
  await owner.getByLabel('Email').fill(`owner${tag}@example.test`);
  await owner.getByLabel('Mobile number').fill('9811111111');
  await owner.getByLabel('Password').fill(PASSWORD);
  await owner.getByRole('button', { name: 'Create account' }).click();
  await expect(owner.getByText('Leave out phone numbers and emails.')).toBeVisible();
  await owner.getByLabel('Name of your home').fill(pgName);
  await owner.getByRole('button', { name: 'Next: your details' }).click();
  await expect(owner.getByLabel('Your name')).toHaveValue(`Owner ${tag}`);
  await owner.getByRole('button', { name: 'Create account' }).click();
  await expect(owner.getByRole('heading', { name: pgName })).toBeVisible();
  await owner.getByLabel('Address').fill('12 Lake Road');
  await owner.getByRole('button', { name: 'Save draft' }).click();
  await expect(owner.getByText('Saved.', { exact: true })).toBeVisible();
  await owner.reload();
  await expect(owner.getByLabel('Address')).toHaveValue('12 Lake Road');
  await expect(owner.getByLabel('City')).toHaveValue('Bengaluru');
  await expect(owner.getByLabel('Locality')).toHaveValue('Sahakar Nagar');
  await expect(owner.getByLabel('Women only')).toBeChecked();
  await owner.getByLabel('PIN code').fill('560092');
  await owner.getByText('No food', { exact: true }).click();
  await owner.getByLabel('Describe your home').fill('A quiet house near the lake.');
  await good(owner);
  await owner.getByRole('button', { name: 'Save and continue' }).click();

  await owner.getByLabel('Rent a month').fill('9,500');
  await expect(owner.getByText('₹9,500')).toBeVisible();
  await owner.getByLabel('Deposit').fill('19000');
  await owner.getByLabel('Total beds').fill('4');
  await owner.getByLabel('Beds free now').fill('2');
  await expect(owner.getByText('You said your home has 6 beds. The rooms below add up to 4.')).toBeVisible();
  await good(owner);
  await owner.getByRole('button', { name: 'Save and continue' }).click();

  await owner.getByRole('button', { name: 'Add a charge' }).click();
  await owner.getByLabel('What is it for?').fill('Maintenance');
  await owner.getByLabel('Amount').fill('800');
  await expect(owner.getByText('₹10,300')).toBeVisible();
  await good(owner);
  await owner.getByRole('button', { name: 'Save and continue' }).click();

  await owner.getByLabel('Photos').setInputFiles([photo, photo, photo]);
  await owner.getByLabel('Date taken').fill(inIndia(-2));
  await owner.getByRole('button', { name: 'Add photos' }).click();
  await expect(owner.getByRole('img', { name: 'Photo 3' })).toBeVisible();
  await good(owner);
  await owner.getByRole('button', { name: 'Next: Licences' }).click();
  await owner.getByRole('button', { name: 'Upload' }).first().click();
  await owner.getByLabel('Licence number').fill('BBMP-1234');
  await owner.getByLabel('Expiry date').fill(inIndia(200));
  await owner.getByLabel('Document').setInputFiles(photo);
  await owner.getByRole('button', { name: 'Save licence' }).click();
  await expect(owner.getByText('Not checked yet')).toBeVisible();
  await good(owner);
  await owner.getByRole('button', { name: 'Next: Check and send' }).click();
  await owner.getByRole('button', { name: 'Send for checking' }).click();
  await expect(owner.getByText('We have your home')).toBeVisible();

  // Not public yet. The admin checks the licence and approves.
  await tenant.goto('/search?locality=Sahakar+Nagar');
  await expect(tenant.getByText(/^\d+ homes?/)).toBeVisible();
  await expect(tenant.getByText(pgName)).toHaveCount(0);
  await logIn(admin, 'admin@demo.test');
  await admin.getByRole('link', { name: pgName }).click();
  await good(admin);
  const [doc] = await Promise.all([admin.waitForEvent('popup'), admin.getByRole('button', { name: 'Open document' }).click()]);
  await doc.waitForURL(/\/api\/files\/licences\//);
  await doc.close();
  const approve = admin.getByRole('button', { name: 'Approve and put live' });
  await expect(approve).toBeDisabled();
  for (const box of await admin.getByRole('checkbox').all()) await box.check();
  await approve.click();
  await expect(admin.getByText('Live', { exact: true })).toBeVisible();

  // Tenant finds it, signs up on the way, and asks to visit.
  await tenant.reload();
  await tenant.getByRole('link', { name: pgName }).click();
  await expect(tenant.getByRole('heading', { level: 1, name: pgName })).toBeVisible();
  await expect(tenant.getByText('Trade licence checked')).toBeVisible();
  await good(tenant);
  await tenant.getByRole('button', { name: 'Book a free visit' }).click();
  await tenant.getByRole('link', { name: 'Create an account' }).click();
  await tenant.waitForURL('/signup');
  await tenant.getByLabel('Your name').fill('Meera Test');
  await tenant.getByLabel('Email').fill(`tenant${tag}@example.test`);
  await tenant.getByLabel('Mobile number').fill('9822222222');
  await tenant.getByLabel('Password').fill(PASSWORD);
  await tenant.getByRole('button', { name: 'Create account' }).click();
  await tenant.waitForURL(/\/home\//);
  await tenant.getByRole('button', { name: 'Book a free visit' }).click();
  await expect(tenant.getByRole('heading', { name: 'Book a free visit' })).toBeVisible();
  await good(tenant);
  await tenant.getByRole('button', { name: 'Ask to visit' }).click();
  await expect(tenant.getByText('Waiting for owner')).toBeVisible();
  await expect(tenant.getByText('9811111111')).toHaveCount(0);

  // They write to each other, and each message appears by itself.
  await tenant.getByRole('button', { name: /^Message / }).click();
  await tenant.getByLabel('Your message').fill('Is there a study table?');
  await tenant.getByRole('button', { name: 'Send' }).click();
  await owner.goto('/messages');
  await expect(owner.getByRole('link', { name: 'Messages (1)' })).toBeVisible();
  await good(owner);
  await owner.getByRole('link', { name: 'Meera' }).click();
  await expect(owner.getByText('Is there a study table?')).toBeVisible();
  await owner.getByLabel('Your message').fill('Yes, one for each bed.');
  await owner.getByRole('button', { name: 'Send' }).click();
  await expect(tenant.getByText('Yes, one for each bed.')).toBeVisible({ timeout: 4000 });
  await expect(owner.getByRole('link', { name: 'Messages', exact: true })).toBeVisible();
  await good(tenant);
  await tenant.goto('/visits');

  // Owner confirms. Only now do they see each other's numbers.
  await owner.goto('/owner/visits');
  await expect(owner.getByText('9822222222')).toHaveCount(0);
  await good(owner);
  await owner.getByRole('button', { name: 'Confirm visit' }).click();
  await expect(owner.getByText('9822222222')).toBeVisible();
  await tenant.reload();
  await expect(tenant.getByText('9811111111')).toBeVisible();
  const mails = await (await tenant.request.get('/api/dev/emails')).json() as { to: string; subject: string }[];
  expect(mails.find((m) => m.to === `tenant${tag}@example.test`)?.subject).toBe('Your visit is confirmed');

  // A day passes. Both confirm the move-in and one bed goes.
  await db.visit.updateMany({ where: { property: { name: pgName } }, data: { startsAt: new Date(Date.now() - 86_400_000) } });
  await tenant.reload();
  await tenant.getByRole('button', { name: 'I moved in' }).click();
  await tenant.getByRole('button', { name: 'Confirm move-in' }).click();
  await expect(tenant.getByText('Waiting for the owner to confirm')).toBeVisible();
  await owner.reload();
  await owner.getByRole('button', { name: 'Check and confirm move-in' }).click();
  await owner.getByRole('button', { name: 'Confirm move-in', exact: true }).click();
  await expect(owner.getByText('confirmed by both sides')).toBeVisible();
  await owner.goto('/owner');
  await expect(owner.getByText('1 bed free of 4')).toBeVisible();

  await tenant.reload();
  await tenant.getByRole('button', { name: 'Write a review' }).click();
  for (const group of ['Cleanliness', 'Safety', 'Owner', 'Value for money', 'Facilities', 'Getting repairs done', 'Location']) await tenant.getByRole('group', { name: group }).getByText('4', { exact: true }).click();
  await tenant.getByRole('group', { name: 'Getting the deposit back' }).getByText('Not settled yet').click();
  await tenant.getByLabel('What is it like to live there?').fill('Quiet, clean and close to the bus stop.');
  await good(tenant);
  await tenant.getByRole('button', { name: 'Post review' }).click();
  await expect(tenant.getByRole('button', { name: 'Write a review' })).toHaveCount(0);
  await tenant.getByRole('link', { name: pgName }).click();
  await expect(tenant.getByText('Quiet, clean and close to the bus stop.')).toBeVisible();

  // The tenant gives notice, and the date shows on the calendar.
  await tenant.goto('/visits');
  await tenant.getByRole('button', { name: 'I’m leaving soon' }).click();
  await tenant.getByLabel('Leaving date').fill(inIndia(40));
  await good(tenant);
  await tenant.getByRole('button', { name: 'Save the date' }).click();
  await expect(tenant.getByText('You are leaving on')).toBeVisible();
  await expect(owner.getByText('From a tenant’s notice.')).toBeVisible();

  // The tenant leaves, and the owner's open page shows the bed as free by itself.
  await tenant.goto('/visits');
  await tenant.getByRole('button', { name: 'I moved out' }).click();
  await tenant.getByRole('button', { name: 'Yes, free the bed' }).click();
  await expect(tenant.getByText('Moved out', { exact: true })).toBeVisible();
  await good(tenant);
  await expect(owner.getByText('2 beds free of 4')).toBeVisible();

  // Admin records the fee.
  await admin.goto('/admin/move-ins');
  const row = admin.getByRole('listitem').filter({ hasText: pgName });
  await row.getByLabel('Success fee').fill('2000');
  await row.getByRole('button', { name: 'Save fee' }).click();
  await expect(row.getByText('Saved', { exact: true })).toBeVisible();
});

test('filters live in the address, so a search can be shared and survives a reload', async ({ page, viewport }) => {
  await page.goto('/');
  await good(page);
  await page.getByLabel('City').selectOption('Bengaluru');
  await page.getByLabel('Locality').selectOption('Nagavara');
  await page.getByLabel('Most you’ll pay a month').selectOption('13000');
  await page.getByRole('button', { name: 'Find a home' }).click();
  await expect(page).toHaveURL('/search?city=Bengaluru&locality=Nagavara&max=13000');
  await expect(page.getByRole('link', { name: 'Demo: Rain Tree House' })).toBeVisible();
  await expect(page.getByText('Expired Licence')).toHaveCount(0);
  const small = viewport!.width < 1024;
  if (small) await page.getByRole('button', { name: 'More filters' }).click();
  await page.getByText('Men only', { exact: true }).last().click();
  if (small) await page.getByRole('button', { name: /^Show/ }).click();
  await expect(page).toHaveURL(/gender=MEN/);
  await expect(page.getByRole('heading', { name: 'No home fits all of that' })).toBeVisible();
  await good(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No home fits all of that' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByText(/^\d+ homes/)).toBeVisible();
  await good(page);
  // Another city shows only its own homes, and an area from the old city isn't kept.
  await page.getByLabel('City').selectOption('Hyderabad');
  await expect(page.getByRole('heading', { level: 1, name: 'Homes in Hyderabad' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Demo: Gachibowli Nest' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Demo: Rain Tree House' })).toHaveCount(0);
});

test('a very long name wraps instead of widening the page', async ({ page }) => {
  const long = 'Srilakshmivenkateshwaranilayamladiespayingguestaccommodation';
  const { id } = await db.property.findFirstOrThrow({ where: { licences: { some: { number: 'DEMO-TRADE-007' } } } });
  await db.property.update({ where: { id }, data: { name: long } });
  await logIn(page, 'admin@demo.test');
  for (const path of ['/admin', `/admin/home/${id}`]) {
    await page.goto(path);
    await expect(page.getByText(long).first()).toBeVisible();
    await good(page);
  }
  await logOut(page);
  await logIn(page, 'owner@demo.test');
  await expect(page.getByText(long)).toBeVisible();
  await good(page);
  await page.goto(`/owner/home/${id}/basics`);
  await expect(page.getByRole('heading', { level: 1, name: long })).toBeVisible();
  await good(page);
});

test('a home with an expired trade licence is never called live', async ({ page }) => {
  const { id } = await db.property.findFirstOrThrow({ where: { name: 'Demo: Expired Licence Home' } });
  await logIn(page, 'owner@demo.test');
  await expect(page.getByRole('heading', { level: 1, name: 'My homes' })).toBeVisible();
  await page.goto(`/owner/home/${id}/rooms`);
  await expect(page.getByText('Hidden', { exact: true })).toBeVisible();
  await expect(page.getByText('Live', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').getByText('Saved.', { exact: true })).toBeVisible();
});

test('the sharing choices stay on one line on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/search');
  const sharing = page.getByRole('group', { name: 'Sharing' });
  const top = async (name: string) => (await sharing.locator('label', { hasText: name }).boundingBox())!.y;
  expect(await top('4')).toBe(await top('Any'));
});

test('a bed filled or vacated shows on a page someone already has open', async ({ page, browser }, info) => {
  // Each width uses its own home, because both run at the same time.
  const name = info.project.name === 'phone' ? 'Demo: Rain Tree House' : 'Demo: Lakeside Rooms';
  const pg = await db.property.findFirstOrThrow({ where: { name }, include: { rooms: { orderBy: { rentPaise: 'asc' } } } });
  const visitor = await browser.newPage();
  await visitor.goto(`/home/${pg.id}`);
  const count = (n: number) => visitor.getByText(new RegExp(`^${n} beds? free of ${pg.rooms[0].totalBeds}\\b`)).first();
  const free = pg.rooms[0].availableBeds;
  await expect(count(free)).toBeVisible();
  await logIn(page, 'owner@demo.test');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
  await card.getByRole('button', { name: /^Bed filled/ }).first().click();
  await expect(count(free - 1)).toBeVisible({ timeout: 3000 });
  await card.getByRole('button', { name: /^Bed vacated/ }).first().click();
  await expect(count(free)).toBeVisible({ timeout: 3000 });
  await good(page);
  await visitor.close();
});

test('a tenant saves two homes, compares them, and reports one', async ({ page, browser, viewport }, info) => {
  await signUp(page, '/signup', `Compare ${info.project.name}${Date.now()}`, '9833333333');
  for (const name of ['Demo: Rain Tree House', 'Demo: HBR Courtyard']) {
    await page.goto(`/search?q=${encodeURIComponent(name.slice(6))}`);
    await page.getByRole('link', { name }).click();
    await page.getByRole('button', { name: 'Save for later' }).first().click();
    await expect(page.getByRole('button', { name: 'Saved. Remove' }).first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'Month after' }).click();
  await good(page);
  await page.getByRole('button', { name: 'Report this home' }).click();
  await page.getByLabel('What is wrong?').fill(`The photos look old ${info.project.name}`);
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thank you. A person on our team')).toBeVisible();
  await page.goto('/saved');
  await page.getByLabel('Demo: Rain Tree House').check();
  await page.getByLabel('Demo: HBR Courtyard').check();
  await good(page);
  await page.getByRole('link', { name: 'Compare 2 homes' }).click();
  await expect(page.getByRole('row', { name: /^Deposit/ })).toContainText('₹15,600');
  await good(page);
  await page.goto('/profile');
  await good(page);
  await page.getByLabel('Your name').fill('Changed Name');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  const admin = await person(browser, viewport);
  await logIn(admin, 'admin@demo.test');
  await admin.goto('/admin/reports');
  const row = admin.getByRole('listitem').filter({ hasText: `The photos look old ${info.project.name}` });
  await expect(row).toBeVisible();
  await good(admin);
  await row.getByRole('button', { name: 'Dealt with' }).click();
  await expect(row).toHaveCount(0);
});

test('two tenants find each other as roommates and both say yes before they can talk', async ({ browser, viewport }, info) => {
  const tag = `${info.project.name}${Date.now()}`;
  const [asha, bela] = await Promise.all([person(browser, viewport), person(browser, viewport)]);
  const look = async (p: Page) => {
    await p.getByText('Woman', { exact: true }).click();
    await p.getByLabel('City').selectOption('Kochi');
    await p.getByLabel('Kakkanad').check();
    await p.getByLabel('Most you’ll pay a month').fill('9,000');
    await p.getByText('Veg only').click();
    await p.getByRole('group', { name: 'Do you smoke?' }).getByText('No', { exact: true }).click();
    await p.getByText('Early start').click();
    await p.getByLabel('Use where I work').check();
    await p.getByLabel('Company', { exact: true }).fill(`Firm ${tag}`);
    await p.getByLabel(/^I’m 18 or older/).check();
    await good(p);
    await p.getByRole('button', { name: 'Start looking' }).click();
    await expect(p.getByRole('heading', { name: 'People looking in Kochi' })).toBeVisible();
  };
  await signUp(asha, '/signup', `Asha ${tag}`, '9844444444');
  await asha.goto('/roommates');
  await look(asha);
  await signUp(bela, '/signup', `Bela ${tag}`, '9855555555');
  // Bela opens Asha's invite link.
  await bela.goto(new URL(await asha.getByLabel('Your invite link').inputValue()).pathname + new URL(await asha.getByLabel('Your invite link').inputValue()).search);
  await look(bela);
  await expect(bela.getByRole('heading', { name: 'You were invited' })).toBeVisible();
  await expect(bela.getByText(`Works at Firm ${tag} too`)).toBeVisible();
  await good(bela);
  await bela.getByRole('button', { name: 'Ask Asha to talk' }).first().click();
  // Asha's open page changes by itself.
  await expect(asha.getByText('Wants to talk')).toBeVisible({ timeout: 5000 });
  await good(asha);
  await asha.getByRole('button', { name: 'Yes, let’s talk' }).click();
  await expect(asha.getByText('You both agreed to talk')).toBeVisible();
  await asha.getByLabel('Your message').fill('Hello Bela');
  await asha.getByRole('button', { name: 'Send' }).click();
  await expect(bela.getByRole('link', { name: 'Messages (1)' })).toBeVisible({ timeout: 5000 });
  await asha.goto('/roommates');
  await asha.getByRole('button', { name: 'Delete my details' }).click();
  await asha.getByRole('button', { name: 'Yes, delete my details' }).click();
  await expect(asha.getByRole('heading', { name: 'Find a roommate' })).toBeVisible();
});

test('someone says what they want, sees it as filters, and keeps homes picked for them', async ({ page }, info) => {
  await signUp(page, '/signup', `Picks ${info.project.name}${Date.now()}`, '9866666666');
  await page.goto('/');
  const box = page.getByLabel('Say what you want in your own words');
  await box.fill('hello');
  await page.getByRole('button', { name: 'Find it for me' }).click();
  await expect(page.getByText('We couldn’t find a city').first()).toBeVisible();
  await good(page);
  await box.fill('three sharing in Nagavara under 13,000 with wifi');
  await page.getByRole('button', { name: 'Find it for me' }).click();
  await expect(page).toHaveURL(/locality=Nagavara/);
  await expect(page.getByLabel('Locality')).toHaveValue('Nagavara');
  await expect(page.getByText('We set the filters from what you wrote.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Demo: Rain Tree House' })).toBeVisible();
  await good(page);
  await page.getByRole('link', { name: 'Keep picking homes like this for me' }).click();
  await good(page);
  await page.getByRole('button', { name: 'Pick homes for me' }).click();
  const first = page.getByRole('main').getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Demo: Rain Tree House' }) });
  await expect(first.getByText('In Nagavara', { exact: true })).toBeVisible();
  await good(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Picked for you' })).toBeVisible();
  await good(page);
  await page.goto('/picks');
  await page.getByRole('button', { name: 'Delete this' }).click();
  await expect(page.getByRole('button', { name: 'Pick homes for me' })).toBeVisible();
});

test('people are kept out of pages that aren’t theirs', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(page).toHaveURL('/login');
  await logIn(page, 'tenant@demo.test');
  await expect(page).toHaveURL('/visits');
  for (const path of ['/admin', '/owner']) { await page.goto(path); await expect(page).toHaveURL('/visits'); }
});

test('the remaining pages fit and are accessible', async ({ page }) => {
  for (const path of ['/login', '/signup', '/forgot-password', '/for-owners', '/privacy', '/nope', '/home/nope']) { await page.goto(path); if (path !== '/home/nope') await good(page); else await expect(page.getByRole('heading', { name: 'This home isn’t listed right now' })).toBeVisible(); }
  await logIn(page, 'admin@demo.test');
  for (const path of ['/admin', '/admin/numbers', '/admin/move-ins', '/admin/reviews', '/admin/users', '/admin/log']) { await page.goto(path); await expect(page.getByText('Loading…')).toHaveCount(0); await good(page); }
  await logOut(page);
  await logIn(page, 'owner@demo.test');
  await good(page);
});

test('registering as an owner starts again after a reload, and another home can be added later', async ({ page }, info) => {
  await page.goto('/signup');
  await page.getByText('List my home').click();
  await expect(page.getByRole('heading', { name: 'Tell us about your home' })).toBeVisible();
  await page.goto('/signup?as=owner&step=2');
  await expect(page.getByRole('heading', { name: 'Tell us about your home' })).toBeVisible();
  await page.getByRole('link', { name: 'Create a tenant account' }).click();
  await expect(page.getByLabel('Find a home')).toBeChecked();
  await logIn(page, 'owner@demo.test');
  await page.getByRole('link', { name: 'Add a home' }).click();
  await page.getByLabel('Name of your home').fill(`Second House ${info.project.name}`);
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByRole('heading', { name: `Second House ${info.project.name}` })).toBeVisible();
});

test('someone can delete their account, and can’t log in afterwards', async ({ page }, info) => {
  const name = `Leaver ${info.project.name}${Date.now()}`;
  await signUp(page, '/signup', name, '9877777777');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('heading', { name: 'What we keep' })).toBeVisible();
  await good(page);
  await page.getByLabel('Your password').fill('wrong password');
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByText('That isn’t your password.')).toBeVisible();
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible();
  await good(page);
  await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByLabel('Email').fill(`${name.toLowerCase().replace(/\W/g, '')}@example.test`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
});
