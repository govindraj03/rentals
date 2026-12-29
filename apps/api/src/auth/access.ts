import {
  type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@prisma/client';
import type { Request } from 'express';
import { env } from '../common/env';
import { Sessions, type SessionUser } from './sessions';

export type AppRequest = Request & { user?: SessionUser };

const ACCESS = 'access';
/** Anyone can call this route. */
export const Public = () => SetMetadata(ACCESS, 'public');
/** Any signed-in person can call this route. */
export const SignedIn = () => SetMetadata(ACCESS, []);
/** Only these roles can call this route. */
export const Only = (...roles: Role[]) => SetMetadata(ACCESS, roles);

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().user);

/** Runs before every route. A route with no access rule is refused. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: Sessions) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    // A browser always sends Origin on a cross-site write, so other sites can't act as the signed-in user.
    const origin = req.headers.origin;
    if (!['GET', 'HEAD'].includes(req.method) && origin && origin !== env.WEB_ORIGIN) {
      throw new ForbiddenException('This request came from another site.');
    }
    req.user = await this.sessions.find(req.cookies?.[Sessions.COOKIE]);

    const access = this.reflector.getAllAndOverride<'public' | Role[]>(ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (access === 'public') return true;
    if (!req.user) throw new UnauthorizedException('Log in to continue.');
    if (!access || (access.length && !access.includes(req.user.role))) {
      throw new ForbiddenException('Your account can’t do that.');
    }
    return true;
  }
}
