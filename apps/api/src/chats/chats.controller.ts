import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Limit } from '../common/limits';
import { text, Valid } from '../common/validate';
import { ChatsService } from './chats.service';

const Start = z.strictObject({ visitId: z.string().max(40) });
const Say = z.strictObject({ text: text('a message', 1, 1000) });
const Closed = z.strictObject({ closed: z.boolean() });

@Only('TENANT', 'OWNER')
@Controller('chats')
export class ChatsController {
  constructor(private readonly chats: ChatsService) {}

  @Get()
  list(@Me() me: SessionUser) { return this.chats.list(me); }

  @Get('unread')
  unread(@Me() me: SessionUser) { return this.chats.unreadCount(me); }

  @HttpCode(200)
  @Post()
  start(@Me() me: SessionUser, @Body(new Valid(Start)) body: z.infer<typeof Start>) { return this.chats.forVisit(me, body.visitId); }

  @Get(':id')
  get(@Me() me: SessionUser, @Param('id') id: string) { return this.chats.get(me, id); }

  @Limit(60, 5)
  @Post(':id/messages')
  send(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Say)) body: z.infer<typeof Say>) { return this.chats.send(me, id, body.text); }

  @Put(':id/read')
  read(@Me() me: SessionUser, @Param('id') id: string) { return this.chats.read(me, id); }

  @Put(':id/closed')
  close(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Closed)) body: z.infer<typeof Closed>) { return this.chats.setClosed(me, id, body.closed); }
}
