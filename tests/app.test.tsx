import { act, cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { ApiRequestError, customerApi, type ActiveProfile, type Customer, type ReceivedLikeProfile } from '../src/services/customerApi';
import { likesPage, receivedLike, renderApp, resetAppState } from './helpers';

/** The browser date field (as on edit profile) choosing a date. */
const pickDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

const homeProfile = (id: number, name: string, role: 'boy' | 'girl') => ({
  id, name, age: 25, city: 'Mysuru', bio: 'Stored profile bio', work: 'Stored occupation',
  interests: ['Music'], photo: null, role, online: true, verified: true,
});

const activeGirl = (key: string, name: string): ActiveProfile => ({
  profile_key: key, name, age: 25, photo: null, online: true, verified: true, liked: false, interested: false,
  is_paid_host: true, chat_message_limit: 20, chat_coins_per_package: 40,
  video_call_enabled: true, audio_call_enabled: true, chat_enabled: true, coins_per_minute_video: 24, coins_per_minute_audio: 12,
});

function stubHomeApis(overrides: { active?: ActiveProfile[]; likedYou?: ReceivedLikeProfile[] } = {}) {
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: overrides.active ?? [], online_count: overrides.active?.length ?? 0 });
  vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage(overrides.likedYou ?? []));
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({
    enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 },
    minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'Admin cancellation refunds the original coin charge once.',
  });
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: true, comments_enabled: true, reactions_enabled: true });
  vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
}

describe('local React user journeys', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows unread chat counts on desktop and mobile navigation and refreshes them on realtime chat events', async () => {
    useDemoStore.getState().signIn({ name: 'Unread Chat Member', role: 'boy' });
    let unreadCount = 2;
    const unreadCountRequest = vi.spyOn(customerApi, 'chatUnreadCount').mockImplementation(async () => ({ unread_count: unreadCount }));
    renderApp('/home');

    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats, 2 unread' })).toHaveLength(2));
    unreadCount = 5;
    const requestCountBeforeUpdate = unreadCountRequest.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } }));
      await waitFor(() => expect(unreadCountRequest.mock.calls.length).toBeGreaterThan(requestCountBeforeUpdate));
    });
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats, 5 unread' })).toHaveLength(2));
    expect(document.getElementById('home-welcome-title')).toHaveTextContent(/good to see you/i);
  });

  it('without a realtime connection, the unread chat count updates by itself within a few seconds on any page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      useDemoStore.getState().signIn({ name: 'Unread Chat Member', role: 'boy' });
      let unreadCount = 0;
      vi.spyOn(customerApi, 'chatUnreadCount').mockImplementation(async () => ({ unread_count: unreadCount }));
      renderApp('/settings');
      await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats' }).length).toBeGreaterThan(0));

      unreadCount = 1;
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
      await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats, 1 unread' })).toHaveLength(2));
      unreadCount = 3;
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
      await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats, 3 unread' })).toHaveLength(2));
    } finally {
      vi.useRealTimers();
    }
  });

  it('signs in only after the backend verifies the requested OTP', async () => {
    const account: Customer = {
      id: 7,
      name: 'Test Member',
      email: 'member@example.test',
      profile_type: 'girl',
      date_of_birth: '1994-01-01',
      city: 'Mysuru',
      notifications_enabled: true,
    };
    const requestOtp = vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'challenge-1', message: 'Demo code: 123456' });
    const verifyOtp = vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ user: account });
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    expect(await screen.findByText(/demo code: 123456/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await waitFor(() => expect(useDemoStore.getState().profile.name).toBe('Test Member'));
    expect(screen.getAllByRole('link', { name: /home/i }).length).toBeGreaterThan(0);
    expect(requestOtp).toHaveBeenCalledWith('+919876543210');
    expect(verifyOtp).toHaveBeenCalledWith('+919876543210', 'challenge-1', '123456');
    expect(useDemoStore.getState().signedIn).toBe(true);
    expect(useDemoStore.getState().profile.name).toBe('Test Member');
  });

  it('restores a real backend session and replaces stale locally stored sign-in state', async () => {
    localStorage.setItem('luvzy-react-demo-v1', JSON.stringify({ state: { signedIn: true }, version: 1 }));
    useDemoStore.setState({ authStatus: 'checking' });
    const existingMe = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 9, name: 'Database Member', email: null, profile_type: 'boy', date_of_birth: null, city: null, notifications_enabled: false,
    } });
    renderApp('/home');
    await waitFor(() => expect(useDemoStore.getState().authStatus).toBe('authenticated'));
    expect(screen.getAllByRole('link', { name: /home/i }).length).toBeGreaterThan(0);
    expect(existingMe).toHaveBeenCalledOnce();
    expect(useDemoStore.getState().profile.name).toBe('Database Member');
    expect(useDemoStore.getState().authStatus).toBe('authenticated');
  });

  it('clears stale local sign-in and redirects protected pages when the server has no session', async () => {
    localStorage.setItem('luvzy-react-demo-v1', JSON.stringify({ state: { signedIn: true }, version: 1 }));
    useDemoStore.setState({ authStatus: 'checking' });
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: /sign in to luvzy/i })).toBeInTheDocument();
    expect(useDemoStore.getState().signedIn).toBe(false);
    expect(useDemoStore.getState().authStatus).toBe('anonymous');
  });

  it('does not accept forged auth flags from same-version persisted state', async () => {
    localStorage.setItem('luvzy-react-demo-v1', JSON.stringify({
      state: { signedIn: true, authStatus: 'authenticated' },
      version: 2,
    }));
    expect(useDemoStore.getState().signedIn).toBe(false);
    expect(useDemoStore.getState().authStatus).toBe('anonymous');
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: /sign in to luvzy/i })).toBeInTheDocument();
    expect(useDemoStore.getState().authStatus).toBe('anonymous');
  });

  it('renders the current Home from the active-profile, liked-you, stories and Spotlight APIs and saves a like there', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 7, name: 'Database Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: true,
    } });
    stubHomeApis({ active: [activeGirl('girl-key-8', 'Backend Profile')] });
    vi.spyOn(customerApi, 'favorites');
    const saveLike = vi.spyOn(customerApi, 'setActiveProfileLike').mockResolvedValue({ active: true });
    useDemoStore.getState().signIn({ name: 'Database Member', role: 'boy' });
    const user = userEvent.setup();
    renderApp('/home');

    expect(await screen.findByRole('heading', { name: /good to see you/i })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Online Hosts' })).toBeInTheDocument();
    expect(await screen.findByText('Backend Profile, 25')).toBeInTheDocument();
    expect(screen.getByText('1 active now')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Random Video Calls' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stories' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Your Moment in the Spotlight' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Liked you' })).toBeInTheDocument();
    expect(customerApi.favorites).not.toHaveBeenCalled();
    expect(screen.queryByText(/community post|sample community member/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Like Backend Profile' }));
    expect(saveLike).toHaveBeenCalledWith('girl-key-8', true);
    expect(await screen.findByRole('button', { name: 'Unlike Backend Profile' })).toBeInTheDocument();
  });

  it('loads a few active profiles on Home and links to the full online list', async () => {
    useDemoStore.getState().signIn({ name: 'Active List Member', role: 'boy' });
    stubHomeApis();
    const active = vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [activeGirl('girl-key-1', 'First Online')], online_count: 37 });
    renderApp('/home');

    expect(await screen.findByText('37 active now')).toBeInTheDocument();
    expect(active).toHaveBeenCalledWith(expect.anything(), 20);
    expect(screen.getByRole('link', { name: /view all online/i })).toHaveAttribute('href', '/online');
  });

  it('refreshes Home active profiles on realtime presence changes without hiding the loaded list', async () => {
    useDemoStore.getState().signIn({ name: 'Active List Member', role: 'boy' });
    let profiles = [activeGirl('girl-key-live', 'Currently Online')];
    stubHomeApis();
    const activeProfiles = vi.spyOn(customerApi, 'activeProfiles').mockImplementation(async () => ({ data: profiles, online_count: profiles.length }));
    renderApp('/home');

    expect(await screen.findByText('Currently Online, 25')).toBeInTheDocument();
    profiles = [];
    const requestCountBeforeUpdate = activeProfiles.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['presence', 'home'] } }));
      await waitFor(() => expect(activeProfiles.mock.calls.length).toBeGreaterThan(requestCountBeforeUpdate));
    });

    expect(await screen.findByText('0 active now')).toBeInTheDocument();
    expect(screen.queryByText('Currently Online, 25')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Loading online hosts')).not.toBeInTheDocument();
  });

  it('points the Home Liked You activity link at the live /likes page when nobody liked me yet', async () => {
    useDemoStore.getState().signIn({ name: 'Home Member' });
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
    vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1 } });
    vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({
      enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 },
      minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'Admin cancellation refunds the original coin charge once.',
    });

    renderApp('/home');

    expect(await screen.findByRole('heading', { name: 'Liked you', exact: true })).toBeInTheDocument();
    expect(document.getElementById('home-liked-you')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /view all likes/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/when someone likes you or shows interest in you, they.ll appear here/i)).toBeInTheDocument();
  });

  it('opens Home profile cards with backend details and persists interest from that profile', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 7, name: 'Database Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false,
    } });
    const fetchProfile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: homeProfile(8, 'Backend Profile', 'girl'), liked: false, interest_sent: false });
    const saveInterest = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    useDemoStore.setState({ authStatus: 'authenticated', signedIn: true });
    const user = userEvent.setup();
    renderApp('/home/profile/8');

    expect(await screen.findByRole('heading', { name: 'Backend Profile, 25' })).toBeInTheDocument();
    expect(screen.getByText('Community profile')).toBeInTheDocument();
    expect(screen.queryByText(/fictional demo profile/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^like /i }));
    expect(fetchProfile).toHaveBeenCalledWith('8');
    // A girl's profile: interest is saved as a like, the same as Home's heart, so both screens agree.
    expect(saveInterest).toHaveBeenCalledWith(8, 'like', true);
    expect(await screen.findByRole('button', { name: /^unlike /i })).toHaveTextContent('Liked');
  });

  it('does not fall back to a fixture when the backend denies a Home profile', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 7, name: 'Database Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false,
    } });
    vi.spyOn(customerApi, 'homeProfile').mockRejectedValue(new ApiRequestError('Not found.', {}));
    useDemoStore.setState({ authStatus: 'authenticated', signedIn: true });
    renderApp('/home/profile/8');

    expect(await screen.findByRole('heading', { name: 'Profile unavailable' })).toBeInTheDocument();
    expect(screen.getByText('Not found.')).toBeInTheDocument();
    expect(screen.queryByText('Isha, 26')).not.toBeInTheDocument();
  });

  it('shows Home empty states without substituting fixture profiles', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 9, name: 'Empty Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false,
    } });
    stubHomeApis();
    useDemoStore.setState({ authStatus: 'authenticated', signedIn: true });
    renderApp('/home');

    expect(await screen.findByText(/no eligible profiles are online/i)).toBeInTheDocument();
    expect(await screen.findByText(/when someone likes you or shows interest in you, they.ll appear here/i)).toBeInTheDocument();
    expect(screen.getByText('0 active now')).toBeInTheDocument();
    expect(screen.queryByText('Ananya, 26')).not.toBeInTheDocument();
  });

  it('offers a retry when Home active profiles or likes fail to load instead of showing fixtures', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
      id: 10, name: 'Retry Member', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false,
    } });
    stubHomeApis();
    const active = vi.spyOn(customerApi, 'activeProfiles').mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}));
    const likes = vi.spyOn(customerApi, 'likesReceived').mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}));
    useDemoStore.getState().signIn({ name: 'Retry Member', role: 'girl' });
    const user = userEvent.setup();
    renderApp('/home');

    expect(await screen.findByText('Active profiles could not be loaded.')).toBeInTheDocument();
    expect(await screen.findByText('Likes could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Active Boys' })).toBeInTheDocument();
    active.mockResolvedValueOnce({ data: [activeGirl('boy-key-3', 'Recovered Member')], online_count: 1 });
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0]);
    expect(await screen.findByText('Recovered Member, 25')).toBeInTheDocument();
    expect(screen.queryByText('Active profiles could not be loaded.')).not.toBeInTheDocument();
    // The liked-you section retries on its own button.
    likes.mockResolvedValueOnce(likesPage([receivedLike(31, 'Recovered Fan')]));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /View Recovered Fan's profile/ })).toBeInTheDocument();
    expect(screen.queryByText('Likes could not be loaded.')).not.toBeInTheDocument();
  });

  it('routes a verified new phone through registration and creates the account through the API', async () => {
    const registered: Customer = {
      id: 11, name: 'New Member', email: null, profile_type: 'girl', date_of_birth: null, city: null, notifications_enabled: false,
    };
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'new-challenge', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'new-challenge', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    const createAccount = vi.spyOn(customerApi, 'register').mockResolvedValue({ user: registered });
    const user = userEvent.setup();
    renderApp('/register');
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify phone number/i }));
    expect(await screen.findByText(/mobile number verified: \+91 9876543210/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/full name/i), 'New Member');
    await user.click(screen.getByRole('button', { name: 'Boy' }));
    pickDate(screen.getByLabelText(/date of birth/i), '1995-06-15');
    await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
    await user.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(useDemoStore.getState().profile.name).toBe('New Member'));
    expect(screen.getAllByRole('link', { name: /home/i }).length).toBeGreaterThan(0);
    expect(createAccount).toHaveBeenCalledWith(expect.objectContaining({
      phone: '+919876543210', challenge_id: 'new-challenge', registration_token: '1234567890abcdefghijklmnop', name: 'New Member', account_type: 'boy', adult_consent: true, terms_accepted: true,
    }));
  });

  it('shows an expired phone verification when creating the account and lets the member verify again', async () => {
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'new-challenge', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'new-challenge', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    const createAccount = vi.spyOn(customerApi, 'register').mockRejectedValue(new ApiRequestError('Verify your mobile number before creating an account.', { challenge_id: ['Verify your mobile number before creating an account.'] }, 422));
    const user = userEvent.setup();
    renderApp('/register');
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify phone number/i }));
    await user.type(await screen.findByLabelText(/full name/i), 'New Member');
    await user.click(screen.getByRole('button', { name: 'Boy' }));
    pickDate(screen.getByLabelText(/date of birth/i), '1995-06-15');
    await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
    await user.click(screen.getByRole('button', { name: /create account/i }));

    // The rejection is visible and the form is back on verifying the same number, not silently unchanged.
    expect(await screen.findByRole('alert')).toHaveTextContent('Verify your mobile number before creating an account.');
    expect(await screen.findByLabelText(/mobile number/i)).toHaveValue('9876543210');
    expect(screen.getByRole('button', { name: /send verification code/i })).toBeInTheDocument();
    expect(createAccount).toHaveBeenCalledTimes(1);
    expect(useDemoStore.getState().authStatus).not.toBe('authenticated');
  });

  it('shows backend OTP rejection and does not sign in', async () => {
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'challenge-bad', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockRejectedValue(new ApiRequestError('The verification code is invalid or expired.', { otp: ['The verification code is invalid or expired.'] }));
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.type(screen.getByLabelText(/verification code digit 1/i), '000000');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    expect(await screen.findByText(/invalid or expired/i)).toBeInTheDocument();
    expect(useDemoStore.getState().signedIn).toBe(false);
  });

  it('keeps the authenticated UI when server logout fails so the live session is not misreported', async () => {
    useDemoStore.getState().signIn({ name: 'Session Member' });
    const logout = vi.spyOn(customerApi, 'logout').mockRejectedValue(new Error('Network unavailable'));
    const user = userEvent.setup();
    renderApp('/profile');
    await user.click(screen.getByRole('button', { name: /sign out/i }));
    expect(await screen.findByText(/network unavailable/i)).toBeInTheDocument();
    expect(useDemoStore.getState().authStatus).toBe('authenticated');
    expect(useDemoStore.getState().signedIn).toBe(true);
    expect(logout).toHaveBeenCalledOnce();
  });

  it('logs out from the header menu in one tap and returns to the welcome page', async () => {
    useDemoStore.getState().signIn({ name: 'Session Member' });
    const logout = vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'Logged out.' });
    const user = userEvent.setup();
    renderApp('/profile');
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('navigation', { name: 'All website sections' });
    await user.click(within(menu).getByRole('button', { name: 'Log out' }));
    expect(logout).toHaveBeenCalledOnce();
    await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
    expect(screen.queryByRole('navigation', { name: 'All website sections' })).not.toBeInTheDocument();
  });

  it('keeps the header menu open and the member signed in when logging out fails', async () => {
    useDemoStore.getState().signIn({ name: 'Session Member' });
    vi.spyOn(customerApi, 'logout').mockRejectedValue(new Error('Network unavailable'));
    const user = userEvent.setup();
    renderApp('/profile');
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('navigation', { name: 'All website sections' });
    await user.click(within(menu).getByRole('button', { name: 'Log out' }));
    expect(await screen.findByText(/network unavailable/i)).toBeInTheDocument();
    expect(useDemoStore.getState().signedIn).toBe(true);
    expect(within(menu).getByRole('button', { name: 'Log out' })).toBeEnabled();
  });

  it('shows server inbox messages and opening the page marks them all read while keeping the new ones highlighted', async () => {
    const page = {
      data: [
        { id: 12, title: 'Service update', message: 'A planned maintenance window.', read_at: null, created_at: '2026-11-12T08:00:00.000Z', category: 'system' as const, person: null },
        { id: 11, title: 'Older update', message: 'Already seen.', read_at: '2026-11-11T08:00:00.000Z', created_at: '2026-11-11T08:00:00.000Z', category: 'system' as const, person: null },
      ],
      meta: { unread_count: 1, current_page: 1, last_page: 1, counts: { all: 2, matches: 0, chats: 0, calls: 0, system: 2 } },
    };
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    const readAll = vi.spyOn(customerApi, 'readAll').mockResolvedValue({});
    const read = vi.spyOn(customerApi, 'read');
    useDemoStore.getState().signIn();
    renderApp('/notifications');

    const notification = (await screen.findByText('Service update')).closest('article')!;
    expect(notification).toHaveTextContent('A planned maintenance window.');
    await waitFor(() => expect(readAll).toHaveBeenCalledTimes(1));
    expect(read).not.toHaveBeenCalled();
    expect(notification).toHaveClass('unread');
    expect(notification).toHaveTextContent('New');
    expect(screen.getByText('Older update').closest('article')).not.toHaveClass('unread');
    expect(screen.getByRole('tab', { name: 'System (2)' })).toBeInTheDocument();
  });

  it('does not call the server to mark read when nothing is unread', async () => {
    const page = { data: [{ id: 11, title: 'Older update', message: 'Already seen.', read_at: '2026-11-11T08:00:00.000Z', created_at: '2026-11-11T08:00:00.000Z' }], meta: { unread_count: 0, current_page: 1, last_page: 1 } };
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    const readAll = vi.spyOn(customerApi, 'readAll').mockResolvedValue({});
    useDemoStore.getState().signIn();
    renderApp('/notifications');
    await screen.findByText('Older update');
    expect(readAll).not.toHaveBeenCalled();
  });

  it('loads and sends persistent chat messages through the authenticated chat API', async () => {
    let current: ChatConversation = {
      id: 44, participant: {
        id: 3, name: 'Chat Partner', role: 'girl', age: 25, photo: null,
        audio_call_enabled: true, video_call_enabled: true,
        audio_coins_per_minute: 12, video_coins_per_minute: 24,
      },
      latest_message: null, unread_count: 0, updated_at: new Date().toISOString(), read_through_id: null, read_through_at: null,
      messaging: { unlimited: false, remaining: 2, limit_reached: false, warning_threshold: 3, extension: null, package: { messages: 20, coins: 10 }, wallet_balance: 80 },
    };
    vi.spyOn(customerApi, 'chatConversations').mockImplementation(async () => ({ data: [current], current_page: 1, last_page: 1, total: 1 }));
    vi.spyOn(customerApi, 'openChatConversation').mockImplementation(async () => ({ data: current }));
    vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [], has_more: false, next_before_id: null, next_after_id: null });
    const send = vi.spyOn(customerApi, 'sendChatMessage').mockImplementation(async (_id, body) => {
      current = { ...current, messaging: { ...current.messaging, remaining: 1 }, updated_at: new Date().toISOString() };
      return { data: { id: 91, sender_id: 7, body, mine: true, read_at: null, created_at: new Date().toISOString() } };
    });
    vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => ({ data: current }));
    const user = userEvent.setup();
    useDemoStore.getState().signIn();
    renderApp('/chats/3');
    const input = await screen.findByRole('textbox', { name: /type a message/i });
    await user.type(input, 'Hello from the API');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText('Hello from the API')).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith(44, 'Hello from the API', expect.any(String), 10);
    expect(screen.getByText(/10 coins per 20 messages/)).toBeInTheDocument();
    expect(await screen.findByText(/last message remaining/i)).toBeInTheDocument();
    const startCall = vi.spyOn(customerApi, 'startCall');
    await user.click(screen.getByRole('button', { name: /view video call details/i }));
    const handoff = await screen.findByRole('dialog', { name: /video calls are in the luvzy app/i });
    expect(within(handoff).getByRole('link', { name: /get it on google play/i })).toHaveAttribute('href', expect.stringContaining('play.google.com'));
    expect(startCall).not.toHaveBeenCalled();
  });
});
