import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AccessGuard } from './auth/access';
import { AskController, AskService } from './agents/agents.controller';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { LeavingController, LeavingService } from './auth/leaving';
import { Sessions } from './auth/sessions';
import { limits, visitor } from './common/limits';
import { ChatsController } from './chats/chats.controller';
import { ChatsService } from './chats/chats.service';
import { Live, LiveController } from './common/live';
import { DbModule } from './common/prisma';
import { FilesController } from './files/files.controller';
import { HealthController } from './health.controller';
import { MailModule } from './mail/mailer';
import { OwnerController } from './properties/owner.controller';
import { OwnerService } from './properties/owner.service';
import { PublicController, PublicService } from './properties/public.controller';
import { HiddenController } from './properties/hidden';
import { HubController } from './hub/hub.controller';
import { HubService } from './hub/hub.service';
import { MatchesController } from './matches/matches.controller';
import { MatchesService } from './matches/matches.service';
import { ReportsController, ReportsService } from './reports/reports';
import { VacancyController, VacancyService } from './agents/bed-watcher';
import { VisitsController } from './visits/visits.controller';
import { VisitsService } from './visits/visits.service';

@Module({
  imports: [
    DbModule,
    MailModule,
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 300 }],
      getTracker: (req) => visitor((req as { ip?: string }).ip),
      errorMessage: 'Too many tries. Wait a few minutes and try again.',
      skipIf: () => !limits.on,
    }),
  ],
  controllers: [HealthController, LiveController, AuthController, LeavingController, OwnerController, FilesController, PublicController, HiddenController, AskController, VisitsController, ChatsController, MatchesController, HubController, ReportsController, AdminController, VacancyController],
  providers: [
    Live, { provide: APP_INTERCEPTOR, useExisting: Live },
    Sessions, AuthService, LeavingService, OwnerService, PublicService, AskService, VisitsService, ChatsService, MatchesService, HubService, ReportsService, AdminService, VacancyService,
    { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
