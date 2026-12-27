import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { ApiRequestError, SESSION_ENDED_EVENT, customerApi, type ActiveProfile, type ReceivedLikeProfile, type HomeStory, type HomeStorySettings } from '../src/services/customerApi';
import { likesPage, receivedLike, renderApp, resetAppState } from './helpers';

const MB = 1024 * 1024;
const settings: HomeStorySettings = { enabled: true, comments_enabled: true, reactions_enabled: true, max_image_bytes: 10 * MB, max_video_bytes: 40 * MB, max_video_seconds: 30,
  upload_limits: { max_image_bytes: 10 * MB, max_video_bytes: 40 * MB, max_video_seconds: 30, image_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'], image_extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'], video_types: ['video/mp4', 'video/webm'], video_extensions: ['mp4', 'webm'] } };

const author = (id: number, name: string) => ({ id, name, age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl' as const, online: true, verified: true });
const story = (id: number, userId: number, overrides: Partial<HomeStory> = {}): HomeStory => ({
  id, user_id: userId, author: author(userId, userId === 7 ? 'Home Member' : 'Other'), caption: 'Hello', media_type: 'image', media_url: 'data:image/png;base64,AAAA',
  status: 'approved', created_at: new Date().toISOString(), published_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  is_mine: userId === 7, is_following: false, viewed: false, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0, ...overrides,
});

/** The story heart's accessible name, e.g. "Like; 2 reactions. Press and hold for more reactions". */
const likeLabel = (action: string, count: number) => `${action}; ${count} ${count === 1 ? 'reaction' : 'reactions'}. Press and hold for more reactions`;
/** Opens the reaction tray (as a long press or right-click does) and picks one reaction. */
async function pickStoryReaction(user: ReturnType<typeof userEvent.setup>, label: string, count: number) {
  fireEvent.contextMenu(screen.getByRole('button', { name: /\. Press and hold for more reactions$/ }));
  const tray = await screen.findByRole('group', { name: 'Story reactions' });
  await user.click(within(tray).getByRole('button', { name: `React with ${label}; ${count} ${count === 1 ? 'reaction' : 'reactions'}` }));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const spotlightSettings = {
  enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 },
  minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'Admin cancellation refunds the original coin charge once.',
};

function stubHome(options: { likes?: ReceivedLikeProfile[]; feed?: HomeStory[]; mine?: HomeStory[]; settings?: HomeStorySettings } = {}) {
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
  vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage(options.likes ?? []));
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue(spotlightSettings);
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as Awaited<ReturnType<typeof customerApi.chatConversations>>);
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue(options.settings ?? settings);
  vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: options.feed ?? [], next_cursor: null });
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: options.mine ?? [] });
}

function signInMember() {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Home Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
  vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  useDemoStore.getState().signIn({ name: 'Home Member', role: 'boy' });
}

// The signed-in member has a profile photo, both in the store and in /auth/me (which the app syncs from).
function withMyPhoto(photo = 'http://me/photo.jpg') {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Home Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Mysuru', photo, notifications_enabled: false } });
  useDemoStore.setState((state) => ({ profile: { ...state.profile, photo } }));
}

const pngFile = (name = 'moment.png', size = 1024) => {
  const file = new File(['x'], name, { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('Home page', () => {
  beforeEach(() => {
    resetAppState();
    // These tests open a profile from Home, so the real router would have an earlier page to go back to.
    window.history.replaceState({ idx: 1 }, '');
    signInMember();
    // jsdom has no object URLs; the story dialog previews the chosen file with one.
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:story-preview'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, ''); });

  it('shows section skeletons while Home data loads and swaps each section to real content as it arrives', async () => {
    stubHome();
    const likes = deferred<ReturnType<typeof likesPage>>();
    const spotlight = deferred<typeof spotlightSettings>();
    vi.spyOn(customerApi, 'likesReceived').mockReturnValue(likes.promise);
    vi.spyOn(customerApi, 'spotlightSettings').mockReturnValue(spotlight.promise);
    renderApp('/home');

    // The hero keeps its real copy; there is no activity card any more.
    expect(await screen.findByRole('heading', { name: /good to see you/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Community activity')).not.toBeInTheDocument();
    // The Spotlight card is the real promotion card, rendered inert inside a skeleton scope.
    expect(screen.getByText('Loading featured spotlight', { selector: '.sr-only' })).toHaveAttribute('role', 'status');
    expect(document.querySelector('.sk-scope .nc-spotlight-promotion')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your Moment in the Spotlight' })).not.toBeInTheDocument();
    const likedYouSection = document.getElementById('home-liked-you') as HTMLElement;
    expect(likedYouSection).toHaveAttribute('aria-busy', 'true');
    expect(likedYouSection.querySelector('.sk-scope .nc-interest-card')).toBeInTheDocument();
    // Sections that already have data swap independently of the slow ones.
    expect(await screen.findByText(/no eligible profiles are online/i)).toBeInTheDocument();
    expect(document.querySelector('.nc-connect-section .sk-scope')).not.toBeInTheDocument();

    likes.resolve(likesPage([receivedLike(810, 'Aarohi')]));
    expect(await screen.findByRole('link', { name: /View Aarohi's profile/ })).toBeInTheDocument();
    expect(likedYouSection).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('link', { name: /View all likes/i })).toHaveAttribute('href', '/likes');
    expect(screen.getByText('Loading featured spotlight', { selector: '.sr-only' })).toBeInTheDocument();

    spotlight.resolve(spotlightSettings);
    expect(await screen.findByRole('heading', { name: 'Your Moment in the Spotlight' })).toBeInTheDocument();
    expect(screen.queryByText('Loading featured spotlight', { selector: '.sr-only' })).not.toBeInTheDocument();
  });

  it('opens the member profile when a Liked you card is activated, by click and by keyboard', async () => {
    stubHome({ likes: [receivedLike(810, 'Aarohi'), receivedLike(811, 'Meera', { liked_you: false, interested_in_you: true })] });
    vi.spyOn(customerApi, 'homeProfile').mockImplementation(async (member) => { const aarohi = String(member) === '810' || member === 'aarohi-k7x9q2mb'; return { data: { id: aarohi ? 810 : 811, handle: aarohi ? 'aarohi-k7x9q2mb' : undefined, name: aarohi ? 'Aarohi' : 'Meera', age: 25, city: 'Mysuru', bio: 'About me', work: 'Designer', interests: [], photo: null, role: 'girl', online: true, verified: true }, liked: true, interest_sent: false }; });
    const user = userEvent.setup();
    renderApp('/home');

    const card = await screen.findByRole('link', { name: /View Aarohi's profile/ });
    expect(card).toHaveAttribute('href', '/u/810');
    await user.click(card);
    expect(await screen.findByRole('heading', { name: 'Aarohi, 25' })).toBeInTheDocument();
    expect(customerApi.homeProfile).toHaveBeenCalledWith('810');
    // The address switches to the member's readable handle, so the profile is asked for by handle too.
    await waitFor(() => expect(customerApi.homeProfile).toHaveBeenCalledWith('aarohi-k7x9q2mb'));
    expect(screen.getByRole('heading', { name: 'Aarohi, 25' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /back/i }));
    const second = await screen.findByRole('link', { name: /View Meera's profile/ });
    second.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Meera, 25' })).toBeInTheDocument();
  });

  it('opens the member profile when an Active card photo is activated, by click and by keyboard', async () => {
    stubHome();
    const activeGirl = (id: number | undefined, handle: string | undefined, key: string, name: string): ActiveProfile => ({
      id, handle, profile_key: key, name, age: 25, photo: null, online: true, verified: true, liked: false, interested: false,
      is_paid_host: false, video_call_enabled: false, audio_call_enabled: false, chat_enabled: true, coins_per_minute_video: null, coins_per_minute_audio: null,
    });
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [activeGirl(910, 'riya-k7x9q2mb', 'key-riya', 'Riya'), activeGirl(911, undefined, 'key-tara', 'Tara'), activeGirl(undefined, undefined, 'key-noid', 'Noid')], online_count: 3 });
    vi.spyOn(customerApi, 'homeProfile').mockImplementation(async (member) => ({ data: { id: String(member).startsWith('riya') ? 910 : 911, handle: String(member).startsWith('riya') ? 'riya-k7x9q2mb' : undefined, name: String(member).startsWith('riya') ? 'Riya' : 'Tara', age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true, available_actions: ['chat'] }, liked: false, interest_sent: false } as Awaited<ReturnType<typeof customerApi.homeProfile>>));
    const user = userEvent.setup();
    renderApp('/home');

    // A real button named after the member, like an Explore card (Enter and Space work natively).
    const riya = await screen.findByRole('button', { name: 'View Riya, 25' });
    await user.click(riya);
    expect(await screen.findByRole('heading', { name: 'Riya, 25' })).toBeInTheDocument();
    expect(customerApi.homeProfile).toHaveBeenCalledWith('riya-k7x9q2mb');

    await user.click(screen.getByRole('button', { name: /back/i }));
    // With only an id (older API), the numeric id is the route reference.
    const tara = await screen.findByRole('button', { name: 'View Tara, 25' });
    tara.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Tara, 25' })).toBeInTheDocument();
    expect(customerApi.homeProfile).toHaveBeenCalledWith('911');

    await user.click(screen.getByRole('button', { name: /back/i }));
    // No handle or id from the API: the photo stays static instead of a button that goes nowhere.
    await screen.findByLabelText('Noid, 25');
    expect(screen.queryByRole('button', { name: 'View Noid, 25' })).not.toBeInTheDocument();
  });

  it('shows an already-approved upload in the rail at once, without review copy', async () => {
    stubHome();
    const published = story(51, 7);
    const upload = vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation(async () => {
      // After the upload the server returns the member's own story from both lists.
      vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [published] });
      vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [published], next_cursor: null });
      return { data: published };
    });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    expect(within(dialog).queryByText(/pending review|waiting for review/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/caption/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/goes live after our team approves it/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/images up to 10 mb, videos up to 40 mb and 30 seconds/i)).toBeInTheDocument();
    const file = pngFile();
    await user.upload(within(dialog).getByLabelText('Story image or video'), file);
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));

    expect(upload).toHaveBeenCalledWith(file, expect.any(Function), expect.any(AbortSignal), expect.any(Function));
    expect(await screen.findByRole('button', { name: 'Watch your stories' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/pending review|waiting for review/i)).not.toBeInTheDocument();
  });

  it('tells the member a new upload is waiting for review and keeps it out of the rail', async () => {
    stubHome();
    const pending = story(52, 7, { status: 'pending', published_at: null, expires_at: null, approved_at: null, caption: 'Fresh upload' });
    const upload = vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation(async () => {
      // The server lists the pending story only in the member's own submissions, never in the feed.
      vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [pending] });
      return { data: pending, moderation_status: 'pending' };
    });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));

    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(await screen.findByText('Submitted for review')).toBeInTheDocument();
    expect(screen.getByText('It goes live once approved.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Watch your stories' })).not.toBeInTheDocument();
    const submissions = await screen.findByLabelText('Your story submissions');
    expect(within(submissions).getByText('Pending review')).toBeInTheDocument();
  });

  it('shows the admin reason under a rejected own story, as plain text', async () => {
    const rejected = story(73, 7, { status: 'rejected', caption: 'Nope', rejection_reason: '<b>Face not visible</b>' });
    stubHome({ feed: [], mine: [rejected] });
    renderApp('/home');

    const submissions = await screen.findByLabelText('Your story submissions');
    expect(within(submissions).getByText('Rejected')).toBeInTheDocument();
    expect(within(submissions).getByText('Reason: <b>Face not visible</b>')).toBeInTheDocument();
    expect(submissions.querySelector('b')).toBeNull();
  });

  it('ends a failed upload with a clear message and a usable dialog, including a 413 with the maximum size', async () => {
    stubHome();
    vi.spyOn(customerApi, 'uploadHomeStory').mockRejectedValue(new ApiRequestError('This file is too large to upload.', {}, 413));
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This file is too large to upload. Maximum size is 10 MB.');
    // Not stuck: the buttons are enabled again and the dialog can be closed.
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
  });

  it('rejects an oversize file or a wrong file type before uploading anything', async () => {
    stubHome();
    const upload = vi.spyOn(customerApi, 'uploadHomeStory');
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    const input = within(dialog).getByLabelText('Story image or video');

    await user.upload(input, pngFile('huge.png', 11 * MB));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This image is too large. Maximum size is 10 MB.');
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeDisabled();

    await user.upload(input, new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose a JPG, PNG, WebP, GIF or HEIC image, or an MP4 or WebM video.');

    await user.upload(input, pngFile('small.png', MB));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeEnabled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('takes the accepted formats from the server: GIF and a HEIC with no browser type are accepted, and the picker offers them', async () => {
    stubHome();
    const upload = vi.spyOn(customerApi, 'uploadHomeStory');
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    const input = within(dialog).getByLabelText('Story image or video');
    expect(input).toHaveAttribute('accept', expect.stringContaining('image/gif'));
    expect(input).toHaveAttribute('accept', expect.stringContaining('.heic'));

    await user.upload(input, new File(['GIF89a'], 'funny.gif', { type: 'image/gif' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeEnabled());
    await user.upload(input, new File(['x'], 'IMG_0001.HEIC', { type: '' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeEnabled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps the old formats and the flat size fields when the server sends no upload_limits', async () => {
    stubHome({ settings: { enabled: true, comments_enabled: true, reactions_enabled: true, max_image_bytes: 6 * MB, max_video_bytes: 6 * MB } });
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    const input = within(dialog).getByLabelText('Story image or video');
    expect(input.getAttribute('accept')).toContain('image/jpeg,image/png,image/webp,video/mp4,video/webm');
    expect(input.getAttribute('accept')).not.toContain('gif');

    await user.upload(input, new File(['GIF89a'], 'funny.gif', { type: 'image/gif' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose a JPG, PNG or WebP image, or an MP4 or WebM video.');
    await user.upload(input, pngFile('big.png', 7 * MB));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This image is too large. Maximum size is 6 MB.');
  });

  it('falls back to the empty preview when the browser cannot draw the chosen photo', async () => {
    stubHome();
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), new File(['x'], 'IMG_0002.heic', { type: 'image/heic' }));
    const preview = await within(dialog).findByAltText('Story preview');
    fireEvent.error(preview);
    expect(within(dialog).queryByAltText('Story preview')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Choose one image or video')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeEnabled();
  });

  it('lets a member without a date of birth or city create a story straight away', async () => {
    stubHome({ settings: { ...settings, eligible: true } });
    renderApp('/home');

    expect(await screen.findByRole('button', { name: /create your story/i })).toBeInTheDocument();
    expect(screen.queryByText(/complete your profile/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/aged 18 or over/i)).not.toBeInTheDocument();
    expect(customerApi.homeStories).toHaveBeenCalled();
  });

  it('hides the whole Stories section while the admin has stories switched off, and brings it back on a realtime change', async () => {
    stubHome({ settings: { ...settings, enabled: false } });
    const { container } = renderApp('/home');

    await waitFor(() => expect(customerApi.homeStorySettings).toHaveBeenCalled());
    await waitFor(() => expect(container.querySelector('.nc-home-stories')).toBeNull());
    expect(screen.queryByRole('heading', { name: /^Stories/ })).not.toBeInTheDocument();
    expect(customerApi.homeStories).not.toHaveBeenCalled();

    vi.mocked(customerApi.homeStorySettings).mockResolvedValue(settings);
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['stories', 'home'] } })); });
    expect(await screen.findByRole('heading', { name: /^Stories/ })).toBeInTheDocument();
    expect(container.querySelector('.nc-home-stories')).not.toBeNull();

    vi.mocked(customerApi.homeStorySettings).mockResolvedValue({ ...settings, enabled: false });
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['stories', 'home'] } })); });
    await waitFor(() => expect(container.querySelector('.nc-home-stories')).toBeNull());
  });

  it('closes an open create dialog when stories are switched off, so it does not come back by itself when they are on again', async () => {
    stubHome();
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    expect(await screen.findByRole('dialog', { name: /create a story/i })).toBeInTheDocument();

    const realtime = () => act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['stories'] } })); });
    vi.mocked(customerApi.homeStorySettings).mockResolvedValue({ ...settings, enabled: false });
    realtime();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument());

    vi.mocked(customerApi.homeStorySettings).mockResolvedValue(settings);
    realtime();
    expect(await screen.findByRole('button', { name: /create your story/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
  });

  it('explains instead of offering uploads to a member the server says may not use stories (saved birth date under 18)', async () => {
    stubHome({ settings: { ...settings, eligible: false } });
    renderApp('/home');

    expect(await screen.findByRole('heading', { name: 'Stories aren’t available' })).toBeInTheDocument();
    expect(screen.getByText('Stories are only available to members aged 18 or over.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create your story/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Stories are taking a moment')).not.toBeInTheDocument();
    expect(customerApi.homeStories).not.toHaveBeenCalled();
  });

  it('shows the 18+ explanation when the feed answers 403, and keeps the upload limits when the feed fails', async () => {
    stubHome();
    vi.mocked(customerApi.homeStories).mockRejectedValue(new ApiRequestError('Stories are only available to members aged 18 or over.', {}, 403));
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: 'Stories aren’t available' })).toBeInTheDocument();
    cleanup();
    vi.restoreAllMocks();

    signInMember();
    stubHome();
    vi.mocked(customerApi.homeStories).mockRejectedValue(new ApiRequestError('Server error', {}, 500));
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/home');
    expect(await screen.findByText('Stories are taking a moment')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    expect(within(dialog).getByText(/images up to 10 MB/i)).toBeInTheDocument();
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile('huge.png', 11 * MB));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This image is too large. Maximum size is 10 MB.');
  });

  it('shows each member\'s latest story in their story circle, and the profile photo or initial when it cannot load', async () => {
    const photo = 'http://localhost:8002/api/v1/home/profiles/12/photo';
    const older = story(90, 12, { author: { ...author(12, 'Nisha'), photo }, media_url: 'http://media/90', published_at: new Date(Date.now() - 60_000).toISOString() });
    const latest = story(91, 12, { author: { ...author(12, 'Nisha'), photo }, media_url: 'http://media/91' });
    stubHome({ feed: [latest, older] });
    renderApp('/home');

    const ring = await screen.findByRole('button', { name: "Watch Nisha's stories" });
    expect(ring.querySelector('img')).toHaveAttribute('src', 'http://media/91');
    fireEvent.error(ring.querySelector('img') as HTMLImageElement);
    expect(ring.querySelector('img')).toHaveAttribute('src', photo);
    fireEvent.error(ring.querySelector('img') as HTMLImageElement);
    expect(ring.querySelector('img')).toBeNull();
    expect(within(ring).getByText('N')).toBeInTheDocument();
  });

  it('shows a video story\'s first frame in the circle', async () => {
    stubHome({ feed: [story(92, 12, { author: author(12, 'Nisha'), media_type: 'video', media_url: 'http://media/92' })] });
    renderApp('/home');

    const ring = await screen.findByRole('button', { name: "Watch Nisha's stories" });
    expect(ring.querySelector('video')).toHaveAttribute('src', 'http://media/92#t=0.1');
    expect(ring.querySelector('img')).toBeNull();
  });

  it('shows my latest story on Your story when I have one, and my profile photo when I do not', async () => {
    withMyPhoto();
    const own = story(93, 7, { media_url: 'http://media/93' });
    stubHome({ feed: [own], mine: [own] });
    renderApp('/home');

    const watch = await screen.findByRole('button', { name: 'Watch your stories' });
    expect(watch.querySelector('img')).toHaveAttribute('src', 'http://media/93');
    cleanup();
    vi.restoreAllMocks();

    signInMember();
    withMyPhoto();
    stubHome({ feed: [story(94, 12, { author: author(12, 'Nisha') })] });
    renderApp('/home');
    const create = await screen.findByRole('button', { name: 'Create a story' });
    expect(create.querySelector('img')).toHaveAttribute('src', 'http://me/photo.jpg');
  });

  it('does not show a "0 people" chip next to Your story when nobody else has a story', async () => {
    const own = story(79, 7);
    stubHome({ feed: [own], mine: [own] });
    const { container } = renderApp('/home');

    expect(await screen.findByRole('button', { name: 'Watch your stories' })).toBeInTheDocument();
    expect(container.querySelector('.nc-home-stories-empty-count')).toBeNull();
    expect(container.querySelector('.nc-home-stories-empty-wrap')).toBeNull();
    expect(within(screen.getByRole('region', { name: /stories/i })).queryByText(/\b0 people\b/)).not.toBeInTheDocument();
  });

  it('still explains a pending submission when nobody else has a story, without the chip', async () => {
    const own = story(80, 7);
    const pending = story(81, 7, { status: 'pending', caption: 'Waiting' });
    stubHome({ feed: [own], mine: [own, pending] });
    const { container } = renderApp('/home');

    expect(await screen.findByText('Your submission is waiting for review.')).toBeInTheDocument();
    expect(container.querySelector('.nc-home-stories-empty-count')).toBeNull();
  });

  it('lists other members\' stories and shows no empty-state chip when someone else has one', async () => {
    stubHome({ feed: [story(82, 9)], mine: [] });
    const { container } = renderApp('/home');

    expect(await screen.findByRole('button', { name: "Watch Other's stories" })).toBeInTheDocument();
    expect(container.querySelector('.nc-home-stories-empty-count')).toBeNull();
  });

  it('lets a member with an active story watch it from the avatar and add another from a labelled button', async () => {
    const own = story(60, 7);
    stubHome({ feed: [own], mine: [own] });
    const user = userEvent.setup();
    renderApp('/home');

    const watch = await screen.findByRole('button', { name: 'Watch your stories' });
    const add = screen.getByRole('button', { name: 'Add another story' });
    expect(add).not.toBe(watch);
    expect(watch).not.toContainElement(add);
    add.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: /create a story/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
  });

  it('labels legacy pending stories as pending review and hidden stories as hidden with an explanation', async () => {
    const pending = story(70, 7, { status: 'pending', caption: 'Old submission' });
    const hidden = story(71, 7, { status: 'hidden', caption: 'Hidden one' });
    const live = story(72, 7);
    stubHome({ feed: [live], mine: [live, pending, hidden] });
    renderApp('/home');

    const submissions = await screen.findByLabelText('Your story submissions');
    expect(within(submissions).getByText('Pending review')).toBeInTheDocument();
    expect(within(submissions).getByText('Hidden')).toBeInTheDocument();
    expect(within(submissions).getByText('This story is hidden from other members.')).toBeInTheDocument();
    expect(screen.getByText('1 pending review')).toBeInTheDocument();
  });
});

describe('Home page: stories hardening', () => {
  beforeEach(() => {
    resetAppState();
    signInMember();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:story-preview'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('cancels an in-progress upload from Cancel without an error and resets the dialog', async () => {
    stubHome();
    let uploadSignal: AbortSignal | undefined;
    vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation((_file, onProgress, signal) => new Promise((_resolve, reject) => {
      uploadSignal = signal;
      onProgress?.(40);
      signal?.addEventListener('abort', () => reject(new DOMException('The upload was cancelled.', 'AbortError')));
    }));
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    let dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));
    expect(await within(dialog).findByRole('progressbar', { name: 'Upload progress' })).toHaveAttribute('aria-valuenow', '40');

    // Cancel stays usable while uploading, and aborts the request.
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(uploadSignal?.aborted).toBe(true);
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Reopening starts from a clean form: no progress, no error, nothing stuck in "Uploading…".
    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    dialog = await screen.findByRole('dialog', { name: /create a story/i });
    expect(within(dialog).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Submit story' })).toBeDisabled();
  });

  it('aborts an in-progress upload with Escape and with the close button', async () => {
    stubHome();
    const signals: AbortSignal[] = [];
    vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation((_file, _progress, signal) => new Promise((_resolve, reject) => {
      if (signal) { signals.push(signal); signal.addEventListener('abort', () => reject(new DOMException('The upload was cancelled.', 'AbortError'))); }
    }));
    const user = userEvent.setup();
    renderApp('/home');

    for (const close of ['escape', 'x'] as const) {
      await user.click(await screen.findByRole('button', { name: /create your story/i }));
      const dialog = await screen.findByRole('dialog', { name: /create a story/i });
      await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
      await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Uploading…' })).toBeDisabled());
      if (close === 'escape') await user.keyboard('{Escape}');
      else await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    }
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('switches to a Processing state once the body is sent: Cancel, close and Escape are disabled and explained, then it resolves normally', async () => {
    stubHome();
    const published = story(52, 7);
    const result = deferred<{ data: HomeStory }>();
    let bodySent: (() => void) | undefined;
    let uploadSignal: AbortSignal | undefined;
    vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation((_file, _progress, signal, onBodySent) => {
      uploadSignal = signal;
      bodySent = onBodySent;
      return result.promise;
    });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));
    // Still uploading: Cancel works and nothing explains a lock.
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Uploading…' })).toBeDisabled());
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();

    await act(async () => { bodySent?.(); });
    expect(within(dialog).getByRole('button', { name: 'Processing…' })).toBeDisabled();
    const note = within(dialog).getByRole('status');
    expect(note).toHaveTextContent(/being processed.*can no longer be cancelled/i);
    expect(within(dialog).getByRole('progressbar', { name: 'Upload progress' })).toHaveAttribute('aria-valuenow', '100');
    for (const name of ['Cancel', 'Close']) {
      const button = within(dialog).getByRole('button', { name });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription(note.textContent ?? '');
    }
    // Neither the disabled buttons, Escape nor the backdrop can close it or abort the request.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Escape}');
    await user.click(document.querySelector('.nc-story-create-backdrop') as HTMLElement);
    expect(uploadSignal?.aborted).toBe(false);
    expect(screen.getByRole('dialog', { name: /create a story/i })).toBeInTheDocument();

    // The answer resolves it normally.
    vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [published] });
    vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [published], next_cursor: null });
    await act(async () => { result.resolve({ data: published }); });
    expect(await screen.findByRole('button', { name: 'Watch your stories' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    expect(uploadSignal?.aborted).toBe(false);
  });

  it('unlocks the dialog with the error when the answer never arrives after the body was sent, and looks again for a story the server may have published', async () => {
    stubHome();
    const mine = vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation(async (_file, _progress, _signal, onBodySent) => {
      onBodySent?.();
      throw new ApiRequestError('The upload took too long. Check your connection and try again.', {});
    });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await waitFor(() => expect(mine).toHaveBeenCalledTimes(1));
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/took too long/i);
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeEnabled();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
    await waitFor(() => expect(mine).toHaveBeenCalledTimes(2), { timeout: 4000 });
  });

  it('refetches my stories silently after an upload was cancelled, in case the server published it anyway', async () => {
    const published = story(53, 7);
    stubHome();
    const mine = vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'uploadHomeStory').mockImplementation((_file, _progress, signal) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('The upload was cancelled.', 'AbortError')));
    }));
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Uploading…' })).toBeDisabled());
    const before = mine.mock.calls.length;

    // The server had already published it when the abort arrived: the next silent look finds it.
    mine.mockResolvedValue({ data: [published] });
    vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [published], next_cursor: null });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: /create a story/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mine.mock.calls.length).toBe(before);
    await waitFor(() => expect(mine.mock.calls.length).toBe(before + 1), { timeout: 4000 });
    expect(await screen.findByRole('button', { name: 'Watch your stories' })).toBeInTheDocument();
    // Silent: no skeleton and no error banner.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a server upload error with the shared error styling', async () => {
    stubHome();
    vi.spyOn(customerApi, 'uploadHomeStory').mockRejectedValue(new ApiRequestError('Daily submission limit reached.', {}, 422));
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: /create your story/i }));
    const dialog = await screen.findByRole('dialog', { name: /create a story/i });
    await user.upload(within(dialog).getByLabelText('Story image or video'), pngFile());
    await user.click(within(dialog).getByRole('button', { name: 'Submit story' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Daily submission limit reached.');
    expect(alert).toHaveClass('form-error');
  });

  it('keeps the newest filter results when an older refresh answers late', async () => {
    const mine = story(80, 7);
    const slowAll = deferred<{ data: HomeStory[]; next_cursor: string | null }>();
    stubHome({ mine: [mine] });
    vi.spyOn(customerApi, 'homeStories').mockImplementation((filter) => filter === 'all'
      ? slowAll.promise
      : Promise.resolve({ data: [story(81, 9, { caption: 'Following story' })], next_cursor: null }));
    const user = userEvent.setup();
    renderApp('/home');

    // The first (All) load is still pending when the member switches to Following.
    await user.click(await screen.findByRole('button', { name: 'Favourites' }));
    expect(await screen.findByRole('button', { name: "Watch Other's stories" })).toBeInTheDocument();
    slowAll.resolve({ data: [story(82, 11, { author: author(11, 'Late All') })], next_cursor: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole('button', { name: "Watch Late All's stories" })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Watch Other's stories" })).toBeInTheDocument();
  });

  it('posts a story view once even when the viewer re-renders or the story is refreshed, and skips already seen stories', async () => {
    const first = story(90, 9);
    const seen = story(91, 10, { viewed: true, author: author(10, 'Seen Girl') });
    stubHome({ feed: [first, seen] });
    const view = vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));
    await screen.findByRole('dialog', { name: /other's story/i });
    await waitFor(() => expect(view).toHaveBeenCalledTimes(1));
    expect(view).toHaveBeenCalledWith(90);
    // Going to a story the server already marked as viewed posts nothing further.
    await user.keyboard('{ArrowRight}');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(view).toHaveBeenCalledTimes(1);
  });

  it('likes with a tap on the heart, updating the highlight and the count at once, and reconciles with the response', async () => {
    const target = story(95, 9, { reaction_count: 2 });
    stubHome({ feed: [target] });
    const response = deferred<{ active: boolean; reaction: string | null; reaction_count: number }>();
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction').mockReturnValue(response.promise);
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));
    // Only the heart shows; the other reactions wait for a long press.
    expect(screen.queryByRole('group', { name: 'Story reactions' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: likeLabel('Like', 2) }));
    // Before the response arrives the label and the pressed state already show the like.
    expect(react).toHaveBeenCalledWith(95, '❤️', true);
    expect(screen.getByRole('button', { name: likeLabel('Unlike', 3), pressed: true })).toBeInTheDocument();
    response.resolve({ active: true, reaction: '❤️', reaction_count: 5 });
    expect(await screen.findByRole('button', { name: likeLabel('Unlike', 5) })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('5')).toHaveClass('nc-story-rail-count');
  });

  it('opens the other reactions on a long press without liking, and a tap on the heart then takes the reaction back', async () => {
    stubHome({ feed: [story(101, 9, { reaction_count: 1 })] });
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction')
      .mockResolvedValueOnce({ active: true, reaction: '😂', reaction_count: 2 })
      .mockResolvedValueOnce({ active: false, reaction: null, reaction_count: 1 });
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    const heart = await screen.findByRole('button', { name: likeLabel('Like', 1) });
    fireEvent.pointerDown(heart, { pointerType: 'touch', button: 0 });
    const tray = await screen.findByRole('group', { name: 'Story reactions' }, { timeout: 1500 });
    expect(heart).toHaveAttribute('aria-expanded', 'true');
    // Letting go after the hold does not count as a tap.
    fireEvent.pointerUp(heart, { pointerType: 'touch' });
    fireEvent.click(heart);
    expect(react).not.toHaveBeenCalled();
    expect(within(tray).getAllByRole('button').map((button) => button.textContent)).toEqual(['❤️', '😂', '😮', '😍', '😢', '🔥']);

    await user.click(within(tray).getByRole('button', { name: 'React with Laugh; 1 reaction' }));
    expect(react).toHaveBeenLastCalledWith(101, '😂', true);
    expect(screen.queryByRole('group', { name: 'Story reactions' })).not.toBeInTheDocument();
    // The heart shows the chosen reaction; tapping it removes the reaction.
    const reacted = await screen.findByRole('button', { name: likeLabel('Remove Laugh reaction', 2), pressed: true });
    expect(reacted).toHaveTextContent('😂');
    await waitFor(() => expect(react).toHaveBeenCalledTimes(1));
    await user.click(reacted);
    await waitFor(() => expect(react).toHaveBeenLastCalledWith(101, null, false));
    expect(await screen.findByRole('button', { name: likeLabel('Like', 1), pressed: false })).toBeInTheDocument();
  });

  it('closes the reaction tray with Escape, a tap outside it, or the Up arrow key reopens it, without closing the story', async () => {
    stubHome({ feed: [story(102, 9)] });
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction');
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    const heart = await screen.findByRole('button', { name: likeLabel('Like', 0) });
    fireEvent.contextMenu(heart);
    expect(await screen.findByRole('group', { name: 'Story reactions' })).toBeInTheDocument();
    // Focus moves into the tray so it works from the keyboard.
    expect(screen.getByRole('button', { name: 'React with Love; 0 reactions' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Story reactions' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: "Other's story" })).toBeInTheDocument();

    heart.focus();
    await user.keyboard('{ArrowUp}');
    expect(await screen.findByRole('group', { name: 'Story reactions' })).toBeInTheDocument();
    fireEvent.click(document.querySelector('.nc-story-reaction-scrim')!);
    expect(screen.queryByRole('group', { name: 'Story reactions' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: "Other's story" })).toBeInTheDocument();
    expect(react).not.toHaveBeenCalled();
  });

  it('shows Instagram-style counts under the like and comment buttons and keeps the story options in the side rail', async () => {
    stubHome({ feed: [story(103, 9, { reaction_count: 10_800, comment_count: 405 })] });
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    const rail = await screen.findByRole('complementary', { name: 'Story options' });
    expect(within(rail).getByText('10.8K')).toBeInTheDocument();
    expect(within(rail).getByText('405')).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: 'Open 405 comments' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add comment…' })).toBeInTheDocument();
    await user.click(within(rail).getByRole('button', { name: 'Story actions' }));
    expect(within(rail).getByRole('button', { name: 'Report story' })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: 'Block Other' })).toBeInTheDocument();
  });

  it('rolls the optimistic reaction back when the request fails', async () => {
    stubHome({ feed: [story(96, 9, { reaction_count: 0 })] });
    vi.spyOn(customerApi, 'setHomeStoryReaction').mockRejectedValue(new ApiRequestError('Too many requests.', {}, 429));
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));
    await pickStoryReaction(user, 'Fire', 0);
    expect(await screen.findByRole('button', { name: likeLabel('Like', 0), pressed: false })).toBeInTheDocument();
  });

  it('sends reactions for a story one at a time and then only the latest desired state', async () => {
    stubHome({ feed: [story(98, 9, { reaction_count: 2 })] });
    const first = deferred<{ active: boolean; reaction: string | null; reaction_count: number }>();
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction').mockReturnValueOnce(first.promise);
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    // Like, unlike, Fire, then Love, all while the first request is still in flight.
    await user.click(await screen.findByRole('button', { name: likeLabel('Like', 2) }));
    await user.click(screen.getByRole('button', { name: likeLabel('Unlike', 3) }));
    await pickStoryReaction(user, 'Fire', 2);
    await pickStoryReaction(user, 'Love', 3);
    expect(react).toHaveBeenCalledTimes(1);
    expect(react).toHaveBeenLastCalledWith(98, '❤️', true);
    // The screen already shows the desired state.
    expect(screen.getByRole('button', { name: likeLabel('Unlike', 3), pressed: true })).toBeInTheDocument();

    await act(async () => { first.resolve({ active: true, reaction: '❤️', reaction_count: 3 }); });
    // The first answer matches the latest desired state, so nothing more is sent.
    expect(react).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: likeLabel('Unlike', 3), pressed: true })).toBeInTheDocument();
  });

  it('sends the latest desired reaction after the request in flight settles when it differs', async () => {
    stubHome({ feed: [story(99, 9, { reaction_count: 2 })] });
    const first = deferred<{ active: boolean; reaction: string | null; reaction_count: number }>();
    const second = deferred<{ active: boolean; reaction: string | null; reaction_count: number }>();
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    await user.click(await screen.findByRole('button', { name: likeLabel('Like', 2) }));
    await user.click(screen.getByRole('button', { name: likeLabel('Unlike', 3) }));
    await pickStoryReaction(user, 'Fire', 2);
    expect(react).toHaveBeenCalledTimes(1);

    await act(async () => { first.resolve({ active: true, reaction: '❤️', reaction_count: 3 }); });
    // Only now, and only the latest state (Fire), goes out; the intermediate unlike is never sent.
    await waitFor(() => expect(react).toHaveBeenCalledTimes(2));
    expect(react).toHaveBeenNthCalledWith(1, 99, '❤️', true);
    expect(react).toHaveBeenNthCalledWith(2, 99, '🔥', true);
    // While it is pending the screen keeps the desired state rather than flashing the first answer.
    expect(screen.getByRole('button', { name: likeLabel('Remove Fire reaction', 3), pressed: true })).toBeInTheDocument();
    await act(async () => { second.resolve({ active: true, reaction: '🔥', reaction_count: 4 }); });
    expect(await screen.findByRole('button', { name: likeLabel('Remove Fire reaction', 4), pressed: true })).toBeInTheDocument();
    expect(react).toHaveBeenCalledTimes(2);
  });

  it('rolls back to the last confirmed reaction when a queued request fails', async () => {
    stubHome({ feed: [story(100, 9, { reaction_count: 2 })] });
    const first = deferred<{ active: boolean; reaction: string | null; reaction_count: number }>();
    const react = vi.spyOn(customerApi, 'setHomeStoryReaction').mockReturnValueOnce(first.promise).mockRejectedValueOnce(new ApiRequestError('Too many requests.', {}, 429));
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));

    await user.click(await screen.findByRole('button', { name: likeLabel('Like', 2) }));
    await pickStoryReaction(user, 'Fire', 3);
    await act(async () => { first.resolve({ active: true, reaction: '❤️', reaction_count: 3 }); });
    await waitFor(() => expect(react).toHaveBeenCalledTimes(2));
    // Love was confirmed; the failed Fire request goes back to Love, not to the state before either.
    expect(await screen.findByRole('button', { name: likeLabel('Unlike', 3), pressed: true })).toBeInTheDocument();
  });

  it('keeps previous on the left and next on the right in the story viewer', async () => {
    stubHome({ feed: [story(97, 9)] });
    vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Other's stories" }));
    const previous = (await screen.findAllByRole('button', { name: 'Previous story' })).find((button) => button.classList.contains('nc-story-floating-nav'));
    const next = screen.getAllByRole('button', { name: 'Next story' }).find((button) => button.classList.contains('nc-story-floating-nav'));
    expect(previous?.querySelector('svg')).toHaveClass('lucide-arrow-left');
    expect(next?.querySelector('svg')).toHaveClass('lucide-arrow-right');
  });
});

describe('story upload request', () => {
  type Listener = (() => void) | null;
  class FakeXhr {
    static last: FakeXhr;
    static script: (xhr: FakeXhr) => void = () => undefined;
    status = 0; responseText = ''; timeout = 0; withCredentials = false;
    onload: Listener = null; onerror: Listener = null; onabort: Listener = null; ontimeout: Listener = null;
    upload = { onprogress: null as unknown, onload: null as unknown };
    open() { FakeXhr.last = this; }
    setRequestHeader() { /* not needed */ }
    send() { queueMicrotask(() => FakeXhr.script(this)); }
    abort?(): void;
  }
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const file = () => new File(['x'], 'a.png', { type: 'image/png' });

  it('rejects (instead of hanging) when the server answers an error with a non-JSON body', async () => {
    FakeXhr.script = (xhr) => { xhr.status = 413; xhr.responseText = '<html><body>413 Request Entity Too Large</body></html>'; xhr.onload?.(); };
    await expect(customerApi.uploadHomeStory(file())).rejects.toMatchObject({ status: 413, message: 'This file is too large to upload.' });
  });

  it('uses the JSON message and field errors of a 413/422 response', async () => {
    FakeXhr.script = (xhr) => { xhr.status = 422; xhr.responseText = JSON.stringify({ message: 'The media field is invalid.', errors: { media: ['Pick an image or a video.'] } }); xhr.onload?.(); };
    await expect(customerApi.uploadHomeStory(file())).rejects.toMatchObject({ status: 422, fieldErrors: { media: ['Pick an image or a video.'] } });
  });

  it('rejects on network errors, aborts and timeouts', async () => {
    FakeXhr.script = (xhr) => xhr.onerror?.();
    await expect(customerApi.uploadHomeStory(file())).rejects.toThrow(/could not reach the server/i);
    FakeXhr.script = (xhr) => xhr.onabort?.();
    await expect(customerApi.uploadHomeStory(file())).rejects.toThrow(/cancelled/i);
    FakeXhr.script = (xhr) => xhr.ontimeout?.();
    await expect(customerApi.uploadHomeStory(file())).rejects.toThrow(/took too long/i);
  });

  it('announces an ended session on a 401 before rejecting, like every other request', async () => {
    const ended = vi.fn();
    window.addEventListener(SESSION_ENDED_EVENT, ended as EventListener);
    FakeXhr.script = (xhr) => { xhr.status = 401; xhr.responseText = JSON.stringify({ message: 'Your account is not active.' }); xhr.onload?.(); };
    await expect(customerApi.uploadHomeStory(file())).rejects.toMatchObject({ status: 401 });
    window.removeEventListener(SESSION_ENDED_EVENT, ended as EventListener);
    expect(ended).toHaveBeenCalledTimes(1);
    expect((ended.mock.calls[0][0] as CustomEvent<{ message: string }>).detail.message).toBe('Your account is not active.');
  });

  it('aborts the request when the signal fires and rejects with a cancellation, not an error', async () => {
    const controller = new AbortController();
    FakeXhr.script = () => undefined;
    const abort = vi.fn(function (this: FakeXhr) { this.onabort?.(); });
    FakeXhr.prototype.abort = abort;
    const upload = customerApi.uploadHomeStory(file(), undefined, controller.signal);
    await vi.waitFor(() => expect(FakeXhr.last).toBeDefined());
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.abort();
    await expect(upload).rejects.toMatchObject({ name: 'AbortError' });
    expect(abort).toHaveBeenCalledTimes(1);
    delete (FakeXhr.prototype as Partial<FakeXhr>).abort;
  });

  it('reports once that the whole body was sent, before the server answers', async () => {
    const events: string[] = [];
    FakeXhr.script = (xhr) => {
      (xhr.upload.onload as (() => void) | null)?.();
      events.push('answered');
      xhr.status = 201; xhr.responseText = JSON.stringify({ data: { id: 9, status: 'approved' } }); xhr.onload?.();
    };
    await customerApi.uploadHomeStory(file(), undefined, undefined, () => events.push('body sent'));
    expect(events).toEqual(['body sent', 'answered']);
  });

  it('never starts the request when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(customerApi.uploadHomeStory(file(), undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects a successful status with an unreadable body, and resolves a valid 201', async () => {
    FakeXhr.script = (xhr) => { xhr.status = 200; xhr.responseText = 'OK'; xhr.onload?.(); };
    await expect(customerApi.uploadHomeStory(file())).rejects.toThrow(/upload failed/i);
    FakeXhr.script = (xhr) => { xhr.status = 201; xhr.responseText = JSON.stringify({ data: { id: 9, status: 'approved' } }); xhr.onload?.(); };
    await expect(customerApi.uploadHomeStory(file())).resolves.toMatchObject({ data: { id: 9, status: 'approved' } });
  });
});

describe('Home featured spotlight', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const featured = (role: 'boy' | 'girl', name: string) => ({ id: 31, name, age: 24, city: 'Mysuru', bio: 'Hello there', work: '', interests: ['Music'], photo: null, role, online: true, verified: true, handle: `${name.toLowerCase()}-x1` });
  const signInAs = (role: 'boy' | 'girl') => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Home Member', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Home Member', role });
  };

  it('shows a girl the featured boy with Send interest and Chat, no Video Call and no invite', async () => {
    signInAs('girl');
    stubHome();
    vi.mocked(customerApi.spotlightCurrent).mockResolvedValue({ data: featured('boy', 'Rahul') });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: featured('boy', 'Rahul'), liked: false, interest_sent: false } as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>);
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    const user = userEvent.setup();
    renderApp('/home');
    const card = (await screen.findByRole('heading', { name: /Rahul/ })).closest('section')!;
    expect(within(card).queryByRole('button', { name: /Video Call/ })).not.toBeInTheDocument();
    expect(card.querySelector('.nc-featured-profile-actions')).toHaveClass('is-interest');
    expect(within(card).getByRole('link', { name: /Chat now/ })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: /^Featured today, / })).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: /Get featured for a day/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Get Featured')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Get Featured/ })).not.toBeInTheDocument();
    const send = within(card).getByRole('button', { name: 'Send interest to Rahul' });
    expect(send).toHaveAttribute('aria-pressed', 'false');
    await user.click(send);
    expect(interaction).toHaveBeenCalledWith(31, 'interest', true);
    expect(await within(card).findByRole('button', { name: 'Interested in Rahul. Tap to withdraw interest' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('updates the featured interest live when it changes on a listing or the profile page', async () => {
    signInAs('girl');
    stubHome();
    vi.mocked(customerApi.spotlightCurrent).mockResolvedValue({ data: featured('boy', 'Rahul') });
    const profile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: featured('boy', 'Rahul'), liked: false, interest_sent: false } as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>);
    renderApp('/home');
    const card = (await screen.findByRole('heading', { name: /Rahul/ })).closest('section')!;
    expect(await within(card).findByRole('button', { name: 'Send interest to Rahul' })).toHaveAttribute('aria-pressed', 'false');

    profile.mockResolvedValue({ data: featured('boy', 'Rahul'), liked: false, interest_sent: true } as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>);
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['profiles', 'likes'] } })); });
    expect(await within(card).findByRole('button', { name: 'Interested in Rahul. Tap to withdraw interest' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('rolls the interest back when sending fails', async () => {
    signInAs('girl');
    stubHome();
    vi.mocked(customerApi.spotlightCurrent).mockResolvedValue({ data: featured('boy', 'Rahul') });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: featured('boy', 'Rahul'), liked: false, interest_sent: false } as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>);
    vi.spyOn(customerApi, 'setHomeInteraction').mockRejectedValue(new Error('nope'));
    const user = userEvent.setup();
    renderApp('/home');
    const card = (await screen.findByRole('heading', { name: /Rahul/ })).closest('section')!;
    await user.click(within(card).getByRole('button', { name: 'Send interest to Rahul' }));
    expect(await within(card).findByRole('button', { name: 'Send interest to Rahul' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows a girl no Get Featured promotion when nobody is featured', async () => {
    signInAs('girl');
    stubHome();
    renderApp('/home');
    await waitFor(() => expect(screen.queryByLabelText('Loading featured spotlight')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Your Moment in the Spotlight' })).not.toBeInTheDocument();
    expect(screen.queryByText('Get Featured')).not.toBeInTheDocument();
  });

  it('shows a featured girl a read-only status with no purchase link', async () => {
    signInAs('girl');
    stubHome();
    const today = new Date().toISOString().slice(0, 10);
    vi.mocked(customerApi.spotlightBookings).mockResolvedValue({ data: [{ reference: 'SP-9', gender_category: 'girl', dates: [today], day_count: 1, package: 'one_day', coins_charged: 0, pricing_snapshot: {}, status: 'confirmed', payment_status: 'paid', created_at: null }] });
    renderApp('/home');
    expect(await screen.findByText("You're featured today")).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Manage Spotlight|View Booking/ })).not.toBeInTheDocument();
  });

  it('shows a boy the Get Featured promotion', async () => {
    signInAs('boy');
    stubHome();
    renderApp('/home');
    expect(await screen.findByRole('link', { name: /Get Featured/ })).toHaveAttribute('href', '/featured-spotlight');
  });

  it('shows a boy the invite link under the featured girl', async () => {
    signInAs('boy');
    stubHome();
    vi.mocked(customerApi.spotlightCurrent).mockResolvedValue({ data: featured('girl', 'Diya') });
    renderApp('/home');
    const card = (await screen.findByRole('heading', { name: /Diya/ })).closest('section')!;
    expect(within(card).getByRole('link', { name: /Get featured for a day/ })).toHaveAttribute('href', '/featured-spotlight');
  });

  it('shows a boy the featured girl with Video Call, and keeps her card next to his own booking', async () => {
    signInAs('boy');
    stubHome();
    vi.mocked(customerApi.spotlightCurrent).mockResolvedValue({ data: featured('girl', 'Diya') });
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    vi.mocked(customerApi.spotlightBookings).mockResolvedValue({ data: [{ reference: 'SP-1', gender_category: 'boy', dates: [future], day_count: 1, package: 'one_day', coins_charged: 150, pricing_snapshot: {}, status: 'confirmed', payment_status: 'paid', created_at: null }] });
    renderApp('/home');
    const card = (await screen.findByRole('heading', { name: /Diya/ })).closest('section')!;
    expect(within(card).getByRole('button', { name: /Video Call/ })).toBeInTheDocument();
    // He already has a booking, so his status card shows and the card does not invite him to book again.
    expect(await screen.findByRole('heading', { name: 'Your Spotlight Is Scheduled' })).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: /Get featured for a day/ })).not.toBeInTheDocument();
  });
});

describe('Home hero cards', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const heroImages = async () => {
    const visual = await screen.findByLabelText('Community profile preview');
    return {
      front: visual.querySelector('.nc-home-hero-portrait-main img')?.getAttribute('src'),
      back: visual.querySelector('.nc-home-hero-user-portrait img')?.getAttribute('src') ?? null,
      backText: visual.querySelector('.nc-home-hero-user-portrait')?.textContent,
    };
  };

  it('shows my profile photo on the back card and the sample woman on the front card for a boy', async () => {
    signInMember();
    withMyPhoto('http://me/photo.jpg');
    stubHome();
    renderApp('/home');
    const images = await waitFor(async () => { const value = await heroImages(); expect(value.front).toMatch(/portrait\.webp$/); return value; });
    expect(images.front).toMatch(/\/images\/users\/default\/girl_portrait\.webp$/);
    expect(images.back).toBe('http://me/photo.jpg');
  });

  it('shows the sample man on the front card for a girl, and my initial when I have no photo', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 8, name: 'Diya Menon', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Kochi', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 0, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Diya Menon', role: 'girl' });
    useDemoStore.setState((state) => ({ profile: { ...state.profile, photo: undefined } }));
    stubHome();
    renderApp('/home');
    const images = await waitFor(async () => { const value = await heroImages(); expect(value.front).toMatch(/portrait\.webp$/); return value; });
    expect(images.front).toMatch(/\/images\/users\/default\/boy_portrait\.webp$/);
    expect(images.back).toBeNull();
    expect(images.backText).toBe('D');
  });
});

describe('Story upload request', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('sends only the media file, never a caption', async () => {
    let sent: FormData | undefined;
    class FakeXhr {
      status = 201; responseText = JSON.stringify({ data: { id: 1 } }); withCredentials = false; timeout = 0;
      upload: { onprogress: unknown; onload: unknown } = { onprogress: null, onload: null };
      onload: (() => void) | null = null; onerror: unknown = null; onabort: unknown = null; ontimeout: unknown = null;
      open() {} setRequestHeader() {} abort() {}
      send(body: FormData) { sent = body; queueMicrotask(() => this.onload?.()); }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
    await customerApi.uploadHomeStory(pngFile());
    expect(sent).toBeInstanceOf(FormData);
    expect(Array.from(sent!.keys())).toEqual(['media']);
    expect(sent!.has('caption')).toBe(false);
  });
});

describe('Home hero and story refresh', () => {
  beforeEach(() => {
    resetAppState();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:story-preview'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const stubGirl = () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 8, name: 'Diya Menon', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Kochi', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 0, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Diya Menon', role: 'girl' });
  };

  it('shows no promo card to a boy or a girl, and Home requests no packs or plan for it', async () => {
    signInMember();
    stubHome();
    const packages = vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] });
    const plan = vi.spyOn(customerApi, 'currentHostPlan');
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: /good to see you/i })).toBeInTheDocument();
    expect(document.querySelector('.nc-home-promo')).toBeNull();
    expect(screen.queryByLabelText('Coin packs')).not.toBeInTheDocument();
    cleanup();

    stubGirl();
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: /good to see you/i })).toBeInTheDocument();
    expect(document.querySelector('.nc-home-promo')).toBeNull();
    expect(screen.queryByLabelText('Your plan rates')).not.toBeInTheDocument();
    expect(packages).not.toHaveBeenCalled();
    expect(plan).not.toHaveBeenCalled();
  });

  it('the hero does not wait for the unread chat count', async () => {
    signInMember();
    stubHome();
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'chatUnreadCount').mockReturnValue(new Promise(() => undefined));
    renderApp('/home');
    expect(await screen.findByRole('heading', { name: /good to see you/i })).toBeInTheDocument();
    expect(await screen.findByText('A PRIVATE SPACE TO CONNECT')).toBeInTheDocument();
    expect(document.querySelector('.nc-home-hero')).not.toHaveClass('sk-scope');
  });

  it('stories refresh when the tab becomes visible again, but only 30 s after the last load', async () => {
    signInMember();
    stubHome();
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] });
    const realNow = Date.now();
    renderApp('/home');
    await waitFor(() => expect(customerApi.homeStorySettings).toHaveBeenCalledTimes(1));
    await screen.findByRole('heading', { name: 'Stories', exact: true });
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(realNow + 10_000);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(customerApi.homeStorySettings).toHaveBeenCalledTimes(1);
    now.mockReturnValue(realNow + 31_000);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(customerApi.homeStorySettings).toHaveBeenCalledTimes(2));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(customerApi.homeStorySettings).toHaveBeenCalledTimes(2);
  });
});
