import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi, type ExploreProfileRecord } from '../src/services/customerApi';
import { resetRevealObserver } from '../src/utils/reveal';
import { renderApp, resetAppState } from './helpers';

// An observer that reports everything it watches as visible (the worst case for pagination: both the page's own
// "load more" sentinel and the reveal observer fire immediately). Entrance animations must not change request counts.
class VisibleObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) { queueMicrotask(() => this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver)); }
  disconnect() {}
  unobserve() {}
}

const person = (id: number, name: string): ExploreProfileRecord => ({
  id, name, age: 24, city: 'Pune', bio: '', work: 'Designer', interests: [], photo: null, role: 'girl', online: true, verified: true,
  available_actions: ['chat'], video_coins_per_minute: 0, audio_coins_per_minute: 0, host_call_plan: null,
});

describe('entrance animation leaves pagination alone', () => {
  beforeEach(() => {
    resetAppState();
    resetRevealObserver();
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Member', role: 'boy' });
    vi.stubGlobal('IntersectionObserver', VisibleObserver);
  });
  afterEach(() => { cleanup(); resetRevealObserver(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('explore: one request per page, items append once, every card is revealed', async () => {
    const pages = [1, 2, 3].map((n) => ({ data: [person(n * 10 + 1, `Member ${n}A`), person(n * 10 + 2, `Member ${n}B`)], meta: { current_page: n, last_page: 3, total: 6 }, filters: { cities: [], interests: [] } }));
    const search = vi.spyOn(customerApi, 'exploreProfiles').mockImplementation(async (_filters, pageNumber = 1) => pages[(pageNumber as number) - 1]);
    renderApp('/explore');
    expect(await screen.findByRole('button', { name: /^View Member 3B/ }, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelectorAll('.nc-explore-person[data-reveal="shown"]').length).toBe(6));
    expect(search.mock.calls.map((call) => call[1] ?? 1)).toEqual([1, 2, 3]);
    expect(document.querySelectorAll('.nc-explore-person')).toHaveLength(6);
    for (const name of ['1A', '1B', '2A', '2B', '3A', '3B']) expect(screen.getAllByRole('button', { name: new RegExp(`^View Member ${name}`) })).toHaveLength(1);
  });

  it('notifications: "Show older" requests exactly the next page and appends without duplicates', async () => {
    const row = (id: number) => ({ id, title: `Note ${id}`, message: 'Body', read_at: '2026-11-11T08:00:00.000Z', created_at: '2026-11-11T08:00:00.000Z', category: 'system' as const, person: null });
    const meta = (current: number) => ({ unread_count: 0, current_page: current, last_page: 2, counts: { all: 4 } });
    const first = { data: [row(1), row(2)], meta: meta(1) };
    const second = { data: [row(3), row(4)], meta: meta(2) };
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(first);
    const pageCall = vi.spyOn(customerApi, 'notificationsPage').mockImplementation(async (_tab, pageNumber = 1) => (pageNumber === 1 ? first : second));
    renderApp('/notifications');
    await screen.findByText('Note 2');
    expect(pageCall.mock.calls.filter((call) => call[1] === 2)).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Show older notifications' }));
    await screen.findByText('Note 4');
    expect(pageCall.mock.calls.filter((call) => call[1] === 2)).toHaveLength(1);
    expect(document.querySelectorAll('.nc-notif-item')).toHaveLength(4);
    await waitFor(() => expect(document.querySelectorAll('.nc-notif-item[data-reveal="shown"]').length).toBe(4));
    expect(screen.queryByRole('button', { name: 'Show older notifications' })).not.toBeInTheDocument();
  });
});
