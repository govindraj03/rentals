import { useState } from 'react';
import { useLocation } from 'react-router';
import { api, useGet } from '../lib/api';
import { useReader } from '../lib/Ask';
import { Card } from '../lib/pg';
import type { PgCard } from '../lib/types';
import { Area, Button, Empty, Failed, LinkButton, Loading, Note, Page, Tick, useAction } from '../lib/ui';

export type Pick = { card: PgCard; good: string[]; off: string[] };
export type MyPicks = { wish: { text: string; missed: string[]; by: 'AI' | 'WORDS'; filters: Record<string, string> } | null; picks: Pick[] };

export const PickCards = ({ picks }: { picks: Pick[] }) => (
  <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{picks.map(({ card, good, off }, i) => (
    <Card key={card.id} pg={card} eager={i < 3}>
      <div className="mb-1 rounded-2xl bg-white px-4 py-3">
        <ul aria-label="What fits">{good.map((g) => <li key={g} className="flex gap-2 text-green"><Tick />{g}</li>)}</ul>
        {off.length > 0 && <p className="mt-1 text-soft">But: {off.join('. ')}</p>}
      </div>
    </Card>
  ))}</ul>
);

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
  const from = (useLocation().state as { text?: string } | null)?.text;
  const [editing, setEditing] = useState(from !== undefined);
  const act = useAction();
  if (error) return <Page title="Picked for you"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading what="Finding homes" />;
  const { wish, picks } = data;
  if (!wish || editing) return (
    <Page title="Picked for you">
      <p className="mb-6 max-w-2xl text-xl">Tell us once. Homes that suit you will wait here and on the first page, and change by themselves as beds fill and free up.</p>
      <Wanted start={from ?? wish?.text ?? ''} saved={!!wish} onDone={() => { setEditing(false); reload(); }} onCancel={wish ? () => setEditing(false) : undefined} />
    </Page>
  );
  const forget = () => act.run(async () => { await api('DELETE', '/picks'); }).then(reload);
  return (
    <Page title="Picked for you" action={<LinkButton look="line" to={`/search?${new URLSearchParams(wish.filters)}`}>See exact matches</LinkButton>}>
      <section className="mb-10 max-w-2xl"><h2 className="sr-only">What you asked for</h2>
        <p className="whitespace-pre-line">You asked for: {wish.text}</p>
        {wish.missed.length > 0 && <p className="mt-1 text-soft">We can’t check: {wish.missed.join(', ')}. Ask the owner.</p>}
        {act.error && <Note tone="bad" className="mt-3">{act.error}</Note>}
        <div className="mt-3 flex flex-wrap gap-3"><Button look="line" onClick={() => setEditing(true)}>Change this</Button><Button look="line" disabled={act.busy} onClick={forget}>Delete this</Button></div>
      </section>
      <h2 className="mb-4">Best fit first</h2>
      {picks.length ? <PickCards picks={picks} /> : <Empty title="Nothing suits you yet">New homes show up here by themselves. You can also ask for a wider area or a higher price.</Empty>}
    </Page>
  );
}
