import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// The login token is kept in the phone's secure storage (Keychain / Keystore).
// On the web build, SecureStore is not available, so localStorage is used instead.
const KEY = 'movemate.session';

export async function loadSession() {
  try {
    const raw = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(KEY)
      : await SecureStore.getItemAsync(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveSession(session) {
  try {
    const raw = JSON.stringify(session);
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, raw);
    else await SecureStore.setItemAsync(KEY, raw);
  } catch {
    /* the user will simply need to log in again next time */
  }
}

export async function clearSession() {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    /* ignore */
  }
}
