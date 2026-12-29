import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { setup } from '../src/app.setup';
import { Db } from '../src/common/prisma';

export async function startApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = setup(mod.createNestApplication<NestExpressApplication>({ logger: ['error'] }));
  await app.init();
  return { app, db: app.get(Db), http: app.getHttpServer() };
}
