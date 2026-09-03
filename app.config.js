const base = require('./app.json');

/**
 * Dynamic Expo config.
 *
 * Exists only so the web build's base path can differ between local testing and
 * GitHub Pages. A project site is served from /<repo>, so assets must be
 * requested from there — but hardcoding that in app.json would break `serve
 * dist` locally, which expects the root. The CI workflow sets EXPO_BASE_URL;
 * everything else leaves it unset and builds for the root as before.
 */
module.exports = () => ({
  ...base.expo,
  experiments: {
    ...base.expo.experiments,
    ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}),
  },
});
