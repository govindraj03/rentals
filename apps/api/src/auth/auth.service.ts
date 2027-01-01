import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, type Role } from '@prisma/client';
import type { Response } from 'express';
import { Db } from '../common/prisma';
import { limits } from '../common/limits';
import { Mailer } from '../mail/mailer';
import type { FirstHome } from './auth.controller';
import { checkPassword, hashPassword } from './passwords';
import { hashToken, newToken, Sessions } from './sessions';

const RESET_MINUTES = 30;
const FAILS_ALLOWED = 10;
const FAIL_WINDOW = 15 * 60_000;

@Injectable()
export class AuthService {
  /** Wrong passwords per email, so guessing from many addresses is slowed down too. */
  private readonly fails = new Map<string, { count: number; until: number }>();

  constructor(private readonly db: Db, private readonly sessions: Sessions, private readonly mailer: Mailer) {}

  /** An owner's first home is saved in the same step, so there is never an account without the home they described, or the other way round. */
  async signUp(res: Response, role: Exclude<Role, 'ADMIN'>, body: { name: string; email: string; phone: string; password: string }, home?: FirstHome) {
    const { password, ...rest } = body;
    const passwordHash = await hashPassword(password);
    try {
      const { properties, ...user } = await this.db.user.create({
        data: { ...rest, role, passwordHash, ...(home && { properties: { create: home } }) },
        select: { id: true, name: true, email: true, phone: true, role: true, properties: { select: { id: true } } },
      });
      await this.sessions.start(res, user.id);
      return { user, ...(home && { homeId: properties[0].id }) };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('That email already has an account. Log in instead.');
      }
      throw e;
    }
  }

  async logIn(res: Response, email: string, password: string) {
    const now = Date.now();
    const fail = this.fails.get(email);
    const count = fail && fail.until > now ? fail.count : 0;
    if (limits.on && count >= FAILS_ALLOWED) {
      throw new HttpException('Too many wrong passwords. Wait 15 minutes, or reset your password.', 429);
    }
    // Counted before checking, so many tries at the same moment can't pass the limit. The right password clears it.
    if (this.fails.size > 10_000) for (const [k, v] of this.fails) if (v.until < now) this.fails.delete(k);
    this.fails.set(email, { count: count + 1, until: now + FAIL_WINDOW });
    const user = await this.db.user.findUnique({ where: { email } });
    if (!await checkPassword(user?.passwordHash, password) || !user) {
      throw new UnauthorizedException('That email and password don’t match.');
    }
    this.fails.delete(email);
    if (user.suspended) throw new ForbiddenException('This account is suspended.');
    await this.sessions.start(res, user.id);
    return { user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role } };
  }

  async saveProfile(id: string, data: { name: string; phone: string }) {
    return { user: await this.db.user.update({ where: { id }, data, select: { id: true, name: true, email: true, phone: true, role: true } }) };
  }

  /** Signs out every other device, in case someone else knew the old password. */
  async changePassword(res: Response, id: string, current: string, password: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true, email: true } });
    const wrong = () => new BadRequestException({ message: 'That isn’t your current password.', fields: { current: 'That isn’t your current password.' } });
    if (!await checkPassword(user.passwordHash, current)) throw wrong();
    const passwordHash = await hashPassword(password);
    await this.db.$transaction(async (tx) => {
      // Only if it is still the password we checked, so of two changes at once the second is refused.
      const { count } = await tx.user.updateMany({ where: { id, passwordHash: user.passwordHash }, data: { passwordHash } });
      if (!count) throw wrong();
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.passwordReset.deleteMany({ where: { userId: id } });
    });
    await this.sessions.start(res, id);
    this.passwordChanged(user.email);
  }
  private passwordChanged(email: string) {
    this.mailer.send(email, 'Your RentTent password was changed', 'If this was you, there is nothing to do. If it wasn’t, choose a new password now. That logs out everyone else.', '/forgot-password');
  }

  /** Always looks the same to the person asking, whether or not the account exists. */
  async forgot(email: string) {
    const user = await this.db.user.findUnique({ where: { email }, select: { id: true, suspended: true } });
    if (!user || user.suspended) return;
    const token = newToken();
    await this.db.$transaction([
      this.db.passwordReset.deleteMany({ where: { userId: user.id } }),
      this.db.passwordReset.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) } }),
    ]);
    // After # the token stays in the browser: it isn't sent to servers or written to their logs.
    this.mailer.send(email, 'Reset your RentTent password', `Use this link within ${RESET_MINUTES} minutes. If you didn’t ask for it, ignore this email.`, `/reset-password#${token}`);
  }

  async reset(token: string, password: string) {
    const tokenHash = hashToken(token);
    const passwordHash = await hashPassword(password);
    const email = await this.db.$transaction(async (tx) => {
      const found = await tx.passwordReset.findUnique({ where: { tokenHash }, include: { user: { select: { email: true } } } });
      // Deleting is what claims the link, so two requests at once can't both use it.
      const { count } = await tx.passwordReset.deleteMany({ where: { tokenHash, expiresAt: { gt: new Date() } } });
      if (!found || !count) throw new BadRequestException('This link has expired or was already used. Ask for a new one.');
      await tx.user.update({ where: { id: found.userId }, data: { passwordHash } });
      await tx.session.deleteMany({ where: { userId: found.userId } });
      this.fails.delete(found.user.email);
      return found.user.email;
    });
    this.passwordChanged(email);
  }
}
