import { type ReactNode, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { api, useGet } from '../../lib/api';
import { CITIES } from '../../lib/cities';
import { allIn, AMENITIES, day, FOOD, FURNISHING, GENDER, KIND, LICENCE, photoUrl, plural, roomName, rupees, SHARING, STATUS, today, toPaise } from '../../lib/format';
import { photoNote, Price } from '../../lib/pg';
import type { Charge, Food, Furnishing, Gender, Kind, LicenceType, OwnerPg } from '../../lib/types';
import { Area, Button, Check, Choice, Failed, Field, Loading, Note, Page, Select, Tag, TextButton, useAction, useShowCurrent } from '../../lib/ui';
import { statusTone, tradeExpired } from './MyPgs';

const STEPS = { basics: 'Basics', rooms: 'Rooms and rent', charges: 'Extra charges', photos: 'Photos', licences: 'Licences', submit: 'Check and send' };
type Step = keyof typeof STEPS;
const ORDER = Object.keys(STEPS) as Step[];
type StepProps = { pg: OwnerPg; save: (work: () => Promise<OwnerPg>, stay?: boolean) => void; act: ReturnType<typeof useAction> };

export function EditPg() {
  const { id, step } = useParams() as { id: string; step: Step };
  const { data, error, reload } = useGet<OwnerPg>(`/owner/properties/${id}`);
  const [fresh, setFresh] = useState<OwnerPg>();
  const [note, setNote] = useState<string>();
  const act = useAction();
  const navigate = useNavigate();
  const tabs = useShowCurrent<HTMLElement>(`${step}${data?.id}`);
  if (!ORDER.includes(step)) return <Navigate to={`/owner/home/${id}/basics`} replace />;
  if (error) return <Page title="Edit home"><Failed error={error} retry={reload} /></Page>;
  const pg = fresh?.id === id ? fresh : data;
  if (!pg) return <Loading what="Opening your home" />;
  const expired = pg.status === 'APPROVED' && tradeExpired(pg);

  const save: StepProps['save'] = (work, stay) => {
    const wasLive = pg.status === 'APPROVED';
    void act.run(async () => {
      const next = await work();
      setFresh(next);
      setNote(wasLive && next.status === 'SUBMITTED' ? 'Saved. This home is hidden until we check the change.' : wasLive && !tradeExpired(next) ? 'Saved. The change is live.' : 'Saved.');
      if (!stay && !wasLive) navigate(`/owner/home/${id}/${ORDER[ORDER.indexOf(step) + 1]}`);
    });
  };
  const Body = { basics: Basics, rooms: Rooms, charges: Charges, photos: Photos, licences: Licences, submit: Submit }[step];
  return (
    <Page title={pg.name} action={<Tag tone={expired ? 'bad' : statusTone(pg.status)}>{expired ? 'Hidden' : STATUS[pg.status]}</Tag>}>
      {pg.status === 'REJECTED' && <Note tone="bad" className="mb-5"><strong>What to fix:</strong> {pg.rejectionReason}</Note>}
      {pg.status === 'SUSPENDED' && <Note tone="bad" className="mb-5">This home is suspended and can’t be changed. {pg.rejectionReason}</Note>}
      {pg.status === 'APPROVED' && <Note className="mb-5">{expired ? 'This home is hidden because its trade licence has expired.' : 'This home is live. Changing the name, address, food, licence or price hides it until we check it again. Free beds, photos and the description update straight away.'}</Note>}
      <nav ref={tabs} aria-label="Steps" className="-mx-4 mb-7 overflow-x-auto border-b border-line px-4"><ol className="flex w-max gap-1">{ORDER.map((s, i) => (
        <li key={s}><Link to={`/owner/home/${id}/${s}`} onClick={() => setNote(undefined)} aria-current={s === step ? 'step' : undefined} className="flex min-h-12 items-center border-b-4 border-transparent px-3 font-medium whitespace-nowrap aria-[current=step]:border-green aria-[current=step]:font-bold">{i + 1}. {STEPS[s]}</Link></li>
      ))}</ol></nav>
      <div role="status">{note && <Note tone="good" className="mb-5">{note}</Note>}</div>
      <Body key={step} pg={pg} save={save} act={act} />
    </Page>
  );
}

function Actions({ act, live, children }: { act: StepProps['act']; live: boolean; children?: ReactNode }) {
  const fieldErrors = Object.keys(act.fields).length > 0;
  return <>{act.error && <Note tone="bad">{fieldErrors ? `Check the highlighted answers. ${act.error}` : act.error}</Note>}
    <div className="flex flex-wrap gap-3"><Button type="submit" name="next" disabled={act.busy}>{live ? 'Save' : 'Save and continue'}</Button>{!live && <Button type="submit" look="line" value="stay" disabled={act.busy} data-stay="">Save draft</Button>}{children}</div></>;
}
/** True when the person pressed "Save draft", which saves without moving on. */
const stays = (e: React.FormEvent) => (e.nativeEvent as SubmitEvent).submitter?.hasAttribute('data-stay') ?? false;

function Basics({ pg, save, act }: StepProps) {
  const [f, setF] = useState({
    name: pg.name, description: pg.description, address: pg.address, city: pg.city, locality: pg.locality, pinCode: pg.pinCode, kind: pg.kind, furnishing: pg.furnishing, nearby: pg.nearby.join('\n'), genderType: pg.genderType, food: pg.food,
    amenities: pg.amenities, houseRules: pg.houseRules, noticeDays: String(pg.noticeDays),
  });
  const text = (k: 'name' | 'description' | 'address' | 'locality' | 'pinCode' | 'houseRules' | 'noticeDays' | 'nearby') => ({ value: f[k], error: act.fields[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => { e.preventDefault(); save(() => api('PUT', `/owner/properties/${pg.id}/details`, { ...f, nearby: f.nearby.split('\n').map((s) => s.trim()).filter(Boolean), noticeDays: f.noticeDays.trim() ? Number(f.noticeDays) : null }), stays(e)); }}>
      <Field label="Name of your home" hint="Use the same name as your trade licence." {...text('name')} />
      <Area label="Address" rows={2} hint="As written on your trade licence." {...text('address')} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Select label="City" value={f.city} error={act.fields.city} onChange={(e) => setF({ ...f, city: e.target.value, locality: '' })}><option value="">Choose one</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
        <Select label="Locality" {...text('locality')} disabled={!f.city}><option value="">{f.city ? 'Choose one' : 'Choose the city first'}</option>{CITIES[f.city]?.areas.map((l) => <option key={l}>{l}</option>)}</Select>
        <Field label="PIN code" inputMode="numeric" maxLength={6} {...text('pinCode')} />
      </div>
      <Select label="What kind of place is it?" value={f.kind} hint="Rent is always for one bed, in a flat too." onChange={(e) => setF({ ...f, kind: e.target.value as Kind })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      <Choice label="Furniture" name="furnishing" options={FURNISHING} value={f.furnishing} onChange={(furnishing: Furnishing) => setF({ ...f, furnishing })} />
      <Choice label="Who can stay?" name="gender" options={GENDER} value={f.genderType} onChange={(genderType: Gender) => setF({ ...f, genderType })} />
      <Choice label="Do you serve food?" name="food" options={FOOD} value={f.food} onChange={(food: Food) => setF({ ...f, food })} />
      {f.food && f.food !== 'NONE' && <Note>You’ll need to upload your food licence (FSSAI) in step 5.</Note>}
      <Area label="Describe your home" hint="What is it like to live there? Mention mealtimes, the street and who it suits." {...text('description')} />
      <fieldset><legend className="mb-1.5 font-semibold">What is included?</legend><div className="grid gap-x-6 sm:grid-cols-2">{[...new Set([...AMENITIES, ...pg.amenities])].map((a) => (
        <Check key={a} label={a} checked={f.amenities.includes(a)} onChange={(e) => setF({ ...f, amenities: e.target.checked ? [...f.amenities, a] : f.amenities.filter((x) => x !== a) })} />))}</div></fieldset>
      <Area label="Offices, colleges and landmarks close by (optional)" hint="One on each line. People can search for these." rows={3} {...text('nearby')} error={act.fields.nearby ?? Object.entries(act.fields).find(([k]) => k.startsWith('nearby.'))?.[1]} />
      <Area label="House rules (optional)" hint="Gate timing, visitors, smoking." rows={3} {...text('houseRules')} />
      <Field label="Notice period in days" inputMode="numeric" className="min-h-12 w-32 rounded-2xl border border-soft px-3" {...text('noticeDays')} />
      <Actions act={act} live={pg.status === 'APPROVED'} />
    </form>
  );
}

type RoomRow = { key: string; id?: string; sharing: string; ac: boolean; attachedBathroom: boolean; rent: string; deposit: string; total: string; free: string; seen?: number };
const newRoom = (): RoomRow => ({ key: String(Math.random()), sharing: '2', ac: false, attachedBathroom: true, rent: '', deposit: '', total: '', free: '' });
const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : null);
const money = (s: string) => { const p = toPaise(s); return Number.isNaN(p) ? null : p; };

function Rooms({ pg, save, act }: StepProps) {
  const rows = (p: OwnerPg): RoomRow[] => p.rooms.length ? p.rooms.map((r) => ({
    key: r.id, id: r.id, sharing: String(r.sharing), ac: r.ac, attachedBathroom: r.attachedBathroom, rent: String(r.rentPaise / 100), deposit: String(r.depositPaise / 100), total: String(r.totalBeds), free: String(r.availableBeds), seen: r.availableBeds,
  })) : [newRoom()];
  const [rooms, setRooms] = useState(() => rows(pg));
  const added = rooms.reduce((n, r) => n + (num(r.total) ?? 0), 0);
  const set = (i: number, change: Partial<RoomRow>) => setRooms(rooms.map((r, j) => (j === i ? { ...r, ...change } : r)));
  return (
    <form className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => {
      e.preventDefault();
      save(async () => {
        const next = await api<OwnerPg>('PUT', `/owner/properties/${pg.id}/rooms`, { rooms: rooms.map((r) => ({ id: r.id, sharing: Number(r.sharing), ac: r.ac, attachedBathroom: r.attachedBathroom, rentPaise: money(r.rent), depositPaise: money(r.deposit), totalBeds: num(r.total), availableBeds: num(r.free), seenBeds: r.seen })) });
        setRooms(rows(next));
        return next;
      }, stays(e));
    }}>
      <div><p>Add each kind of room once. Rent and deposit are for one bed.</p>
        {pg.status === 'DRAFT' && pg.statedBeds && added !== pg.statedBeds ? <p className="mt-1.5 text-soft">You said your home has {plural(pg.statedBeds, 'bed')}. The rooms below add up to {added}.</p> : null}</div>
      {rooms.map((r, i) => {
        const err = (k: string) => act.fields[`rooms.${i}.${k}`];
        const text = (k: 'rent' | 'deposit' | 'total' | 'free', field: string) => ({ inputMode: 'decimal' as const, value: r[k], error: err(field), onChange: (e: { target: { value: string } }) => set(i, { [k]: e.target.value }) });
        const rent = money(r.rent);
        return (
          <fieldset key={r.key} className="grid gap-5 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Room type {i + 1}</legend>
            <div className="flex items-start justify-between gap-4"><h2 className="text-2xl">Room type {i + 1}</h2>{rooms.length > 1 && <TextButton onClick={() => setRooms(rooms.filter((_, j) => j !== i))}>Remove</TextButton>}</div>
            <Choice label="How many people share the room?" name={`sharing${r.key}`} value={r.sharing} onChange={(sharing) => set(i, { sharing })} options={Object.entries(SHARING).map(([n, s]): [string, string] => [n, s.replace(' sharing', '').replace(' room', '')])} />
            <div className="grid sm:grid-cols-2"><Check label="AC" checked={r.ac} onChange={(e) => set(i, { ac: e.target.checked })} /><Check label="Attached bathroom" checked={r.attachedBathroom} onChange={(e) => set(i, { attachedBathroom: e.target.checked })} /></div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Rent a month (₹)" {...text('rent', 'rentPaise')} /><Field label="Deposit (₹)" {...text('deposit', 'depositPaise')} />
              <Field label="Total beds" {...text('total', 'totalBeds')} /><Field label="Beds free now" {...text('free', 'availableBeds')} />
            </div>
            {rent ? <div aria-live="polite"><p className="mb-1.5 font-semibold">Tenants will see</p><Price board paise={allIn(rent, pg.charges)} />{allIn(rent, pg.charges) > rent && <p className="mt-1.5 text-soft">Includes {rupees(allIn(0, pg.charges))} of compulsory charges.</p>}</div> : null}
          </fieldset>
        );
      })}
      <div><Button look="line" onClick={() => setRooms([...rooms, newRoom()])}>Add another room type</Button></div>
      <Actions act={act} live={pg.status === 'APPROVED'} />
    </form>
  );
}

type ChargeRow = Omit<Charge, 'amountPaise'> & { key: string; amount: string };
function Charges({ pg, save, act }: StepProps) {
  const [rows, setRows] = useState<ChargeRow[]>(() => pg.charges.map((c, i) => ({ key: String(i), name: c.name, amount: String(c.amountPaise / 100), compulsory: c.compulsory, frequency: c.frequency })));
  const set = (i: number, change: Partial<ChargeRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...change } : r)));
  const live = rows.map((r) => ({ ...r, amountPaise: money(r.amount) ?? 0 }));
  return (
    <form className="grid max-w-2xl gap-6" noValidate onSubmit={(e) => { e.preventDefault(); save(() => api('PUT', `/owner/properties/${pg.id}/charges`, { charges: rows.map(({ name, amount, compulsory, frequency }) => ({ name, amountPaise: money(amount), compulsory, frequency })) }), stays(e)); }}>
      <p>List everything a tenant pays on top of rent: food, electricity, water, maintenance, joining charge. Compulsory monthly charges go into the all-in price.</p>
      {rows.map((r, i) => (
        <fieldset key={r.key} className="grid gap-5 rounded-3xl bg-white p-4 md:p-6"><legend className="sr-only">Charge {i + 1}</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="What is it for?" value={r.name} onChange={(e) => set(i, { name: e.target.value })} error={act.fields[`charges.${i}.name`]} />
            <Field label="Amount (₹)" inputMode="decimal" value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} error={act.fields[`charges.${i}.amountPaise`]} />
          </div>
          <Choice label="How often?" name={`often${r.key}`} value={r.frequency} onChange={(frequency) => set(i, { frequency })} options={{ MONTHLY: 'Every month', ONE_TIME: 'Once' }} />
          <Choice label="Does everyone have to pay it?" name={`must${r.key}`} value={r.compulsory ? 'yes' : 'no'} onChange={(v) => set(i, { compulsory: v === 'yes' })} options={{ yes: 'Yes, compulsory', no: 'No, optional' }} />
          <div><TextButton onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove this charge</TextButton></div>
        </fieldset>
      ))}
      <div><Button look="line" onClick={() => setRows([...rows, { key: String(Math.random()), name: '', amount: '', compulsory: true, frequency: 'MONTHLY' }])}>{rows.length ? 'Add another charge' : 'Add a charge'}</Button></div>
      {pg.rooms.length > 0 && <div className="rounded-3xl bg-stone p-4 md:p-6" aria-live="polite"><p className="mb-3 font-semibold">Tenants will see</p><ul className="grid gap-3">{pg.rooms.map((r) => <li key={r.id}><p className="mb-1">{roomName(r)}</p><Price paise={allIn(r.rentPaise, live)} /></li>)}</ul></div>}
      <Actions act={act} live={pg.status === 'APPROVED'} />
    </form>
  );
}

const FILE = 'w-full rounded-2xl border border-dashed border-soft bg-white p-3 file:mr-3 file:min-h-10 file:rounded-md file:border-0 file:bg-green file:px-4 file:font-semibold file:text-white';
function Photos({ pg, save, act }: StepProps) {
  const [round, setRound] = useState(0);
  return (
    <div className="grid max-w-3xl gap-7">
      <p>Add at least 3 recent photos of the real rooms. The first one goes on your card. Tenants see the date each was taken.</p>
      {pg.photos.length > 0 && <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">{pg.photos.map((p, i) => (
        <li key={p.id}><img src={photoUrl(p.file, 'small')} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full rounded-2xl bg-stone object-cover" /><p className="mt-1 text-[15px] text-soft">{photoNote(p)}</p>
          <TextButton disabled={act.busy} aria-label={`Remove photo ${i + 1}`} onClick={() => save(() => api('DELETE', `/owner/properties/${pg.id}/photos/${p.id}`), true)}>Remove</TextButton></li>))}</ul>}
      <form key={round} className="grid gap-5 rounded-3xl bg-white p-4 md:p-6" noValidate onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const files = form.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
        save(async () => {
          let next: OwnerPg | undefined;
          // One at a time, so a bad file doesn't lose the good ones before it.
          for (const file of files.length ? files : [undefined]) {
            const body = new FormData();
            body.append('takenOn', String(form.get('takenOn')));
            if (file) body.append('file', file);
            next = await api<OwnerPg>('POST', `/owner/properties/${pg.id}/photos`, body).catch((err) => { if (next) save(async () => next!, true); throw err; });
          }
          setRound((r) => r + 1);
          return next!;
        }, true);
      }}>
        <Field label="Photos" name="file" type="file" multiple accept="image/jpeg,image/png,image/webp" hint="JPG, PNG or WebP, up to 10 MB each." className={FILE} error={act.fields.file} />
        <Field label="Date taken" name="takenOn" type="date" max={today()} defaultValue={today()} error={act.fields.takenOn} />
        {act.error && !act.fields.file && !act.fields.takenOn && <Note tone="bad">{act.error}</Note>}
        <div><Button type="submit" disabled={act.busy}>{act.busy ? 'Adding…' : 'Add photos'}</Button></div>
      </form>
      <Next pg={pg} step="photos" />
    </div>
  );
}
function Next({ pg, step }: { pg: OwnerPg; step: Step }) {
  const navigate = useNavigate();
  const next = ORDER[ORDER.indexOf(step) + 1];
  return <div><Button look="line" onClick={() => navigate(`/owner/home/${pg.id}/${next}`)}>Next: {STEPS[next]}</Button></div>;
}

export function OpenDocument({ id, children = 'Open document' }: { id: string; children?: ReactNode }) {
  const { busy, error, run } = useAction();
  return <><TextButton disabled={busy} onClick={() => {
    // Opened during the click, so the browser doesn't block it as a pop-up.
    const tab = window.open('about:blank', '_blank');
    void run(async () => { const { url } = await api<{ url: string }>('POST', `/files/licences/${id}/link`); if (tab) { tab.opener = null; tab.location.replace(url); } else window.location.assign(url); }).then((ok) => { if (!ok) tab?.close(); });
  }}>{children}</TextButton>{error && <Note tone="bad">{error}</Note>}</>;
}

function Licences({ pg, save, act }: StepProps) {
  const [open, setOpen] = useState<LicenceType | null>(null);
  const kinds: [LicenceType, string][] = [['TRADE', 'Required for every home.'], ['FSSAI', pg.food && pg.food !== 'NONE' ? 'Required because you serve food.' : 'Only needed if you serve food.'], ['FIRE', 'Optional. We show it if we can check it.']];
  return (
    <div className="grid max-w-2xl gap-5">
      <p>Your documents are private. Only you and the RentTent team can open them. Tenants see only that we checked them, and when.</p>
      {kinds.map(([type, why]) => {
        const l = pg.licences.find((x) => x.type === type);
        const editing = open === type;
        return (
          <section key={type} className="rounded-3xl bg-white p-4 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-2xl">{LICENCE[type]}</h2>{l && <Tag tone={l.checkStatus === 'PASSED' ? 'good' : l.checkStatus === 'FAILED' ? 'bad' : 'wait'}>{l.checkStatus === 'PASSED' ? `Checked ${day(l.checkedAt!)}` : l.checkStatus === 'FAILED' ? 'Not accepted' : 'Not checked yet'}</Tag>}</div>
            <p className="mt-1 text-soft">{why}</p>
            {l && <p className="mt-3">Number {l.number}. {l.expiresOn.slice(0, 10) < today() ? <strong className="text-brick">Expired {day(l.expiresOn)}</strong> : `Expires ${day(l.expiresOn)}`}</p>}
            {!editing ? <div className="mt-3 flex flex-wrap items-center gap-5"><Button look={l ? 'line' : 'main'} onClick={() => setOpen(type)}>{l ? 'Replace' : 'Upload'}</Button>{l && <OpenDocument id={l.id} />}</div> : (
              <form className="mt-4 grid gap-5" noValidate onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget); save(async () => { const next = await api<OwnerPg>('PUT', `/owner/properties/${pg.id}/licences/${type}`, body); setOpen(null); return next; }, true); }}>
                <Field label="Licence number" name="number" error={act.fields.number} />
                <Field label="Expiry date" name="expiresOn" type="date" min={today()} error={act.fields.expiresOn} />
                <Field label="Document" name="file" type="file" accept="application/pdf,image/jpeg,image/png" hint="PDF, JPG or PNG, up to 10 MB." className={FILE} error={act.fields.file} />
                {act.error && !Object.keys(act.fields).length && <Note tone="bad">{act.error}</Note>}
                <div className="flex gap-3"><Button type="submit" disabled={act.busy}>{act.busy ? 'Uploading…' : 'Save licence'}</Button><Button look="line" onClick={() => setOpen(null)}>Not now</Button></div>
              </form>
            )}
          </section>
        );
      })}
      <Next pg={pg} step="licences" />
    </div>
  );
}

function Submit({ pg, act, save }: StepProps) {
  if (pg.status === 'SUBMITTED') return <Note tone="good">We have your home and will check the documents. You’ll see the result on My homes.</Note>;
  if (pg.status === 'APPROVED') return <Note tone="good">This home has been approved. There is nothing to send.</Note>;
  if (pg.status === 'SUSPENDED') return null;
  return (
    <div className="grid max-w-2xl gap-6">
      {pg.missing.length > 0 ? <Note><p className="font-semibold">{plural(pg.missing.length, 'thing')} left before you can send it</p><ul className="mt-2 list-disc pl-5">{pg.missing.map((m) => <li key={m}>{m}</li>)}</ul></Note> : <>
        <p className="text-lg">Everything is filled in. Check the prices tenants will see, then send it to us.</p>
        <ul className="grid gap-4">{pg.rooms.map((r) => <li key={r.id}><p className="mb-1.5">{roomName(r)}. {plural(r.availableBeds, 'bed')} free of {r.totalBeds}. Deposit {rupees(r.depositPaise)}.</p><Price paise={r.allInPaise} /></li>)}</ul></>}
      {act.error && <Note tone="bad">{act.error}</Note>}
      <div><Button disabled={act.busy || pg.missing.length > 0} onClick={() => save(() => api('POST', `/owner/properties/${pg.id}/submit`), true)}>Send for checking</Button></div>
    </div>
  );
}
