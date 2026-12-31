/**
 * Dynamic Expo config. Expo CLI reads `app.json`, passes it in as `config`, and uses what this
 * function returns.
 *
 * A build-time gate on `EXPO_PUBLIC_API_URL`, which Metro inlines into the JS bundle: it must be an
 * `https://` URL, so every `expo start` and `expo prebuild` refuses to proceed with a plain-HTTP
 * one. `src/config.ts` applies the same rule to the inlined value when the bundle loads.
 *
 * Release version overrides: `APP_VERSION_CODE` (a positive integer, Play's `versionCode`) and
 * `APP_VERSION_NAME` replace `android.versionCode` and `version` from `app.json` when set.
 */
const HTTPS_URL = /^https:\/\/[^\s/?#]+/;

/** Play rejects a versionCode above 2100000000. */
const MAX_VERSION_CODE = 2100000000;

function versionOverrides(config) {
  const versionCodeText = (process.env.APP_VERSION_CODE ?? '').trim();
  const versionName = (process.env.APP_VERSION_NAME ?? '').trim();
  let android = config.android;
  if (versionCodeText !== '') {
    const versionCode = Number(versionCodeText);
    if (!/^[0-9]+$/.test(versionCodeText) || versionCode < 1 || versionCode > MAX_VERSION_CODE) {
      throw new Error(
        `APP_VERSION_CODE must be an integer from 1 to ${MAX_VERSION_CODE} (got ${JSON.stringify(
          versionCodeText,
        )}).`,
      );
    }
    android = { ...config.android, versionCode };
  }
  return {
    ...config,
    ...(versionName !== '' ? { version: versionName } : {}),
    android,
  };
}

module.exports = ({ config }) => {
  const apiUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (!HTTPS_URL.test(apiUrl)) {
    throw new Error(
      `EXPO_PUBLIC_API_URL must be an https:// URL (got ${JSON.stringify(
        apiUrl,
      )}). Set it in .env at the repository root.`,
    );
  }
  return versionOverrides(config);
};
