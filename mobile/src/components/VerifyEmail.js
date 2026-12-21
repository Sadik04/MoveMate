import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resendCode, verifyEmail } from '../api';
import { BackHeader, Button, ErrorBox, Field } from './ui';
import { colors } from '../theme';

// Release 1.1: after sign-up (or when an unverified account logs in) the user types
// the 6-digit code that was emailed to them. A right code logs them in.
// `pending` = { email, message, retryAfter, devCode? } from the server.
export default function VerifyEmail({ pending, onAuthenticated, onBack }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState(pending.message || `We sent a 6-digit code to ${pending.email}.`);
  const [devCode, setDevCode] = useState(pending.devCode || '');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(pending.retryAfter ?? 60);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await onAuthenticated(await verifyEmail(pending.email, code.trim()));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function resend() {
    setError('');
    try {
      const r = await resendCode(pending.email);
      setInfo(r.message);
      setDevCode(r.devCode || '');
      setCode('');
      setWait(r.retryAfter ?? 60);
    } catch (err) {
      setError(err.message);
      if (err.body?.retryAfter) setWait(err.body.retryAfter);
    }
  }

  return (
    <View>
      <BackHeader title="Verify your email" onBack={onBack} />
      <Text style={styles.h1}>Check your email</Text>
      <Text style={styles.sub}>
        Enter the code we sent to <Text style={styles.bold}>{pending.email}</Text>. It works for 10 minutes.
        If you can't find it, look in your spam folder.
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
        onSubmitEditing={submit}
      />
      <Button title="Verify and continue" onPress={submit} loading={busy} disabled={code.length !== 6} />

      <View style={styles.switch}>
        {wait > 0 ? (
          <Text style={styles.switchText}>Didn't get it? Send a new code in {wait}s</Text>
        ) : (
          <Pressable onPress={resend} accessibilityRole="button">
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
