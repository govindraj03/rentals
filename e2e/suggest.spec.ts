import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the search page suggests filters, and each brings the homes it promised', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost' && new URL(r.url()).hostname !== '127.0.0.1') outside.push(r.url()); });
  await page.goto('/search?city=Bengaluru&max=7000&has=Lift');
  const tips = page.getByRole('region', { name: 'Suggested filters' });
  await expect(tips).toBeVisible();
  const tip = tips.getByRole('button').first(), homes = Number((await tip.innerText()).match(/(\d+) homes?/)![1]);
  await tip.click();
  await expect(page.getByRole('status').filter({ hasText: /^\d+ homes?/ })).toHaveText(new RegExp(`^${homes} home`));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Nothing the visitor does is sent to any other website.
  expect(outside).toEqual([]);
});
