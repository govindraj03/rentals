import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api, useGet } from '../lib/api';
import { CITIES } from '../lib/cities';
import { day, rupees, today, toPaise } from '../lib/format';
import { Report } from '../lib/Report';
import { Area, Button, Check, Choice, Empty, Failed, Field, Loading, Note, Page, Select, Tag, TextButton, useAction } from '../lib/ui';

type Who = 'WOMAN' | 'MAN' | 'OTHER';
type Hours = 'EARLY' | 'LATE' | 'MIXED';
type Mine = {
  id: string; on: boolean; person: Who; sameOnly: boolean; city: string; areas: string[]; budgetPaise: number; moveBy: string | null;
  veg: boolean; smokes: boolean; hours: Hours; about: string; company: string | null; college: string | null; hometown: string | null;
};
type Same = 'company' | 'college' | 'hometown';
type PersonCard = {
  id: string; name: string; city: string; areas: string[]; budgetPaise: number; moveBy: string | null; about: string; company: string | null; college: string | null; hometown: string | null;
  same: Same[]; reasons: string[]; state: 'none' | 'asked' | 'asksMe';
};
const PERSONAL: [Same, string, string][] = [['company', 'Company', 'Use where I work'], ['college', 'College', 'Use where I study or studied'], ['hometown', 'Hometown', 'Use my hometown']];

function Details({ mine, onDone, onCancel }: { mine: Mine | null; onDone: () => void; onCancel?: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [f, setF] = useState({
    adult: !!mine, person: mine?.person ?? null, sameOnly: mine?.sameOnly ?? true, city: mine?.city ?? '', areas: mine?.areas ?? [] as string[], budget: mine ? String(mine.budgetPaise / 100) : '',
    moveBy: mine?.moveBy && mine.moveBy.slice(0, 10) >= today() ? mine.moveBy.slice(0, 10) : '', veg: mine?.veg ?? null, smokes: mine?.smokes ?? null, hours: mine?.hours ?? null, about: mine?.about ?? '',
    company: mine?.company ?? null, college: mine?.college ?? null, hometown: mine?.hometown ?? null,
  });
  const yesNo = (v: boolean | null) => (v === null ? null : v ? 'yes' : 'no');
  const send = () => run(async () => {
    const { budget, moveBy, ...rest } = f;
    const p = toPaise(budget);
    await api('PUT', '/roommates/me', { ...rest, budgetPaise: Number.isNaN(p) ? null : p, moveBy: moveBy || null });
    onDone();
  });
  return (
    <form className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Note>Only tenants who turned this on can see you. They see your first name, the areas you chose, your budget and what you write here. They never see your phone number, email or exact location.</Note>
      <Choice label="I am a" name="person" options={[['WOMAN', 'Woman'], ['MAN', 'Man'], ['OTHER', 'Another gender']]} value={f.person} onChange={(person: Who) => setF({ ...f, person })} error={fields.person} />
      <Choice label="Show me to" name="sameOnly" options={[['yes', 'Only people who chose the same'], ['no', 'Everyone']]} value={yesNo(f.sameOnly)} onChange={(v) => setF({ ...f, sameOnly: v === 'yes' })} />
      <Select label="City" value={f.city} error={fields.city} onChange={(e) => setF({ ...f, city: e.target.value, areas: [] })}><option value="">Choose one</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
      {f.city && <fieldset aria-describedby={fields.areas && 'areas-error'}><legend className="mb-1.5 font-medium">Areas you like, up to 5</legend><div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">{CITIES[f.city].areas.map((a) => (
        <Check key={a} label={a} data-wrong={fields.areas && ''} checked={f.areas.includes(a)} disabled={f.areas.length === 5 && !f.areas.includes(a)} onChange={(e) => setF({ ...f, areas: e.target.checked ? [...f.areas, a] : f.areas.filter((x) => x !== a) })} />))}</div>
        {fields.areas && <p id="areas-error" className="font-semibold text-brick">{fields.areas}</p>}</fieldset>}
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Most you’ll pay a month (₹)" inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} error={fields.budgetPaise} />
        <Field label="Moving by (optional)" type="date" min={today()} max={today(365)} value={f.moveBy} onChange={(e) => setF({ ...f, moveBy: e.target.value })} error={fields.moveBy} />
      </div>
      <Choice label="Food" name="veg" options={[['yes', 'Veg only'], ['no', 'Anything']]} value={yesNo(f.veg)} onChange={(v) => setF({ ...f, veg: v === 'yes' })} error={fields.veg} />
      <Choice label="Do you smoke?" name="smokes" options={[['no', 'No'], ['yes', 'Yes']]} value={yesNo(f.smokes)} onChange={(v) => setF({ ...f, smokes: v === 'yes' })} error={fields.smokes} />
      <Choice label="Your day" name="hours" options={[['EARLY', 'Early start'], ['LATE', 'Up late'], ['MIXED', 'A mix']]} value={f.hours} onChange={(hours: Hours) => setF({ ...f, hours })} error={fields.hours} />
      <Area label="A few words about you (optional)" rows={3} maxLength={400} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} error={fields.about} />
      <fieldset className="grid gap-2 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Personal details you can add</legend>
        <p className="font-medium" aria-hidden="true">Find people you have something in common with</p>
        <p className="text-soft">Each one is your choice. You see other people’s only if you share your own. We don’t check them, so ask before you trust them.</p>
        {PERSONAL.map(([k, label, ask]) => <div key={k}><Check label={ask} checked={f[k] !== null} onChange={(e) => setF({ ...f, [k]: e.target.checked ? '' : null })} />
          {f[k] !== null && <Field label={label} maxLength={80} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} error={fields[k]} />}</div>)}
      </fieldset>
      <div><Check label="I’m 18 or older, and I agree to show these details to other tenants who are looking" aria-invalid={fields.adult ? true : undefined} aria-describedby={fields.adult && 'adult-error'} checked={f.adult} onChange={(e) => setF({ ...f, adult: e.target.checked })} />{fields.adult && <p id="adult-error" className="font-semibold text-brick">{fields.adult}</p>}</div>
      {error && <Note tone="bad">{Object.keys(fields).length ? 'Some answers need fixing. They are marked in red.' : error}</Note>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{mine ? 'Save' : 'Start looking'}</Button>{onCancel && <Button look="line" onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

function PersonItem({ p, reload }: { p: PersonCard; reload: () => void }) {
  const { busy, error, run } = useAction();
  const navigate = useNavigate();
  const answer = (yes: boolean) => run(async () => {
    const { chatId } = await api<{ chatId: string | null }>('POST', `/roommates/${p.id}/answer`, { yes });
    if (chatId) navigate(`/messages/${chatId}`); else reload();
  });
  const facts = PERSONAL.flatMap(([k, label]) => (p[k] && !p.same.includes(k) ? [`${label}: ${p[k]}`] : []));
  return (
    <li className="flex flex-col rounded-3xl bg-white p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2"><h3>{p.name}</h3>{p.state !== 'none' && <Tag tone={p.state === 'asksMe' ? 'good' : 'wait'}>{p.state === 'asksMe' ? 'Wants to talk' : 'Waiting for an answer'}</Tag>}</div>
      <p className="mt-1">Up to {rupees(p.budgetPaise)} a month{p.moveBy && p.moveBy.slice(0, 10) >= today() && `, moving by ${day(p.moveBy)}`}<br />{p.areas.join(', ')}, {p.city}</p>
      {p.reasons.length > 0 && <><p className="mt-3 font-medium">In common</p><ul className="flex flex-wrap gap-x-4">{p.reasons.map((r) => <li key={r}>{r}</li>)}</ul></>}
      {facts.length > 0 && <p className="mt-2 text-soft">{facts.join('. ')}</p>}
      {p.about && <p className="mt-3 whitespace-pre-line">{p.about}</p>}
      {error && <Note tone="bad" className="mt-3">{error}</Note>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
        {p.state !== 'asked' && <Button disabled={busy} onClick={() => answer(true)}>{p.state === 'asksMe' ? 'Yes, let’s talk' : `Ask ${p.name} to talk`}</Button>}
        <TextButton disabled={busy} aria-label={`Don’t show again: ${p.name}`} onClick={() => answer(false)}>Don’t show again</TextButton>
        <Report kind="PERSON" id={p.id} label={`Report ${p.name}`} title={`Report ${p.name}`} />
      </div>
    </li>
  );
}

function People({ mine, invite }: { mine: Mine; invite: string | null }) {
  const { data, error, reload } = useGet<{ people: PersonCard[]; invited: PersonCard | null }>(`/roommates${invite ? `?${new URLSearchParams({ with: invite })}` : ''}`, true);
  const [only, setOnly] = useState<Same | ''>('');
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading inPage what="Finding people" />;
  const shown = data.people.filter((p) => !only || p.same.includes(only));
  const kinds = PERSONAL.filter(([k]) => mine[k]);
  return (
    <>
      {invite && invite !== mine.id && (data.invited ? <section className="mb-10"><h2 className="mb-4">You were invited</h2><ul className="grid gap-4 lg:grid-cols-2"><PersonItem p={data.invited} reload={reload} /></ul></section> : <Note className="mb-6">The person who invited you isn’t looking right now, or you have already answered them.</Note>)}
      <h2 className="mb-4">People looking in {mine.city}</h2>
      {kinds.length > 0 && <div className="mb-6"><Choice label="Show" name="only" options={[['', 'Everyone'], ...kinds.map(([k, label]): [Same, string] => [k, `Same ${label.toLowerCase()}`])]} value={only} onChange={(v: Same | '') => setOnly(v)} /></div>}
      {shown.length ? <ul className="grid gap-4 lg:grid-cols-2">{shown.map((p) => <PersonItem key={p.id} p={p} reload={reload} />)}</ul>
        : <Empty title={only ? 'Nobody with that in common yet' : data.invited ? 'Nobody else here yet' : 'Nobody here yet'}>New people show up by themselves. You can also send your invite link to a friend.</Empty>}
    </>
  );
}

export function Roommates() {
  const { data, error, reload } = useGet<{ me: Mine | null }>('/roommates/me');
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  const act = useAction();
  const form = data && (!data.me || editing);
  const shown = useRef(form);
  // The form and the list are different screens at one address, so each starts from its top.
  useEffect(() => {
    if (shown.current !== undefined && form !== undefined && form !== shown.current) { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }
    shown.current = form;
  }, [form]);
  if (error) return <Page title="Roommates"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Page title="Roommates"><Loading inPage /></Page>;
  const { me } = data;
  const invite = params.get('with');
  if (!me || editing) return (
    <Page title={me ? 'Your roommate details' : 'Find a roommate'}>
      {!me && <p className="mb-6 max-w-2xl text-xl">{invite ? 'A friend invited you. ' : ''}Tell people what you’re looking for, and meet others who want the same. You can only write to each other after you both say yes.</p>}
      <Details key={me?.id ?? 'new'} mine={me} onDone={() => { setEditing(false); reload(); }} onCancel={me ? () => setEditing(false) : undefined} />
    </Page>
  );
  const change = (method: string, path: string, body?: unknown) => act.run(() => api(method, path, body)).then(() => { setSure(false); reload(); });
  const link = `${window.location.origin}/roommates?with=${me.id}`;
  return (
    <Page title="Roommates" action={<Button look="line" onClick={() => setEditing(true)}>Edit my details</Button>}>
      {me.on ? <People mine={me} invite={invite} /> : <Empty title="You’re hidden"><p>Nobody can see you, and you can’t see others.</p><Button disabled={act.busy} onClick={() => change('PUT', '/roommates/me/on', { on: true })}>Show me again</Button></Empty>}
      <section className="mt-12 grid gap-4 border-t border-line pt-8"><h2>Your choices</h2>
        {me.on && <div><p className="max-w-2xl">Know someone who is also looking? Send them your link. They’ll see your details once they have added their own.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3 [&>div]:max-w-lg [&>div]:flex-1"><Field label="Your invite link" readOnly value={link} onFocus={(e) => e.target.select()} /><Button look="line" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true), () => {})}>Copy link</Button></div><p role="status">{copied && 'Copied.'}</p></div>}
        {act.error && <Note tone="bad">{act.error}</Note>}
        <div className="flex flex-wrap gap-3">
          {me.on && <Button look="line" disabled={act.busy} onClick={() => change('PUT', '/roommates/me/on', { on: false })}>Hide me for now</Button>}
          {sure ? <><Button look="warn" disabled={act.busy} onClick={() => change('DELETE', '/roommates/me')}>Yes, delete my details</Button><Button look="line" autoFocus onClick={() => setSure(false)}>Keep them</Button></> : <Button look="warn" onClick={() => setSure(true)}>Delete my details</Button>}
        </div>
        <p className="text-soft">Deleting removes everything on this page. Conversations you already started stay in Messages.</p>
      </section>
    </Page>
  );
}
