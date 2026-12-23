/**
 * Maps the app-style link a notification carries (the backend allowlist) to a website path.
 * Backend allowlist: /home /calls /wallet /earnings /notifications /settings /host-plans /spotlight /referrals /chats /chats/{conversation id} /profile/{member id}.
 * A chat link carries a CONVERSATION id, never a member reference, so it must never reach the /chats/:id route
 * (which reads :id as a member handle or id and would open a chat with an unrelated member).
 */
const SIMPLE_PATHS = new Set(['/home', '/calls', '/wallet', '/earnings', '/notifications', '/settings', '/host-plans', '/referrals', '/chats']);

type NotificationPerson = { id?: number | null; handle?: string | null } | null | undefined;

export function notificationLinkToPath(link: string | null | undefined, person?: NotificationPerson): string {
  if (typeof link !== 'string' || !/^\/(?![/\\])/.test(link)) return '/notifications';
  if (SIMPLE_PATHS.has(link)) return link;
  if (link === '/spotlight') return '/featured-spotlight';
  if (/^\/chats\/\d+$/.test(link)) {
    const reference = person?.handle || (person?.id != null ? String(person.id) : '');
    return reference ? `/chats/${encodeURIComponent(reference)}` : '/chats';
  }
  const profile = /^\/profile\/(\d+)$/.exec(link);
  if (profile) return `/u/${profile[1]}`;
  return '/notifications';
}
