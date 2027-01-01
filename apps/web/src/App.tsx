import { Route, Routes } from 'react-router';
import { Layout } from './Layout';
import { For, SessionProvider } from './lib/session';
import { LinkButton, Page } from './lib/ui';
import { Emails, ForgotPassword, LogIn, ResetPassword } from './pages/Accounts';
import { Log, MoveIns, Numbers, Queue, Reports, Reviews, ReviewPg, Users } from './pages/admin/Admin';
import { Hub } from './pages/Hub';
import { ForOwners, Home } from './pages/Home';
import { EditPg } from './pages/owner/EditPg';
import { MyPgs, NewPg } from './pages/owner/MyPgs';
import { Conversation, Messages } from './pages/Messages';
import { Compare } from './pages/Compare';
import { PgPage } from './pages/PgPage';
import { Privacy } from './pages/Privacy';
import { Goodbye, Profile } from './pages/Profile';
import { Picks } from './pages/Picks';
import { Roommates } from './pages/Roommates';
import { Search } from './pages/Search';
import { SignUp } from './pages/SignUp';
import { Saved, Visits } from './pages/Visits';

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="search" element={<Search />} />
          <Route path="home/:id" element={<PgPage />} />
          <Route path="compare" element={<Compare />} />
          <Route path="profile" element={<For><Profile /></For>} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="goodbye" element={<Goodbye />} />
          <Route path="messages" element={<For role={['TENANT', 'OWNER']}><Messages /></For>} />
          <Route path="messages/:id" element={<For role={['TENANT', 'OWNER']}><Conversation /></For>} />
          <Route path="for-owners" element={<ForOwners />} />
          <Route path="login" element={<LogIn />} />
          <Route path="signup" element={<SignUp />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          {import.meta.env.DEV && <Route path="emails" element={<Emails />} />}

          <Route path="visits" element={<For role="TENANT"><Visits /></For>} />
          <Route path="roommates" element={<For role="TENANT"><Roommates /></For>} />
          <Route path="hub" element={<For role="TENANT"><Hub /></For>} />
          <Route path="hub/events" element={<For role="TENANT"><Hub events /></For>} />
          <Route path="picks" element={<For role="TENANT"><Picks /></For>} />
          <Route path="saved" element={<For role="TENANT"><Saved /></For>} />

          <Route path="owner" element={<For role="OWNER"><MyPgs /></For>} />
          <Route path="owner/new" element={<For role="OWNER"><NewPg /></For>} />
          <Route path="owner/home/:id/:step" element={<For role="OWNER"><EditPg /></For>} />
          <Route path="owner/visits" element={<For role="OWNER"><Visits owner /></For>} />

          <Route path="admin" element={<For role="ADMIN"><Queue /></For>} />
          <Route path="admin/home/:id" element={<For role="ADMIN"><ReviewPg /></For>} />
          <Route path="admin/users" element={<For role="ADMIN"><Users /></For>} />
          <Route path="admin/numbers" element={<For role="ADMIN"><Numbers /></For>} />
          <Route path="admin/move-ins" element={<For role="ADMIN"><MoveIns /></For>} />
          <Route path="admin/reviews" element={<For role="ADMIN"><Reviews /></For>} />
          <Route path="admin/reports" element={<For role="ADMIN"><Reports /></For>} />
          <Route path="admin/log" element={<For role="ADMIN"><Log /></For>} />

          <Route path="*" element={<Page title="That page isn’t here"><LinkButton to="/">Go to the home page</LinkButton></Page>} />
        </Route>
      </Routes>
    </SessionProvider>
  );
}
