import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { HubProfile, Prisma } from '@prisma/client';
import { connect, whereTheyLive } from '../agents/connector';
import type { SessionUser } from '../auth/sessions';
import { ChatsService } from '../chats/chats.service';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { Mailer } from '../mail/mailer';
import { allowed, first, pair } from '../matches/matches.service';
import type { AreaInput, EventInput, HubInput } from './hub.controller';

const MOST_EVENTS = 3;
/** An event stays on the page for a few hours after it starts, so guests can still find the place. */
const running = () => ({ gt: new Date(Date.now() - 4 * 3_600_000) });
const GONE = 'That person isn’t in the hub right now.';
const NO_EVENT = 'That event isn’t on any more.';
const lock = (tx: Prisma.TransactionClient, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
const include = {
  host: { select: { name: true, email: true, hub: true } },
  guests: { include: { user: { select: { name: true, email: true, suspended: true, hub: { select: { id: true } } } } }, orderBy: { id: 'asc' } },
} satisfies Prisma.HubEventInclude;
type Row = Prisma.HubEventGetPayload<{ include: typeof include }>;

/** People who agreed to be found, and the events they hold. Everything here needs the hub to be on for both sides. */
@Injectable()
export class HubService {
  constructor(private readonly db: Db, private readonly chats: ChatsService, private readonly mailer: Mailer, private readonly live: Live) {}

  async mine(me: SessionUser) { return { me: await this.db.hubProfile.findUnique({ where: { userId: me.id }, omit: { userId: true } }) }; }

  async save(me: SessionUser, { adult: _a, share: _s, ...rest }: HubInput) {
    const data = { ...rest, areaAt: new Date() };
    await this.db.hubProfile.upsert({ where: { userId: me.id }, create: { ...data, userId: me.id }, update: data });
    await this.tellCity(rest.city);
    return this.mine(me);
  }
  async move(me: SessionUser, { city, area }: AreaInput) {
    const old = await this.member(me);
    await this.db.hubProfile.update({ where: { userId: me.id }, data: { city, area, areaAt: new Date(), ...(old.city !== city && { workArea: null }) } });
    await this.tellCity(city, old.city);
    return this.mine(me);
  }
  async turn(me: SessionUser, on: boolean) {
    if (!on && await this.db.hubEvent.count({ where: { hostId: me.id, cancelledAt: null, startsAt: running() } })) throw new ConflictException('You have an event coming up. Cancel it before you hide.');
    const { count } = await this.db.hubProfile.updateMany({ where: { userId: me.id }, data: { on } });
    if (!count) throw new NotFoundException('Join the hub first.');
    const { me: mine } = await this.mine(me);
    await this.tellCity(mine!.city);
    return { me: mine };
  }
  /** Removes everything they shared. A "no" is kept, so that person doesn't come back if they join again. */
  async remove(me: SessionUser) {
    const old = await this.db.hubProfile.findUnique({ where: { userId: me.id } });
    await this.cancelAll(me.id);
    await this.db.$transaction([
      this.db.hubProfile.deleteMany({ where: { userId: me.id } }),
      this.db.hubLink.deleteMany({ where: { OR: [{ fromId: me.id }, { toId: me.id }] } }),
    ]);
    if (old) await this.tellCity(old.city);
    return { me: null };
  }

  /** People here often look at the same city, so their pages change together. */
  private async tellCity(...cities: string[]) {
    const rows = await this.db.hubProfile.findMany({ where: { on: true, city: { in: cities } }, select: { userId: true } });
    this.live.tell(rows.map((r) => r.userId));
  }
  private async member(me: SessionUser) {
    const mine = await this.db.hubProfile.findUnique({ where: { userId: me.id } });
    if (!mine?.on) throw new ConflictException('Join the hub first.');
    return mine;
  }
  /** Everyone who said no to this person, or was told no by them, here or as a roommate. */
  private async apart(me: SessionUser) {
    const rows = await this.db.match.findMany({ where: { status: 'NO', OR: [{ fromId: me.id }, { toId: me.id }] }, select: { fromId: true, toId: true } });
    return rows.map((m) => (m.fromId === me.id ? m.toId : m.fromId));
  }

  /** People in one city who share a company, college or home state, plus friends and anyone who asked. Best first. */
  async people(me: SessionUser, inCity?: string) {
    const mine = await this.member(me), city = inCity ?? mine.city;
    const [apart, links] = await Promise.all([this.apart(me), this.db.hubLink.findMany({ where: { OR: [{ fromId: me.id }, { toId: me.id }] } })]);
    const rows = await this.db.hubProfile.findMany({ where: { on: true, city, userId: { notIn: [me.id, ...apart] }, user: { suspended: false } }, include: { user: { select: { name: true } } }, orderBy: { areaAt: 'desc' }, take: 2000 });
    const found = rows.flatMap((them) => {
      const link = links.find((l) => l.fromId === them.userId || l.toId === them.userId), { same, score, reasons } = connect(mine, them);
      if (!allowed(mine, them) || (!same.length && !link)) return [];
      return [{
        id: them.id, name: first(them.user.name), city: them.city, area: them.area, areaAt: them.areaAt, same, score, reasons,
        // Someone's own details are shown only to people who share theirs.
        company: mine.company ? them.company : null, college: mine.college ? them.college : null, homeState: mine.homeState ? them.homeState : null,
        state: !link ? 'none' as const : link.status === 'YES' ? 'friend' as const : link.fromId === me.id ? 'asked' as const : 'asksMe' as const,
      }];
    }).sort((a, b) => Number(b.state === 'asksMe') - Number(a.state === 'asksMe') || Number(b.state === 'friend') - Number(a.state === 'friend') || b.score - a.score);
    // Counted from everyone found, so the map and the hints are right even when the list is cut.
    const areas = [...new Set(found.map((p) => p.area))].map((area) => ({ area, people: found.filter((p) => p.area === area).length, friends: found.filter((p) => p.area === area && p.state === 'friend').length }));
    return { city, areas, live: whereTheyLive(mine, found), people: found.slice(0, 100) };
  }

  private async two(me: SessionUser, id: string) {
    const mine = await this.member(me);
    const them = await this.db.hubProfile.findFirst({ where: { id, on: true, user: { suspended: false } }, include: { user: { select: { name: true, email: true } } } });
    if (!them || them.userId === me.id || !allowed(mine, them)) throw new NotFoundException(GONE);
    return { mine, them };
  }
  /** For reports: the user behind these details, if this person may see them. */
  async seen(me: SessionUser, id: string) {
    const two = await this.two(me, id).catch(() => null);
    const match = two && await this.db.match.findUnique({ where: { key: pair(me.id, two.them.userId) } });
    return match?.status === 'NO' && match.fromId !== me.id ? undefined : two?.them.userId;
  }

  /** Says yes or no to someone. Two yeses make them friends and open their one chat. */
  async answer(me: SessionUser, id: string, yes: boolean) {
    const { mine, them } = await this.two(me, id);
    const key = pair(me.id, them.userId), ids: [string, string] = [me.id, them.userId];
    const result = await this.db.$transaction(async (tx) => {
      await lock(tx, key);
      const [link, match] = [await tx.hubLink.findUnique({ where: { key } }), await tx.match.findUnique({ where: { key } })];
      if (match?.status === 'NO') throw new NotFoundException(GONE);
      if (!yes) {
        const no = { fromId: me.id, toId: them.userId, status: 'NO' as const };
        await tx.match.upsert({ where: { key }, create: { key, ...no }, update: no });
        await tx.hubLink.deleteMany({ where: { key } });
        await tx.chat.updateMany({ where: { key: `match:${key}`, closedById: null }, data: { closedById: me.id } });
        // Neither may keep a place at the other's events, or they could still meet there.
        await tx.hubGuest.deleteMany({ where: { OR: [{ userId: me.id, event: { hostId: them.userId } }, { userId: them.userId, event: { hostId: me.id } }], event: { startsAt: running() } } });
        return { state: 'no' as const, chatId: null };
      }
      if (link?.status === 'YES') throw new ConflictException('You are already connected. See Messages.');
      if (!link) {
        if (!connect(mine, them).same.length) throw new NotFoundException(GONE);
        await tx.hubLink.create({ data: { key, fromId: me.id, toId: them.userId, status: 'ASKED' } });
        return { state: 'asked' as const, chatId: null, asked: true };
      }
      if (link.fromId === me.id) return { state: 'asked' as const, chatId: null };
      await tx.hubLink.update({ where: { key }, data: { status: 'YES' } });
      return { state: 'friend' as const, chatId: (await this.chats.start(tx, `match:${key}`, ids)).id };
    });
    if ('asked' in result) this.mailer.send(them.user.email, `${first(me.name)} would like to connect`, `${first(me.name)} found you in the hub. Say yes or no.`, '/hub');
    if (result.chatId) this.mailer.send(them.user.email, `${first(me.name)} said yes`, 'You are connected, and can now write to each other on RentTent.', `/messages/${result.chatId}`);
    this.live.tell(yes ? ids : [me.id]); // A no is never announced.
    return { state: result.state, chatId: result.chatId };
  }

  /** Whether this person may know about an event. The same rule is used everywhere. */
  private sees(mine: HubProfile, e: Row, apart: string[]) {
    if (e.hostId === mine.userId) return true;
    return !!e.host.hub?.on && !apart.includes(e.hostId) && allowed(mine, e.host.hub) && (!e.sameOnly || e.host.hub.person === mine.person);
  }
  private async one(me: SessionUser, id: string) {
    const [mine, apart, e] = await Promise.all([this.member(me), this.apart(me), this.db.hubEvent.findFirst({ where: { id, cancelledAt: null, startsAt: running(), host: { suspended: false } }, include })]);
    if (!e || !this.sees(mine, e, apart)) throw new NotFoundException(NO_EVENT);
    return e;
  }
  async seesEvent(me: SessionUser, id: string) { return this.one(me, id).then(() => true, () => false); }

  async events(me: SessionUser, inCity?: string) {
    const [mine, apart] = await Promise.all([this.member(me), this.apart(me)]);
    // Your own events and the ones you go to are shown whichever city you look at.
    const rows = await this.db.hubEvent.findMany({ where: { cancelledAt: null, startsAt: running(), host: { suspended: false }, OR: [{ city: inCity ?? mine.city }, { hostId: me.id }, { guests: { some: { userId: me.id } } }] }, include, orderBy: { startsAt: 'asc' }, take: 300 });
    return rows.filter((e) => this.sees(mine, e, apart)).slice(0, 100).map((e) => {
      const host = e.hostId === me.id, guest = e.guests.find((g) => g.userId === me.id);
      const guests = e.guests.filter((g) => !g.user.suspended);
      return {
        id: e.id, kind: e.kind, title: e.title, about: e.about, city: e.city, area: e.area, startsAt: e.startsAt, spots: e.spots, going: guests.filter((g) => g.status === 'YES').length,
        only: e.sameOnly ? e.host.hub!.person : null, host: host ? null : first(e.host.name), state: guest?.status ?? null,
        place: host || guest?.status === 'YES' ? e.place : null,
        guests: host ? guests.filter((g) => g.status !== 'NO').map((g) => ({ id: g.id, name: first(g.user.name), status: g.status, person: g.user.hub?.id ?? null })) : null,
      };
    });
  }

  async host(me: SessionUser, body: EventInput) {
    await this.member(me);
    const { id } = await this.db.$transaction(async (tx) => {
      await lock(tx, `host:${me.id}`);
      if (await tx.hubEvent.count({ where: { hostId: me.id, cancelledAt: null, startsAt: { gt: new Date() } } }) >= MOST_EVENTS) throw new ConflictException(`You can have ${MOST_EVENTS} events coming up at a time.`);
      return tx.hubEvent.create({ data: { ...body, startsAt: new Date(body.startsAt), hostId: me.id }, select: { id: true } });
    });
    await this.tellCity(body.city);
    return { id };
  }

  /** Asks to come. The host decides, because the place may be their home. */
  async ask(me: SessionUser, id: string) {
    const e = await this.one(me, id);
    if (e.hostId === me.id) throw new ConflictException('This is your own event.');
    if (e.startsAt < new Date()) throw new ConflictException('This event has already started.');
    const { count } = await this.db.hubGuest.createMany({ data: { eventId: id, userId: me.id }, skipDuplicates: true });
    if (count) this.mailer.send(e.host.email, `${first(me.name)} would like to come`, `${first(me.name)} asked to come to ${e.title}. They see the exact place only if you say yes.`, '/hub/events');
    this.live.tell([me.id, e.hostId]);
    return { ok: true };
  }
  /** A guest who was told no stays on the list, so they can't ask again and again. */
  async leave(me: SessionUser, id: string) {
    const e = await this.db.hubEvent.findUnique({ where: { id }, select: { hostId: true } });
    await this.db.hubGuest.deleteMany({ where: { eventId: id, userId: me.id, status: { not: 'NO' } } });
    this.live.tell([me.id, ...(e ? [e.hostId] : [])]);
    return { ok: true };
  }
  async guest(me: SessionUser, id: string, yes: boolean) {
    const g = await this.db.$transaction(async (tx) => {
      const found = await tx.hubGuest.findFirst({ where: { id, user: { suspended: false }, event: { hostId: me.id, cancelledAt: null, startsAt: running() } }, include: { event: true, user: { select: { email: true } } } });
      if (!found) throw new NotFoundException('That person isn’t on the list any more.');
      await lock(tx, `event:${found.eventId}`);
      if (yes && await tx.hubGuest.count({ where: { eventId: found.eventId, status: 'YES', id: { not: id }, user: { suspended: false } } }) >= found.event.spots) throw new ConflictException('All places are taken.');
      const { count } = await tx.hubGuest.updateMany({ where: { id, status: yes ? 'ASKED' : { not: 'NO' } }, data: { status: yes ? 'YES' : 'NO' } });
      return { ...found, changed: count > 0 };
    });
    if (g.changed && (yes || g.status === 'YES')) {
      this.mailer.send(g.user.email, yes ? `You’re going to ${g.event.title}` : `Your place at ${g.event.title} was taken back`, yes ? 'The host said yes. You can now see the exact place on RentTent.' : 'The host can’t have you this time.', '/hub/events');
    }
    this.live.tell([me.id, g.userId]);
    return { ok: true };
  }

  private async stop(where: Prisma.HubEventWhereInput) {
    const rows = await this.db.hubEvent.findMany({ where: { ...where, cancelledAt: null, startsAt: running() }, include });
    for (const e of rows) {
      const { count } = await this.db.hubEvent.updateMany({ where: { id: e.id, cancelledAt: null }, data: { cancelledAt: new Date() } });
      if (!count) continue;
      for (const g of e.guests) if (g.status !== 'NO' && !g.user.suspended) this.mailer.send(g.user.email, `${e.title} is cancelled`, 'This event won’t take place. Please don’t go there.', '/hub/events');
      await this.tellCity(e.city);
      this.live.tell([e.hostId, ...e.guests.map((g) => g.userId)]);
    }
    return rows.length;
  }
  async cancel(me: SessionUser, id: string) {
    if (!await this.stop({ id, hostId: me.id })) throw new NotFoundException(NO_EVENT);
    return { ok: true };
  }
  /** When someone leaves the hub or is suspended: their events end, and they come off other people's lists. */
  async cancelAll(userId: string) {
    await this.stop({ hostId: userId });
    await this.db.hubGuest.deleteMany({ where: { userId, event: { startsAt: running() } } });
  }
  async takeDown(admin: SessionUser, id: string) {
    if (!await this.stop({ id })) throw new NotFoundException(NO_EVENT);
    await this.db.auditLog.create({ data: { actorId: admin.id, action: 'REMOVED_EVENT', entity: 'HubEvent', entityId: id } });
    return { ok: true };
  }
}
