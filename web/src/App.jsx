import { useEffect, useState } from 'react';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Shell from './components/Shell.jsx';
import AdminHome from './pages/admin/AdminHome.jsx';
import AdminVerification from './pages/admin/AdminVerification.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminReports from './pages/admin/AdminReports.jsx';
import InvoicePage from './pages/InvoicePage.jsx';
import AgencyHome from './pages/AgencyHome.jsx';
import CustomerHome from './pages/CustomerHome.jsx';
import DriverHome from './pages/DriverHome.jsx';
import EstimateFlow from './components/estimate/EstimateFlow.jsx';
import MyBookings from './pages/MyBookings.jsx';
import AgencyRequests from './pages/AgencyRequests.jsx';
import AgencyAssign from './pages/AgencyAssign.jsx';
import AgencyFleet from './pages/AgencyFleet.jsx';
import AgencyProfile from './pages/AgencyProfile.jsx';
import TrackPage from './pages/TrackPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import ChatWidget from './components/ChatWidget.jsx';
import AccountPage from './pages/AccountPage.jsx';
import DriverJob from './pages/DriverJob.jsx';
import { LiveProvider } from './components/live/LiveContext.jsx';
import { newFlow } from './components/estimate/newFlow.js';
import { getMe } from './api.js';
import { loadSession, saveSession, clearSession } from './session.js';

// After login, each role opens its own home screen (PB-01).
const HOME_BY_ROLE = {
  admin: AdminHome,
  agency_staff: AgencyHome,
  customer: CustomerHome,
  driver: DriverHome,
};

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [profile, setProfile] = useState(null);
  const [view, setView] = useState('login'); // guests: login | register | estimate. Logged in: home | estimate | bookings | requests | assign | fleet | profile | track | notifications | job
  const [params, setParams] = useState({});  // e.g. { bookingId } for track, { jobId } for job
  const [flow, setFlow] = useState(newFlow);  // estimate flow state, kept while the user logs in
  const [notice, setNotice] = useState('');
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
    setNotice('');
    // Came here from "Select" on a mover? Go straight back to the saved estimate.
    setView(flow.selected ? 'estimate' : 'home');
  }

  /** My profile saved: show the new name everywhere and keep it after a reload. */
  function handleUserUpdated(user) {
    const next = { ...session, user };
    saveSession(next);
    setSession(next);
  }

  function logout() {
    clearSession();
    setSession(null);
    setProfile(null);
    setFlow(newFlow());
    setNotice('');
    setView('login');
  }

  function startEstimate() {
    setFlow(newFlow());
    setView('estimate');
  }

  // Booking needs an account: guests are asked to log in only at this point (PB-02).
  function selectAgency(agency) {
    setFlow((f) => ({ ...f, selected: agency, step: 'book' }));
    if (!session) {
      setNotice(`Log in or create an account to book ${agency.name}. Your estimate is saved.`);
      setView('login');
    }
  }

  if (checking) {
    return <div className="center-screen"><div className="spinner" aria-label="Loading" /></div>;
  }

  if (!session) {
    // MoveMate Assistant for visitors: answers can open the estimate or the sign-up page.
    const chat = (
      <ChatWidget
        actions={['estimate', 'register']}
        onAction={(a) => (a === 'register' ? setView('register') : (flow.estimate ? setView('estimate') : startEstimate()))}
      />
    );
    if (view === 'estimate') {
      return (
        <div className="public">
          <header className="public-bar">
            <img src="/logo.png" alt="MoveMate" />
            <button type="button" className="btn btn-secondary" onClick={() => setView('login')}>Log in</button>
          </header>
          <main className="public-main">
            <EstimateFlow flow={flow} setFlow={setFlow} session={null} onSelectAgency={selectAgency} onExit={() => setView('login')} />
          </main>
          {chat}
        </div>
      );
    }
    const authProps = {
      onAuthenticated: handleAuthenticated,
      notice,
      onShowEstimate: flow.estimate ? () => setView('estimate') : startEstimate,
      estimateLabel: flow.estimate ? 'Back to my estimate' : 'Get an instant estimate',
    };
    return (
      <>
        {view === 'register'
          ? <Register {...authProps} onShowLogin={() => setView('login')} />
          : <Login {...authProps} onShowRegister={() => setView('register')} />}
        {chat}
      </>
    );
  }

  const Home = HOME_BY_ROLE[session.user.role] || CustomerHome;
  const VIEWS = ['estimate', 'bookings', 'requests', 'assign', 'fleet', 'profile', 'track', 'notifications', 'job', 'invoice', 'verify', 'users', 'reports', 'account'];
  const activeView = VIEWS.includes(view) ? view : 'home';
  const navigate = (v, p = {}) => {
    setParams(p);
    if (v === 'estimate') startEstimate();
    else setView(v);
  };
  return (
    <LiveProvider token={session.token}>
    <Shell user={session.user} token={session.token} onLogout={logout} activeView={activeView} onNavigate={navigate}>
      {activeView === 'estimate' && (
        <EstimateFlow flow={flow} setFlow={setFlow} session={session} onSelectAgency={selectAgency}
          onExit={() => setView('home')} onViewBookings={() => setView('bookings')} />
      )}
      {activeView === 'bookings' && <MyBookings token={session.token} onStartEstimate={startEstimate} onNavigate={navigate} />}
      {activeView === 'track' && (
        <TrackPage key={params.bookingId || 'mine'} token={session.token} role={session.user.role} bookingId={params.bookingId} onNavigate={navigate} />
      )}
      {activeView === 'notifications' && <NotificationsPage token={session.token} />}
      {activeView === 'account' && <AccountPage key={session.user.id} token={session.token} user={session.user} onUserUpdated={handleUserUpdated} />}
      {activeView === 'invoice' && <InvoicePage key={params.bookingId} token={session.token} role={session.user.role} bookingId={params.bookingId} onNavigate={navigate} />}
      {activeView === 'verify' && <AdminVerification token={session.token} />}
      {activeView === 'users' && <AdminUsers token={session.token} me={session.user.id} />}
      {activeView === 'reports' && <AdminReports token={session.token} />}
      {activeView === 'job' && <DriverJob key={params.jobId || 'active'} token={session.token} jobId={params.jobId} onNavigate={navigate} />}
      {activeView === 'requests' && <AgencyRequests token={session.token} />}
      {activeView === 'assign' && <AgencyAssign token={session.token} />}
      {activeView === 'fleet' && <AgencyFleet token={session.token} />}
      {activeView === 'profile' && <AgencyProfile token={session.token} />}
      {activeView === 'home' && (
        <Home token={session.token} user={session.user} profile={profile} onStartEstimate={startEstimate} onNavigate={navigate} />
      )}
    </Shell>
    {session.user.role === 'customer' && (
      <ChatWidget actions={['estimate', 'track', 'bookings']} onAction={(a) => navigate(a)} />
    )}
    </LiveProvider>
  );
}
