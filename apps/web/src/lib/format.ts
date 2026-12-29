import type { Charge, Food, Furnishing, Gender, Kind, LicenceType, PgStatus, VisitStatus } from './types';

/** Paise to rupees, with Indian commas: 1130000 is ₹11,300. */
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const date = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const DAY = date({ day: 'numeric', month: 'short', year: 'numeric' });
const DAY_TIME = date({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const day = (iso: string) => DAY.format(new Date(iso));
/** Leaves out the year when it's this year. */
export const dayShort = (iso: string) => { const d = day(iso); return d.endsWith(today().slice(0, 4)) ? d.slice(0, -5) : d; };
export const dayTime = (iso: string) => DAY_TIME.format(new Date(iso));

/** Today in India, plus some days, as YYYY-MM-DD. */
export const today = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + offset * 86_400_000);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const SHARING: Record<number, string> = { 1: 'Single room', 2: 'Two sharing', 3: 'Three sharing', 4: 'Four sharing' };
export const GENDER: Record<Gender, string> = { WOMEN: 'Women only', MEN: 'Men only', COLIVING: 'Co-living' };
export const KIND: Record<Kind, string> = { PG: 'Shared home', HOSTEL: 'Hostel', BHK1: '1 BHK flat', BHK2: '2 BHK flat', BHK3: '3 BHK flat', HOUSE: 'Independent house' };
export const FURNISHING: Record<Furnishing, string> = { FULL: 'Fully furnished', SEMI: 'Semi-furnished', NONE: 'Unfurnished' };
export const AMENITIES = ['Wi-Fi', 'Washing machine', 'Power backup', 'Housekeeping', 'Lift', 'Two-wheeler parking', 'Common kitchen', 'Fridge', 'Drinking water', 'CCTV at entrance', 'Study room', 'Gym corner'];
export const FOOD: Record<Food, string> = { NONE: 'No food', VEG: 'Veg food', BOTH: 'Veg and non-veg food' };
export const LICENCE: Record<LicenceType, string> = { TRADE: 'Trade licence', FSSAI: 'Food licence (FSSAI)', FIRE: 'Fire safety certificate' };
export const VISIT: Record<VisitStatus, string> = {
  REQUESTED: 'Waiting for owner', CONFIRMED: 'Confirmed', DECLINED: 'Declined', COMPLETED: 'Visited', NO_SHOW: 'Didn’t turn up', CANCELLED: 'Cancelled',
};
export const STATUS: Record<PgStatus, string> = { DRAFT: 'Draft', SUBMITTED: 'Being checked', APPROVED: 'Live', REJECTED: 'Needs changes', SUSPENDED: 'Suspended' };

/** What a tenant pays every month: rent plus every compulsory monthly charge. The API works this out too. */
export const allIn = (rentPaise: number, charges: Pick<Charge, 'amountPaise' | 'compulsory' | 'frequency'>[]) =>
  charges.reduce((sum, c) => sum + (c.compulsory && c.frequency === 'MONTHLY' ? c.amountPaise : 0), rentPaise);
/** "9500" or "9,500.50" typed by a person, as whole paise. NaN when it isn't an amount. */
export const toPaise = (typed: string) => { const s = typed.replace(/[₹,\s]/g, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };

export const roomName = (r: { sharing: number; ac: boolean }) => `${SHARING[r.sharing]}${r.ac ? ', AC' : ''}`;
export const photoUrl = (file: string, size: 'large' | 'small') => `/api/files/photos/${file}/${size}`;
