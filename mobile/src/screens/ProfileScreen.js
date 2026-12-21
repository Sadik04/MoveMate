import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { updateProfile } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import { colors } from '../theme';

const ROLE_LABEL = { customer: 'Customer', driver: 'Driver / packer', agency_staff: 'Agency staff', admin: 'Super Admin' };
const localPhone = (phone) => (phone ? phone.replace(/^\+880/, '0') : '');

// Release 1.3: My profile - see your details and change your name and phone. The email is fixed.
export default function ProfileScreen({ session, onBack, onUserUpdated }) {
  const { user, token } = session;
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(localPhone(user.phone));
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  const changed = fullName.trim() !== user.fullName || phone.trim() !== localPhone(user.phone);

  async function save() {
    setError('');
    setSaved('');
    setFields({});
    setBusy(true);
    try {
      const r = await updateProfile({ fullName: fullName.trim(), phone: phone.trim() }, token);
      await onUserUpdated(r.user);
      setFullName(r.user.fullName);
      setPhone(localPhone(r.user.phone));
      setSaved(r.message);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <BackHeader title="My profile" onBack={onBack} />
      <Text style={styles.sub}>Your account details. You can change your name and phone number.</Text>

      {saved ? <View style={styles.notice}><Text style={styles.noticeText}>{saved}</Text></View> : null}
      <ErrorBox message={error} />

      <Field label="Full name" autoCapitalize="words" autoComplete="name" maxLength={100}
        value={fullName} onChangeText={(t) => { setFullName(t); setSaved(''); }} error={fields.fullName} />
      <Field label="Phone (optional)" placeholder="017XXXXXXXX" keyboardType="phone-pad" autoComplete="tel"
        value={phone} onChangeText={(t) => { setPhone(t); setSaved(''); }} error={fields.phone} />

      <View style={styles.readOnly}>
        <Text style={styles.label}>Email</Text>
        <Text style={styles.value}>{user.email}</Text>
        <Text style={styles.note}>Your email is your login and can't be changed.</Text>
      </View>
      <View style={styles.readOnly}>
        <Text style={styles.label}>Account type</Text>
        <Text style={styles.value}>{ROLE_LABEL[user.role] || user.role}</Text>
      </View>

      <Button title="Save changes" onPress={save} loading={busy} disabled={!changed} />
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, color: colors.muted, marginBottom: 18, lineHeight: 20 },
  notice: { backgroundColor: '#EEF4FF', borderColor: '#C9D8FF', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  noticeText: { color: '#1E3A8A', fontSize: 14 },
  readOnly: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  value: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  note: { fontSize: 12, color: colors.muted, marginTop: 4 },
});
