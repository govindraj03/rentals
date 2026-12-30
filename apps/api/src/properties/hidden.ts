import { Controller, Delete, Get, HttpCode, NotFoundException, Param, Put } from '@nestjs/common';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { isPublic } from './rules';

/** Homes a tenant said are not for them. They stay out of that person's picks, and nobody else can see the list. */
@Controller('picks/hidden')
export class HiddenController {
  constructor(private readonly db: Db, private readonly live: Live) {}

  @Only('TENANT')
  @Get()
  async list(@Me() me: SessionUser) {
    const rows = await this.db.notForMe.findMany({ where: { userId: me.id, property: isPublic() }, orderBy: { createdAt: 'desc' }, select: { property: { select: { id: true, name: true, locality: true, city: true } } } });
    return rows.map((r) => r.property);
  }

  @Only('TENANT')
  @Put(':id')
  async hide(@Me() me: SessionUser, @Param('id') propertyId: string) {
    if (!await this.db.property.count({ where: { id: propertyId, ...isPublic() } })) throw new NotFoundException('This home isn’t listed right now.');
    const key = { userId: me.id, propertyId };
    await this.db.notForMe.upsert({ where: { userId_propertyId: key }, create: key, update: {} });
    this.live.tell([me.id]);
    return { hidden: true };
  }

  @Only('TENANT')
  @HttpCode(200)
  @Delete(':id')
  async show(@Me() me: SessionUser, @Param('id') propertyId: string) {
    await this.db.notForMe.deleteMany({ where: { userId: me.id, propertyId } });
    this.live.tell([me.id]);
    return { hidden: false };
  }
}
