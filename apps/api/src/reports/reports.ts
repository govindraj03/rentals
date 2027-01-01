import { Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common';
import { Prisma, type Report } from '@prisma/client';
import { z } from 'zod';
import { LEFT, real } from '../admin/real-names';
import { Me, Only, SignedIn } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Limit } from '../common/limits';
import { Db } from '../common/prisma';
import { isoDay, text, Valid } from '../common/validate';
import { HubService } from '../hub/hub.service';
import { MatchesService } from '../matches/matches.service';
import { isPublic } from '../properties/rules';

const Form = z.strictObject({ kind: z.enum(['HOME', 'REVIEW', 'CHAT', 'PERSON', 'EVENT']), targetId: z.string().max(40), reason: text('what is wrong', 10, 500) });
type ReportInput = z.infer<typeof Form>;

/** Anyone signed in can report a home, a review, a chat they are in, an event, or a person they can see in the hub or among roommates. An admin reads every report and decides. */
@Injectable()
export class ReportsService {
  constructor(private readonly db: Db, private readonly matches: MatchesService, private readonly hub: HubService) {}

  /** People can report only what they can see. */
  private async sees(me: SessionUser, { kind, targetId: id }: ReportInput) {
    if (kind === 'HOME') return this.db.property.count({ where: { id, ...isPublic() } });
    if (kind === 'CHAT') return this.db.chatMember.count({ where: { chatId: id, userId: me.id } });
    if (kind === 'EVENT') return me.role === 'TENANT' && this.hub.seesEvent(me, id);
    return this.db.review.count({ where: { id, status: 'PUBLISHED', moveIn: { visit: { property: { OR: [isPublic(), { ownerId: me.id }] } } } } });
  }

  async add(me: SessionUser, body: ReportInput) {
    // A person is kept by user id, so deleting their roommate details doesn't hide who was reported.
    const targetId = body.kind === 'PERSON' ? me.role === 'TENANT' && (await this.matches.seen(me, body.targetId) ?? await this.hub.seen(me, body.targetId)) : await this.sees(me, body) && body.targetId;
    if (!targetId) throw new NotFoundException('That isn’t on RentTent any more.');
    // Once an admin has closed a report, the same person can report it again. What they said before stays below the new words.
    const old = await this.db.report.findUnique({ where: { kind_targetId_byId: { kind: body.kind, targetId, byId: me.id } } });
    if (old?.closedAt) {
      const { count } = await this.db.report.updateMany({ where: { id: old.id, closedAt: { not: null } }, data: { closedAt: null, createdAt: new Date(), reason: `${body.reason}\n\nReported before, on ${isoDay(old.createdAt)}: ${old.reason}`.slice(0, 3000) } });
      if (count) return { ok: true };
    }
    try { await this.db.report.create({ data: { ...body, targetId, byId: me.id } }); } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You have already reported this. We’ll look at it.');
      throw e;
    }
    return { ok: true };
  }

  private async about(r: Report) {
    if (r.kind === 'HOME') return { home: await this.db.property.findUnique({ where: { id: r.targetId }, select: { id: true, name: true, status: true } }) };
    if (r.kind === 'PERSON') {
      // Reports sent before 30 December 2026 have the id of the roommate details instead.
      const user = await this.db.user.findFirst({ where: { OR: [{ id: r.targetId }, { roommate: { id: r.targetId } }] }, select: { name: true, email: true, ...LEFT, roommate: { select: { about: true } } } });
      return { person: user && { about: user.roommate?.about ?? '', user: real({ name: user.name, email: user.email, left: user.left }) } };
    }
    if (r.kind === 'CHAT') {
      // The person who reports a chat is told that we will read this much of it. Nothing else shows an admin a private message.
      const messages = await this.db.message.findMany({ where: { chatId: r.targetId, createdAt: { lte: r.createdAt } }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, text: true, createdAt: true, sender: { select: { name: true, ...LEFT } } } });
      return { messages: real(messages.reverse()) };
    }
    if (r.kind === 'EVENT') {
      return { event: real(await this.db.hubEvent.findUnique({ where: { id: r.targetId }, select: { id: true, title: true, about: true, place: true, area: true, city: true, startsAt: true, cancelledAt: true, host: { select: { name: true, email: true, ...LEFT } } } })) };
    }
    return { review: await this.db.review.findUnique({ where: { id: r.targetId }, select: { id: true, text: true, status: true, moveIn: { select: { visit: { select: { property: { select: { id: true, name: true } } } } } } } }) };
  }

  async list() {
    const rows = await this.db.report.findMany({ where: { closedAt: null }, orderBy: { createdAt: 'asc' }, take: 100, include: { by: { select: { name: true, role: true, ...LEFT } } } });
    return Promise.all(real(rows).map(async (r) => ({ id: r.id, kind: r.kind, reason: r.reason, createdAt: r.createdAt, by: r.by, ...await this.about(r) })));
  }

  async close(me: SessionUser, id: string) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.report.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } });
      if (!count) throw new NotFoundException('That report is already closed.');
      await tx.auditLog.create({ data: { actorId: me.id, action: 'CLOSED_REPORT', entity: 'Report', entityId: id } });
    });
    return { ok: true };
  }
}

@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @SignedIn()
  @Limit(20, 60)
  @Post('reports')
  add(@Me() me: SessionUser, @Body(new Valid(Form)) body: ReportInput) { return this.reports.add(me, body); }

  @Only('ADMIN')
  @Get('admin/reports')
  list() { return this.reports.list(); }

  @Only('ADMIN')
  @HttpCode(200)
  @Post('admin/reports/:id/close')
  close(@Me() me: SessionUser, @Param('id') id: string) { return this.reports.close(me, id); }
}
