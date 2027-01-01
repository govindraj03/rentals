import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setup } from '../src/app.setup';
import { hashPassword } from '../src/auth/passwords';
import { Db } from '../src/common/prisma';
import { Mailer } from '../src/mail/mailer';

export const PASSWORD = 'a long password';
export const newPerson = () => ({ name: 'Test Person', email: `${randomUUID()}@example.test`, phone: '9876543210', password: PASSWORD });

export async function startApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = setup(mod.createNestApplication<NestExpressApplication>({ logger: ['error'] }));
  await app.init();
  const http = app.getHttpServer();
  const db = app.get(Db);
  const hash = await hashPassword(PASSWORD);
  return {
    app, db, http, mailer: app.get(Mailer),
    /** A signed-in browser for a new person. */
    async as(role: Role, name = `${role} person`) {
      const user = await db.user.create({ data: { name, email: newPerson().email, phone: `98${String(Math.random()).slice(2, 10)}`, role, passwordHash: hash } });
      const agent = request.agent(http);
      await agent.post('/api/auth/login').send({ email: user.email, password: PASSWORD }).expect(200);
      return Object.assign(agent, { user });
    },
  };
}
export type Ctx = Awaited<ReturnType<typeof startApp>>;
