import { Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Put, Query } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Db } from '../common/prisma';
import { Valid } from '../common/validate';
import { CITIES } from './cities';
import { allIn, isPublic } from './rules';

const flag = z.literal('1').optional();
const Filters = z.strictObject({
  city: z.enum(Object.keys(CITIES)).optional(),
  locality: z.enum(Object.values(CITIES).flatMap((c) => c.areas)).optional(),
  /** Highest all-in monthly price, in rupees. */
  max: z.coerce.number().int().min(1).max(500_000).optional(),
  sharing: z.coerce.number().int().min(1).max(4).optional(),
  gender: z.enum(['MEN', 'WOMEN', 'COLIVING']).optional(),
  food: z.enum(['NONE', 'VEG', 'BOTH']).optional(),
  ac: flag, available: flag,
});
type FiltersInput = z.infer<typeof Filters>;

// Only fields a visitor may see. Owner contact details are never selected here.
const card = {
  id: true, name: true, city: true, locality: true, genderType: true, food: true, isDemo: true,
  rooms: { select: { id: true, sharing: true, ac: true, attachedBathroom: true, rentPaise: true, depositPaise: true, totalBeds: true, availableBeds: true } },
  charges: { select: { name: true, amountPaise: true, compulsory: true, frequency: true }, orderBy: { id: 'asc' } },
  photos: { select: { file: true, takenOn: true, takenBy: true }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
  licences: { where: { checkStatus: 'PASSED' }, select: { type: true, checkedAt: true, expiresOn: true } },
} satisfies Prisma.PropertySelect;
type Row = Prisma.PropertyGetPayload<{ select: typeof card }>;

const priced = (p: Row) => p.rooms.map((r) => ({ ...r, allInPaise: allIn(r, p.charges) })).sort((a, b) => a.allInPaise - b.allInPaise);

/** A home matches when one room type meets every filter. That room is the one the card shows. */
function toCard(p: Row, f: FiltersInput = {}) {
  const fits = priced(p).filter((r) => (!f.sharing || r.sharing === f.sharing) && (!f.ac || r.ac) && (!f.available || r.availableBeds > 0) && (!f.max || r.allInPaise <= f.max * 100));
  const room = fits.find((r) => r.availableBeds > 0) ?? fits[0];
  if (!room) return null;
  return {
    id: p.id, name: p.name, city: p.city, locality: p.locality, genderType: p.genderType, food: p.food, isDemo: p.isDemo, photo: p.photos[0], room,
    tradeCheckedAt: p.licences.find((l) => l.type === 'TRADE')?.checkedAt, otherRooms: p.rooms.length - 1,
  };
}

@Injectable()
export class PublicService {
  constructor(private readonly db: Db) {}

  async search(f: FiltersInput) {
    // Prices are worked out here, not in the database. Fine for a pilot; move to SQL past about a thousand homes.
    const rows = await this.db.property.findMany({ where: { ...isPublic(), city: f.city, locality: f.locality, genderType: f.gender, food: f.food }, select: card });
    return rows.flatMap((p) => toCard(p, f) ?? [])
      .sort((a, b) => Number(b.room.availableBeds > 0) - Number(a.room.availableBeds > 0) || a.room.allInPaise - b.room.allInPaise);
  }

  async get(id: string) {
    const p = await this.db.property.findFirst({
      where: { id, ...isPublic() },
      select: { ...card, description: true, address: true, pinCode: true, amenities: true, houseRules: true, noticeDays: true },
    });
    if (!p) throw new NotFoundException('This home isn’t listed right now.');
    const reviews = await this.db.review.findMany({
      where: { status: 'PUBLISHED', moveIn: { visit: { propertyId: id } } }, orderBy: { createdAt: 'desc' },
      select: { id: true, cleanliness: true, food: true, safety: true, owner: true, value: true, text: true, createdAt: true, moveIn: { select: { date: true, visit: { select: { tenant: { select: { name: true } } } } } } },
    });
    return {
      ...p, rooms: priced(p),
      reviews: reviews.map(({ moveIn, ...r }) => ({ ...r, movedInOn: moveIn.date, by: moveIn.visit.tenant.name.split(' ')[0] })),
    };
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
  @Get('properties/:id')
  async get(@Me() me: SessionUser | undefined, @Param('id') id: string) {
    const [pg, saved] = await Promise.all([
      this.pgs.get(id), me ? this.db.savedProperty.count({ where: { userId: me.id, propertyId: id } }) : 0,
    ]);
    return { ...pg, saved: saved > 0 };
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
