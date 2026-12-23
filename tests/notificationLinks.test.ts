import { describe, expect, it } from 'vitest';
import { notificationLinkToPath } from '../src/utils/notificationLinks';

describe('notificationLinkToPath', () => {
  it.each(['/home', '/calls', '/wallet', '/earnings', '/notifications', '/settings', '/host-plans', '/referrals', '/chats'])('keeps %s', (link) => {
    expect(notificationLinkToPath(link)).toBe(link);
  });

  it('maps /spotlight to the website route', () => {
    expect(notificationLinkToPath('/spotlight')).toBe('/featured-spotlight');
  });

  it('maps /profile/{id} to the member profile route', () => {
    expect(notificationLinkToPath('/profile/42')).toBe('/u/42');
  });

  it('opens the person chat for a conversation link, never the conversation id', () => {
    expect(notificationLinkToPath('/chats/9001', { id: 7, handle: 'meera-nair-k7x9q2mb' })).toBe('/chats/meera-nair-k7x9q2mb');
    expect(notificationLinkToPath('/chats/9001', { id: 7 })).toBe('/chats/7');
  });

  it('falls back to the chat list when the row has no person', () => {
    expect(notificationLinkToPath('/chats/9001')).toBe('/chats');
    expect(notificationLinkToPath('/chats/9001', null)).toBe('/chats');
  });

  it('falls back to notifications for unknown or unsafe links', () => {
    expect(notificationLinkToPath('/chats/abc')).toBe('/notifications');
    expect(notificationLinkToPath('/profile/x')).toBe('/notifications');
    expect(notificationLinkToPath('//evil.example.com')).toBe('/notifications');
    expect(notificationLinkToPath('https://evil.example.com')).toBe('/notifications');
    expect(notificationLinkToPath(null)).toBe('/notifications');
  });
});
