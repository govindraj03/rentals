import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import type { User } from '../lib/types';
import { Button, Field, LinkButton, Note, onSubmit, Page, Sheet, useAction } from '../lib/ui';

export function Profile() {
  const { user, setUser } = useSession();
  const details = useAction(), secret = useAction();
  const [saved, setSaved] = useState<'details' | 'password' | null>(null);
  if (!user) return null;
  return (
    <Page title="Profile" narrow>
      <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => { setSaved(null); void details.run(async () => { setUser((await api<{ user: User }>('PUT', '/auth/profile', v)).user); setSaved('details'); }); })}>
        <h2>Your details</h2>
        <Field label="Your name" name="name" autoComplete="name" defaultValue={user.name} error={details.fields.name} hint="Others see only your first name until a visit is confirmed." />
        <Field label="Mobile number" name="phone" type="tel" autoComplete="tel" defaultValue={user.phone} error={details.fields.phone} />
        <p>Email: {user.email}</p>
        {details.error && !Object.keys(details.fields).length && <Note tone="bad">{details.error}</Note>}
        <div role="status">{saved === 'details' && <Note tone="good">Saved.</Note>}</div>
        <Button type="submit" disabled={details.busy}>Save details</Button>
      </form>
      <form className="mt-12 grid gap-5" noValidate onSubmit={(e) => { const form = e.currentTarget; onSubmit((v) => { setSaved(null); void secret.run(async () => { await api('POST', '/auth/password', v); form.reset(); setSaved('password'); }); })(e); }}>
        <h2>Change password</h2>
        <Field label="Current password" name="current" type="password" autoComplete="current-password" error={secret.fields.current} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={secret.fields.password} />
        {secret.error && !Object.keys(secret.fields).length && <Note tone="bad">{secret.error}</Note>}
        <div role="status">{saved === 'password' && <Note tone="good">Password changed. Your other devices are logged out.</Note>}</div>
        <Button type="submit" look="line" disabled={secret.busy}>Change password</Button>
      </form>
      {user.role !== 'ADMIN' && <DeleteAccount owner={user.role === 'OWNER'} />}
    </Page>
  );
}

function DeleteAccount({ owner }: { owner: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const act = useAction();
  return (
    <section className="mt-12 grid justify-items-start gap-5">
      <h2>Delete account</h2>
      <p>This takes you off RentTent for good. We keep a private record for safety.</p>
      <Button look="warn" onClick={() => setOpen(true)}>Delete my account</Button>
      <Sheet title="Delete your account?" open={open} onClose={() => setOpen(false)}>
        <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => act.run(async () => { await api('POST', '/account/delete', v); navigate('/goodbye', { replace: true, state: { left: true } }); }))}>
          <div><h3>What happens</h3><ul className="mt-2 grid list-disc gap-1.5 pl-5">
            <li>Nobody can log in to this account again</li>
            <li>{owner ? 'Your homes leave the site straight away' : 'You leave roommates and the hub, and your events are cancelled'}</li>
            <li>Visits coming up are cancelled, and {owner ? 'the tenants are' : 'the owner is'} told</li>
            <li>Other people see “Deleted account” instead of your name, and not your number</li>
          </ul></div>
          <div><h3>What we keep</h3>
            <p className="mt-2">For everyone’s safety we keep a private record: your name, email, mobile number, visits, messages{owner ? ', and your homes with their photos and licences' : ', reviews, and roommate and hub details'}. Only RentTent’s admin can see who you were.</p>
            <p className="mt-2">Messages you sent stay with the person you wrote to{!owner && ', and your reviews stay without a name'}.</p></div>
          <p className="font-medium">We can’t open the account again.</p>
          <Field label="Your password" name="password" type="password" autoComplete="current-password" error={act.fields.password} />
          {act.error && !act.fields.password && <Note tone="bad">{act.error}</Note>}
          <div className="flex flex-wrap gap-3"><Button type="submit" look="warn" disabled={act.busy}>Delete for good</Button><Button look="line" onClick={() => setOpen(false)}>Keep my account</Button></div>
        </form>
      </Sheet>
    </section>
  );
}

/** Logs out here rather than on the profile page, which would send them to log in before this page could open. */
export function Goodbye() {
  const { setUser } = useSession();
  const left = useLocation().state?.left === true;
  useEffect(() => { if (left) setUser(null); }, [left, setUser]);
  if (!left) return <Navigate to="/" replace />;
  return (
    <Page title="Your account is deleted" narrow>
      <p className="mb-6">You are off RentTent, and nobody can log in to your account. For safety we keep a private record that only our admin can see. You can register again at any time, as a new person.</p>
      <LinkButton to="/">Go to the home page</LinkButton>
    </Page>
  );
}
