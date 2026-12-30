import { Throttle } from '@nestjs/throttler';
import { env } from './env';

/** Tests make hundreds of requests from one address, so they switch limits on only where they check them. */
export const limits = { on: env.NODE_ENV !== 'test' };

/** Who is asking, for counting. One home or phone owns a whole block of IPv6 addresses, so only the first half counts. */
export function visitor(ip = '') {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [start, end] = ip.split('::').map((s) => (s ? s.split(':') : []));
  const all = end ? [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start;
  return all.slice(0, 4).join(':');
}

/** Tries allowed per visitor. */
export const Limit = (tries: number, minutes: number) => Throttle({ default: { limit: tries, ttl: minutes * 60_000, getTracker: (req) => visitor((req as { ip?: string }).ip) } });
