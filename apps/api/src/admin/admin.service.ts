import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PropertyStatus, ReviewStatus } from '@prisma/client';
import { Db } from '../common/prisma';
import { HubService } from '../hub/hub.service';
import { allIn, CHECKLIST, isPublic, lockProperty, missing, requiredLicences } from '../properties/rules';
import { VacancyService } from '../agents/bed-watcher';
import { VisitsService } from '../visits/visits.service';
import { LEFT, real } from './real-names';
import type { ApproveInput, FeeInput, RejectInput } from './admin.controller';

type Tx = Prisma.TransactionClient;
const contact = { select: { id: true, name: true, email: true, phone: true, suspended: true, ...LEFT } } as const;
const STALE = 'The owner changed this home while you were looking at it. Refresh and check it again.';
const BOTH = { confirmedByTenantAt: { not: null }, confirmedByOwnerAt: { not: null } } satisfies Prisma.MoveInWhereInput;

@Injectable()
export class AdminService {
  constructor(private readonly db: Db, private readonly visits: VisitsService, private readonly vacancy: VacancyService, private readonly hub: HubService) {}

  private audit = (tx: Tx, actorId: string, action: string, entity: string, entityId: string, detail = '') =>
    tx.auditLog.create({ data: { actorId, action, entity, entityId, detail } });

  async list(status: PropertyStatus) {
    return real(await this.db.property.findMany({
      where: { status }, orderBy: { submittedAt: 'asc' }, take: 200,
      select: { id: true, name: true, city: true, locality: true, status: true, isDemo: true, submittedAt: true, owner: { select: { name: true, ...LEFT } }, licences: { select: { type: true, expiresOn: true, checkStatus: true } } },
    }));
  }

  async get(id: string, tx: Tx = this.db) {
    const p = await tx.property.findUnique({ where: { id }, include: {
      rooms: { orderBy: { rentPaise: 'asc' } }, charges: { orderBy: { id: 'asc' } }, photos: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }, owner: contact,
      licences: { select: { id: true, type: true, number: true, expiresOn: true, checkStatus: true, checkedAt: true, checklist: true, checkedBy: { select: { name: true } } } },
    } });
    if (!p) throw new NotFoundException('We couldn’t find that home.');
    const log = await tx.auditLog.findMany({ where: { entity: 'Property', entityId: id }, orderBy: { createdAt: 'desc' }, take: 50, include: { actor: { select: { name: true, ...LEFT } } } });
    return real({ ...p, rooms: p.rooms.map((r) => ({ ...r, allInPaise: allIn(r, p.charges) })), missing: missing(p), required: requiredLicences(p.food), log });
  }

  /** Runs one decision on a home while nobody else can change it. */
  private decide(id: string, work: (tx: Tx, p: Awaited<ReturnType<AdminService['get']>>) => Promise<unknown>) {
    return this.db.$transaction(async (tx) => {
      await lockProperty(tx, id);
      await work(tx, await this.get(id, tx));
      return this.get(id, tx);
    });
  }

  async approve(adminId: string, id: string, { revision, checks }: ApproveInput) {
    const result = await this.decide(id, async (tx, p) => {
      if (p.status !== 'SUBMITTED' || p.revision !== revision) throw new ConflictException(STALE);
      if (p.missing.length) throw new ConflictException(`This home isn’t complete: ${p.missing.join('. ')}.`);
      for (const { licenceId, checklist } of checks) {
        const licence = p.licences.find((l) => l.id === licenceId);
        if (!licence) throw new BadRequestException('That licence isn’t part of this home.');
        if (!CHECKLIST.every((item) => checklist.includes(item))) throw new BadRequestException('Tick every item on the licence checklist before approving.');
        await tx.licence.update({ where: { id: licenceId }, data: { checkStatus: 'PASSED', checkedById: adminId, checkedAt: new Date(), checklist: [...CHECKLIST] } });
        licence.checkStatus = 'PASSED';
        await this.audit(tx, adminId, 'CHECKED_LICENCE', 'Property', id, licence.type);
      }
      if (p.required.some((type) => p.licences.find((l) => l.type === type)?.checkStatus !== 'PASSED')) throw new BadRequestException('Check every required licence before approving.');
      await tx.property.update({ where: { id }, data: { status: 'APPROVED', approvedAt: new Date(), rejectionReason: null } });
      await this.audit(tx, adminId, 'APPROVED', 'Property', id, p.name);
    });
    // A bed may have been freed while the home was hidden for this check.
    await this.vacancy.tellWaiting({ id });
    return result;
  }

  reject(adminId: string, id: string, { revision, reason, failedLicenceIds }: RejectInput) {
    return this.decide(id, async (tx, p) => {
      if (p.status !== 'SUBMITTED' || p.revision !== revision) throw new ConflictException(STALE);
      await tx.licence.updateMany({ where: { id: { in: failedLicenceIds }, propertyId: id }, data: { checkStatus: 'FAILED', checkedById: adminId, checkedAt: new Date(), checklist: [] } });
      await tx.property.update({ where: { id }, data: { status: 'REJECTED', rejectionReason: reason } });
      await this.audit(tx, adminId, 'REJECTED', 'Property', id, reason);
    });
  }

  async suspend(adminId: string, id: string, reason: string) {
    const result = await this.decide(id, async (tx, p) => {
      if (p.status !== 'APPROVED' && p.status !== 'SUBMITTED') throw new ConflictException('Only a live or submitted home can be suspended.');
      await tx.property.update({ where: { id }, data: { status: 'SUSPENDED', rejectionReason: reason } });
      await this.audit(tx, adminId, 'SUSPENDED', 'Property', id, reason);
    });
    await this.visits.cancelUpcoming({ propertyId: id });
    return result;
  }

  /** A suspended home goes back in the queue, not straight back online. */
  restore(adminId: string, id: string) {
    return this.decide(id, async (tx, p) => {
      if (p.status !== 'SUSPENDED') throw new ConflictException('This home isn’t suspended.');
      if (await tx.leftUser.count({ where: { userId: p.ownerId } })) throw new ConflictException('The owner deleted their account, so this home can’t come back.');
      await tx.property.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date(), rejectionReason: null } });
      await this.audit(tx, adminId, 'RESTORED', 'Property', id, p.name);
    });
  }

  async users(q: string) {
    const match = { contains: q, mode: 'insensitive' as const };
    const any = [{ name: match }, { email: match }, { phone: { contains: q } }];
    return real(await this.db.user.findMany({
      where: q ? { OR: [...any, { left: { OR: any } }] } : {}, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, name: true, email: true, phone: true, role: true, suspended: true, createdAt: true, ...LEFT },
    }));
  }

  async setSuspended(adminId: string, id: string, suspended: boolean, reason: string) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({ where: { id, role: { not: 'ADMIN' }, left: { is: null } }, data: { suspended } });
      if (!count) throw new NotFoundException('We couldn’t find a tenant or owner with that id.');
      if (suspended) await tx.session.deleteMany({ where: { userId: id } });
      await this.audit(tx, adminId, suspended ? 'SUSPENDED' : 'RESTORED', 'User', id, reason);
    });
    if (suspended) {
      await this.visits.cancelUpcoming({ OR: [{ tenantId: id }, { property: { ownerId: id } }] });
      await this.hub.cancelAll(id);
    }
    if (!suspended) await this.vacancy.tellWaiting({ ownerId: id });
    return { suspended };
  }

  /** Demo homes are counted apart, so they never inflate the real numbers. */
  async numbers() {
    const count = async (isDemo: boolean) => {
      const visit = { property: { isDemo } };
      const moved = { visit, ...BOTH };
      const [approvedPgs, visitsRequested, visitsConfirmed, visitsCompleted, moveIns, due, paid, feeNotSet] = await Promise.all([
        this.db.property.count({ where: { isDemo, ...isPublic() } }),
        this.db.visit.count({ where: visit }),
        // Reached confirmation, whatever happened next. A cancelled visit isn't counted.
        this.db.visit.count({ where: { ...visit, status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } } }),
        this.db.visit.count({ where: { ...visit, status: 'COMPLETED' } }),
        this.db.moveIn.count({ where: moved }),
        this.db.moveIn.aggregate({ where: { ...moved, feePaid: false }, _sum: { successFeePaise: true } }),
        this.db.moveIn.aggregate({ where: { ...moved, feePaid: true }, _sum: { successFeePaise: true } }),
        this.db.moveIn.count({ where: { ...moved, successFeePaise: null } }),
      ]);
      return { approvedPgs, visitsRequested, visitsConfirmed, visitsCompleted, moveIns, feesDuePaise: due._sum.successFeePaise ?? 0, feesPaidPaise: paid._sum.successFeePaise ?? 0, feeNotSet };
    };
    const [real, demo] = await Promise.all([count(false), count(true)]);
    return { real, demo };
  }

  async moveIns() {
    return real(await this.db.moveIn.findMany({ where: BOTH, orderBy: { date: 'desc' }, take: 200, select: {
      id: true, date: true, successFeePaise: true, feePaid: true, roomType: { select: { sharing: true, ac: true } },
      visit: { select: { tenant: { select: { name: true, ...LEFT } }, property: { select: { name: true, isDemo: true, owner: { select: { name: true, ...LEFT } } } } } },
    } }));
  }

  async fee(adminId: string, id: string, body: FeeInput) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.moveIn.updateMany({ where: { id, ...BOTH }, data: body });
      if (!count) throw new NotFoundException('We couldn’t find that confirmed move-in.');
      await this.audit(tx, adminId, 'SET_FEE', 'MoveIn', id, `${body.successFeePaise === null ? 'Not set' : `₹${body.successFeePaise / 100}`}, ${body.feePaid ? 'paid' : 'not paid'}`);
    });
    return { ok: true };
  }

  async reviews() {
    return real(await this.db.review.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { moveIn: { select: { visit: { select: { tenant: { select: { name: true, ...LEFT } }, property: { select: { name: true, isDemo: true } } } } } } } }));
  }

  async setReview(adminId: string, id: string, status: ReviewStatus) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.review.updateMany({ where: { id }, data: { status } });
      if (!count) throw new NotFoundException('We couldn’t find that review.');
      await this.audit(tx, adminId, status === 'HIDDEN' ? 'HID_REVIEW' : 'SHOWED_REVIEW', 'Review', id);
    });
    return { status };
  }

  async log() {
    return real(await this.db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { actor: { select: { name: true, ...LEFT } } } }));
  }
}
