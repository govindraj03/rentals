import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useGet } from '../lib/api';
import { Ask } from '../lib/Ask';
import { CITIES } from '../lib/cities';
import { photoUrl, rupees } from '../lib/format';
import { Cards } from '../lib/pg';
import { useSession } from '../lib/session';
import type { PgCard } from '../lib/types';
import { Button, Empty, Failed, LinkButton, Loading, onSubmit, Select, useTitle } from '../lib/ui';
import { type MyPicks, PickCards } from './Picks';

export const BUDGETS = [7000, 9000, 11000, 13000, 15000, 18000, 22000];

/** Always a home that is live now, so the first picture people see is one they can visit. */
const HeroPhoto = ({ pg, shape }: { pg: PgCard; shape: string }) => (
  <Link to={`/home/${pg.id}`} className="group">
    {pg.photo && <img src={photoUrl(pg.photo.file, 'large')} alt="" className={`w-full rounded-[32px] bg-stone object-cover ${shape}`} />}
    <p className="mt-2 leading-snug group-hover:underline">{pg.name}, {rupees(pg.room.allInPaise)} all-in</p>
  </Link>
);

/** Only for tenants. It keeps its place on the page in every state, so nothing jumps when the picks arrive. */
function ForYou() {
  const { data, error, reload } = useGet<MyPicks>('/picks', true);
  return (
    <section className="mx-auto max-w-6xl px-4 pt-14 md:px-6 md:pt-24">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><h2>Picked for you</h2>{data?.wish && <LinkButton look="line" to="/picks">See all your picks</LinkButton>}</div>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading what="Finding homes for you" /> : data.wish ? <PickCards picks={data.picks.slice(0, 3)} onChange={reload} />
        : <div className="grid justify-items-start gap-4 rounded-3xl bg-stone px-5 py-7 md:px-10"><p>Tell us once what you’re looking for. Homes that suit you will show up here, and change by themselves as beds fill and free up.</p><LinkButton look="line" to="/picks">Say what you want</LinkButton></div>}
    </section>
  );
}

export function Home() {
  useTitle('Find a home you can trust');
  const navigate = useNavigate();
  const { data, error, reload } = useGet<PgCard[]>('/properties?available=1', true);
  const { user } = useSession();
  const [city, setCity] = useState('');
  const [tall, short] = data ?? [];
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 pt-6 md:px-6 md:pt-10">
        <div className="grid gap-10 md:grid-cols-[1.15fr_1fr]">
          <div>
            <h1 className="text-green md:text-[4.6rem]">A home you can trust in your next city</h1>
            <p className="mt-5 max-w-md text-xl leading-snug md:text-2xl">We check the trade licence first. You see one full price, and visits are free.</p>
          </div>
          <div className="hidden grid-cols-[1.25fr_1fr] items-start gap-5 md:grid">{tall && <HeroPhoto pg={tall} shape="aspect-[3/4]" />}{short && <HeroPhoto pg={short} shape="mt-24 aspect-square" />}</div>
        </div>
        <form className="mt-7 grid items-end gap-x-8 gap-y-5 rounded-[32px] bg-yellow p-5 md:mt-10 md:grid-cols-[1fr_1fr_1fr_auto] md:rounded-[40px] md:px-10 md:py-8" onSubmit={onSubmit((v) => navigate(`/search?${new URLSearchParams(Object.entries(v).filter(([, x]) => x))}`))}>
          <Select bar label="City" name="city" value={city} onChange={(e) => setCity(e.target.value)}><option value="">All cities</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
          <Select bar key={city} label="Locality" name="locality" disabled={!city}><option value="">{city ? 'Anywhere' : 'Choose a city first'}</option>{CITIES[city]?.areas.map((l) => <option key={l}>{l}</option>)}</Select>
          <Select bar label="Most you’ll pay a month" name="max"><option value="">Any price</option>{BUDGETS.map((b) => <option key={b} value={b}>{rupees(b * 100)}</option>)}</Select>
          <Button type="submit">Find a home</Button>
        </form>
        <Ask className="mt-4" />
      </section>

      {user?.role === 'TENANT' && <ForYou />}

      <section className="mx-auto max-w-6xl px-4 pt-14 pb-12 md:px-6 md:pt-24 md:pb-20">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><h2>Homes with free beds</h2><LinkButton look="line" to="/search">See all homes</LinkButton></div>
        {error ? <Failed error={error} retry={reload} /> : !data ? <Loading what="Finding homes" /> : data.length ? <Cards pgs={data.slice(0, 6)} />
          : <Empty title="No beds are free right now">This changes by itself when a bed frees up. On a full home, you can ask us to tell you.</Empty>}
      </section>

      <section className="mx-auto max-w-6xl md:px-6">
        <div className="grid gap-9 bg-white px-4 py-12 md:grid-cols-[1fr_1.4fr] md:gap-16 md:rounded-[40px] md:p-16">
          <div><h2>How we check a licence</h2><p className="mt-3 text-soft">Every home here gives us its trade licence. If it serves food, we ask for its food licence (FSSAI) too. A check is not a guarantee, so always visit before you pay.</p></div>
          <ol className="grid gap-6">
            {[['The owner uploads the document', 'It stays private. Only our team and that owner can open it.'],
              ['A person on our team reads it', 'We compare the name, address, number and expiry date with the listing.'],
              ['You see what was checked, and when', 'The date is on every home. When a trade licence expires, the home comes off the site by itself.']].map(([title, body], i) => (
              <li key={title} className="flex gap-4"><span className="w-8 flex-none text-4xl leading-none font-light text-green" aria-hidden="true">{i + 1}</span><div><h3>{title}</h3><p className="mt-1">{body}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-6 px-4 py-12 md:grid-cols-[1.6fr_1fr] md:px-6 md:py-20">
        <div><h2>Do you run a shared home?</h2><p className="mt-3 max-w-xl text-lg">List it with your licences and real prices. You choose which visits to accept, and your number stays private until you do.</p></div>
        <div className="flex flex-wrap gap-3 md:justify-end"><LinkButton to="/signup?as=owner">List your home</LinkButton><LinkButton look="line" to="/for-owners">How it works</LinkButton></div>
      </section>
    </>
  );
}

export function ForOwners() {
  useTitle('For owners');
  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 pb-16 md:px-6 md:pt-14">
      <h1>Fill your beds with people who have already seen the full price</h1>
      <p className="mt-4 text-xl">Tenants visit knowing the rent, the charges and the deposit, so there is less to argue about on the day.</p>
      <h2 className="mt-10 mb-4">What you need</h2>
      <ul className="grid gap-2.5 [&>li]:border-b [&>li]:border-line [&>li]:pb-2.5">
        <li>Your trade licence, as a photo or PDF</li><li>Your food licence (FSSAI), if you serve food</li><li>At least 3 recent photos of the real rooms</li><li>Rent for each room type, the deposit, and every extra charge</li>
      </ul>
      <h2 className="mt-10 mb-4">What happens next</h2>
      <p>Save a draft and finish it whenever you like. When you submit, a person on our team checks the documents and either puts your home live or tells you what to fix. Tenants then ask to visit, and you confirm the times that suit you.</p>
      <p className="mt-4">If you change the name, address, food, licence or price of a live home, it comes off the site until we check it again.</p>
      <LinkButton className="mt-8" to="/signup?as=owner">List your home</LinkButton>
    </div>
  );
}
