import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import tall from '../assets/owner-tall.webp';
import wide from '../assets/owner-wide.webp';
import { api, ApiError } from '../lib/api';
import { CITIES } from '../lib/cities';
import { GENDER } from '../lib/format';
import { homeOf, useSession } from '../lib/session';
import type { Gender, User } from '../lib/types';
import { Button, Choice, Field, Note, onSubmit, Page, Select, TextButton, useAction, useTitle } from '../lib/ui';
import { back } from './Accounts';

type Errors = Record<string, string>;
type Person = Record<'name' | 'email' | 'phone' | 'password', string>;
const person = ({ name, email, phone, password }: Record<string, string>): Person => ({ name, email, phone, password });

export function SignUp() {
  const { user } = useSession();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const [homeId, setHomeId] = useState<string>();
  if (user) return <Navigate to={homeId ? `/owner/home/${homeId}/basics` : back(state?.from) ?? homeOf(user.role)} replace />;
  return params.get('as') === 'owner' ? <OwnerSignUp made={setHomeId} /> : <TenantSignUp />;
}

const PersonFields = ({ fields, phoneHint }: { fields: Errors; phoneHint: string }) => <>
  <Field label="Your name" name="name" autoComplete="name" error={fields.name} />
  <Field label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
  <Field label="Mobile number" name="phone" type="tel" autoComplete="tel" error={fields.phone} hint={phoneHint} />
  <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={fields.password} />
  <p>See <a className="underline" href="/privacy" target="_blank" rel="noreferrer">how we use your details (opens in a new tab)</a>.</p>
</>;

function TenantSignUp() {
  const { setUser } = useSession();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { busy, error, fields, run } = useAction();
  return (
    <Page title="Create an account" narrow>
      <form className="grid gap-5" noValidate onSubmit={onSubmit((v) => run(async () => setUser((await api<{ user: User }>('POST', '/auth/signup/tenant', person(v))).user)))}>
        <Choice<'tenant' | 'owner'> label="I want to" name="kind" value="tenant" options={{ tenant: 'Find a home', owner: 'List my home' }} onChange={() => navigate('/signup?as=owner', { state })} />
        <PersonFields fields={fields} phoneHint="The owner sees this only after they confirm your visit." />
        {error && !Object.keys(fields).length && <Note tone="bad">{error}</Note>}
        <Button type="submit" disabled={busy}>Create account</Button>
      </form>
      <p className="mt-5">Already have an account? <Link className="font-semibold underline" to="/login" state={state}>Log in</Link></p>
    </Page>
  );
}

/** Starts with the home, then the person. Both are sent together at the end, so nothing is saved for someone who stops halfway. */
function OwnerSignUp({ made }: { made: (homeId: string) => void }) {
  const { setUser } = useSession();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [home, setHome] = useState({ name: '', city: '', locality: '', genderType: null as Gender | null, beds: '' });
  const [ready, setReady] = useState(false);
  const one = useAction(), two = useAction();
  // Step 2 is its own address, so the phone's back button returns to step 1. After a reload the answers are gone, so it starts again.
  const step = ready && params.get('step') === '2' ? 2 : 1;
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useTitle(step === 1 ? 'List your home' : 'Your details');
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    title.current?.focus();
  }, [step]);

  const next = () => one.run(async () => {
    const wrong: Errors = {};
    if (home.name.trim().length < 2) wrong.name = 'Enter the name of your home.';
    if (!home.city) wrong.city = 'Choose a city from the list.';
    if (!home.locality) wrong.locality = 'Choose a locality.';
    if (!home.genderType) wrong.genderType = 'Choose who can stay.';
    if (!/^\d+$/.test(home.beds.trim()) || !Number(home.beds)) wrong.statedBeds = 'Enter how many beds there are.';
    const first = Object.values(wrong)[0];
    if (first) throw new ApiError(400, first, wrong);
    setReady(true);
    navigate('/signup?as=owner&step=2', { state });
  });
  const create = (v: Record<string, string>) => two.run(async () => {
    const { beds, ...rest } = home;
    try {
      const { user, homeId } = await api<{ user: User; homeId: string }>('POST', '/auth/signup/owner', { ...person(v), home: { ...rest, statedBeds: Number(beds) } });
      made(homeId);
      setUser(user);
    } catch (e) {
      // Something about the home was refused: show it beside that answer, on step 1.
      const wrong = e instanceof ApiError ? Object.entries(e.fields).filter(([k]) => k.startsWith('home.')).map(([k, m]) => [k.slice(5), m]) : [];
      if (!wrong.length) throw e;
      void one.run(async () => { throw new ApiError(400, wrong[0][1], Object.fromEntries(wrong)); });
      navigate('/signup?as=owner', { state, replace: true });
    }
  });
  const answer = (k: 'name' | 'city' | 'locality' | 'beds') => ({ value: home[k], onChange: (e: { target: { value: string } }) => setHome({ ...home, [k]: e.target.value, ...(k === 'city' && { locality: '' }) }) });

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 pt-4 pb-16 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10 md:px-6 md:pt-8 lg:gap-[72px]">
      <div className="relative h-40 overflow-hidden rounded-[26px] bg-stone md:h-auto md:max-h-[720px] md:min-h-[600px] md:rounded-[36px]">
        <picture><source media="(min-width: 768px)" srcSet={tall} /><img src={wide} alt="" className="absolute inset-0 size-full object-cover" /></picture>
        <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-xl bg-ink px-3 py-1 text-sm leading-tight font-medium whitespace-nowrap text-white md:bottom-4">Placeholder photo</span>
      </div>
      <div>
        <p className="text-soft">Step {step} of 2: {step === 1 ? 'your home' : 'your details'}</p>
        <div className="mt-2.5 mb-6 flex gap-2" aria-hidden="true">{[1, 2].map((n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? 'bg-green' : 'bg-line'}`} />)}</div>
        <h1 ref={title} tabIndex={-1} className="mb-6 outline-none">{step === 1 ? 'Tell us about your home' : 'Now, your details'}</h1>

        <form className="grid gap-5" noValidate hidden={step !== 1} onSubmit={onSubmit(next)}>
          <Field label="Name of your home" hint="Use the same name as your trade licence." maxLength={80} error={one.fields.name} {...answer('name')} />
          <Select label="City" error={one.fields.city} {...answer('city')}><option value="">Choose one</option>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</Select>
          <Select label="Locality" error={one.fields.locality} disabled={!home.city} {...answer('locality')}><option value="">{home.city ? 'Choose one' : 'Choose the city first'}</option>{CITIES[home.city]?.areas.map((l) => <option key={l}>{l}</option>)}</Select>
          <Choice label="Who can stay" name="genderType" options={GENDER} value={home.genderType} onChange={(genderType: Gender) => setHome({ ...home, genderType })} error={one.fields.genderType} />
          <Field label="How many beds in total" inputMode="numeric" maxLength={4} error={one.fields.statedBeds} {...answer('beds')} />
          <Button type="submit" disabled={one.busy}>Next: your details</Button>
          <p className="text-soft">You can change all of this later.</p>
        </form>

        <form className="grid gap-5" noValidate hidden={step !== 2} onSubmit={onSubmit(create)}>
          <PersonFields fields={two.fields} phoneHint="Tenants see this only after you confirm their visit." />
          {two.error && !Object.keys(two.fields).length && <Note tone="bad">{two.error}</Note>}
          <Button type="submit" disabled={two.busy}>Create account</Button>
          <TextButton className="justify-self-start" onClick={() => navigate(-1)}>Back to your home</TextButton>
        </form>

        <p className="mt-5">Already have an account? <Link className="font-semibold underline" to="/login" state={state}>Log in</Link></p>
        {step === 1 && <p className="mt-2">Looking for a place to stay? <Link className="font-semibold underline" to="/signup" state={state}>Create a tenant account</Link></p>}
      </div>
    </div>
  );
}
