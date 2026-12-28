import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type HomeSnapshot } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const me = { id: 7, name: 'Devid John', age: 26, city: 'Kannur', bio: 'Hi! I love travelling.', work: '', interests: ['Music'], photo: null, role: 'boy' as const, online: true, verified: true };
const snapshot = { profile: me, profile_complete: true, people: [], liked_ids: [], interests_sent: [], interested_people: [], following_ids: [], stories: [], posts: [], wallet_coins: 0, people_count: 0, online_count: 0, interest_count: 0 } as unknown as HomeSnapshot;

describe('My profile page', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot);
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total: 0 } } as never);
    vi.spyOn(customerApi, 'exploreProfiles').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 2 }, filters: { cities: [], interests: [] } });
    vi.spyOn(customerApi, 'profileImageReviewStatus').mockResolvedValue({ status: 'approved', reason: null, submitted_at: null, reviewed_at: null, photo: 'https://example.test/me.jpg' });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the profile card, about me facts, connections and every account link', async () => {
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: /Devid John/, level: 2 })).toBeInTheDocument();
    expect(await screen.findByLabelText('Verified')).toBeInTheDocument();
    // Boys' age is not shown anywhere, their own profile included.
    expect(screen.getByText('Kannur · Boy profile')).toBeInTheDocument();
    expect(screen.queryByText(/26 years/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edit profile$/ })).toHaveAttribute('href', '/edit');

    const about = screen.getByRole('region', { name: 'About me' });
    expect(within(about).getByText('Hi! I love travelling.')).toBeInTheDocument();
    expect(within(about).getByText('Kannur')).toBeInTheDocument();
    expect(within(about).getByText('Boy')).toBeInTheDocument();

    const connections = screen.getByRole('region', { name: 'My connections' });
    expect(await within(connections).findByRole('link', { name: /2 Connections/ })).toHaveAttribute('href', '/matches');
    expect(within(connections).getByRole('link', { name: /0 Liked you/ })).toHaveAttribute('href', '/likes');

    const account = screen.getByRole('region', { name: 'Account & preferences' });
    const hrefs = within(account).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/edit', '/settings', '/wallet', '/referrals', '/notifications', '/safety', '/help', '/delete-account']);
    expect(within(account).getByRole('button', { name: /Sign out/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Your current profile photo' })).toHaveAttribute('src', 'https://example.test/me.jpg');
  });

  it('shows a girl her own age', async () => {
    vi.spyOn(customerApi, 'home').mockResolvedValue({ ...snapshot, profile: { ...me, name: 'Meera Nair', age: 24, role: 'girl' } } as HomeSnapshot);
    renderApp('/profile');

    expect(await screen.findByText('24 years · Kannur · Girl profile')).toBeInTheDocument();
  });

  it('uploads a chosen photo and shows the review message', async () => {
    const upload = vi.spyOn(customerApi, 'uploadProfileImage').mockResolvedValue({ status: 'pending', message: 'Your photo was sent for review.' } as never);
    const user = userEvent.setup();
    renderApp('/profile');

    const input = await screen.findByLabelText('Choose a profile photo');
    await user.upload(input, new File(['x'], 'me.png', { type: 'image/png' }));
    expect(screen.getByText('me.png')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Submit photo/ }));
    expect(upload).toHaveBeenCalledOnce();
    expect(await screen.findByText('Your photo was sent for review.')).toBeInTheDocument();
    expect(screen.getByText('Your new photo is waiting for admin review.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Waiting for review/ })).toBeDisabled());
  });

  it('shows the photo types and size from the server and offers them in the picker', async () => {
    vi.spyOn(customerApi, 'profileImageReviewStatus').mockResolvedValue({
      status: 'approved', reason: null, submitted_at: null, reviewed_at: null, photo: null,
      upload_limits: { max_image_bytes: 10 * 1024 * 1024, max_video_bytes: 40 * 1024 * 1024, image_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'], image_extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'], video_types: ['video/mp4'], video_extensions: ['mp4'] },
    });
    renderApp('/profile');

    expect(await screen.findByText('Upload a JPG, PNG, WebP, GIF, or HEIC image up to 10 MB.')).toBeInTheDocument();
    expect(screen.getByText('JPG, PNG, WebP, GIF, HEIC')).toBeInTheDocument();
    expect(screen.getByText('Up to 10 MB')).toBeInTheDocument();
    const accept = screen.getByLabelText('Choose a profile photo').getAttribute('accept') ?? '';
    expect(accept).toContain('image/gif');
    expect(accept).toContain('.heic');
    expect(accept).not.toContain('video');
  });

  it('keeps today\'s types and drops the size when the server sends no upload_limits', async () => {
    renderApp('/profile');

    expect(await screen.findByText('Upload a JPG, PNG, or WebP image.')).toBeInTheDocument();
    expect(screen.getByText('JPG, PNG, WebP')).toBeInTheDocument();
    expect(screen.queryByText(/Up to \d/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Choose a profile photo').getAttribute('accept')).toContain('image/jpeg,image/png,image/webp');
  });

  it('refuses a too-large or wrong-type photo before any request, using the server limits', async () => {
    vi.spyOn(customerApi, 'profileImageReviewStatus').mockResolvedValue({
      status: 'approved', reason: null, submitted_at: null, reviewed_at: null, photo: null,
      upload_limits: { max_image_bytes: 2 * 1024 * 1024, image_types: ['image/jpeg', 'image/png'], image_extensions: ['jpg', 'jpeg', 'png'] },
    });
    const upload = vi.spyOn(customerApi, 'uploadProfileImage');
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/profile');
    await screen.findByText('Upload a JPG or PNG image up to 2 MB.');
    const input = screen.getByLabelText('Choose a profile photo');

    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 3 * 1024 * 1024 });
    await user.upload(input, big);
    await user.click(screen.getByRole('button', { name: /Submit photo/ }));
    expect(await screen.findByText('Choose a photo under 2 MB.')).toBeInTheDocument();

    await user.upload(input, new File(['x'], 'anim.gif', { type: 'image/gif' }));
    await user.click(screen.getByRole('button', { name: /Submit photo/ }));
    expect(await screen.findByText('Choose a JPG or PNG photo.')).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });

  it('accepts a 6 MB photo when the server allows 10 MB', async () => {
    vi.spyOn(customerApi, 'profileImageReviewStatus').mockResolvedValue({
      status: 'approved', reason: null, submitted_at: null, reviewed_at: null, photo: null,
      upload_limits: { max_image_bytes: 10 * 1024 * 1024, image_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'], image_extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'] },
    });
    const upload = vi.spyOn(customerApi, 'uploadProfileImage').mockResolvedValue({ status: 'approved', message: 'Photo updated.' } as never);
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/profile');
    await screen.findByText(/up to 10 MB\./);

    const photo = new File(['x'], 'IMG_1.HEIC', { type: '' });
    Object.defineProperty(photo, 'size', { value: 6 * 1024 * 1024 });
    await user.upload(screen.getByLabelText('Choose a profile photo'), photo);
    await user.click(screen.getByRole('button', { name: /Submit photo/ }));
    await waitFor(() => expect(upload).toHaveBeenCalledWith(photo));
  });

  it('asks for a photo instead of sending an empty upload', async () => {
    const upload = vi.spyOn(customerApi, 'uploadProfileImage');
    const user = userEvent.setup();
    renderApp('/profile');
    await user.click(await screen.findByRole('button', { name: /Submit photo/ }));
    expect(await screen.findByText('Choose a photo to upload first.')).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });

  it('Edit profile shows live completeness, a character counter and links Change photo to My profile', async () => {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Devid John', email: null, profile_type: 'boy', date_of_birth: '2000-01-01', city: 'Kannur', notifications_enabled: true } });
    vi.spyOn(customerApi, 'home').mockResolvedValue({ ...snapshot, profile: { ...me, bio: '', interests: ['Music'] } } as HomeSnapshot);
    const user = userEvent.setup();
    renderApp('/edit');

    const progress = await screen.findByRole('progressbar', { name: 'Profile completeness' });
    // Name, date of birth and profile type are done; introduction and two interests are not.
    expect(progress).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Change photo/ })).toHaveAttribute('href', '/profile');

    await user.type(screen.getByLabelText(/short introduction/i), 'Hello there');
    expect(screen.getByText('11 / 300')).toBeInTheDocument();
    expect(progress).toHaveAttribute('aria-valuenow', '80');
    await user.click(screen.getByRole('button', { name: 'Coffee' }));
    expect(progress).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('button', { name: 'Coffee' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Member profile page (/u/{handle})', () => {
  const aadhya = {
    id: 2, handle: 'aadhya-nair-xgr9d39u', name: 'Aadhya Nair', age: 22, city: 'Mumbai', bio: 'Coffee first, then everything else.', work: 'HR Manager',
    interests: ['Art', 'Food', 'Photography', 'Knitting'], photo: 'https://example.test/aadhya.jpg', role: 'girl' as const, online: true, verified: true,
  };
  const contact = { available_actions: ['video', 'audio', 'chat'] as Array<'video' | 'audio' | 'chat'>, video_coins_per_minute: 40, audio_coins_per_minute: 25, host_call_plan: null };

  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the details, interests with icons, Message and both call types with their rates', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...aadhya, ...contact }, liked: false, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');

    expect(await screen.findByRole('heading', { name: 'Aadhya Nair, 22', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Online now')).toBeInTheDocument();
    const facts = screen.getByRole('list', { name: 'Profile details' });
    expect(within(facts).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Mumbai', 'HR Manager']);
    expect(screen.getByRole('heading', { name: 'About Aadhya Nair' })).toBeInTheDocument();
    expect(screen.getByText('Coffee first, then everything else.')).toBeInTheDocument();
    const interests = screen.getByRole('heading', { name: 'Interests' }).parentElement!;
    // Every chip has an icon, including interests without a dedicated one.
    expect(within(interests).getAllByRole('listitem').map((chip) => [chip.textContent, Boolean(chip.querySelector('svg'))])).toEqual([['Art', true], ['Food', true], ['Photography', true], ['Knitting', true]]);

    expect(screen.getByRole('button', { name: 'Like Aadhya Nair' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('link', { name: 'Message' })).toHaveAttribute('href', '/chats/aadhya-nair-xgr9d39u');
    expect(screen.getByRole('button', { name: 'video call with Aadhya Nair, 40 coins per minute' })).toHaveTextContent('Video call');
    expect(screen.getByRole('button', { name: 'audio call with Aadhya Nair, 25 coins per minute' })).toHaveTextContent('Audio call');
    expect(screen.getByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Block' })).toBeInTheDocument();

    // One photo: no counter, arrows or thumbnails.
    expect(screen.getByRole('img', { name: 'Profile photo of Aadhya Nair' })).toHaveAttribute('src', 'https://example.test/aadhya.jpg');
    expect(screen.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument();
    expect(screen.queryByText('1 / 1')).not.toBeInTheDocument();
  });

  it('shows Liked with a filled heart, or Undo interest, when already done', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...aadhya, ...contact }, liked: true, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');
    const liked = await screen.findByRole('button', { name: 'Unlike Aadhya Nair' });
    expect(liked).toHaveTextContent(/^Liked$/);
    expect(liked.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
    cleanup();
    vi.restoreAllMocks();

    resetAppState();
    vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot);
    signInWithStubs({ role: 'girl' });
    const arjun = { ...aadhya, id: 3, handle: 'arjun-k-abc12345', name: 'Arjun K', role: 'boy' as const };
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...arjun, ...contact, available_actions: ['chat'] }, liked: false, interest_sent: true });
    renderApp('/u/arjun-k-abc12345');
    const undo = await screen.findByRole('button', { name: 'Interested in Arjun K. Tap to withdraw interest' });
    expect(undo).toHaveTextContent(/^Undo interest$/);
    expect(undo).toHaveAttribute('aria-pressed', 'true');
  });

  it('labels a single call type just "Call"', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...aadhya, ...contact, available_actions: ['video'] }, liked: true, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');

    expect(await screen.findByRole('button', { name: 'video call with Aadhya Nair, 40 coins per minute' })).toHaveTextContent(/^Call$/);
    expect(screen.queryByRole('link', { name: 'Message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /audio call/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlike Aadhya Nair' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('lets a girl message a boy but never call him, and shows when he is offline', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({
      data: { ...aadhya, id: 9, handle: 'arjun-menon-ab12cd34', name: 'Arjun Menon', age: null, work: '', role: 'boy', online: false, ...contact },
      liked: false, interest_sent: false,
    });
    renderApp('/u/arjun-menon-ab12cd34');

    expect(await screen.findByRole('heading', { name: 'Arjun Menon', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Profile details' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Mumbai']);
    expect(screen.getByRole('link', { name: 'Message' })).toHaveAttribute('href', '/chats/arjun-menon-ab12cd34');
    expect(screen.queryByRole('button', { name: /call with/ })).not.toBeInTheDocument();
  });

  it('shows no Message or Call when an older API omits how the member can be reached', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: aadhya, liked: false, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');

    expect(await screen.findByRole('button', { name: 'Like Aadhya Nair' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /call with/ })).not.toBeInTheDocument();
  });

  it('updates in place on a realtime refresh, keeping an open dialog, and leaves when the member is gone', async () => {
    signInWithStubs({ role: 'boy' });
    const profile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...aadhya, ...contact }, liked: false, interest_sent: false });
    const user = userEvent.setup();
    renderApp('/u/aadhya-nair-xgr9d39u');

    await user.click(await screen.findByRole('button', { name: 'Report' }));
    expect(await screen.findByRole('dialog', { name: 'Report Aadhya Nair' })).toBeInTheDocument();
    profile.mockResolvedValue({ data: { ...aadhya, ...contact, online: false }, liked: false, interest_sent: false });
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['explore'] } })); });

    expect(await screen.findByText('Offline')).toBeInTheDocument();
    expect(screen.queryByText('Loading profile…')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Report Aadhya Nair' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog', { name: 'Report Aadhya Nair' })).getByRole('button', { name: 'Close report' }));

    // A failed background refresh keeps the profile; a 404 (blocked or removed) replaces it.
    profile.mockRejectedValueOnce(new Error('Network down'));
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['profiles'] } })); });
    await waitFor(() => expect(profile).toHaveBeenCalledTimes(3));
    expect(screen.getByRole('heading', { name: 'Aadhya Nair, 22', level: 1 })).toBeInTheDocument();

    profile.mockRejectedValueOnce(new ApiRequestError('Not found.', {}, 404));
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['safety'] } })); });
    expect(await screen.findByRole('heading', { name: 'Profile unavailable' })).toBeInTheDocument();
  });

  it('shows the member initial when there is no photo or it fails to load', async () => {
    signInWithStubs({ role: 'boy' });
    const profile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { ...aadhya, photo: null }, liked: false, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');
    expect(await screen.findByRole('img', { name: 'Aadhya Nair has no profile photo' })).toHaveTextContent('A');

    cleanup();
    profile.mockResolvedValue({ data: aadhya, liked: false, interest_sent: false });
    renderApp('/u/aadhya-nair-xgr9d39u');
    const photo = await screen.findByRole('img', { name: 'Profile photo of Aadhya Nair' });
    photo.dispatchEvent(new Event('error'));
    await waitFor(() => expect(screen.getByRole('img', { name: 'Aadhya Nair has no profile photo' })).toBeInTheDocument());
  });
});
