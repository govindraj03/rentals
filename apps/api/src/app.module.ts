import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessGuard } from './auth/access';
import { Sessions } from './auth/sessions';
import { DbModule } from './common/prisma';
import { HealthController } from './health.controller';

@Module({
  imports: [
    DbModule,
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }], errorMessage: 'Too many tries. Wait a few minutes and try again.' }),
  ],
  controllers: [HealthController],
  providers: [Sessions, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
