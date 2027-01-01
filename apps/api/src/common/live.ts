import { type CallHandler, Controller, type ExecutionContext, Injectable, type MessageEvent, type NestInterceptor, type OnModuleDestroy, Req, ServiceUnavailableException, Sse } from '@nestjs/common';
import type { Request } from 'express';
import { auditTime, defer, filter, finalize, interval, map, merge, type Observable, Subject, takeUntil, tap } from 'rxjs';
import { Me, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { visitor } from './limits';

const MAX_OPEN = 1000;
const MAX_EACH = 40; // Many phones can share one address on a mobile network.

/**
 * Tells open pages that something changed, so they load the latest beds and visits.
 * The message never says what changed or for whom: each page asks again with its own permissions.
 * It works inside one server. With several servers, share the signal through PostgreSQL LISTEN/NOTIFY.
 */
@Injectable()
export class Live implements NestInterceptor, OnModuleDestroy {
  private readonly changes = new Subject<string[] | null>();
  private readonly stopped = new Subject<void>();
  private readonly open = new Map<string, number>();
  private total = 0;

  /** Tells only these people, for things nobody else can see. */
  tell(userIds: string[]) { this.changes.next(userIds); }

  /** After any saved change to a home or a visit. Runs once the database has it. */
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<Request>();
    const counts = req.method !== 'GET' && /^\/api\/(owner|visits|admin|account)\//.test(`${req.path}/`);
    return counts ? next.handle().pipe(tap({ complete: () => this.changes.next(null) })) : next.handle();
  }

  listen(visitor: string, userId?: string): Observable<MessageEvent> {
    const count = (by: number) => {
      const now = (this.open.get(visitor) ?? 0) + by;
      if (now) this.open.set(visitor, now); else this.open.delete(visitor);
      this.total += by;
    };
    if (this.total >= MAX_OPEN || (this.open.get(visitor) ?? 0) >= MAX_EACH) throw new ServiceUnavailableException('Live updates are busy.');
    return defer(() => {
      count(1);
      return merge(
        this.changes.pipe(filter((ids) => !ids || (!!userId && ids.includes(userId))), auditTime(300), map(() => ({ type: 'change', data: '1' }))),
        interval(25_000).pipe(map(() => ({ type: 'ping', data: '1' }))), // Hosts close connections that stay silent.
      ).pipe(takeUntil(this.stopped), finalize(() => count(-1)));
    });
  }

  /** Without this, open pages would keep the server from stopping. */
  onModuleDestroy() { this.stopped.next(); }
}

@Controller('live')
export class LiveController {
  constructor(private readonly live: Live) {}
  @Public()
  @Sse()
  listen(@Req() req: Request, @Me() me?: SessionUser) { return this.live.listen(visitor(req.ip), me?.id); }
}
