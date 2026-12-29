import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { paise, text, Valid } from '../common/validate';
import { CHECKLIST } from '../properties/rules';
import { AdminService } from './admin.service';

const Statuses = z.strictObject({ status: z.enum(['SUBMITTED', 'APPROVED', 'REJECTED', 'SUSPENDED', 'DRAFT']).default('SUBMITTED') });
const revision = z.number().int();
const Approve = z.strictObject({ revision, checks: z.array(z.strictObject({ licenceId: z.string(), checklist: z.array(z.enum(CHECKLIST)) })).max(3) });
const Reject = z.strictObject({ revision, reason: text('a reason the owner can act on', 10, 500), failedLicenceIds: z.array(z.string()).max(3).default([]) });
const Reason = z.strictObject({ reason: text('a reason', 5, 500) });
const Search = z.strictObject({ q: z.string().trim().max(100).default('') });
const Fee = z.strictObject({ successFeePaise: paise('the success fee', 0).nullable(), feePaid: z.boolean() })
  .refine((f) => !f.feePaid || f.successFeePaise !== null, { path: ['successFeePaise'], message: 'Enter the fee before marking it paid.' });
const Visible = z.strictObject({ status: z.enum(['PUBLISHED', 'HIDDEN']) });
export type ApproveInput = z.infer<typeof Approve>;
export type RejectInput = z.infer<typeof Reject>;
export type FeeInput = z.infer<typeof Fee>;

@Only('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('properties') list(@Query(new Valid(Statuses)) q: z.infer<typeof Statuses>) { return this.admin.list(q.status); }
  @Get('properties/:id') get(@Param('id') id: string) { return this.admin.get(id); }
  @HttpCode(200) @Post('properties/:id/approve')
  approve(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Approve)) body: ApproveInput) { return this.admin.approve(me.id, id, body); }
  @HttpCode(200) @Post('properties/:id/reject')
  reject(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Reject)) body: RejectInput) { return this.admin.reject(me.id, id, body); }
  @HttpCode(200) @Post('properties/:id/suspend')
  suspend(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Reason)) body: z.infer<typeof Reason>) { return this.admin.suspend(me.id, id, body.reason); }
  @HttpCode(200) @Post('properties/:id/restore')
  restore(@Me() me: SessionUser, @Param('id') id: string) { return this.admin.restore(me.id, id); }

  @Get('users') users(@Query(new Valid(Search)) q: z.infer<typeof Search>) { return this.admin.users(q.q); }
  @HttpCode(200) @Post('users/:id/suspend')
  suspendUser(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Reason)) body: z.infer<typeof Reason>) { return this.admin.setSuspended(me.id, id, true, body.reason); }
  @HttpCode(200) @Post('users/:id/restore')
  restoreUser(@Me() me: SessionUser, @Param('id') id: string) { return this.admin.setSuspended(me.id, id, false, ''); }

  @Get('numbers') numbers() { return this.admin.numbers(); }
  @Get('move-ins') moveIns() { return this.admin.moveIns(); }
  @Put('move-ins/:id/fee')
  fee(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Fee)) body: FeeInput) { return this.admin.fee(me.id, id, body); }
  @Get('reviews') reviews() { return this.admin.reviews(); }
  @Put('reviews/:id')
  review(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Visible)) body: z.infer<typeof Visible>) { return this.admin.setReview(me.id, id, body.status); }
  @Get('log') log() { return this.admin.log(); }
}
