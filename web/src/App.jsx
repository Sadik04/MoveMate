import { useEffect, useState } from 'react';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Shell from './components/Shell.jsx';
import AdminHome from './pages/AdminHome.jsx';
import AgencyHome from './pages/AgencyHome.jsx';
import CustomerHome from './pages/CustomerHome.jsx';
import DriverHome from './pages/DriverHome.jsx';
import { getMe } from './api.js';
import { loadSession, saveSession, clearSession } from './session.js';

// After login, each role opens its own home screen (PB-01 acceptance criterion).
const HOME_BY_ROLE = {
  admin: AdminHome,
  agency_staff: AgencyHome,
  customer: CustomerHome,
  driver: DriverHome,
};

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [profile, setProfile] = useState(null);
  const [view, setView] = useState('login');
  const [checking, setChecking] = useState(Boolean(session));

  // Re-check a saved token on start (it may have expired or the account may be suspended).
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getMe(session.token)
      .then((data) => {
        if (cancelled) return;
        setProfile(data.profile);
        const next = { ...session, user: data.user };
        setSession(next);
        saveSession(next);
      })
      .catch(() => {
        if (!cancelled) logout();
      })
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  function handleAuthenticated({ token, user }) {
    const next = { token, user };
    saveSession(next);
    setSession(next);
  }

  function logout() {
    clearSession();
    setSession(null);
    setProfile(null);
    setView('login');
  }

  if (checking) {
    return <div className="center-screen"><div className="spinner" aria-label="Loading" /></div>;
  }

  if (!session) {
    return view === 'register'
      ? <Register onAuthenticated={handleAuthenticated} onShowLogin={() => setView('login')} />
      : <Login onAuthenticated={handleAuthenticated} onShowRegister={() => setView('register')} />;
  }

  const Home = HOME_BY_ROLE[session.user.role] || CustomerHome;
  return (
    <Shell user={session.user} onLogout={logout}>
      <Home token={session.token} user={session.user} profile={profile} />
    </Shell>
  );
}
