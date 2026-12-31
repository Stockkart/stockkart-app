/**
 * Build-time configuration. `EXPO_PUBLIC_*` variables are inlined into the bundle by Metro, so the
 * values checked here are fixed at build time. `app.config.js` applies the API URL rule before any
 * build starts; this module repeats it on the inlined value so a bundle can never carry a
 * plain-HTTP API URL. A bad value throws on first import, before any screen renders.
 *
 * `new URL()` is deliberately not used: React Native's built-in `URL` throws "not implemented"
 * for `protocol` and most other getters.
 */

/** `https://` followed by a host: no whitespace, path, query or fragment inside the host. */
const HTTPS_URL = /^https:\/\/[^\s/?#]+/;

/**
 * Returns `value` trimmed and without trailing slashes, or throws when it is missing, is not a
 * URL, or does not use `https://`. `name` is only used in the error message.
 */
export function requireHttpsUrl(name: string, value: string | undefined): string {
  const trimmed = (value ?? '').trim();
  if (trimmed === '') {
    throw new Error(`${name} is not set. The StockKart app needs an https:// API URL.`);
  }
  if (!HTTPS_URL.test(trimmed)) {
    throw new Error(
      `${name} must be an https:// URL, got ${JSON.stringify(trimmed)}. ` +
        'The StockKart app never uses plain HTTP.',
    );
  }
  return trimmed.replace(/\/+$/, '');
}

/**
 * The web app's address: `EXPO_PUBLIC_WEB_URL` when set (must be https://), else the API origin
 * with a leading `api.` dropped (`https://api.stockkart.co.in/api/v1` → `https://stockkart.co.in`).
 */
export function webUrl(value: string | undefined, apiUrl: string): string {
  if ((value ?? '').trim() !== '') {
    return requireHttpsUrl('EXPO_PUBLIC_WEB_URL', value);
  }
  const match = /^https:\/\/([^\s/?#]+)/.exec(apiUrl);
  if (!match) {
    throw new Error('EXPO_PUBLIC_API_URL must be an https:// URL to derive the web URL from.');
  }
  return `https://${match[1].replace(/^api\./, '')}`;
}

/** Base URL of inventory-api, e.g. `https://api.stockkart.co.in/api/v1`. Never `http://`. */
export const API_URL = requireHttpsUrl('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL);

/** Base URL of the web app, for "Open on computer" links and "Forgot password?". */
export const WEB_URL = webUrl(process.env.EXPO_PUBLIC_WEB_URL, API_URL);

/**
 * The Google OAuth **web** client id (the one the web uses, so inventory-api accepts the ID token's
 * audience). Optional: empty hides "Continue with Google". Public by design; no secret.
 */
export const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();
