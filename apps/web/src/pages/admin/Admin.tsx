import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, useGet } from '../../lib/api';
import { day, dayTime, FOOD, GENDER, LICENCE, photoUrl, plural, roomName, rupees, STATUS, today, toPaise } from '../../lib/format';
import { photoNote } from '../../lib/pg';
import type { LicenceType, OwnerPg, PgStatus, Role } from '../../lib/types';
import { Area, Button, Check, DemoTag, Empty, Failed, Field, Loading, Note, onSubmit, Page, Sheet, Tag, useAction } from '../../lib/ui';
import { statusTone } from '../owner/MyPgs';
import { OpenDocument } from '../owner/EditPg';

type Row = { id: string; name: string; city: string; locality: string; status: PgStatus; isDemo: boolean; submittedAt: string | null; owner: { name: string }; licences: { type: LicenceType; expiresOn: string }[] };
export function Queue() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? 'SUBMITTED') as PgStatus;
  const { data, error, reload } = useGet<Row[]>(`/admin/properties?status=${encodeURIComponent(status)}`);
  return (
    <Page title="Homes to review">
      <nav aria-label="Status" className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4">{(['SUBMITTED', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const).map((s) => (
        <button key={s} type="button" aria-pressed={s === status} onClick={() => setParams({ status: s })} className="min-h-12 border-b-4 border-transparent px-3 font-medium whitespace-nowrap aria-pressed:border-green aria-pressed:font-bold">{s === 'SUBMITTED' ? 'Waiting' : STATUS[s]}</button>))}</nav>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title={status === 'SUBMITTED' ? 'Nothing is waiting' : 'None here'}>{status === 'SUBMITTED' && 'When an owner sends a home, it shows up here, oldest first.'}</Empty> : (
        <ul className="grid gap-3">{data.map((p) => {
          const trade = p.licences.find((l) => l.type === 'TRADE');
          return <li key={p.id} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-3xl bg-white p-4 hover:bg-stone">
            <div><h2 className="text-xl"><Link className="after:absolute after:inset-0" to={`/admin/home/${p.id}`}>{p.name}</Link> {p.isDemo && <DemoTag />}</h2><p>{p.locality}, {p.city}. {p.owner.name}.{p.submittedAt && ` Sent ${day(p.submittedAt)}.`}</p></div>
            {trade && trade.expiresOn.slice(0, 10) < today() && <Tag tone="bad">Trade licence expired, hidden</Tag>}</li>;
        })}</ul>
      )}
    </Page>
  );
}

type LogEntry = { id: string; action: string; entity: string; entityId: string; detail: string; createdAt: string; actor: { name: string } };
const ACTION: Record<string, string> = { DELETED_ACCOUNT: 'deleted', APPROVED: 'approved', REJECTED: 'rejected', SUSPENDED: 'suspended', RESTORED: 'restored', CHECKED_LICENCE: 'checked a licence on', OPENED_LICENCE: 'opened a licence on', SET_FEE: 'set the fee on', HID_REVIEW: 'hid', SHOWED_REVIEW: 'showed', CLOSED_REPORT: 'closed', REMOVED_EVENT: 'removed' };
const THING: Record<string, string> = { Account: 'their own account', Property: 'a home', User: 'a user', MoveIn: 'a move-in', Review: 'a review', Report: 'a report', HubEvent: 'an event' };
const LogList = ({ log }: { log: LogEntry[] }) => <ul>{log.map((l) => <li key={l.id} className="border-b border-line py-2.5"><span className="text-soft">{dayTime(l.createdAt)}</span><br />{l.actor.name} {ACTION[l.action] ?? l.action} {l.entity === 'Property' ? <Link className="underline" to={`/admin/home/${l.entityId}`}>a home</Link> : THING[l.entity]}{l.detail && `: ${LICENCE[l.detail as LicenceType] ?? l.detail}`}</li>)}</ul>;

const CHECKS: [string, string][] = [['name', 'The name matches this home or its owner'], ['address', 'The address matches the listing'], ['number', 'The licence number matches what the owner typed'], ['expiry', 'The expiry date matches and hasn’t passed'], ['readable', 'The document is complete and easy to read']];
type AdminPg = Omit<OwnerPg, 'licences'> & { revision: number; required: LicenceType[]; log: LogEntry[]; owner: { name: string; email: string; phone: string; suspended: boolean }; licences: (OwnerPg['licences'][number] & { checkedBy: { name: string } | null })[] };

export function ReviewPg() {
  const { id } = useParams();
  const { data: p, error, reload } = useGet<AdminPg>(`/admin/properties/${id}`);
  if (error) return <Page title="Review a home"><Failed error={error} retry={reload} /></Page>;
  if (!p) return <Loading />;
  // A new revision starts with an empty checklist.
  return <ReviewOne key={`${p.id}${p.revision}${p.status}`} p={p} reload={reload} />;
}

function ReviewOne({ p, reload }: { p: AdminPg; reload: () => void }) {
  const [ticks, setTicks] = useState<Record<string, string[]>>({});
  const [sheet, setSheet] = useState<'reject' | 'suspend' | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const { busy, error, fields, run } = useAction();
  const waiting = p.status === 'SUBMITTED';
  const full = (lid: string) => ticks[lid]?.length === CHECKS.length;
  const ready = p.required.every((t) => { const l = p.licences.find((x) => x.type === t); return l && (l.checkStatus === 'PASSED' || full(l.id)); });
  const send = (path: string, body?: unknown) => run(async () => { await api('POST', `/admin/properties/${p.id}/${path}`, body); setSheet(null); }).then((ok) => { if (ok) reload(); });
  return (
    <Page title={p.name} action={<span className="flex items-center gap-2">{p.isDemo && <DemoTag />}<Tag tone={statusTone(p.status)}>{waiting ? 'Waiting for you' : STATUS[p.status]}</Tag></span>}>
      {p.rejectionReason && <Note tone="bad" className="mb-6">{p.rejectionReason}</Note>}
      {waiting && p.missing.length > 0 && <Note tone="bad" className="mb-6">Not complete: {p.missing.join('. ')}.</Note>}
      <div className="grid gap-10 lg:grid-cols-2">
        <section className="grid content-start gap-4"><h2>Listing</h2>
          <p><strong>{p.address}, {p.locality}, {p.city} {p.pinCode}</strong><br />{p.genderType && GENDER[p.genderType]}. {p.food && FOOD[p.food]}. {plural(p.noticeDays, 'day')} notice.</p>
          <p>Owner: {p.owner.name}, {p.owner.phone}, {p.owner.email}{p.owner.suspended && <strong className="text-brick"> (suspended)</strong>}</p>
          <ul className="grid grid-cols-2 gap-3">{p.photos.map((x, i) => <li key={x.file}><a href={photoUrl(x.file, 'large')} target="_blank" rel="noreferrer"><img src={photoUrl(x.file, 'small')} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full rounded-2xl bg-stone object-cover" /></a><p className="text-[15px] text-soft">{photoNote(x)}</p></li>)}</ul>
          <ul>{p.rooms.map((r) => <li key={r.id} className="border-b border-line py-2"><strong>{roomName(r)}: {rupees(r.allInPaise)} all-in</strong><br />Rent {rupees(r.rentPaise)}, deposit {rupees(r.depositPaise)}, {r.availableBeds} of {r.totalBeds} beds free</li>)}</ul>
          <ul>{p.charges.map((c, i) => <li key={i}>{c.name}: {rupees(c.amountPaise)} {c.frequency === 'MONTHLY' ? 'a month' : 'once'}, {c.compulsory ? 'compulsory' : 'optional'}</li>)}</ul>
          <p className="whitespace-pre-line">{p.description}</p>
        </section>
        <section className="grid content-start gap-4"><h2>Licences</h2>
          {!p.licences.length && <p>No documents uploaded.</p>}
          {p.licences.map((l) => {
            const passed = l.checkStatus === 'PASSED';
            return <div key={l.id} className="rounded-3xl bg-white p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2"><h3>{LICENCE[l.type]}</h3>{!p.required.includes(l.type) && <span className="text-soft">Optional</span>}</div>
              <p>Number {l.number}. {l.expiresOn.slice(0, 10) < today() ? <strong className="text-brick">Expired {day(l.expiresOn)}</strong> : `Expires ${day(l.expiresOn)}`}</p>
              <OpenDocument id={l.id} />
              {passed ? <Note tone="good">Checked {day(l.checkedAt!)} by {l.checkedBy?.name}</Note> : l.checkStatus === 'FAILED' ? <Note tone="bad">Not accepted {day(l.checkedAt!)}</Note> : null}
              {waiting && !passed && <fieldset className="mt-2"><legend className="font-semibold">Tick each one after you check it</legend>{CHECKS.map(([k, label]) => <Check key={k} label={label} checked={ticks[l.id]?.includes(k) ?? false} onChange={(e) => setTicks((t) => ({ ...t, [l.id]: e.target.checked ? [...(t[l.id] ?? []), k] : t[l.id].filter((x) => x !== k) }))} />)}</fieldset>}
            </div>;
          })}
          {error && !sheet && <Note tone="bad">{error} <button className="underline" onClick={reload}>Refresh</button></Note>}
          <div className="flex flex-wrap gap-3">
            {waiting && <Button disabled={busy || !ready || p.missing.length > 0} onClick={() => send('approve', { revision: p.revision, checks: p.licences.filter((l) => l.checkStatus !== 'PASSED' && full(l.id)).map((l) => ({ licenceId: l.id, checklist: ticks[l.id] })) })}>Approve and put live</Button>}
            {waiting && <Button look="warn" onClick={() => setSheet('reject')}>Reject</Button>}
            {p.status === 'APPROVED' && <Button look="warn" onClick={() => setSheet('suspend')}>Suspend this home</Button>}
            {p.status === 'SUSPENDED' && <Button disabled={busy} onClick={() => send('restore')}>Put back in the queue</Button>}
          </div>
          {waiting && !ready && <p className="text-soft">Finish the checklist for every required licence to approve.</p>}
          <h2 className="mt-6">History</h2>{p.log.length ? <LogList log={p.log} /> : <p className="text-soft">Nothing yet.</p>}
        </section>
      </div>
      <Sheet title={sheet === 'reject' ? 'Reject this home' : 'Suspend this home'} open={sheet !== null} onClose={() => setSheet(null)}>
        <form className="grid gap-5" noValidate onSubmit={onSubmit(({ reason }) => (sheet === 'reject' ? send('reject', { revision: p.revision, reason, failedLicenceIds: failed }) : send('suspend', { reason })))}>
          {sheet === 'suspend' && <p>It comes off the site now and its upcoming visits are cancelled.</p>}
          <Area label="Reason" name="reason" hint="The owner reads this, so say exactly what to fix." error={fields.reason} />
          {sheet === 'reject' && p.licences.length > 0 && <fieldset><legend className="font-semibold">Which documents did you not accept?</legend>{p.licences.map((l) => <Check key={l.id} label={LICENCE[l.type]} checked={failed.includes(l.id)} onChange={(e) => setFailed(e.target.checked ? [...failed, l.id] : failed.filter((x) => x !== l.id))} />)}</fieldset>}
          {error && !fields.reason && <Note tone="bad">{error}</Note>}
          <Button type="submit" look="warn" disabled={busy}>{sheet === 'reject' ? 'Reject and tell the owner' : 'Suspend home'}</Button>
        </form>
      </Sheet>
    </Page>
  );
}

type AdminUser = { id: string; name: string; email: string; phone: string; role: Role; suspended: boolean; createdAt: string; leftAt?: string };
export function Users() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const { data, error, reload } = useGet<AdminUser[]>(`/admin/users?${new URLSearchParams({ q })}`);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const act = useAction();
  const change = (u: AdminUser, path: string, body?: unknown) => act.run(async () => { await api('POST', `/admin/users/${u.id}/${path}`, body); setTarget(null); }).then((ok) => { if (ok) reload(); });
  return (
    <Page title="Users">
      <form role="search" className="mb-6 flex max-w-xl items-end gap-3 [&>div]:flex-1" onSubmit={onSubmit((v) => setParams(v.q ? { q: v.q } : {}))}><Field label="Name, email or mobile number" name="q" type="search" defaultValue={q} /><Button type="submit">Search</Button></form>
      {act.error && !target && <Note tone="bad" className="mb-4">{act.error}</Note>}
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title="Nobody matches that">Try part of a name or email.</Empty> : (
        <ul>{data.map((u) => <li key={u.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3.5">
          <p className="min-w-0 break-words"><strong>{u.name}</strong> {u.suspended && !u.leftAt && <Tag tone="bad">Suspended</Tag>}<br />{{ TENANT: 'Tenant', OWNER: 'Owner', ADMIN: 'Admin' }[u.role]}. {u.email}. {u.phone}{u.leftAt && <><br /><span className="text-soft">Deleted their account on {dayTime(u.leftAt)}. Only admins can see this.</span></>}</p>
          {u.role !== 'ADMIN' && !u.leftAt && (u.suspended ? <Button look="line" disabled={act.busy} onClick={() => change(u, 'restore')}>Restore</Button> : <Button look="warn" onClick={() => setTarget(u)}>Suspend</Button>)}</li>)}</ul>
      )}
      <Sheet title={`Suspend ${target?.name ?? ''}`} open={target !== null} onClose={() => setTarget(null)}>
        <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => target && change(target, 'suspend', v))}>
          <p>They are logged out now, their upcoming visits are cancelled, and any homes they own come off the site.</p>
          <Field label="Reason, for the log" name="reason" error={act.fields.reason} />{act.error && !act.fields.reason && <Note tone="bad">{act.error}</Note>}
          <Button type="submit" look="warn" disabled={act.busy}>Suspend</Button>
        </form>
      </Sheet>
    </Page>
  );
}

type Counts = { approvedPgs: number; visitsRequested: number; visitsConfirmed: number; visitsCompleted: number; moveIns: number; feesDuePaise: number; feesPaidPaise: number; feeNotSet: number };
export function Numbers() {
  const { data, error, reload } = useGet<{ real: Counts; demo: Counts }>('/admin/numbers');
  if (error) return <Page title="Pilot numbers"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading />;
  const rows: [string, (c: Counts) => string][] = [
    ['Homes live now', (c) => String(c.approvedPgs)], ['Visits requested', (c) => String(c.visitsRequested)], ['Visits confirmed', (c) => String(c.visitsConfirmed)], ['Visits completed', (c) => String(c.visitsCompleted)],
    ['Move-ins', (c) => String(c.moveIns)], ['Success fees due', (c) => rupees(c.feesDuePaise)], ['Success fees paid', (c) => rupees(c.feesPaidPaise)],
  ];
  return (
    <Page title="Pilot numbers">
      {data.real.feeNotSet > 0 && <Note className="mb-6">{plural(data.real.feeNotSet, 'move-in')} {data.real.feeNotSet === 1 ? 'has' : 'have'} no fee entered yet. <Link className="font-semibold underline" to="/admin/move-ins">Enter fees</Link></Note>}
      <table className="w-full max-w-2xl text-left"><thead><tr className="border-b-2 border-ink"><th className="py-2 pr-3">So far</th><th className="py-2 pr-3 text-right">Real</th><th className="py-2 text-right font-normal text-soft">Demo data</th></tr></thead>
        <tbody>{rows.map(([label, get]) => <tr key={label} className="border-b border-line"><th className="py-3 pr-3 font-medium">{label}</th><td className="py-3 pr-3 text-right text-3xl leading-none font-normal">{get(data.real)}</td><td className="py-3 text-right text-soft">{get(data.demo)}</td></tr>)}</tbody></table>
    </Page>
  );
}

type AdminMoveIn = { id: string; date: string; successFeePaise: number | null; feePaid: boolean; roomType: { sharing: number; ac: boolean }; visit: { tenant: { name: string }; property: { name: string; isDemo: boolean; owner: { name: string } } } };
function FeeRow({ m, reload }: { m: AdminMoveIn; reload: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [fee, setFee] = useState(m.successFeePaise === null ? '' : String(m.successFeePaise / 100));
  const [paid, setPaid] = useState(m.feePaid);
  const [saved, setSaved] = useState(false);
  return (
    <li className="grid gap-4 rounded-3xl bg-white p-4 md:grid-cols-2 md:p-6">
      <div><h2 className="text-xl">{m.visit.property.name} {m.visit.property.isDemo && <DemoTag />}</h2><p>{m.visit.tenant.name} moved in {day(m.date)}<br />{roomName(m.roomType)}. Owner {m.visit.property.owner.name}</p></div>
      <form className="grid gap-3" noValidate onChange={() => setSaved(false)} onSubmit={(e) => { e.preventDefault(); const p = toPaise(fee); void run(async () => { await api('PUT', `/admin/move-ins/${m.id}/fee`, { successFeePaise: !fee.trim() ? null : Number.isNaN(p) ? -1 : p, feePaid: paid }); setSaved(true); reload(); }); }}>
        <Field label="Success fee (₹)" inputMode="decimal" hint="Collected outside RentTent. Leave empty until it’s agreed." value={fee} onChange={(e) => setFee(e.target.value)} error={fields.successFeePaise} />
        <Check label="The owner has paid it" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        {error && !fields.successFeePaise && <Note tone="bad">{error}</Note>}
        <div className="flex items-center gap-4"><Button type="submit" look="line" disabled={busy}>Save fee</Button><span role="status">{saved && 'Saved'}</span></div>
      </form>
    </li>
  );
}
export function MoveIns() {
  const { data, error, reload } = useGet<AdminMoveIn[]>('/admin/move-ins');
  return <Page title="Move-ins">{error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length ? <ul className="grid gap-4">{data.map((m) => <FeeRow key={m.id} m={m} reload={reload} />)}</ul> : <Empty title="No confirmed move-ins yet">A move-in appears here once the tenant and the owner have both confirmed it.</Empty>}</Page>;
}

type AdminReview = { id: string; text: string; status: 'PUBLISHED' | 'HIDDEN'; createdAt: string; moveIn: { visit: { tenant: { name: string }; property: { name: string; isDemo: boolean } } } };
export function Reviews() {
  const { data, error, reload } = useGet<AdminReview[]>('/admin/reviews');
  const act = useAction();
  return <Page title="Reviews">{act.error && <Note tone="bad" className="mb-4">{act.error}</Note>}
    {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length ? <ul className="grid gap-4">{data.map((r) => <li key={r.id} className="rounded-3xl bg-white p-4 md:p-6">
      <p><strong>{r.moveIn.visit.property.name}</strong> {r.moveIn.visit.property.isDemo && <DemoTag />} {r.status === 'HIDDEN' && <Tag tone="bad">Hidden</Tag>}<br />{r.moveIn.visit.tenant.name}, {day(r.createdAt)}</p><p className="my-3 max-w-prose whitespace-pre-line">{r.text}</p>
      <Button look={r.status === 'HIDDEN' ? 'line' : 'warn'} disabled={act.busy} onClick={() => act.run(async () => { await api('PUT', `/admin/reviews/${r.id}`, { status: r.status === 'HIDDEN' ? 'PUBLISHED' : 'HIDDEN' }); reload(); })}>{r.status === 'HIDDEN' ? 'Show again' : 'Hide review'}</Button></li>)}</ul>
      : <Empty title="No reviews yet">Tenants can write one after a confirmed move-in.</Empty>}</Page>;
}

type AdminReport = {
  id: string; kind: 'HOME' | 'REVIEW' | 'CHAT' | 'PERSON' | 'EVENT'; event?: { id: string; title: string; about: string; place: string; area: string; city: string; startsAt: string; cancelledAt: string | null; host: { name: string; email: string } } | null; person?: { about: string; user: { name: string; email: string } } | null; messages?: { id: string; text: string; createdAt: string; sender: { name: string } }[]; reason: string; createdAt: string; by: { name: string; role: Role };
  home?: { id: string; name: string } | null; review?: { id: string; text: string; status: 'PUBLISHED' | 'HIDDEN'; moveIn: { visit: { property: { id: string; name: string } } } } | null;
};
function ReportItem({ r, reload }: { r: AdminReport; reload: () => void }) {
  const act = useAction();
  const home = r.home ?? r.review?.moveIn.visit.property;
  return (
    <li className="rounded-3xl bg-white p-4 md:p-6">
      <h2 className="text-xl">{{ HOME: 'A home', REVIEW: 'A review', CHAT: 'A conversation', PERSON: 'A person', EVENT: 'An event' }[r.kind]}{home && <>: <Link className="underline" to={`/admin/home/${home.id}`}>{home.name}</Link></>}</h2>
      <p className="text-soft">Reported by {r.by.name} ({r.by.role.toLowerCase()}), {dayTime(r.createdAt)}</p>
      <p className="my-3 max-w-prose whitespace-pre-line">{r.reason}</p>
      {r.review && <Note className="mb-3">The review says: {r.review.text}</Note>}
      {r.person && <Note className="mb-3"><Link className="font-semibold underline" to={`/admin/users?${new URLSearchParams({ q: r.person.user.email })}`}>{r.person.user.name}</Link>{r.person.about && ` wrote: ${r.person.about}`}</Note>}
      {r.event && <Note className="mb-3"><strong>{r.event.title}</strong>, {dayTime(r.event.startsAt)}. {r.event.cancelledAt && 'Cancelled. '}Hosted by <Link className="font-semibold underline" to={`/admin/users?${new URLSearchParams({ q: r.event.host.email })}`}>{r.event.host.name}</Link><br />{r.event.about}<br />{r.event.place}, {r.event.area}, {r.event.city}</Note>}
      {r.messages && <ul className="mb-3 grid gap-2 rounded-2xl bg-stone px-4 py-3">{r.messages.map((m) => <li key={m.id}><strong>{m.sender.name}</strong>, {dayTime(m.createdAt)}<br />{m.text}</li>)}</ul>}
      {act.error && <Note tone="bad" className="mb-3">{act.error}</Note>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={act.busy} onClick={() => act.run(async () => { await api('POST', `/admin/reports/${r.id}/close`); reload(); })}>Dealt with</Button>
        {r.event && !r.event.cancelledAt && new Date(r.event.startsAt) > new Date() && <Button look="warn" disabled={act.busy} onClick={() => act.run(async () => { await api('POST', `/admin/events/${r.event!.id}/remove`); reload(); })}>Remove event</Button>}
        {r.review?.status === 'PUBLISHED' && <Button look="warn" disabled={act.busy} onClick={() => act.run(async () => { await api('PUT', `/admin/reviews/${r.review!.id}`, { status: 'HIDDEN' }); reload(); })}>Hide review</Button>}
      </div>
    </li>
  );
}
export function Reports() {
  const { data, error, reload } = useGet<AdminReport[]>('/admin/reports');
  return <Page title="Reports">{error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length ? <ul className="grid gap-4">{data.map((r) => <ReportItem key={r.id} r={r} reload={reload} />)}</ul> : <Empty title="No open reports">When someone reports a home, a review, a conversation, a person or an event, it shows up here.</Empty>}</Page>;
}

export function Log() {
  const { data, error, reload } = useGet<LogEntry[]>('/admin/log');
  return <Page title="Log">{error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length ? <><p className="mb-3 text-soft">The latest 200 admin actions.</p><LogList log={data} /></> : <Empty title="Nothing logged yet" />}</Page>;
}
