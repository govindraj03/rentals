import { BadRequestException, Body, Controller, ForbiddenException, HttpCode, Injectable, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Limit } from '../common/limits';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { Valid } from '../common/validate';
import { HubService } from '../hub/hub.service';
import { Mailer } from '../mail/mailer';
import { VisitsService } from '../visits/visits.service';
import { type AppRequest, Me, SignedIn } from './access';
import { checkPassword, hashPassword } from './passwords';
import { newToken, Sessions, type SessionUser } from './sessions';

/** The space doesn't break, so places that show only a first name show both words. */
const GONE = 'Deleted\u00a0account';

@Injectable()
export class LeavingService {
  constructor(private readonly db: Db, private readonly hub: HubService, private readonly visits: VisitsService, private readonly mailer: Mailer, private readonly live: Live) {}

  /**
   * Closes the account for good. Everyone else sees "Deleted account". Who it was moves to LeftUser, which only admins read,
   * and what they wrote, visited and listed stays as a record in case someone was harmed.
   */
  async delete(me: SessionUser, password: string) {
    if (me.role === 'ADMIN') throw new ForbiddenException('An admin account can’t be deleted here.');
    const { passwordHash } = await this.db.user.findUniqueOrThrow({ where: { id: me.id }, select: { passwordHash: true } });
    if (!await checkPassword(passwordHash, password)) throw new BadRequestException({ message: 'That isn’t your password.', fields: { password: 'That isn’t your password.' } });
    const nobody = await hashPassword(newToken());

    // Tells guests that events are off, and takes this person off the hub's lists and map. It goes first, while they are still a member.
    await this.hub.cancelAll(me.id);
    if (await this.db.hubProfile.count({ where: { userId: me.id, on: true } })) await this.hub.turn(me, false);
    const others = await this.db.$transaction(async (tx) => {
      const mine = { userId: me.id };
      const { name, email, phone } = await tx.user.findUniqueOrThrow({ where: { id: me.id } });
      await tx.leftUser.create({ data: { ...mine, name, email, phone } });
      // Suspended, so every rule that leaves out suspended people leaves them out too.
      await tx.user.update({ where: { id: me.id }, data: { name: GONE, email: `${me.id}@deleted.invalid`, phone: '', passwordHash: nobody, suspended: true } });
      await tx.session.deleteMany({ where: mine });
      await tx.passwordReset.deleteMany({ where: mine });
      // These say nothing about safety, so they aren't kept.
      await tx.savedProperty.deleteMany({ where: mine });
      await tx.alert.deleteMany({ where: mine });
      await tx.notForMe.deleteMany({ where: mine });
      await tx.wish.deleteMany({ where: mine });
      await tx.roommate.updateMany({ where: mine, data: { on: false } });
      await tx.property.updateMany({ where: { ownerId: me.id, status: { in: ['APPROVED', 'SUBMITTED', 'REJECTED'] } }, data: { status: 'SUSPENDED', rejectionReason: 'The owner deleted their account.', revision: { increment: 1 } } });
      await tx.auditLog.create({ data: { actorId: me.id, action: 'DELETED_ACCOUNT', entity: 'Account', entityId: me.id } });
      const others = await tx.chatMember.findMany({ where: { userId: { not: me.id }, chat: { members: { some: mine } } }, select: { userId: true } });
      return others.map((o) => o.userId);
    });

    // Emails to this person are skipped from here on, apart from the last one.
    await this.visits.cancelUpcoming({ OR: [{ tenantId: me.id }, { property: { ownerId: me.id } }] });
    this.mailer.send(me.email, 'Your RentTent account is deleted', 'You are off RentTent, and nobody can log in to your account. For safety we keep a private record of your details that only our admin can see. If this wasn’t you, someone knew your password: change it anywhere else you use it.', '/');
    this.live.tell(others);
  }
}

const Form = z.strictObject({ password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(200) });

@Controller('account')
export class LeavingController {
  constructor(private readonly leaving: LeavingService, private readonly sessions: Sessions) {}

  @SignedIn()
  @Limit(10, 15)
  @HttpCode(200)
  @Post('delete')
  async delete(@Me() me: SessionUser, @Body(new Valid(Form)) { password }: z.infer<typeof Form>, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    await this.leaving.delete(me, password);
    await this.sessions.end(res, req.cookies?.[Sessions.COOKIE]);
    return { ok: true };
  }
}
