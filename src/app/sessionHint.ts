import { useDemoStore } from '../stores/demoStore';
import type { Role } from '../types/models';

const KEY = 'luvzy:member-session';

/**
 * The session lives in an HttpOnly cookie the page cannot read, so the browser remembers (in localStorage) that a member
 * signed in here and which kind of member. While `/auth/me` is still answering, that hint lets the app show the signed-in
 * layout as placeholders instead of the signed-out header. It is only a layout hint: nothing is trusted or fetched from it.
 */
export function readSessionHint(): { role: Role } | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { role?: unknown } | null;
    return value && (value.role === 'boy' || value.role === 'girl') ? { role: value.role } : null;
  } catch {
    return null;
  }
}

export function writeSessionHint(role: Role) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ role })); } catch { /* Storage may be blocked: the hint is optional. */ }
}

export function clearSessionHint() {
  try { window.localStorage.removeItem(KEY); } catch { /* Nothing to clear. */ }
}

/** The remembered member kind while a stored session is being restored (`authStatus === 'checking'`), otherwise null. */
export function useRestoringSession(): { role: Role } | null {
  const checking = useDemoStore((state) => state.authStatus === 'checking');
  return checking ? readSessionHint() : null;
}
