import { AMENITIES, Filters, type FiltersInput } from '../properties/filters';
import { FOOD, FURNISHING, GENDER, KIND, rupees, SHARING } from '../properties/fit';
import { type HomeFacts, homeFits } from '../properties/match';

type Key = keyof typeof Filters.shape;
/** `set` holds the filters to change, as the search page's address writes them. An empty value takes a filter off. */
export type Suggestion = { label: string; why: string; set: Partial<Record<Key, string>>; homes: number };
/** `interest` counts how often a home was saved or visited. It's only ever a total, never who. */
export type Studied = HomeFacts & { interest: number };
type Option = { label: string; set: Partial<Record<Key, string>>; next: FiltersInput };

const SHOWN = 3;
const count = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;
const step = (paise: number) => Math.ceil(paise / 100 / 500) * 500;
const cheapest = (h: HomeFacts, f: FiltersInput) => Math.min(...h.rooms.filter((r) => homeFits({ ...h, rooms: [r] }, f)).map((r) => r.allInPaise));
const tally = (values: (string | null)[]) => [...values.reduce((m, v) => (v ? m.set(v, (m.get(v) ?? 0) + 1) : m), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

function change(f: FiltersInput, label: string, set: Option['set']): Option {
  const next = { ...f } as Record<string, unknown>;
  for (const [k, v] of Object.entries(set)) next[k] = v ? Filters.shape[k as Key].parse(v) : undefined;
  return { label, set, next: next as FiltersInput };
}

/** Ways to find more homes, each giving up one thing. Who can stay is never given up: that can be about feeling safe. */
function looser(homes: HomeFacts[], f: FiltersInput) {
  const options: Option[] = [];
  const add = (label: string, set: Option['set']) => options.push(change(f, label, set));
  if (f.max) {
    const above = homes.filter((h) => homeFits(h, { ...f, max: undefined })).map((h) => step(cheapest(h, { ...f, max: undefined }))).filter((p) => p > f.max!).sort((a, b) => a - b);
    // The next price up that opens something, not simply any price.
    if (above.length) add(`Up to ${rupees(above[0])}`, { max: String(above[0]) }); else add('Any price', { max: '' });
  }
  if (f.min) add('No lowest price', { min: '' });
  if (f.locality) {
    add(f.city ? `Anywhere in ${f.city}` : 'Any area', { locality: '' });
    const [near] = tally(homes.filter((h) => homeFits(h, { ...f, locality: undefined })).map((h) => h.locality));
    if (near && f.city) add(`${near[0]} instead`, { locality: near[0] });
  }
  if (f.q) add(`Without “${f.q}”`, { q: '' });
  for (const a of f.has ?? []) add(`Without ${a}`, { has: f.has!.filter((x) => x !== a).join(',') });
  if (f.sharing) add('Any room size', { sharing: '' });
  if (f.food) add('Any food', { food: '' });
  if (f.ac) add('AC or not', { ac: '' });
  if (f.kind) add('Any kind of place', { kind: '' });
  if (f.furnishing) add('Any furniture', { furnishing: '' });
  if (f.available) add('Full homes too', { available: '' });
  if (f.by) add('Any moving date', { by: '' });
  return options;
}

/** Filters that aren't set yet and that some of these homes meet. */
function tighter(found: HomeFacts[], f: FiltersInput) {
  const options: Option[] = [];
  const add = (key: Key, value: string, label: string) => options.push(change(f, label, { [key]: value }));
  if (!f.city) for (const [c] of tally(found.map((h) => h.city))) add('city', c, c);
  else if (!f.locality) for (const [a] of tally(found.map((h) => h.locality))) add('locality', a, a);
  if (!f.max) { const prices = found.map((h) => cheapest(h, f)).sort((a, b) => a - b), middle = step(prices[Math.floor((prices.length - 1) / 2)]); add('max', String(middle), `Up to ${rupees(middle)}`); }
  if (!f.sharing) [1, 2, 3, 4].forEach((n) => add('sharing', String(n), SHARING[n]));
  if (!f.gender) for (const [k, l] of Object.entries(GENDER)) add('gender', k, l);
  if (!f.food) for (const [k, l] of Object.entries(FOOD)) add('food', k, l);
  if (!f.kind) for (const [k, l] of Object.entries(KIND)) add('kind', k, l);
  if (!f.furnishing) for (const [k, l] of Object.entries(FURNISHING)) add('furnishing', k, l);
  if (!f.ac) add('ac', '1', 'AC room');
  if (!f.available) add('available', '1', 'A free bed now');
  for (const a of AMENITIES) if (!f.has?.includes(a)) add('has', [...f.has ?? [], a].join(','), a);
  return options;
}

/**
 * Studies the homes on the site and suggests what to change in a search. It runs here, on our own data, and asks nobody else.
 *
 * Few results: what to give up, and how many homes that brings.
 * Many results: what to add. What suits the homes this tenant saved or visited comes first,
 * then what most people's interest points to and also leaves out the most homes.
 */
export function suggest(homes: Studied[], f: FiltersInput, liked: HomeFacts[] = []): Suggestion[] {
  const found = homes.filter((h) => homeFits(h, f));
  const size = (o: Option) => homes.reduce((n, h) => n + Number(homeFits(h, o.next)), 0);
  if (found.length < 4) {
    const options = looser(homes, f);
    const better = (list: Option[]) => list.map((o) => ({ ...o, homes: size(o) })).filter((o) => o.homes > found.length).sort((a, b) => b.homes - a.homes);
    let ways = better(options);
    // Nothing helps alone, so try giving up two things.
    if (!ways.length && !found.length) {
      ways = better(options.flatMap((a, i) => options.slice(i + 1).filter((b) => !Object.keys(b.set).some((k) => k in a.set))
        .map((b) => change(f, `${a.label}, ${b.label.replace(/^(Any|Without|Full|No)\b/, (w) => w.toLowerCase())}`, { ...a.set, ...b.set }))));
    }
    return ways.slice(0, SHOWN).map(({ label, set, homes: n }) => ({ label, set, homes: n, why: `${count(n)}${found.length ? `, not ${found.length}` : ''}` }));
  }
  const interest = (list: Studied[]) => list.reduce((n, h) => n + 1 + h.interest, 0), all = interest(found);
  const ranked = tighter(found, f).flatMap((o) => {
    const left = found.filter((h) => homeFits(h, o.next)), share = left.length / found.length;
    if (left.length < 2 || share > 0.75) return [];
    const mine = liked.length >= 2 && liked.filter((h) => homeFits(h, onlyNew(o))).length / liked.length >= 0.75;
    return [{ ...o, homes: left.length, mine, score: Number(mine) * 10 + interest(left) / all * (1 - share) }];
  }).sort((a, b) => b.score - a.score);
  // One of each sort, so three areas don't fill every place.
  const seen = new Set<string>();
  return ranked.filter((o) => { const k = Object.keys(o.set)[0]; return !seen.has(k) && seen.add(k); }).slice(0, SHOWN)
    .map(({ label, set, homes: n, mine }) => ({ label, set, homes: n, why: `${count(n)}${mine ? ', like ones you saved or visited' : ''}` }));
}
/** The added filter alone, to ask whether someone's own homes have it. */
const onlyNew = (o: Option): FiltersInput => {
  const [key, value] = Object.entries(o.set)[0];
  return { [key]: Filters.shape[key as Key].parse(key === 'has' ? value.split(',').at(-1)! : value) };
};
