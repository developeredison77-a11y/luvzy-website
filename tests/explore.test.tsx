import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi, type ExploreProfileRecord, type ExploreProfilesResponse } from '../src/services/customerApi';
import { renderApp, resetAppState } from './helpers';

const person = (id: number, name: string): ExploreProfileRecord => ({
  id, name, age: 24, city: 'Pune', bio: '', work: 'Designer', interests: [], photo: null, role: 'girl', online: true, verified: true,
  available_actions: ['chat'], video_coins_per_minute: 0, audio_coins_per_minute: 0, host_call_plan: null,
});
const page = (people: ExploreProfileRecord[]): ExploreProfilesResponse => ({ data: people, meta: { current_page: 1, last_page: 1, total: people.length }, filters: { cities: [], interests: [] } });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe('Explore search', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Explore Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Explore Member', role: 'boy' });
    // jsdom has no IntersectionObserver; the page only uses it for "load more".
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('keeps loading pages while the sentinel stays on screen, as after a fast scroll to the bottom', async () => {
    // Like a real observer, report the sentinel as visible as soon as it is observed. An observer that keeps watching
    // never reports it again, so the page must observe afresh after each page to reach the end.
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element) { queueMicrotask(() => this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver)); }
      disconnect() {}
      unobserve() {}
    });
    const pages = [1, 2, 3].map((n) => ({ data: [person(n * 10 + 1, `Member ${n}A`), person(n * 10 + 2, `Member ${n}B`)], meta: { current_page: n, last_page: 3, total: 6 }, filters: { cities: [], interests: [] } }));
    const search = vi.spyOn(customerApi, 'exploreProfiles').mockImplementation(async (_filters, pageNumber = 1) => pages[(pageNumber as number) - 1]);
    renderApp('/explore');
    expect(await screen.findByRole('button', { name: /^View Member 3B/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button', { name: /^View Member 1A/ })).toBeInTheDocument();
  });

  it('keeps the search field focused while typing and searches once typing pauses', async () => {
    const search = vi.spyOn(customerApi, 'exploreProfiles').mockImplementation(async (filters) => (
      filters.query.trim() ? page([person(2, 'Anika Rao')]) : page([person(1, 'Meera Iyer'), person(2, 'Anika Rao')])
    ));
    const user = userEvent.setup();
    renderApp('/explore');
    expect(await screen.findByRole('button', { name: /^View Meera Iyer/ })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);

    const field = screen.getByRole('textbox', { name: 'Search people' });
    await user.click(field);
    await user.type(field, 'ani');
    // Typing never swaps the field out, so it keeps focus and every letter lands.
    expect(screen.getByRole('textbox', { name: 'Search people' })).toBe(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue('ani');

    expect(await screen.findByRole('button', { name: /^View Anika Rao/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^View Meera Iyer/ })).not.toBeInTheDocument());
    // One request for the first load and one for "ani", not one per letter.
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1][0].query).toBe('ani');
    expect(field).toHaveFocus();

    await user.type(field, 'k');
    expect(field).toHaveValue('anik');
    expect(field).toHaveFocus();
  });

  it('shows a searching state in the results only, and the × button or Escape clears the search and keeps focus', async () => {
    const pending = deferred<ExploreProfilesResponse>();
    vi.spyOn(customerApi, 'exploreProfiles')
      .mockResolvedValueOnce(page([person(1, 'Meera Iyer')]))
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(page([person(1, 'Meera Iyer')]));
    const user = userEvent.setup();
    renderApp('/explore');
    await screen.findByRole('button', { name: /^View Meera Iyer/ });

    const field = screen.getByRole('textbox', { name: 'Search people' });
    await user.type(field, 'zz');
    // While the search runs the heading and the field stay; only the results show the loading cards.
    expect(await screen.findByLabelText('Searching profiles')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Explore', exact: true })).toBeInTheDocument();
    expect(field).toHaveFocus();

    pending.resolve(page([]));
    expect(await screen.findByRole('heading', { name: 'No profiles found' })).toBeInTheDocument();
    expect(screen.getByText(/Nothing matches “zz”/)).toBeInTheDocument();

    // The empty state offers a "Clear search" button too; use the × inside the field.
    await user.click(within(field.closest('label')!).getByRole('button', { name: 'Clear search' }));
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(await screen.findByRole('button', { name: /^View Meera Iyer/ })).toBeInTheDocument();

    await user.type(field, 'me');
    expect(within(field.closest('label')!).getByRole('button', { name: 'Clear search' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('uses the Home card: heart likes a girl, and tapping the card opens her profile', async () => {
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([{ ...person(5, 'Sanya Kapoor'), available_actions: ['video', 'audio', 'chat'], liked: false }]));
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { id: 5, name: 'Sanya Kapoor', age: 24, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true }, liked: true, interest_sent: false });
    const user = userEvent.setup();
    renderApp('/explore');

    const card = (await screen.findByRole('button', { name: 'View Sanya Kapoor, 24' })).closest('article')!;
    expect(card).toHaveClass('nc-dashboard-person');
    expect(within(card).getByText('Online')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /video call/i })).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Chat with Sanya Kapoor' })).toHaveAttribute('href', '/chats/5');

    await user.click(within(card).getByRole('button', { name: 'Like Sanya Kapoor' }));
    expect(interaction).toHaveBeenCalledWith(5, 'like', true);
    expect(await within(card).findByRole('button', { name: 'Unlike Sanya Kapoor' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'View Sanya Kapoor, 24' }));
    expect(await screen.findByRole('heading', { name: 'Sanya Kapoor, 24' })).toBeInTheDocument();
  });

  it('shows Interest for boys (to a girl), offers only chat, and withdraws a like or an interest', async () => {
    useDemoStore.getState().signIn({ name: 'Explore Member', role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Explore Member', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    const boy = (id: number, name: string, extra: Partial<ExploreProfileRecord>) => ({ ...person(id, name), role: 'boy' as const, available_actions: ['video', 'audio', 'chat'] as Array<'video' | 'audio' | 'chat'>, ...extra });
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([boy(21, 'Arjun', { interest_sent: false }), boy(22, 'Rahul', { liked: true })]));
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    const user = userEvent.setup();
    renderApp('/online');

    const arjun = (await screen.findByRole('button', { name: 'View Arjun, 24' })).closest('article')!;
    expect(within(arjun).queryByRole('button', { name: /video call/i })).not.toBeInTheDocument();
    expect(within(arjun).queryByRole('button', { name: /^Like / })).not.toBeInTheDocument();
    await user.click(within(arjun).getByRole('button', { name: 'Show interest in Arjun' }));
    expect(interaction).toHaveBeenLastCalledWith(21, 'interest', true);
    expect(await within(arjun).findByRole('button', { name: 'Withdraw interest in Arjun' })).toHaveTextContent('Interested');

    // Home's Interest can be stored as a like; withdrawing removes it.
    const rahul = screen.getByRole('button', { name: 'View Rahul, 24' }).closest('article')!;
    await user.click(within(rahul).getByRole('button', { name: 'Withdraw interest in Rahul' }));
    expect(interaction).toHaveBeenLastCalledWith(22, 'like', false);
    expect(await within(rahul).findByRole('button', { name: 'Show interest in Rahul' })).toHaveTextContent('Interest');
  });

  it('hides the age and "Available for" filters from a girl browsing boys, and keeps them for boys', async () => {
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([person(1, 'Meera Iyer')]));
    const user = userEvent.setup();
    renderApp('/explore');
    expect(await screen.findByRole('button', { name: /^View Meera Iyer/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More Filters' }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Video call' })).toBeInTheDocument();
    cleanup();

    useDemoStore.getState().signIn({ name: 'Explore Member', role: 'girl' });
    renderApp('/online');
    expect(await screen.findByRole('textbox', { name: 'Search people' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More Filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    cleanup();

    renderApp('/online');
    expect(await screen.findByRole('textbox', { name: 'Search people' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More Filters' })).not.toBeInTheDocument();
  });

  it('puts the heart back when liking fails', async () => {
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([{ ...person(6, 'Diya'), liked: false }]));
    vi.spyOn(customerApi, 'setHomeInteraction').mockRejectedValue(new Error('Too many requests.'));
    const user = userEvent.setup();
    renderApp('/explore');
    await user.click(await screen.findByRole('button', { name: 'Like Diya' }));
    expect(await screen.findByRole('button', { name: 'Like Diya' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('Matches shows people who like you back, with a "You liked" tab for everyone you liked', async () => {
    const list = vi.spyOn(customerApi, 'exploreProfiles').mockImplementation(async (_filters, _page, _signal, scope) => (
      scope === 'mutual' ? page([{ ...person(5, 'Sanya Kapoor'), liked: true }]) : page([{ ...person(5, 'Sanya Kapoor'), liked: true }, { ...person(6, 'Diya Shah'), liked: true }])
    ));
    const user = userEvent.setup();
    renderApp('/matches');

    expect(await screen.findByRole('tab', { name: 'Matches' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('button', { name: /^View Sanya Kapoor/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^View Diya Shah/ })).not.toBeInTheDocument();
    expect(list.mock.calls[0][3]).toBe('mutual');
    expect(screen.getByRole('link', { name: /See who liked you/ })).toHaveAttribute('href', '/likes');

    await user.click(screen.getByRole('tab', { name: 'You liked' }));
    expect(await screen.findByRole('button', { name: /^View Diya Shah/ })).toBeInTheDocument();
    expect(list.mock.calls.at(-1)![3]).toBe(true);
  });

  it('shows a helpful empty state when there are no matches yet', async () => {
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([]));
    renderApp('/matches');
    expect(await screen.findByRole('heading', { name: 'No matches yet' })).toBeInTheDocument();
    expect(screen.getByText(/When someone you like likes you back/)).toBeInTheDocument();
  });

  it('puts Liked you and Matches in the header', async () => {
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([]));
    renderApp('/explore');
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
    const labels = within(nav).getAllByRole('link').map((link) => link.textContent?.trim());
    expect(labels.slice(0, 4)).toEqual(['Home', 'Explore', 'Liked you', 'Matches']);
  });

  it('removes a card from Matches as soon as its like is removed, and keeps it if that fails', async () => {
    const list = vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([{ ...person(5, 'Sanya Kapoor'), liked: true }, { ...person(6, 'Diya Shah'), liked: true }]));
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValueOnce({ active: false }).mockRejectedValueOnce(new Error('Network down'));
    const user = userEvent.setup();
    renderApp('/matches');

    await user.click(await screen.findByRole('button', { name: 'Unlike Sanya Kapoor' }));
    expect(interaction).toHaveBeenCalledWith(5, 'like', false);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^View Sanya Kapoor/ })).not.toBeInTheDocument());
    // No reload was needed: the list was not fetched again.
    expect(list).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Unlike Diya Shah' }));
    expect(await screen.findByRole('button', { name: 'Unlike Diya Shah' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^View Diya Shah/ })).toBeInTheDocument();
  });

  it('shows Liked on a profile I liked from a card, and the button withdraws it', async () => {
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { id: 7, name: 'Nila Joseph', age: 26, city: 'Kochi', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true }, liked: true, interest_sent: false });
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: false });
    const user = userEvent.setup();
    renderApp('/home/profile/7');

    const interested = await screen.findByRole('button', { name: 'Unlike Nila Joseph' });
    expect(interested).toHaveTextContent('Liked');
    expect(interested).toHaveAttribute('aria-pressed', 'true');
    await user.click(interested);
    expect(interaction).toHaveBeenCalledWith(7, 'like', false);
    const send = await screen.findByRole('button', { name: 'Like Nila Joseph' });
    expect(send).toHaveTextContent('Like');
    await user.click(send);
    expect(interaction).toHaveBeenLastCalledWith(7, 'like', true);
    expect(await screen.findByRole('button', { name: 'Unlike Nila Joseph' })).toHaveTextContent('Liked');
  });

  it('shows everyone online on /online, with search, and a friendly empty state', async () => {
    const search = vi.spyOn(customerApi, 'exploreProfiles').mockImplementation(async (filters) => (
      filters.query === 'nobody' ? page([]) : page([person(5, 'Sanya Kapoor'), person(6, 'Meera Nair')])
    ));
    const user = userEvent.setup();
    renderApp('/online');

    expect(await screen.findByRole('heading', { name: 'Online now', level: 1 })).toBeInTheDocument();
    expect((await screen.findAllByRole('button', { name: /Sanya Kapoor/ })).length).toBeGreaterThan(0);
    // The list asks the server for online members only.
    expect(search).toHaveBeenLastCalledWith(expect.anything(), 1, expect.anything(), 'online', 24);

    search.mockResolvedValue(page([]));
    await user.type(screen.getByRole('textbox', { name: 'Search people' }), 'nobody');
    expect(await screen.findByText('No profiles found')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Search people' }));
    expect(await screen.findByText('Nobody is online right now')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore profiles' })).toHaveAttribute('href', '/explore');
  });
});


/** Class names of an element's children, the structural fingerprint a skeleton must share with the loaded card. */
const childShape = (node: Element | null) => Array.from(node?.children ?? []).map((child) => child.tagName.toLowerCase());
const hasAll = (node: Element | null, classes: string[]) => classes.every((name) => node?.classList.contains(name));

describe('Explore and Matches loading skeleton', () => {
  const fullGirl = (id: number, name: string): ExploreProfileRecord => ({ ...person(id, name), available_actions: ['video', 'audio', 'chat'], video_coins_per_minute: 24, audio_coins_per_minute: 12 });
  function signIn(role: 'boy' | 'girl') {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Explore Member', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Explore Member', role });
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} });
  }
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('renders skeleton cards with the loaded card\'s own classes and button row, then swaps to the real card', async () => {
    signIn('boy');
    const pending = deferred<ExploreProfilesResponse>();
    vi.spyOn(customerApi, 'exploreProfiles').mockReturnValue(pending.promise);
    renderApp('/explore');

    const skeletonCards = await waitFor(() => {
      const found = document.querySelectorAll('.nc-explore-page .nc-explore-grid > article');
      expect(found.length).toBe(24);
      return Array.from(found);
    });
    const skeleton = skeletonCards[0];
    // Same card, photo, online chip, heart, info and action row as ExploreProfileCard, so size, radius and button shape come from the same CSS.
    expect(hasAll(skeleton, ['nc-dashboard-person', 'nc-explore-person', 'nc-explore-person-skeleton'])).toBe(true);
    expect(skeleton.querySelector('.nc-dashboard-photo .nc-dashboard-online')).toBeInTheDocument();
    expect(skeleton.querySelector('.nc-dashboard-person-info')).toBeInTheDocument();
    const skeletonActions = skeleton.querySelector('.nc-dashboard-person-actions');
    expect(hasAll(skeletonActions, ['nc-active-actions', 'nc-active-actions-3'])).toBe(true);
    // A pill and two circles, never the old square 14px buttons.
    expect(skeletonActions?.querySelectorAll('.nces-action-pill')).toHaveLength(1);
    expect(skeletonActions?.querySelectorAll('.nces-action-circle')).toHaveLength(2);
    expect(skeleton.querySelector('.nces-action-interest')).not.toBeInTheDocument();
    expect(document.querySelector('.nc-explore-card, .nc-explore-card-skeleton')).not.toBeInTheDocument();

    pending.resolve(page([fullGirl(1, 'Meera Iyer')]));
    const real = (await screen.findByRole('button', { name: /^View Meera Iyer/ })).closest('article');
    expect(real).toHaveClass('nc-dashboard-person', 'nc-explore-person');
    expect(real?.parentElement?.className).toBe(skeleton.parentElement?.className);
    // The loaded card has the same top-level parts, and an action row of the same class, count and order (video pill, then two icons).
    expect(childShape(real)).toEqual(['button', 'button', 'div', 'div']);
    expect(childShape(skeleton)).toEqual(['div', 'span', 'div', 'div']);
    const realActions = real?.querySelector('.nc-dashboard-person-actions');
    expect(hasAll(realActions, ['nc-active-actions', 'nc-active-actions-3'])).toBe(true);
    expect(realActions?.children).toHaveLength(skeletonActions?.children.length ?? -1);
    expect(document.querySelector('.nc-explore-person-skeleton')).not.toBeInTheDocument();
  });

  it('shows the Interest button and a chat icon, with no heart, for a girl browsing boys', async () => {
    signIn('girl');
    const pending = deferred<ExploreProfilesResponse>();
    vi.spyOn(customerApi, 'exploreProfiles').mockReturnValue(pending.promise);
    renderApp('/online');

    const skeleton = await waitFor(() => {
      const found = document.querySelector('.nc-explore-person-skeleton');
      expect(found).toBeInTheDocument();
      return found as HTMLElement;
    });
    expect(hasAll(skeleton.querySelector('.nc-dashboard-person-actions'), ['nc-active-actions-2'])).toBe(true);
    expect(skeleton.querySelectorAll('.nces-action-interest')).toHaveLength(1);
    expect(skeleton.querySelectorAll('.nces-action-circle')).toHaveLength(1);
    expect(skeleton.querySelector('.nces-like')).not.toBeInTheDocument();

    pending.resolve(page([{ ...person(9, 'Rohan Das'), role: 'boy', available_actions: ['chat'] }]));
    const real = (await screen.findByRole('button', { name: /^View Rohan Das/ })).closest('article');
    const actions = real?.querySelector('.nc-dashboard-person-actions');
    expect(hasAll(actions, ['nc-active-actions', 'nc-active-actions-2'])).toBe(true);
    expect(actions?.children).toHaveLength(skeleton.querySelector('.nc-dashboard-person-actions')?.children.length ?? -1);
    expect(real?.querySelector('.nc-dashboard-like')).not.toBeInTheDocument();
  });

  it('gives the page skeleton the same heading copy and filter row as the loaded page, and Matches its tabs row', async () => {
    signIn('boy');
    const pending = deferred<ExploreProfilesResponse>();
    vi.spyOn(customerApi, 'exploreProfiles').mockReturnValue(pending.promise);
    renderApp('/matches');

    await waitFor(() => expect(document.querySelector('.nc-explore-skeleton')).toBeInTheDocument());
    const skeletonHeading = document.querySelector('.nc-explore-heading');
    const headingText = skeletonHeading?.textContent;
    expect(document.querySelectorAll('.nc-matches-tabs > .nc-explore-skeleton-block')).toHaveLength(3);
    // Matches has no "More filters" in the loaded page, so none in the skeleton.
    expect(document.querySelector('.nces-more')).not.toBeInTheDocument();
    expect(document.querySelector('.nc-explore-filters > .nces-search')).toBeInTheDocument();

    pending.resolve(page([]));
    expect(await screen.findByRole('heading', { name: 'Matches', level: 1 })).toBeInTheDocument();
    expect(document.querySelector('.nc-explore-heading')?.textContent).toBe(headingText);
    expect(screen.getByRole('tab', { name: 'Matches' })).toBeInTheDocument();
    expect(document.querySelector('.nc-explore-skeleton')).not.toBeInTheDocument();
  });
});

describe('Explore entry points by member type', () => {
  function signInAs(role: 'boy' | 'girl') {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Explore Member', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue(page([]));
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as unknown as Awaited<ReturnType<typeof customerApi.likesReceived>>);
    vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: true } as unknown as Awaited<ReturnType<typeof customerApi.homeStorySettings>>);
    vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
    vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as Awaited<ReturnType<typeof customerApi.chatConversations>>);
    useDemoStore.getState().signIn({ name: 'Explore Member', role });
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} });
  }
  const exploreLinks = () => Array.from(document.querySelectorAll('a[href="/explore"]'));
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('hides every Explore link from a girl on Home (desktop and mobile nav, hero, activity)', async () => {
    signInAs('girl');
    renderApp('/home');
    await screen.findByRole('navigation', { name: 'Mobile app navigation' });
    expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).queryByRole('link', { name: 'Explore' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Mobile app navigation' })).queryByRole('link', { name: 'Explore' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /explore people/i })).not.toBeInTheDocument();
    await waitFor(() => expect(exploreLinks()).toHaveLength(0));
  });

  it('keeps the Explore links for a boy', async () => {
    signInAs('boy');
    renderApp('/home');
    await screen.findByRole('navigation', { name: 'Mobile app navigation' });
    expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', { name: 'Explore' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Mobile app navigation' })).getByRole('link', { name: 'Explore' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /explore people/i })).toBeInTheDocument();
  });

  it('redirects a girl from /explore to Home and lets a boy stay', async () => {
    signInAs('girl');
    renderApp('/explore');
    await waitFor(() => expect(document.getElementById('home-welcome-title')).toBeInTheDocument());
    expect(document.querySelector('.nc-explore-page')).not.toBeInTheDocument();
    cleanup();

    signInAs('boy');
    renderApp('/explore');
    expect(await screen.findByRole('textbox', { name: 'Search people' })).toBeInTheDocument();
  });
});
