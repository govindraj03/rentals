export type Role = 'TENANT' | 'OWNER' | 'ADMIN';
export type User = { id: string; name: string; email: string; phone: string; role: Role };
export type Gender = 'MEN' | 'WOMEN' | 'COLIVING';
export type Food = 'NONE' | 'VEG' | 'BOTH';
export type Kind = 'PG' | 'HOSTEL' | 'BHK1' | 'BHK2' | 'BHK3' | 'HOUSE';
export type Furnishing = 'FULL' | 'SEMI' | 'NONE';
export type LicenceType = 'TRADE' | 'FSSAI' | 'FIRE';
export type VisitStatus = 'REQUESTED' | 'CONFIRMED' | 'DECLINED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
export type PgStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type Room = { id: string; sharing: number; ac: boolean; attachedBathroom: boolean; rentPaise: number; depositPaise: number; totalBeds: number; availableBeds: number; allInPaise: number; freeOn: string[] };
export type OwnerRoom = Omit<Room, 'freeOn'> & { openings: { id: string; freeOn: string; moveInId: string | null }[] };
export type Charge = { name: string; amountPaise: number; compulsory: boolean; frequency: 'MONTHLY' | 'ONE_TIME' };
export type Photo = { id: string; file: string; takenOn: string; takenBy: 'OWNER' | 'RENTTENT' };

export type PgCard = {
  id: string; name: string; city: string; locality: string; kind: Kind; genderType: Gender; food: Food; isDemo: boolean; photo?: Photo; room: Room; tradeCheckedAt?: string; otherRooms: number;
};
export type Review = { id: string; cleanliness: number; food: number | null; safety: number; owner: number; value: number; facilities: number | null; maintenance: number | null; location: number | null; deposit: number | null; text: string; createdAt: string; movedInOn: string };
export type Pg = {
  id: string; name: string; description: string; address: string; city: string; locality: string; pinCode: string; kind: Kind; furnishing: Furnishing | null; nearby: string[]; genderType: Gender; food: Food; amenities: string[]; houseRules: string;
  noticeDays: number; isDemo: boolean; rooms: Room[]; charges: Charge[]; photos: Photo[]; licences: { type: LicenceType; checkedAt: string; expiresOn: string }[]; reviews: Review[]; saved: boolean; alert: boolean; owner: { name: string; since: string };
};
export type ComparedPg = Omit<Pg, 'reviews' | 'saved' | 'alert'> & { reviews: number };
export type OwnerPg = Omit<Pg, 'genderType' | 'food' | 'licences' | 'reviews' | 'saved' | 'alert' | 'rooms' | 'owner'> & {
  rooms: OwnerRoom[];
  genderType: Gender | null; food: Food | null; statedBeds: number | null; status: PgStatus; rejectionReason: string | null; missing: string[]; visitsWaiting?: number;
  licences: { id: string; type: LicenceType; number: string; expiresOn: string; checkStatus: 'PENDING' | 'PASSED' | 'FAILED'; checkedAt: string | null }[];
};
export type Visit = {
  id: string; startsAt: string; status: VisitStatus; notes: string; roomType: { id: string; sharing: number; ac: boolean };
  property: { id: string; name: string; address: string; city: string; locality: string; food: Food; isDemo: boolean; rooms: { id: string; sharing: number; ac: boolean; availableBeds: number }[] };
  with: { name: string; phone: string | null };
  moveIn: { roomTypeId: string; date: string; tenant: boolean; owner: boolean; movedOutAt: string | null; leavingOn: string | null; reviewed: boolean } | null;
};
