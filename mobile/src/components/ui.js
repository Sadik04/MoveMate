import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';

export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false }) {
  const style = [styles.btn, styles[`btn_${variant}`], (disabled || loading) && styles.btnDisabled];
  const textStyle = [styles.btnText, variant === 'outline' && { color: colors.blue }];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [...style, pressed && { opacity: 0.85 }]}
    >
      {loading ? <ActivityIndicator color={variant === 'outline' ? colors.blue : '#fff'} /> : <Text style={textStyle}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, secure = false, ...props }) {
  const [hidden, setHidden] = useState(secure);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor="#9AA3B8"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={hidden}
          style={[styles.input, error && { borderColor: colors.red }, secure && { paddingRight: 64 }]}
          {...props}
        />
        {secure && (
          <Pressable style={styles.show} onPress={() => setHidden((h) => !h)} hitSlop={8}>
            <Text style={styles.showText}>{hidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        )}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function ErrorBox({ message }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function BackHeader({ title, onBack }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={styles.back}>←</Text>
      </Pressable>
      <Text style={styles.headerTitle}>{title}</Text>
      <View style={{ width: 24 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 10, paddingHorizontal: 16 },
  btn_primary: { backgroundColor: colors.blue },
  btn_orange: { backgroundColor: colors.orange },
  btn_outline: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.blue },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  input: {
    height: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10,
    paddingHorizontal: 12, fontSize: 15, color: colors.ink, backgroundColor: '#fff',
  },
  show: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' },
  showText: { color: colors.blue, fontWeight: '700', fontSize: 13 },
  fieldError: { color: colors.red, fontSize: 12, marginTop: 5 },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  errorText: { color: '#991B1B', fontSize: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.light, marginBottom: 18 },
  back: { fontSize: 24, color: colors.ink, fontWeight: '600' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
});
