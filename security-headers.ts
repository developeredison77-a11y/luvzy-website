/**
 * Security response headers for the SPA origin. Pure functions (no Node APIs) so vite.config.ts, the build step that
 * writes dist/_headers and tests all share one definition. frame-ancestors only works as an HTTP header, never a meta tag.
 */
export type HeaderEnv = {
  VITE_API_BASE_URL?: string;
  VITE_REVERB_HOST?: string;
  VITE_REVERB_PORT?: string;
  VITE_REVERB_SCHEME?: string;
};
export type HeaderMode = 'production' | 'development';

const AGORA_HTTPS = ['https://*.agora.io', 'https://*.agoraio.cn', 'https://*.sd-rtn.com'];
const AGORA_WSS = ['wss://*.agora.io', 'wss://*.agoraio.cn', 'wss://*.sd-rtn.com'];

/** Vite fingerprints asset file names, so a file under /assets/ never changes contents. */
const ASSETS_CACHE = 'public, max-age=31536000, immutable';
/** The HTML shell must be revalidated so a new deploy is picked up immediately. */
const HTML_CACHE = 'no-cache';

function origin(value: string | undefined): string | null {
  try { return value ? new URL(value).origin : null; } catch { return null; }
}

function reverbOrigin(env: HeaderEnv, tls: boolean): string | null {
  const host = env.VITE_REVERB_HOST?.trim();
  if (!host) return null;
  const port = env.VITE_REVERB_PORT?.trim();
  const scheme = tls ? 'wss' : 'ws';
  return `${scheme}://${host}${port && !(tls && port === '443') ? `:${port}` : ''}`;
}

export function buildCsp(env: HeaderEnv, mode: HeaderMode): string {
  const prod = mode === 'production';
  const api = origin(env.VITE_API_BASE_URL);
  const reverb = reverbOrigin(env, prod || env.VITE_REVERB_SCHEME === 'https');
  const connect = ["'self'", api, reverb, ...AGORA_HTTPS, ...AGORA_WSS, 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'];
  // Vite's dev server needs an inline React-refresh preamble and a websocket for hot reload; production gets neither.
  if (!prod) connect.push('ws://localhost:*', 'ws://127.0.0.1:*', 'http://localhost:*', 'http://127.0.0.1:*');
  const assets = ["'self'", 'data:', 'blob:', api, ...(prod ? [] : ['http://localhost:*', 'http://127.0.0.1:*'])];
  const directives: Record<string, Array<string | null>> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", 'https://checkout.razorpay.com', ...(prod ? [] : ["'unsafe-inline'"])],
    // React renders style attributes; the legal pages import Google Fonts CSS.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'img-src': assets,
    'media-src': assets,
    'connect-src': connect,
    'frame-src': ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
    'worker-src': ["'self'", 'blob:'],
    'form-action': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values.filter(Boolean))].join(' ')}`)
    .join('; ');
}

export function securityHeaders(env: HeaderEnv, mode: HeaderMode): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Security-Policy': buildCsp(env, mode),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Calls need the camera and microphone on this origin only. Location is never used.
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=(self), display-capture=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  };
  if (mode === 'production') headers['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
  return headers;
}

/** Netlify / Cloudflare Pages `_headers` file body. */
export function headersFile(headers: Record<string, string>): string {
  const security = Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`).join('\n');
  return [
    `/*\n${security}`,
    `/assets/*\n  Cache-Control: ${ASSETS_CACHE}`,
    `/\n  Cache-Control: ${HTML_CACHE}`,
    `/index.html\n  Cache-Control: ${HTML_CACHE}`,
  ].join('\n\n') + '\n';
}

/** nginx `add_header` lines for a server block that serves dist/. */
export function nginxSnippet(headers: Record<string, string>): string {
  const addHeaders = (indent = '') => Object.entries(headers).map(([name, value]) => `${indent}add_header ${name} "${value.replace(/"/g, '\\"')}" always;`).join('\n');
  // nginx drops every inherited add_header in a location that declares one, so each location repeats the security set.
  return [
    addHeaders(),
    `location /assets/ {\n${addHeaders('  ')}\n  add_header Cache-Control "${ASSETS_CACHE}" always;\n}`,
    `location = /index.html {\n${addHeaders('  ')}\n  add_header Cache-Control "${HTML_CACHE}" always;\n}`,
  ].join('\n\n') + '\n';
}
