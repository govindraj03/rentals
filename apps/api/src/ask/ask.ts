import Anthropic from '@anthropic-ai/sdk';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { CONTACT } from '../chats/chats.service';
import { env } from '../common/env';
import { Limit } from '../common/limits';
import { Db } from '../common/prisma';
import { text, today, Valid } from '../common/validate';
import { Filters } from '../properties/filters';
import { PublicService } from '../properties/public.controller';
import { readWithAi } from './ai';
import { cleaned, type Wish } from './wish';
import { readWords } from './words';

type Read = { filters: Wish; missed: string[]; by: 'AI' | 'WORDS' };
const Ask = z.strictObject({ text: text('what you want', 3, 300) });
const contacts = new RegExp(CONTACT.source, 'gi');

@Injectable()
export class AskService {
  /** No key means no AI and no cost. */
  client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  dailyLimit = env.AI_DAILY_LIMIT;
  private used = { day: '', count: 0 };
  /** Answers given today, so asking the same thing again is free. Kept in memory only. */
  private readonly known = new Map<string, Read>();

  constructor(private readonly db: Db, private readonly pgs: PublicService) {}

  async read(input: string): Promise<Read> {
    // Nobody's phone number or email leaves this server.
    const words = input.replace(contacts, ' ').replace(/\s+/g, ' ').trim();
    const read = await this.ai(words) ?? { filters: cleaned(readWords(words)), missed: [], by: 'WORDS' as const };
    if (!Object.keys(read.filters).length) {
      const message = 'We couldn’t find a city, price or room type in that. Try something like “single room in Hebbal under 12,000”.';
      throw new BadRequestException({ message, fields: { text: message } });
    }
    return read;
  }

  private async ai(words: string): Promise<Read | null> {
    if (!this.client || !words) return null;
    if (this.used.day !== today()) { this.used = { day: today(), count: 0 }; this.known.clear(); }
    const key = words.toLowerCase();
    const before = this.known.get(key);
    if (before) return before;
    if (this.used.count >= this.dailyLimit) return null;
    this.used.count++;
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
  async save(userId: string, input: string) {
    const { filters, missed, by } = await this.read(input);
    const data = { text: input, filters, missed, byAi: by === 'AI' };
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
