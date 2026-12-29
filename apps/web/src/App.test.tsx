import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { App } from './App';

test('an unknown address shows a way back', () => {
  render(<MemoryRouter initialEntries={['/nope']}><App /></MemoryRouter>);
  expect(screen.getByRole('link', { name: /home page/i }).getAttribute('href')).toBe('/');
});
