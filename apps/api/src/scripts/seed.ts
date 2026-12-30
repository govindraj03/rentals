// Adds clearly labelled demo accounts and homes. Run with: npm run setup
import { type Food, type GenderType, type LicenceType, PrismaClient, type PropertyStatus } from '@prisma/client';
import { hashPassword } from '../auth/passwords';
import { env, isProduction } from '../common/env';
import { dateOnly, today } from '../common/validate';
import { saveLicence, savePhoto } from '../files/storage';
import { placeholderLicence, placeholderPhoto } from './demo-pictures';

/** Only for a database on your own computer. The script refuses to run anywhere else. */
export const DEMO_PASSWORD = 'demo-renttent-only';

type Room = [sharing: number, ac: boolean, bath: boolean, rent: number, deposit: number, total: number, free: number];
type Charge = [name: string, amount: number, compulsory: boolean, frequency: 'MONTHLY' | 'ONE_TIME'];
type Demo = {
  name: string; city?: string; locality: string; pin: string; address: string; gender: GenderType; food: Food; status: PropertyStatus;
  notice: number; amenities: string[]; about: string; rules: string; rooms: Room[]; charges: Charge[]; photos: string[]; tradeExpires?: number; reason?: string; owner?: 1;
};

const demos: Demo[] = [
  { name: 'Demo: Rain Tree House', photos: ['plants', 'dining', 'lounge'], locality: 'Nagavara', pin: '560045', address: 'Demo address 1', gender: 'WOMEN', food: 'VEG', status: 'APPROVED', notice: 30,
    amenities: ['Wi-Fi', 'Washing machine', 'Power backup', 'Housekeeping', 'CCTV at entrance'],
    about: 'A quiet four-storey house on a side road. Breakfast and dinner are cooked on the ground floor, and there is a study table in every room.',
    rules: 'Gate closes at 10:30 pm. Visitors are welcome in the common area until 8 pm.',
    rooms: [[2, false, true, 9500, 19000, 12, 3], [3, false, true, 7800, 15600, 9, 2], [1, true, true, 16500, 33000, 3, 1]],
    charges: [['Food', 2500, true, 'MONTHLY'], ['Electricity (fixed)', 400, true, 'MONTHLY'], ['Joining charge', 1000, true, 'ONE_TIME'], ['Laundry service', 600, false, 'MONTHLY']] },
  { name: 'Demo: Lakeside Rooms', photos: ['sunny', 'table', 'window'], locality: 'Rachenahalli', pin: '560077', address: 'Demo address 2', gender: 'COLIVING', food: 'BOTH', status: 'APPROVED', notice: 30,
    amenities: ['Wi-Fi', 'Lift', 'Power backup', 'Two-wheeler parking', 'Common kitchen'],
    about: 'Newer building with a lift and a shared terrace. Most people here work in shifts, so the gate stays open all night with a guard.',
    rules: 'No smoking indoors. Keep noise low after 10 pm.',
    rooms: [[2, true, true, 11500, 23000, 16, 5], [1, true, true, 18500, 37000, 6, 0]],
    charges: [['Food', 3000, true, 'MONTHLY'], ['Maintenance', 500, true, 'MONTHLY'], ['Parking', 300, false, 'MONTHLY']] },
  { name: 'Demo: Thanisandra Stay', photos: ['lamp', 'chai', 'bunks'], locality: 'Thanisandra', pin: '560077', address: 'Demo address 3', gender: 'MEN', food: 'BOTH', status: 'APPROVED', notice: 15,
    amenities: ['Wi-Fi', 'Washing machine', 'Two-wheeler parking', 'Drinking water'],
    about: 'Simple rooms close to the bus stop. Breakfast starts at 6:30 am for the early shift.',
    rules: 'Visitors until 9 pm. Tell the caretaker if you will miss dinner.',
    rooms: [[3, false, false, 5500, 11000, 18, 7], [4, false, false, 4800, 9600, 16, 4], [2, false, true, 7500, 15000, 8, 1]],
    charges: [['Food', 2200, true, 'MONTHLY'], ['Water', 200, true, 'MONTHLY']] },
  { name: 'Demo: Hebbal Corner', photos: ['linen', 'lounge', 'table'], locality: 'Hebbal', pin: '560024', address: 'Demo address 4', gender: 'WOMEN', food: 'BOTH', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Lift', 'Housekeeping', 'CCTV at entrance', 'Study room'],
    about: 'Bright corner building with large windows. The caretaker lives on site.',
    rules: 'Gate closes at 11 pm. Late entry is fine if you tell the caretaker.',
    rooms: [[2, true, true, 12500, 25000, 10, 2], [1, true, true, 21000, 42000, 4, 2]],
    charges: [['Food', 2800, true, 'MONTHLY'], ['Electricity (fixed)', 700, true, 'MONTHLY'], ['Joining charge', 1500, true, 'ONE_TIME']] },
  { name: 'Demo: HBR Courtyard', photos: ['verandah', 'window', 'table'], locality: 'HBR Layout', pin: '560043', address: 'Demo address 5', gender: 'COLIVING', food: 'NONE', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Common kitchen', 'Fridge', 'Washing machine', 'Two-wheeler parking'],
    about: 'Rooms around a small courtyard with a shared kitchen. No food service, so you cook or order in.',
    rules: 'Clean the kitchen after you use it.',
    rooms: [[1, false, true, 13500, 27000, 5, 1], [2, false, true, 8800, 17600, 8, 3]],
    charges: [['Maintenance', 800, true, 'MONTHLY']] },
  { name: 'Demo: Hennur Green', photos: ['bunks', 'dining', 'corner'], locality: 'Hennur', pin: '560043', address: 'Demo address 6', gender: 'MEN', food: 'VEG', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Power backup', 'Housekeeping', 'Gym corner'],
    about: 'Leafy road, fifteen minutes from the tech park by bike outside rush hour. Every bed has a locker.',
    rules: 'Vegetarian kitchen. No alcohol in the building.',
    rooms: [[2, true, true, 9800, 19600, 14, 0], [3, true, true, 8200, 16400, 12, 0]],
    charges: [['Food', 2400, true, 'MONTHLY'], ['Electricity (fixed)', 600, true, 'MONTHLY']] },
  { name: 'Demo: Kalyan Terrace', photos: ['window', 'lounge', 'chai'], locality: 'Kalyan Nagar', pin: '560043', address: 'Demo address 7', gender: 'WOMEN', food: 'VEG', status: 'SUBMITTED', notice: 30,
    amenities: ['Wi-Fi', 'Washing machine'], about: 'Submitted and waiting for an admin to check the documents.', rules: 'Gate closes at 10 pm.',
    rooms: [[2, false, true, 9200, 18400, 8, 4]], charges: [['Food', 2500, true, 'MONTHLY']] },
  { name: 'Demo: Kothanur Homes', photos: ['corner', 'bunks', 'table'], locality: 'Kothanur', pin: '560077', address: 'Demo address 8', gender: 'MEN', food: 'NONE', status: 'REJECTED', notice: 30,
    reason: 'The address on the trade licence doesn’t match this home. Upload the licence for this address.',
    amenities: ['Wi-Fi'], about: 'Rejected, so you can see what the owner is asked to fix.', rules: '', rooms: [[3, false, false, 5200, 10400, 9, 9]], charges: [] },
  { name: 'Demo: Expired Licence Home', photos: ['bunks', 'corner', 'verandah'], locality: 'Nagavara', pin: '560045', address: 'Demo address 9', gender: 'MEN', food: 'NONE', status: 'APPROVED', notice: 30, tradeExpires: -5,
    amenities: ['Wi-Fi'], about: 'Approved, but hidden from search because its trade licence has expired.', rules: '', rooms: [[2, false, true, 7000, 14000, 6, 3]], charges: [] },
  { name: 'Demo: Gachibowli Nest', photos: ['lounge', 'sunny', 'dining'], city: 'Hyderabad', locality: 'Gachibowli', pin: '500032', address: 'Demo address 10', gender: 'COLIVING', food: 'BOTH', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Washing machine', 'Power backup'], about: 'Shared floors with a common lounge and three meals a day.', rules: 'Visitors are welcome until 8 pm.',
    rooms: [[2, true, true, 10500, 21000, 10, 3], [3, false, true, 8500, 17000, 9, 2]], charges: [['Food', 2500, true, 'MONTHLY']] },
  { name: 'Demo: Hinjawadi House', photos: ['window', 'table', 'chai'], city: 'Pune', locality: 'Hinjawadi', pin: '411057', address: 'Demo address 11', gender: 'MEN', food: 'VEG', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Washing machine', 'Power backup'], about: 'Plain, bright rooms with home-style vegetarian food.', rules: 'Visitors are welcome until 8 pm.',
    rooms: [[2, true, true, 9500, 19000, 10, 3], [3, false, true, 7500, 15000, 9, 2]], charges: [['Food', 2300, true, 'MONTHLY']] },
  { name: 'Demo: Laxmi Nagar Study Home', photos: ['linen', 'table', 'plants'], city: 'Delhi', locality: 'Laxmi Nagar', pin: '110092', address: 'Demo address 12', gender: 'WOMEN', food: 'NONE', status: 'APPROVED', notice: 30, owner: 1,
    amenities: ['Wi-Fi', 'Washing machine', 'Power backup'], about: 'Quiet rooms with a desk for each person.', rules: 'Visitors are welcome until 8 pm.',
    rooms: [[2, true, true, 9000, 18000, 10, 3], [3, false, true, 7000, 14000, 9, 2]], charges: [['Electricity (fixed)', 600, true, 'MONTHLY']] },
];

const NEARBY: Record<string, string[]> = {
  Nagavara: ['Manyata Tech Park', 'Elements Mall'], Thanisandra: ['Manyata Tech Park'], Rachenahalli: ['Manyata Tech Park', 'Rachenahalli Lake'], Hebbal: ['Hebbal Lake'],
  Gachibowli: ['Financial District', 'University of Hyderabad'], Hinjawadi: ['Rajiv Gandhi Infotech Park'], 'Laxmi Nagar': ['Laxmi Nagar metro station'],
};

export async function seed(db: PrismaClient) {
  const host = new URL(env.DATABASE_URL).hostname;
  if (isProduction || !['localhost', '127.0.0.1'].includes(host)) {
    throw new Error('Demo data can only be added to a database on your own computer.');
  }
  if (await db.user.findUnique({ where: { email: 'admin@demo.test' } })) return false;

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const person = (name: string, email: string, phone: string, role: 'TENANT' | 'OWNER' | 'ADMIN') =>
    db.user.create({ data: { name, email, phone, role, passwordHash } });
  const admin = await person('Demo Admin', 'admin@demo.test', '9000000001', 'ADMIN');
  const owners = [await person('Demo Owner', 'owner@demo.test', '9000000002', 'OWNER'), await person('Demo Owner Two', 'owner2@demo.test', '9000000003', 'OWNER')];
  // Made-up people, so roommate matching has something to show on your own computer.
  // The joined space keeps "(demo)" with the first name, which is all that others see.
  const looking = [
    { name: 'Asha\u00a0(demo)', person: 'WOMAN', areas: ['Hebbal', 'Nagavara'], budgetPaise: 1_200_000, veg: true, smokes: false, hours: 'EARLY', company: 'Demo Tech', college: null, hometown: 'Mysuru', about: 'I like a quiet house and cook on Sundays.' },
    { name: 'Kiran\u00a0(demo)', person: 'OTHER', areas: ['Nagavara', 'Thanisandra'], budgetPaise: 1_000_000, veg: false, smokes: false, hours: 'LATE', company: 'Demo Tech', college: 'Demo College', hometown: null, about: 'I work UK hours and keep to myself on weekdays.' },
    { name: 'Rahul\u00a0(demo)', person: 'MAN', areas: ['Whitefield'], budgetPaise: 1_600_000, veg: false, smokes: true, hours: 'MIXED', company: null, college: 'Demo College', hometown: 'Kochi', about: 'Football on weekends.' },
  ] as const;
  for (const [i, { name, areas, ...rest }] of looking.entries()) {
    const { id: userId } = await person(name, `roommate${i + 1}@demo.test`, `900000001${i}`, 'TENANT');
    await db.roommate.create({ data: { ...rest, areas: [...areas], userId, sameOnly: false, city: 'Bengaluru' } });
    await db.hubProfile.create({ data: { userId, person: rest.person, sameOnly: false, city: 'Bengaluru', area: areas[0], company: rest.company, college: rest.college, homeState: i < 2 ? 'Karnataka' : 'Kerala' } });
    if (i === 1) await db.hubEvent.create({ data: { hostId: userId, kind: 'SPORT', title: 'Morning badminton (demo)', about: 'A friendly game for all levels. Rackets are there.', city: 'Bengaluru', area: 'Nagavara', place: 'Demo Sports Hall, 1 Demo Road', startsAt: new Date(`${today(5)}T09:00:00+05:30`), spots: 6, sameOnly: false } });
  }
  await person('Demo Tenant', 'tenant@demo.test', '9000000004', 'TENANT');

  for (const [i, d] of demos.entries()) {
    const checked = d.status === 'APPROVED';
    const checkedAt = new Date(Date.now() - (i + 2) * 86_400_000);
    const pictures = await Promise.all(d.photos.map(async (name) => savePhoto(await placeholderPhoto(name))));
    const types: [LicenceType, string][] = [['TRADE', 'Trade licence'], ...(d.food === 'NONE' ? [] : [['FSSAI', 'Food licence (FSSAI)'] as [LicenceType, string]])];
    const licences = await Promise.all(types.map(async ([type, title]) => {
      const number = `DEMO-${type}-${String(i + 1).padStart(3, '0')}`;
      return {
        type, number, ...await saveLicence(await placeholderLicence(title, number)),
        expiresOn: dateOnly(today(type === 'TRADE' ? d.tradeExpires ?? 200 + i * 9 : 300)),
        ...(checked && { checkStatus: 'PASSED' as const, checkedById: admin.id, checkedAt, checklist: ['name', 'address', 'number', 'expiry', 'readable'] }),
      };
    }));
    const p = await db.property.create({ data: {
      ownerId: owners[d.owner ?? 0].id, isDemo: true, name: d.name, nearby: NEARBY[d.locality] ?? [], furnishing: (['FULL', 'SEMI', 'NONE'] as const)[i % 3], kind: (['PG', 'PG', 'HOSTEL', 'PG', 'BHK2', 'PG'] as const)[i % 6], description: d.about, address: d.address, city: d.city ?? 'Bengaluru', locality: d.locality, pinCode: d.pin,
      genderType: d.gender, food: d.food, amenities: d.amenities, houseRules: d.rules, noticeDays: d.notice, status: d.status, rejectionReason: d.reason,
      submittedAt: checkedAt, approvedAt: checked ? checkedAt : null,
      rooms: { create: d.rooms.map(([sharing, ac, attachedBathroom, rent, deposit, totalBeds, availableBeds]) => ({ sharing, ac, attachedBathroom, rentPaise: rent * 100, depositPaise: deposit * 100, totalBeds, availableBeds, ...(!availableBeds && { openings: { create: { freeOn: dateOnly(today(12)) } } }) })) },
      charges: { create: d.charges.map(([name, amount, compulsory, frequency]) => ({ name, amountPaise: amount * 100, compulsory, frequency })) },
      photos: { create: pictures.map((file, position) => ({ file, position, takenOn: dateOnly(today(-20 - i * 3)), takenBy: 'OWNER' as const })) },
      licences: { create: licences },
    } });
    if (checked) await db.auditLog.create({ data: { actorId: admin.id, action: 'APPROVED', entity: 'Property', entityId: p.id, detail: d.name, createdAt: checkedAt } });
  }
  return true;
}

if (require.main === module) {
  const db = new PrismaClient();
  seed(db)
    .then((added) => console.log(added
      ? `\nDemo data added. Log in as tenant@demo.test, owner@demo.test or admin@demo.test.\nThe password for all three is: ${DEMO_PASSWORD}\n`
      : '\nDemo data is already there. Nothing changed.\n'))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => db.$disconnect());
}
