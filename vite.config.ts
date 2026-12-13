import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { headersFile, nginxSnippet, securityHeaders, type HeaderEnv } from './security-headers';

const PACKAGE_PATTERN = /^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/;

/** A production bundle without these would call a guessed cleartext API (C-09) or open the app by a hijackable scheme (C-13). */
function assertProductionEnv(env: Record<string, string>) {
  if (env.LUVZY_ALLOW_INCOMPLETE_BUILD === '1') return;
  const problems: string[] = [];
  try { if (new URL(env.VITE_API_BASE_URL ?? '').protocol !== 'https:') throw new Error('not https'); } catch { problems.push('VITE_API_BASE_URL must be an https:// URL'); }
  if (!PACKAGE_PATTERN.test(env.VITE_ANDROID_APP_PACKAGE ?? '')) problems.push('VITE_ANDROID_APP_PACKAGE must be the Android application id (package-scoped intent for the open-app link)');
  if (env.VITE_REVERB_APP_KEY && !env.VITE_REVERB_HOST) problems.push('VITE_REVERB_HOST is required when VITE_REVERB_APP_KEY is set');
  if (problems.length) throw new Error(`Production build refused:\n - ${problems.join('\n - ')}\n(set LUVZY_ALLOW_INCOMPLETE_BUILD=1 only for a throwaway local build)`);
}

/** Writes the headers the static host must send next to the bundle: dist/_headers (Netlify, Cloudflare Pages) and dist/security-headers.nginx.conf. */
function securityHeaderFiles(env: HeaderEnv): Plugin {
  return {
    name: 'luvzy-security-header-files',
    apply: 'build',
    generateBundle() {
      const headers = securityHeaders(env, 'production');
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(headers) });
      this.emitFile({ type: 'asset', fileName: 'security-headers.nginx.conf', source: nginxSnippet(headers) });
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', '');
  if (command === 'build' && mode === 'production') assertProductionEnv(env);
  const dev = securityHeaders(env, 'development');
  const prod = securityHeaders(env, 'production');
  // Loopback only by default; LUVZY_DEV_HOST=0.0.0.0 (pnpm dev:lan) opts in to LAN access.
  const host = env.LUVZY_DEV_HOST || '127.0.0.1';
  return {
    plugins: [react(), securityHeaderFiles(env)],
    server: { host, headers: dev },
    // Preview serves the production bundle, so it gets the production policy (minus HSTS on plain http).
    preview: { host, headers: Object.fromEntries(Object.entries(prod).filter(([name]) => name !== 'Strict-Transport-Security')) },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      clearMocks: true,
      testTimeout: 15_000,
      include: ['tests/**/*.test.{ts,tsx}'],
    },
  };
});
