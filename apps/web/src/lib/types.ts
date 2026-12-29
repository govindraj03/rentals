export type Role = 'TENANT' | 'OWNER' | 'ADMIN';
export type User = { id: string; name: string; email: string; phone: string; role: Role };
export type Gender = 'MEN' | 'WOMEN' | 'COLIVING';
export type Food = 'NONE' | 'VEG' | 'BOTH';
export type LicenceType = 'TRADE' | 'FSSAI' | 'FIRE';
export type VisitStatus = 'REQUESTED' | 'CONFIRMED' | 'DECLINED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
