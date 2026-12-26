import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { App as KonstaApp, Page, Preloader, Tabbar, TabbarLink } from 'konsta/react';
import { RETURN_KEY, useAuth } from './hooks/useAuth';
import { haptic, useDarkMode, useTheme } from './lib/platform';
import { isConfigured } from './lib/supabase';
import { IconSearch, IconSettings } from './components/Icons';
import { IconUmbrella } from './components/Beach';
import { LoginPage } from './pages/Login';
import { GroupsPage } from './pages/Groups';
import { GroupPage } from './pages/Group';
import { ExpenseFormPage } from './pages/ExpenseForm';
import { SettleUpPage } from './pages/SettleUp';
import { GroupSettingsPage } from './pages/GroupSettings';
import { ReportPage } from './pages/Report';
import { JoinPage } from './pages/Join';
import { SearchPage } from './pages/Search';
import { SettingsPage } from './pages/Settings';
import { ImportPage } from './pages/Import';
import { CheerToast } from './components/CheerToast';
import { syncPush } from './lib/push';

export function AppShell() {
  const theme = useTheme();
  const dark = useDarkMode();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    const color = dark ? '#071A2C' : '#FFF4E0';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }, [dark, theme]);

  return (
    <KonstaApp theme={theme} dark safeAreas className="page-bg">
      <Routed />
      <CheerToast />
    </KonstaApp>
  );
}

function Routed() {
  const { session, loading } = useAuth();
  useEffect(() => {
    if (session) syncPush();
  }, [session]);
  const navigate = useNavigate();

  if (!isConfigured) {
    return (
      <Page className="flex items-center justify-center p-8 text-center">
        <p>
          Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project URL and anon key.
        </p>
      </Page>
    );
  }

  if (loading) {
    return (
      <Page className="flex items-center justify-center">
        <Preloader />
      </Page>
    );
  }

  return (
    <Routes>
      <Route path="/auth/callback" element={<AuthCallback onDone={(to) => navigate(to, { replace: true })} />} />
      <Route path="/join/:code" element={<JoinPage />} />
      {!session ? (
        <Route path="*" element={<LoginPage />} />
      ) : (
        <>
          <Route path="/" element={<Tabs><GroupsPage /></Tabs>} />
          <Route path="/search" element={<Tabs><SearchPage /></Tabs>} />
          <Route path="/settings" element={<Tabs><SettingsPage /></Tabs>} />
          <Route path="/g/:groupId" element={<GroupPage />} />
          <Route path="/g/:groupId/add" element={<ExpenseFormPage />} />
          <Route path="/g/:groupId/e/:expenseId/edit" element={<ExpenseFormPage />} />
          <Route path="/g/:groupId/settle" element={<SettleUpPage />} />
          <Route path="/g/:groupId/report" element={<ReportPage />} />
          <Route path="/g/:groupId/settings" element={<GroupSettingsPage />} />
          <Route path="/g/:groupId/import" element={<ImportPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      )}
    </Routes>
  );
}

function AuthCallback({ onDone }: { onDone: (to: string) => void }) {
  const { session } = useAuth();
  useEffect(() => {
    if (!session) return;
    const to = localStorage.getItem(RETURN_KEY) || '/';
    localStorage.removeItem(RETURN_KEY);
    onDone(to);
  }, [session, onDone]);
  return (
    <Page className="flex items-center justify-center">
      <Preloader />
    </Page>
  );
}

const TABS = [
  { to: '/', label: 'Groups', Icon: IconUmbrella },
  { to: '/search', label: 'Search', Icon: IconSearch },
  { to: '/settings', label: 'Settings', Icon: IconSettings },
];

/** Bottom tab bar: translucent blurred bar on iOS, pill-indicator navigation bar on Material. */
function Tabs({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      {children}
      <Tabbar
        labels
        icons
        className="chrome fixed bottom-0 left-0 z-20 w-full"
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      >
        {TABS.map(({ to, label, Icon }) => (
          <TabbarLink
            key={to}
            active={pathname === to}
            onClick={() => {
              if (pathname !== to) haptic();
              navigate(to);
            }}
            icon={<Icon size={theme === 'ios' ? 26 : 24} />}
            label={label}
          />
        ))}
      </Tabbar>
    </>
  );
}
