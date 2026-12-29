import { Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Me, Only, Public } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { env } from '../common/env';
import { Db } from '../common/prisma';
import { isPublic } from '../properties/rules';
import { rootOf } from './storage';

const LINK_MINUTES = 5;
const sign = (payload: string) => createHmac('sha256', env.LINK_SECRET).update(payload).digest('base64url');

@Controller('files')
export class FilesController {
  constructor(private readonly db: Db) {}

  /** Photos of a home that isn't public are only for its owner and admins. */
  @Public()
  @Get('photos/:file/:size')
  async photo(@Me() me: SessionUser | undefined, @Param('file') file: string, @Param('size') size: string, @Res() res: Response) {
    const allowed = me?.role === 'ADMIN' ? {} : { OR: [isPublic(), ...(me ? [{ ownerId: me.id }] : [])] };
    const photo = ['large', 'small'].includes(size) && await this.db.photo.findFirst({ where: { file, property: allowed } });
    if (!photo) throw new NotFoundException('We couldn’t find that photo.');
    res.set('Cache-Control', 'private, max-age=600').type('image/webp').sendFile(`${photo.file}-${size}.webp`, rootOf('photos'));
  }

  private find = (me: SessionUser, id: string) =>
    this.db.licence.findFirst({ where: { id, ...(me.role !== 'ADMIN' && { property: { ownerId: me.id } }) } });

  /** Makes a link that works for 5 minutes, only for the person who asked for it. */
  @Only('OWNER', 'ADMIN')
  @Post('licences/:id/link')
  async link(@Me() me: SessionUser, @Param('id') id: string) {
    const licence = await this.find(me, id);
    if (!licence) throw new NotFoundException('We couldn’t find that document.');
    if (me.role === 'ADMIN') await this.db.auditLog.create({ data: { actorId: me.id, action: 'OPENED_LICENCE', entity: 'Property', entityId: licence.propertyId, detail: licence.type } });
    const expires = Date.now() + LINK_MINUTES * 60_000;
    return { url: `/api/files/licences/${id}?expires=${expires}&sig=${sign(`${id}.${me.id}.${expires}`)}` };
  }

  @Only('OWNER', 'ADMIN')
  @Get('licences/:id')
  async licence(@Me() me: SessionUser, @Param('id') id: string, @Query('expires') expires: unknown, @Query('sig') sig: unknown, @Res() res: Response) {
    const wanted = Buffer.from(sign(`${id}.${me.id}.${expires}`));
    const given = Buffer.from(String(sig));
    if (wanted.length !== given.length || !timingSafeEqual(wanted, given) || Number(expires) < Date.now()) {
      throw new ForbiddenException('This link has expired. Go back and open the document again.');
    }
    const licence = await this.find(me, id);
    if (!licence) throw new NotFoundException('We couldn’t find that document.');
    res.type(licence.mime).set('Content-Disposition', 'inline').sendFile(licence.file, rootOf('licences'));
  }
}
