import { Link, useSearchParams } from 'react-router';
import { useGet } from '../lib/api';
import { day, FOOD, FURNISHING, GENDER, KIND, plural, roomName, rupees } from '../lib/format';
import type { ComparedPg } from '../lib/types';
import { DemoTag, Empty, Failed, LinkButton, Loading, Page } from '../lib/ui';

export function Compare() {
  const [params] = useSearchParams();
  const ids = params.get('ids') ?? '';
  const { data, error, reload } = useGet<ComparedPg[]>(ids ? `/compare?${new URLSearchParams({ ids })}` : null, true);
  if (error) return <Page title="Compare homes"><Failed error={error} retry={reload} /></Page>;
  if (ids && !data) return <Page title="Compare homes"><Loading inPage what="Getting the homes" /></Page>;
  if (!data?.length) return <Page title="Compare homes"><Empty title="Nothing to compare"><p>Save the homes you like, then pick 2 or 3 of them.</p><LinkButton to="/saved">Saved homes</LinkButton></Empty></Page>;
  // Rooms come cheapest first. The one with a free bed is the useful one to compare.
  const room = (p: ComparedPg) => p.rooms.find((r) => r.availableBeds > 0) ?? p.rooms[0];
  const rows: [string, (p: ComparedPg) => React.ReactNode][] = [
    ['A month, all-in', (p) => <span className="text-3xl leading-none">{rupees(room(p).allInPaise)}</span>],
    ['Room', (p) => roomName(room(p))],
    ['Deposit', (p) => rupees(room(p).depositPaise)],
    ['Free now', (p) => (room(p).availableBeds ? plural(room(p).availableBeds, 'bed') : room(p).freeOn[0] ? `Expected ${day(room(p).freeOn[0])}` : 'Full')],
    ['Where', (p) => `${p.locality}, ${p.city}`],
    ['Kind', (p) => `${KIND[p.kind]}${p.furnishing ? `, ${FURNISHING[p.furnishing].toLowerCase()}` : ''}`],
    ['Who can stay', (p) => GENDER[p.genderType]],
    ['Food', (p) => FOOD[p.food]],
    ['Bathroom', (p) => (room(p).attachedBathroom ? 'Attached' : 'Shared')],
    ['Notice', (p) => plural(p.noticeDays, 'day')],
    ['Included', (p) => p.amenities.join(', ') || 'Nothing listed'],
    ['Trade licence checked', (p) => { const l = p.licences.find((x) => x.type === 'TRADE'); return l ? day(l.checkedAt) : 'No'; }],
    ['Reviews', (p) => (p.reviews ? plural(p.reviews, 'review') : 'None yet')],
  ];
  return (
    <Page title="Compare homes" action={<LinkButton look="line" to="/saved">Pick others</LinkButton>}>
      <p className="mb-4 text-soft">Each home shows its cheapest room with a free bed.</p>
      <div className="-mr-4 overflow-x-auto pr-4" tabIndex={0} role="region" aria-label="Comparison table">
        <table className="w-full border-collapse text-left [&_td]:min-w-32 [&_td]:py-3 [&_td]:pr-3 md:[&_td]:min-w-40 md:[&_td]:pr-5 [&_td]:align-top [&_th]:pr-3 [&_th]:align-top">
          <thead><tr className="border-b-2 border-ink"><td className="sticky left-0 z-10 bg-paper" /><>{data.map((p) => <th key={p.id} scope="col" className="min-w-32 py-3 font-normal"><Link className="text-xl underline underline-offset-4" to={`/home/${p.id}`}>{p.name}</Link>{p.isDemo && <><br /><DemoTag /></>}</th>)}</></tr></thead>
          <tbody>{rows.map(([label, get]) => <tr key={label} className="border-b border-line"><th scope="row" className="sticky left-0 z-10 w-24 min-w-20 bg-paper py-3 font-medium">{label}</th>{data.map((p) => <td key={p.id}>{get(p)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </Page>
  );
}
