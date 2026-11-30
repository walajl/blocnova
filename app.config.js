const { withAndroidManifest } = require('expo/config-plugins');
const base = require('./app.json');

/**
 * Dynamic Expo config.
 *
 * Exists first so the web build's base path can differ between local testing and
 * GitHub Pages. A project site is served from /<repo>, so assets must be
 * requested from there — but hardcoding that in app.json would break `serve
 * dist` locally, which expects the root. The CI workflow sets EXPO_BASE_URL;
 * everything else leaves it unset and builds for the root as before.
 *
 * The hospital APK (eas.json profile `hopital`, BLOCNOVA_HOPITAL=1) talks to a
 * server on the hospital LAN over plain http://, which a release Android build
 * refuses by default. Only that build allows it; the cloud APK stays https-only.
 */
const httpLocal = (config) =>
  withAndroidManifest(config, (c) => {
    c.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
    return c;
  });

module.exports = () => {
  const config = {
    ...base.expo,
    experiments: {
      ...base.expo.experiments,
      ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}),
    },
  };
  return process.env.BLOCNOVA_HOPITAL === '1' ? httpLocal(config) : config;
};
