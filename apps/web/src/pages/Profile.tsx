import { useState } from 'react';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import type { User } from '../lib/types';
import { Button, Field, Note, onSubmit, Page, useAction } from '../lib/ui';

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
    </Page>
  );
}
