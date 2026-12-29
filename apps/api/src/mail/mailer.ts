import { Controller, Get, Global, Injectable, Module } from '@nestjs/common';
import { Public } from '../auth/access';
import { env, isProduction } from '../common/env';

type Email = { to: string; subject: string; text: string; link: string; sentAt: string };

/**
 * In development, emails are kept in memory and shown at /emails instead of being sent.
 * No email service is connected yet, so in production nothing is sent.
 */
@Injectable()
export class Mailer {
  readonly outbox: Email[] = [];

  send(to: string, subject: string, text: string, path: string) {
    if (isProduction) {
      console.warn('An email was not sent: no email service is set up.');
      return;
    }
    this.outbox.unshift({ to, subject, text, link: env.WEB_ORIGIN + path, sentAt: new Date().toISOString() });
    this.outbox.length = Math.min(this.outbox.length, 100);
  }
}

@Controller('dev/emails')
class DevEmailsController {
  constructor(private readonly mailer: Mailer) {}
  @Public()
  @Get()
  list() {
    return this.mailer.outbox;
  }
}

@Global()
@Module({
  // These emails include password reset links, so the route must not exist in production.
  controllers: isProduction ? [] : [DevEmailsController],
  providers: [Mailer],
  exports: [Mailer],
})
export class MailModule {}
