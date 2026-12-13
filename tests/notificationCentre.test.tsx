import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const item = (over: Record<string, unknown>) => ({ id: 1, title: 'Item', message: 'Body', read_at: '2026-11-11T08:00:00.000Z', created_at: '2026-11-11T08:00:00.000Z', category: 'system' as const, person: null, ...over });
const pageOf = (data: ReturnType<typeof item>[]) => ({ data, meta: { unread_count: 0, current_page: 1, last_page: 1, counts: { all: data.length } } });

describe('Notification centre (images, links, engagement)', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows a lazy thumbnail with alt text when the notification has an image', async () => {
    const page = pageOf([item({ id: 5, title: 'Weekend offer', image: 'https://cdn.example.com/offer.png' })]);
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    useDemoStore.getState().signIn();
    renderApp('/notifications');
    const image = await screen.findByRole('img', { name: 'Weekend offer' });
    expect(image).toHaveAttribute('src', 'https://cdn.example.com/offer.png');
    expect(image).toHaveAttribute('loading', 'lazy');
  });

  it('opens an internal link, marks read and records a click; ignores engagement errors', async () => {
    const page = pageOf([item({ id: 8, title: 'Top up now', link: '/wallet' })]);
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    const read = vi.spyOn(customerApi, 'read').mockResolvedValue({});
    const engagement = vi.spyOn(customerApi, 'engagement').mockRejectedValue(new Error('offline'));
    vi.spyOn(customerApi, 'wallet').mockRejectedValue(new Error('not needed'));
    useDemoStore.getState().signIn();
    renderApp('/notifications');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Top up now' }));
    expect(read).toHaveBeenCalledWith(8);
    expect(engagement).toHaveBeenCalledWith(8, 'clicked');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Notifications', level: 1 })).not.toBeInTheDocument());
  });

  it('never navigates to an external link', async () => {
    const page = pageOf([item({ id: 9, title: 'Sneaky', link: 'https://evil.example.com' }), item({ id: 10, title: 'Sneaky 2', link: '//evil.example.com' })]);
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    const engagement = vi.spyOn(customerApi, 'engagement').mockResolvedValue({});
    useDemoStore.getState().signIn();
    renderApp('/notifications');
    await screen.findByText('Sneaky');
    expect(screen.queryByRole('button', { name: 'Sneaky' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sneaky 2' })).not.toBeInTheDocument();
    expect(engagement).not.toHaveBeenCalled();
  });

  it('promotional switch loads from the API and sends only its own field', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'M', email: null, profile_type: 'boy', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true } });
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total: 0 } });
    vi.spyOn(customerApi, 'notificationPreferences').mockResolvedValue({ notifications_enabled: true, promotional_notifications_enabled: true });
    const save = vi.spyOn(customerApi, 'promotionalPreference').mockResolvedValue({ notifications_enabled: true, promotional_notifications_enabled: false });
    renderApp('/settings?section=notifications');
    const toggle = await screen.findByRole('button', { name: /promotional notifications/i });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByText('Essential account and transaction notifications are not affected.')).toBeInTheDocument();
    await userEvent.setup().click(toggle);
    expect(save).toHaveBeenCalledWith(false);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'false'));
  });

  it('API helpers send the right requests', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ notifications_enabled: true, promotional_notifications_enabled: false }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await customerApi.promotionalPreference(false);
      await customerApi.engagement(3, 'clicked');
      const calls = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).filter(([url]) => !url.includes('csrf-cookie'));
      const promo = calls.find(([url]) => url.endsWith('/notification-preferences'))!;
      expect(promo[1].method).toBe('PATCH');
      expect(JSON.parse(String(promo[1].body))).toEqual({ promotional_notifications_enabled: false });
      const eng = calls.find(([url]) => url.endsWith('/notifications/3/engagement'))!;
      expect(eng[1].method).toBe('POST');
      expect(JSON.parse(String(eng[1].body))).toEqual({ event: 'clicked', source: 'inbox' });
    } finally { vi.unstubAllGlobals(); }
  });
});
