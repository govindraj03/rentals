import { Controller, Get, Global, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Public } from '../auth/access';
import { env, isProduction } from '../common/env';
import { sendWithResend } from './resend';

type Email = { to: string; subject: string; text: string; link: string; sentAt: string };

/**
 * In development, emails are kept in memory and shown at /emails instead of being sent.
 * In production they go out through Resend once RESEND_API_KEY and EMAIL_FROM are set.
 */
@Injectable()
export class Mailer implements OnApplicationShutdown {
  readonly outbox: Email[] = [];
  private readonly sending = new Set<Promise<void>>();

  send(to: string, subject: string, text: string, path: string) {
    if (to.endsWith('@deleted.invalid')) return; // They deleted their account.
    const link = env.WEB_ORIGIN + path;
    if (!isProduction) {
      this.outbox.unshift({ to, subject, text, link, sentAt: new Date().toISOString() });
      this.outbox.length = Math.min(this.outbox.length, 100);
      return;
    }
    if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
      console.warn('An email was not sent: no email service is set up.');
      return;
    }
    // Nobody waits for this: a slow email service must not slow down or fail a visit request.
    const job = sendWithResend({ to, subject, text, link }, { key: env.RESEND_API_KEY, from: env.EMAIL_FROM })
      .catch((e: Error) => console.error(`An email was not sent: ${e.message}.`))
      .finally(() => this.sending.delete(job));
    this.sending.add(job);
  }

  /** Lets emails that are on their way finish before the server stops. */
  async onApplicationShutdown() {
    await Promise.all(this.sending);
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
