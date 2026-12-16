import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HomeProfile, HomeSnapshot } from '../src/services/customerApi';
import { ApiRequestError, customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { likesPage, receivedLike, renderApp, resetAppState } from './helpers';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

const spotlightSettings = {
  enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 },
  minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'x',
};

function stubSignedIn() {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Likes Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
  vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  useDemoStore.getState().signIn({ name: 'Likes Member', role: 'boy' });
}

function stubHomeRest() {
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue(spotlightSettings);
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as Awaited<ReturnType<typeof customerApi.chatConversations>>);
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: false, comments_enabled: false, reactions_enabled: false } as Awaited<ReturnType<typeof customerApi.homeStorySettings>>);
  vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'favorites').mockResolvedValue({ data: [] });
}

describe('Home: Liked you section', () => {
  beforeEach(() => { resetAppState(); stubSignedIn(); stubHomeRest(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('asks for the newest six, never calls favorites, and links each card to its profile', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(11, 'Aarohi'), receivedLike(12, 'Meera'), receivedLike(13, 'Isha')], { total: 5 }));
    renderApp('/home');

    const section = await waitFor(() => {
      const node = document.getElementById('home-liked-you');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    await within(section).findByRole('link', { name: /View Aarohi's profile/ });
    expect(likes).toHaveBeenCalledWith(1, 6);
    expect(customerApi.favorites).not.toHaveBeenCalled();
    expect(within(section).getByRole('heading', { name: 'Liked you' })).toBeInTheDocument();
    expect(within(section).getByText('5 people')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: /View all likes/ })).toHaveAttribute('href', '/likes');
    expect(within(section).getByRole('link', { name: /View Aarohi's profile/ })).toHaveAttribute('href', '/u/11');
    expect(within(section).getByRole('link', { name: /View Meera's profile/ })).toHaveAttribute('href', '/u/12');
    expect(within(section).getByRole('link', { name: /View Isha's profile/ })).toHaveAttribute('href', '/u/13');
    expect(document.getElementById('home-interested')).not.toBeInTheDocument();
  });

  it.each([
    ['a like', {}, '♥ Liked you'],
    ['an interest', { liked_you: false, interested_in_you: true }, '✦ Interested in you'],
    ['a like and an interest', { interested_in_you: true }, '♥ Liked you · Interested'],
    ['a like that I returned', { liked_back: true }, '♥ Mutual like'],
    ['an interest that I returned', { liked_you: false, interested_in_you: true, liked_back: true }, '✦ Mutual interest'],
    ['a like and interest that I returned', { interested_in_you: true, liked_back: true }, '♥ Mutual like'],
  ])('labels every card for %s', async (_label, overrides, badge) => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(11, 'Aarohi', overrides), receivedLike(12, 'Meera', overrides)]));
    renderApp('/home');
    const section = (await waitFor(() => { const n = document.getElementById('home-liked-you'); expect(n).toBeTruthy(); return n; })) as HTMLElement;
    await within(section).findByRole('link', { name: /View Aarohi's profile/ });
    // Every card carries its own reason badge.
    expect(within(section).getAllByText(badge)).toHaveLength(2);
    expect(within(within(section).getByRole('link', { name: /View Aarohi's profile/ })).getByText(badge)).toBeInTheDocument();
    expect(within(within(section).getByRole('link', { name: /View Meera's profile/ })).getByText(badge)).toBeInTheDocument();
  });

  it('counts one member as "1 person"', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(11, 'Aarohi')]));
    renderApp('/home');
    expect(await screen.findByText('1 person')).toBeInTheDocument();
  });

  it('falls back to the empty state, with no link to view all, and no fixture profiles', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([]));
    renderApp('/home');
    expect(await screen.findByText(/When someone likes you or shows interest in you, they.ll appear here\./)).toBeInTheDocument();
    const section = document.getElementById('home-liked-you') as HTMLElement;
    expect(within(section).getByText('0 people')).toBeInTheDocument();
    expect(within(section).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows an error with Try again that reloads, and recovers', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived').mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}));
    likes.mockResolvedValue(likesPage([receivedLike(11, 'Aarohi')]));
    const user = userEvent.setup();
    renderApp('/home');
    expect(await screen.findByText('Likes could not be loaded.')).toBeInTheDocument();
    const section = document.getElementById('home-liked-you') as HTMLElement;
    await user.click(within(section).getByRole('button', { name: 'Try again' }));
    expect(await within(section).findByRole('link', { name: /View Aarohi's profile/ })).toBeInTheDocument();
    expect(screen.queryByText('Likes could not be loaded.')).not.toBeInTheDocument();
    expect(likes).toHaveBeenCalledTimes(2);
  });

  it('refreshes on a realtime "likes" event and shows the new member', async () => {
    let data = [receivedLike(11, 'Aarohi')];
    const likes = vi.spyOn(customerApi, 'likesReceived').mockImplementation(async () => likesPage(data));
    renderApp('/home');
    await screen.findByRole('link', { name: /View Aarohi's profile/ });
    data = [receivedLike(12, 'Meera'), receivedLike(11, 'Aarohi')];
    const before = likes.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['likes'] } }));
      await waitFor(() => expect(likes.mock.calls.length).toBeGreaterThan(before));
    });
    expect(await screen.findByRole('link', { name: /View Meera's profile/ })).toBeInTheDocument();
  });

  it("Today's Activity shows the total as \"N Liked You\" and links to /likes", async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(11, 'Aarohi')], { total: 12 }));
    renderApp('/home');
    const link = await screen.findByRole('link', { name: /12 Liked You/ });
    expect(link).toHaveAttribute('href', '/likes');
    expect(within(screen.getByLabelText('Community activity')).queryByText(/Favorites/i)).not.toBeInTheDocument();
  });

  it('renders the hero right away while likes are pending, with only the Liked You count as a skeleton', async () => {
    const pending = deferred<ReturnType<typeof likesPage>>();
    vi.spyOn(customerApi, 'likesReceived').mockReturnValue(pending.promise);
    renderApp('/home');

    expect(await screen.findByRole('heading', { name: /good to see you, likes/i })).toBeInTheDocument();
    const activity = screen.getByLabelText('Community activity');
    expect(activity).toHaveAttribute('aria-busy', 'true');
    expect(within(activity).getByText('Loading today’s activity')).toBeInTheDocument();
    expect(await within(activity).findByText(/Unread Chats/)).toBeInTheDocument();
    // The count is a placeholder bone (inert, hidden from assistive technology), not a real link.
    expect(within(activity).queryByRole('link', { name: /\d+ Liked You/ })).not.toBeInTheDocument();
    expect(activity.querySelector('.sk-scope')).toBeInTheDocument();
    expect(document.getElementById('home-liked-you')).toHaveAttribute('aria-busy', 'true');

    pending.resolve(likesPage([receivedLike(11, 'Aarohi')], { total: 4 }));
    expect(await screen.findByText('4 Liked You')).toBeInTheDocument();
    expect(screen.getByLabelText('Community activity')).toHaveAttribute('aria-busy', 'false');
  });

  it('shows an unknown count, not 0, when the first likes request fails', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockRejectedValue(new ApiRequestError('Server unavailable.', {}));
    renderApp('/home');
    const link = await screen.findByRole('link', { name: /Unknown number of Liked You/ });
    expect(link).toHaveAttribute('href', '/likes');
    expect(link.textContent).toContain('–');
    expect(within(screen.getByLabelText('Community activity')).queryByText(/0 Liked You/)).not.toBeInTheDocument();
    const section = document.getElementById('home-liked-you') as HTMLElement;
    expect(await within(section).findByText('Likes could not be loaded.')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(section).queryByText(/\d+ (people|person)/)).not.toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: /View all likes/ })).not.toBeInTheDocument();
  });

  it("Today's Activity shows 0 Liked You when nobody liked me", async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([]));
    renderApp('/home');
    expect(await screen.findByRole('link', { name: /0 Liked You/ })).toHaveAttribute('href', '/likes');
  });
});

describe('/likes page', () => {
  let intersect: () => void;
  beforeEach(() => {
    resetAppState();
    stubSignedIn();
    intersect = () => undefined;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { intersect = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      observe() {} disconnect() {} unobserve() {}
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('shows a new like without a reload while realtime is not connected', async () => {
    let people = [receivedLike(11, 'Aarohi')];
    const load = vi.spyOn(customerApi, 'likesReceived').mockImplementation(async () => likesPage(people));
    renderApp('/likes');

    expect(await screen.findByRole('button', { name: /^View Aarohi/ })).toBeInTheDocument();
    const before = load.mock.calls.length;
    // Someone new likes me: the page picks it up on its next check, no reload.
    people = [receivedLike(12, 'Meera'), ...people];
    expect(await screen.findByRole('button', { name: /^View Meera/ }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^View Aarohi/ })).toBeInTheDocument();
    // Nothing changed after that: the checks do not reload the list again.
    const afterNew = load.mock.calls.length;
    expect(afterNew).toBeGreaterThan(before);
    await new Promise((resolve) => setTimeout(resolve, 3300));
    const reloads = load.mock.calls.slice(afterNew).filter(([, perPage, , signal]) => perPage === 24 && signal !== undefined);
    expect(reloads).toHaveLength(0);
  }, 12000);

  it('lists everyone who liked me, with a badge per card, and opens a profile on click', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(11, 'Aarohi'), receivedLike(12, 'Meera', { liked_you: false, interested_in_you: true })]));
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { id: 12, name: 'Meera', age: 25, city: 'Mysuru', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true }, liked: false, interest_sent: false });
    const user = userEvent.setup();
    renderApp('/likes');

    expect(await screen.findByRole('heading', { name: 'Liked you', level: 1 })).toBeInTheDocument();
    const aarohi = screen.getByRole('button', { name: /^View Aarohi, 25\. Liked you/ });
    const meera = screen.getByRole('button', { name: /^View Meera, 25\. Interested in you/ });
    expect(within(aarohi).getByText('♥ Liked you')).toBeInTheDocument();
    expect(within(meera).getByText('✦ Interested in you')).toBeInTheDocument();
    expect(customerApi.likesReceived).toHaveBeenCalledWith(1, 24, '', expect.anything());

    await user.click(meera);
    expect(await screen.findByRole('heading', { name: 'Meera, 25' })).toBeInTheDocument();
    expect(customerApi.homeProfile).toHaveBeenCalledWith('12');
  });

  it('keeps the search field mounted and focused while typing, and searches once typing pauses', async () => {
    const search = vi.spyOn(customerApi, 'likesReceived').mockImplementation(async (_page, _size, query) => (
      query.trim() ? likesPage([receivedLike(12, 'Anika Rao')]) : likesPage([receivedLike(11, 'Meera Iyer'), receivedLike(12, 'Anika Rao')])
    ));
    const user = userEvent.setup();
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Meera Iyer/ });
    expect(search).toHaveBeenCalledTimes(1);

    const field = screen.getByRole('textbox', { name: 'Search people who liked you' });
    await user.click(field);
    await user.type(field, 'ani');
    expect(screen.getByRole('textbox', { name: 'Search people who liked you' })).toBe(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue('ani');

    expect(await screen.findByRole('button', { name: /View Anika Rao/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /View Meera Iyer/ })).not.toBeInTheDocument();
    // One request for the first load and one for "ani": debounced, not one per letter.
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1][2]).toBe('ani');
    expect(field).toHaveFocus();
  });

  it('renders the real page and cards with placeholder data inside a skeleton scope while loading', async () => {
    const pending = deferred<ReturnType<typeof likesPage>>();
    vi.spyOn(customerApi, 'likesReceived').mockReturnValue(pending.promise);
    renderApp('/likes');

    const status = await screen.findByText('Loading likes', { selector: '.sr-only' });
    expect(status).toHaveAttribute('role', 'status');
    const scope = document.querySelector('.sk-scope') as HTMLElement;
    expect(scope).toHaveAttribute('aria-busy', 'true');
    expect(scope).toHaveAttribute('inert');
    // The real heading text and the real card markup, so wrapping, height and card parts match the loaded page.
    const skeletonHeading = scope.querySelector('.page-hero-row')?.textContent;
    expect(skeletonHeading).toContain('Liked you');
    expect(scope.querySelector('.nc-explore-filters .nc-explore-search')).toBeInTheDocument();
    const cards = scope.querySelectorAll('.profile-grid > .nc-liked-you-card');
    expect(cards).toHaveLength(24);
    const card = cards[0];
    expect(card).toHaveClass('profile-tile', 'profile-card');
    expect(Array.from(card.children).map((child) => child.className.split(' ')[0])).toEqual(['pic-wrap', 'gradient', 'topbadge', 'info']);

    pending.resolve(likesPage([receivedLike(11, 'Meera Iyer')]));
    const real = (await screen.findByRole('button', { name: /^View Meera Iyer/ }));
    expect(real).toHaveClass('profile-tile', 'profile-card');
    expect(Array.from(real.children).map((child) => child.className.split(' ')[0])).toEqual(['pic-wrap', 'gradient', 'topbadge', 'info']);
    expect(document.querySelector('.page-hero-row')?.textContent).toBe(skeletonHeading);
    expect(document.querySelector('.sk-scope')).not.toBeInTheDocument();
  });

  it('shows "Searching likes" skeletons in the results only, and the × button or Escape clears the search', async () => {
    const pending = deferred<ReturnType<typeof likesPage>>();
    vi.spyOn(customerApi, 'likesReceived')
      .mockResolvedValueOnce(likesPage([receivedLike(11, 'Meera Iyer')]))
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(likesPage([receivedLike(11, 'Meera Iyer')]));
    const user = userEvent.setup();
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Meera Iyer/ });

    const field = screen.getByRole('textbox', { name: 'Search people who liked you' });
    await user.type(field, 'zz');
    expect(await screen.findByLabelText('Searching likes')).toBeInTheDocument();
    // The page skeleton is not used for a search: the field and heading stay.
    expect(screen.queryByLabelText('Loading likes')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Liked you', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search people who liked you' })).toBe(field);
    expect(field).toHaveFocus();

    pending.resolve(likesPage([]));
    expect(await screen.findByRole('heading', { name: 'No one found' })).toBeInTheDocument();
    expect(screen.getByText(/Nobody who liked you matches “zz”/)).toBeInTheDocument();

    await user.click(within(field.closest('label')!).getByRole('button', { name: 'Clear search' }));
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(await screen.findByRole('button', { name: /View Meera Iyer/ })).toBeInTheDocument();

    await user.type(field, 'me');
    await user.keyboard('{Escape}');
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('shows "No likes yet" with an Explore people link when nobody liked me', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([]));
    renderApp('/likes');
    expect(await screen.findByRole('heading', { name: 'No likes yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore people' })).toHaveAttribute('href', '/explore');
    expect(screen.queryByRole('heading', { name: 'No one found' })).not.toBeInTheDocument();
  });

  it('loads the next page on scroll and never shows the same member twice', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived').mockImplementation(async (page) => (
      page === 1
        ? likesPage([receivedLike(1, 'Asha One'), receivedLike(2, 'Bela Two')], { current_page: 1, last_page: 2, total: 3 })
        // A like arrived meanwhile and shifted page 2: member 2 comes again.
        : likesPage([receivedLike(2, 'Bela Two'), receivedLike(3, 'Chitra Three')], { current_page: 2, last_page: 2, total: 3 })
    ));
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Bela Two/ });
    expect(screen.getByText('Scroll to load more')).toBeInTheDocument();

    await act(async () => { intersect(); });
    await screen.findByRole('button', { name: /View Chitra Three/ });
    expect(screen.getAllByRole('button', { name: /^View / })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /View Bela Two/ })).toHaveLength(1);
    expect(likes).toHaveBeenLastCalledWith(2, 24, '', expect.anything());
    // Everything is shown: no more sentinel.
    expect(screen.queryByText('Scroll to load more')).not.toBeInTheDocument();
  });

  it('offers Try again when loading more fails, and keeps the people already shown', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived')
      .mockResolvedValueOnce(likesPage([receivedLike(1, 'Asha One')], { current_page: 1, last_page: 2, total: 2 }))
      .mockRejectedValueOnce(new ApiRequestError('Slow down.', {}))
      .mockResolvedValue(likesPage([receivedLike(2, 'Bela Two')], { current_page: 2, last_page: 2, total: 2 }));
    const user = userEvent.setup();
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Asha One/ });
    await act(async () => { intersect(); });
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Slow down.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View Asha One/ })).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /View Bela Two/ })).toBeInTheDocument();
    expect(likes).toHaveBeenCalledTimes(3);
  });

  it('shows the error with Try again when the first load fails, and recovers', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived')
      .mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}))
      .mockResolvedValue(likesPage([receivedLike(1, 'Asha One')]));
    const user = userEvent.setup();
    renderApp('/likes');
    expect(await screen.findByRole('heading', { name: 'Likes could not be loaded' })).toBeInTheDocument();
    expect(screen.getByText('Server unavailable.')).toBeInTheDocument();
    // The search field remains usable on error.
    expect(screen.getByRole('textbox', { name: 'Search people who liked you' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /View Asha One/ })).toBeInTheDocument();
    expect(likes).toHaveBeenCalledTimes(2);
  });

  it('keeps the list on screen when a background refresh of the same search fails', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived')
      .mockResolvedValueOnce(likesPage([receivedLike(1, 'Asha One')]))
      .mockRejectedValue(new ApiRequestError('Server unavailable.', {}));
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Asha One/ });
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['likes'] } })); });
    await waitFor(() => expect(likes).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByLabelText('Searching likes')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /View Asha One/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Likes could not be loaded' })).not.toBeInTheDocument();
    expect(screen.queryByText('Server unavailable.')).not.toBeInTheDocument();
  });

  it('still shows the error when a new search fails', async () => {
    vi.spyOn(customerApi, 'likesReceived')
      .mockResolvedValueOnce(likesPage([receivedLike(1, 'Asha One')]))
      .mockRejectedValue(new ApiRequestError('Search failed.', {}));
    const user = userEvent.setup();
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Asha One/ });
    await user.type(screen.getByRole('textbox', { name: 'Search people who liked you' }), 'zz');
    expect(await screen.findByRole('heading', { name: 'Likes could not be loaded' })).toBeInTheDocument();
    expect(screen.getByText('Search failed.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /View Asha One/ })).not.toBeInTheDocument();
  });

  it('refreshes on likes and safety events but not on presence or profile events', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(1, 'Asha One')]));
    renderApp('/likes');
    await screen.findByRole('button', { name: /View Asha One/ });
    const fire = async (resources: string[]) => act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources } })); });

    await fire(['presence']);
    await fire(['profiles']);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(likes).toHaveBeenCalledTimes(1);

    await fire(['safety']);
    await waitFor(() => expect(likes).toHaveBeenCalledTimes(2));
    await fire(['likes']);
    await waitFor(() => expect(likes).toHaveBeenCalledTimes(3));
  });

  it('is listed as "Liked you" in the navigation menu', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([]));
    const user = userEvent.setup();
    renderApp('/likes');
    await screen.findByRole('heading', { name: 'No likes yet' });
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('navigation', { name: 'All website sections' });
    expect(within(menu).getByRole('link', { name: 'Liked you' })).toHaveAttribute('href', '/likes');
    expect(within(menu).queryByRole('link', { name: /favorites/i })).not.toBeInTheDocument();
  });
});

describe('/profile "My connections"', () => {
  const me: HomeProfile = { id: 7, name: 'Likes Member', age: 25, city: 'Pune', bio: 'Bio', work: '', interests: [], photo: null, role: 'boy', online: true, verified: true };
  const snapshot: HomeSnapshot = {
    profile: me, profile_complete: true, people: [], liked_ids: [], interests_sent: [], interested_people: [], following_ids: [], stories: [],
    posts: [], wallet_coins: 0, people_count: 0, online_count: 0, interest_count: 0,
  };
  beforeEach(() => {
    resetAppState();
    stubSignedIn();
    vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot);
    vi.spyOn(customerApi, 'favorites').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 4 }, filters: { cities: [], interests: [] } });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the Liked you total from likes-received, links to /likes, and counts true Matches', async () => {
    const likes = vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([receivedLike(1, 'Asha One')], { total: 9 }));
    renderApp('/profile');
    const row = await screen.findByRole('link', { name: /9 Liked you/ });
    expect(row).toHaveAttribute('href', '/likes');
    expect(within(row).getByText('People who liked you or showed interest')).toBeInTheDocument();
    expect(likes).toHaveBeenCalledWith(1, 1);
    expect(screen.queryByText(/Profiles you.ve saved/)).not.toBeInTheDocument();
    // Matches = people who like you back (the Matches page's first tab).
    expect(await screen.findByRole('link', { name: /4 Matches/ })).toHaveAttribute('href', '/matches');
    expect(vi.mocked(customerApi.exploreProfiles).mock.calls[0][3]).toBe('mutual');
  });

  it('shows a dash while the total is unknown and updates on a likes realtime event', async () => {
    let total = 2;
    const pending = deferred<ReturnType<typeof likesPage>>();
    const likes = vi.spyOn(customerApi, 'likesReceived').mockReturnValueOnce(pending.promise).mockImplementation(async () => likesPage([], { total }));
    renderApp('/profile');
    // Until the count answers it is a placeholder bone, not a number or a dash.
    await waitFor(() => expect(document.querySelector('a[href="/likes"] .sk-scope')).toBeInTheDocument());
    pending.resolve(likesPage([], { total }));
    expect(await screen.findByRole('link', { name: /^2 Liked you/ })).toBeInTheDocument();
    total = 3;
    await act(async () => {
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['likes'] } }));
      await waitFor(() => expect(likes.mock.calls.length).toBeGreaterThan(1));
    });
    expect(await screen.findByRole('link', { name: /^3 Liked you/ })).toBeInTheDocument();
  });

  it('keeps the dash when the likes request fails', async () => {
    vi.spyOn(customerApi, 'likesReceived').mockRejectedValue(new ApiRequestError('Server unavailable.', {}));
    renderApp('/profile');
    expect(await screen.findByRole('link', { name: /— Liked you/ })).toBeInTheDocument();
  });
});
