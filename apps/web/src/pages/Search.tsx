import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useGet } from '../lib/api';
import { CITIES, cityOf } from '../lib/cities';
import { plural, rupees } from '../lib/format';
import { Cards } from '../lib/pg';
import type { PgCard } from '../lib/types';
import { Button, Check, Choice, Empty, Failed, Loading, Select, Sheet, TextButton, useTitle } from '../lib/ui';
import { BUDGETS } from './Home';

const KEYS = ['city', 'locality', 'max', 'sharing', 'gender', 'food', 'ac', 'available'];

export function Search() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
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

  const place = (
    <>
      <Select bar label="City" value={city} onChange={(e) => setCity(e.target.value)}><option value="">All cities</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
      <Select bar label="Locality" value={get('locality')} disabled={!known} onChange={(e) => set('locality', e.target.value)}><option value="">{known ? 'Anywhere' : 'Choose a city'}</option>{known?.areas.map((l) => <option key={l}>{l}</option>)}</Select>
      <Select bar label="Highest all-in price" value={get('max')} onChange={(e) => set('max', e.target.value)}><option value="">Any price</option>
        {[...new Set([...BUDGETS, ...(max > 0 ? [max] : [])])].sort((a, b) => a - b).map((b) => <option key={b} value={b}>{rupees(b * 100)}</option>)}</Select>
    </>
  );
  const more = (id: string) => (
    <div className="grid gap-6">
      <Choice label="Sharing" name={`${id}s`} value={get('sharing')} onChange={(v) => set('sharing', v)} options={[['', 'Any'], ['1', 'Single'], ['2', '2'], ['3', '3'], ['4', '4']]} />
      <Choice label="Who can stay" name={`${id}g`} value={get('gender')} onChange={(v) => set('gender', v)} options={[['', 'Any'], ['WOMEN', 'Women only'], ['MEN', 'Men only'], ['COLIVING', 'Co-living']]} />
      <Choice label="Food" name={`${id}f`} value={get('food')} onChange={(v) => set('food', v)} options={[['', 'Any'], ['VEG', 'Veg only'], ['BOTH', 'Veg and non-veg'], ['NONE', 'No food']]} />
      <div><Check label="AC room" checked={get('ac') === '1'} onChange={(e) => set('ac', e.target.checked ? '1' : '')} /><Check label="Has a free bed now" checked={get('available') === '1'} onChange={(e) => set('available', e.target.checked ? '1' : '')} /></div>
    </div>
  );
  const extra = active.filter(([k]) => k !== 'city' && k !== 'locality' && k !== 'max').length;
  const count = data ? plural(data.length, 'home') : 'Homes';

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 md:px-6 md:pt-12">
      <h1 className="mb-5">{title}</h1>
      <form aria-label="Place and price" className="grid grid-cols-2 items-end max-md:[&>:nth-child(3)]:col-span-2 gap-x-5 gap-y-4 rounded-[28px] bg-yellow p-5 md:gap-x-8 md:rounded-[40px] md:px-10 md:py-7 md:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
        {place}<Button className="col-span-full lg:hidden" onClick={() => setOpen(true)}>More filters{extra > 0 && ` (${extra} on)`}</Button>
      </form>
      <div className="lg:mt-8 lg:grid lg:grid-cols-[17rem_1fr] lg:gap-12">
        <form aria-label="More filters" className="hidden lg:block" onSubmit={(e) => e.preventDefault()}>{more('d')}</form>
        <section className="mt-6 lg:mt-0"><h2 className="sr-only">Results</h2>
          <div className="mb-4 flex min-h-11 items-center justify-between gap-4"><p role="status">{loading ? 'Finding homes…' : error ? '' : `${count}${data?.length ? ', free beds first, then lowest price' : ''}`}</p>{active.length > 0 && <TextButton onClick={clear}>Clear filters</TextButton>}</div>
          {error ? <Failed error={error} retry={reload} /> : !data ? <Loading what="Finding homes" /> : data.length ? <div className={loading ? 'opacity-60' : ''}><Cards pgs={data} /></div>
            : <Empty title="No home fits all of that"><p>Try a higher price, a nearby locality or fewer filters.</p>{active.length > 0 && <Button onClick={clear}>Clear filters</Button>}</Empty>}
        </section>
      </div>
      <Sheet title="More filters" open={open} onClose={() => setOpen(false)}>{more('m')}<Button className="mt-6 w-full" onClick={() => setOpen(false)}>Show {count}</Button></Sheet>
    </div>
  );
}
