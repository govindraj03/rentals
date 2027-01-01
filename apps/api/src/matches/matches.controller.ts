import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { hasContact } from '../agents/privacy-guard';
import { Limit } from '../common/limits';
import { isoDate, paise, today, Valid } from '../common/validate';
import { CITIES } from '../properties/cities';
import { MatchesService } from './matches.service';

const own = (what: string, max: number) => z.string().trim().max(max, `Keep ${what} under ${max} characters.`).refine((s) => !hasContact(s), 'Leave out phone numbers and emails. You can share them once you both say yes.');
/** Blank means "don't use this". */
const optional = (what: string) => own(what, 80).transform((s) => s || null).nullable();
const Form = z.strictObject({
  adult: z.literal(true, { error: 'Roommate matching is only for people who are 18 or older.' }),
  person: z.enum(['WOMAN', 'MAN', 'OTHER'], { error: 'Choose one.' }), sameOnly: z.boolean(),
  city: z.enum(Object.keys(CITIES), { error: 'Choose a city.' }), areas: z.array(z.string().max(60)).min(1, 'Choose at least one area.').max(5, 'Choose up to 5 areas.'),
  budgetPaise: paise('the most you’ll pay a month', 1000_00), moveBy: isoDate('the date').refine((d) => d >= today() && d <= today(365), 'Choose a date in the next 12 months.').nullable(),
  veg: z.boolean({ error: 'Choose one.' }), smokes: z.boolean({ error: 'Choose one.' }), hours: z.enum(['EARLY', 'LATE', 'MIXED'], { error: 'Choose one.' }), about: own('this', 400),
  company: optional('the company'), college: optional('the college'), hometown: optional('the hometown'),
}).refine((f) => f.areas.every((a) => CITIES[f.city]?.areas.includes(a)), { path: ['areas'], message: 'Choose areas in that city.' });
const People = z.strictObject({ with: z.string().max(40).optional() });
const On = z.strictObject({ on: z.boolean() });
const Answer = z.strictObject({ yes: z.boolean() });
export type RoommateInput = z.infer<typeof Form>;

@Only('TENANT')
@Controller('roommates')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get('me')
  mine(@Me() me: SessionUser) { return this.matches.mine(me); }

  @Put('me')
  save(@Me() me: SessionUser, @Body(new Valid(Form)) body: RoommateInput) { return this.matches.save(me, body); }

  @Put('me/on')
  turn(@Me() me: SessionUser, @Body(new Valid(On)) body: z.infer<typeof On>) { return this.matches.turn(me, body.on); }

  @Delete('me')
  remove(@Me() me: SessionUser) { return this.matches.remove(me); }

  @Get()
  people(@Me() me: SessionUser, @Query(new Valid(People)) q: z.infer<typeof People>) { return this.matches.people(me, q.with); }

  @Limit(40, 60)
  @HttpCode(200)
  @Post(':id/answer')
  answer(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Answer)) body: z.infer<typeof Answer>) { return this.matches.answer(me, id, body.yes); }
}
