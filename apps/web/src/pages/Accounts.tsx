import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { api, useGet } from '../lib/api';
import { dayTime } from '../lib/format';
import { homeOf, useSession } from '../lib/session';
import type { User } from '../lib/types';
import { Button, Choice, Empty, Failed, Field, LinkButton, Loading, Note, onSubmit, Page, useAction } from '../lib/ui';

/** Only ever returns to a page on this site. */
const back = (from: unknown) => (typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : null);

export function LogIn() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const { busy, error, fields, run } = useAction();
  if (user) return <Navigate to={back(state?.from) ?? homeOf(user.role)} replace />;
  return (
    <Page title="Log in" narrow>
      {state?.reset && <Note tone="good" className="mb-5">Your password is changed. Log in with the new one.</Note>}
      <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => setUser((await api<{ user: User }>('POST', '/auth/login', v)).user)))}>
        <Field label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" error={fields.password} />
        {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
        <Button type="submit" disabled={busy}>Log in</Button>
      </form>
      <p className="mt-5"><Link className="underline" to="/forgot-password">Forgot your password?</Link></p>
      <p className="mt-3">New here? <Link className="font-semibold underline" to="/signup" state={state}>Create an account</Link></p>
    </Page>
  );
}

export function SignUp() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const kind = params.get('as') === 'owner' ? 'owner' : 'tenant';
  const { busy, error, fields, run } = useAction();
  if (user) return <Navigate to={back(state?.from) ?? homeOf(user.role)} replace />;
  return (
    <Page title="Create an account" narrow>
      <form className="grid gap-5" noValidate onSubmit={onSubmit(({ name, email, phone, password }) =>
        run(async () => setUser((await api<{ user: User }>('POST', `/auth/signup/${kind}`, { name, email, phone, password })).user)))}>
        <Choice label="I want to" name="kind" value={kind} options={{ tenant: 'Find a PG', owner: 'List my PG' }} onChange={(as) => setParams({ as }, { replace: true, state })} />
        <Field label="Your name" name="name" autoComplete="name" error={fields.name} />
        <Field label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
        <Field label="Mobile number" name="phone" type="tel" autoComplete="tel" error={fields.phone}
          hint={kind === 'owner' ? 'Tenants see this only after you confirm their visit.' : 'The owner sees this only after they confirm your visit.'} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={fields.password} />
        {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
        <Button type="submit" disabled={busy}>Create account</Button>
      </form>
      <p className="mt-5">Already have an account? <Link className="font-semibold underline" to="/login" state={state}>Log in</Link></p>
    </Page>
  );
}

export function ForgotPassword() {
  const { busy, error, fields, run } = useAction();
  const [sent, setSent] = useState(false);
  return (
    <Page title="Reset your password" narrow>
      {sent ? <Note tone="good">If that email has an account, a reset link is on its way. It works for 30 minutes.
        {import.meta.env.DEV && <> On this computer, <Link className="underline" to="/emails">read it here</Link>.</>}</Note> : (
        <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => { await api('POST', '/auth/forgot-password', v); setSent(true); }))}>
          <Field label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
          {error && !fields.email && <Note tone="bad">{error}</Note>}
          <Button type="submit" disabled={busy}>Send reset link</Button>
        </form>
      )}
    </Page>
  );
}

export function ResetPassword() {
  const token = useLocation().hash.slice(1);
  const { setUser } = useSession();
  const { busy, error, fields, run } = useAction();
  const [done, setDone] = useState(false);
  if (done) return <Navigate to="/login" replace state={{ reset: true }} />;
  return (
    <Page title="Choose a new password" narrow>
      {!token ? <Note tone="bad">This link is incomplete. <Link className="underline" to="/forgot-password">Ask for a new one</Link>.</Note> : (
        <form className="grid gap-5" noValidate onSubmit={onSubmit(({ password }) => run(async () => { await api('POST', '/auth/reset-password', { token, password }); setUser(null); setDone(true); }))}>
          <Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={fields.password} />
          {error && !fields.password && <Note tone="bad">{error}</Note>}
          <Button type="submit" disabled={busy}>Save password</Button>
        </form>
      )}
    </Page>
  );
}

/** Development only: shows the emails that would have been sent. */
export function Emails() {
  const { data, error, reload } = useGet<{ to: string; subject: string; text: string; link: string; sentAt: string }[]>('/dev/emails');
  if (error) return <Page title="Emails"><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Loading />;
  return (
    <Page title="Emails" action={<Button look="line" onClick={reload}>Refresh</Button>}>
      <p className="mb-6 text-soft">These stay on this computer. Nothing is sent, and the list clears when the server restarts.</p>
      {!data.length ? <Empty title="No emails yet">Ask for a password reset or a visit and the email shows up here.</Empty> : (
        <ul className="grid gap-4">{data.map((m, i) => (
          <li key={i} className="rounded-xl border border-line p-5"><p className="text-soft">To {m.to}, {dayTime(m.sentAt)}</p><h3 className="my-1.5">{m.subject}</h3><p className="mb-3">{m.text}</p>
            <LinkButton look="line" to={m.link.replace(/^https?:\/\/[^/]+/, '')}>Open link</LinkButton></li>
        ))}</ul>
      )}
    </Page>
  );
}
