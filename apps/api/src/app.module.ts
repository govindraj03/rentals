import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AccessGuard } from './auth/access';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { Sessions } from './auth/sessions';
import { limits } from './common/limits';
import { DbModule } from './common/prisma';
import { FilesController } from './files/files.controller';
import { HealthController } from './health.controller';
import { MailModule } from './mail/mailer';
import { OwnerController } from './properties/owner.controller';
import { OwnerService } from './properties/owner.service';
import { PublicController, PublicService } from './properties/public.controller';
import { VisitsController } from './visits/visits.controller';
import { VisitsService } from './visits/visits.service';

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
  controllers: [HealthController, AuthController, OwnerController, FilesController, PublicController, VisitsController, AdminController],
  providers: [
    Sessions, AuthService, OwnerService, PublicService, VisitsService, AdminService,
    { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
