import { Throttle } from '@nestjs/throttler';
import { env } from './env';

/** Tests make hundreds of requests from one address, so they switch limits on only where they check them. */
export const limits = { on: env.NODE_ENV !== 'test' };

/** Tries allowed per address. */
export const Limit = (tries: number, minutes: number) => Throttle({ default: { limit: tries, ttl: minutes * 60_000 } });
