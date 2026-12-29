import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, messageOf } from './api';

const BUTTON = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-[20px] px-6 py-2.5 text-center text-lg leading-tight font-medium no-underline transition-colors disabled:cursor-default disabled:opacity-50';
const LOOK = {
  main: 'bg-ink text-white hover:bg-green',
  line: 'border border-ink text-ink hover:bg-white',
  warn: 'border border-brick text-brick hover:bg-blush',
};
type Look = keyof typeof LOOK;
export const Button = ({ look = 'main', className = '', type = 'button', ...p }: ComponentProps<'button'> & { look?: Look }) =>
  <button type={type} className={`${BUTTON} ${LOOK[look]} ${className}`} {...p} />;
export const LinkButton = ({ look = 'main', className = '', ...p }: ComponentProps<typeof Link> & { look?: Look }) =>
  <Link className={`${BUTTON} ${LOOK[look]} ${className}`} {...p} />;
export const TextButton = ({ className = '', ...p }: ComponentProps<'button'>) =>
  <button type="button" className={`min-h-11 font-medium text-green underline underline-offset-4 disabled:opacity-50 ${className}`} {...p} />;

export const Page = ({ title, action, children, narrow }: { title: string; action?: ReactNode; children: ReactNode; narrow?: boolean }) => {
  useTitle(title);
  return (
    <div className={`mx-auto w-full px-4 pt-8 pb-16 md:px-6 md:pt-12 ${narrow ? 'max-w-xl' : 'max-w-6xl'}`}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><h1>{title}</h1>{action}</div>
      {children}
    </div>
  );
};
export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | RentTent`; }, [title]);
}

export const Loading = ({ what = 'Loading' }: { what?: string }) => (
  <div role="status" className="mx-auto max-w-6xl px-4 py-12">
    <span className="text-soft">{what}…</span>
    <div className="mt-4 grid gap-4 md:grid-cols-3" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-3xl bg-stone" />)}</div>
  </div>
);
/** Brings the current tab into view in a row that scrolls sideways. */
export function useShowCurrent<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const row = ref.current;
    const now = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && now) row.scrollLeft = now.offsetLeft - row.offsetLeft - 16;
  }, [key]);
  return ref;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-3xl bg-stone px-5 py-10 md:px-10"><h2 className="mb-2">{title}</h2><div className="grid justify-items-start gap-4 text-soft">{children}</div></div>
);
export const Failed = ({ error, retry }: { error: ApiError; retry: () => void }) => (
  <div role="alert" className="rounded-3xl bg-blush px-5 py-8"><h2 className="mb-2">{error.status === 404 ? 'Not found' : 'That didn’t load'}</h2>
    <p className="mb-4">{error.message}</p>{error.status !== 404 && <Button onClick={retry}>Try again</Button>}</div>
);
export const Note = ({ tone = 'plain', children, className = '' }: { tone?: 'plain' | 'good' | 'bad'; children: ReactNode; className?: string }) => (
  <div role={tone === 'bad' ? 'alert' : undefined} className={`rounded-2xl px-4 py-3 ${{ plain: 'bg-stone', good: 'bg-leaf', bad: 'bg-blush text-brick' }[tone]} ${className}`}>{children}</div>
);
export const Tag = ({ tone = 'plain', children }: { tone?: 'plain' | 'good' | 'bad' | 'wait'; children: ReactNode }) => (
  <span className={`inline-block rounded-xl px-3 py-1 text-[15px] leading-tight font-medium ${{ plain: 'bg-stone text-ink', good: 'bg-leaf text-green', bad: 'bg-blush text-brick', wait: 'border border-ink bg-white text-ink' }[tone]}`}>{children}</span>
);
export const DemoTag = () => <span className="rounded-xl bg-ink px-2.5 py-1 text-sm leading-tight font-medium text-white">Demo</span>;
export const Tick = () => (
  <svg viewBox="0 0 20 20" className="mt-0.5 size-5 flex-none" aria-hidden="true"><circle cx="10" cy="10" r="10" className="fill-green" /><path d="m5.500 10.300 3 3 6-6.500" fill="none" stroke="white" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const INPUT = 'w-full min-h-12 rounded-2xl border border-soft bg-white px-3 text-[17px] aria-invalid:border-2 aria-invalid:border-brick';
type FieldProps = { label: string; hint?: ReactNode; error?: string };
function Wrap({ label, hint, error, id, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-base text-soft">{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} className="font-semibold text-brick">{error}</p>}
    </div>
  );
}
function useField({ hint, error }: FieldProps) {
  const id = useId();
  return { id, className: INPUT, 'aria-invalid': error ? true : undefined, 'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined } as const;
}
export function Field({ label, hint, error, ...p }: FieldProps & ComponentProps<'input'>) {
  const f = useField({ label, hint, error });
  return <Wrap {...{ label, hint, error }} id={f.id}><input {...f} {...p} /></Wrap>;
}
export function Area({ label, hint, error, ...p }: FieldProps & ComponentProps<'textarea'>) {
  const f = useField({ label, hint, error });
  return <Wrap {...{ label, hint, error }} id={f.id}><textarea rows={4} {...f} className={`${INPUT} py-2.5`} {...p} /></Wrap>;
}
/** `bar` is the underlined look used on the yellow search bar. */
export function Select({ label, hint, error, children, bar, ...p }: FieldProps & { bar?: boolean } & ComponentProps<'select'>) {
  const f = useField({ label, hint, error });
  return <Wrap {...{ label, hint, error }} id={f.id}><select {...f} {...p} className={bar ? 'min-h-11 w-full border-b-2 border-ink bg-transparent text-xl' : INPUT}>{children}</select></Wrap>;
}
export const Check = ({ label, ...p }: { label: ReactNode } & ComponentProps<'input'>) => (
  <label className="flex min-h-11 items-center gap-3 py-1.5 leading-snug"><input type="checkbox" {...p} /><span>{label}</span></label>
);
/** A row of choices where one is picked. */
export function Choice<T extends string>({ label, name, options, value, onChange, error }: {
  label: string; name: string; options: Record<T, string> | [T, string][]; value: T | null | undefined; onChange: (v: T) => void; error?: string;
}) {
  const list = Array.isArray(options) ? options : Object.entries(options) as [T, string][];
  return (
    <fieldset><legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">{list.map(([v, text]) => (
        <label key={v} className="relative flex min-h-11 items-center rounded-2xl border border-soft bg-white px-3 has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-green">
          <input type="radio" className="absolute opacity-0" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />{text}</label>
      ))}</div>
      {error && <p className="mt-1.5 font-semibold text-brick">{error}</p>}
    </fieldset>
  );
}

/** Runs one action at a time and keeps its error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await action(); return true; } catch (e) {
      setError({ message: messageOf(e), fields: e instanceof ApiError ? e.fields : {} });
      return false;
    } finally { setBusy(false); }
  }
  return { busy, error: error?.message, fields: error?.fields ?? {}, run };
}
/** Prevents the page from reloading and hands over the form's values. */
export const onSubmit = (use: (values: Record<string, string>) => unknown) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  void use(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
};

/** Slides up from the bottom on phones and sits in the middle on larger screens. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[32px] bg-paper p-0 text-ink backdrop:bg-ink/60 md:mb-auto md:rounded-[32px]">
      {open && <div className="p-5 md:p-7">
        <div className="mb-5 flex items-start justify-between gap-4"><h2 id={id}>{title}</h2><TextButton onClick={onClose}>Close</TextButton></div>
        {children}
      </div>}
    </dialog>
  );
}
