import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, useGet } from '../lib/api';
import { dayTime } from '../lib/format';
import { Report } from '../lib/Report';
import { Area, Button, Empty, Failed, LinkButton, Loading, Note, Page, Tag, TextButton, useAction } from '../lib/ui';

type ChatRow = { id: string; with: string; about: string | null; lastAt: string; last: { text: string; mine: boolean }; unread: number };
type Chat = {
  id: string; with: string; property: { id: string; name: string } | null; allowed: boolean; contacts: boolean; closed: 'me' | 'them' | null;
  messages: { id: string; text: string; createdAt: string; mine: boolean }[];
};

export function Messages() {
  const { data, error, reload } = useGet<ChatRow[]>('/chats', true);
  if (error) return <Page title="Messages" narrow><Failed error={error} retry={reload} /></Page>;
  if (!data) return <Page title="Messages" narrow><Loading inPage what="Getting your messages" /></Page>;
  return (
    <Page title="Messages" narrow>
      <h2 className="sr-only">Conversations</h2>
      {!data.length ? <Empty title="No messages yet">Once a visit is asked for, the tenant and the owner can write to each other from their visits page.</Empty> : (
        <ul className="grid gap-3">{data.map((c) => (
          <li key={c.id} className="relative rounded-3xl bg-white p-4 md:p-5">
            <div className="flex items-start justify-between gap-3"><h3><Link className="after:absolute after:inset-0 after:rounded-3xl" to={`/messages/${c.id}`}>{c.with}</Link></h3>{c.unread > 0 && <span className="flex-none"><Tag tone="good">{c.unread} new</Tag></span>}</div>
            <p className="text-soft">{c.about ? `About ${c.about}. ` : 'Roommate. '}{dayTime(c.lastAt)}</p>
            <p className="mt-1 line-clamp-2">{c.last.mine && 'You: '}{c.last.text}</p>
          </li>
        ))}</ul>
      )}
    </Page>
  );
}

export function Conversation() {
  const { id } = useParams();
  const { data: chat, error, reload } = useGet<Chat>(`/chats/${id}`, true);
  const [text, setText] = useState('');
  const { busy, error: problem, fields, run } = useAction();
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const last = chat?.messages.at(-1);
  const lastId = last?.id;
  const theirs = !!last && !last.mine;
  useEffect(() => {
    if (!lastId) return;
    // Shows the newest message together with the box to answer in.
    end.current?.scrollIntoView({ block: 'nearest' });
    // Reading it here clears it from the count at the top. If this fails, it stays marked as new.
    if (theirs) api('PUT', `/chats/${id}/read`).catch(() => {});
  }, [id, lastId, theirs]);
  if (error) return <Page title="Messages" narrow><Failed error={error} retry={reload} />{error.status === 404 && <LinkButton look="line" className="mt-5" to="/messages">All messages</LinkButton>}</Page>;
  if (!chat || chat.id !== id) return <Page title="Messages" narrow><Loading inPage what="Opening the conversation" /></Page>;
  const close = (closed: boolean) => run(() => api('PUT', `/chats/${id}/closed`, { closed })).then(reload);
  return (
    <Page title={chat.with} narrow>
      <p className="-mt-4 mb-5">{chat.property ? <>About <Link className="underline" to={`/home/${chat.property.id}`}>{chat.property.name}</Link></> : 'You both agreed to talk about sharing a home.'}</p>
      {!chat.contacts && chat.allowed && <Note className="mb-5">Phone numbers and emails can be shared once the visit is confirmed.</Note>}
      <div role="log" aria-label="Messages"><ul className="grid gap-3">
        {!chat.messages.length && <li className="text-soft">Say hello, and ask what you’d like to know.</li>}
        {chat.messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-3xl px-4 py-2.5 ${m.mine ? 'justify-self-end bg-leaf' : 'justify-self-start bg-white'}`}>
            <p className="whitespace-pre-line"><span className="sr-only">{m.mine ? 'You' : chat.with}: </span>{m.text}</p><p className="text-[15px] text-soft">{dayTime(m.createdAt)}</p>
          </li>
        ))}
      </ul></div>
      {chat.closed || !chat.allowed ? <Note className="mt-6">{chat.closed === 'me' ? 'You closed this conversation.' : chat.closed ? `${chat.with} closed this conversation.` : 'This conversation ended with the visit.'}</Note> : (
        <form className="mt-6 grid gap-3" noValidate onSubmit={(e) => { e.preventDefault(); void run(async () => { await api('POST', `/chats/${id}/messages`, { text }); setText(''); reload(); }).then((ok) => { if (ok) box.current?.focus(); }); }}>
          <Area ref={box} label="Your message" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} error={fields.text} />
          <Button type="submit" disabled={busy}>Send</Button>
        </form>
      )}
      {problem && !fields.text && <Note tone="bad" className="mt-3">{problem}</Note>}
      <div ref={end} className="scroll-mb-4" />
      <div className="mt-6 flex flex-wrap gap-x-6">
        {chat.closed === 'me' ? <TextButton disabled={busy} onClick={() => close(false)}>Open it again</TextButton> : !chat.closed && <TextButton disabled={busy} onClick={() => close(true)}>Close conversation</TextButton>}
        <Report kind="CHAT" id={chat.id} label={`Report ${chat.with}`} title="Report this conversation" extra="We will read the last 20 messages here." />
      </div>
    </Page>
  );
}
