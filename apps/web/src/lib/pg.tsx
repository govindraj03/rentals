import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { day, dayShort, GENDER, KIND, photoUrl, plural, roomName, rupees } from './format';
import type { PgCard, Photo } from './types';
import { DemoTag, Tick } from './ui';

/** The largest thing on a card. `board` puts it on yellow, for the one place on a screen where the price is the point. */
export const Price = ({ paise, board }: { paise: number; board?: boolean }) => (
  <p className={`flex flex-wrap items-baseline gap-x-2 ${board ? 'w-fit rounded-3xl bg-yellow px-5 py-3' : ''}`}>
    <strong className={`leading-none font-normal tracking-[-0.04em] ${board ? 'text-5xl' : 'text-[40px]'}`}>{rupees(paise)}</strong><span>a month, all-in</span>
  </p>
);
export const Beds = ({ free, next }: { free: number; next?: string }) => free > 0 ? <strong className="font-medium">{plural(free, 'bed')} free</strong> : next ? <strong className="font-medium">Full now. A bed is expected {dayShort(next)}</strong> : <strong className="font-medium text-brick">Full right now</strong>;
export const photoNote = (p: Photo) => `Taken ${day(p.takenOn)} by ${p.takenBy === 'OWNER' ? 'the owner' : 'RentTent'}`;

export function Card({ pg, eager, children }: { pg: PgCard; eager?: boolean; children?: ReactNode }) {
  return (
    <li className="relative flex flex-col">
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-stone">
        {pg.photo && <img src={photoUrl(pg.photo.file, 'small')} alt={`Room at ${pg.name}`} loading={eager ? 'eager' : 'lazy'} className="size-full object-cover" />}
        {pg.isDemo && <span className="absolute top-3 left-3"><DemoTag /></span>}
      </div>
      <div className="mt-3"><Price paise={pg.room.allInPaise} /></div>
      <p className="mt-2.5 text-lg leading-snug"><Beds free={pg.room.availableBeds} next={pg.room.freeOn[0]} /></p>
      <p>{roomName(pg.room)}, {GENDER[pg.genderType].toLowerCase()}</p>
      {pg.tradeCheckedAt && <p className="mt-1.5 flex gap-2 font-medium text-green"><Tick />Trade licence checked {dayShort(pg.tradeCheckedAt)}</p>}
      <h3 className="mt-2.5"><Link to={`/home/${pg.id}`} className="underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline">{pg.name}</Link></h3>
      <p className="text-soft">{pg.kind !== 'PG' && `${KIND[pg.kind]}. `}{pg.locality}, {pg.city}{pg.otherRooms > 0 && `. ${plural(pg.otherRooms, 'other room type')}`}</p>
      {children && <div className="mt-3">{children}</div>}
      {pg.photo && <p className="text-[15px] text-soft">Photo taken {dayShort(pg.photo.takenOn)} by {pg.photo.takenBy === 'OWNER' ? 'the owner' : 'RentTent'}</p>}
    </li>
  );
}
export const Cards = ({ pgs }: { pgs: PgCard[] }) => <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{pgs.map((p, i) => <Card key={p.id} pg={p} eager={i < 3} />)}</ul>;
