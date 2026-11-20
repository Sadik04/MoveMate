import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { getMe } from './src/api';
import { clearSession, loadSession, saveSession } from './src/storage';
import WelcomeScreen from './src/screens/WelcomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';

export default function App() {
  const [screen, setScreen] = useState('loading'); // loading | welcome | login | register | home
  const [session, setSession] = useState(null);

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
        if (err.status === 401 || err.status === 403) await clearSession();
        setScreen(err.status === 0 && saved ? 'home' : 'welcome');
        if (err.status === 0) setSession(saved); // offline: keep the saved session
      }
    })();
  }, []);

  const handleAuthenticated = useCallback(async ({ token, user }) => {
    const next = { token, user };
    await saveSession(next);
    setSession(next);
    setScreen('home');
  }, []);

  const logout = useCallback(async () => {
    await clearSession();
    setSession(null);
    setScreen('welcome');
  }, []);

  let content;
  if (screen === 'loading') content = <ActivityIndicator size="large" color="#2F6BFF" style={{ marginTop: 120 }} />;
  else if (screen === 'welcome') content = <WelcomeScreen onLogin={() => setScreen('login')} onRegister={() => setScreen('register')} />;
  else if (screen === 'login') content = <LoginScreen onBack={() => setScreen('welcome')} onAuthenticated={handleAuthenticated} onRegister={() => setScreen('register')} />;
  else if (screen === 'register') content = <RegisterScreen onBack={() => setScreen('welcome')} onAuthenticated={handleAuthenticated} onLogin={() => setScreen('login')} />;
  else content = <HomeScreen session={session} onLogout={logout} />;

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
