// Adds secrets from the environment to app.json at build time (Sprint 6, Android APK).
// GOOGLE_MAPS_ANDROID_KEY: a Google key with "Maps SDK for Android" enabled. Expo Go does not
// need it, but the installed APK shows a blank map without it. Set it in eas.json or as an EAS secret.
// The expo-location plugin is added only when the package is installed, so "npx expo start"
// still works before "npx expo install expo-location react-native-maps" has been run.
function installed(name) {
  try { require.resolve(`${name}/package.json`, { paths: [__dirname] }); return true; } catch { return false; }
}

// The expo-location plugin (location permission text for app builds) is added only when the
// package is installed, so "npx expo start" never fails before "npm install".
function installed(name) {
  try {
    require.resolve(`${name}/package.json`, { paths: [__dirname] });
    return true;
  } catch {
    return false;
  }
}

const LOCATION_TEXT = 'MoveMate shares your location with the customer while you drive a move.';

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins || []),
    ...(installed('expo-location') ? [['expo-location', { locationWhenInUsePermission: LOCATION_TEXT }]] : []),
  ],
  plugins: [
    ...(config.plugins || []),
    ...(installed('expo-location')
      ? [['expo-location', { locationWhenInUsePermission: 'MoveMate shares your location with the customer while you drive a move.' }]]
      : []),
  ],
  android: {
    ...config.android,
    config: {
      ...(config.android?.config || {}),
      googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY || '' },
    },
  },
});
