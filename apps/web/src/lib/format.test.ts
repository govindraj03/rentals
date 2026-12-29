import { expect, test } from 'vitest';
import { allIn, day, rupees, toPaise } from './format';

test('paise show as rupees with Indian commas', () => {
  expect(rupees(1130000)).toBe('₹11,300');
  expect(rupees(15000000)).toBe('₹1,50,000');
  expect(rupees(99950)).toBe('₹999.5');
});
test('dates are shown in India time', () => expect(day('2026-12-31T20:00:00Z')).toBe('1 Jan 2027'));
test('all-in is rent plus compulsory monthly charges only', () => {
  expect(allIn(950000, [
    { amountPaise: 250000, compulsory: true, frequency: 'MONTHLY' }, { amountPaise: 60000, compulsory: false, frequency: 'MONTHLY' }, { amountPaise: 100000, compulsory: true, frequency: 'ONE_TIME' },
  ])).toBe(1200000);
});
test('typed rupees become whole paise', () => {
  expect(toPaise('₹9,500')).toBe(950000);
  expect(toPaise('19.99')).toBe(1999);
  expect(toPaise('')).toBeNaN();
  expect(toPaise('nine')).toBeNaN();
});
