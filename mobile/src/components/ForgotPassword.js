import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { forgotPassword, resetPassword } from '../api';
import { BackHeader, Button, ErrorBox, Field } from './ui';
import { colors } from '../theme';

// Release 1.3: "Forgot password?" on the login screen.
// Step 1: email -> a 6-digit code is emailed. Step 2: code + new password -> saved and logged in.
export default function ForgotPassword({ initialEmail = '', onAuthenticated, onBack }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [info, setInfo] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    setError('');
    setFields({});
    setBusy(true);
    try {
      const r = await forgotPassword(email.trim());
      setInfo(r.message);
      setDevCode(r.devCode || '');
      setWait(r.retryAfter ?? 60);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      if (err.body?.retryAfter) {
        setWait(err.body.retryAfter);
        setStep('code');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitReset() {
    setError('');
    setFields({});
    if (password !== confirm) {
      setFields({ confirm: 'The two passwords are not the same.' });
      return;
    }
    setBusy(true);
    try {
      await onAuthenticated(await resetPassword(email.trim(), code.trim(), password));
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      setBusy(false);
    }
  }

  if (step === 'email') {
    return (
      <View>
        <BackHeader title="Forgot password" onBack={onBack} />
        <Text style={styles.h1}>Forgot password?</Text>
        <Text style={styles.sub}>Enter the email you signed up with. We'll send you a 6-digit code to choose a new password.</Text>
        <ErrorBox message={error} />
        <Field
          label="Email"
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
          error={fields.email}
          onSubmitEditing={sendCode}
        />
        <Button title="Send code" onPress={sendCode} loading={busy} disabled={!email.trim()} />
      </View>
    );
  }

  return (
    <View>
      <BackHeader title="New password" onBack={() => setStep('email')} />
      <Text style={styles.h1}>Choose a new password</Text>
      <Text style={styles.sub}>
        Enter the code we sent to <Text style={styles.bold}>{email.trim()}</Text> and your new password.
        The code works for 10 minutes; check Spam if you can't find it.
      </Text>

      {info ? <View style={styles.notice}><Text style={styles.noticeText}>{info}</Text></View> : null}
      {devCode ? (
        <View style={[styles.notice, styles.dev]}>
          <Text style={styles.devText}>Test mode (no email service set up): your code is <Text style={styles.bold}>{devCode}</Text></Text>
        </View>
      ) : null}
      <ErrorBox message={error} />

      <Field
        label="6-digit code"
        placeholder="••••••"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
        error={fields.code}
      />
      <Field label="New password" placeholder="8+ characters, letters and numbers" secure autoComplete="new-password"
        value={password} onChangeText={setPassword} error={fields.password} />
      <Field label="Confirm new password" placeholder="Type it again" secure autoComplete="new-password"
        value={confirm} onChangeText={setConfirm} error={fields.confirm} onSubmitEditing={submitReset} />
      <Button title="Save new password and log in" onPress={submitReset} loading={busy}
        disabled={code.length !== 6 || !password || !confirm} />

      <View style={styles.switch}>
        {wait > 0 ? (
          <Text style={styles.switchText}>Didn't get it? Send a new code in {wait}s</Text>
        ) : (
          <Pressable onPress={sendCode} accessibilityRole="button">
            <Text style={styles.switchText}>Didn't get it? <Text style={styles.link}>Send a new code</Text></Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 26, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 14, color: colors.muted, marginTop: 4, marginBottom: 18, lineHeight: 20 },
  bold: { fontWeight: '800', color: colors.ink },
  notice: { backgroundColor: '#EEF4FF', borderColor: '#C9D8FF', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  noticeText: { color: '#1E3A8A', fontSize: 14 },
  dev: { backgroundColor: '#FFF7E6', borderColor: '#FFD89A' },
  devText: { color: '#7A4B00', fontSize: 14 },
  switch: { marginTop: 18, alignItems: 'center' },
  switchText: { color: colors.muted, fontSize: 14 },
  link: { color: colors.blue, fontWeight: '700' },
});
