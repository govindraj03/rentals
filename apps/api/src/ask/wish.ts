import { AMENITIES, Filters } from '../properties/filters';
import { CITIES, cityOf } from '../properties/cities';
import { today } from '../common/validate';

/** What someone wants, written exactly as the search page's address writes it. */
export type Wish = Partial<Record<keyof typeof Filters.shape, string>>;

/**
 * Keeps only what the search page would accept. Nothing that AI or a person writes gets past this,
 * so the worst a strange sentence can do is set an ordinary filter.
 */
export function cleaned(raw: Record<string, unknown>): Wish {
  const wish: Wish = {};
  for (const [key, field] of Object.entries(Filters.shape)) {
    const said = raw[key];
    if (typeof said !== 'string') continue;
    const value = key === 'has' ? AMENITIES.filter((a) => said.split(',').includes(a)).join(',') : said.replace(/[\p{Cc}\s]+/gu, ' ').trim();
    if (!value) continue;
    const read = field.safeParse(value);
    // A number is written the plain way, so " 9e3 " becomes 9000.
    if (read.success) wish[key as keyof Wish] = typeof read.data === 'number' ? String(read.data) : value;
  }
  if (wish.locality) {
    wish.city ??= cityOf(wish.locality);
    if (!CITIES[wish.city!].areas.includes(wish.locality)) delete wish.locality;
  }
  if (wish.min && wish.max && Number(wish.min) > Number(wish.max)) delete wish.min;
  if (wish.by && wish.by < today()) delete wish.by;
  return wish;
}
