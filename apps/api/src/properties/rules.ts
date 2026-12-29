import type { Charge, Licence, Prisma, Property, RoomType } from '@prisma/client';
import { dateOnly, isoDay, today } from '../common/validate';

/** Areas within reach of Manyata Tech Park. Keep in step with apps/web/src/lib/format.ts. */
export const LOCALITIES = ['Nagavara', 'Thanisandra', 'Hebbal', 'Rachenahalli', 'HBR Layout', 'Hennur', 'Kalyan Nagar', 'Kothanur', 'Jakkur', 'Sahakar Nagar', 'RT Nagar'] as const;

/** What an admin confirms about each licence before approving. */
export const CHECKLIST = ['name', 'address', 'number', 'expiry', 'readable'] as const;

/**
 * The only rule for what the public may see: approved, owner in good standing,
 * and a trade licence that was checked and hasn't expired.
 */
export const isPublic = (): Prisma.PropertyWhereInput => ({
  status: 'APPROVED',
  owner: { suspended: false },
  licences: { some: { type: 'TRADE', checkStatus: 'PASSED', expiresOn: { gte: dateOnly(today()) } } },
});

export const monthlyCharges = (charges: Pick<Charge, 'amountPaise' | 'compulsory' | 'frequency'>[]) =>
  charges.reduce((sum, c) => sum + (c.compulsory && c.frequency === 'MONTHLY' ? c.amountPaise : 0), 0);

/** What a tenant pays every month: rent plus every compulsory monthly charge. */
export const allIn = (room: Pick<RoomType, 'rentPaise'>, charges: Parameters<typeof monthlyCharges>[0]) => room.rentPaise + monthlyCharges(charges);

export const requiredLicences = (food: Property['food']) => (food && food !== 'NONE' ? ['TRADE', 'FSSAI'] as const : ['TRADE'] as const);

type Full = Property & { rooms: RoomType[]; photos: unknown[]; licences: Pick<Licence, 'type' | 'expiresOn'>[] };
/** What still has to be filled in before a PG can be reviewed. */
export function missing(p: Full) {
  const list: string[] = [];
  if (!p.description) list.push('Describe the PG');
  if (!p.address || !p.locality || !p.pinCode) list.push('Add the full address');
  if (!p.genderType) list.push('Say who can stay');
  if (!p.food) list.push('Say whether you serve food');
  if (!p.rooms.length) list.push('Add at least one room type');
  if (p.photos.length < 3) list.push('Add at least 3 photos');
  for (const type of requiredLicences(p.food)) {
    const name = type === 'TRADE' ? 'trade licence' : 'food licence (FSSAI)';
    const licence = p.licences.find((l) => l.type === type);
    if (!licence) list.push(`Upload your ${name}`);
    else if (isoDay(licence.expiresOn) < today()) list.push(`Your ${name} has expired. Upload the renewed one`);
  }
  return list;
}

/** Holds the PG until the transaction ends, so an owner's edit and an admin's decision can't overlap. */
export const lockProperty = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT 1 FROM "Property" WHERE id = ${id} FOR UPDATE`;
