import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, resolve } from 'node:path';
import { env, isProduction } from './common/env';

/** Shared by the real server and the tests, so tests run with the same protections. */
export function setup(app: NestExpressApplication) {
  app.set('trust proxy', env.TRUST_PROXY);
  // Sign-in and sign-up limits count tries per visitor, so they need the visitor's address and not the host's proxy.
  const header = env.CLIENT_IP_HEADER;
  if (header) {
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const ip = req.get(header);
      if (ip && isIP(ip)) Object.defineProperty(req, 'ip', { value: ip });
      next();
    });
  }
  app.setGlobalPrefix('api');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'], frameAncestors: ["'none'"], upgradeInsecureRequests: isProduction ? [] : null,
      },
    },
  }));
  // PostgreSQL can't look up text with a null character, so refuse it here instead of failing later.
  app.use((req: Request, res: Response, next: NextFunction) => { if (/%00/.test(req.url)) res.status(400).json({ message: 'That address isn’t valid.' }); else next(); });
  app.use(cookieParser());
  // Answers can differ by who is signed in, so nothing under /api is cached unless a route says so.
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => { res.set('Cache-Control', 'no-store'); next(); });

  if (env.WEB_DIST) {
    const dist = resolve(env.WEB_DIST);
    const index = join(dist, 'index.html');
    if (!existsSync(index)) throw new Error('WEB_DIST has no index.html. Build the website first.');
    app.useStaticAssets(join(dist, 'assets'), { prefix: '/assets/', maxAge: '1y', immutable: true });
    app.useStaticAssets(dist, { index: false });
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || /^\/(api|assets)(\/|$)/.test(req.path)) return next();
      res.set('Cache-Control', 'no-cache').sendFile(index);
    });
  }
  app.enableShutdownHooks();
  return app;
}
