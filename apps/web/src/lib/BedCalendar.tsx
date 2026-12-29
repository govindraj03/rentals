import { useState } from 'react';
import { day, today } from './format';
import type { Room } from './types';
import { TextButton } from './ui';

const MONTHS = 6;
const name = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(d);

/** How many beds should be free on each day, from the beds free now and the dates people have said they will leave. */
export function BedCalendar({ room }: { room: Room }) {
  const [ahead, setAhead] = useState(0);
  const now = today();
  const first = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 + ahead, 1));
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array.from({ length: (first.getUTCDay() + 6) % 7 }, () => null), ...Array.from({ length: days }, (_, i) => new Date(first.getTime() + i * 86_400_000).toISOString().slice(0, 10))];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => Array.from({ length: 7 }, (_, j) => cells[i * 7 + j] ?? null));
  const free = (d: string) => room.availableBeds + room.freeOn.filter((f) => f <= d).length;
  return (
    <div className="rounded-3xl bg-white p-3 md:p-5">
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <TextButton disabled={ahead === 0} onClick={() => setAhead(ahead - 1)} aria-label="Month before">Before</TextButton>
        <h3 aria-live="polite">{name(first, { month: 'long', year: 'numeric' })}</h3>
        <TextButton disabled={ahead === MONTHS - 1} onClick={() => setAhead(ahead + 1)} aria-label="Month after">After</TextButton>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-1 text-center"><caption className="sr-only">Beds free on each day</caption>
        <thead><tr>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <th key={d} className="text-sm font-normal text-soft">{d}</th>)}</tr></thead>
        <tbody>{weeks.map((w, i) => <tr key={i}>{w.map((d, j) => {
          if (!d) return <td key={j} />;
          const past = d < now, n = free(d);
          return <td key={j} aria-label={past ? undefined : `${day(d)}: ${n ? `${n} free` : 'full'}`} className={`h-12 rounded-xl leading-tight ${past ? 'text-soft' : n ? 'bg-leaf text-ink' : 'bg-stone text-ink'}`}>{Number(d.slice(8))}{!past && <><br /><span className="text-[13px]">{n ? `${n} free` : 'Full'}</span></>}</td>;
        })}</tr>)}</tbody></table>
      <p className="mt-2 px-1 text-[15px] text-soft">Later dates come from people who have said they will leave. They can change, so ask the owner.</p>
    </div>
  );
}
