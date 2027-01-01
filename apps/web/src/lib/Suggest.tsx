import { useGet } from './api';

type Suggestion = { label: string; why: string; set: Record<string, string>; homes: number };

/** Filters worth changing, worked out on our own server from the homes on the site. Nothing shows when there is nothing useful to say. */
export function Suggest({ filters, onPick }: { filters: string; onPick: (set: Record<string, string>) => void }) {
  const { data } = useGet<Suggestion[]>(`/suggest?${filters}`, true);
  if (!data?.length) return null;
  return (
    <section aria-label="Suggested filters" className="mb-6">
      <h3 className="mb-2">Try this</h3>
      <ul className="flex flex-wrap gap-2.5">{data.map((s) => (
        <li key={JSON.stringify(s.set)}><button type="button" onClick={() => onPick(s.set)} className="min-h-11 rounded-2xl border border-soft bg-white px-4 py-2 text-left leading-snug hover:border-ink hover:bg-leaf">
          <span className="font-medium">{s.label}</span><br /><span className="text-soft">Shows {s.why}</span></button></li>
      ))}</ul>
    </section>
  );
}
