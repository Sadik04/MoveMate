import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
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

// Screens: loading | welcome | login | register | home | details (C4) | estimate (C5) | agencies (C6)
//          | book (C7) | pay (C8) | bookings (My Bookings)
export default function App() {
  const [screen, setScreen] = useState('loading');
  const [session, setSession] = useState(null);
  const [flow, setFlow] = useState(newFlow);   // estimate flow, kept while a guest logs in
  const [notice, setNotice] = useState('');
  const [payTarget, setPayTarget] = useState(null); // booking being paid
  const [banner, setBanner] = useState('');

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
          onPay={(b) => { setPayTarget(b); setScreen('pay'); }} onNewEstimate={startEstimate} />
      );
      break;
    default:
      content = <HomeScreen session={session} onLogout={logout} onStartEstimate={startEstimate} onMyBookings={() => openBookings()} />;
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {screen === 'welcome' ? (
            <View style={[styles.flex, styles.pad]}>{content}</View>
          ) : (
            <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">{content}</ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  pad: { padding: 22, paddingBottom: 40 },
});
