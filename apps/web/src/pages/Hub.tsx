import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { api, useGet } from '../lib/api';
import { CITIES } from '../lib/cities';
import { day, dayTime, plural, today } from '../lib/format';
import { layOut, nearest, STATES } from '../lib/places';
import { Report } from '../lib/Report';
import { Area, Button, Check, Choice, Empty, Failed, Field, LinkButton, Loading, Note, Page, Select, Tag, TextButton, useAction } from '../lib/ui';

type Who = 'WOMAN' | 'MAN' | 'OTHER';
type Tie = 'company' | 'college' | 'homeState';
type Mine = { id: string; on: boolean; person: Who; sameOnly: boolean; city: string; area: string; areaAt: string; workArea: string | null; company: string | null; college: string | null; homeState: string | null };
type Member = { id: string; name: string; city: string; area: string; areaAt: string; same: Tie[]; reasons: string[]; company: string | null; college: string | null; homeState: string | null; state: 'none' | 'asked' | 'asksMe' | 'friend' };
type Found = { city: string; areas: { area: string; people: number; friends: number }[]; live: { tie: Tie; name: string; areas: { area: string; count: number }[] }[]; people: Member[] };
type EventKind = 'MEETUP' | 'PARTY' | 'SPORT' | 'STUDY' | 'TRIP';
type HubEvent = {
  id: string; kind: EventKind; title: string; about: string; city: string; area: string; startsAt: string; spots: number; going: number; only: Who | null; host: string | null; state: 'ASKED' | 'YES' | 'NO' | null;
  place: string | null; guests: { id: string; name: string; status: 'ASKED' | 'YES'; person: string | null }[] | null;
};
const TIE: Record<Tie, string> = { company: 'Same company', college: 'Same college', homeState: 'Same home state' };
const EVENT: Record<EventKind, string> = { MEETUP: 'Meet-up', PARTY: 'Party', SPORT: 'Sport', STUDY: 'Study', TRIP: 'Trip' };
const ONLY: Record<Who, string> = { WOMAN: 'Women only', MAN: 'Men only', OTHER: 'Only people who chose the same as the host' };
const areas = (city: string) => CITIES[city]?.areas.map((a) => <option key={a}>{a}</option>);
const cities = Object.keys(CITIES).map((c) => <option key={c}>{c}</option>);

/** Asks the phone where it is and turns that into the name of an area, here on the phone. The position itself is never sent. */
function Locate({ onFound, label }: { onFound: (found: { city: string; area: string }) => void; label: string }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const find = () => {
    if (!navigator.geolocation) { setNote('This phone or browser can’t share a location. Choose your area instead.'); return; }
    setBusy(true); setNote('Finding your area…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const found = nearest(coords.latitude, coords.longitude);
      setBusy(false); setNote(found ? `You seem to be in ${found.area}, ${found.city}.` : 'You aren’t near an area we cover yet. Choose one instead.');
      if (found) onFound(found);
    }, () => { setBusy(false); setNote('Your phone didn’t share its location. Choose your area instead.'); }, { timeout: 15_000, maximumAge: 300_000 });
  };
  return <div className="grid justify-items-start gap-1.5"><Button look="line" disabled={busy} onClick={find}>{label}</Button><p role="status" className="text-soft">{note}</p></div>;
}

function Details({ mine, onDone, onCancel }: { mine: Mine | null; onDone: () => void; onCancel?: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [f, setF] = useState({
    adult: !!mine, share: !!mine, person: mine?.person ?? null, sameOnly: mine?.sameOnly ?? true, city: mine?.city ?? '', area: mine?.area ?? '', workArea: mine?.workArea ?? '',
    company: mine?.company ?? '', college: mine?.college ?? '', homeState: mine?.homeState ?? '',
  });
  const wrong = (key: 'adult' | 'share') => ({ 'aria-invalid': fields[key] ? true : undefined, 'aria-describedby': fields[key] && `${key}-error` });
  return (
    <form className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => { e.preventDefault(); void run(async () => { await api('PUT', '/hub/me', { ...f, workArea: f.workArea || null, homeState: f.homeState || null }); onDone(); }); }}>
      <Note>Only people in the hub can see you. They see your first name and the area you live in, never your address or exact position. They never see your phone number or email.</Note>
      <fieldset className="grid gap-4 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Where you live</legend>
        <p className="text-xl" aria-hidden="true">Where you live</p>
        <Locate label="Use my location" onFound={(found) => setF((old) => ({ ...old, ...found, workArea: old.city === found.city ? old.workArea : '' }))} />
        <p className="text-soft">Your phone will ask you first. It works out the area by itself, and only the area’s name comes to us.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="City" value={f.city} error={fields.city} onChange={(e) => setF({ ...f, city: e.target.value, area: '', workArea: '' })}><option value="">Choose one</option>{cities}</Select>
          <Select label="Area" value={f.area} error={fields.area} disabled={!f.city} onChange={(e) => setF({ ...f, area: e.target.value })}><option value="">{f.city ? 'Choose one' : 'Choose a city first'}</option>{areas(f.city)}</Select>
        </div>
      </fieldset>
      <fieldset className="grid gap-4 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Work, college and home state</legend>
        <p className="text-xl" aria-hidden="true">Work, college and home state</p>
        <p className="text-soft">Add your company or your college. We use these to find people like you. Others see each one only if they share their own. We don’t check them, so ask before you trust them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company" maxLength={80} value={f.company} error={fields.company} onChange={(e) => setF({ ...f, company: e.target.value })} />
          <Select label="Area you work in (optional)" value={f.workArea} error={fields.workArea} disabled={!f.city} onChange={(e) => setF({ ...f, workArea: e.target.value })}><option value="">{f.city ? 'Not said' : 'Choose a city first'}</option>{areas(f.city)}</Select>
          <Field label="College you go to or went to" maxLength={80} value={f.college} error={fields.college} onChange={(e) => setF({ ...f, college: e.target.value })} />
          <Select label="Home state (optional)" value={f.homeState} error={fields.homeState} onChange={(e) => setF({ ...f, homeState: e.target.value })}><option value="">Not said</option>{STATES.map((s) => <option key={s}>{s}</option>)}</Select>
        </div>
      </fieldset>
      <Choice label="I am a" name="person" options={[['WOMAN', 'Woman'], ['MAN', 'Man'], ['OTHER', 'Another gender']]} value={f.person} onChange={(person: Who) => setF({ ...f, person })} error={fields.person} />
      <Choice label="Show me to" name="sameOnly" options={[['yes', 'Only people who chose the same'], ['no', 'Everyone in the hub']]} value={f.sameOnly ? 'yes' : 'no'} onChange={(v) => setF({ ...f, sameOnly: v === 'yes' })} />
      <div>
        <Check label="I agree to show my first name, area, work, college and home state to people in the hub, as explained above" {...wrong('share')} checked={f.share} onChange={(e) => setF({ ...f, share: e.target.checked })} />{fields.share && <p id="share-error" className="font-semibold text-brick">{fields.share}</p>}
        <Check label="I’m 18 or older" {...wrong('adult')} checked={f.adult} onChange={(e) => setF({ ...f, adult: e.target.checked })} />{fields.adult && <p id="adult-error" className="font-semibold text-brick">{fields.adult}</p>}
      </div>
      {error && <Note tone="bad">{Object.keys(fields).length ? 'Some answers need fixing. They are marked in red.' : error}</Note>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{mine ? 'Save' : 'Join the hub'}</Button>{onCancel && <Button look="line" onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

/** Our own drawing of a city. No map company is used, so nobody else learns who looks where. */
function AreaMap({ found, home, only, onPick }: { found: Found; home?: string; only: string; onPick: (area: string) => void }) {
  const here = found.areas.some((a) => a.area === home) || !home ? found.areas : [...found.areas, { area: home, people: 0, friends: 0 }];
  const at = layOut(found.city, here.map((a) => a.area));
  return (
    <div>
      <ul aria-label={`Areas in ${found.city}`} className="relative h-[27rem] w-full overflow-hidden rounded-3xl bg-leaf md:h-[30rem]">
        {[...at].filter(([area]) => !here.some((a) => a.area === area)).map(([area, p]) => <li key={area} aria-hidden="true" className="absolute size-1.5 -translate-1/2 rounded-full bg-green/35" style={{ left: `${p.x}%`, top: `${p.y}%` }} />)}
        {here.map(({ area, people, friends }) => {
          const p = at.get(area)!, mine = area === home;
          return (
            <li key={area} className="absolute w-max -translate-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <button type="button" aria-pressed={only === area} disabled={!people} onClick={() => onPick(only === area ? '' : area)} className="group grid min-w-16 cursor-pointer justify-items-center disabled:cursor-default">
                <span className={`grid h-9 min-w-9 place-items-center rounded-full border-2 px-2 font-semibold group-aria-pressed:outline-3 group-aria-pressed:outline-offset-2 group-aria-pressed:outline-ink ${friends ? 'border-green bg-green text-white' : people ? 'border-ink bg-white' : 'border-ink bg-yellow'}`}>{people || 'You'}</span><span className="sr-only">{people ? `${people === 1 ? 'person' : 'people'} in` : 'live in'}</span>
                <span className="mt-0.5 max-w-24 rounded-lg bg-leaf px-1 text-center text-[15px] leading-tight">{area}{mine && people > 0 && ' (you)'}</span>{friends > 0 && <span className="sr-only">, {plural(friends, 'friend')}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-soft">Tap an area to see who lives there. Green means a friend is there. This shows areas only, and their places are rough.</p>
    </div>
  );
}

function PersonItem({ p, reload }: { p: Member; reload: () => void }) {
  const { busy, error, run } = useAction();
  const navigate = useNavigate();
  const [sure, setSure] = useState(false);
  const answer = (yes: boolean) => run(async () => {
    const { chatId } = await api<{ chatId: string | null }>('POST', `/hub/people/${p.id}/answer`, { yes });
    if (chatId) navigate(`/messages/${chatId}`); else reload();
  });
  const facts = [!p.same.includes('company') && p.company && `Company: ${p.company}`, !p.same.includes('college') && p.college && `College: ${p.college}`, !p.same.includes('homeState') && p.homeState && `Home state: ${p.homeState}`].filter(Boolean);
  return (
    <li className="flex flex-col rounded-3xl bg-white p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2"><h3>{p.name}</h3>{p.state !== 'none' && <Tag tone={p.state === 'asked' ? 'wait' : 'good'}>{{ asked: 'Waiting for an answer', asksMe: 'Wants to connect', friend: 'Friend' }[p.state]}</Tag>}</div>
      <p className="mt-1">Lives in {p.area}<br /><span className="text-soft">Said on {day(p.areaAt)}</span></p>
      {p.reasons.length > 0 && <ul className="mt-3">{p.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      {facts.length > 0 && <p className="mt-2 text-soft">{facts.join('. ')}</p>}
      {error && <Note tone="bad" className="mt-3">{error}</Note>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
        {sure ? <><p className="w-full">You won’t see each other again, here or in Roommates. This can’t be undone.</p><Button look="warn" disabled={busy} onClick={() => answer(false)}>Yes, never show {p.name}</Button><Button look="line" autoFocus onClick={() => setSure(false)}>Go back</Button></> : <>
          {p.state === 'friend' ? <LinkButton look="line" to="/messages">Messages</LinkButton> : p.state !== 'asked' && <Button disabled={busy} onClick={() => answer(true)}>{p.state === 'asksMe' ? 'Yes, connect' : `Connect with ${p.name}`}</Button>}
          <TextButton aria-label={`Don’t show again: ${p.name}`} onClick={() => setSure(true)}>Don’t show again</TextButton>
          <Report kind="PERSON" id={p.id} label={`Report ${p.name}`} title={`Report ${p.name}`} />
        </>}
      </div>
    </li>
  );
}

function People({ mine, reloadMe }: { mine: Mine; reloadMe: () => void }) {
  const [city, setCity] = useState(mine.city);
  const [area, setArea] = useState('');
  const [tie, setTie] = useState<Tie | 'friend' | ''>('');
  const { data, error, reload } = useGet<Found>(`/hub/people?${new URLSearchParams({ city })}`, true);
  const act = useAction();
  const move = (to: { city: string; area: string }) => act.run(async () => { await api('PUT', '/hub/me/area', to); setCity(to.city); setArea(''); reloadMe(); });
  const ties = (Object.keys(TIE) as Tie[]).filter((k) => mine[k]);
  const shown = data?.people.filter((p) => (!area || p.area === area) && (!tie || (tie === 'friend' ? p.state === 'friend' : p.same.includes(tie)))) ?? [];
  return (
    <>
      <div className="mb-6 grid items-start gap-x-8 gap-y-4 sm:grid-cols-2">
        <Select label="City" value={city} onChange={(e) => { setCity(e.target.value); setArea(''); }}>{cities}</Select>
        <div><p className="mb-1.5">You live in {mine.area}, {mine.city}.</p><Locate label="Update from my location" onFound={(found) => void move(found)} />{act.error && <Note tone="bad" className="mt-2">{act.error}</Note>}</div>
      </div>
      {error ? <Failed error={error} retry={reload} /> : !data || data.city !== city ? <Loading inPage what="Finding people" /> : <div className="grid gap-10 lg:grid-cols-2">
        <section><h2 className="mb-4">Who lives where</h2><AreaMap found={data} home={city === mine.city ? mine.area : undefined} only={area} onPick={setArea} />
          {data.live.length > 0 && <div className="mt-6 grid gap-4"><h3>Where people like you live</h3>{data.live.map((g) => (
            <div key={g.tie}><p className="font-medium">{g.tie === 'homeState' ? `From ${g.name}` : g.name}</p>
              <ul>{g.areas.map((a) => <li key={a.area} className="flex flex-wrap items-center gap-x-3">{a.area}, {plural(a.count, 'person', 'people')}<Link className="flex min-h-11 items-center text-green underline underline-offset-4" to={`/search?${new URLSearchParams({ city, locality: a.area })}`}>Homes in {a.area}</Link></li>)}</ul></div>
          ))}</div>}
        </section>
        <section><h2 className="mb-4">{area ? `People in ${area}` : 'People you may know'}</h2>
          <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-2"><Choice label="Show" name="tie" options={[['', 'Everyone'], ['friend', 'Friends'], ...ties.map((k): [Tie, string] => [k, TIE[k]])]} value={tie} onChange={(v: Tie | 'friend' | '') => setTie(v)} />{area && <TextButton onClick={() => setArea('')}>Show all areas</TextButton>}</div>
          {shown.length ? <ul className="grid gap-4">{shown.map((p) => <PersonItem key={p.id} p={p} reload={reload} />)}</ul>
            : <Empty title="Nobody here yet">We show people who share your company, college or home state. New people show up by themselves.</Empty>}
        </section>
      </div>}
    </>
  );
}

function NewEvent({ mine, onDone, onCancel }: { mine: Mine; onDone: () => void; onCancel: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [f, setF] = useState({ kind: null as EventKind | null, title: '', about: '', city: mine.city, area: mine.area, place: '', date: '', time: '', spots: '', sameOnly: false });
  const send = () => run(async () => {
    const { date, time, spots, ...rest } = f;
    await api('POST', '/hub/events', { ...rest, startsAt: date && time ? `${date}T${time}:00+05:30` : '', spots: /^\d+$/.test(spots) ? Number(spots) : null });
    onDone();
  });
  return (
    <form aria-label="New event" className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <h2>Host an event</h2>
      <Choice label="What kind?" name="kind" options={EVENT} value={f.kind} onChange={(kind: EventKind) => setF({ ...f, kind })} error={fields.kind} />
      <Field label="Title" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={fields.title} />
      <Area label="What will happen?" rows={3} maxLength={600} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} error={fields.about} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Day" type="date" min={today()} max={today(60)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} error={fields.startsAt} />
        <Field label="Time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />
        <Select label="City" value={f.city} error={fields.city} onChange={(e) => setF({ ...f, city: e.target.value, area: '' })}>{cities}</Select>
        <Select label="Area" value={f.area} error={fields.area} onChange={(e) => setF({ ...f, area: e.target.value })}><option value="">Choose one</option>{areas(f.city)}</Select>
      </div>
      <Field label="Exact place" hint="Only the guests you say yes to will see this. A public place is safest for a first meeting." maxLength={200} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} error={fields.place} />
      <Field label="How many people can come?" inputMode="numeric" value={f.spots} onChange={(e) => setF({ ...f, spots: e.target.value })} error={fields.spots} />
      <Choice label="Who can see it?" name="eventFor" options={[['no', 'Everyone who can see me'], ['yes', ONLY[mine.person].replace('as the host', 'as me')]]} value={f.sameOnly ? 'yes' : 'no'} onChange={(v) => setF({ ...f, sameOnly: v === 'yes' })} />
      {error && <Note tone="bad">{Object.keys(fields).length ? 'Some answers need fixing. They are marked in red.' : error}</Note>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>Post event</Button><Button look="line" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}

function EventItem({ e, reload }: { e: HubEvent; reload: () => void }) {
  const act = useAction();
  const [sure, setSure] = useState(false);
  const send = (method: string, path: string, body?: unknown) => act.run(async () => { await api(method, path, body); setSure(false); reload(); });
  const full = e.going >= e.spots;
  return (
    <li className="flex flex-col rounded-3xl bg-white p-4 md:p-6">
      <div className="mb-2 flex flex-wrap gap-2"><Tag>{EVENT[e.kind]}</Tag>{e.only && <Tag>{ONLY[e.only]}</Tag>}{!e.host && <Tag tone="good">Your event</Tag>}{e.state && <Tag tone={e.state === 'YES' ? 'good' : 'wait'}>{{ YES: 'You’re going', ASKED: 'Waiting for the host', NO: 'The host said no' }[e.state]}</Tag>}</div>
      <h3>{e.title}</h3>
      <p className="mt-1">{dayTime(e.startsAt)}<br />{e.area}, {e.city}<br />{e.host && `Hosted by ${e.host}. `}{e.going} of {plural(e.spots, 'place')} taken</p>
      <p className="mt-3 whitespace-pre-line">{e.about}</p>
      {e.place ? <Note tone="good" className="mt-3">Exact place: {e.place}</Note> : e.state !== 'NO' && <p className="mt-3 text-soft">You see the exact place once the host says yes.</p>}
      {e.guests && (e.guests.length ? <ul aria-label="Guests" className="mt-3">{e.guests.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2"><span className="mr-auto">{g.name}{g.status === 'YES' ? ', going' : ' asks to come'}</span>
          {g.status === 'ASKED' && <Button aria-label={`Say yes to ${g.name}`} disabled={act.busy || full} onClick={() => send('POST', `/hub/guests/${g.id}/answer`, { yes: true })}>Yes</Button>}
          <TextButton aria-label={g.status === 'YES' ? `Take back ${g.name}’s place` : `Say no to ${g.name}`} disabled={act.busy} onClick={() => send('POST', `/hub/guests/${g.id}/answer`, { yes: false })}>{g.status === 'YES' ? 'Take back' : 'No'}</TextButton>
          {g.person && <Report kind="PERSON" id={g.person} label={`Report ${g.name}`} title={`Report ${g.name}`} />}</li>
      ))}</ul> : <p className="mt-3 text-soft">Nobody has asked to come yet.</p>)}
      {act.error && <Note tone="bad" className="mt-3">{act.error}</Note>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
        {!e.host ? (sure ? <><Button look="warn" disabled={act.busy} onClick={() => send('DELETE', `/hub/events/${e.id}`)}>Yes, cancel it</Button><Button look="line" autoFocus onClick={() => setSure(false)}>Keep it</Button></> : <Button look="warn" onClick={() => setSure(true)}>Cancel event</Button>) : <>
          {!e.state && (full ? <p>All places are taken.</p> : <Button aria-label={`Ask to come to ${e.title}`} disabled={act.busy} onClick={() => send('POST', `/hub/events/${e.id}/ask`)}>Ask to come</Button>)}
          {(e.state === 'ASKED' || e.state === 'YES') && <Button look="line" disabled={act.busy} onClick={() => send('DELETE', `/hub/events/${e.id}/ask`)}>I can’t come</Button>}
          <Report kind="EVENT" id={e.id} label="Report event" title={`Report ${e.title}`} extra="We will see the event and who hosts it." />
        </>}
      </div>
    </li>
  );
}

function Events({ mine }: { mine: Mine }) {
  const [city, setCity] = useState(mine.city);
  const [making, setMaking] = useState(false);
  const { data, error, reload } = useGet<HubEvent[]>(`/hub/events?${new URLSearchParams({ city })}`, true);
  if (making) return <NewEvent mine={mine} onDone={() => { setMaking(false); reload(); }} onCancel={() => setMaking(false)} />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div className="w-full sm:w-72"><Select label="City" value={city} onChange={(e) => setCity(e.target.value)}>{cities}</Select></div><Button onClick={() => setMaking(true)}>Host an event</Button></div>
      <Note className="mb-6">Meet in a public place first, tell a friend where you’re going, and don’t pay anyone in advance. We don’t check hosts or guests.</Note>
      <h2 className="mb-4">Coming up</h2>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading inPage what="Finding events" /> : data.length ? <ul className="grid gap-4 lg:grid-cols-2">{data.map((e) => <EventItem key={e.id} e={e} reload={reload} />)}</ul>
        : <Empty title="No events yet">Be the first to host one. It can be as small as a cup of tea.</Empty>}
    </>
  );
}

const Tabs = () => (
  <nav aria-label="The hub" className="mb-8 flex gap-6 border-b border-line">{[['/hub', 'People'], ['/hub/events', 'Events']].map(([to, label]) => <NavLink key={to} to={to} end className="flex min-h-11 items-center border-b-2 border-transparent text-xl aria-[current=page]:border-ink">{label}</NavLink>)}</nav>
);

export function Hub({ events }: { events?: boolean }) {
  const { data, error, reload } = useGet<{ me: Mine | null }>('/hub/me');
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const act = useAction();
  const form = data && (!data.me || editing);
  const shown = useRef(form);
  // The form and the list are different screens at one address, so each starts from its top.
  useEffect(() => {
    if (shown.current !== undefined && form !== undefined && form !== shown.current) { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }
    shown.current = form;
  }, [form]);
  const page = (body: ReactNode, title = 'The hub', action?: ReactNode) => <Page title={title} action={action}>{body}</Page>;
  if (error) return page(<Failed error={error} retry={reload} />);
  if (!data) return page(<Loading inPage />);
  const { me } = data;
  if (!me || editing) return page(<>
    {!me && <p className="mb-6 max-w-2xl text-xl">See which areas people from your company, college or home state live in. Make friends, and host or join events. It works only if you share your own area and details, and you can stop at any time.</p>}
    <Details key={me?.id ?? 'new'} mine={me} onDone={() => { setEditing(false); reload(); }} onCancel={me ? () => setEditing(false) : undefined} />
  </>, me ? 'Your hub details' : 'Join the hub');
  const change = (method: string, path: string, body?: unknown) => act.run(() => api(method, path, body)).then((done) => { setSure(false); if (done) reload(); });
  return page(<>
    {me.on ? <><Tabs />{events ? <Events mine={me} /> : <People key={me.city} mine={me} reloadMe={reload} />}</> : <Empty title="You’re hidden"><p>Nobody can see you, and you can’t see others or events.</p><Button disabled={act.busy} onClick={() => change('PUT', '/hub/me/on', { on: true })}>Show me again</Button></Empty>}
    <section className="mt-12 grid gap-4 border-t border-line pt-8"><h2>Your choices</h2>
      {act.error && <Note tone="bad">{act.error}</Note>}
      <div className="flex flex-wrap gap-3">
        {me.on && <Button look="line" disabled={act.busy} onClick={() => change('PUT', '/hub/me/on', { on: false })}>Hide me for now</Button>}
        {sure ? <><Button look="warn" disabled={act.busy} onClick={() => change('DELETE', '/hub/me')}>Yes, leave and delete</Button><Button look="line" autoFocus onClick={() => setSure(false)}>Stay</Button></> : <Button look="warn" onClick={() => setSure(true)}>Leave the hub</Button>}
      </div>
      <p className="text-soft">Leaving deletes your area and details, ends your friendships here and cancels your events. Conversations stay in Messages.</p>
    </section>
  </>, 'The hub', <Button look="line" onClick={() => setEditing(true)}>Edit my details</Button>);
}
