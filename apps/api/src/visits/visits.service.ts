import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, VisitStatus } from '@prisma/client';
import type { SessionUser } from '../auth/sessions';
import { Db } from '../common/prisma';
import { dateOnly, isoDay, today } from '../common/validate';
import { Mailer } from '../mail/mailer';
import { isPublic, lockProperty } from '../properties/rules';
import { VacancyService } from '../agents/bed-watcher';
import type { AskInput, Move, MoveInInput, ReviewInput } from './visits.controller';

export const MAX_OPEN = 5;
const OPEN: VisitStatus[] = ['REQUESTED', 'CONFIRMED'];
const DAY = 86_400_000;
const person = { select: { name: true, phone: true, email: true, suspended: true } } as const;
const include = {
  tenant: person, roomType: { select: { id: true, sharing: true, ac: true } },
  property: { select: { id: true, name: true, address: true, city: true, locality: true, food: true, isDemo: true, ownerId: true, owner: person, rooms: { select: { id: true, sharing: true, ac: true, availableBeds: true } } } },
  moveIn: { select: { roomTypeId: true, date: true, confirmedByTenantAt: true, confirmedByOwnerAt: true, movedOutAt: true, opening: { select: { freeOn: true } }, review: { select: { id: true } } } },
} satisfies Prisma.VisitInclude;
type Row = Prisma.VisitGetPayload<{ include: typeof include }>;
type Tx = Prisma.TransactionClient;

const when = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(d);

@Injectable()
export class VisitsService {
  constructor(private readonly db: Db, private readonly mailer: Mailer, private readonly vacancy: VacancyService) {}

  /** What one side sees. The other side's phone number is added only once the visit is confirmed. */
  private view(me: SessionUser, v: Row) {
    const other = me.id === v.tenantId ? v.property.owner : v.tenant;
    const { owner: _owner, ownerId: _ownerId, ...property } = v.property;
    const share = v.status === 'CONFIRMED' || v.status === 'COMPLETED';
    return {
      id: v.id, startsAt: v.startsAt, status: v.status, notes: v.notes, roomType: v.roomType, property,
      with: { name: share ? other.name : other.name.split(' ')[0], phone: share ? other.phone || null : null },
      moveIn: v.moveIn && {
        roomTypeId: v.moveIn.roomTypeId, date: v.moveIn.date, tenant: !!v.moveIn.confirmedByTenantAt, owner: !!v.moveIn.confirmedByOwnerAt, movedOutAt: v.moveIn.movedOutAt, leavingOn: v.moveIn.opening?.freeOn ?? null, reviewed: !!v.moveIn.review,
      },
    };
  }
  private mine = (me: SessionUser): Prisma.VisitWhereInput => (me.role === 'OWNER' ? { property: { ownerId: me.id } } : { tenantId: me.id });

  async list(me: SessionUser) {
    const rows = await this.db.visit.findMany({ where: this.mine(me), include, orderBy: { startsAt: 'desc' }, take: 200 });
    return rows.map((v) => this.view(me, v));
  }

  async ask(me: SessionUser, { propertyId, roomTypeId, startsAt, notes }: AskInput) {
    const now = Date.now();
    const field = (name: string, message: string) => new BadRequestException({ message, fields: { [name]: message } });
    if (startsAt.getTime() < now + 3_600_000) throw field('startsAt', 'Choose a time at least one hour from now.');
    if (startsAt.getTime() > now + 30 * DAY) throw field('startsAt', 'Choose a day in the next 30 days.');
    const minutes = (Math.floor(startsAt.getTime() / 60_000) + 330) % 1440; // India is 5 hours 30 minutes ahead of UTC.
    if (minutes < 8 * 60 || minutes > 20 * 60) throw field('startsAt', 'Choose a time between 8 am and 8 pm.');

    const { v, owner } = await this.db.$transaction(async (tx) => {
      // One request at a time per tenant, so the limit can't be passed by sending several at once.
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${me.id} FOR UPDATE`;
      const room = await tx.roomType.findFirst({ where: { id: roomTypeId, property: { id: propertyId, ...isPublic() } }, include: { property: { include: { owner: person } } } });
      if (!room) throw new NotFoundException('This home isn’t listed right now.');
      const soon = room.availableBeds ? 1 : await tx.opening.count({ where: { roomTypeId, freeOn: { gte: dateOnly(today()) } } });
      if (!soon) throw new ConflictException('That room type is full. Choose another.');
      const open = await tx.visit.findMany({ where: { tenantId: me.id, status: { in: OPEN }, startsAt: { gt: new Date() } }, select: { propertyId: true } });
      if (open.some((o) => o.propertyId === propertyId)) throw new ConflictException('You already have a visit planned here. See My visits.');
      if (open.length >= MAX_OPEN) throw new ConflictException(`You can have ${MAX_OPEN} open visits at a time. Cancel one to ask for another.`);
      const v = await tx.visit.create({ data: { tenantId: me.id, propertyId, roomTypeId, startsAt, notes }, include });
      return { v, owner: room.property.owner };
    });
    this.mailer.send(owner.email, `Visit request for ${v.property.name}`, `${me.name.split(' ')[0]} would like to visit on ${when(startsAt)}. Confirm or decline it.`, '/owner/visits');
    return this.view(me, v);
  }

  /** Loads one visit this person is part of, and holds it until the change is done. */
  private async hold(tx: Tx, me: SessionUser, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "Visit" WHERE id = ${id} FOR UPDATE`;
    const v = await tx.visit.findFirst({ where: { id, ...this.mine(me) }, include });
    if (!v) throw new NotFoundException('We couldn’t find that visit.');
    return v;
  }

  async move(me: SessionUser, id: string, move: Move) {
    if (me.role !== 'OWNER' && move !== 'cancel') throw new ForbiddenException('Only the owner can do that.');
    const v = await this.db.$transaction(async (tx) => {
      const old = await this.hold(tx, me, id);
      const past = old.startsAt <= new Date();
      const rules: Record<Move, [ok: boolean, to: VisitStatus]> = {
        confirm: [old.status === 'REQUESTED' && !past, 'CONFIRMED'],
        decline: [old.status === 'REQUESTED', 'DECLINED'],
        cancel: [OPEN.includes(old.status) && !past, 'CANCELLED'],
        complete: [old.status === 'CONFIRMED' && past, 'COMPLETED'],
        'no-show': [old.status === 'CONFIRMED' && past && !old.moveIn, 'NO_SHOW'],
      };
      const [ok, status] = rules[move];
      if (!ok) throw new ConflictException('This visit has changed or its time has passed. Refresh to see the latest.');
      if (move === 'confirm' && (old.tenant.suspended || !await tx.property.count({ where: { id: old.property.id, ...isPublic() } }))) {
        throw new ConflictException('This home isn’t live right now, so visits can’t be confirmed.');
      }
      return tx.visit.update({ where: { id }, data: { status }, include });
    });
    const byOwner = me.role === 'OWNER';
    const messages: Partial<Record<Move, [string, string]>> = {
      confirm: ['Your visit is confirmed', `${v.property.name} expects you on ${when(v.startsAt)}. The owner’s number is on your visits page.`],
      decline: ['Your visit was declined', `${v.property.name} can’t host you on ${when(v.startsAt)}. You can ask for another time.`],
      cancel: ['A visit was cancelled', `The visit to ${v.property.name} on ${when(v.startsAt)} was cancelled by the ${byOwner ? 'owner' : 'tenant'}.`],
    };
    const mail = messages[move];
    if (mail) this.mailer.send(byOwner ? v.tenant.email : v.property.owner.email, ...mail, byOwner ? '/visits' : '/owner/visits');
    return this.view(me, v);
  }

  /** Each side confirms the same room and date. When both have, one bed is taken, exactly once. */
  async moveIn(me: SessionUser, id: string, { roomTypeId, date }: MoveInInput) {
    const mineKey = me.role === 'OWNER' ? 'confirmedByOwnerAt' : 'confirmedByTenantAt';
    const otherKey = me.role === 'OWNER' ? 'confirmedByTenantAt' : 'confirmedByOwnerAt';
    const v = await this.db.$transaction(async (tx) => {
      const old = await this.hold(tx, me, id);
      if (!(old.status === 'COMPLETED' || (old.status === 'CONFIRMED' && old.startsAt <= new Date()))) throw new ConflictException('A move-in can be confirmed after the visit.');
      if (old.moveIn?.confirmedByOwnerAt && old.moveIn.confirmedByTenantAt) throw new ConflictException('This move-in is already confirmed.');
      if (!old.property.rooms.some((r) => r.id === roomTypeId)) throw new BadRequestException('That room type isn’t part of this home.');
      const visitDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(old.startsAt);
      if (date < visitDay) throw new BadRequestException({ message: 'The move-in can’t be before the visit.', fields: { date: 'The move-in can’t be before the visit.' } });
      const same = old.moveIn?.roomTypeId === roomTypeId && isoDay(old.moveIn.date) === date;
      const now = new Date();
      const data = { roomTypeId, date: dateOnly(date), [mineKey]: now, ...(!same && { [otherKey]: null }) };
      await tx.moveIn.upsert({ where: { visitId: id }, create: { visitId: id, ...data }, update: data });
      if (same && old.moveIn?.[otherKey]) {
        const { count } = await tx.roomType.updateMany({ where: { id: roomTypeId, availableBeds: { gt: 0 } }, data: { availableBeds: { decrement: 1 } } });
        if (!count) throw new ConflictException('That room type shows no free beds. The owner needs to correct the bed count first.');
      }
      return tx.visit.update({ where: { id }, data: { status: 'COMPLETED' }, include });
    });
    const done = v.moveIn?.confirmedByOwnerAt && v.moveIn.confirmedByTenantAt;
    const [email, path] = me.role === 'OWNER' ? [v.tenant.email, '/visits'] : [v.property.owner.email, '/owner/visits'];
    this.mailer.send(email, done ? 'Move-in confirmed' : 'Please confirm a move-in', done ? `Both sides confirmed the move-in at ${v.property.name}.` : `Check the room and date for ${v.property.name}, then confirm.`, path);
    return this.view(me, v);
  }

  /** Notice: either side says when the tenant will leave, or takes it back. The bed is shown as free from that date. */
  async leaving(me: SessionUser, id: string, date: string | null) {
    const v = await this.db.$transaction(async (tx) => {
      const { moveIn: m } = await this.hold(tx, me, id);
      if (!m?.confirmedByOwnerAt || !m.confirmedByTenantAt || m.movedOutAt) throw new ConflictException('Notice can be given only while someone lives here.');
      const { id: moveInId } = await tx.moveIn.findUniqueOrThrow({ where: { visitId: id }, select: { id: true } });
      if (date) await tx.opening.upsert({ where: { moveInId }, create: { moveInId, roomTypeId: m.roomTypeId, freeOn: dateOnly(date) }, update: { freeOn: dateOnly(date) } });
      else await tx.opening.deleteMany({ where: { moveInId } });
      return tx.visit.findUniqueOrThrow({ where: { id }, include });
    });
    const byOwner = me.role === 'OWNER';
    const who = byOwner ? 'owner' : 'tenant';
    this.mailer.send(byOwner ? v.tenant.email : v.property.owner.email, date ? 'A leaving date was set' : 'A leaving date was taken back',
      date ? `The ${who} says the stay at ${v.property.name} ends on ${new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(dateOnly(date))}. If that’s wrong, call them.` : `The ${who} took back the leaving date for ${v.property.name}.`, byOwner ? '/visits' : '/owner/visits');
    return this.view(me, v);
  }

  /** Either side can say the tenant left. The bed is free again straight away, exactly once. */
  async moveOut(me: SessionUser, id: string) {
    const v = await this.db.$transaction(async (tx) => {
      const { moveIn: m, property } = await this.hold(tx, me, id);
      if (!m?.confirmedByOwnerAt || !m.confirmedByTenantAt) throw new ConflictException('A move-out can be recorded after both sides confirm the move-in.');
      if (m.movedOutAt) throw new ConflictException('This move-out is already recorded.');
      await tx.moveIn.update({ where: { visitId: id }, data: { movedOutAt: new Date() } });
      await tx.opening.deleteMany({ where: { moveIn: { visitId: id } } });
      await lockProperty(tx, property.id); // So nobody can ask to be told about a bed while this one is being freed.
      // Never above the total, in case the owner already freed the bed by hand.
      await tx.$executeRaw`UPDATE "RoomType" SET "availableBeds" = LEAST("availableBeds" + 1, "totalBeds") WHERE id = ${m.roomTypeId}`;
      return tx.visit.findUniqueOrThrow({ where: { id }, include });
    });
    await this.vacancy.tellWaiting({ id: v.property.id });
    const byOwner = me.role === 'OWNER';
    this.mailer.send(byOwner ? v.tenant.email : v.property.owner.email, 'A move-out was recorded', `The ${byOwner ? 'owner' : 'tenant'} says the stay at ${v.property.name} has ended, so the bed is shown as free. If that’s wrong, call them.`, byOwner ? '/visits' : '/owner/visits');
    return this.view(me, v);
  }

  async review(me: SessionUser, id: string, body: ReviewInput) {
    return this.db.$transaction(async (tx) => {
      const v = await this.hold(tx, me, id);
      const m = await tx.moveIn.findUnique({ where: { visitId: id }, include: { review: true } });
      if (!m?.confirmedByOwnerAt || !m.confirmedByTenantAt) throw new ForbiddenException('You can review a home after both sides confirm you moved in.');
      if (m.review) throw new ConflictException('You have already reviewed this stay.');
      const served = v.property.food !== 'NONE';
      if (served && body.food === null) throw new BadRequestException({ message: 'Rate the food too.', fields: { food: 'Rate the food too.' } });
      await tx.review.create({ data: { ...body, food: served ? body.food : null, moveInId: m.id } });
      return { ok: true };
    });
  }

  /** Used when an admin suspends a person or a home: nobody should turn up for a visit there. */
  async cancelUpcoming(where: Prisma.VisitWhereInput) {
    const rows = await this.db.visit.findMany({ where: { ...where, status: { in: OPEN }, startsAt: { gt: new Date() } }, include });
    await this.db.visit.updateMany({ where: { id: { in: rows.map((r) => r.id) }, status: { in: OPEN } }, data: { status: 'CANCELLED' } });
    for (const v of rows) {
      for (const [email, path] of [[v.tenant.email, '/visits'], [v.property.owner.email, '/owner/visits']]) {
        this.mailer.send(email, 'A visit was cancelled', `RentTent cancelled the visit to ${v.property.name} on ${when(v.startsAt)}.`, path);
      }
    }
  }
}
