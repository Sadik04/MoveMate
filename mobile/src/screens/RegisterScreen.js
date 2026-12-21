import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { register } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import VerifyEmail from '../components/VerifyEmail';
import { colors } from '../theme';

// Mobile sign-up is for customers and drivers. Agencies sign up on the web dashboard.
const ROLES = [
  ['customer', 'Customer', 'Book & track moves'],
  ['driver', 'Driver / packer', 'Get jobs, update status'],
];

export default function RegisterScreen({ onBack, onAuthenticated, onLogin, notice }) {
  const [form, setForm] = useState({ role: 'customer', fullName: '', email: '', phone: '', licenseNo: '', password: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // waiting for the emailed code
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit() {
    setError('');
    setFields({});
    setBusy(true);
    const body = { ...form };
    if (!body.phone) delete body.phone;
    if (body.role !== 'driver') delete body.licenseNo;
    try {
      const result = await register(body);
      if (result.needsVerification) {
        setPending(result);
        setBusy(false);
        return;
      }
      await onAuthenticated(result);
    } catch (err) {
      setError(err.message);
      setFields(err.fields);
      setBusy(false);
    }
  }

  if (pending) {
    return <VerifyEmail pending={pending} onAuthenticated={onAuthenticated} onBack={() => setPending(null)} />;
  }

  return (
    <View>
      <BackHeader title="Create account" onBack={onBack} />
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <ErrorBox message={error} />

      <Text style={styles.label}>I am a…</Text>
      <View style={styles.roles}>
        {ROLES.map(([value, label, hint]) => {
          const selected = form.role === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => set('role')(value)}
              style={[styles.role, selected && styles.roleSelected]}
            >
              <Text style={[styles.roleTitle, selected && { color: colors.blue }]}>{label}</Text>
              <Text style={styles.roleHint}>{hint}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field label="Full name" placeholder="Rahim Uddin" autoCapitalize="words" value={form.fullName} onChangeText={set('fullName')} error={fields.fullName} />
      <Field label="Email" placeholder="you@example.com" keyboardType="email-address" value={form.email} onChangeText={set('email')} error={fields.email} />
      <Field label="Phone (optional)" placeholder="017XXXXXXXX" keyboardType="phone-pad" value={form.phone} onChangeText={set('phone')} error={fields.phone} />
      {form.role === 'driver' && (
        <Field label="Driving licence number" placeholder="DHA-DL-2026-0001" autoCapitalize="characters" value={form.licenseNo} onChangeText={set('licenseNo')} error={fields.licenseNo} />
      )}
      <Field label="Password" placeholder="8+ characters, letters and numbers" secure value={form.password} onChangeText={set('password')} error={fields.password} />

      <Button title="Create account" onPress={submit} loading={busy} />
      <Pressable onPress={onLogin} style={styles.switch}>
        <Text style={styles.switchText}>Already have an account? <Text style={styles.link}>Log in</Text></Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 8 },
  notice: { backgroundColor: '#EEF4FF', color: '#1E3A8A', borderRadius: 10, padding: 12, marginBottom: 14, fontSize: 14, overflow: 'hidden' },
  roles: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  role: { flex: 1, borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, padding: 12 },
  roleSelected: { borderColor: colors.blue, backgroundColor: '#F2F6FF' },
  roleTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  roleHint: { fontSize: 12, color: colors.muted, marginTop: 3 },
  switch: { marginTop: 18, alignItems: 'center' },
  switchText: { color: colors.muted, fontSize: 14 },
  link: { color: colors.blue, fontWeight: '700' },
});
