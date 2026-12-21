// Adds settings to app.json at build time (Sprint 6, Android APK).
// GOOGLE_MAPS_ANDROID_KEY comes from the EAS environment variable (never put the key in code).
// Plugins are added only when their package is installed, so "npx expo start" never fails before "npm install".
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
    // Release APK: R8 code shrinking removed WorkManager's database class and the app crashed at start.
    ...(installed('expo-build-properties')
      ? [['expo-build-properties', { android: { enableMinifyInReleaseBuilds: false, enableShrinkResourcesInReleaseBuilds: false } }]]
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
