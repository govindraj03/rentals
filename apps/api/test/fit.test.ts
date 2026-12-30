import type { FiltersInput } from '../src/properties/filters';
import { bestRoom, byFit, fit, type Home, type Room } from '../src/properties/fit';

const home = (extra: Partial<Home> = {}): Home => ({ locality: 'Hebbal', pinCode: '560024', nearby: ['Hebbal Lake'], genderType: 'WOMEN', food: 'VEG', kind: 'PG', furnishing: 'FULL', amenities: ['Wi-Fi', 'Lift'], all: 'test home 1 lake road hebbal bengaluru 560024 hebbal lake', ...extra });
const room = (rupees: number, extra: Partial<Room> = {}): Room => ({ sharing: 2, ac: false, allInPaise: rupees * 100, availableBeds: 1, freeOn: [], ...extra });
/** The names of the homes that would be picked, best first. */
const order = (w: FiltersInput, homes: Record<string, [Partial<Home>, ...Room[]]>) =>
  Object.entries(homes).flatMap(([name, [h, ...rooms]]) => { const b = bestRoom(home(h), rooms, w); return b ? [{ ...b, name }] : []; }).sort(byFit).map((b) => b.name);
const full = { availableBeds: 0 };

test('a home far over the price comes after a slightly worse one within it, and one that costs far more is never picked', () => {
  const w = { max: 10_000, locality: 'Hebbal', ac: '1', sharing: 2, has: ['Wi-Fi', 'Lift'] } as const;
  expect(order({ ...w, has: [...w.has] }, {
    muchTooDear: [{}, room(15_001, { ac: true })],
    farOver: [{}, room(13_000, { ac: true })],
    otherArea: [{ locality: 'Hennur' }, room(9_000, { ac: true })],
    noAc: [{}, room(9_000)],
    justOver: [{}, room(10_200, { ac: true })],
    exact: [{}, room(9_900, { ac: true })],
  })).toEqual(['exact', 'justOver', 'noAc', 'otherArea', 'farOver']);
});

test('a long list of facilities can’t outweigh the price', () => {
  const has = ['Wi-Fi', 'Lift', 'Fridge', 'Housekeeping', 'Study room', 'Gym corner'];
  expect(order({ max: 10_000, locality: 'Hebbal', has }, { dear: [{ amenities: has }, room(13_000)], plain: [{ amenities: ['Wi-Fi', 'Lift'] }, room(9_000)] })).toEqual(['plain', 'dear']);
});

test('a free bed leads, then a bed with a date, then a full home', () => {
  expect(order({ locality: 'Hebbal', sharing: 2 }, {
    full: [{}, room(5_000, full)], soon: [{}, room(5_000, { ...full, freeOn: ['2030-01-10'] })], free: [{ }, room(9_000, { sharing: 3 })],
  })).toEqual(['free', 'soon', 'full']);
});

test('with a moving date, a bed expected in time counts, and one after it doesn’t', () => {
  const w = { locality: 'Hebbal', by: '2030-01-15' };
  const inTime = room(5_000, { ...full, freeOn: ['2030-01-15'] }), late = room(4_000, { ...full, freeOn: ['2030-01-16'] });
  expect(order(w, { late: [{}, late], inTime: [{}, inTime], free: [{}, room(9_000)] })).toEqual(['free', 'inTime', 'late']);
  expect(fit(home(), inTime, w)!.good).toEqual(['A bed is expected by your date', 'In Hebbal']);
  expect(fit(home(), late, w)!.off).toEqual(['The next bed is expected after your date']);
});

test('someone who needs a bed now is told when there is one, and isn’t offered a full home that has nothing else for them', () => {
  expect(fit(home(), room(9_000), { available: '1' })!.good).toEqual(['A bed is free now']);
  expect(fit(home(), room(9_000, full), { city: 'Bengaluru', available: '1' })).toBeNull();
  expect(fit(home(), room(9_000, full), { locality: 'Hebbal', available: '1' })!.off).toEqual(['Full right now']);
});

test('the best room in a home is the one shown', () => {
  const single = room(14_000, { sharing: 1, ac: true }), shared = room(8_000), threes = room(6_000, { sharing: 3 });
  expect(bestRoom(home(), [threes, shared, single], { sharing: 1, ac: '1' })!.room).toBe(single);
  expect(bestRoom(home(), [threes, shared, single], { sharing: 2 })!.room).toBe(shared);
  expect(bestRoom(home(), [threes, shared, single], { locality: 'Hebbal' })!.room).toBe(threes);
  expect(bestRoom(home(), [{ ...single, availableBeds: 0 }, shared], { sharing: 1, locality: 'Hebbal' })!.room).toBe(shared);
});

test('a home that meets less than half of what was asked is not a pick', () => {
  expect(fit(home({ locality: 'Hennur' }), room(9_000), { locality: 'Hebbal' })).toBeNull();
  expect(fit(home({ locality: 'Hennur' }), room(9_000), { locality: 'Hebbal', sharing: 2 })).toBeNull();
  expect(fit(home({ locality: 'Hennur' }), room(9_000), { locality: 'Hebbal', max: 9_000 })).not.toBeNull();
  expect(fit(home(), room(9_000), {})).toBeNull();
  expect(fit(home(), room(9_000), { city: 'Bengaluru' })).toMatchObject({ good: ['In Bengaluru'], off: [] });
});

test('the lowest price counts, and the line about price never says two things', () => {
  const w = { min: 8_000, max: 10_000 };
  expect(fit(home(), room(9_000), w)!.good).toEqual(['Between ₹8,000 and ₹10,000']);
  expect(fit(home(), room(7_500), w)).toMatchObject({ good: [], off: ['₹500 under your lowest price'] });
  expect(fit(home(), room(10_000.5), w)!.off).toEqual(['₹1 over your price']);
  expect(order(w, { under: [{}, room(7_500)], within: [{}, room(9_500)] })).toEqual(['within', 'under']);
  expect(fit(home(), room(9_000), { min: 8_000 })!.good).toEqual(['₹8,000 or more']);
  expect(fit(home(), room(7_000), { min: 8_000 })).toBeNull();
});

test('reasons come from the listing and say what is there', () => {
  const off = (h: Partial<Home>, w: FiltersInput) => fit(home(h), room(9_000), { max: 9_000, sharing: 2, ...w })!.off;
  expect(off({ locality: 'Hennur' }, { locality: 'Hebbal' })).toEqual(['In Hennur, not Hebbal']);
  expect(off({ genderType: 'COLIVING' }, { gender: 'WOMEN' })).toEqual(['Co-living, not women only']);
  expect(off({ food: 'BOTH' }, { food: 'VEG' })).toEqual(['Serves non-veg food too']);
  expect(off({}, { food: 'BOTH' })).toEqual(['Veg food only']);
  expect(off({}, { food: 'NONE' })).toEqual(['Food is served']);
  expect(off({}, { q: '560045' })).toEqual(['PIN code 560024, not 560045']);
  expect(off({}, { q: 'infosys' })).toEqual(['Doesn’t mention “infosys”']);
  expect(off({}, { has: ['Wi-Fi', 'Fridge', 'Gym corner'] })).toEqual(['No Fridge or Gym corner listed']);
  expect(fit(home(), room(9_000), { q: 'hebbal lake' })!.good).toEqual(['Near Hebbal Lake']);
  expect(fit(home(), room(9_000), { q: 'lake road' })!.good).toEqual(['Mentions “lake road”']); // On its street, which isn't the same as near a place.
});

test('a card keeps to three of each, never leaves out a big problem, and counts the rest', () => {
  const w: FiltersInput = { max: 9_000, locality: 'Hebbal', gender: 'WOMEN', q: 'hebbal', sharing: 1, ac: '1', food: 'BOTH', kind: 'PG', furnishing: 'FULL', has: ['Wi-Fi', 'Lift'] };
  const a = fit(home({ locality: 'Hennur' }), room(9_500, full), w)!;
  expect(a.off).toEqual(['₹500 over your price', 'Full right now', 'In Hennur, not Hebbal']);
  expect(a.good).toHaveLength(3);
  expect(a.more).toBe(3);
  const b = fit(home({ locality: 'Hennur', genderType: 'COLIVING' }), room(9_500, { ...full, sharing: 1, ac: true }), w)!;
  expect(b.off).toEqual(['₹500 over your price', 'Full right now', 'In Hennur, not Hebbal', 'Co-living, not women only']);
  expect(b.more).toBe(1);
});
