import { useNavigate } from 'react-router';
import { api, useGet } from '../../lib/api';
import { plural, rupees, STATUS, today } from '../../lib/format';
import type { OwnerPg } from '../../lib/types';
import { Button, DemoTag, Empty, Failed, Field, LinkButton, Loading, Note, onSubmit, Page, Tag, useAction } from '../../lib/ui';

export const statusTone = (s: OwnerPg['status']) => ({ DRAFT: 'plain', SUBMITTED: 'wait', APPROVED: 'good', REJECTED: 'bad', SUSPENDED: 'bad' } as const)[s];
export const tradeExpired = (pg: Pick<OwnerPg, 'licences'>) => pg.licences.some((l) => l.type === 'TRADE' && l.expiresOn.slice(0, 10) < today());

export function MyPgs() {
  const { data, error, reload } = useGet<OwnerPg[]>('/owner/properties');
  if (error) return <Page title="My PGs"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading what="Getting your PGs" />;
  return (
    <Page title="My PGs" action={data.length > 0 && <LinkButton to="/owner/new">Add a PG</LinkButton>}>
      {!data.length ? <Empty title="Add your first PG"><p>You can save a draft and finish it later. Have your trade licence and a few photos ready.</p><LinkButton to="/owner/new">Add a PG</LinkButton></Empty> : (
        <ul className="grid gap-4 md:grid-cols-2">{data.map((p) => {
          const expired = p.status === 'APPROVED' && tradeExpired(p);
          const prices = p.rooms.map((r) => r.allInPaise);
          return (
            <li key={p.id} className="flex flex-col rounded-3xl bg-white p-4 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-2xl">{p.name}</h2><span className="flex items-center gap-2">{p.isDemo && <DemoTag />}<Tag tone={expired ? 'bad' : statusTone(p.status)}>{expired ? 'Hidden' : STATUS[p.status]}</Tag></span></div>
              <p className="mt-1.5">{p.locality || 'No locality yet'}{prices.length > 0 && `. From ${rupees(Math.min(...prices))} all-in`}</p>
              {p.rooms.length > 0 && <p>{plural(p.rooms.reduce((n, r) => n + r.availableBeds, 0), 'bed')} free of {p.rooms.reduce((n, r) => n + r.totalBeds, 0)}</p>}
              {expired && <Note tone="bad" className="mt-3">Your trade licence has expired, so this PG is hidden. Upload the renewed one.</Note>}
              {(p.status === 'REJECTED' || p.status === 'SUSPENDED') && <Note tone="bad" className="mt-3">{p.rejectionReason}</Note>}
              {p.status === 'DRAFT' && p.missing.length > 0 && <p className="mt-3 text-soft">{plural(p.missing.length, 'thing')} left to add</p>}
              <div className="mt-auto flex flex-wrap gap-3 pt-4">
                {p.status !== 'SUSPENDED' && <LinkButton look={p.status === 'DRAFT' || p.status === 'REJECTED' || expired ? 'main' : 'line'} to={`/owner/pg/${p.id}/${expired ? 'licences' : p.status === 'APPROVED' ? 'rooms' : 'basics'}`}>{expired ? 'Upload licence' : p.status === 'DRAFT' ? 'Carry on' : p.status === 'REJECTED' ? 'Fix it' : p.status === 'APPROVED' ? 'Update beds and prices' : 'Edit'}</LinkButton>}
                {!!p.visitsWaiting && <LinkButton look="line" to="/owner/visits">Answer {plural(p.visitsWaiting, 'visit request')}</LinkButton>}
              </div>
            </li>
          );
        })}</ul>
      )}
    </Page>
  );
}

export function NewPg() {
  const navigate = useNavigate();
  const { busy, error, fields, run } = useAction();
  return (
    <Page title="Add a PG" narrow>
      <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => { const { id } = await api<{ id: string }>('POST', '/owner/properties', v); navigate(`/owner/pg/${id}/basics`, { replace: true }); }))}>
        <Field label="Name of your PG" name="name" hint="Use the same name as your trade licence." error={fields.name} />
        {error && !fields.name && <Note tone="bad">{error}</Note>}
        <Button type="submit" disabled={busy}>Save and continue</Button>
      </form>
    </Page>
  );
}
