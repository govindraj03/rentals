import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessGuard } from './auth/access';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { Sessions } from './auth/sessions';
import { limits } from './common/limits';
import { DbModule } from './common/prisma';
import { HealthController } from './health.controller';
import { MailModule } from './mail/mailer';

@Module({
  imports: [
    DbModule,
    MailModule,
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 300 }],
      errorMessage: 'Too many tries. Wait a few minutes and try again.',
      skipIf: () => !limits.on,
    }),
  ],
  controllers: [HealthController, AuthController],
  providers: [Sessions, AuthService, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
