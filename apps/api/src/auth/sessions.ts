import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { CookieOptions, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { isProduction } from '../common/env';
import { Db } from '../common/prisma';

export type SessionUser = Pick<User, 'id' | 'name' | 'email' | 'phone' | 'role'>;

const DAYS = 30;
const cookie: CookieOptions = { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/' };

/** Only a hash is stored, so a leaked database can't be used to sign in. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

@Injectable()
export class Sessions {
  static readonly COOKIE = 'rt_session';
  constructor(private readonly db: Db) {}

  async start(res: Response, userId: string) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
    await this.db.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
    await this.db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
    res.cookie(Sessions.COOKIE, token, { ...cookie, expires: expiresAt });
  }

  async find(token: unknown): Promise<SessionUser | undefined> {
    if (typeof token !== 'string' || !token) return undefined;
    const session = await this.db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { expiresAt: true, user: { select: { id: true, name: true, email: true, phone: true, role: true, suspended: true } } },
    });
    if (!session || session.expiresAt < new Date() || session.user.suspended) return undefined;
    const { suspended: _, ...user } = session.user;
    return user;
  }

  async end(res: Response, token: unknown) {
    if (typeof token === 'string') await this.db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    res.clearCookie(Sessions.COOKIE, cookie);
  }
}
