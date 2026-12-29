import sharp from 'sharp';
import { today } from '../src/common/validate';
import type { Ctx } from './app';

export type Person = Awaited<ReturnType<Ctx['as']>>;
export const picture = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#3a7' } }).jpeg().toBuffer();
export const details = {
  name: 'Test Home', description: 'A calm house.', address: '1 Test Road', city: 'Bengaluru', locality: 'Nagavara', pinCode: '560045', genderType: 'WOMEN',
  food: 'NONE', amenities: ['Wi-Fi'], houseRules: '', noticeDays: 30,
};
export const room = { sharing: 2, ac: false, attachedBathroom: true, rentPaise: 900000, depositPaise: 1800000, totalBeds: 4, availableBeds: 2 };
const ALL = ['name', 'address', 'number', 'expiry', 'readable'];

export const licence = async (owner: Person, id: string, type = 'TRADE', expiresOn = today(100)) =>
  owner.put(`/api/owner/properties/${id}/licences/${type}`).field('number', 'TL-123').field('expiresOn', expiresOn).attach('file', await picture(), 'licence.jpg');

export async function draft(owner: Person, extra: Partial<typeof details> = {}) {
  const { body: { id } } = await owner.post('/api/owner/properties').send({ name: 'Test Home' }).expect(201);
  await owner.put(`/api/owner/properties/${id}/details`).send({ ...details, ...extra }).expect(200);
  await owner.put(`/api/owner/properties/${id}/rooms`).send({ rooms: [room] }).expect(200);
  await owner.put(`/api/owner/properties/${id}/charges`).send({ charges: [
    { name: 'Water', amountPaise: 20000, compulsory: true, frequency: 'MONTHLY' }, { name: 'Laundry', amountPaise: 50000, compulsory: false, frequency: 'MONTHLY' },
    { name: 'Joining', amountPaise: 100000, compulsory: true, frequency: 'ONE_TIME' },
  ] }).expect(200);
  for (let i = 0; i < 3; i++) await owner.post(`/api/owner/properties/${id}/photos`).field('takenOn', today(-3)).attach('file', await picture(), 'a.jpg').expect(201);
  await licence(owner, id).then((r) => { if (r.status !== 200) throw new Error(r.text); });
  return id as string;
}
export async function approve(admin: Person, id: string) {
  const { body: p } = await admin.get(`/api/admin/properties/${id}`).expect(200);
  return admin.post(`/api/admin/properties/${id}/approve`).send({ revision: p.revision, checks: p.licences.map((l: { id: string }) => ({ licenceId: l.id, checklist: ALL })) });
}
export async function live(owner: Person, admin: Person, extra?: Partial<typeof details>) {
  const id = await draft(owner, extra);
  await owner.post(`/api/owner/properties/${id}/submit`).expect(200);
  const res = await approve(admin, id);
  if (res.status !== 200) throw new Error(res.text);
  return id;
}
/** 11 am in India, some days from now. */
export const at11 = (days: number) => new Date(`${today(days)}T11:00:00+05:30`).toISOString();
