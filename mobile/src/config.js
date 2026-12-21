import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Works out where the Express API is.
// On a real phone with Expo Go, "localhost" would be the phone itself, so we use
// the computer's IP address that the Expo dev server is already running on.
function guessApiUrl() {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && host !== 'localhost' && !host.includes('exp.direct')) return `http://${host}:5000`;
  if (Platform.OS === 'android') return 'http://10.0.2.2:5000'; // Android emulator -> computer
  return 'http://localhost:5000'; // iOS simulator and web browser
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || guessApiUrl()).replace(/\/$/, '');

// Shown on the home screen so you can check which version the phone is running.
export const APP_VERSION = '1.4 · Sprint 6';
