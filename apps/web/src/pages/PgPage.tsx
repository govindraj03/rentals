import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { api, useGet } from '../lib/api';
import { day, FOOD, FURNISHING, GENDER, KIND, LICENCE, photoUrl, plural, roomName, rupees, today } from '../lib/format';
import { BedCalendar } from '../lib/BedCalendar';
import { Report } from '../lib/Report';
import { Beds, photoNote, Price } from '../lib/pg';
import { useSession } from '../lib/session';
import type { Pg, Review, Room } from '../lib/types';
import { Area, Button, Choice, DemoTag, Empty, Failed, Field, LinkButton, Loading, Note, onSubmit, Select, Sheet, Tick, useAction, useTitle } from '../lib/ui';

const SLOTS = Array.from({ length: 25 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const slotName = (s: string) => { const [h, m] = s.split(':'); return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'am' : 'pm'}`; };

/** Worth a visit: a bed is free now, or is expected to be. */
const open = (r: Room) => r.availableBeds > 0 || r.freeOn.length > 0;

function BookVisit({ pg, room, onClose, onDone }: { pg: Pg; room: Room; onClose: () => void; onDone: () => void }) {
  const { busy, error, fields, run } = useAction();
  const free = pg.rooms.filter(open);
  const [picked, setRoom] = useState(open(room) ? room.id : free[0]?.id);
  // The room they picked can fill up while this is open.
  const roomTypeId = free.find((r) => r.id === picked)?.id;
  if (!free.length) return <div className="grid gap-5"><Note>The last free bed here has just been taken.</Note><Button onClick={onClose}>Back to the home</Button></div>;
  return (
    <form className="grid gap-5" noValidate onSubmit={onSubmit(({ date, time, notes }) => run(async () => {
      const at = new Date(`${date}T${time}:00+05:30`);
      await api('POST', '/visits', { propertyId: pg.id, roomTypeId, startsAt: Number.isNaN(at.getTime()) ? '' : at.toISOString(), notes });
      onDone();
    }))}>
      <Choice label="Room type" name="room" value={roomTypeId} onChange={setRoom} options={free.map((r): [string, string] => [r.id, `${roomName(r)}, ${rupees(r.allInPaise)}`])} error={fields.roomTypeId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day" name="date" type="date" min={today()} max={today(30)} defaultValue={today(1)} error={fields.startsAt} />
        <Select label="Time" name="time" defaultValue="11:00">{SLOTS.map((s) => <option key={s} value={s}>{slotName(s)}</option>)}</Select>
      </div>
      <Area label="Note for the owner (optional)" name="notes" rows={3} error={fields.notes} />
      <Note>Visits are free. Don’t pay anyone before you have seen the home. The owner gets your number only if they confirm.</Note>
      {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
      <div className="flex gap-3"><Button type="submit" disabled={busy} className="flex-1">Ask to visit</Button><Button look="line" onClick={onClose}>Not now</Button></div>
    </form>
  );
}

const RATINGS: [keyof Pick<Review, 'cleanliness' | 'food' | 'safety' | 'owner' | 'value' | 'facilities' | 'maintenance' | 'location' | 'deposit'>, string][] = [['cleanliness', 'Cleanliness'], ['food', 'Food'], ['safety', 'Safety'], ['owner', 'Owner'], ['value', 'Value'], ['facilities', 'Facilities'], ['maintenance', 'Repairs'], ['location', 'Location'], ['deposit', 'Deposit return']];
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="border-t border-line py-9"><h2 className="mb-4">{title}</h2>{children}</section>;

export function PgPage() {
  const { id } = useParams();
  const { data: pg, error, reload } = useGet<Pg>(`/properties/${id}`, true);
  if (error) return <div className="mx-auto max-w-6xl px-4 py-12">{error.status === 404 ? <Empty title="This home isn’t listed right now">It may be waiting for a licence check, or the owner may have taken it down.<LinkButton to="/search">Find another home</LinkButton></Empty> : <Failed error={error} retry={reload} />}</div>;
  if (!pg) return <Loading what="Opening this home" />;
  return <Detail key={pg.id} pg={pg} reload={reload} />;
}

function Detail({ pg, reload }: { pg: Pg; reload: () => void }) {
  useTitle(`${pg.name}, ${pg.locality}, ${pg.city}`);
  const { user } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [roomId, setRoomId] = useState((pg.rooms.find((r) => r.availableBeds) ?? pg.rooms[0]).id);
  const [booking, setBooking] = useState(false);
  const save = useAction();
  const room = pg.rooms.find((r) => r.id === roomId) ?? pg.rooms[0];
  const anyFree = pg.rooms.some(open);
  const full = pg.rooms.every((r) => !r.availableBeds);
  const oneTime = pg.charges.filter((c) => c.compulsory && c.frequency === 'ONE_TIME');
  const optional = pg.charges.filter((c) => !c.compulsory);
  const canBook = !user || user.role === 'TENANT';
  const tenantOnly = (action: () => void) => () => (user ? action() : navigate('/login', { state: { from: pathname } }));
  const tell = canBook && full && <Button look={anyFree || pg.alert ? 'line' : 'main'} className="w-full" disabled={save.busy} onClick={tenantOnly(() => void save.run(async () => { await api(pg.alert ? 'DELETE' : 'PUT', `/alerts/${pg.id}`); reload(); }))}>{pg.alert ? 'We’ll email you. Cancel' : 'Tell me when a bed is free'}</Button>;
  const book = canBook && anyFree && <Button className="w-full" onClick={tenantOnly(() => setBooking(true))}>Book a free visit</Button>;
  const keep = canBook && <Button look="line" className="w-full" disabled={save.busy} onClick={tenantOnly(() => void save.run(async () => { await api(pg.saved ? 'DELETE' : 'PUT', `/saved/${pg.id}`); reload(); }))}>{pg.saved ? 'Saved. Remove' : 'Save for later'}</Button>;

  return (
    <div className="mx-auto max-w-6xl pb-28 md:px-6 md:pt-8 lg:pb-16">
      <ul tabIndex={0} aria-label="Photos" className="flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto px-4 md:scroll-pl-0 md:px-0 ">
        {pg.photos.map((p, i) => (
          <li key={p.file} className="relative w-[90%] flex-none snap-start md:w-[62%]">
            <img src={photoUrl(p.file, 'large')} alt={`${pg.name}, photo ${i + 1} of ${pg.photos.length}`} loading={i ? 'lazy' : 'eager'} className="aspect-[4/3] w-full rounded-[28px] bg-stone md:rounded-[40px] object-cover" />
            <p className="pt-1.5 text-[15px] text-soft">{photoNote(p)}</p>
          </li>
        ))}
      </ul>
      <div className="px-4 pt-5 md:px-0 lg:grid lg:grid-cols-[1fr_20rem] lg:gap-12">
        <div>
          {pg.isDemo && <Note className="mb-4"><DemoTag /> <span className="ml-1">This home is made up, so you can try the site. The pictures are placeholders.</span></Note>}
          <h1>{pg.name}</h1>
          <p className="mt-2 text-lg">{pg.address}, {pg.locality}, {pg.city} {pg.pinCode}</p>
          <p className="mt-1 text-lg">{KIND[pg.kind]}. {pg.furnishing && `${FURNISHING[pg.furnishing]}. `}{GENDER[pg.genderType]}. {FOOD[pg.food]}. {plural(pg.noticeDays, 'day')} notice.</p>
          <p className="mt-1 text-lg">Listed by {pg.owner.name}, on RentTent since {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' }).format(new Date(pg.owner.since))}.</p>
          <ul className="mt-5 mb-8 grid gap-2.5 rounded-3xl bg-leaf p-4 md:p-5">
            {pg.licences.map((l) => (
              <li key={l.type} className="flex gap-2.5"><Tick /><span><strong>{LICENCE[l.type]} checked {day(l.checkedAt)}</strong><br />{l.expiresOn.slice(0, 10) < today() ? <span className="text-brick">Expired on {day(l.expiresOn)}</span> : `Valid until ${day(l.expiresOn)}`}</span></li>
            ))}
          </ul>

          <Section title="Rooms and beds">
            <fieldset><legend className="sr-only">Choose a room type to see its price</legend>
              <div className="grid gap-3">{pg.rooms.map((r) => (
                <label key={r.id} className="grid grid-cols-[auto_1fr] gap-x-3 rounded-3xl border-2 border-transparent bg-white p-4 has-checked:border-ink">
                  <input type="radio" name="roomtype" className="mt-1" checked={r.id === room.id} onChange={() => setRoomId(r.id)} />
                  <span><span className="flex flex-wrap items-baseline justify-between gap-x-4"><strong className="text-xl font-medium">{roomName(r)}</strong><span className="text-xl">{rupees(r.allInPaise)} all-in</span></span>
                    <span className="mt-1 block">{r.availableBeds > 0 ? <><Beds free={r.availableBeds} /> of {r.totalBeds}</> : <Beds free={0} next={r.freeOn[0]} />}. {r.attachedBathroom ? 'Attached' : 'Shared'} bathroom.</span></span>
                </label>
              ))}</div>
            </fieldset>
          </Section>

          <Section title="When beds are free"><p className="mb-3 font-semibold">{roomName(room)}</p><BedCalendar room={room} /></Section>

          <Section title="What you pay">
            <p className="mb-3 font-semibold">Every month, for one bed ({roomName(room).toLowerCase().replace(', ac', ', AC')})</p>
            <dl className="grid grid-cols-[1fr_auto] [&>*]:border-b [&>*]:border-line [&>*]:py-2.5">
              <Row name="Rent" value={rupees(room.rentPaise)} />
              {pg.charges.filter((c) => c.compulsory && c.frequency === 'MONTHLY').map((c) => <Row key={c.name} name={c.name} value={rupees(c.amountPaise)} />)}
            </dl>
            <div className="mt-4"><Price paise={room.allInPaise} /></div>
            <p className="mt-7 mb-1 font-semibold">Once, when you move in</p>
            <dl className="grid grid-cols-[1fr_auto] [&>*]:border-b [&>*]:border-line [&>*]:py-2.5"><Row name="Deposit" value={room.depositPaise ? rupees(room.depositPaise) : 'None'} />{oneTime.map((c) => <Row key={c.name} name={c.name} value={rupees(c.amountPaise)} />)}</dl>
            {optional.length > 0 && <><p className="mt-7 mb-1 font-semibold">Only if you want it</p>
              <dl className="grid grid-cols-[1fr_auto] [&>*]:border-b [&>*]:border-line [&>*]:py-2.5">{optional.map((c) => <Row key={c.name} name={c.name} value={`${rupees(c.amountPaise)}${c.frequency === 'MONTHLY' ? ' a month' : ' once'}`} />)}</dl></>}
            <p className="mt-4 text-soft">You pay the owner directly, never RentTent.</p>
          </Section>

          <Section title="About this home">
            <p className="max-w-prose whitespace-pre-line">{pg.description}</p>
            {pg.amenities.length > 0 && <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">{pg.amenities.map((a) => <li key={a} className="border-b border-line py-2">{a}</li>)}</ul>}
            {pg.nearby.length > 0 && <><h3 className="mt-6 mb-1.5">Close by, says the owner</h3><p>{pg.nearby.join(', ')}</p></>}
            {pg.houseRules && <><h3 className="mt-6 mb-1.5">House rules</h3><p className="max-w-prose whitespace-pre-line">{pg.houseRules}</p></>}
          </Section>

          <Section title="Reviews">
            {!pg.reviews.length ? <p>No reviews yet. Only people who moved in through RentTent can write one.</p> : (
              <ul className="grid gap-8">{pg.reviews.map((r) => (
                <li key={r.id}><p><strong>A tenant who lived here</strong>, moved in {day(r.movedInOn)}</p>
                  <p className="my-2 max-w-prose whitespace-pre-line">{r.text}</p>
                  <p className="flex flex-wrap gap-x-4 text-soft">{RATINGS.filter(([k]) => r[k] !== null).map(([k, label]) => <span key={k}>{label} {r[k]} out of 5</span>)}</p>{user?.role !== 'ADMIN' && <Report kind="REVIEW" id={r.id} label="Report this review" title="Report a review" />}</li>
              ))}</ul>
            )}
          </Section>
          {canBook && <Report kind="HOME" id={pg.id} label="Report this home" title="Report this home" />}
        </div>

        <aside className="hidden lg:block"><div className="sticky top-6 grid gap-3 rounded-[32px] bg-yellow p-6">
          <p className="font-semibold">{roomName(room)}</p><Price paise={room.allInPaise} /><p className="[&_.text-brick]:text-ink"><Beds free={room.availableBeds} next={room.freeOn[0]} /></p>{book}{tell}{keep}
        </div></aside>
      </div>
      <div className="mt-2 grid gap-3 px-4 lg:hidden">{anyFree && tell}{keep}</div>
      {save.error && <Note tone="bad" className="mx-4 mt-3">{save.error}</Note>}
      {canBook && <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-4 rounded-t-[28px] bg-yellow px-5 py-4 lg:hidden"><p className="flex-none leading-tight"><strong className="text-[28px] leading-none font-normal tracking-[-0.04em]">{rupees(room.allInPaise)}</strong><br /><span className="text-[15px]">a month, all-in</span></p>{book || tell}</div>}
      <Sheet title="Book a free visit" open={booking} onClose={() => setBooking(false)}><BookVisit pg={pg} room={room} onClose={() => setBooking(false)} onDone={() => navigate('/visits', { state: { asked: pg.name } })} /></Sheet>
    </div>
  );
}
const Row = ({ name, value }: { name: string; value: string }) => <><dt>{name}</dt><dd className="text-right">{value}</dd></>;
