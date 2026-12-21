import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { login } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import VerifyEmail from '../components/VerifyEmail';
import ForgotPassword from '../components/ForgotPassword';
import { colors } from '../theme';


// Screen C2 - Log in (all roles; the home screen depends on the role)
export default function LoginScreen({ onBack, onAuthenticated, onRegister, notice }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // account exists but the email is not verified yet
  const [forgot, setForgot] = useState(false);   // "Forgot password?" screens

  async function submit() {
    setError('');
    setFields({});
    setBusy(true);
    try {
      const result = await login(identifier.trim(), password);
      await onAuthenticated(result);
    } catch (err) {
      if (err.body?.code === 'EMAIL_NOT_VERIFIED') {
        setPending(err.body);
        setBusy(false);
        return;
      }
      setError(err.message);
      setFields(err.fields);
      setBusy(false);
    }
  }

  if (pending) {
    return <VerifyEmail pending={pending} onAuthenticated={onAuthenticated} onBack={() => setPending(null)} />;
  }
  if (forgot) {
    return (
      <ForgotPassword
        initialEmail={identifier.includes('@') ? identifier.trim() : ''}
        onAuthenticated={onAuthenticated}
        onBack={() => setForgot(false)}
      />
    );
  }

  return (
    <View>
      <BackHeader title="Log in" onBack={onBack} />
      <Text style={styles.h1}>Welcome back</Text>
      <Text style={styles.sub}>Log in to book and track moves</Text>

      {notice ? <View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View> : null}
      <ErrorBox message={error} />
      <Field
        label="Email or phone"
        placeholder="you@example.com or 017XXXXXXXX"
        keyboardType="email-address"
        textContentType="username"
        value={identifier}
        onChangeText={setIdentifier}
        error={fields.identifier}
      />
      <Field
        label="Password"
        placeholder="••••••••"
        secure
        textContentType="password"
        value={password}
        onChangeText={setPassword}
        error={fields.password}
        onSubmitEditing={submit}
      />
      <Pressable onPress={() => { setError(''); setForgot(true); }} accessibilityRole="button">
        <Text style={styles.forgot}>Forgot password?</Text>
      </Pressable>

      <Button title="Log in" onPress={submit} loading={busy} />

      <Pressable onPress={onRegister} style={styles.switch}>
        <Text style={styles.switchText}>New here? <Text style={styles.link}>Create account</Text></Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 26, fontWeight: '800', color: colors.ink },
  notice: { backgroundColor: '#EEF4FF', borderColor: '#C9D8FF', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  noticeText: { color: '#1E3A8A', fontSize: 14 },
  sub: { fontSize: 14, color: colors.muted, marginTop: 4, marginBottom: 22 },
  forgot: { textAlign: 'right', color: colors.blue, fontWeight: '600', fontSize: 13, marginBottom: 6 },
  switch: { marginTop: 18, alignItems: 'center' },
  switchText: { color: colors.muted, fontSize: 14 },
  link: { color: colors.blue, fontWeight: '700' },
});
