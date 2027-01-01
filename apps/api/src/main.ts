import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { setup } from './app.setup';
import { env } from './common/env';

async function main() {
  const app = setup(await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] }));
  await app.listen(env.PORT);
  console.log(`RentTent API is ready on port ${env.PORT}`);
}
void main();
