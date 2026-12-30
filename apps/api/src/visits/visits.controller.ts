import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { hasContact } from '../agents/privacy-guard';
import { Limit } from '../common/limits';
import { isoDate, text, today, Valid } from '../common/validate';
import { VisitsService } from './visits.service';

const Ask = z.strictObject({
  propertyId: z.string().max(40), roomTypeId: z.string({ error: 'Choose a room type.' }).min(1, 'Choose a room type.').max(40),
  startsAt: z.iso.datetime({ offset: true, error: 'Choose a day and time.' }).transform((s) => new Date(s)),
  notes: z.string().trim().max(500, 'Keep your note under 500 characters.').refine((s) => !hasContact(s), 'Leave out phone numbers and emails. Yours is shared once the visit is confirmed.').default(''),
});
const Answer = z.enum(['confirm', 'decline', 'cancel', 'complete', 'no-show']);
const MoveInForm = z.strictObject({
  roomTypeId: z.string({ error: 'Choose a room type.' }).min(1, 'Choose a room type.').max(40),
  date: isoDate('the move-in date').refine((d) => d <= today(), 'Confirm after the move-in has happened.'),
});
const Leaving = z.strictObject({ date: isoDate('the leaving date').refine((d) => d >= today() && d <= today(365), 'Choose a date in the next 12 months.').nullable() });
const stars = z.number({ error: 'Choose a rating from 1 to 5.' }).int().min(1, 'Choose a rating from 1 to 5.').max(5);
const ReviewForm = z.strictObject({ cleanliness: stars, food: stars.nullable(), safety: stars, owner: stars, value: stars,
  facilities: stars, maintenance: stars, location: stars, deposit: stars.nullable(), text: text('your review', 20, 1500).refine((s) => !hasContact(s), 'Leave out phone numbers and emails. Everyone can read a review.') });
export type AskInput = z.infer<typeof Ask>;
export type Move = z.infer<typeof Answer>;
export type MoveInInput = z.infer<typeof MoveInForm>;
export type ReviewInput = z.infer<typeof ReviewForm>;

@Only('TENANT', 'OWNER')
@Controller('visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Get()
  list(@Me() me: SessionUser) { return this.visits.list(me); }

  @Only('TENANT')
  @Limit(20, 60)
  @Post()
  ask(@Me() me: SessionUser, @Body(new Valid(Ask)) body: AskInput) { return this.visits.ask(me, body); }

  @HttpCode(200)
  @Post(':id/:move')
  move(@Me() me: SessionUser, @Param('id') id: string, @Param('move', new Valid(Answer)) move: Move) { return this.visits.move(me, id, move); }

  @Put(':id/move-in')
  moveIn(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(MoveInForm)) body: MoveInInput) { return this.visits.moveIn(me, id, body); }

  @Put(':id/leaving')
  leaving(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Leaving)) body: z.infer<typeof Leaving>) { return this.visits.leaving(me, id, body.date); }

  @Put(':id/move-out')
  moveOut(@Me() me: SessionUser, @Param('id') id: string) { return this.visits.moveOut(me, id); }

  @Only('TENANT')
  @Put(':id/review')
  review(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(ReviewForm)) body: ReviewInput) { return this.visits.review(me, id, body); }
}
