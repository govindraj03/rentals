import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { hasContact } from '../agents/privacy-guard';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Limit } from '../common/limits';
import { text, Valid } from '../common/validate';
import { CITIES } from '../properties/cities';
import { HubService } from './hub.service';
import { STATES } from './states';

const LEAVE_OUT = 'Leave out phone numbers, emails and links.';
const safe = (what: string, min: number, max: number) => text(what, min, max).refine((s) => !hasContact(s), LEAVE_OUT);
const optional = (what: string) => z.string().trim().max(80, `Keep ${what} under 80 characters.`).refine((s) => !hasContact(s), LEAVE_OUT).transform((s) => s || null).nullable();
const city = z.enum(Object.keys(CITIES), { error: 'Choose a city.' }), area = text('an area', 1, 60);
const inCity = (f: { city: string; area: string }) => !!CITIES[f.city]?.areas.includes(f.area);
const wrongArea = { path: ['area'], message: 'Choose an area in that city.' };

const Area = z.strictObject({ city, area }).refine(inCity, wrongArea);
const Form = z.strictObject({
  adult: z.literal(true, { error: 'The hub is only for people who are 18 or older.' }), share: z.literal(true, { error: 'The hub works only if you agree to share your area and these details.' }),
  person: z.enum(['WOMAN', 'MAN', 'OTHER'], { error: 'Choose one.' }), sameOnly: z.boolean(), city, area, workArea: z.string().max(60).nullable(),
  company: optional('the company'), college: optional('the college'), homeState: z.enum(STATES, { error: 'Choose a state from the list.' }).nullable(),
}).refine(inCity, wrongArea).refine((f) => !f.workArea || CITIES[f.city]?.areas.includes(f.workArea), { path: ['workArea'], message: 'Choose an area in that city.' })
  .refine((f) => f.company || f.college, { path: ['company'], message: 'Add your company or your college. The hub needs one of them to find people for you.' });
const HOUR = 3_600_000;
const EventForm = z.strictObject({
  kind: z.enum(['MEETUP', 'PARTY', 'SPORT', 'STUDY', 'TRIP'], { error: 'Choose one.' }), title: safe('a title', 4, 80), about: safe('what will happen', 10, 600),
  city, area, place: safe('the exact place', 5, 200), sameOnly: z.boolean(),
  startsAt: z.iso.datetime({ offset: true, error: 'Choose the day and time.' }).refine((s) => Date.parse(s) >= Date.now() + HOUR && Date.parse(s) <= Date.now() + 60 * 24 * HOUR, 'Choose a time from one hour to 60 days from now.'),
  spots: z.number({ error: 'Enter how many people can come.' }).int('Enter a whole number.').min(1, 'At least 1 person must be able to come.').max(50, 'Up to 50 people can come.'),
}).refine(inCity, wrongArea);
const InCity = z.strictObject({ city: city.optional() });
const On = z.strictObject({ on: z.boolean() });
const Answer = z.strictObject({ yes: z.boolean() });
export type HubInput = z.infer<typeof Form>;
export type AreaInput = z.infer<typeof Area>;
export type EventInput = z.infer<typeof EventForm>;

@Controller()
export class HubController {
  constructor(private readonly hub: HubService) {}

  @Only('TENANT') @Get('hub/me')
  mine(@Me() me: SessionUser) { return this.hub.mine(me); }
  @Only('TENANT') @Put('hub/me')
  save(@Me() me: SessionUser, @Body(new Valid(Form)) body: HubInput) { return this.hub.save(me, body); }
  @Only('TENANT') @Limit(60, 60) @Put('hub/me/area')
  move(@Me() me: SessionUser, @Body(new Valid(Area)) body: AreaInput) { return this.hub.move(me, body); }
  @Only('TENANT') @Put('hub/me/on')
  turn(@Me() me: SessionUser, @Body(new Valid(On)) body: z.infer<typeof On>) { return this.hub.turn(me, body.on); }
  @Only('TENANT') @Delete('hub/me')
  remove(@Me() me: SessionUser) { return this.hub.remove(me); }

  @Only('TENANT') @Get('hub/people')
  people(@Me() me: SessionUser, @Query(new Valid(InCity)) q: z.infer<typeof InCity>) { return this.hub.people(me, q.city); }
  @Only('TENANT') @Limit(40, 60) @HttpCode(200) @Post('hub/people/:id/answer')
  answer(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Answer)) body: z.infer<typeof Answer>) { return this.hub.answer(me, id, body.yes); }

  @Only('TENANT') @Get('hub/events')
  events(@Me() me: SessionUser, @Query(new Valid(InCity)) q: z.infer<typeof InCity>) { return this.hub.events(me, q.city); }
  @Only('TENANT') @Limit(10, 60) @Post('hub/events')
  host(@Me() me: SessionUser, @Body(new Valid(EventForm)) body: EventInput) { return this.hub.host(me, body); }
  @Only('TENANT') @Delete('hub/events/:id')
  cancel(@Me() me: SessionUser, @Param('id') id: string) { return this.hub.cancel(me, id); }
  @Only('TENANT') @Limit(40, 60) @HttpCode(200) @Post('hub/events/:id/ask')
  ask(@Me() me: SessionUser, @Param('id') id: string) { return this.hub.ask(me, id); }
  @Only('TENANT') @Delete('hub/events/:id/ask')
  leave(@Me() me: SessionUser, @Param('id') id: string) { return this.hub.leave(me, id); }
  @Only('TENANT') @HttpCode(200) @Post('hub/guests/:id/answer')
  guest(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Answer)) body: z.infer<typeof Answer>) { return this.hub.guest(me, id, body.yes); }

  @Only('ADMIN') @HttpCode(200) @Post('admin/events/:id/remove')
  takeDown(@Me() me: SessionUser, @Param('id') id: string) { return this.hub.takeDown(me, id); }
}
