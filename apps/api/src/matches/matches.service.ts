import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Match, Roommate } from '@prisma/client';
import type { SessionUser } from '../auth/sessions';
import { ChatsService } from '../chats/chats.service';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { dateOnly } from '../common/validate';
import { Mailer } from '../mail/mailer';
import type { RoommateInput } from './matches.controller';

const DAY = 86_400_000;
const PERSONAL = ['company', 'college', 'hometown'] as const;
type Personal = (typeof PERSONAL)[number];
type Them = Roommate & { user: { name: string; email: string } };
const user = { select: { name: true, email: true } } as const;

/** "Infosys Ltd." and "infosys ltd" are the same place. */
export const plain = (s: string | null) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const pair = (a: string, b: string) => [a, b].sort().join(':');
export const first = (name: string) => name.split(' ')[0];

type Seen = Pick<Roommate, 'person' | 'sameOnly'>;
/** Both choices must allow it, so nobody is shown to someone they left out. */
export const allowed = (a: Seen, b: Seen) => a.person === b.person || (!a.sameOnly && !b.sameOnly);

/** Why these two may suit each other, in words, so people can judge it for themselves. */
export function compare(me: Roommate, them: Roommate) {
  const same = PERSONAL.filter((k) => plain(me[k]) !== '' && plain(me[k]) === plain(them[k]));
  const areas = me.city === them.city ? me.areas.filter((a) => them.areas.includes(a)) : [];
  const near = Math.abs(me.budgetPaise - them.budgetPaise) <= 0.25 * Math.max(me.budgetPaise, them.budgetPaise);
  const soon = me.moveBy && them.moveBy && Math.abs(me.moveBy.getTime() - them.moveBy.getTime()) <= 30 * DAY;
  const list: [boolean, number, string][] = [
    [same.includes('company'), 4, `Works at ${them.company} too`], [same.includes('college'), 4, `Goes to ${them.college} too`], [same.includes('hometown'), 2, `From ${them.hometown} too`],
    [areas.length > 0, Math.min(areas.length, 2) * 2, `Also looking in ${areas.join(', ')}`], [near, 2, 'A similar budget'], [!!soon, 1, 'Moving at a similar time'],
    [me.smokes === them.smokes, 2, me.smokes ? 'You both smoke' : 'Neither of you smokes'], [me.veg === them.veg, 1, me.veg ? 'You both eat veg' : 'You both eat anything'],
    [me.hours === them.hours, 1, { EARLY: 'You both start early', LATE: 'You both stay up late', MIXED: 'You both keep mixed hours' }[me.hours]],
  ];
  const yes = list.filter(([ok]) => ok);
  return { same, score: yes.reduce((n, [, points]) => n + points, 0), reasons: yes.map(([, , words]) => words) };
}

@Injectable()
export class MatchesService {
  constructor(private readonly db: Db, private readonly chats: ChatsService, private readonly mailer: Mailer, private readonly live: Live) {}

  async mine(me: SessionUser) { return { me: await this.db.roommate.findUnique({ where: { userId: me.id }, omit: { userId: true } }) }; }

  async save(me: SessionUser, { adult: _, moveBy, ...rest }: RoommateInput) {
    const data = { ...rest, moveBy: moveBy ? dateOnly(moveBy) : null };
    await this.db.roommate.upsert({ where: { userId: me.id }, create: { ...data, userId: me.id }, update: data });
    return this.mine(me);
  }
  async turn(me: SessionUser, on: boolean) {
    const { count } = await this.db.roommate.updateMany({ where: { userId: me.id }, data: { on } });
    if (!count) throw new NotFoundException('Tell us what you’re looking for first.');
    return this.mine(me);
  }
  /** Removes everything they shared. A "no" is kept, so that person doesn't come back if they join again. */
  async remove(me: SessionUser) {
    await this.db.$transaction([
      this.db.roommate.deleteMany({ where: { userId: me.id } }),
      this.db.match.deleteMany({ where: { status: 'ASKED', OR: [{ fromId: me.id }, { toId: me.id }] } }),
    ]);
    return { me: null };
  }

  /** What one person sees of another: their company, college or hometown only if they share their own. */
  private card(me: Roommate, them: Them, match?: Match) {
    const { same, score, reasons } = compare(me, them);
    return {
      id: them.id, name: first(them.user.name), city: them.city, areas: them.areas, budgetPaise: them.budgetPaise, moveBy: them.moveBy, about: them.about,
      company: me.company ? them.company : null, college: me.college ? them.college : null, hometown: me.hometown ? them.hometown : null,
      same: same as Personal[], score, reasons, state: !match ? 'none' as const : match.fromId === me.userId ? 'asked' as const : 'asksMe' as const,
    };
  }

  /** People in the same city, best match first, plus the one whose invite link was opened. */
  async people(me: SessionUser, invite?: string) {
    const mine = await this.db.roommate.findUnique({ where: { userId: me.id } });
    if (!mine?.on) return { people: [], invited: null };
    const matches = await this.db.match.findMany({ where: { OR: [{ fromId: me.id }, { toId: me.id }] } });
    const between = (id: string) => matches.find((m) => m.fromId === id || m.toId === id);
    const askers = matches.filter((m) => m.status === 'ASKED').map((m) => (m.fromId === me.id ? m.toId : m.fromId));
    const found = await this.db.roommate.findMany({
      where: { on: true, userId: { not: me.id }, user: { suspended: false }, OR: [{ city: mine.city }, { userId: { in: askers } }, ...(invite ? [{ id: invite }] : [])] },
      include: { user }, orderBy: { updatedAt: 'desc' }, take: 1000,
    });
    const people = found.flatMap((p) => {
      const match = between(p.userId);
      return !allowed(mine, p) || (match && match.status !== 'ASKED') ? [] : [this.card(mine, p, match)];
    }).sort((a, b) => Number(b.state === 'asksMe') - Number(a.state === 'asksMe') || b.score - a.score);
    const invited = invite ? people.find((p) => p.id === invite) ?? null : null;
    return { invited, people: people.filter((p) => p !== invited).slice(0, 60) };
  }

  /** The two people, if both are looking and may see each other. */
  private async two(me: SessionUser, id: string) {
    const [mine, them] = await Promise.all([this.db.roommate.findUnique({ where: { userId: me.id } }), this.db.roommate.findFirst({ where: { id, on: true, user: { suspended: false } }, include: { user } })]);
    if (!mine?.on) throw new ConflictException('Turn on roommate matching first.');
    if (!them || them.userId === me.id || !allowed(mine, them)) throw new NotFoundException('That person isn’t looking right now.');
    return them;
  }
  /** For reports: the user behind these details, if this person may see them. Someone who was told no gets the same answer as for a person who left. */
  async seen(me: SessionUser, id: string) {
    const them = await this.two(me, id).catch(() => null);
    const match = them && await this.db.match.findUnique({ where: { key: pair(me.id, them.userId) } });
    return match?.status === 'NO' && match.fromId !== me.id ? undefined : them?.userId;
  }

  /** Says yes or no to someone. Two yeses open a chat, whoever was first. */
  async answer(me: SessionUser, id: string, yes: boolean) {
    const them = await this.two(me, id);
    const key = pair(me.id, them.userId);
    const result = await this.db.$transaction(async (tx) => {
      // One answer at a time for this pair, so two people asking at once end up in one chat.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const old = await tx.match.findUnique({ where: { key } });
      if (old?.status === 'NO') throw new NotFoundException('That person isn’t looking right now.');
      if (old?.status === 'YES') throw new ConflictException('You are already talking. See Messages.');
      if (!yes) {
        // "From" is now whoever said no, so only they can still report the other.
        const no = { fromId: me.id, toId: them.userId, status: 'NO' as const };
        await tx.match.upsert({ where: { key }, create: { key, ...no }, update: no });
        return { state: 'no' as const, chatId: null };
      }
      if (!old) {
        await tx.match.create({ data: { key, fromId: me.id, toId: them.userId, status: 'ASKED' } });
        return { state: 'asked' as const, chatId: null, asked: true };
      }
      if (old.fromId === me.id) return { state: 'asked' as const, chatId: null };
      await tx.match.update({ where: { key }, data: { status: 'YES' } });
      return { state: 'yes' as const, chatId: (await this.chats.start(tx, `match:${key}`, [me.id, them.userId])).id };
    });
    if ('asked' in result) this.mailer.send(them.user.email, 'Someone would like to share a home with you', `${first(me.name)} saw your roommate details and would like to talk. Say yes or no.`, '/roommates');
    if (result.chatId) this.mailer.send(them.user.email, `${first(me.name)} said yes`, 'You can now write to each other on RentTent.', `/messages/${result.chatId}`);
    // A no is never announced.
    this.live.tell(yes ? [me.id, them.userId] : [me.id]);
    return { state: result.state, chatId: result.chatId };
  }
}
