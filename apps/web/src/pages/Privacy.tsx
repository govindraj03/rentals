import type { ReactNode } from 'react';
import { Note, Page } from '../lib/ui';

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-9"><h2 className="mb-3">{title}</h2>{children}</section>;
const List = ({ items }: { items: ReactNode[] }) => <ul className="grid list-disc gap-2 pl-5">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>;

/** Says only what the site really does. Change it together with the code. */
export const Privacy = () => (
  <Page title="How we use your details" narrow>
    <Note>This is a draft. It describes how RentTent works today, and will be checked by a lawyer before we open.</Note>
    <Part title="What we ask for"><List items={[
      <>Everyone: your name, email, mobile number and a password. We store the password scrambled, so nobody can read it, not even us.</>,
      <>Owners: your homes, prices, photos and licences.</>,
      <>Tenants: your visits, saved homes, reviews and messages. What you want in a home, roommate details and hub details only if you choose to add them.</>,
    ]} /></Part>
    <Part title="Who sees it"><List items={[
      <>Your full name and mobile number are shown to the owner or tenant only after a visit is confirmed. Until then they see your first name.</>,
      <>Licences are seen only by their owner and our admin.</>,
      <>Roommates and the hub show you to other tenants only if you turn them on. They see your first name, area and what you chose to share, never your exact position.</>,
      <>Reviews are public, without your name.</>,
      <>When we open, one company will run our server and another will send our emails. They will handle your details only to do that, and we will name them here.</>,
      <>Our admin can see accounts, homes, visits that led to a move-in, and anything that is reported. Your private messages are read only if one of you reports the conversation.</>,
    ]} /></Part>
    <Part title="What we don’t do"><List items={[
      <>We don’t sell your details or show adverts.</>,
      <>We don’t send your details to any AI company. Suggestions are worked out on our own server.</>,
      <>We don’t follow you around the web. We use one cookie, which keeps you logged in.</>,
      <>If you use your location in the hub, your phone turns it into the name of an area. The position itself is never sent to us.</>,
    ]} /></Part>
    <Part title="Your choices"><List items={[
      <>Change your name, number and password in Profile.</>,
      <>Hide or delete your roommate and hub details at any time.</>,
      <>Delete your account in Profile. Others then see “Deleted account”.</>,
    ]} /></Part>
    <Part title="What we keep after you leave">
      <p>For everyone’s safety we keep a private record of your name, email, mobile number, visits, messages and, for owners, homes and licences. Only our admin can see who you were. We haven’t set a time limit yet, and will say here when we do.</p>
    </Part>
  </Page>
);
