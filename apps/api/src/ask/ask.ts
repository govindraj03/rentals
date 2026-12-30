import Anthropic from '@anthropic-ai/sdk';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Ip, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { withoutContacts } from '../common/contacts';
import { env } from '../common/env';
import { Limit, visitor } from '../common/limits';
import { Db } from '../common/prisma';
import { text, today, Valid } from '../common/validate';
import { Filters } from '../properties/filters';
import { PublicService } from '../properties/public.controller';
import { readWithAi } from './ai';
import { cleaned, type Wish } from './wish';
import { readWords } from './words';

type Read = { filters: Wish; missed: string[]; by: 'AI' | 'WORDS' };
const Ask = z.strictObject({ text: text('what you want', 3, 300) });

@Injectable()
export class AskService {
  /** No key means no AI and no cost. */
  client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  dailyLimit = env.AI_DAILY_LIMIT;
  /** Every question sent, answered or not, in all and by each visitor. */
  private used = { day: '', count: 0, by: new Map<string, number>() };
  /** Answers given today, so asking the same thing again is free. Kept in memory only. */
  private readonly known = new Map<string, Read>();

  constructor(private readonly db: Db, private readonly pgs: PublicService) {}

  /** `words` must have been through withoutContacts, so nobody's phone number or email leaves this server. */
  private async understand(words: string, ip: string): Promise<Read> {
    const read = await this.ai(words, visitor(ip)) ?? { filters: cleaned(readWords(words)), missed: [], by: 'WORDS' as const };
    if (!Object.keys(read.filters).length) {
      const message = 'We couldn’t find a city, price or room type in that. Try something like “single room in Hebbal under 12,000”.';
      throw new BadRequestException({ message, fields: { text: message } });
    }
    return read;
  }

  read(input: string, ip: string) { return this.understand(withoutContacts(input), ip); }

  private async ai(words: string, who: string): Promise<Read | null> {
    if (!this.client || !words) return null;
    if (this.used.day !== today()) { this.used = { day: today(), count: 0, by: new Map() }; this.known.clear(); }
    const key = words.toLowerCase();
    const before = this.known.get(key);
    if (before) return before;
    // A tenth of the day at most for one visitor, so nobody can use it up for everyone else.
    const mine = this.used.by.get(who) ?? 0;
    if (this.used.count >= this.dailyLimit || mine >= Math.ceil(this.dailyLimit / 10)) return null;
    this.used.count++;
    this.used.by.set(who, mine + 1);
    try {
      const { raw, missed } = await readWithAi(this.client, env.AI_MODEL, words);
      const read: Read = { filters: cleaned(raw), missed, by: 'AI' };
      if (this.known.size >= 500) this.known.delete(this.known.keys().next().value!);
      this.known.set(key, read);
      return read;
    } catch (e) {
      // The kind of problem only. What people type is never logged.
      console.warn(`AI didn't answer: ${e instanceof Anthropic.APIError ? `${e.name} ${e.status ?? ''}`.trim() : e instanceof Error ? e.name : 'unknown'}.`);
      return null;
    }
  }

  async picks(userId: string) {
    const mine = await this.db.wish.findUnique({ where: { userId } });
    if (!mine) return { wish: null, picks: [] };
    const filters = cleaned(mine.filters as Record<string, unknown>);
    return { wish: { text: mine.text, missed: mine.missed, by: mine.byAi ? 'AI' : 'WORDS', filters }, picks: await this.pgs.picks(Filters.parse(filters), userId) };
  }
  async save(userId: string, input: string, ip: string) {
    const text = withoutContacts(input);
    const { filters, missed, by } = await this.understand(text, ip);
    const data = { text, filters, missed, byAi: by === 'AI' };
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
  constructor(private readonly ask: AskService) {}

  /** So the page says "AI" only when it is AI. */
  @Public()
  @Get('ask')
  status() { return { ai: !!this.ask.client }; }

  @Public()
  @Limit(30, 60)
  @HttpCode(200)
  @Post('ask')
  read(@Body(new Valid(Ask)) body: z.infer<typeof Ask>, @Ip() ip: string) { return this.ask.read(body.text, ip); }

  @Only('TENANT')
  @Get('picks')
  picks(@Me() me: SessionUser) { return this.ask.picks(me.id); }

  @Only('TENANT')
  @Limit(30, 60)
  @Put('picks')
  save(@Me() me: SessionUser, @Body(new Valid(Ask)) body: z.infer<typeof Ask>, @Ip() ip: string) { return this.ask.save(me.id, body.text, ip); }

  @Only('TENANT')
  @Delete('picks')
  forget(@Me() me: SessionUser) { return this.ask.forget(me.id); }
}
