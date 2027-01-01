import { ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, VisitStatus } from '@prisma/client';
import type { SessionUser } from '../auth/sessions';
import { finishesContact, hasContact } from '../agents/privacy-guard';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { Mailer } from '../mail/mailer';

const TALKING: VisitStatus[] = ['REQUESTED', 'CONFIRMED', 'COMPLETED'];
const MET: VisitStatus[] = ['CONFIRMED', 'COMPLETED'];
const include = {
  property: { select: { id: true, name: true, ownerId: true } },
  members: { select: { userId: true, user: { select: { name: true, email: true, suspended: true } } } },
} satisfies Prisma.ChatInclude;
type Row = Prisma.ChatGetPayload<{ include: typeof include }>;
type Tx = Prisma.TransactionClient;

@Injectable()
export class ChatsService {
  constructor(private readonly db: Db, private readonly mailer: Mailer, private readonly live: Live) {}

  /** Finds or starts the one chat with this key. Every step can be repeated, so both people can open it at the same moment. */
  async start(tx: Tx, key: string, userIds: [string, string], propertyId?: string) {
    await tx.chat.createMany({ data: { key, propertyId }, skipDuplicates: true });
    const chat = await tx.chat.findUniqueOrThrow({ where: { key }, select: { id: true } });
    await tx.chatMember.createMany({ data: userIds.map((userId) => ({ chatId: chat.id, userId })), skipDuplicates: true });
    return chat;
  }

  /** A tenant and an owner can talk once the tenant has asked to visit. */
  async forVisit(me: SessionUser, visitId: string) {
    const v = await this.db.visit.findFirst({
      where: { id: visitId, status: { in: TALKING }, ...(me.role === 'OWNER' ? { property: { ownerId: me.id } } : { tenantId: me.id }) },
      select: { tenantId: true, propertyId: true, property: { select: { ownerId: true } } },
    });
    if (!v) throw new NotFoundException('You can message each other while a visit is planned or after it.');
    return this.start(this.db, `home:${v.propertyId}:${v.tenantId}`, [v.tenantId, v.property.ownerId], v.propertyId);
  }

  /** What these two may do now. It follows the visit, so a declined visit also ends the chat. */
  private async rules(chat: Row) {
    if (chat.members.some((m) => m.user.suspended)) return { allowed: false, contacts: false };
    if (!chat.property) return { allowed: true, contacts: true };
    const { id: propertyId, ownerId } = chat.property;
    const tenantId = chat.members.find((m) => m.userId !== ownerId)!.userId;
    const visits = await this.db.visit.findMany({ where: { propertyId, tenantId, status: { in: TALKING } }, select: { status: true } });
    return { allowed: visits.length > 0, contacts: visits.some((v) => MET.includes(v.status)) };
  }
  private async mine(me: SessionUser, id: string) {
    const chat = await this.db.chat.findFirst({ where: { id, members: { some: { userId: me.id } } }, include });
    if (!chat) throw new NotFoundException('We couldn’t find that conversation.');
    return chat;
  }
  private unread(me: SessionUser) {
    return this.db.$queryRaw<{ chatId: string; count: number }[]>`
      SELECT m."chatId", COUNT(*)::int AS count FROM "Message" m JOIN "ChatMember" c ON c."chatId" = m."chatId" AND c."userId" = ${me.id}
      WHERE m."senderId" <> ${me.id} AND m."createdAt" > c."readAt" GROUP BY m."chatId"`;
  }
  /** First name only, as everywhere else before two people have met. */
  private other = (me: SessionUser, chat: Row) => chat.members.find((m) => m.userId !== me.id)!.user.name.split(' ')[0];

  async unreadCount(me: SessionUser) { return { count: (await this.unread(me)).reduce((n, r) => n + r.count, 0) }; }

  async list(me: SessionUser) {
    const [rows, unread] = await Promise.all([
      this.db.chat.findMany({ where: { members: { some: { userId: me.id } }, messages: { some: {} } }, include: { ...include, messages: { orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { lastAt: 'desc' }, take: 100 }),
      this.unread(me),
    ]);
    return rows.map((c) => ({
      id: c.id, with: this.other(me, c), about: c.property?.name ?? null, lastAt: c.lastAt, last: { text: c.messages[0].text, mine: c.messages[0].senderId === me.id },
      unread: unread.find((u) => u.chatId === c.id)?.count ?? 0,
    }));
  }

  async get(me: SessionUser, id: string) {
    const chat = await this.mine(me, id);
    const [messages, rules] = await Promise.all([this.db.message.findMany({ where: { chatId: id }, orderBy: { createdAt: 'desc' }, take: 200 }), this.rules(chat)]);
    return {
      id, with: this.other(me, chat), property: chat.property && { id: chat.property.id, name: chat.property.name }, ...rules,
      closed: chat.closedById ? (chat.closedById === me.id ? 'me' : 'them') : null,
      messages: messages.reverse().map((m) => ({ id: m.id, text: m.text, createdAt: m.createdAt, mine: m.senderId === me.id })),
    };
  }

  async send(me: SessionUser, id: string, text: string) {
    const chat = await this.mine(me, id);
    const { allowed, contacts } = await this.rules(chat);
    if (chat.closedById || !allowed) throw new ConflictException('This conversation is closed.');
    const earlier = contacts ? [] : await this.db.message.findMany({ where: { chatId: id, senderId: me.id, createdAt: { gt: new Date(Date.now() - 86_400_000) } }, orderBy: { createdAt: 'desc' }, take: 10, select: { text: true } });
    if (!contacts && (hasContact(text) || finishesContact(earlier.reverse().map((m) => m.text), text))) {
      throw new HttpException({ message: 'Phone numbers and emails can be shared once the visit is confirmed.', fields: { text: 'Phone numbers and emails can be shared once the visit is confirmed.' } }, 400);
    }
    const to = chat.members.find((m) => m.userId !== me.id)!;
    const first = await this.db.$transaction(async (tx) => {
      const [member] = await tx.$queryRaw<{ readAt: Date }[]>`SELECT "readAt" FROM "ChatMember" WHERE "chatId" = ${id} AND "userId" = ${to.userId} FOR UPDATE`;
      const waiting = await tx.message.count({ where: { chatId: id, senderId: me.id, createdAt: { gt: member.readAt } } });
      const { createdAt } = await tx.message.create({ data: { chatId: id, senderId: me.id, text } });
      // Checked again here, in case the other person closed it a moment ago.
      const { count } = await tx.chat.updateMany({ where: { id, closedById: null }, data: { lastAt: createdAt } });
      if (!count) throw new ConflictException('This conversation is closed.');
      return waiting === 0;
    });
    // One email until they have read it, and never what was said.
    if (first) this.mailer.send(to.user.email, `New message from ${me.name.split(' ')[0]}`, `You have a new message${chat.property ? ` about ${chat.property.name}` : ''}. Read and answer it on RentTent.`, `/messages/${id}`);
    this.live.tell([me.id, to.userId]);
    return this.get(me, id);
  }

  async read(me: SessionUser, id: string) {
    const { count } = await this.db.chatMember.updateMany({ where: { chatId: id, userId: me.id }, data: { readAt: new Date() } });
    if (!count) throw new NotFoundException('We couldn’t find that conversation.');
    this.live.tell([me.id]);
    return { ok: true };
  }

  /** Either person can close it. Only the one who closed it can open it again. */
  async setClosed(me: SessionUser, id: string, closed: boolean) {
    const chat = await this.mine(me, id);
    await this.db.chat.updateMany({ where: { id, closedById: closed ? null : me.id }, data: { closedById: closed ? me.id : null } });
    this.live.tell(chat.members.map((m) => m.userId));
    return this.get(me, id);
  }
}
