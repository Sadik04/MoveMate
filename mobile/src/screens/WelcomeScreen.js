import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { colors } from '../theme';

// Screen C1 - Welcome
export default function WelcomeScreen({ onLogin, onRegister }) {
  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="MoveMate" />
        <Text style={styles.tagline}>Seamless relocation, one tap away</Text>
      </View>
      <View>
        <Button
          title="Get Instant Estimate"
          variant="orange"
          onPress={() => Alert.alert('Coming in Sprint 2', 'The guest instant estimate is built in the next sprint.')}
        />
        <Button title="Log in" onPress={onLogin} />
        <Button title="Create account" variant="outline" onPress={onRegister} />
        <Text style={styles.note}>No account needed for estimates</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'space-between', paddingVertical: 24 },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: '90%', height: 220 },
  tagline: { marginTop: 12, fontSize: 15, color: colors.muted, textAlign: 'center' },
  note: { textAlign: 'center', color: colors.muted, fontSize: 12.5, marginTop: 14 },
});
