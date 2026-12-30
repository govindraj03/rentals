import { Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Put, Query } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Db } from '../common/prisma';
import { isoDay, today, Valid } from '../common/validate';
import { Filters, type FiltersInput } from './filters';
import { type Studied, suggest } from '../agents/suggester';
import { bestRoom, byFit } from '../agents/picker';
import { homeFits, roomFits } from './match';
import { allIn, isPublic } from './rules';

const Compare = z.strictObject({ ids: z.string().max(200).transform((s) => [...new Set(s.split(',').filter(Boolean))]).refine((l) => l.length > 0 && l.length <= 3, 'Compare up to 3 homes.') });

// Only fields a visitor may see. Owner contact details are never selected here.
const card = {
  id: true, name: true, city: true, locality: true, kind: true, furnishing: true, nearby: true, genderType: true, food: true, isDemo: true, address: true, pinCode: true,
  rooms: { select: { id: true, sharing: true, ac: true, attachedBathroom: true, rentPaise: true, depositPaise: true, totalBeds: true, availableBeds: true, openings: { select: { freeOn: true }, orderBy: { freeOn: 'asc' } } } },
  charges: { select: { name: true, amountPaise: true, compulsory: true, frequency: true }, orderBy: { id: 'asc' } },
  photos: { select: { file: true, takenOn: true, takenBy: true }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
  licences: { where: { checkStatus: 'PASSED' }, select: { type: true, checkedAt: true, expiresOn: true } },
} satisfies Prisma.PropertySelect;
type Row = Prisma.PropertyGetPayload<{ select: typeof card }>;

/** `freeOn` holds the coming days on which one more bed is expected to be free. A date that has passed is left out until someone confirms it. */
const priced = (p: Row) => p.rooms.map(({ openings, ...r }) => ({
  ...r, allInPaise: allIn(r, p.charges),
  freeOn: openings.map((o) => isoDay(o.freeOn)).filter((d) => d >= today()).slice(0, r.totalBeds - r.availableBeds),
})).sort((a, b) => a.allInPaise - b.allInPaise);

/** Everything the word search looks through. */
const searchable = (p: Row) => [p.name, p.address, p.locality, p.city, p.pinCode, ...p.nearby].join(' ').toLowerCase();

const facts = (p: Row & { amenities: string[] }) => ({ ...p, all: searchable(p), rooms: priced(p) });

/** A home matches when one room type meets every filter. That room is the one the card shows. */
function toCard(p: Row, f: FiltersInput = {}) {
  const fits = priced(p).filter((r) => roomFits(r, f));
  const room = fits.find((r) => r.availableBeds > 0) ?? fits[0];
  if (!room) return null;
  return {
    id: p.id, name: p.name, city: p.city, locality: p.locality, kind: p.kind, genderType: p.genderType, food: p.food, isDemo: p.isDemo, photo: p.photos[0], room,
    tradeCheckedAt: p.licences.find((l) => l.type === 'TRADE')?.checkedAt, otherRooms: p.rooms.length - 1,
  };
}

@Injectable()
export class PublicService {
  constructor(private readonly db: Db) {}

  async search(f: FiltersInput) {
    // Prices are worked out here, not in the database. Fine for a pilot; move to SQL past about a thousand homes.
    const rows = await this.db.property.findMany({ where: { ...isPublic(), city: f.city, locality: f.locality, genderType: f.gender, food: f.food, kind: f.kind, furnishing: f.furnishing, ...(f.has && { amenities: { hasEvery: f.has } }) }, select: { ...card, amenities: true } });
    return rows.filter((p) => homeFits(facts(p), f)).flatMap((p) => toCard(p, f) ?? [])
      .sort((a, b) => Number(b.room.availableBeds > 0) - Number(a.room.availableBeds > 0) || a.room.allInPaise - b.room.allInPaise);
  }

  /** Suggestions from every live home, how often each was saved or visited, and this tenant's own saved and visited homes. */
  async suggest(f: FiltersInput, userId?: string) {
    const by = { some: { userId } }, met = { some: { tenantId: userId } };
    const [rows, mine] = await Promise.all([
      this.db.property.findMany({ where: isPublic(), select: { ...card, amenities: true, _count: { select: { savedBy: true, visits: true } } } }),
      userId ? this.db.property.findMany({ where: { OR: [{ savedBy: by }, { visits: met }] }, select: { id: true } }) : [],
    ]);
    const homes: Studied[] = rows.map((p) => ({ ...facts(p), interest: p._count.savedBy + 2 * p._count.visits }));
    return suggest(homes, f, homes.filter((h) => mine.some((m) => m.id === h.id)));
  }

  /** Homes that suit what a tenant said, best first, without the ones they said aren't for them. A pick that misses something says what. */
  async picks(f: FiltersInput, userId: string) {
    // Another city, or a home that wouldn't accept them, is no use however well the rest fits.
    const not = f.gender === 'WOMEN' ? 'MEN' as const : f.gender === 'MEN' ? 'WOMEN' as const : undefined;
    const rows = await this.db.property.findMany({ where: { ...isPublic(), city: f.city, ...(not && { genderType: { not } }), notFor: { none: { userId } } }, select: { ...card, amenities: true } });
    return rows.flatMap((p) => {
      const best = bestRoom({ ...p, all: searchable(p) }, priced(p), f), base = toCard(p);
      return best && base ? [{ ...best, card: { ...base, room: best.room } }] : [];
    }).sort((a, b) => byFit(a, b) || a.card.id.localeCompare(b.card.id)).slice(0, 12).map(({ card: c, good, off, more }) => ({ card: c, good, off, more }));
  }

  async get(id: string) {
    const p = await this.db.property.findFirst({
      where: { id, ...isPublic() },
      select: { ...card, description: true, amenities: true, houseRules: true, noticeDays: true, owner: { select: { name: true, createdAt: true } } },
    });
    if (!p) throw new NotFoundException('This home isn’t listed right now.');
    const reviews = await this.db.review.findMany({
      where: { status: 'PUBLISHED', moveIn: { visit: { propertyId: id } } }, orderBy: { createdAt: 'desc' },
      select: { id: true, cleanliness: true, food: true, safety: true, owner: true, value: true, facilities: true, maintenance: true, location: true, deposit: true, text: true, createdAt: true, moveIn: { select: { date: true } } },
    });
    return {
      ...p, rooms: priced(p), owner: { name: p.owner.name.split(' ')[0], since: p.owner.createdAt },
      // No name: only that home's owner and our team may know who lived there.
      reviews: reviews.map(({ moveIn, ...r }) => ({ ...r, movedInOn: moveIn.date })),
    };
  }

  /** The homes asked for, in that order. One that is no longer listed is left out. */
  async compare(ids: string[]) {
    const found = await Promise.all(ids.map((id) => this.get(id).catch((e) => { if (e instanceof NotFoundException) return null; throw e; })));
    return found.flatMap((p) => (p ? [{ ...p, reviews: p.reviews.length }] : []));
  }

  async saved(userId: string) {
    const rows = await this.db.savedProperty.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { propertyId: true } });
    const ids = rows.map((r) => r.propertyId);
    const found = await this.db.property.findMany({ where: { id: { in: ids }, ...isPublic() }, select: card });
    const cards = ids.flatMap((id) => { const p = found.find((f) => f.id === id); return (p && toCard(p)) ?? []; });
    return { cards, hidden: ids.length - cards.length };
  }
}

@Controller()
export class PublicController {
  constructor(private readonly pgs: PublicService, private readonly db: Db) {}

  @Public()
  @Get('properties')
  search(@Query(new Valid(Filters)) filters: FiltersInput) { return this.pgs.search(filters); }

  @Public()
  @Get('compare')
  compare(@Query(new Valid(Compare)) q: z.infer<typeof Compare>) { return this.pgs.compare(q.ids); }

  @Public()
  @Get('properties/:id')
  async get(@Me() me: SessionUser | undefined, @Param('id') id: string) {
    const [pg, saved, alert] = await Promise.all([
      this.pgs.get(id), me ? this.db.savedProperty.count({ where: { userId: me.id, propertyId: id } }) : 0,
      me ? this.db.alert.count({ where: { userId: me.id, propertyId: id } }) : 0,
    ]);
    return { ...pg, saved: saved > 0, alert: alert > 0 };
  }

  @Only('TENANT')
  @Get('saved')
  saved(@Me() me: SessionUser) { return this.pgs.saved(me.id); }

  @Only('TENANT')
  @Put('saved/:id')
  async save(@Me() me: SessionUser, @Param('id') propertyId: string) {
    if (!await this.db.property.count({ where: { id: propertyId, ...isPublic() } })) throw new NotFoundException('This home isn’t listed right now.');
    const key = { userId: me.id, propertyId };
    await this.db.savedProperty.upsert({ where: { userId_propertyId: key }, create: key, update: {} });
    return { saved: true };
  }

  @Only('TENANT')
  @HttpCode(200)
  @Delete('saved/:id')
  async unsave(@Me() me: SessionUser, @Param('id') propertyId: string) {
    await this.db.savedProperty.deleteMany({ where: { userId: me.id, propertyId } });
    return { saved: false };
  }
}
