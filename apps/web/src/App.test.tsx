import apiCities from '../../api/src/properties/cities.ts?raw';
import webCities from './lib/cities.ts?raw';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';

const answers: Record<string, { status?: number; body: unknown }> = {};
beforeEach(() => {
  window.scrollTo = () => {};
  answers['GET /api/auth/me'] = { body: { user: null } };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body } = answers[`${init?.method} ${url}`] ?? { status: 404, body: { message: 'Not found' } };
    return new Response(JSON.stringify(body), { status });
  }));
});
afterEach(cleanup);
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

test('an unknown address shows a way back', async () => {
  open('/nope');
  expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe('/');
});

test('sign-up shows the server’s message beside the right field', async () => {
  answers['POST /api/auth/signup/tenant'] = { status: 400, body: { message: 'Enter a 10-digit Indian mobile number.', fields: { phone: 'Enter a 10-digit Indian mobile number.' } } };
  open('/signup');
  await userEvent.click(await screen.findByRole('button', { name: 'Create account' }));
  expect((await screen.findByText('Enter a 10-digit Indian mobile number.')).id).toBe(screen.getByLabelText('Mobile number').getAttribute('aria-describedby')?.split(' ')[1]);
});

test('the website and the API have the same list of cities', () => { expect(webCities).toBe(apiCities); });
