import type { Food, Furnishing, GenderType, PropertyKind } from '@prisma/client';
import type { FiltersInput } from './filters';

export type RoomFacts = { sharing: number; ac: boolean; allInPaise: number; availableBeds: number; freeOn: string[] };
export type HomeFacts = {
  id: string; city: string | null; locality: string | null; kind: PropertyKind; furnishing: Furnishing | null; genderType: GenderType | null; food: Food | null; amenities: string[];
  /** Everything the word search looks through, in small letters. */
  all: string; rooms: RoomFacts[];
};

/** The one place that says whether a room meets a search, so results, cards and suggestions can't disagree. */
export const roomFits = (r: RoomFacts, f: FiltersInput) =>
  (!f.sharing || r.sharing === f.sharing) && (!f.ac || r.ac) && (!f.available || r.availableBeds > 0)
  && (!f.by || r.availableBeds > 0 || (r.freeOn[0] !== undefined && r.freeOn[0] <= f.by))
  && (!f.min || r.allInPaise >= f.min * 100) && (!f.max || r.allInPaise <= f.max * 100);

/** A home matches when one room type meets every filter about rooms. */
export const homeFits = (h: HomeFacts, f: FiltersInput) =>
  (!f.city || h.city === f.city) && (!f.locality || h.locality === f.locality) && (!f.gender || h.genderType === f.gender) && (!f.food || h.food === f.food)
  && (!f.kind || h.kind === f.kind) && (!f.furnishing || h.furnishing === f.furnishing) && (f.has ?? []).every((a) => h.amenities.includes(a))
  && (f.q?.toLowerCase().split(/[\s,]+/).filter(Boolean) ?? []).every((w) => h.all.includes(w))
  && h.rooms.some((r) => roomFits(r, f));
