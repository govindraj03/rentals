import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, useGet } from './lib/api';
import { useSession } from './lib/session';
import type { Role } from './lib/types';
import { useShowCurrent } from './lib/ui';

const NAV: Record<Role | 'VISITOR', [to: string, label: string][]> = {
  VISITOR: [['/search', 'Find a home'], ['/for-owners', 'For owners']],
  TENANT: [['/search', 'Find a home'], ['/visits', 'My visits'], ['/saved', 'Saved'], ['/roommates', 'Roommates'], ['/hub', 'The hub'], ['/messages', 'Messages'], ['/profile', 'Profile']],
  OWNER: [['/owner', 'My homes'], ['/owner/visits', 'Visit requests'], ['/messages', 'Messages'], ['/profile', 'Profile']],
  ADMIN: [['/admin', 'Review'], ['/admin/reports', 'Reports'], ['/admin/numbers', 'Pilot numbers'], ['/admin/move-ins', 'Move-ins'], ['/admin/reviews', 'Reviews'], ['/admin/users', 'Users'], ['/admin/log', 'Log'], ['/profile', 'Profile']],
};

export const Logo = () => (
  <span className="flex items-center gap-2 text-[32px] leading-none font-semibold tracking-[-0.05em] text-green">
    {/* A to-let board hung from a nail. Its string is the tent's peak and the gap in the board is the way in. */}
    <svg viewBox="0 0 32 32" className="h-8" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M4.200 14.500 14.600 3.600a2 2 0 0 1 2.800 0L27.800 14.500H29a1.500 1.500 0 0 1 1.500 1.500v12a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 28V16A1.500 1.500 0 0 1 3 14.500zM8.300 14.500h15.400L16 6.400zM16 18.500 10.500 29.500h11z" /></svg>RentTent
  </span>
);

export function Layout() {
  const { user, setUser } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const nav = useShowCurrent<HTMLElement>(pathname + user?.role);
  const talks = user?.role === 'TENANT' || user?.role === 'OWNER';
  const { data: news } = useGet<{ count: number }>(talks ? '/chats/unread' : null, talks);
  const logOut = () => api('POST', '/auth/logout').then(() => { navigate('/'); setUser(null); }, () => {});
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="absolute left-2 -top-20 z-20 rounded bg-white px-4 py-3 focus:top-2">Skip to content</a>
      <header>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 md:flex-nowrap md:px-6">
          <Link to="/" aria-label="RentTent home" className="flex-none py-4"><Logo /></Link>
          <nav ref={nav} aria-label="Main" className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-6 overflow-x-auto px-4 md:order-none md:mx-0 md:w-auto md:min-w-0 md:px-0">
            {NAV[user?.role ?? 'VISITOR'].map(([to, label]) => (
              <NavLink key={to} to={to} end={to !== '/messages' && to !== '/hub'} className="flex min-h-11 items-center border-b-2 border-transparent whitespace-nowrap aria-[current=page]:border-ink md:min-h-16 md:text-lg">{label}{to === '/messages' && news && news.count > 0 && ` (${news.count})`}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex min-h-11 flex-none items-center gap-4">
            {user ? <><span className="hidden max-w-40 truncate lg:inline">{user.name}</span><button className="min-h-11 underline underline-offset-4" onClick={logOut}>Log out</button></>
              : user === null && <Link to="/login" className="flex min-h-11 items-center rounded-[20px] border border-ink px-5 font-medium hover:bg-white">Log in</Link>}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none"><Outlet /></main>
      <footer className="mx-auto w-full max-w-6xl overflow-hidden px-4 pt-10 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-8 border-t border-line pt-8">
          <p className="max-w-sm text-lg">Shared homes in cities across India. We check the trade licence before a home goes live.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 text-green [&_a]:py-2 [&_a]:underline [&_a]:underline-offset-4">
            <Link to="/search">Find a home</Link><Link to="/for-owners">List your home</Link><Link to="/privacy">Your details</Link>
            {import.meta.env.DEV && <Link to="/emails">Emails (this computer only)</Link>}
          </nav>
        </div>
        <p aria-hidden="true" className="mt-8 -mb-[0.16em] text-[clamp(5.5rem,24vw,18.5rem)] leading-[0.8] font-semibold tracking-[-0.065em] whitespace-nowrap text-green">RentTent</p>
      </footer>
    </div>
  );
}
