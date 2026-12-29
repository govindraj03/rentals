import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, useGet } from '../lib/api';
import { day, dayTime, plural, roomName, today, VISIT } from '../lib/format';
import { Cards } from '../lib/pg';
import type { PgCard, Visit } from '../lib/types';
import { Area, Button, Check, Choice, DemoTag, Empty, Failed, Field, LinkButton, Loading, Note, onSubmit, Page, Select, Sheet, Tag, useAction } from '../lib/ui';

const tone = (s: Visit['status']) => ({ REQUESTED: 'wait', CONFIRMED: 'good', COMPLETED: 'good', DECLINED: 'bad', CANCELLED: 'bad', NO_SHOW: 'bad' } as const)[s];
const inIndia = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso));

function MoveInForm({ visit, onDone }: { visit: Visit; onDone: () => void }) {
  const { busy, error, fields, run } = useAction();
  return (
    <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => { await api('PUT', `/visits/${visit.id}/move-in`, v); onDone(); }))}>
      <p>Both the tenant and the owner confirm the same room and date. One bed then comes off the free count.</p>
      <Select label="Room type" name="roomTypeId" defaultValue={visit.moveIn?.roomTypeId ?? visit.roomType.id} error={fields.roomTypeId}>{visit.property.rooms.map((r) => <option key={r.id} value={r.id}>{roomName(r)}</option>)}</Select>
      <Field label="Move-in date" name="date" type="date" min={inIndia(visit.startsAt)} max={today()} defaultValue={visit.moveIn?.date.slice(0, 10) ?? today()} error={fields.date} />
      {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
      <Button type="submit" disabled={busy}>Confirm move-in</Button>
    </form>
  );
}

function LeavingForm({ visit, owner, onDone }: { visit: Visit; owner: boolean; onDone: () => void }) {
  const { busy, error, fields, run } = useAction();
  const save = (date: string | null) => run(async () => { await api('PUT', `/visits/${visit.id}/leaving`, { date }); onDone(); });
  return (
    <form className="grid gap-5" noValidate onSubmit={onSubmit(({ date }) => save(date))}>
      <p>{owner ? 'The tenant' : 'The owner'} gets an email. New people can see that a bed is expected from this day.</p>
      <Field label="Leaving date" name="date" type="date" min={today()} max={today(365)} defaultValue={visit.moveIn?.leavingOn?.slice(0, 10) ?? today(30)} error={fields.date} />
      {error && !fields.date && <Note tone="bad">{error}</Note>}
      <Button type="submit" disabled={busy}>Save the date</Button>
      {visit.moveIn?.leavingOn && <Button look="line" disabled={busy} onClick={() => save(null)}>{owner ? 'They’re staying' : 'I’m staying'}</Button>}
    </form>
  );
}

function ReviewForm({ visit, onDone }: { visit: Visit; onDone: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [stars, setStars] = useState<Record<string, string>>({});
  const asks = [['cleanliness', 'Cleanliness'], ...(visit.property.food === 'NONE' ? [] : [['food', 'Food']]), ['safety', 'Safety'], ['owner', 'Owner'], ['value', 'Value for money'], ['facilities', 'Facilities'], ['maintenance', 'Getting repairs done'], ['location', 'Location'], ['deposit', 'Getting the deposit back']];
  return (
    <form className="grid gap-5" noValidate onSubmit={onSubmit(({ text }) => run(async () => {
      const score = (k: string) => (stars[k] ? Number(stars[k]) : undefined);
      await api('PUT', `/visits/${visit.id}/review`, { cleanliness: score('cleanliness'), food: visit.property.food === 'NONE' ? null : score('food'), safety: score('safety'), owner: score('owner'), value: score('value'), facilities: score('facilities'), maintenance: score('maintenance'), location: score('location'), deposit: stars.deposit === 'none' ? null : score('deposit'), text });
      onDone();
    }))}>
      <p>1 is poor and 5 is excellent. Your first name and move-in date are shown with your review.</p>
      {asks.map(([k, label]) => <Choice key={k} label={label} name={k} value={stars[k]} onChange={(v) => setStars((s) => ({ ...s, [k]: v }))} options={{ 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', ...(k === 'deposit' && { none: 'Not settled yet' }) }} error={fields[k] && 'Choose a rating from 1 to 5.'} />)}
      <Area label="What is it like to live there?" name="text" error={fields.text} />
      {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
      <Button type="submit" disabled={busy}>Post review</Button>
    </form>
  );
}

function Item({ v, owner, reload }: { v: Visit; owner: boolean; reload: () => void }) {
  const { busy, error, run } = useAction();
  const [sheet, setSheet] = useState<'move' | 'leaving' | 'review' | null>(null);
  const [sure, setSure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const past = new Date(v.startsAt) <= new Date();
  const navigate = useNavigate();
  const write = () => run(async () => { const { id } = await api<{ id: string }>('POST', '/chats', { visitId: v.id }); navigate(`/messages/${id}`); });
  const act = (move: string) => run(async () => { await api('POST', `/visits/${v.id}/${move}`); setSure(false); }).then(reload);
  const leave = () => run(async () => { await api('PUT', `/visits/${v.id}/move-out`); setLeaving(false); }).then(reload);
  const done = () => { setSheet(null); reload(); };
  const m = v.moveIn;
  const [mine, theirs] = owner ? [m?.owner, m?.tenant] : [m?.tenant, m?.owner];
  const moved = mine && theirs;
  const open = v.status === 'REQUESTED' || v.status === 'CONFIRMED';
  const stale = v.status === 'REQUESTED' && past;
  return (
    <li className="rounded-3xl bg-white p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2"><h3>{dayTime(v.startsAt)}</h3><Tag tone={stale || m?.movedOutAt ? 'plain' : tone(v.status)}>{stale ? 'No answer in time' : m?.movedOutAt ? 'Moved out' : moved ? 'Moved in' : v.status === 'REQUESTED' && owner ? 'Needs your answer' : VISIT[v.status]}</Tag></div>
      <p className="mt-2"><strong>{owner ? v.property.name : <Link className="underline" to={`/home/${v.property.id}`}>{v.property.name}</Link>}</strong>{v.property.isDemo && <> <DemoTag /></>}<br />{roomName(v.roomType)}, {v.property.locality}, {v.property.city}</p>
      <p className="mt-2">{owner ? 'Tenant' : 'Owner'}: {v.with.name}{v.with.phone ? <>, <a className="font-semibold underline" href={`tel:+91${v.with.phone}`}>{v.with.phone}</a></> : v.status === 'REQUESTED' && !past && <span className="text-soft">. {owner ? 'You both see each other’s number once you confirm.' : 'You’ll see their number once they confirm.'}</span>}</p>
      {!owner && v.with.phone && <p className="mt-1">{v.property.address}, {v.property.locality}, {v.property.city}</p>}
      {v.notes && <p className="mt-2 text-soft">Note: {v.notes}</p>}
      {m && !moved && <Note className="mt-3">{mine ? `You confirmed a move-in on ${day(m.date)}. Waiting for the ${owner ? 'tenant' : 'owner'} to confirm.` : `The ${owner ? 'tenant' : 'owner'} says the move-in was on ${day(m.date)}. Is that right?`}</Note>}
      {moved && <Note tone={m!.movedOutAt ? 'plain' : 'good'} className="mt-3">Move-in on {day(m!.date)} confirmed by both sides.{m!.movedOutAt && ` Moved out on ${day(m!.movedOutAt)}, so the bed is free again.`}{m!.leavingOn && ` ${owner ? 'They are' : 'You are'} leaving on ${day(m!.leavingOn)}.`}</Note>}
      {error && <Note tone="bad" className="mt-3">{error}</Note>}
      <div className="mt-4 flex flex-wrap gap-3 empty:hidden">
        {owner && v.status === 'REQUESTED' && !past && <Button disabled={busy} onClick={() => act('confirm')}>Confirm visit</Button>}
        {owner && v.status === 'REQUESTED' && !past && <Button disabled={busy} look="line" onClick={() => act('decline')}>Decline</Button>}
        {open && !past && (!owner || v.status === 'CONFIRMED') && (sure
          ? <><Button look="warn" disabled={busy} onClick={() => act('cancel')}>Yes, cancel visit</Button><Button look="line" onClick={() => setSure(false)}>Keep it</Button></>
          : <Button look="line" onClick={() => setSure(true)}>Cancel visit</Button>)}
        {owner && v.status === 'CONFIRMED' && past && <Button disabled={busy} onClick={() => act('complete')}>They visited</Button>}
        {owner && v.status === 'CONFIRMED' && past && !m && <Button disabled={busy} look="line" onClick={() => act('no-show')}>They didn’t turn up</Button>}
        {(v.status === 'COMPLETED' || (v.status === 'CONFIRMED' && past)) && !mine && <Button look={m ? 'main' : 'line'} onClick={() => setSheet('move')}>{m ? 'Check and confirm move-in' : owner ? 'They moved in' : 'I moved in'}</Button>}
        {(open || v.status === 'COMPLETED') && <Button look="line" disabled={busy} onClick={write}>Message {v.with.name.split(' ')[0]}</Button>}
        {moved && !m!.movedOutAt && (leaving
          ? <><Button look="warn" disabled={busy} onClick={leave}>Yes, free the bed</Button><Button look="line" onClick={() => setLeaving(false)}>Not yet</Button></>
          : <><Button look="line" onClick={() => setSheet('leaving')}>{m!.leavingOn ? 'Change leaving date' : owner ? 'They’re leaving soon' : 'I’m leaving soon'}</Button><Button look="line" onClick={() => setLeaving(true)}>{owner ? 'They moved out' : 'I moved out'}</Button></>)}
        {moved && !owner && !m!.reviewed && <Button onClick={() => setSheet('review')}>Write a review</Button>}
      </div>
      <Sheet title="Confirm a move-in" open={sheet === 'move'} onClose={() => setSheet(null)}><MoveInForm visit={v} onDone={done} /></Sheet>
      <Sheet title="Say when the stay ends" open={sheet === 'leaving'} onClose={() => setSheet(null)}><LeavingForm visit={v} owner={owner} onDone={done} /></Sheet>
      <Sheet title="Review your stay" open={sheet === 'review'} onClose={() => setSheet(null)}><ReviewForm visit={v} onDone={done} /></Sheet>
    </li>
  );
}

export function Visits({ owner = false }: { owner?: boolean }) {
  const { data, error, reload } = useGet<Visit[]>('/visits', true);
  const { state } = useLocation();
  const title = owner ? 'Visit requests' : 'My visits';
  if (error) return <Page title={title}><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading what="Getting visits" />;
  const now = new Date();
  const soon = data.filter((v) => (v.status === 'REQUESTED' || v.status === 'CONFIRMED') && new Date(v.startsAt) > now).reverse();
  const rest = data.filter((v) => !soon.includes(v));
  return (
    <Page title={title}>
      {state?.asked && <Note tone="good" className="mb-6">Request sent to {state.asked}. We’ll email you when the owner answers.</Note>}
      {!data.length ? <Empty title="No visits yet">{owner ? <p>When a tenant asks to see one of your live homes, the request shows up here.</p> : <><p>Find a home you like and pick a time. Visits are free.</p><LinkButton to="/search">Find a home</LinkButton></>}</Empty> : (
        <div className="grid gap-10">
          {soon.length > 0 && <section><h2 className="mb-4">Coming up</h2><ul className="grid gap-4 lg:grid-cols-2">{soon.map((v) => <Item key={v.id} v={v} owner={owner} reload={reload} />)}</ul></section>}
          {rest.length > 0 && <section><h2 className="mb-4">Past and closed</h2><ul className="grid gap-4 lg:grid-cols-2">{rest.map((v) => <Item key={v.id} v={v} owner={owner} reload={reload} />)}</ul></section>}
        </div>
      )}
    </Page>
  );
}

export function Saved() {
  const [picked, setPicked] = useState<string[]>([]);
  const { data, error, reload } = useGet<{ cards: PgCard[]; hidden: number }>('/saved', true);
  if (error) return <Page title="Saved homes"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading />;
  return (
    <Page title="Saved homes">
      {data.hidden > 0 && <Note className="mb-6">{plural(data.hidden, 'saved home')} {data.hidden === 1 ? 'isn’t' : 'aren’t'} listed right now. {data.hidden === 1 ? 'It comes' : 'They come'} back here if we approve {data.hidden === 1 ? 'it' : 'them'} again.</Note>}
      <h2 className="sr-only">Your list</h2>
      {data.cards.length ? <>
        {data.cards.length > 1 && <fieldset className="mb-8 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Homes to compare</legend><p className="font-medium" aria-hidden="true">Pick 2 or 3 to compare side by side</p>
          <div className="my-2 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{data.cards.map((c) => <Check key={c.id} label={c.name} checked={picked.includes(c.id)} disabled={picked.length === 3 && !picked.includes(c.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />)}</div>
          {picked.length > 1 ? <LinkButton to={`/compare?ids=${picked.join(',')}`}>Compare {picked.length} homes</LinkButton> : <Button disabled>Compare</Button>}</fieldset>}
        <Cards pgs={data.cards} /></> : <Empty title="Nothing saved yet"><p>Save a home to compare it later.</p><LinkButton to="/search">Find a home</LinkButton></Empty>}
    </Page>
  );
}
