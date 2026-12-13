type Env = { PROD?: boolean; VITE_API_BASE_URL?: string; VITE_REVERB_SCHEME?: string };
type Where = { protocol: string; hostname: string };

const stripSlash = (value: string) => value.replace(/\/$/, '');

/**
 * The API origin. Development falls back to the backend dev port on the current host. A production build never guesses:
 * it needs an explicit https URL, so credentials are not sent in cleartext to a host nobody configured.
 */
export function resolveApiBase(env: Env, where: Where): string {
  const configured = env.VITE_API_BASE_URL?.trim();
  if (!env.PROD) return stripSlash(configured || `${where.protocol}//${where.hostname}:8002`);
  let url: URL | null = null;
  try { url = configured ? new URL(configured) : null; } catch { url = null; }
  if (!url || url.protocol !== 'https:') throw new Error('VITE_API_BASE_URL must be set to an https:// URL in a production build.');
  return stripSlash(configured as string);
}

/** Reverb over TLS unless a development build explicitly asks for plain ws (VITE_REVERB_SCHEME=http). Production is always TLS. */
export function resolveRealtimeTls(env: Env): boolean {
  if (env.PROD) return true;
  return (env.VITE_REVERB_SCHEME ?? 'http') === 'https';
}

export const apiBase = resolveApiBase(import.meta.env, window.location);
export const realtimeTls = resolveRealtimeTls(import.meta.env);
