import { ConflictException, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Put } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { Live } from '../common/live';
import { Db } from '../common/prisma';
import { Mailer } from '../mail/mailer';
import { isPublic, lockProperty } from '../properties/rules';

const hasFreeBed = { rooms: { some: { availableBeds: { gt: 0 } } } } satisfies Prisma.PropertyWhereInput;

@Injectable()
export class VacancyService {
  constructor(private readonly db: Db, private readonly mailer: Mailer, private readonly live: Live) {}

  /**
   * Whatever frees a bed holds the home first (`lockProperty`), and so does this. A tenant is therefore
   * either told that a bed is free, or is waiting before it is freed. They can't fall between the two.
   */
  ask(userId: string, propertyId: string) {
    return this.db.$transaction(async (tx) => {
      await lockProperty(tx, propertyId);
      if (!await tx.property.count({ where: { id: propertyId, ...isPublic() } })) throw new NotFoundException('This home isn’t listed right now.');
      if (await tx.property.count({ where: { id: propertyId, ...hasFreeBed } })) throw new ConflictException('A bed is free here now. You can book a visit.');
      const key = { userId, propertyId };
      await tx.alert.upsert({ where: { userId_propertyId: key }, create: key, update: {} });
      return { alert: true };
    });
  }

  async stop(userId: string, propertyId: string) {
    await this.db.alert.deleteMany({ where: { userId, propertyId } });
    return { alert: false };
  }

  /**
   * Call after saving anything that can free a bed or make a home public. It tells everyone waiting for these
   * homes, if one is public and has a free bed. The saved change stands even if this fails: they keep waiting,
   * and the next change to that home tries again.
   */
  async tellWaiting(which: Prisma.PropertyWhereInput) {
    try {
      const ready = { AND: [which, isPublic(), hasFreeBed] } satisfies Prisma.PropertyWhereInput;
      for (const { id } of await this.db.property.findMany({ where: { ...ready, alerts: { some: {} } }, select: { id: true } })) await this.tell(id, ready);
    } catch (e) { console.error(`Waiting tenants were not told about a free bed: ${(e as Error).name}.`); }
  }

  private async tell(id: string, ready: Prisma.PropertyWhereInput) {
    const { home, people } = await this.db.$transaction(async (tx) => {
      await lockProperty(tx, id);
      const home = await tx.property.findFirst({ where: { AND: [{ id }, ready] }, select: { name: true, locality: true, city: true } });
      // Only one change can take a row out, so two at the same moment still send one email.
      const gone = home ? await tx.$queryRaw<{ userId: string }[]>`DELETE FROM "Alert" WHERE "propertyId" = ${id} RETURNING "userId"` : [];
      return { home, people: await tx.user.findMany({ where: { id: { in: gone.map((g) => g.userId) }, suspended: false }, select: { id: true, email: true } }) };
    });
    if (!home || !people.length) return;
    for (const { email } of people) {
      this.mailer.send(email, `A bed is free at ${home.name}`, `You asked us to tell you when a bed is free at ${home.name} in ${home.locality}, ${home.city}. One is free now, but someone else may take it. This is the only email we send for this request.`, `/home/${id}`);
    }
    this.live.tell(people.map((p) => p.id));
  }
}

@Only('TENANT')
@Controller('alerts')
export class VacancyController {
  constructor(private readonly vacancy: VacancyService) {}

  @Put(':id')
  ask(@Me() me: SessionUser, @Param('id') id: string) { return this.vacancy.ask(me.id, id); }

  @HttpCode(200)
  @Delete(':id')
  stop(@Me() me: SessionUser, @Param('id') id: string) { return this.vacancy.stop(me.id, id); }
}
