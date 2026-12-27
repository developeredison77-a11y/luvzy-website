import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi, type ActionToast, type HomeStory, type HomeStorySettings } from '../src/services/customerApi';
import { likesPage, renderApp, resetAppState } from './helpers';

// Captions are no longer shown, so the viewer is identified by its (per-story) media.
const storyMedia = (id: number) => `data:image/png;base64,AAAA${id}`;
const settings: HomeStorySettings = { enabled: true, comments_enabled: true, reactions_enabled: true, max_image_bytes: 10 * 1024 * 1024, max_video_bytes: 40 * 1024 * 1024, max_video_seconds: 30,
  upload_limits: { max_image_bytes: 10 * 1024 * 1024, max_video_bytes: 40 * 1024 * 1024, max_video_seconds: 30, image_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], image_extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'], video_types: ['video/mp4', 'video/webm'], video_extensions: ['mp4', 'webm'] } };
const author = (id: number, name: string) => ({ id, name, age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl' as const, online: true, verified: true });
const story = (id: number, userId: number, name: string, minutesAgo: number): HomeStory => ({
  id, user_id: userId, author: author(userId, name), caption: `Story ${id}`, media_type: 'image', media_url: `data:image/png;base64,AAAA${id}`,
  status: 'approved', created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), published_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  expires_at: new Date(Date.now() + 86_400_000).toISOString(), is_mine: false, is_following: false, viewed: false, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0,
});

function stubHome(feed: HomeStory[]) {
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
  vi.spyOn(customerApi, 'likesReceived').mockResolvedValue(likesPage([]));
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({ enabled: false, visible: false, pricing: { one_day: 0, three_day: 0, seven_day: 0, custom_per_day: 0 }, minimum_days: 1, maximum_days: 1, advance_days: 1, timezone: 'UTC', cancellation_policy: '' });
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as Awaited<ReturnType<typeof customerApi.chatConversations>>);
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue(settings);
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'viewHomeStory').mockResolvedValue({ viewed: true });
  return vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: feed, next_cursor: null });
}

/** What the server pushes after an administrator hides, removes or deletes a story. */
const storiesChanged = () => act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['stories', 'home'] } })); });

describe('story viewer owner row', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Home Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Home Member', role: 'boy' });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the owner name as a link to their profile and sends or withdraws interest like the profile page', async () => {
    const longName = 'Anantha Lakshmi Venkataraman Subramaniam Iyer';
    stubHome([story(401, 9, longName, 5)]);
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: `Watch ${longName}'s stories` }));

    const link = await screen.findByRole('link', { name: `View ${longName}'s profile` });
    expect(link).toHaveAttribute('href', '/u/9');
    expect(within(link).getByText(longName)).toHaveClass('nc-story-owner-name');

    await user.click(screen.getByRole('button', { name: `Send interest to ${longName}` }));
    // A girl's story: interest is saved as a like, like Home's heart, so every screen shows the same state.
    expect(interaction).toHaveBeenLastCalledWith(9, 'like', true);
    const sent = await screen.findByRole('button', { name: `Interested in ${longName}. Tap to withdraw interest` });
    expect(sent).toHaveAttribute('aria-pressed', 'true');
    expect(sent).toHaveTextContent('Interested');

    await user.click(sent);
    // Withdrawing removes both kinds, whichever was saved.
    expect(interaction).toHaveBeenCalledWith(9, 'interest', false);
    expect(interaction).toHaveBeenLastCalledWith(9, 'like', false);
    expect(await screen.findByRole('button', { name: `Send interest to ${longName}` })).toHaveTextContent('Interest');

    await user.click(link);
    expect(await screen.findByText(/loading profile|profile unavailable/i)).toBeInTheDocument();
  });

  it('shows Interested for an owner I already sent interest to, and puts the interest back when sending fails', async () => {
    stubHome([{ ...story(402, 9, 'Asha', 5), interest_sent: true }]);
    vi.spyOn(customerApi, 'setHomeInteraction').mockRejectedValue(new Error('Too many requests.'));
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    const sent = await screen.findByRole('button', { name: 'Interested in Asha. Tap to withdraw interest' });
    await user.click(sent);
    expect(await screen.findByRole('button', { name: 'Interested in Asha. Tap to withdraw interest' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the name without a link or Interest button when that profile cannot be opened', async () => {
    const owner = story(404, 9, 'Diya', 5);
    stubHome([{ ...owner, author: { ...owner.author, can_open: false } }]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Diya's stories" }));
    expect(await screen.findByText('Diya', { selector: '.nc-story-owner-name' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: "View Diya's profile" })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /interest/i })).not.toBeInTheDocument();
  });

  it('keeps Follow available in the story menu', async () => {
    stubHome([story(403, 9, 'Asha', 5)]);
    const interaction = vi.spyOn(customerApi, 'setHomeInteraction').mockResolvedValue({ active: true });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    await user.click(await screen.findByRole('button', { name: 'Story actions' }));
    await user.click(screen.getByRole('button', { name: 'Follow Asha' }));
    expect(interaction).toHaveBeenCalledWith(9, 'follow', true);
  });
});

describe('story viewer when an administrator changes stories', () => {
  const toasts: ActionToast[] = [];
  const onToast = (event: Event) => toasts.push((event as CustomEvent<ActionToast>).detail);

  beforeEach(() => {
    resetAppState();
    toasts.length = 0;
    window.addEventListener('luvzy:toast', onToast);
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Home Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Home Member', role: 'boy' });
  });
  afterEach(() => { window.removeEventListener('luvzy:toast', onToast); cleanup(); vi.restoreAllMocks(); });

  it('moves on to the next story and says so when the story being watched is hidden', async () => {
    const first = story(201, 9, 'Asha', 30);
    const second = story(202, 9, 'Asha', 10);
    const feed = stubHome([first, second]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    await waitFor(() => expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(201)));

    feed.mockResolvedValue({ data: [second], next_cursor: null });
    await storiesChanged();

    await waitFor(() => expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(202)));
    expect(screen.getByRole('dialog', { name: "Asha's story" })).toBeInTheDocument();
    expect(toasts).toEqual([expect.objectContaining({ title: 'Story no longer available' })]);
  });

  it('closes the viewer with a notice when every story of that member is gone', async () => {
    const feed = stubHome([story(203, 9, 'Asha', 5)]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    await screen.findByRole('dialog', { name: "Asha's story" });

    feed.mockResolvedValue({ data: [], next_cursor: null });
    await storiesChanged();

    await waitFor(() => expect(screen.queryByRole('dialog', { name: "Asha's story" })).not.toBeInTheDocument());
    expect(toasts).toEqual([expect.objectContaining({ title: 'Story no longer available' })]);
  });

  it('keeps watching the next member when the member the viewer was opened on loses their stories', async () => {
    const asha = story(205, 9, 'Asha', 1);
    const diya = story(302, 11, 'Diya', 30);
    const feed = stubHome([asha, diya]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    await waitFor(() => expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(205)));
    await user.click(screen.getAllByRole('button', { name: 'Next story' })[0]);
    await waitFor(() => expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(302)));

    // An administrator hides Asha's only story while Diya's is on screen.
    feed.mockResolvedValue({ data: [diya], next_cursor: null });
    await storiesChanged();
    await waitFor(() => expect(feed).toHaveBeenCalledTimes(2));

    expect(screen.getByRole('dialog', { name: "Diya's story" })).toBeInTheDocument();
    expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(302));
    expect(toasts).toEqual([]);
  });

  it('asks before deleting a comment and keeps it when the member cancels', async () => {
    stubHome([{ ...story(207, 9, 'Asha', 5), comment_count: 2 }]);
    const mine = { id: 71, parent_id: null, body: 'Lovely view', created_at: new Date().toISOString(), can_delete: true, reply_count: 1, author: { id: 7, name: 'Home Member' } };
    vi.spyOn(customerApi, 'homeStoryComments').mockResolvedValue({ data: { data: [mine], current_page: 1, last_page: 1 } } as Awaited<ReturnType<typeof customerApi.homeStoryComments>>);
    const remove = vi.spyOn(customerApi, 'deleteHomeStoryComment').mockResolvedValue({ message: 'Deleted.' });
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    // Stories play on their own: there is no pause or play button.
    expect(screen.queryByRole('button', { name: 'Pause story' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resume story' })).not.toBeInTheDocument();
    const rail = await screen.findByRole('complementary', { name: 'Story options' });
    await user.click(within(rail).getByRole('button', { name: /^Open \d+ comments$/ }));
    expect(await screen.findByText('Lovely view')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete your comment' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this comment?' });
    expect(confirm).toHaveTextContent('Your comment and its 1 reply will be removed.');
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByText('Lovely view')).toBeInTheDocument();
    // Escape closes only the confirmation, not the story.
    await user.click(screen.getByRole('button', { name: 'Delete your comment' }));
    await screen.findByRole('alertdialog', { name: 'Delete this comment?' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: "Asha's story" })).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete your comment' }));
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Delete this comment?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(207, 71));
    await waitFor(() => expect(screen.queryByText('Lovely view')).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: "Asha's story" })).toBeInTheDocument();
  });

  it('hides the like and comment buttons as soon as an administrator turns reactions and comments off', async () => {
    stubHome([story(206, 9, 'Asha', 5)]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    const rail = await screen.findByRole('complementary', { name: 'Story options' });
    expect(within(rail).getByRole('button', { name: /^Like; / })).toBeInTheDocument();
    vi.spyOn(customerApi, 'homeStoryComments').mockResolvedValue({ data: { data: [], current_page: 1, last_page: 1 } } as Awaited<ReturnType<typeof customerApi.homeStoryComments>>);
    await user.click(within(rail).getByRole('button', { name: /^Open \d+ comments$/ }));
    expect(await screen.findByRole('region', { name: 'Story comments' })).toBeInTheDocument();

    vi.mocked(customerApi.homeStorySettings).mockResolvedValue({ ...settings, comments_enabled: false, reactions_enabled: false });
    await storiesChanged();

    await waitFor(() => expect(screen.queryByRole('button', { name: /^Like; / })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Open \d+ comments$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add comment…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Story comments' })).not.toBeInTheDocument();
    // The story itself stays open; only the switched-off options disappear.
    expect(screen.getByRole('dialog', { name: "Asha's story" })).toBeInTheDocument();

    vi.mocked(customerApi.homeStorySettings).mockResolvedValue(settings);
    await storiesChanged();
    expect(await screen.findByRole('button', { name: /^Like; / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add comment…' })).toBeInTheDocument();
  });

  it('keeps showing the same story, without a notice, when other stories change around it', async () => {
    const watched = story(204, 9, 'Asha', 20);
    const feed = stubHome([watched]);
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: "Watch Asha's stories" }));
    await waitFor(() => expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(204)));

    // Another member's newer story now sorts before Asha's group.
    feed.mockResolvedValue({ data: [story(301, 11, 'Diya', 1), watched], next_cursor: null });
    await storiesChanged();
    await waitFor(() => expect(feed).toHaveBeenCalledTimes(2));

    expect(document.querySelector('.nc-story-media')).toHaveAttribute('src', storyMedia(204));
    expect(screen.getByRole('dialog', { name: "Asha's story" })).toBeInTheDocument();
    expect(toasts).toEqual([]);
  });
});
