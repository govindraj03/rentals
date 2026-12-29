import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Loading } from './ui';
import { api } from './api';
import { reconnect } from './live';
import type { Role, User } from './types';

type Session = {
  /** undefined while we find out, null when logged out */
  user: User | null | undefined;
  setUser: (user: User | null) => void;
};
const Ctx = createContext<Session>({ user: null, setUser: () => {} });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  useEffect(() => { api<{ user: User | null }>('GET', '/auth/me').then((r) => setUser(r.user), () => setUser(null)); }, []);
  const who = user === undefined ? undefined : user?.id ?? null;
  useEffect(() => { if (who !== undefined) reconnect(); }, [who]);
  const value = useMemo(() => ({ user, setUser }), [user]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const homeOf = (role: Role) => ({ TENANT: '/visits', OWNER: '/owner', ADMIN: '/admin' })[role];

/** Sends people to log in, or to their own home, when a page isn't for them. The API checks this too. */
export function For({ role, children }: { role?: Role | Role[]; children: ReactNode }) {
  const { user } = useSession();
  const { pathname, search } = useLocation();
  if (user === undefined) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  if (role && ![role].flat().includes(user.role)) return <Navigate to={homeOf(user.role)} replace />;
  return children;
}
