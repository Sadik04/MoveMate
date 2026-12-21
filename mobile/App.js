import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { getMe } from './src/api';
import { clearSession, loadSession, saveSession } from './src/storage';
import { newFlow } from './src/flow';
import WelcomeScreen from './src/screens/WelcomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import MoveDetailsScreen from './src/screens/MoveDetailsScreen';
import EstimateScreen from './src/screens/EstimateScreen';
import AgenciesScreen from './src/screens/AgenciesScreen';
import BookingScreen from './src/screens/BookingScreen';
import PaymentScreen from './src/screens/PaymentScreen';
import MyBookingsScreen from './src/screens/MyBookingsScreen';
import TrackingScreen from './src/screens/TrackingScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import DriverJobScreen from './src/screens/DriverJobScreen';
import InvoiceScreen from './src/screens/InvoiceScreen';
import ChatAssistant from './src/components/ChatAssistant';
import { LiveProvider, useLive } from './src/live/LiveContext';

// Screens: loading | welcome | login | register | home | details (C4) | estimate (C5) | agencies (C6)
//          | book (C7) | pay (C8) | bookings (My Bookings) | track (C9) | invoice (C10) | notifications (C11) | job (D2–D4)
export default function App() {
  const [screen, setScreen] = useState('loading');
  const [session, setSession] = useState(null);
  const [flow, setFlow] = useState(newFlow);   // estimate flow, kept while a guest logs in
  const [notice, setNotice] = useState('');
  const [payTarget, setPayTarget] = useState(null); // booking being paid
  const [banner, setBanner] = useState('');
  const [params, setParams] = useState({}); // { bookingId } for track, { jobId } for job
  const navigate = useCallback((next, p = {}) => { setParams(p); setScreen(next); }, []);

  // On start, restore a saved login and check it is still valid.
  useEffect(() => {
    (async () => {
      const saved = await loadSession();
      if (!saved) return setScreen('welcome');
      try {
        const { user } = await getMe(saved.token);
        const next = { ...saved, user };
        setSession(next);
        await saveSession(next);
        setScreen('home');
      } catch (err) {
        if (err.status === 0) {
          setSession(saved); // offline: keep the saved session
          setScreen('home');
        } else {
          await clearSession();
          setScreen('welcome');
        }
      }
    })();
  }, []);

  // My profile saved: keep the new name/phone in the app and in the phone's secure storage.
  const handleUserUpdated = useCallback(async (user) => {
    const next = { ...session, user };
    await saveSession(next);
    setSession(next);
  }, [session]);

  const handleAuthenticated = useCallback(async ({ token, user }) => {
    const next = { token, user };
    await saveSession(next);
    setSession(next);
    setNotice('');
    // Came from "Select" on a mover? Continue to the booking form.
    if (flow.selected) setScreen(user.role === 'customer' ? 'book' : 'agencies');
    else setScreen('home');
  }, [flow.selected]);

  const logout = useCallback(async () => {
    await clearSession();
    setSession(null);
    setFlow(newFlow());
    setScreen('welcome');
  }, []);

  const startEstimate = () => {
    setFlow(newFlow());
    setScreen('details');
  };

  // Booking needs an account: guests are asked to log in only now (PB-02).
  const selectAgency = (agency) => {
    setFlow((f) => ({ ...f, selected: agency }));
    if (!session) {
      setNotice(`Log in or create an account to book ${agency.name}. Your estimate is saved.`);
      setScreen('login');
    } else if (session.user.role === 'customer') {
      setScreen('book');
    }
  };

  const openBookings = (message = '') => {
    setBanner(message);
    setScreen('bookings');
  };

  const home = session ? 'home' : 'welcome';
  let content;
  switch (screen) {
    case 'loading':
      content = <ActivityIndicator size="large" color="#2F6BFF" style={{ marginTop: 120 }} />;
      break;
    case 'welcome':
      content = <WelcomeScreen onLogin={() => setScreen('login')} onRegister={() => setScreen('register')} onEstimate={startEstimate} />;
      break;
    case 'login':
      content = (
        <LoginScreen notice={notice} onAuthenticated={handleAuthenticated} onRegister={() => setScreen('register')}
          onBack={() => setScreen(flow.selected ? 'agencies' : 'welcome')} />
      );
      break;
    case 'register':
      content = (
        <RegisterScreen notice={notice} onAuthenticated={handleAuthenticated} onLogin={() => setScreen('login')}
          onBack={() => setScreen(flow.selected ? 'agencies' : 'welcome')} />
      );
      break;
    case 'details':
      content = <MoveDetailsScreen flow={flow} setFlow={setFlow} session={session} onBack={() => setScreen(home)} onEstimated={() => setScreen('estimate')} />;
      break;
    case 'estimate':
      content = <EstimateScreen flow={flow} setFlow={setFlow} onBack={() => setScreen('details')} onFindMovers={() => setScreen('agencies')} />;
      break;
    case 'agencies':
      content = <AgenciesScreen flow={flow} setFlow={setFlow} session={session} onBack={() => setScreen('estimate')} onSelect={selectAgency} />;
      break;
    case 'book':
      content = (
        <BookingScreen flow={flow} setFlow={setFlow} session={session} onBack={() => setScreen('agencies')}
          onBooked={() => setScreen('pay')} />
      );
      break;
    case 'pay': {
      const booking = payTarget || flow.booking;
      content = (
        <PaymentScreen booking={booking} session={session} onBack={() => openBookings()}
          onPaid={(updated) => { setPayTarget(null); openBookings(`Booking ${updated.bookingNo} confirmed. Waiting for ${updated.agency.name} to accept.`); }} />
      );
      break;
    }
    case 'bookings':
      content = (
        <MyBookingsScreen session={session} banner={banner} onBack={() => setScreen('home')}
          onPay={(b) => { setPayTarget(b); setScreen('pay'); }} onNewEstimate={startEstimate}
          onTrack={(b) => navigate('track', { bookingId: b.id, back: 'bookings' })}
          onInvoice={(b) => navigate('invoice', { bookingId: b.id })} />
      );
      break;
    case 'track':
      content = <TrackingScreen session={session} bookingId={params.bookingId} onBack={() => setScreen(params.back || 'home')} />;
      break;
    case 'invoice':
      content = <InvoiceScreen key={params.bookingId} session={session} bookingId={params.bookingId} onBack={() => setScreen('bookings')} />;
      break;
    case 'notifications':
      content = <NotificationsScreen session={session} onBack={() => setScreen('home')} />;
      break;
    case 'profile':
      content = <ProfileScreen session={session} onBack={() => setScreen('home')} onUserUpdated={handleUserUpdated} />;
      break;
    case 'job':
      content = <DriverJobScreen key={params.jobId} session={session} jobId={params.jobId} onBack={() => setScreen('home')} />;
      break;
    default:
      content = <HomeScreen session={session} onLogout={logout} onStartEstimate={startEstimate} onMyBookings={() => openBookings()} onNavigate={navigate} />;
  }

  // MoveMate Assistant (release 1.4): for visitors and customers, on screens without their own bottom buttons or map.
  const CHAT_SCREENS = ['welcome', 'login', 'register', 'details', 'estimate', 'agencies', 'home', 'bookings', 'notifications', 'profile'];
  const showChat = CHAT_SCREENS.includes(screen) && (!session || session.user.role === 'customer');
  const chatAction = (a) => {
    if (a === 'estimate') startEstimate();
    else if (a === 'register') setScreen('register');
    else if (a === 'bookings') openBookings();
    else if (a === 'track') navigate('track');
  };

  return (
    <SafeAreaProvider>
      <LiveProvider token={session?.token}>
      <SafeAreaView style={styles.safe}>
        {session && <InAppBanner onOpen={() => navigate('notifications')} />}
        <StatusBar style="dark" />
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {screen === 'welcome' ? (
            <View style={[styles.flex, styles.pad, showChat && styles.roomForChat]}>{content}</View>
          ) : (
            <ScrollView contentContainerStyle={[styles.pad, showChat && styles.roomForChat]} keyboardShouldPersistTaps="handled">{content}</ScrollView>
          )}
        </KeyboardAvoidingView>
        {showChat && (
          <ChatAssistant
            actions={session ? ['estimate', 'track', 'bookings'] : ['estimate', 'register']}
            onAction={chatAction}
          />
        )}
      </SafeAreaView>
      </LiveProvider>
    </SafeAreaProvider>
  );
}

// Pop-down banner for each new notification (PB-12: delivered within 5 seconds).
function InAppBanner({ onOpen }) {
  const [note, setNote] = useState(null);
  useLive((type, data) => { if (type === 'notification') setNote({ ...data, key: Date.now() }); });
  useEffect(() => {
    if (!note) return undefined;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  if (!note) return null;
  return (
    <Pressable style={styles.banner} onPress={() => { setNote(null); onOpen(); }} accessibilityRole="button">
      <Text style={styles.bannerTitle}>{note.title}</Text>
      <Text style={styles.bannerText} numberOfLines={2}>{note.message}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  pad: { padding: 22, paddingBottom: 40 },
  roomForChat: { paddingBottom: 96 }, // so the chat button never covers the last button on the screen
  banner: { position: 'absolute', top: 8, left: 12, right: 12, zIndex: 20, backgroundColor: '#0F1D3D', borderRadius: 14, padding: 14, elevation: 6 },
  bannerTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
  bannerText: { color: '#CBD5E1', fontSize: 13, marginTop: 2 },
});
