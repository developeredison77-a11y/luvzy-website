import { describe, expect, it } from 'vitest';
import { resolveApiBase, resolveRealtimeTls } from '../src/config/env';
import { buildCsp, headersFile, nginxSnippet, securityHeaders } from '../security-headers';
import { androidAppIntentUrl } from '../src/config/appLinks';
import { useRegistrationStore } from '../src/stores/registrationStore';

const where = { protocol: 'http:', hostname: 'localhost' };

describe('environment guard (production never guesses a cleartext API)', () => {
  it('falls back to the dev backend port outside production', () => {
    expect(resolveApiBase({}, where)).toBe('http://localhost:8002');
    expect(resolveApiBase({ VITE_API_BASE_URL: 'http://127.0.0.1:8002/' }, where)).toBe('http://127.0.0.1:8002');
  });
  it('requires an https API URL in production', () => {
    expect(() => resolveApiBase({ PROD: true }, where)).toThrow(/VITE_API_BASE_URL/);
    expect(() => resolveApiBase({ PROD: true, VITE_API_BASE_URL: 'http://api.example.com' }, where)).toThrow(/https/);
    expect(() => resolveApiBase({ PROD: true, VITE_API_BASE_URL: 'not a url' }, where)).toThrow();
    expect(resolveApiBase({ PROD: true, VITE_API_BASE_URL: 'https://api.example.com/' }, where)).toBe('https://api.example.com');
  });
  it('forces TLS for the realtime socket in production, whatever the scheme says', () => {
    expect(resolveRealtimeTls({ PROD: true, VITE_REVERB_SCHEME: 'http' })).toBe(true);
    expect(resolveRealtimeTls({ PROD: true })).toBe(true);
    expect(resolveRealtimeTls({})).toBe(false);
    expect(resolveRealtimeTls({ VITE_REVERB_SCHEME: 'https' })).toBe(true);
  });
});

describe('security headers', () => {
  const env = { VITE_API_BASE_URL: 'https://api.luvzy.example/api', VITE_REVERB_HOST: 'ws.luvzy.example', VITE_REVERB_PORT: '443' };
  it('production CSP is strict and names the real origins', () => {
    const csp = buildCsp(env, 'production');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/script-src 'self' https:\/\/checkout\.razorpay\.com(;|$)/);
    expect(csp).toContain('https://api.luvzy.example');
    expect(csp).toContain('wss://ws.luvzy.example');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain('localhost');
  });
  it('sends the full header set, with HSTS only in production', () => {
    const prod = securityHeaders(env, 'production');
    expect(prod['X-Frame-Options']).toBe('DENY');
    expect(prod['X-Content-Type-Options']).toBe('nosniff');
    expect(prod['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(prod['Permissions-Policy']).toContain('camera=()');
    expect(prod['Permissions-Policy']).toContain('microphone=()');
    expect(prod['Content-Security-Policy']).not.toContain('agora');
    expect(prod['Permissions-Policy']).toContain('geolocation=()');
    expect(prod['Strict-Transport-Security']).toContain('max-age=');
    expect(securityHeaders(env, 'development')['Strict-Transport-Security']).toBeUndefined();
  });
  it('renders the _headers file and nginx snippet from the same headers', () => {
    const headers = securityHeaders(env, 'production');
    expect(headersFile(headers)).toMatch(/^\/\*\n {2}Content-Security-Policy: /);
    expect(nginxSnippet(headers)).toContain('add_header X-Frame-Options "DENY" always;');
  });
  it('caches hashed assets forever and keeps the HTML shell revalidated', () => {
    const headers = securityHeaders(env, 'production');
    const file = headersFile(headers);
    expect(file).toContain('/assets/*\n  Cache-Control: public, max-age=31536000, immutable');
    expect(file).toContain('/\n  Cache-Control: no-cache');
    expect(file).toContain('/index.html\n  Cache-Control: no-cache');

    const nginx = nginxSnippet(headers);
    expect(nginx).toContain('location /assets/ {');
    expect(nginx).toContain('add_header Cache-Control "public, max-age=31536000, immutable" always;');
    expect(nginx).toContain('location = /index.html {');
    expect(nginx).toContain('add_header Cache-Control "no-cache" always;');
    // nginx drops inherited add_header lines in a nested location, so every security header is repeated there.
    for (const name of Object.keys(headers)) {
      expect(nginx.match(new RegExp(`add_header ${name} `, 'g'))).toHaveLength(3);
    }
  });
});

describe('open-app intent and registration state', () => {
  it('keeps the Play Store fallback in the intent URL', () => {
    expect(androidAppIntentUrl()).toMatch(/^intent:\/\/open#Intent;scheme=luvzy;.*S\.browser_fallback_url=/);
  });
  it('holds the registration token in memory only', () => {
    useRegistrationStore.getState().begin({ phone: '+919876543210', challengeId: 'c', token: 't' });
    expect(useRegistrationStore.getState().pending?.token).toBe('t');
    expect(JSON.stringify(window.history.state)).not.toContain('"t"');
    expect(JSON.stringify(localStorage)).not.toContain('+919876543210');
    useRegistrationStore.getState().clear();
    expect(useRegistrationStore.getState().pending).toBeNull();
  });
});
