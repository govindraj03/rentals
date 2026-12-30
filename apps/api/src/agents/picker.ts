import type { Food, Furnishing, GenderType, PropertyKind } from '@prisma/client';
import type { FiltersInput } from '../properties/filters';

export type Home = { locality: string; pinCode: string; nearby: string[]; genderType: GenderType | null; food: Food | null; kind: PropertyKind; furnishing: Furnishing | null; amenities: string[]; all: string };
export type Room = { sharing: number; ac: boolean; allInPaise: number; availableBeds: number; freeOn: string[] };

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const SHARING = ['', 'Single room', 'Two sharing', 'Three sharing', 'Four sharing'];
export const GENDER = { WOMEN: 'Women only', MEN: 'Men only', COLIVING: 'Co-living' };
export const FOOD = { NONE: 'No food', VEG: 'Veg food', BOTH: 'Veg and non-veg food' };
export const KIND = { PG: 'Shared home', HOSTEL: 'Hostel', BHK1: '1 BHK flat', BHK2: '2 BHK flat', BHK3: '3 BHK flat', HOUSE: 'Independent house' };
export const FURNISHING = { FULL: 'Fully furnished', SEMI: 'Semi-furnished', NONE: 'Unfurnished' };
/** The most reasons of each sort on a card, so it stays readable on a phone. */
const SHOWN = 3;

const small = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
/** "Lift", "Lift and Fridge", or "Lift, Fridge and 3 more". */
const list = (all: string[], join: string) => (all.length > 3 ? `${all.slice(0, 2).join(', ')} ${join} ${all.length - 2} more` : all.join(', ').replace(/, ([^,]*)$/, ` ${join} $1`));
/** How a home's food differs from what was asked. */
function otherFood(wanted: Food, has: Food | null) {
  if (!has) return 'Food not stated';
  if (wanted === 'NONE') return 'Food is served';
  if (has === 'NONE') return 'No food';
  return has === 'BOTH' ? 'Serves non-veg food too' : 'Veg food only';
}

/**
 * What fits and what doesn't, from the listing's own facts. Nobody writes these by hand, so nothing here can be made up.
 *
 * Each wish counts 3 (price, a bed in time, area, place, who can stay, facilities) or 2 (the rest), and `missed` adds up what this room lacks.
 * A room is a pick only if it meets at least half of what was asked, and costs no more than half as much again. Otherwise this is null.
 * `blocked` is above 0 when they couldn't take the room as things are: it's full, or far over their price. Those come last.
 */
export function fit(home: Home, room: Room, w: FiltersInput) {
  const good: string[] = [], big: string[] = [], minor: string[] = [];
  let asked = 0, missed = 0, blocked = 0;
  const say = (counts: 2 | 3, misses: number, yes: string, no: string) => {
    asked += counts; missed += misses;
    if (!misses) good.push(yes); else (counts === 3 ? big : minor).push(no);
  };
  const rent = room.allInPaise / 100, over = w.max ? rent - w.max : 0, under = w.min ? w.min - rent : 0;
  if (w.max && over > w.max / 2) return null;
  if (w.max && over > w.max / 4) blocked += 2;
  if (w.max && over > 0) say(3, over > w.max / 10 ? 3 : 1, '', `${rupees(Math.ceil(over))} over your price`);
  else if (under > 0) say(3, w.max ? 1 : 3, '', `${rupees(Math.ceil(under))} under your lowest price`);
  else if (w.max) say(3, 0, w.min ? `Between ${rupees(w.min)} and ${rupees(w.max)}` : `Within ${rupees(w.max)}`, '');
  else if (w.min) say(3, 0, `${rupees(w.min)} or more`, '');

  const next = room.freeOn[0], wantsBed = !!w.available || !!w.by;
  if (room.availableBeds > 0) { if (wantsBed) say(3, 0, 'A bed is free now', ''); }
  else if (w.by && next && next <= w.by) { good.push('A bed is expected by your date'); asked += 3; missed += 1; }
  else {
    blocked += next ? 1 : 2;
    big.push(!next ? 'Full right now' : w.by ? 'The next bed is expected after your date' : 'Full now');
    if (wantsBed) { asked += 3; missed += 3; }
  }
  if (w.locality) say(3, home.locality === w.locality ? 0 : 3, `In ${w.locality}`, `In ${home.locality}, not ${w.locality}`);
  const words = w.q?.toLowerCase().split(/[\s,]+/).filter(Boolean) ?? [];
  if (words.length) {
    const says = (s: string) => words.every((x) => s.includes(x));
    const near = home.nearby.find((n) => says(n.toLowerCase()));
    if (/^\d{6}$/.test(w.q!)) say(3, home.pinCode === w.q ? 0 : 3, `PIN code ${w.q}`, `PIN code ${home.pinCode}, not ${w.q}`);
    else say(3, says(home.all) ? 0 : 3, near ? `Near ${near}` : `Mentions “${w.q}”`, `Doesn’t mention “${w.q}”`);
  }
  if (w.gender) say(3, home.genderType === w.gender ? 0 : 3, GENDER[w.gender], home.genderType ? `${GENDER[home.genderType]}, not ${small(GENDER[w.gender])}` : 'Not stated who can stay');
  if (w.sharing) say(2, room.sharing === w.sharing ? 0 : 2, SHARING[w.sharing], `${SHARING[room.sharing]}, not ${small(SHARING[w.sharing])}`);
  if (w.ac) say(2, room.ac ? 0 : 2, 'AC room', 'No AC');
  // A kitchen that serves both does have veg food, so it misses less than one that serves nothing.
  if (w.food) say(2, home.food === w.food ? 0 : w.food === 'VEG' && home.food === 'BOTH' ? 1 : 2, FOOD[w.food], otherFood(w.food, home.food));
  if (w.kind) say(2, home.kind === w.kind ? 0 : 2, KIND[w.kind], `${KIND[home.kind]}, not ${small(KIND[w.kind])}`);
  if (w.furnishing) say(2, home.furnishing === w.furnishing ? 0 : 2, FURNISHING[w.furnishing], home.furnishing ? `${FURNISHING[home.furnishing]}, not ${small(FURNISHING[w.furnishing])}` : 'Furniture not stated');
  if (w.has?.length) {
    // One wish however long the list is, so a long list can't outweigh the price or the area.
    const lacks = w.has.filter((a) => !home.amenities.includes(a)), counts = Math.min(3, w.has.length);
    asked += counts; missed += Math.ceil(counts * lacks.length / w.has.length);
    if (lacks.length < w.has.length) good.push(list(w.has.filter((a) => !lacks.includes(a)), 'and'));
    if (lacks.length) minor.push(`No ${list(lacks, 'or')} listed`);
  }
  if (!asked) {
    if (!w.city) return null;
    good.push(`In ${w.city}`);
  } else if (missed * 2 > asked) return null;
  // Every big problem is always shown. Smaller ones fill what room is left, and the rest are counted.
  const off = [...big, ...minor.slice(0, Math.max(0, SHOWN - big.length))];
  return { good: good.slice(0, SHOWN), off, more: big.length + minor.length - off.length, blocked, missed };
}

type Placed = { room: Room; blocked: number; missed: number };
/** Rooms someone could take come first, then the ones that miss least, then the cheapest. */
export const byFit = (a: Placed, b: Placed) => a.blocked - b.blocked || a.missed - b.missed || a.room.allInPaise - b.room.allInPaise;
/** The room to show for a home, or nothing when no room suits. */
export const bestRoom = <R extends Room>(home: Home, rooms: R[], w: FiltersInput) =>
  rooms.flatMap((room) => { const f = fit(home, room, w); return f ? [{ room, ...f }] : []; }).sort(byFit).at(0);
