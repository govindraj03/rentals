import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { LicenceType, Prisma } from '@prisma/client';
import { Db } from '../common/prisma';
import { dateOnly } from '../common/validate';
import { BadFile, deleteLicence, deletePhoto, saveLicence, savePhoto } from '../files/storage';
import { VacancyService } from '../agents/bed-watcher';
import type { ChargesInput, DetailsInput, RoomsInput } from './owner.controller';
import { allIn, lockProperty, missing, monthlyCharges } from './rules';

const MAX_PGS = 20;
const MAX_PHOTOS = 12;
const full = {
  rooms: { orderBy: { rentPaise: 'asc' }, include: { openings: { orderBy: { freeOn: 'asc' } } } }, charges: { orderBy: { id: 'asc' } }, photos: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
  licences: { select: { id: true, type: true, number: true, expiresOn: true, checkStatus: true, checkedAt: true } },
} satisfies Prisma.PropertyInclude;
type Full = Prisma.PropertyGetPayload<{ include: typeof full }>;
type Tx = Prisma.TransactionClient;

/** Turns a bad upload into a message beside the file box. */
async function stored<T>(save: Promise<T>) {
  try { return await save; } catch (e) {
    if (e instanceof BadFile) throw new BadRequestException({ message: e.message, fields: { file: e.message } });
    throw e;
  }
}

@Injectable()
export class OwnerService {
  constructor(private readonly db: Db, private readonly vacancy: VacancyService) {}

  private view = (p: Full) => ({ ...p, rooms: p.rooms.map((r) => ({ ...r, allInPaise: allIn(r, p.charges) })), missing: missing(p) });

  async list(ownerId: string) {
    const found = await this.db.property.findMany({ where: { ownerId }, include: full, orderBy: { createdAt: 'desc' } });
    const waiting = await this.db.visit.groupBy({ by: ['propertyId'], where: { property: { ownerId }, status: 'REQUESTED', startsAt: { gt: new Date() } }, _count: true });
    return found.map((p) => ({ ...this.view(p), visitsWaiting: waiting.find((w) => w.propertyId === p.id)?._count ?? 0 }));
  }

  async create(ownerId: string, name: string) {
    if (await this.db.property.count({ where: { ownerId } }) >= MAX_PGS) throw new ConflictException(`One account can list up to ${MAX_PGS} homes.`);
    return this.db.property.create({ data: { ownerId, name }, select: { id: true } });
  }

  async get(ownerId: string, id: string, tx: Tx = this.db) {
    const p = await tx.property.findFirst({ where: { id, ownerId }, include: full });
    if (!p) throw new NotFoundException('We couldn’t find that home in your account.');
    return this.view(p);
  }

  /**
   * Every owner edit goes through here. `work` returns true when it changed something an admin approved
   * (name, address, food, licence or price). A live home is then hidden until it's reviewed again.
   */
  private change(ownerId: string, id: string, work: (tx: Tx, old: Full) => Promise<boolean>) {
    return this.db.$transaction(async (tx) => {
      await lockProperty(tx, id);
      const old = await this.get(ownerId, id, tx);
      if (old.status === 'SUSPENDED') throw new ConflictException('This home is suspended, so it can’t be changed.');
      const review = await work(tx, old);
      await tx.property.update({ where: { id }, data: {
        revision: { increment: 1 },
        ...(review && old.status === 'APPROVED' && { status: 'SUBMITTED' as const, submittedAt: new Date() }),
      } });
      return this.get(ownerId, id, tx);
    });
  }

  saveDetails(ownerId: string, id: string, body: DetailsInput) {
    return this.change(ownerId, id, async (tx, old) => {
      await tx.property.update({ where: { id }, data: { ...body, amenities: [...new Set(body.amenities)] } });
      const place = (['name', 'address', 'city', 'locality', 'pinCode'] as const).some((k) => old[k] !== body[k]);
      // The licence was checked against the old name and address, so that check no longer counts.
      if (place) await tx.licence.updateMany({ where: { propertyId: id }, data: { checkStatus: 'PENDING', checkedAt: null, checkedById: null, checklist: [] } });
      return place || old.food !== body.food;
    });
  }

  async saveRooms(ownerId: string, id: string, rooms: RoomsInput) {
    const saved = await this.change(ownerId, id, async (tx, old) => {
      const keep = new Set(rooms.flatMap((r) => r.id ?? []));
      if (keep.size !== rooms.filter((r) => r.id).length || [...keep].some((k) => !old.rooms.some((r) => r.id === k))) throw new BadRequestException('That room type isn’t part of this home.');
      const gone = old.rooms.filter((r) => !keep.has(r.id)).map((r) => r.id);
      if (gone.length && await tx.visit.count({ where: { OR: [{ roomTypeId: { in: gone } }, { moveIn: { roomTypeId: { in: gone } } }] } })) {
        throw new ConflictException('People have booked visits for a room type you removed. Set its free beds to 0 instead.');
      }
      await tx.roomType.deleteMany({ where: { id: { in: gone } } });
      for (const { id: roomId, seenBeds, ...data } of rooms) {
        const now = old.rooms.find((r) => r.id === roomId)?.availableBeds;
        if (now !== undefined && data.availableBeds === seenBeds) data.availableBeds = Math.min(now, data.totalBeds);
        if (roomId) await tx.roomType.update({ where: { id: roomId }, data });
        else await tx.roomType.create({ data: { ...data, propertyId: id } });
      }
      return rooms.some((r) => {
        const was = old.rooms.find((o) => o.id === r.id);
        return !was || (['rentPaise', 'sharing', 'ac', 'attachedBathroom'] as const).some((k) => was[k] !== r[k]);
      });
    });
    await this.vacancy.tellWaiting({ id });
    return saved;
  }

  /** For bed counts and dates: not something an admin approved, so the home stays live. */
  private async counts(ownerId: string, id: string, work: (tx: Tx, old: Full) => Promise<unknown>) {
    const saved = await this.db.$transaction(async (tx) => {
      await lockProperty(tx, id);
      const old = await this.get(ownerId, id, tx);
      if (old.status === 'SUSPENDED') throw new ConflictException('This home is suspended, so it can’t be changed.');
      await work(tx, old);
      return this.get(ownerId, id, tx);
    });
    await this.vacancy.tellWaiting({ id });
    return saved;
  }
  private roomIn(old: Full, roomId: string) {
    const room = old.rooms.find((r) => r.id === roomId);
    if (!room) throw new NotFoundException('That room type isn’t part of this home.');
    return room;
  }
  /** Adds or takes away one bed, and refuses to pass zero or the total. */
  private async shift(tx: Tx, roomId: string, change: 1 | -1) {
    const count = await tx.$executeRaw`UPDATE "RoomType" SET "availableBeds" = "availableBeds" + ${change} WHERE id = ${roomId} AND "availableBeds" + ${change} BETWEEN 0 AND "totalBeds"`;
    if (!count) throw new ConflictException(change < 0 ? 'No free beds are left in that room type.' : 'All beds in that room type are already free.');
  }

  /** One bed filled (-1) or vacated (+1). */
  changeBeds(ownerId: string, id: string, roomId: string, change: 1 | -1) {
    return this.counts(ownerId, id, (tx, old) => this.shift(tx, this.roomIn(old, roomId).id, change));
  }

  /** A bed that is taken now and will be free from a date. */
  addOpening(ownerId: string, id: string, roomId: string, freeOn: string) {
    return this.counts(ownerId, id, (tx, old) => {
      const room = this.roomIn(old, roomId);
      if (room.openings.length >= room.totalBeds - room.availableBeds) throw new ConflictException('Every taken bed in that room type already has a date.');
      return tx.opening.create({ data: { roomTypeId: roomId, freeOn: dateOnly(freeOn) } });
    });
  }

  /** Takes a date away. With `left`, the person has gone and the bed is free now. */
  endOpening(ownerId: string, id: string, openingId: string, left: boolean) {
    return this.counts(ownerId, id, async (tx, old) => {
      const opening = old.rooms.flatMap((r) => r.openings).find((o) => o.id === openingId);
      if (!opening) throw new NotFoundException('That date has already been taken off.');
      if (opening.moveInId) throw new ConflictException('This date comes from a tenant’s notice. Change it in Visit requests.');
      await tx.opening.delete({ where: { id: openingId } });
      if (left) await this.shift(tx, opening.roomTypeId, 1);
    });
  }

  saveCharges(ownerId: string, id: string, charges: ChargesInput) {
    return this.change(ownerId, id, async (tx, old) => {
      await tx.charge.deleteMany({ where: { propertyId: id } });
      for (const c of charges) await tx.charge.create({ data: { ...c, propertyId: id } });
      const oneTime = (list: ChargesInput) => list.reduce((n, c) => n + (c.compulsory && c.frequency === 'ONE_TIME' ? c.amountPaise : 0), 0);
      return monthlyCharges(old.charges) !== monthlyCharges(charges) || oneTime(old.charges) !== oneTime(charges);
    });
  }

  async addPhoto(ownerId: string, id: string, data: Buffer, takenOn: string) {
    await this.get(ownerId, id);
    const file = await stored(savePhoto(data));
    try {
      return await this.change(ownerId, id, async (tx, old) => {
        if (old.photos.length >= MAX_PHOTOS) throw new ConflictException(`You can add up to ${MAX_PHOTOS} photos.`);
        await tx.photo.create({ data: { propertyId: id, file, takenOn: dateOnly(takenOn), takenBy: 'OWNER', position: (old.photos.at(-1)?.position ?? 0) + 1 } });
        return false;
      });
    } catch (e) { await deletePhoto(file); throw e; }
  }

  async removePhoto(ownerId: string, id: string, photoId: string) {
    let file: string | undefined;
    const result = await this.change(ownerId, id, async (tx, old) => {
      const photo = old.photos.find((p) => p.id === photoId);
      if (!photo) throw new NotFoundException('That photo isn’t part of this home.');
      if (old.status !== 'DRAFT' && old.photos.length <= 3) throw new ConflictException('Keep at least 3 photos. Add a new one before removing this.');
      file = photo.file;
      await tx.photo.delete({ where: { id: photoId } });
      return false;
    });
    if (file) await deletePhoto(file);
    return result;
  }

  async saveLicence(ownerId: string, id: string, type: LicenceType, data: Buffer, body: { number: string; expiresOn: string }) {
    await this.get(ownerId, id);
    const saved = await stored(saveLicence(data));
    let old: { file: string } | null = null;
    try {
      const result = await this.change(ownerId, id, async (tx) => {
        const where = { propertyId_type: { propertyId: id, type } };
        old = await tx.licence.findUnique({ where, select: { file: true } });
        const row = { ...saved, number: body.number, expiresOn: dateOnly(body.expiresOn), checkStatus: 'PENDING' as const, checkedAt: null, checkedById: null, checklist: [] };
        await tx.licence.upsert({ where, create: { ...row, propertyId: id, type }, update: row });
        return true;
      });
      if (old) await deleteLicence((old as { file: string }).file);
      return result;
    } catch (e) { await deleteLicence(saved.file); throw e; }
  }

  submit(ownerId: string, id: string) {
    return this.change(ownerId, id, async (tx, old) => {
      if (old.status !== 'DRAFT' && old.status !== 'REJECTED') throw new ConflictException('This home has already been submitted.');
      const left = missing(old);
      if (left.length) throw new BadRequestException(`Before you submit: ${left.join('. ')}.`);
      await tx.property.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date(), rejectionReason: null } });
      return false;
    });
  }
}
