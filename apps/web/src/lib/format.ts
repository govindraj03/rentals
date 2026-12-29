import type { Food, Gender, LicenceType, VisitStatus } from './types';

/** Paise to rupees, with Indian commas: 1130000 is ₹11,300. */
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const date = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const DAY = date({ day: 'numeric', month: 'short', year: 'numeric' });
const DAY_TIME = date({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const day = (iso: string) => DAY.format(new Date(iso));
export const dayTime = (iso: string) => DAY_TIME.format(new Date(iso));

/** Today in India, plus some days, as YYYY-MM-DD. */
export const today = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + offset * 86_400_000);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const SHARING: Record<number, string> = { 1: 'Single room', 2: 'Two sharing', 3: 'Three sharing', 4: 'Four sharing' };
export const GENDER: Record<Gender, string> = { WOMEN: 'Women', MEN: 'Men', COLIVING: 'Everyone' };
export const FOOD: Record<Food, string> = { NONE: 'No food', VEG: 'Veg food', BOTH: 'Veg and non-veg food' };
export const LICENCE: Record<LicenceType, string> = { TRADE: 'Trade licence', FSSAI: 'Food licence (FSSAI)', FIRE: 'Fire safety certificate' };
export const VISIT: Record<VisitStatus, string> = {
  REQUESTED: 'Waiting for owner', CONFIRMED: 'Confirmed', DECLINED: 'Declined', COMPLETED: 'Visited', NO_SHOW: 'Didn’t turn up', CANCELLED: 'Cancelled',
};
