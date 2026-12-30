import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, useGet } from './api';
import { useSession } from './session';
import { Button, Field, Note, useAction } from './ui';

export type Read = { filters: Record<string, string>; missed: string[]; by: 'AI' | 'WORDS' };
/** What the search page needs to explain filters that were set for someone. */
export type Asked = { text: string; missed: string[]; by: Read['by'] };

/** Said wherever someone types in their own words. It names AI only when AI really reads it. */
export function useReader() {
  const { data } = useGet<{ ai: boolean }>('/ask');
  return data?.ai ? 'AI (Claude, by Anthropic) reads this. Leave out private details.' : undefined;
}

export function Ask({ start = '', className = '' }: { start?: string; className?: string }) {
  const [text, setText] = useState(start);
  const { busy, error, fields, run } = useAction();
  const { user } = useSession();
  const navigate = useNavigate();
  const reader = useReader();
  return (
    <form aria-label="Say what you want" noValidate className={`rounded-3xl bg-white p-5 md:px-10 md:py-7 ${className}`} onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const { filters, ...asked } = await api<Read>('POST', '/ask', { text });
      navigate(`/search?${new URLSearchParams(filters)}`, { state: { asked: { text, ...asked } satisfies Asked } });
    }); }}>
      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end md:gap-6">
        <Field label="Say what you want in your own words" maxLength={300} enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} error={fields.text} />
        <Button type="submit" disabled={busy}>{busy ? 'Reading…' : 'Find it for me'}</Button>
      </div>
      <p className="mt-2 text-soft">For example: single room near Manyata under 12,000 with veg food. {reader}</p>
      {error && !fields.text && <Note tone="bad" className="mt-3">{error}</Note>}
      {user?.role === 'TENANT' && <p className="mt-2"><Link className="font-medium text-green underline underline-offset-4" to="/picks">See homes picked for you</Link></p>}
    </form>
  );
}
