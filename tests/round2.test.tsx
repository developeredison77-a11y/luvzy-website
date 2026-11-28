import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type FavoriteProfile, type ReceivedLikeProfile } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { renderApp, resetAppState } from './helpers';

type Member = 'A' | 'B';

const customer = (id: number, name: string) => ({
  id, name, email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: true,
});
const favoriteFor = (member: Member): FavoriteProfile => ({
  id: member === 'A' ? 101 : 202, can_open: true, profile_key: `key-${member}`, name: member === 'A' ? 'Alpha Favorite' : 'Bravo Favorite',
  age: 24, city: 'Mysuru', photo: null, online: true, verified: true, role: 'girl',
});
const likeFor = (member: Member): ReceivedLikeProfile => ({
  id: member === 'A' ? 101 : 202, name: member === 'A' ? 'Alpha Admirer' : 'Bravo Admirer', age: 24, city: 'Mysuru', bio: '', work: '', interests: [], photo: null,
  role: 'girl', online: true, verified: true, liked_you: true, interested_in_you: false, received_at: '2026-11-12T08:00:00.000Z', liked_back: false,
});
const notificationFor = (member: Member) => ({
  id: member === 'A' ? 1 : 2, title: member === 'A' ? 'Notice for member A' : 'Notice for member B', message: 'private', read_at: null, created_at: '2026-11-12T08:00:00.000Z',
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A tiny fake server: the session cookie is the `current` member, and every user-scoped read answers per member. */
function fakeServer() {
  const state: { current: Member | null; pendingFavorites: Array<() => void>; holdFavoritesFor: Member | null; reads: string[] } = {
    current: null, pendingFavorites: [], holdFavoritesFor: null, reads: [],
  };
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    if (url.pathname.includes('sanctum')) return Promise.resolve(json({}));
    if (method === 'POST' && path === '/auth/logout') { state.current = null; return Promise.resolve(json({ message: 'Logged out.' })); }
    if (method === 'POST' && path === '/website/auth/otp/request') return Promise.resolve(json({ challenge_id: 'c1', message: 'Demo code: 123456' }));
    if (method === 'POST' && path === '/website/auth/otp/verify') {
      const body = JSON.parse(String(init?.body)) as { phone: string };
      state.current = body.phone.endsWith('1111111111') ? 'A' : 'B';
      return Promise.resolve(json({ user: customer(state.current === 'A' ? 1 : 2, state.current === 'A' ? 'Alpha Member' : 'Bravo Member') }));
    }
    if (method !== 'GET') return Promise.resolve(json({}));
    state.reads.push(`${state.current ?? 'anon'} ${path}`);
    if (!state.current) return Promise.resolve(json({ message: 'Unauthenticated.' }, 401));
    const member = state.current;
    if (path === '/auth/me') return Promise.resolve(json({ user: customer(member === 'A' ? 1 : 2, member === 'A' ? 'Alpha Member' : 'Bravo Member') }));
    if (path === '/notifications') return Promise.resolve(json({ data: [notificationFor(member)], meta: { unread_count: 1, current_page: 1, last_page: 1 } }));
    if (path === '/home/likes-received') return Promise.resolve(json({ data: [likeFor(member)], meta: { current_page: 1, last_page: 1, total: 1 } }));
    if (path === '/home/favorites') {
      const answer = () => json({ data: [favoriteFor(member)] });
      if (state.holdFavoritesFor === member) return new Promise<Response>((resolve) => { state.pendingFavorites.push(() => resolve(answer())); });
      return Promise.resolve(answer());
    }
    return Promise.resolve(json({ data: [] }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return state;
}

function stubNoise() {
  vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 10, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({
    enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 },
    minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'x',
  });
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: true, comments_enabled: true, reactions_enabled: true });
  vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
}

describe('round 2: shared reads never leak between members', () => {
  beforeEach(() => { resetAppState(); stubNoise(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('API level: completed reads of member A are never served to member B after logout and login', async () => {
    const server = fakeServer();
    server.current = 'A';
    expect((await customerApi.favorites()).data[0].name).toBe('Alpha Favorite');
    expect((await customerApi.inbox()).data[0].title).toBe('Notice for member A');

    await customerApi.logout();
    await customerApi.verifyWebsiteLoginOtp('+912222222222', 'c1', '123456');

    expect((await customerApi.favorites()).data[0].name).toBe('Bravo Favorite');
    expect((await customerApi.inbox()).data[0].title).toBe('Notice for member B');
  });

  it('API level: a read of member A still in flight when A signs out and B signs in is not shared with B', async () => {
    const server = fakeServer();
    server.current = 'A';
    server.holdFavoritesFor = 'A';
    const stale = customerApi.favorites();
    await waitFor(() => expect(server.pendingFavorites).toHaveLength(1));

    await customerApi.logout();
    await customerApi.verifyWebsiteLoginOtp('+912222222222', 'c1', '123456');
    server.holdFavoritesFor = null;
    const fresh = await customerApi.favorites();

    expect(fresh.data[0].name).toBe('Bravo Favorite');
    server.pendingFavorites.forEach((release) => release());
    await stale;
  });

  it('API level: a 401 (session ended) does not leave a failed read behind for the next member', async () => {
    const server = fakeServer();
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 401 });
    server.current = 'B';
    expect((await customerApi.favorites()).data[0].name).toBe('Bravo Favorite');
  });

  it('UI level: sign out of A in the app, sign in as B, and no data of A is shown or requested again', async () => {
    const server = fakeServer();
    server.current = 'A';
    useDemoStore.getState().signIn({ name: 'Alpha Member', role: 'boy' });
    // A has already loaded favorites, likes and notifications in this tab.
    await customerApi.favorites();
    expect((await customerApi.likesReceived()).data[0].name).toBe('Alpha Admirer');
    await customerApi.inbox();
    const user = userEvent.setup();
    renderApp('/profile');

    await user.click(await screen.findByRole('button', { name: /sign out/i }));
    await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
    expect(server.current).toBeNull();

    // Sign in as B through the real login form (real customerApi over the fake server).
    await user.click((await screen.findAllByRole('link', { name: /log ?in|sign in/i }))[0]);
    await user.type(await screen.findByLabelText(/mobile number/i), '2222222222');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.type(await screen.findByLabelText(/verification code digit 1/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await waitFor(() => expect(useDemoStore.getState().profile.name).toBe('Bravo Member'));
    expect(server.current).toBe('B');

    expect((await customerApi.favorites()).data.map((item) => item.name)).toEqual(['Bravo Favorite']);
    expect((await customerApi.inbox()).data.map((item) => item.title)).toEqual(['Notice for member B']);
    expect((await customerApi.likesReceived()).data.map((item) => item.name)).toEqual(['Bravo Admirer']);
    // Home (Liked you section) shows B's likes only.
    expect(await screen.findByText(/bravo admirer/i)).toBeInTheDocument();
    expect(screen.queryByText(/alpha admirer/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/alpha favorite/i)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Notice for member A/);
  });
});
