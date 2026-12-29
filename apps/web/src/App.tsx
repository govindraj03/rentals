import { Route, Routes } from 'react-router';
import { Layout } from './Layout';
import { SessionProvider } from './lib/session';
import { LinkButton, Page } from './lib/ui';
import { Emails, ForgotPassword, LogIn, ResetPassword, SignUp } from './pages/Accounts';

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Page title="Find a PG you can trust near Manyata Tech Park"><p>Search is coming in a later step.</p></Page>} />
          <Route path="login" element={<LogIn />} />
          <Route path="signup" element={<SignUp />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="emails" element={<Emails />} />
          <Route path="*" element={<Page title="That page isn’t here"><LinkButton to="/">Go to the home page</LinkButton></Page>} />
        </Route>
      </Routes>
    </SessionProvider>
  );
}
