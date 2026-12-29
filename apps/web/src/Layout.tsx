import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from './lib/api';
import { useSession } from './lib/session';
import type { Role } from './lib/types';

const NAV: Record<Role | 'VISITOR', [to: string, label: string][]> = {
  VISITOR: [['/search', 'Find a PG'], ['/for-owners', 'For owners']],
  TENANT: [['/search', 'Find a PG'], ['/visits', 'My visits'], ['/saved', 'Saved']],
  OWNER: [['/owner', 'My PGs'], ['/owner/visits', 'Visit requests']],
  ADMIN: [['/admin', 'Review'], ['/admin/numbers', 'Pilot numbers'], ['/admin/move-ins', 'Move-ins'], ['/admin/reviews', 'Reviews'], ['/admin/users', 'Users'], ['/admin/log', 'Log']],
};

export const Logo = () => (
  <span className="flex items-center gap-2 text-2xl leading-none font-bold tracking-tight [font-stretch:85%]">
    <svg viewBox="0 0 32 28" className="h-6" aria-hidden="true"><path d="M16 1 31 27H1z" fill="#ffd23f" /><path d="m16 12 8.600 15H7.400z" fill="#17261f" /></svg>RentTent
  </span>
);

export function Layout() {
  const { user, setUser } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const logOut = () => api('POST', '/auth/logout').then(() => { navigate('/'); setUser(null); }, () => {});
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="absolute left-2 -top-20 z-20 rounded bg-white px-4 py-3 focus:top-2">Skip to content</a>
      <header className="bg-green text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 md:px-6">
          <Link to="/" aria-label="RentTent home" className="py-3.5"><Logo /></Link>
          <nav aria-label="Main" className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-6 overflow-x-auto px-4 md:order-none md:mx-0 md:w-auto md:px-0">
            {NAV[user?.role ?? 'VISITOR'].map(([to, label]) => (
              <NavLink key={to} to={to} end className="flex min-h-11 items-center border-b-4 border-transparent font-medium whitespace-nowrap aria-[current=page]:border-white md:min-h-15">{label}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex min-h-11 items-center gap-4">
            {user ? <><span className="hidden max-w-40 truncate md:inline">{user.name}</span><button className="min-h-11 underline underline-offset-4" onClick={logOut}>Log out</button></>
              : user === null && <Link to="/login" className="rounded-lg bg-white px-4 py-2 font-semibold text-green">Log in</Link>}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none"><Outlet /></main>
      <footer className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-8 px-4 py-10 md:px-6">
          <div className="max-w-sm"><Logo /><p className="mt-3">PGs around Manyata Tech Park, Bengaluru. We check the trade licence before a PG goes live.</p></div>
          <nav aria-label="Footer" className="grid gap-1 [&_a]:py-1.5 [&_a]:underline [&_a]:underline-offset-4">
            <Link to="/search">Find a PG</Link><Link to="/for-owners">List your PG</Link>
            {import.meta.env.DEV && <Link to="/emails">Emails (this computer only)</Link>}
          </nav>
        </div>
      </footer>
    </div>
  );
}
