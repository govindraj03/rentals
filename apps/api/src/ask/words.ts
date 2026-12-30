import { today } from '../common/validate';
import { CITIES, cityOf } from '../properties/cities';
import type { Wish } from './wish';

/** Other names people use for a city or an area. */
const CITY_NAMES: Record<string, string> = { bangalore: 'Bengaluru', blr: 'Bengaluru', hyd: 'Hyderabad', bombay: 'Mumbai', madras: 'Chennai', gurgaon: 'Gurugram', cochin: 'Kochi', calcutta: 'Kolkata', amdavad: 'Ahmedabad', 'new delhi': 'Delhi' };
const AREA_NAMES: Record<string, string> = { btm: 'BTM Layout', hsr: 'HSR Layout', hbr: 'HBR Layout', ecity: 'Electronic City', 'hitech city': 'HITEC City', 'hi-tech city': 'HITEC City', hinjewadi: 'Hinjawadi', 'cyber hub': 'Cyber City' };
const FACILITIES: [string, string][] = [
  ['Wi-Fi', 'wi-?fi|internet|broadband'], ['Washing machine', 'washing machine|laundry'], ['Power backup', 'power back-?up|generator|inverter'], ['Housekeeping', 'housekeeping|cleaning'], ['Lift', 'lift|elevator'],
  ['Two-wheeler parking', '(?:two-?wheeler |bike |scooter )?parking'], ['Common kitchen', 'kitchen'], ['Fridge', 'fridge|refrigerator'], ['CCTV at entrance', 'cctv'], ['Study room', 'study room'], ['Gym corner', 'gym'],
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Reads the most common ways of saying things, with no AI and no cost.
 * Used when AI isn't set up, is busy, or has reached its limit for the day.
 */
export function readWords(input: string): Wish {
  const s = input.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  const has = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'u').test(s);
  /** Said, and not as "no gym" or "without AC". */
  const wants = (words: string) => new RegExp(`(?<!\\b(?:no|non|not|without|don't need)[ -](?:an? |any )?)(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'u').test(s);
  const wish: Wish = {};

  const cityNames: [string, string][] = [...Object.keys(CITIES).map((c): [string, string] => [c.toLowerCase(), c]), ...Object.entries(CITY_NAMES)];
  const areaNames: [string, string][] = [...Object.values(CITIES).flatMap((c) => c.areas.map((a): [string, string] => [a.toLowerCase(), a])), ...Object.entries(AREA_NAMES)];
  const city = cityNames.find(([said]) => has(safe(said)))?.[1];
  // The longest name first, so "Sector 137" isn't read as something shorter.
  const area = areaNames.sort((a, b) => b[0].length - a[0].length).find(([said, name]) => has(safe(said)) && (!city || CITIES[city].areas.includes(name)))?.[1];
  if (area) wish.locality = area;
  if (city ?? area) wish.city = city ?? cityOf(area!);

  const NUMBER = '(?:₹|rs\\.?|inr)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k|thousand)?(?![\\d%])(?!\\s*(?:sharing|bhk|st|nd|rd|th|km|min))';
  const amount = (digits: string, k?: string) => { const n = Number(digits.replace(/,/g, '')) * (k ? 1000 : 1); return n >= 1000 && n <= 500_000 ? Math.round(n) : undefined; };
  const range = s.match(new RegExp(`${NUMBER}\\s*(?:-|–|to|and)\\s*${NUMBER}`, 'u'));
  const low = range && amount(range[1], range[2] ?? range[4]), high = range && amount(range[3], range[4]);
  if (low && high && low < high) { wish.min = String(low); wish.max = String(high); } else {
    for (const m of s.matchAll(new RegExp(`(above|over|more than|at least|minimum|min|from)?\\s*${NUMBER}`, 'gu'))) {
      const n = amount(m[2], m[3]);
      const plain = !m[3] && !/[₹,]|rs|inr/.test(m[0]);
      // A bare 560045 is a PIN code and a bare 2027 is a year.
      if (!n || (plain && (/^\d{6}$/.test(m[2]) || /^20[2-4]\d$/.test(m[2])))) continue;
      if (m[1]) wish.min ??= String(n); else wish.max ??= String(n);
    }
  }

  const sharing = [['1', 'single|private room|own room|(?:1|one) sharing'], ['2', '(?:2|two|double|twin)[ -]sharing|double|twin'], ['3', '(?:3|three|triple)[ -]sharing|triple'], ['4', '(?:4|four)[ -]sharing']].find(([, w]) => has(w));
  if (sharing) wish.sharing = sharing[0];

  // "I am a woman" doesn't say that only a women's home will do, so these need more than that word.
  const place = "(?:'?s?'?)[ -](?:only|pg|hostels?|homes?|accommodation|paying guest)";
  if (has(`(?:girl|lad(?:y|ies)|wom[ae]n|female)${place}|(?:only )?for (?:girls|ladies|women)`)) wish.gender = 'WOMEN';
  else if (has(`(?:boy|gent|m[ae]n|male)${place}|(?:only )?for (?:boys|gents|men)`)) wish.gender = 'MEN';
  else if (has('co-?living|co-?ed|mixed')) wish.gender = 'COLIVING';

  if (has('(?:no|without) (?:food|meals)')) wish.food = 'NONE';
  else if (has('(?:no|pure|only) non-?veg|pure veg')) wish.food = 'VEG';
  else if (has('non-?veg(?:etarian)?')) wish.food = 'BOTH';
  else if (has('veg(?:etarian)?')) wish.food = 'VEG';

  if (wants('ac|a/c|air[ -]?condition(?:ed|ing|er)?')) wish.ac = '1';
  const bhk = s.match(/([123]) ?bhk/);
  if (bhk) wish.kind = `BHK${bhk[1]}`; else if (wants('hostels?')) wish.kind = 'HOSTEL'; else if (wants('independent house|villa')) wish.kind = 'HOUSE';
  if (has('semi[ -]?furnished')) wish.furnishing = 'SEMI'; else if (has('unfurnished')) wish.furnishing = 'NONE'; else if (has('(?:fully[ -]?)?furnished')) wish.furnishing = 'FULL';
  const facilities = FACILITIES.filter(([, w]) => wants(w)).map(([name]) => name);
  if (facilities.length) wish.has = facilities.join(',');

  if (has('now|today|immediate(?:ly)?|right away|asap|vacant')) wish.available = '1';
  const date = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTHS.join('|')})[a-z]*|(${MONTHS.join('|')})[a-z]* (\\d{1,2})(?!\\d)`));
  const now = today();
  if (date) {
    const month = MONTHS.indexOf(date[2] ?? date[3]) + 1, dayOf = Number(date[1] ?? date[4]);
    const on = (year: number) => `${year}-${String(month).padStart(2, '0')}-${String(dayOf).padStart(2, '0')}`;
    const year = Number(now.slice(0, 4));
    wish.by = on(year) >= now ? on(year) : on(year + 1);
  } else if (has('next month')) {
    const [y, m] = now.split('-').map(Number);
    wish.by = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  }

  const pin = s.match(/(?<![\d₹,])[1-9]\d{5}(?!\d)/);
  const near = s.match(/\b(?:near|close to|next to|around|walking distance (?:to|from))\s+(?:the |my )?(.+?)(?=[,.;!?]|\s(?:under|below|within|with|for|in|and|budget|max|upto|up to|less|at|from|by|which|that|on)\b|\s₹|\s\d|$)/)?.[1]?.trim();
  const known = near && [...cityNames, ...areaNames].some(([name]) => name === near);
  if (pin) wish.q = pin[0]; else if (near && !known && /\p{L}{3}/u.test(near)) wish.q = near.slice(0, 60);
  return wish;
}
