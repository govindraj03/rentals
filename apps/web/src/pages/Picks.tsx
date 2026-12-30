import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, useGet } from '../lib/api';
import { useReader } from '../lib/Ask';
import { Card } from '../lib/pg';
import type { PgCard } from '../lib/types';
import { Area, Button, Empty, Failed, LinkButton, Loading, Note, Page, TextButton, Tick, useAction } from '../lib/ui';

export type Pick = { card: PgCard; good: string[]; off: string[]; more: number };
export type MyPicks = { wish: { text: string; missed: string[]; by: 'AI' | 'WORDS'; filters: Record<string, string> } | null; picks: Pick[] };

/** The homes picked for someone, each with a way to say it isn't for them. `onChange` loads the picks again. */
export function PickCards({ picks, onChange }: { picks: Pick[]; onChange: () => void }) {
  const [hidden, setHidden] = useState<{ id: string; name: string } | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const { busy, error, run } = useAction();
  // The button that was pressed goes away with its card, so the next useful one takes over.
  useEffect(() => { if (hidden) undo.current?.focus({ preventScroll: true }); }, [hidden]);
  const hide = (pg: PgCard) => run(async () => { await api('PUT', `/picks/hidden/${pg.id}`); setHidden({ id: pg.id, name: pg.name }); onChange(); });
  const bringBack = () => run(async () => { await api('DELETE', `/picks/hidden/${hidden!.id}`); setHidden(null); onChange(); });
  return (
    <div>
      {picks.length ? <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{picks.map(({ card, good, off, more }, i) => (
        <Card key={card.id} pg={card} eager={i < 3}>
          <div className="mb-1 rounded-2xl bg-white px-4 py-3">
            {good.length > 0 && <ul aria-label="What fits">{good.map((g) => <li key={g} className="flex gap-2 text-green"><Tick />{g}</li>)}</ul>}
            {off.length > 0 && <p className={good.length ? 'mt-1 text-soft' : 'text-soft'}>But: {off.join('. ')}{more > 0 && `. And ${more} more ${more === 1 ? 'thing doesn’t' : 'things don’t'} fit`}</p>}
          </div>
          {/* Above the link that covers the whole card. */}
          <TextButton className="relative z-10" aria-label={`Not for me: ${card.name}`} disabled={busy} onClick={() => hide(card)}>Not for me</TextButton>
        </Card>
      ))}</ul> : <Empty title="Nothing suits you right now">New homes show up here by themselves. You can also change what you asked for, with a wider area or a higher price.</Empty>}
      <div role="status" className={hidden || error ? 'sticky bottom-3 z-20 mt-6' : ''}>
        {hidden && !error && <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-2xl bg-ink px-4 py-2 text-white"><span className="min-w-0 wrap-anywhere">We won’t pick {hidden.name} again.</span>
          <button ref={undo} type="button" className="min-h-11 font-medium underline underline-offset-4 focus-visible:outline-white" disabled={busy} onClick={bringBack}>Undo</button></div>}
        {error && <Note tone="bad">{error}</Note>}
      </div>
    </div>
  );
}

type HiddenHome = { id: string; name: string; locality: string; city: string };
function Hidden({ homes, onChange }: { homes: HiddenHome[]; onChange: () => void }) {
  const { busy, error, run } = useAction();
  if (!homes.length) return null;
  return (
    <section className="mt-14 max-w-2xl"><h2>Not for you</h2>
      <p className="mt-1 text-soft">We don’t pick these. You can still find them in search.</p>
      {error && <Note tone="bad" className="mt-3">{error}</Note>}
      <ul className="mt-3">{homes.map((h) => (
        <li key={h.id} className="flex items-center justify-between gap-4 border-b border-line py-2">
          <span className="min-w-0 wrap-anywhere"><Link to={`/home/${h.id}`} className="font-medium underline-offset-4 hover:underline">{h.name}</Link><br /><span className="text-soft">{h.locality}, {h.city}</span></span>
          <TextButton className="flex-none" aria-label={`Bring back ${h.name}`} disabled={busy} onClick={() => run(async () => { await api('DELETE', `/picks/hidden/${h.id}`); onChange(); })}>Bring back</TextButton>
        </li>
      ))}</ul>
    </section>
  );
}

function Wanted({ start, saved, onDone, onCancel }: { start: string; saved: boolean; onDone: () => void; onCancel?: () => void }) {
  const [text, setText] = useState(start);
  const { busy, error, fields, run } = useAction();
  const reader = useReader();
  return (
    <form className="grid max-w-2xl gap-4" noValidate onSubmit={(e) => { e.preventDefault(); void run(async () => { await api('PUT', '/picks', { text }); onDone(); }); }}>
      <Area label="What are you looking for?" rows={4} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} error={fields.text} hint={`City, price, room, food, dates, and what you want nearby. ${reader ?? ''}`} />
      {error && !fields.text && <Note tone="bad">{error}</Note>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{busy ? 'Reading…' : saved ? 'Save' : 'Pick homes for me'}</Button>{onCancel && <Button look="line" onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

export function Picks() {
  const { data, error, reload } = useGet<MyPicks>('/picks', true);
  const { data: hidden, error: hiddenError, reload: reloadHidden } = useGet<HiddenHome[]>('/picks/hidden', true);
  const from = (useLocation().state as { text?: string } | null)?.text;
  const navigate = useNavigate();
  const [editing, setEditing] = useState(from !== undefined);
  const act = useAction();
  if (error) return <Page title="Picked for you"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Page title="Picked for you"><Loading what="Finding homes" /></Page>;
  const { wish, picks } = data;
  const both = () => { reload(); reloadHidden(); };
  // Drops the words that came from the search page, so loading this page again doesn't open the form again.
  const close = () => { setEditing(false); if (from !== undefined) void navigate('/picks', { replace: true }); };
  if (!wish || editing) return (
    <Page title="Picked for you">
      <p className="mb-6 max-w-2xl text-xl">Tell us once. Homes that suit you will wait here and on the first page, and change by themselves as beds fill and free up.</p>
      <Wanted start={from ?? wish?.text ?? ''} saved={!!wish} onDone={() => { close(); reload(); }} onCancel={wish ? close : undefined} />
    </Page>
  );
  const forget = () => act.run(async () => { await api('DELETE', '/picks'); }).then((done) => { if (done) reload(); });
  return (
    <Page title="Picked for you" action={<LinkButton look="line" to={`/search?${new URLSearchParams(wish.filters)}`}>See exact matches</LinkButton>}>
      <section className="mb-10 max-w-2xl"><h2 className="sr-only">What you asked for</h2>
        <p className="whitespace-pre-line wrap-anywhere">You asked for: {wish.text}</p>
        {wish.missed.length > 0 && <p className="mt-1 text-soft">We can’t check: {wish.missed.join(', ')}. Ask the owner.</p>}
        {act.error && <Note tone="bad" className="mt-3">{act.error}</Note>}
        <div className="mt-3 flex flex-wrap gap-3"><Button look="line" onClick={() => setEditing(true)}>Change this</Button><Button look="line" disabled={act.busy} onClick={forget}>Delete this</Button></div>
      </section>
      {picks.length > 0 && <h2 className="mb-4">Best fit first</h2>}
      <PickCards picks={picks} onChange={both} />
      {hiddenError && !hidden ? <div className="mt-14"><Failed error={hiddenError} retry={reloadHidden} /></div> : <Hidden homes={hidden ?? []} onChange={both} />}
    </Page>
  );
}
