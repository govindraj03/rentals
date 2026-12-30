import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromium = '/opt/pw-browsers/chromium';
const port = process.env.E2E_PORT || '3100';
const url = `http://localhost:${port}`;
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: url, screenshot: 'only-on-failure', launchOptions: existsSync(chromium) ? { executablePath: chromium } : {} },
  projects: [
    { name: 'phone', use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
  ],
  webServer: {
    command: 'node dist/scripts/seed.js && node dist/main.js',
    cwd: 'apps/api',
    env: { ...process.env as Record<string, string>, PORT: port, WEB_ORIGIN: url, WEB_DIST: '../web/dist', ANTHROPIC_API_KEY: '' },
    url: `${url}/api/health`,
  },
});
