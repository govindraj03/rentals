import { expect, test } from 'vitest';
import { day, rupees } from './format';

test('paise show as rupees with Indian commas', () => {
  expect(rupees(1130000)).toBe('₹11,300');
  expect(rupees(15000000)).toBe('₹1,50,000');
  expect(rupees(99950)).toBe('₹999.5');
});
test('dates are shown in India time', () => expect(day('2026-12-31T20:00:00Z')).toBe('1 Jan 2027'));
