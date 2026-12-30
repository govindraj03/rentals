import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { withoutContacts } from '../common/contacts';
import { Limit } from '../common/limits';
import { Db } from '../common/prisma';
import { text, Valid } from '../common/validate';
import { Filters, type FiltersInput } from '../properties/filters';
import { PublicService } from '../properties/public.controller';
import { cleaned, type Wish } from './wish';
import { readMissed, readWords } from './words';

type Read = { filters: Wish; missed: string[] };
const Ask = z.strictObject({ text: text('what you want', 3, 300) });

/** Everything here is read and worked out by our own code. What people type is never sent anywhere. */
@Injectable()
export class AskService {
  constructor(private readonly db: Db, private readonly pgs: PublicService) {}

  read(input: string): Read {
    const words = withoutContacts(input), filters = cleaned(readWords(words));
    if (!Object.keys(filters).length) {
      const message = 'We couldn’t find a city, price or room type in that. Try something like “single room in Hebbal under 12,000”.';
      throw new BadRequestException({ message, fields: { text: message } });
    }
    return { filters, missed: readMissed(words) };
  }

  async picks(userId: string) {
    const mine = await this.db.wish.findUnique({ where: { userId } });
    if (!mine) return { wish: null, picks: [] };
    const filters = cleaned(mine.filters as Record<string, unknown>);
    return { wish: { text: mine.text, missed: mine.missed, filters }, picks: await this.pgs.picks(Filters.parse(filters), userId) };
  }
  async save(userId: string, input: string) {
    const text = withoutContacts(input);
    const data = { text, ...this.read(text) };
    await this.db.wish.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return this.picks(userId);
  }
  async forget(userId: string) {
    await this.db.wish.deleteMany({ where: { userId } });
    return { wish: null, picks: [] };
  }
}

@Controller()
export class AskController {
  constructor(private readonly ask: AskService, private readonly pgs: PublicService) {}

  /** What to change in a search, worked out from the homes on the site. */
  @Public()
  @Get('suggest')
  suggest(@Me() me: SessionUser | undefined, @Query(new Valid(Filters)) filters: FiltersInput) { return this.pgs.suggest(filters, me?.role === 'TENANT' ? me.id : undefined); }

  @Public()
  @Limit(30, 60)
  @HttpCode(200)
  @Post('ask')
  read(@Body(new Valid(Ask)) body: z.infer<typeof Ask>) { return this.ask.read(body.text); }

  @Only('TENANT')
  @Get('picks')
  picks(@Me() me: SessionUser) { return this.ask.picks(me.id); }

  @Only('TENANT')
  @Limit(30, 60)
  @Put('picks')
  save(@Me() me: SessionUser, @Body(new Valid(Ask)) body: z.infer<typeof Ask>) { return this.ask.save(me.id, body.text); }

  @Only('TENANT')
  @Delete('picks')
  forget(@Me() me: SessionUser) { return this.ask.forget(me.id); }
}
