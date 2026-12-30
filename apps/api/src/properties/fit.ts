import type { Food, Furnishing, GenderType, PropertyKind } from '@prisma/client';
import type { FiltersInput } from './filters';

type Home = { locality: string | null; genderType: GenderType | null; food: Food | null; kind: PropertyKind; furnishing: Furnishing | null; amenities: string[]; all: string };
type Room = { sharing: number; ac: boolean; allInPaise: number; availableBeds: number; freeOn: string[] };

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const SHARING = ['', 'Single room', 'Two sharing', 'Three sharing', 'Four sharing'];
const GENDER = { WOMEN: 'Women only', MEN: 'Men only', COLIVING: 'Co-living' };
const FOOD = { NONE: 'No food', VEG: 'Veg food', BOTH: 'Veg and non-veg food' };
const KIND = { PG: 'Shared home', HOSTEL: 'Hostel', BHK1: '1 BHK flat', BHK2: '2 BHK flat', BHK3: '3 BHK flat', HOUSE: 'Independent house' };
const FURNISHING = { FULL: 'Fully furnished', SEMI: 'Semi-furnished', NONE: 'Unfurnished' };

/** What fits and what doesn't, from the listing's own facts. No AI writes these, so nothing here can be made up. */
export function fit(home: Home, room: Room, w: FiltersInput) {
  const good: string[] = [], off: string[] = [];
  let score = 0;
  const say = (ok: boolean, points: number, yes: string, no: string) => { (ok ? good : off).push(ok ? yes : no); score += ok ? points : -points; };
  if (w.max) {
    const over = room.allInPaise / 100 - w.max;
    say(over <= 0, over > w.max / 4 ? 6 : 3, `Within ${rupees(w.max)}`, `${rupees(Math.ceil(over))} over your price`);
  }
  if (w.locality) say(home.locality === w.locality, 3, `In ${w.locality}`, `In ${home.locality}, not ${w.locality}`);
  if (w.q) say(w.q.toLowerCase().split(/[\s,]+/).every((x) => home.all.includes(x)), 3, `Near ${w.q}`, `Doesn’t mention ${w.q}`);
  if (w.gender) say(home.genderType === w.gender, 3, GENDER[w.gender], home.genderType ? GENDER[home.genderType] : 'Not stated who can stay');
  if (w.sharing) say(room.sharing === w.sharing, 2, SHARING[w.sharing], SHARING[room.sharing]);
  if (w.ac) say(room.ac, 2, 'AC room', 'No AC');
  if (w.food) say(home.food === w.food, 2, FOOD[w.food], home.food ? FOOD[home.food] : 'Food not stated');
  if (w.kind) say(home.kind === w.kind, 2, KIND[w.kind], KIND[home.kind]);
  if (w.furnishing) say(home.furnishing === w.furnishing, 1, FURNISHING[w.furnishing], home.furnishing ? FURNISHING[home.furnishing] : 'Furniture not stated');
  for (const a of w.has ?? []) say(home.amenities.includes(a), 1, a, `No ${a} listed`);
  const later = w.by !== undefined && room.freeOn[0] !== undefined && room.freeOn[0] <= w.by;
  if (room.availableBeds > 0) score += 3;
  else if (later) say(true, 2, 'A bed is expected by your date', '');
  else say(false, 3, '', 'Full right now');
  return { good, off, score };
}
