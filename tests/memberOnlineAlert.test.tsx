import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi, type ExploreProfileRecord, type InboxNotification } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const inbox = (items: InboxNotification[]) => ({ data: items, meta: { unread_count: items.filter((item) => !item.read_at).length, current_page: 1, last_page: 1 } });
const girl = (id: number, name: string): ExploreProfileRecord => ({
  id, name, age: 24, city: 'Kochi', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true,
  available_actions: ['video', 'audio', 'chat'], video_coins_per_minute: 40, audio_coins_per_minute: 20, host_call_plan: null,
});
const online = (id: number, name: string, memberId: number, readAt: string | null = null, createdAt = new Date().toISOString()): InboxNotification => ({
  id, title: `${name} is online now`, message: 'She just came online. Say hello or start a call.', type: 'member_online', category: 'matches', data: { member_id: memberId }, person: girl(memberId, name), read_at: readAt, created_at: createdAt,
});
/** A tiny inbox server for the page and the bell: readAll marks everything read. */
function inboxServer(initial: InboxNotification[]) {
  const state = { items: initial };
  const pageFor = (category = 'all') => {
    const rows = category === 'all' ? state.items : state.items.filter((item) => item.category === category);
    const counts = { all: state.items.length, matches: 0, chats: 0, calls: 0, system: 0 } as Record<string, number>;
    state.items.forEach((item) => { counts[item.category ?? 'system'] += 1; });
    return { data: rows, meta: { unread_count: state.items.filter((item) => !item.read_at).length, current_page: 1, last_page: 1, counts } };
  };
  vi.spyOn(customerApi, 'inbox').mockImplementation(async () => pageFor());
  const page = vi.spyOn(customerApi, 'notificationsPage').mockImplementation(async (category) => pageFor(category));
  const readAll = vi.spyOn(customerApi, 'readAll').mockImplementation(async () => { state.items = state.items.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })); return {}; });
  return { state, page, readAll };
}

describe('notification count for boys', () => {
  beforeEach(() => { resetAppState(); signInWithStubs({ role: 'boy' }); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('updates the bell count the moment a realtime signal arrives, on any page, without a pop-up', async () => {
    const toasts: string[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent<{ title: string }>).detail.title);
    window.addEventListener('luvzy:toast', onToast);
    const read = vi.spyOn(customerApi, 'inbox').mockResolvedValue(inbox([online(1, 'Old Alert', 9)]));
    renderApp('/settings');
    expect(await screen.findByRole('link', { name: 'Notifications, 1 unread' })).toBeInTheDocument();

    read.mockResolvedValue(inbox([online(2, 'Meera Shah', 5), online(1, 'Old Alert', 9)]));
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['notifications'] } })); });

    expect(await screen.findByRole('link', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    expect(screen.queryByText('Meera Shah is online now')).not.toBeInTheDocument();
    expect(toasts).toEqual([]);
    window.removeEventListener('luvzy:toast', onToast);
  });

  it('without a realtime connection, the bell re-checks every 3 seconds on other pages', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const read = vi.spyOn(customerApi, 'inbox').mockResolvedValue(inbox([]));
      renderApp('/settings');
      await waitFor(() => expect(read).toHaveBeenCalled());

      read.mockResolvedValue(inbox([online(10, 'Meera Shah', 5)]));
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
      expect(await screen.findByRole('link', { name: 'Notifications, 1 unread' })).toBeInTheDocument();

      // She went offline and came back: a second notification, and the count goes up again.
      read.mockResolvedValue(inbox([online(11, 'Meera Shah', 5), online(10, 'Meera Shah', 5)]));
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
      expect(await screen.findByRole('link', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('with the Notifications page open, new arrivals show up and are marked read straight away', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const server = inboxServer([online(10, 'Meera Shah', 5)]);
      renderApp('/notifications');

      expect((await screen.findByText('Meera Shah is online now')).closest('article')).toHaveClass('unread');
      await waitFor(() => expect(server.readAll).toHaveBeenCalledTimes(1));
      expect(await screen.findByRole('link', { name: 'Notifications, 0 unread' })).toBeInTheDocument();

      server.state.items = [online(11, 'Tara Pillai', 6), ...server.state.items];
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
      expect((await screen.findByText('Tara Pillai is online now')).closest('article')).toHaveClass('unread');
      await waitFor(() => expect(server.readAll).toHaveBeenCalledTimes(2));
      expect(await screen.findByRole('link', { name: 'Notifications, 0 unread' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks each notification read only once and never loops, even if the server still reports it unread', async () => {
    const stuck = { data: [online(3, 'Meera Shah', 5)], meta: { unread_count: 1, current_page: 1, last_page: 1 } };
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(stuck);
    const pageCalls = vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(stuck);
    const readAll = vi.spyOn(customerApi, 'readAll').mockResolvedValue({});
    renderApp('/notifications');
    await screen.findByText('Meera Shah is online now');
    await waitFor(() => expect(readAll).toHaveBeenCalledTimes(1));
    const settled = pageCalls.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(pageCalls.mock.calls.length - settled).toBeLessThanOrEqual(2);
  });

  it('shows her photo, Message and Call, and opens her profile', async () => {
    inboxServer([online(3, 'Meera Shah', 5)]);
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { id: 5, name: 'Meera Shah', age: 24, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true }, liked: false, interest_sent: false });
    const user = userEvent.setup();
    renderApp('/notifications');

    const item = (await screen.findByText('Meera Shah is online now')).closest('article')!;
    expect(within(item).getByRole('link', { name: /message/i })).toHaveAttribute('href', '/chats/5');
    expect(within(item).getByRole('button', { name: /call/i })).toBeInTheDocument();
    await user.click(within(item).getByRole('button', { name: 'Meera Shah is online now. Open her profile' }));
    expect(await screen.findByRole('heading', { name: 'Meera Shah, 24' })).toBeInTheDocument();
  });

  it('girls get Message but no Call, like on Explore', async () => {
    useDemoStore.getState().signIn({ name: 'Girl Member', role: 'girl' });
    const boyCard = { ...girl(8, 'Arjun'), role: 'boy' as const };
    inboxServer([{ id: 4, title: 'Missed video call', message: 'You missed a video call from Arjun.', type: 'call.missed', category: 'calls', data: { caller_id: 8, call_type: 'video' }, person: boyCard, read_at: null, created_at: new Date().toISOString() }]);
    renderApp('/notifications');

    const item = (await screen.findByText('Missed video call')).closest('article')!;
    expect(within(item).getByRole('link', { name: /message/i })).toHaveAttribute('href', '/chats/8');
    expect(within(item).queryByRole('button', { name: /call back/i })).not.toBeInTheDocument();
  });

  it('filters by tab with counts, groups by day and offers Call back for a missed call', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const server = inboxServer([
      online(1, 'Meera Shah', 5, '2026-11-20T09:00:00.000Z'),
      { id: 2, title: 'Missed audio call', message: 'You missed an audio call from Tara.', type: 'call.missed', category: 'calls', data: { caller_id: 6, call_type: 'audio' }, person: girl(6, 'Tara'), read_at: '2026-11-20T09:00:00.000Z', created_at: yesterday },
      { id: 3, title: 'Coins added', message: '100 coins were added to your wallet.', type: 'wallet.coins_added', category: 'system', data: { coins: 100 }, person: null, read_at: '2026-11-20T09:00:00.000Z', created_at: yesterday },
    ]);
    const user = userEvent.setup();
    renderApp('/notifications');

    expect(await screen.findByRole('tab', { name: 'All (3)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument();
    expect(within(screen.getByText('Coins added').closest('article')!).getByRole('link', { name: /view wallet/i })).toHaveAttribute('href', '/wallet');

    await user.click(screen.getByRole('tab', { name: 'Calls (1)' }));
    await waitFor(() => expect(server.page).toHaveBeenLastCalledWith('calls', 1));
    const call = (await screen.findByText('Missed audio call')).closest('article')!;
    expect(within(call).getByRole('button', { name: /call back/i })).toBeInTheDocument();
    expect(screen.queryByText('Coins added')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Chats (0)' }));
    expect(await screen.findByText(/No chat notifications yet/)).toBeInTheDocument();
  });
});
