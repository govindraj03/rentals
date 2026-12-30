import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api } from './api';
import { useSession } from './session';
import { Area, Button, Note, onSubmit, Sheet, TextButton, useAction } from './ui';

/** Sends a problem to an admin. `extra` says what the admin will be able to read. */
export function Report({ kind, id, label, title, extra }: { kind: string; id: string; label: string; title: string; extra?: string }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const { busy, error, fields, run } = useAction();
  const thanks = useRef<HTMLParagraphElement>(null);
  // The sheet and its button are gone by now, so the keyboard and the screen reader go to the answer.
  useEffect(() => { if (sent) thanks.current?.focus(); }, [sent]);
  if (sent) return <p ref={thanks} tabIndex={-1} role="status">Thank you. A person on our team will read it.</p>;
  return (
    <>
      <TextButton onClick={() => (user ? setOpen(true) : navigate('/login', { state: { from: pathname } }))}>{label}</TextButton>
      <Sheet title={title} open={open} onClose={() => setOpen(false)}>
        <form className="grid gap-5" noValidate onSubmit={onSubmit(({ reason }) => run(async () => { await api('POST', '/reports', { kind, targetId: id, reason }); setSent(true); }))}>
          <p>Only our team sees this.{extra && ` ${extra}`}</p>
          <Area label="What is wrong?" name="reason" error={fields.reason} />
          {error && !fields.reason && <Note tone="bad">{error}</Note>}
          <Button type="submit" disabled={busy}>Send report</Button>
        </form>
      </Sheet>
    </>
  );
}
