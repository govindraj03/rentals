import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useGet } from '../lib/api';
import { Ask, type Asked } from '../lib/Ask';
import { CITIES, cityOf } from '../lib/cities';
import { AMENITIES, FURNISHING, KIND, plural, rupees, today } from '../lib/format';
import { Cards } from '../lib/pg';
import { Suggest } from '../lib/Suggest';
import { useSession } from '../lib/session';
import type { PgCard } from '../lib/types';
import { Button, Check, Choice, Empty, Failed, Field, Loading, onSubmit, Select, Sheet, TextButton, useTitle } from '../lib/ui';
import { BUDGETS } from './Home';

const KEYS = ['city', 'locality', 'max', 'sharing', 'gender', 'food', 'ac', 'available', 'min', 'kind', 'furnishing', 'has', 'by', 'q'];

export function Search() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const { user } = useSession();
  const asked = (useLocation().state as { asked?: Asked } | null)?.asked;
  // Only our own filters go to the API, so a link with tracking codes on it still works.
  const active = KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : []));
  const { data, error, loading, reload } = useGet<PgCard[]>(`/properties?${new URLSearchParams(active)}`, true);
  const locality = params.get('locality');
  // A shared link may name only the area.
  const city = params.get('city') ?? cityOf(locality) ?? '';
  const known = CITIES[city];
  const title = `Homes in ${!known ? 'India' : locality && known.areas.includes(locality) ? `${locality}, ${city}` : city}`;
  useTitle(title);
  const set = (key: string, value: string) => setParams((old) => { const p = new URLSearchParams(old); if (value) p.set(key, value); else p.delete(key); return p; }, { replace: true });
  const setCity = (value: string) => setParams((old) => { const p = new URLSearchParams(old); p.delete('locality'); if (value) p.set('city', value); else p.delete('city'); return p; }, { replace: true });
  const clear = () => setParams({}, { replace: true });
  const get = (key: string) => params.get(key) ?? '';
  const max = Number(get('max'));

  const min = Number(get('min'));
  const has = get('has').split(',').filter(Boolean);
  const prices = (now: number) => [...new Set([...BUDGETS, ...(now > 0 ? [now] : [])])].sort((a, b) => a - b).map((b) => <option key={b} value={b}>{rupees(b * 100)}</option>);

  const place = (
    <>
      <div className="col-span-full"><Field key={get('q')} label="PIN code, landmark, office or college" name="q" type="search" enterKeyHint="search" maxLength={80} defaultValue={get('q')} onBlur={(e) => { if (e.target.value.trim() !== get('q')) set('q', e.target.value.trim()); }} className="min-h-11 w-full border-b-2 border-ink bg-transparent text-xl" /></div>
      <Select bar label="City" value={city} onChange={(e) => setCity(e.target.value)}><option value="">All cities</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
      <Select bar label="Locality" value={get('locality')} disabled={!known} onChange={(e) => set('locality', e.target.value)}><option value="">{known ? 'Anywhere' : 'Choose a city'}</option>{known?.areas.map((l) => <option key={l}>{l}</option>)}</Select>
      <Select bar label="Highest all-in price" value={get('max')} onChange={(e) => set('max', e.target.value)}><option value="">Any price</option>{prices(max)}</Select>
    </>
  );
  const more = (id: string) => (
    <div className="grid gap-6">
      <Choice label="Sharing" name={`${id}s`} value={get('sharing')} onChange={(v) => set('sharing', v)} options={[['', 'Any'], ['1', 'Single'], ['2', '2'], ['3', '3'], ['4', '4']]} />
      <Choice label="Who can stay" name={`${id}g`} value={get('gender')} onChange={(v) => set('gender', v)} options={[['', 'Any'], ['WOMEN', 'Women only'], ['MEN', 'Men only'], ['COLIVING', 'Co-living']]} />
      <Choice label="Food" name={`${id}f`} value={get('food')} onChange={(v) => set('food', v)} options={[['', 'Any'], ['VEG', 'Veg only'], ['BOTH', 'Veg and non-veg'], ['NONE', 'No food']]} />
      <Check label="AC room" checked={get('ac') === '1'} onChange={(e) => set('ac', e.target.checked ? '1' : '')} />
      <Field label="Moving in by" type="date" min={today()} max={today(365)} value={get('by')} onChange={(e) => set('by', e.target.value)} />
      <Select label="Lowest all-in price" value={get('min')} onChange={(e) => set('min', e.target.value)}><option value="">Any price</option>{prices(min)}</Select>
      <Select label="Kind of place" value={get('kind')} onChange={(e) => set('kind', e.target.value)}><option value="">Any</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      <Select label="Furniture" value={get('furnishing')} onChange={(e) => set('furnishing', e.target.value)}><option value="">Any</option>{Object.entries(FURNISHING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      <fieldset><legend className="font-medium">Must have</legend>{AMENITIES.map((a) => <Check key={a} label={a} checked={has.includes(a)} onChange={(e) => set('has', (e.target.checked ? [...has, a] : has.filter((x) => x !== a)).join(','))} />)}</fieldset>
    </div>
  );
  const extra = active.filter(([k]) => k !== 'city' && k !== 'locality' && k !== 'max' && k !== 'q' && k !== 'available').length;
  const count = data ? plural(data.length, 'home') : 'Homes';
  const freeOnly = get('available') === '1';
  const free = data?.filter((p) => p.room.availableBeds > 0).length ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 md:px-6 md:pt-12">
      <h1 className="mb-5">{title}</h1>
      <form aria-label="Place and price" className="grid grid-cols-2 items-end max-md:[&>:nth-child(4)]:col-span-2 gap-x-5 gap-y-4 rounded-[28px] bg-yellow p-5 md:gap-x-8 md:rounded-[40px] md:px-10 md:py-7 md:grid-cols-3" onSubmit={onSubmit(({ q }) => set('q', q.trim()))}>
        {place}<Button className="col-span-full lg:hidden" onClick={() => setOpen(true)}>More filters{extra > 0 && ` (${extra} on)`}</Button>
      </form>
      <Ask key={asked?.text} start={asked?.text} className="mt-4" />
      {asked && <div role="status" className="mt-4 rounded-3xl bg-leaf px-5 py-4">
        <p>We set the filters from what you wrote. Check them, and change any that are wrong.</p>
        {asked.missed.length > 0 && <p className="mt-1">We can’t filter by: {asked.missed.join(', ')}. Ask the owner on your visit.</p>}
        {user?.role === 'TENANT' && <p className="mt-1"><Link className="font-medium underline underline-offset-4" to="/picks" state={{ text: asked.text }}>Keep picking homes like this for me</Link></p>}
      </div>}
      <div className="lg:mt-8 lg:grid lg:grid-cols-[17rem_1fr] lg:gap-12">
        <form aria-label="More filters" className="hidden lg:block" onSubmit={(e) => e.preventDefault()}>{more('d')}</form>
        <section className="mt-6 lg:mt-0"><h2 className="sr-only">Results</h2>
          <div className="flex min-h-11 items-center justify-between gap-4"><p role="status">{loading ? 'Finding homes…' : error ? '' : !data?.length ? count : freeOnly ? `${count} with a free bed now, lowest price first` : `${count}, ${free || 'none'} with a free bed now. ${free && free < data.length ? 'Those come first, then lowest price' : 'Lowest price first'}`}</p>{active.length > 0 && <TextButton className="flex-none" onClick={clear}>Clear filters</TextButton>}</div>
          <div className="mb-5 w-fit rounded-2xl border border-soft bg-white px-4 has-checked:border-ink has-checked:bg-leaf"><Check label="Only homes with a free bed now" checked={freeOnly} onChange={(e) => set('available', e.target.checked ? '1' : '')} /></div>
          <Suggest filters={new URLSearchParams(active).toString()} onPick={(changes) => setParams((old) => { const p = new URLSearchParams(old); for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true })} />
          {error ? <Failed error={error} retry={reload} /> : !data ? <Loading what="Finding homes" /> : data.length ? <div className={loading ? 'opacity-60' : ''}><Cards pgs={data} /></div>
            : <Empty title="No home fits all of that"><p>Try a higher price, a nearby locality or fewer filters.</p>{freeOnly && <Button look="line" onClick={() => set('available', '')}>Include homes that are full</Button>}{active.length > 0 && <Button onClick={clear}>Clear filters</Button>}</Empty>}
        </section>
      </div>
      <Sheet title="More filters" open={open} onClose={() => setOpen(false)}>{more('m')}<Button className="mt-6 w-full" onClick={() => setOpen(false)}>Show {count}</Button></Sheet>
    </div>
  );
}
