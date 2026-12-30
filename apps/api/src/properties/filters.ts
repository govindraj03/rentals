import { z } from 'zod';
import { isoDate } from '../common/validate';
import { CITIES } from './cities';

/** The facilities an owner can tick. The same list is in apps/web/src/lib/format.ts, and a test checks that they match. */
export const AMENITIES = ['Wi-Fi', 'Washing machine', 'Power backup', 'Housekeeping', 'Lift', 'Two-wheeler parking', 'Common kitchen', 'Fridge', 'Drinking water', 'CCTV at entrance', 'Study room', 'Gym corner'] as const;

const flag = z.literal('1').optional();
export const Filters = z.strictObject({
  city: z.enum(Object.keys(CITIES)).optional(),
  locality: z.enum(Object.values(CITIES).flatMap((c) => c.areas)).optional(),
  /** Highest all-in monthly price, in rupees. */
  max: z.coerce.number().int().min(1).max(500_000).optional(),
  sharing: z.coerce.number().int().min(1).max(4).optional(),
  gender: z.enum(['MEN', 'WOMEN', 'COLIVING']).optional(),
  food: z.enum(['NONE', 'VEG', 'BOTH']).optional(),
  ac: flag, available: flag,
  /** Lowest all-in monthly price, in rupees. */
  min: z.coerce.number().int().min(1).max(500_000).optional(),
  kind: z.enum(['PG', 'HOSTEL', 'BHK1', 'BHK2', 'BHK3', 'HOUSE']).optional(),
  furnishing: z.enum(['FULL', 'SEMI', 'NONE']).optional(),
  /** Facilities, separated by commas. The home must have all of them. */
  has: z.string().max(300).transform((s) => s.split(',').filter(Boolean)).optional(),
  /** The day someone wants to move in. Beds that will be free by then count. */
  by: isoDate('the date').optional(),
  /** Words from the name, address, PIN code or nearby places. */
  q: z.string().trim().max(80).optional(),
});
export type FiltersInput = z.infer<typeof Filters>;
