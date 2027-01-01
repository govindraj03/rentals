import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, useGet } from '../../lib/api';
import { day, plural, roomName, rupees, STATUS, today } from '../../lib/format';
import type { OwnerPg, OwnerRoom } from '../../lib/types';
import { Button, DemoTag, Empty, Failed, Field, LinkButton, Loading, Note, onSubmit, Page, Sheet, Tag, TextButton, useAction } from '../../lib/ui';

export const statusTone = (s: OwnerPg['status']) => ({ DRAFT: 'plain', SUBMITTED: 'wait', APPROVED: 'good', REJECTED: 'bad', SUSPENDED: 'bad' } as const)[s];
export const tradeExpired = (pg: Pick<OwnerPg, 'licences'>) => pg.licences.some((l) => l.type === 'TRADE' && l.expiresOn.slice(0, 10) < today());

/** One tap when someone comes or goes. Move-ins and move-outs recorded on a visit are counted without it. */
function BedCounts({ pg, reload }: { pg: OwnerPg; reload: () => void }) {
  const { busy, error, fields, run } = useAction();
  const change = (roomId: string, by: number) => run(() => api('POST', `/owner/properties/${pg.id}/rooms/${roomId}/beds`, { change: by })).then(reload);
  const act = (method: string, path: string, body?: unknown) => run(() => api(method, `/owner/properties/${pg.id}/${path}`, body)).then((ok) => { if (ok) setDating(null); reload(); });
  const [dating, setDating] = useState<OwnerRoom | null>(null);
  return (
    <>
      <ul className="mt-3 grid gap-3">{pg.rooms.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
          <p>{roomName(r)}<br /><strong className="font-medium">{r.availableBeds} of {r.totalBeds} free</strong></p>
          <div className="flex gap-2">
            <Button look="line" className="px-4" disabled={busy || r.availableBeds < 1} aria-label={`Bed filled, ${roomName(r)}`} onClick={() => change(r.id, -1)}>Bed filled</Button>
            <Button look="line" className="px-4" disabled={busy || r.availableBeds >= r.totalBeds} aria-label={`Bed vacated, ${roomName(r)}`} onClick={() => change(r.id, 1)}>Bed vacated</Button>
          </div>
          {r.openings.length > 0 && <ul className="w-full">{r.openings.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4">{o.freeOn.slice(0, 10) <= today() ? 'Was due to be free on' : 'A bed will be free on'} {day(o.freeOn)}{o.moveInId ? '. From a tenant’s notice.'
              : <span className="flex gap-4"><TextButton disabled={busy} onClick={() => act('POST', `openings/${o.id}/vacated`)}>They’ve left</TextButton><TextButton disabled={busy} onClick={() => act('DELETE', `openings/${o.id}`)}>Take off</TextButton></span>}</li>
          ))}</ul>}
          {r.openings.length < r.totalBeds - r.availableBeds && <TextButton onClick={() => setDating(r)} aria-label={`Someone is leaving soon, ${roomName(r)}`}>Someone is leaving soon</TextButton>}
        </li>
      ))}</ul>
      {error && !dating && <Note tone="bad" className="mt-3">{error}</Note>}
      <Sheet title="Someone is leaving soon" open={dating !== null} onClose={() => setDating(null)}>
        <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => dating && act('POST', `rooms/${dating.id}/openings`, v))}>
          <p>The bed shows as free from this day. It isn’t counted as free now.</p>
          <Field label="First free day" name="freeOn" type="date" min={today(1)} max={today(365)} defaultValue={today(30)} error={fields.freeOn} />
          {error && !fields.freeOn && <Note tone="bad">{error}</Note>}
          <Button type="submit" disabled={busy}>Add the date</Button>
        </form>
      </Sheet>
    </>
  );
}

export function MyPgs() {
  const { data, error, reload } = useGet<OwnerPg[]>('/owner/properties', true);
  if (error) return <Page title="My homes"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading what="Getting your homes" />;
  return (
    <Page title="My homes" action={data.length > 0 && <LinkButton to="/owner/new">Add a home</LinkButton>}>
      {!data.length ? <Empty title="Add your first home"><p>You can save a draft and finish it later. Have your trade licence and a few photos ready.</p><LinkButton to="/owner/new">Add a home</LinkButton></Empty> : (<>
        {data.some((p) => p.status === 'APPROVED') && <p className="mb-6 max-w-2xl text-soft">When someone comes or leaves outside RentTent, tap Bed filled or Bed vacated. Move-ins and move-outs confirmed on a visit are counted for you.</p>}
        <ul className="grid gap-4 md:grid-cols-2">{data.map((p) => {
          const expired = p.status === 'APPROVED' && tradeExpired(p);
          const prices = p.rooms.map((r) => r.allInPaise);
          return (
            <li key={p.id} className="flex flex-col rounded-3xl bg-white p-4 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-2xl">{p.name}</h2><span className="flex items-center gap-2">{p.isDemo && <DemoTag />}<Tag tone={expired ? 'bad' : statusTone(p.status)}>{expired ? 'Hidden' : STATUS[p.status]}</Tag></span></div>
              <p className="mt-1.5">{p.locality ? `${p.locality}, ${p.city}` : 'No locality yet'}{prices.length > 0 && `. From ${rupees(Math.min(...prices))} all-in`}</p>
              {p.rooms.length > 0 && <p>{plural(p.rooms.reduce((n, r) => n + r.availableBeds, 0), 'bed')} free of {p.rooms.reduce((n, r) => n + r.totalBeds, 0)}</p>}
              {p.status === 'APPROVED' && <BedCounts pg={p} reload={reload} />}
              {expired && <Note tone="bad" className="mt-3">Your trade licence has expired, so this home is hidden. Upload the renewed one.</Note>}
              {(p.status === 'REJECTED' || p.status === 'SUSPENDED') && <Note tone="bad" className="mt-3">{p.rejectionReason}</Note>}
              {p.status === 'DRAFT' && p.missing.length > 0 && <p className="mt-3 text-soft">{plural(p.missing.length, 'thing')} left to add</p>}
              <div className="mt-auto flex flex-wrap gap-3 pt-4">
                {p.status !== 'SUSPENDED' && <LinkButton look={p.status === 'DRAFT' || p.status === 'REJECTED' || expired ? 'main' : 'line'} to={`/owner/home/${p.id}/${expired ? 'licences' : p.status === 'APPROVED' ? 'rooms' : 'basics'}`}>{expired ? 'Upload licence' : p.status === 'DRAFT' ? 'Carry on' : p.status === 'REJECTED' ? 'Fix it' : p.status === 'APPROVED' ? 'Update beds and prices' : 'Edit'}</LinkButton>}
                {!!p.visitsWaiting && <LinkButton look="line" to="/owner/visits">Answer {plural(p.visitsWaiting, 'visit request')}</LinkButton>}
              </div>
            </li>
          );
        })}</ul>
      </>)}
    </Page>
  );
}

export function NewPg() {
  const navigate = useNavigate();
  const { busy, error, fields, run } = useAction();
  return (
    <Page title="Add a home" narrow>
      <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => { const { id } = await api<{ id: string }>('POST', '/owner/properties', v); navigate(`/owner/home/${id}/basics`, { replace: true }); }))}>
        <Field label="Name of your home" name="name" hint="Use the same name as your trade licence." error={fields.name} />
        {error && !fields.name && <Note tone="bad">{error}</Note>}
        <Button type="submit" disabled={busy}>Save and continue</Button>
      </form>
    </Page>
  );
}
