import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLegalDocumentCache } from '../src/app/useLegalDocument';
import { useDemoStore } from '../src/stores/demoStore';
import { ACCOUNT_INACTIVE_MESSAGE, ApiRequestError, SESSION_ENDED_EVENT, isAccountClosing, customerApi, type BlockedProfile, type Customer, type HomeProfile, type HomeSnapshot } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';
import { legalBody, miniFaq, stubLegalApi } from './legalDocs';

const customer = (overrides: Partial<Customer> = {}): Customer => ({
  id: 7, name: 'Safety Member', email: null, profile_type: 'boy', date_of_birth: '2000-01-01', city: 'Mysuru', notifications_enabled: false, ...overrides,
});

const storedProfile = (overrides: Partial<HomeProfile> = {}): HomeProfile => ({
  id: 7, name: 'Safety Member', age: 26, city: 'Mysuru', bio: 'Stored bio', work: 'Stored occupation', interests: ['Music', 'Travel'],
  photo: null, role: 'boy', online: true, verified: true, ...overrides,
});

const snapshot = (profile: HomeProfile): HomeSnapshot => ({
  profile, profile_complete: true, people: [], liked_ids: [], interests_sent: [], interested_people: [], following_ids: [], stories: [],
  posts: [], wallet_coins: 0, people_count: 0, online_count: 0, interest_count: 0,
});

const blockedPage = (data: BlockedProfile[], extra: Partial<{ current_page: number; last_page: number }> = {}) => ({
  data, meta: { current_page: 1, last_page: 1, per_page: 20, total: data.length, ...extra },
});
const asha: BlockedProfile = { id: 42, name: 'Asha', age: 27, photo: null, blocked_at: '2026-11-19T06:30:00.000000Z' };
const mira: BlockedProfile = { id: 43, name: 'Mira', age: null, photo: null, blocked_at: '2026-11-19T06:20:00.000000Z' };
const filler = (count: number, from = 100): BlockedProfile[] => Array.from({ length: count }, (_, index) => ({ id: from + index, name: `Member ${from + index}`, age: 30, photo: null, blocked_at: '2026-11-18T06:00:00.000000Z' }));
/** A server-side blocked list that pages like the API (newest first, 20 per page) and drops unblocked members. */
function serverBlockedList(members: BlockedProfile[]) {
  let rows = [...members];
  const list = vi.spyOn(customerApi, 'blockedProfiles').mockImplementation(async (page = 1, perPage = 20) => ({
    data: rows.slice((page - 1) * perPage, page * perPage),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(rows.length / perPage)), per_page: perPage, total: rows.length },
  }));
  const unblock = vi.spyOn(customerApi, 'unblockProfile').mockImplementation(async (id: number) => { rows = rows.filter((row) => row.id !== id); return { active: false }; });
  return { list, unblock };
}

function stubProfilePages(profile = storedProfile(), user = customer()) {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user });
  vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot(profile));
  vi.spyOn(customerApi, 'favorites').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
}

describe('member profile, safety and account closure', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  describe('Edit profile', () => {
    it('loads the stored profile, keeps fields the form does not show, and saves through PATCH /home/profile', async () => {
      signInWithStubs();
      stubProfilePages();
      const save = vi.spyOn(customerApi, 'updateHomeProfile').mockResolvedValue({ message: 'Profile updated.' });
      const user = userEvent.setup();
      renderApp('/edit');

      await waitFor(() => expect(screen.getByLabelText(/date of birth/i)).toHaveValue('2000-01-01'));
      expect(screen.getByLabelText('City')).toHaveValue('Mysuru');
      expect(screen.getByLabelText(/short introduction/i)).toHaveValue('Stored bio');
      expect(screen.getByLabelText(/full name/i)).toHaveAttribute('readonly');
      expect(screen.getByLabelText(/profile type/i)).toBeDisabled();
      expect(screen.queryByText(/saved in this browser only/i)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Music' })).toHaveAttribute('aria-pressed', 'true');

      await user.clear(screen.getByLabelText('City'));
      await user.type(screen.getByLabelText('City'), 'Pune');
      await user.click(screen.getByRole('button', { name: 'Books' }));
      await user.click(screen.getByRole('button', { name: 'Save profile' }));

      await waitFor(() => expect(save).toHaveBeenCalledOnce());
      expect(save).toHaveBeenCalledWith({ date_of_birth: '2000-01-01', city: 'Pune', bio: 'Stored bio', occupation: 'Stored occupation', interests: ['Music', 'Travel', 'Books'] });
      expect(await screen.findByRole('heading', { name: 'My profile' })).toBeInTheDocument();
      expect(useDemoStore.getState().profile.city).toBe('Pune');
    });

    it('shows 422 field errors next to the fields and stays on the page', async () => {
      signInWithStubs();
      stubProfilePages();
      vi.spyOn(customerApi, 'updateHomeProfile').mockRejectedValue(new ApiRequestError('The given data was invalid.', {
        city: ['The city field must be at least 2 characters.'], date_of_birth: ['You must be at least 18 years old.'], bio: ['The bio field must not be greater than 500 characters.'],
      }, 422));
      const user = userEvent.setup();
      renderApp('/edit');

      await user.click(await screen.findByRole('button', { name: 'Save profile' }));
      expect(await screen.findByText('The city field must be at least 2 characters.')).toBeInTheDocument();
      expect(screen.getByText('You must be at least 18 years old.')).toBeInTheDocument();
      expect(screen.getByText(/bio field must not be greater/i)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Edit profile' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled();
    });

    it('requires two interests before saving and offers a retry when the profile cannot be loaded', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer() });
      const home = vi.spyOn(customerApi, 'home').mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}, 503)).mockResolvedValue(snapshot(storedProfile({ interests: ['Music'] })));
      const save = vi.spyOn(customerApi, 'updateHomeProfile');
      const user = userEvent.setup();
      renderApp('/edit');

      expect(await screen.findByText('Server unavailable.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await user.click(await screen.findByRole('button', { name: 'Save profile' }));
      expect(await screen.findByText('Select at least two interests.')).toBeInTheDocument();
      expect(home).toHaveBeenCalledTimes(2);
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('Safety center', () => {
    it('lists blocked members from the API and unblocks one', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([asha, mira]));
      const unblock = vi.spyOn(customerApi, 'unblockProfile').mockResolvedValue({ active: false });
      const user = userEvent.setup();
      renderApp('/safety');

      expect(await screen.findByText('Asha')).toBeInTheDocument();
      expect(screen.getByText('Mira')).toBeInTheDocument();
      expect(screen.queryByText(/blocked demo profiles|local report history|prototype/i)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Unblock Asha' }));
      await waitFor(() => expect(unblock).toHaveBeenCalledWith(42));
      await waitFor(() => expect(screen.queryByText('Asha')).not.toBeInTheDocument());
      expect(screen.getByText('Mira')).toBeInTheDocument();
      expect(screen.getByText('Asha is unblocked')).toBeInTheDocument();
      expect(screen.getByText('You can see each other on LUVZY again.')).toBeInTheDocument();
    });

    it('keeps the member listed and explains when unblocking fails, then shows the empty state', async () => {
      signInWithStubs();
      const list = vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([asha]));
      vi.spyOn(customerApi, 'unblockProfile').mockRejectedValueOnce(new ApiRequestError('Too many requests.', {}, 429)).mockResolvedValue({ active: false });
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: 'Unblock Asha' }));
      expect(await screen.findByText('Too many requests.')).toBeInTheDocument();
      expect(screen.getByText('Asha')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Unblock Asha' }));
      expect(await screen.findByText('No profiles blocked yet')).toBeInTheDocument();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it('loads further pages and retries after a load failure', async () => {
      signInWithStubs();
      const list = vi.spyOn(customerApi, 'blockedProfiles')
        .mockRejectedValueOnce(new ApiRequestError('Server unavailable.', {}, 503))
        .mockResolvedValueOnce({ data: [asha, ...filler(19)], meta: { current_page: 1, last_page: 2, per_page: 20, total: 21 } })
        .mockResolvedValueOnce({ data: [mira], meta: { current_page: 2, last_page: 2, per_page: 20, total: 21 } });
      const user = userEvent.setup();
      renderApp('/safety');

      expect(await screen.findByText(/server unavailable/i)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Asha')).toBeInTheDocument();
      // The page shows the first few; everyone else is in "Manage blocked users".
      await user.click(screen.getByRole('button', { name: /manage blocked users/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Blocked users' });
      await user.click(within(dialog).getByRole('button', { name: 'Show more' }));
      expect(await within(dialog).findByText('Mira')).toBeInTheDocument();
      expect(list).toHaveBeenLastCalledWith(2, 20);
      expect(within(dialog).queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
    });

    it('previews three blocked members, manages the rest in a dialog and shows an initial when a photo cannot load', async () => {
      signInWithStubs();
      const members = ['Asha', 'Mira', 'Nila', 'Riya', 'Sana'].map((name, index): BlockedProfile => ({ id: 50 + index, name, age: 25, photo: index === 0 ? '/blocked/photo.jpg' : null, blocked_at: '2026-11-19T06:30:00.000000Z' }));
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage(members));
      const unblock = vi.spyOn(customerApi, 'unblockProfile').mockResolvedValue({ active: false });
      const user = userEvent.setup();
      renderApp('/safety');

      const panel = await screen.findByRole('region', { name: 'Blocked profiles' });
      expect(await within(panel).findAllByRole('button', { name: /^Unblock / })).toHaveLength(3);
      expect(within(panel).getByText('+2 more blocked profiles')).toBeInTheDocument();
      const avatar = panel.querySelector('.safety-avatar img');
      expect(avatar).not.toBeNull();
      avatar!.dispatchEvent(new Event('error'));
      await waitFor(() => expect(panel.querySelector('.safety-avatar img')).toBeNull());
      expect(within(panel).getByText('A')).toBeInTheDocument();

      await user.click(within(panel).getByRole('button', { name: /manage blocked users/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Blocked users' });
      expect(within(dialog).getAllByRole('button', { name: /^Unblock / })).toHaveLength(5);
      await user.click(within(dialog).getByRole('button', { name: 'Unblock Sana' }));
      await waitFor(() => expect(unblock).toHaveBeenCalledWith(54));
      await waitFor(() => expect(within(dialog).queryByText('Sana')).not.toBeInTheDocument());
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Blocked users' })).not.toBeInTheDocument();
      expect(within(panel).getByText('+1 more blocked profile')).toBeInTheDocument();
    });

    it('does not skip a member when Show more follows an unblock', async () => {
      signInWithStubs();
      serverBlockedList(filler(21));
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: /manage blocked users/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Blocked users' });
      await user.click(within(dialog).getByRole('button', { name: 'Unblock Member 100' }));
      await waitFor(() => expect(within(dialog).queryByText('Member 100')).not.toBeInTheDocument());
      await user.click(within(dialog).getByRole('button', { name: 'Show more' }));
      expect(await within(dialog).findByText('Member 120')).toBeInTheDocument();
      expect(within(dialog).getAllByRole('button', { name: /^Unblock / })).toHaveLength(20);
      expect(within(dialog).queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
    });

    it('loads the remaining members instead of saying nobody is blocked when every loaded one is unblocked', async () => {
      signInWithStubs();
      serverBlockedList(filler(22));
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: /manage blocked users/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Blocked users' });
      for (let index = 100; index < 120; index += 1) {
        await user.click(await within(dialog).findByRole('button', { name: `Unblock Member ${index}` }));
        await waitFor(() => expect(within(dialog).queryByText(`Member ${index}`)).not.toBeInTheDocument());
      }
      expect(await within(dialog).findByText('Member 121')).toBeInTheDocument();
      expect(within(dialog).getByText('Member 120')).toBeInTheDocument();
      expect(within(dialog).queryByText('No one is blocked')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(dialog);
    }, 20_000);

    it('explains how to block someone when nobody is blocked', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      const user = userEvent.setup();
      renderApp('/safety');

      expect(await screen.findByText('No profiles blocked yet')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /manage blocked users/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Blocked users' });
      expect(within(dialog).getByText('No one is blocked')).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: /explore profiles/i })).toHaveAttribute('href', '/explore');
    });

    it('links the safety tiles and quick help to the right places', async () => {
      signInWithStubs();
      const scrollIntoView = vi.fn();
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      const user = userEvent.setup();
      renderApp('/safety');

      expect(await screen.findByRole('heading', { level: 1, name: 'Safety center' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /consent before calling/i })).toHaveAttribute('href', '/help?topic=video');
      expect(screen.getByRole('link', { name: /keep sensitive details private/i })).toHaveAttribute('href', '/community-guidelines');
      const help = screen.getByRole('navigation', { name: 'Safety help' });
      expect(within(help).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/help', '/community-guidelines', '/contact-us']);
      await user.click(screen.getByRole('button', { name: /connect on your terms/i }));
      expect(document.activeElement?.id).toBe('blocked-profiles');
      await user.click(screen.getByRole('button', { name: /report inappropriate behaviour/i }));
      expect(document.activeElement?.id).toBe('reporting');
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    });

    it('opens Help & FAQ on the topic a Safety center tile links to', async () => {
      const scrollIntoView = vi.fn();
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
      clearLegalDocumentCache();
      stubLegalApi({ faq: () => legalBody('faq', miniFaq) });
      renderApp('/help?topic=video');
      expect(await screen.findByRole('button', { name: /video calls/i, pressed: true })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /all questions/i, pressed: false })).toBeInTheDocument();
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
      cleanup();
      renderApp('/help?topic=nonsense');
      expect(await screen.findByRole('button', { name: /all questions/i, pressed: true })).toBeInTheDocument();
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    });

    it('reports a member picked from the chat list with the chat as context', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      const participant = (id: number, name: string) => ({ id, name, role: 'girl' as const, age: 24, photo: null, audio_call_enabled: true, video_call_enabled: true, audio_coins_per_minute: 0, video_coins_per_minute: 0 });
      vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [
        { id: 1, participant: participant(81, 'Kavya'), latest_message: null, unread_count: 0, updated_at: '2026-11-20T10:00:00.000000Z', read_through_id: null, read_through_at: null, messaging: {} as never },
        { id: 2, participant: participant(82, 'Diya'), latest_message: null, unread_count: 0, updated_at: '2026-11-19T10:00:00.000000Z', read_through_id: null, read_through_at: null, messaging: {} as never },
      ], current_page: 1, last_page: 1, total: 2 });
      const calls = vi.spyOn(customerApi, 'calls');
      const report = vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 5, status: 'open', created_at: '2026-11-22T00:00:00Z' }, duplicate: false, blocked: false });
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: /report a chat/i }));
      const picker = await screen.findByRole('dialog', { name: 'Report a chat' });
      await user.click(await within(picker).findByRole('button', { name: /report diya/i }));
      expect(calls).not.toHaveBeenCalled();
      const form = await screen.findByRole('dialog', { name: 'Report Diya' });
      expect(within(form).getByText('About your chat with Diya.')).toBeInTheDocument();
      await user.selectOptions(within(form).getByRole('combobox'), 'harassment');
      await user.click(within(form).getByRole('button', { name: 'Submit report' }));
      await waitFor(() => expect(report).toHaveBeenCalledWith({ user_id: 82, category: 'harassment' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('lists each member once for "Report a user", shows calls for "Report a call" and explains story reports', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      const participant = { id: 81, name: 'Kavya', role: 'girl' as const, age: 24, photo: null, audio_call_enabled: true, video_call_enabled: true, audio_coins_per_minute: 0, video_coins_per_minute: 0 };
      vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [{ id: 1, participant, latest_message: null, unread_count: 0, updated_at: null, read_through_id: null, read_through_at: null, messaging: {} as never }], current_page: 1, last_page: 1, total: 1 });
      const peer = (id: number, name: string) => ({ id, name, age: 26, photo: null, role: 'girl' as const });
      const call = (id: number, who: ReturnType<typeof peer>, type: 'audio' | 'video') => ({ id, type, mode: 'direct', status: 'ended', direction: 'outgoing', peer: who, rate_coins_per_minute: 0, is_billable: false, billed_minutes: 0, coins_charged: 0, created_at: '2026-11-21T09:00:00.000000Z', ring_expires_at: null, answered_at: null, ended_at: null, duration_seconds: 0, end_reason: null }) as never;
      vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [call(9, peer(81, 'Kavya'), 'video'), call(10, peer(83, 'Leela'), 'audio')], meta: { current_page: 1, last_page: 1, per_page: 20, total: 2 } });
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: /report a user/i }));
      let picker = await screen.findByRole('dialog', { name: 'Report a user' });
      await within(picker).findByRole('button', { name: /report leela/i });
      expect(within(picker).getAllByRole('button', { name: /^report /i }).map((button) => button.getAttribute('aria-label'))).toEqual(['Report Kavya, Chat', 'Report Leela, Audio call · 21 Nov 2026']);
      await user.click(within(picker).getByRole('button', { name: 'Close' }));

      await user.click(screen.getByRole('button', { name: /report a call/i }));
      picker = await screen.findByRole('dialog', { name: 'Report a call' });
      expect(await within(picker).findByRole('button', { name: 'Report Kavya, Video call · 21 Nov 2026' })).toBeInTheDocument();
      await user.click(within(picker).getByRole('button', { name: 'Report Leela, Audio call · 21 Nov 2026' }));
      expect(await screen.findByText('About your audio call with Leela on 21 Nov 2026.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close report' }));

      await user.click(screen.getByRole('button', { name: /report a story/i }));
      const story = await screen.findByRole('dialog', { name: 'Report a story' });
      expect(within(story).getByText(/choose/i, { selector: 'li' })).toHaveTextContent('Choose Report story and pick a reason.');
      expect(within(story).getByRole('link', { name: /go to stories/i })).toHaveAttribute('href', '/home');
    });

    it('shows a retry when the report list cannot load', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      const chats = vi.spyOn(customerApi, 'chatConversations').mockRejectedValueOnce(new ApiRequestError('Chats are unavailable.', {}, 503)).mockResolvedValue({ data: [], current_page: 1, last_page: 1, total: 0 });
      const user = userEvent.setup();
      renderApp('/safety');

      await user.click(await screen.findByRole('button', { name: /report a chat/i }));
      const picker = await screen.findByRole('dialog', { name: 'Report a chat' });
      expect(await within(picker).findByText(/chats are unavailable/i)).toBeInTheDocument();
      await user.click(within(picker).getByRole('button', { name: 'Try again' }));
      expect(await within(picker).findByText('You don’t have any chats yet.')).toBeInTheDocument();
      expect(chats).toHaveBeenCalledTimes(2);
    });
  });

  describe('Settings', () => {
    it('shows the server blocked count, keeps Visible in Explore honest and has no online status or quiet mode rows', async () => {
      signInWithStubs({ role: 'boy' });
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([asha, mira]));
      const presence = vi.spyOn(customerApi, 'setPresence');
      renderApp('/settings');

      expect(await screen.findByText('2 profiles hidden')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /visible in explore/i })).toBeDisabled();
      expect(screen.queryByRole('button', { name: /quiet mode/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /show online status/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/demo/i)).not.toBeInTheDocument();
      expect(presence).not.toHaveBeenCalled();
    });

    it('lets a girl change her online status from the header switch through PATCH /home/presence and rolls back on failure', async () => {
      signInWithStubs({ role: 'girl' });
      vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blockedPage([]));
      vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot(storedProfile({ role: 'girl', online: false })));
      const presence = vi.spyOn(customerApi, 'setPresence').mockResolvedValueOnce({ online: true }).mockRejectedValueOnce(new ApiRequestError('Presence is unavailable.', {}, 403));
      const user = userEvent.setup();
      renderApp('/settings');

      const toggle = await screen.findByRole('switch');
      await waitFor(() => expect(toggle).toHaveTextContent('Offline'));
      await user.click(toggle);
      // Nothing changes until she confirms.
      expect(presence).not.toHaveBeenCalled();
      await user.click(within(await screen.findByRole('dialog', { name: 'Go online?' })).getByRole('button', { name: 'Go online' }));
      await waitFor(() => expect(presence).toHaveBeenCalledWith(true));
      await waitFor(() => expect(screen.getByRole('switch')).toHaveTextContent('Online'));

      await user.click(screen.getByRole('switch'));
      await user.click(within(await screen.findByRole('dialog', { name: 'Go offline?' })).getByRole('button', { name: 'Go offline' }));
      expect(presence).toHaveBeenLastCalledWith(false);
      expect(await screen.findByText('Presence is unavailable.')).toBeInTheDocument();
      expect(screen.getByRole('switch')).toHaveTextContent('Online');
    });
  });

  describe('Member profile page', () => {
    const detail = { data: storedProfile({ id: 8, name: 'Backend Profile', age: 25, role: 'girl' }), liked: false, interest_sent: false };

    it('serves /profile/:id from the API instead of a fixture profile', async () => {
      signInWithStubs();
      const fetchProfile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
      renderApp('/profile/8');

      expect(await screen.findByRole('heading', { name: 'Backend Profile, 25' })).toBeInTheDocument();
      expect(fetchProfile).toHaveBeenCalledWith('8');
      expect(screen.getByText('Community profile')).toBeInTheDocument();
      expect(screen.queryByText(/fictional|sample person|Ananya/i)).not.toBeInTheDocument();
    });

    it('shows an unavailable state, not a fixture, for a profile the API refuses', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'homeProfile').mockRejectedValue(new ApiRequestError('Not found.', {}, 404));
      renderApp('/profile/1');
      expect(await screen.findByRole('heading', { name: 'Profile unavailable' })).toBeInTheDocument();
      expect(screen.queryByText('Ananya, 26')).not.toBeInTheDocument();
    });

    it('submits a report to POST /safety/reports and confirms it', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
      const report = vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 17, status: 'open', created_at: '2026-11-19T06:30:00.000000Z' }, duplicate: false, blocked: false });
      const user = userEvent.setup();
      renderApp('/home/profile/8');

      await user.click(await screen.findByRole('button', { name: /^report$/i }));
      const dialog = await screen.findByRole('dialog', { name: /report backend profile/i });
      expect(within(dialog).queryByText(/saved in this browser only|no moderator/i)).not.toBeInTheDocument();
      await user.selectOptions(within(dialog).getByLabelText('Reason'), 'harassment');
      await user.type(within(dialog).getByLabelText('Additional details'), '  Repeated unwanted messages  ');
      await user.click(within(dialog).getByRole('button', { name: 'Submit report' }));

      await waitFor(() => expect(report).toHaveBeenCalledWith({ user_id: 8, category: 'harassment', details: 'Repeated unwanted messages' }));
      expect(await screen.findByText('Thank you. Our moderation team will review it.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: /report backend profile/i })).not.toBeInTheDocument();
    });

    it('tells the member when the same report already exists (200 duplicate)', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
      vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 17, status: 'open', created_at: '2026-11-19T06:30:00.000000Z' }, duplicate: true, blocked: false });
      const user = userEvent.setup();
      renderApp('/home/profile/8');

      await user.click(await screen.findByRole('button', { name: /^report$/i }));
      const dialog = await screen.findByRole('dialog', { name: /report backend profile/i });
      await user.selectOptions(within(dialog).getByLabelText('Reason'), 'spam');
      await user.click(within(dialog).getByRole('button', { name: 'Submit report' }));
      expect(await screen.findByText('Your earlier report about Backend Profile is still being reviewed.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: /report backend profile/i })).not.toBeInTheDocument();
    });

    it('keeps the dialog open with the server reason on 422 and on the report rate limit', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
      const report = vi.spyOn(customerApi, 'reportMember')
        .mockRejectedValueOnce(new ApiRequestError('The given data was invalid.', { details: ['The details field must not be greater than 1000 characters.'] }, 422))
        .mockRejectedValueOnce(new ApiRequestError('Too many attempts.', {}, 429));
      const user = userEvent.setup();
      renderApp('/home/profile/8');

      await user.click(await screen.findByRole('button', { name: /^report$/i }));
      const dialog = await screen.findByRole('dialog', { name: /report backend profile/i });
      await user.selectOptions(within(dialog).getByLabelText('Reason'), 'other');
      await user.click(within(dialog).getByRole('button', { name: 'Submit report' }));
      expect(await within(dialog).findByText('The details field must not be greater than 1000 characters.')).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Submit report' }));
      expect(await within(dialog).findByText('Too many attempts.')).toBeInTheDocument();
      expect(report).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('dialog', { name: /report backend profile/i })).toBeInTheDocument();
    });

    it('asks how far to block, then blocks on LUVZY through the safety API and leaves the profile', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
      const block = vi.spyOn(customerApi, 'blockMember').mockResolvedValue({ blocked: 'all', user_id: 8 });
      const user = userEvent.setup();
      renderApp('/home/profile/8');

      await user.click(await screen.findByRole('button', { name: /^block$/i }));
      const dialog = await screen.findByRole('dialog', { name: 'Block Backend Profile' });
      expect(block).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('radio', { name: /Block on LUVZY/ }));
      await user.click(within(dialog).getByRole('button', { name: 'Block on LUVZY' }));
      await waitFor(() => expect(block).toHaveBeenCalledWith(8, 'all'));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.queryByRole('heading', { name: 'Safety center' })).not.toBeInTheDocument();
    });
  });

  describe('Account deletion', () => {
    it('sends a signed-out visitor to sign in and never calls the deletion API', async () => {
      const deletion = vi.spyOn(customerApi, 'deleteAccount');
      renderApp('/delete-account');

      expect(await screen.findByRole('heading', { name: 'Sign in to continue' })).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: /sign in/i }).some((link) => link.getAttribute('href') === '/login')).toBe(true);
      expect(screen.queryByLabelText(/type delete/i)).not.toBeInTheDocument();
      expect(deletion).not.toHaveBeenCalled();
      expect(screen.queryByText(/design preview/i)).not.toBeInTheDocument();
    });

    it('requires the exact confirmation and acknowledgement before sending anything', async () => {
      signInWithStubs();
      const deletion = vi.spyOn(customerApi, 'deleteAccount');
      const user = userEvent.setup();
      renderApp('/delete-account');

      await user.type(await screen.findByLabelText(/type delete to confirm/i), 'delete');
      await user.click(screen.getByRole('checkbox', { name: /i understand my account will be closed/i }));
      await user.click(screen.getByRole('button', { name: /delete my account/i }));
      expect(await screen.findByText('Type DELETE in capital letters to confirm.')).toBeInTheDocument();
      await user.clear(screen.getByLabelText(/type delete to confirm/i));
      await user.type(screen.getByLabelText(/type delete to confirm/i), 'DELETE');
      await user.click(screen.getByRole('checkbox', { name: /i understand my account will be closed/i }));
      await user.click(screen.getByRole('button', { name: /delete my account/i }));
      expect(await screen.findByText('Please confirm that you understand the request before continuing.')).toBeInTheDocument();
      expect(deletion).not.toHaveBeenCalled();
    });

    it('closes the account with the exact confirmation, signs out locally and shows the confirmation', async () => {
      signInWithStubs();
      const deletion = vi.spyOn(customerApi, 'deleteAccount').mockResolvedValue({ message: 'Your account has been closed.', data: { closed_at: '2026-11-19T06:30:00.000000Z' } });
      const logout = vi.spyOn(customerApi, 'logout');
      const user = userEvent.setup();
      renderApp('/delete-account');

      await user.type(await screen.findByLabelText(/type delete to confirm/i), 'DELETE');
      await user.type(screen.getByLabelText(/reason \(optional\)/i), 'No longer needed');
      await user.click(screen.getByRole('checkbox', { name: /i understand my account will be closed/i }));
      await user.click(screen.getByRole('button', { name: /delete my account/i }));

      expect(await screen.findByRole('heading', { name: 'Your account has been closed' })).toBeInTheDocument();
      expect(deletion).toHaveBeenCalledWith('DELETE', 'No longer needed');
      expect(logout).not.toHaveBeenCalled();
      expect(useDemoStore.getState().signedIn).toBe(false);
      expect(useDemoStore.getState().authStatus).toBe('anonymous');
      expect(screen.queryByLabelText(/type delete to confirm/i)).not.toBeInTheDocument();
    });

    it('shows the server reason for a 422 and keeps the member signed in', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'deleteAccount').mockRejectedValue(new ApiRequestError('The given data was invalid.', { account: ['You cannot close your account while a withdrawal is in progress.'] }, 422));
      const user = userEvent.setup();
      renderApp('/delete-account');

      await user.type(await screen.findByLabelText(/type delete to confirm/i), 'DELETE');
      await user.click(screen.getByRole('checkbox', { name: /i understand my account will be closed/i }));
      await user.click(screen.getByRole('button', { name: /delete my account/i }));

      expect(await screen.findByText('You cannot close your account while a withdrawal is in progress.')).toBeInTheDocument();
      expect(useDemoStore.getState().signedIn).toBe(true);
      expect(screen.getByRole('button', { name: /delete my account/i })).toBeEnabled();
    });

    async function submitDeletion(user: ReturnType<typeof userEvent.setup>) {
      await user.type(await screen.findByLabelText(/type delete to confirm/i), 'DELETE');
      await user.click(screen.getByRole('checkbox', { name: /i understand my account will be closed/i }));
      await user.click(screen.getByRole('button', { name: /delete my account/i }));
    }

    it('ignores its own session-ended push while the deletion is in flight and keeps the confirmation', async () => {
      signInWithStubs();
      let finish: (value: { message: string; data: { closed_at: string } }) => void = () => {};
      vi.spyOn(customerApi, 'deleteAccount').mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      const user = userEvent.setup();
      renderApp('/delete-account');
      await submitDeletion(user);
      await waitFor(() => expect(isAccountClosing()).toBe(true));

      window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { message: '', code: 'account_inactive' } }));
      expect(useDemoStore.getState().signedIn).toBe(true);

      finish({ message: 'Your account has been closed.', data: { closed_at: '2026-11-19T06:30:00.000000Z' } });
      expect(await screen.findByRole('heading', { name: 'Your account has been closed' })).toBeInTheDocument();
      expect(useDemoStore.getState().signedIn).toBe(false);
      expect(isAccountClosing()).toBe(false);
    });

    it('signs out on a session-ended event once a failed deletion has cleared the closing flag', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'deleteAccount').mockRejectedValue(new ApiRequestError('The given data was invalid.', { account: ['You cannot close your account while a withdrawal is in progress.'] }, 422));
      const user = userEvent.setup();
      renderApp('/delete-account');
      await submitDeletion(user);
      expect(await screen.findByText('You cannot close your account while a withdrawal is in progress.')).toBeInTheDocument();
      expect(isAccountClosing()).toBe(false);

      window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { message: '', code: 'account_inactive' } }));
      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
    });

    it('a session end pushed during a deletion that then fails still signs out (no toast)', async () => {
      signInWithStubs();
      let fail: (reason: unknown) => void = () => {};
      vi.spyOn(customerApi, 'deleteAccount').mockReturnValue(new Promise((_, reject) => { fail = reject; }));
      const user = userEvent.setup();
      renderApp('/delete-account');
      await submitDeletion(user);
      await waitFor(() => expect(isAccountClosing()).toBe(true));

      // An admin suspended the account while the deletion ran: the push is held, not lost.
      window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { message: '', code: 'account_inactive' } }));
      expect(useDemoStore.getState().signedIn).toBe(true);
      fail(new ApiRequestError('The given data was invalid.', { account: ['You cannot close your account while a withdrawal is in progress.'] }, 422));

      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      expect(screen.queryByText(/session has ended|account is not active/i)).not.toBeInTheDocument();
    });

    it('a deletion answered with 401 signs out and leaves the page (no toast)', async () => {
      signInWithStubs();
      vi.spyOn(customerApi, 'deleteAccount').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
      const user = userEvent.setup();
      renderApp('/delete-account');
      await submitDeletion(user);

      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      expect(isAccountClosing()).toBe(false);
      expect(screen.queryByRole('heading', { name: 'Your account has been closed' })).not.toBeInTheDocument();
      expect(screen.queryByText(/session has ended|account is not active/i)).not.toBeInTheDocument();
    });

    it('is reachable from the profile page instead of the old local-demo reset', async () => {
      signInWithStubs();
      stubProfilePages();
      vi.spyOn(customerApi, 'profileImageReviewStatus').mockResolvedValue({ status: 'approved', reason: null, submitted_at: null, reviewed_at: null, photo: null });
      renderApp('/profile');
      const link = await screen.findByRole('link', { name: /delete account/i });
      expect(link).toHaveAttribute('href', '/delete-account');
      expect(screen.queryByText(/delete local demo account/i)).not.toBeInTheDocument();
    });
  });

  describe('inactive or expired session', () => {
    const stubUnauthorized = (message: string) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ message }) }) as Response));

    it('signs the member out locally without a toast and does not loop', async () => {
      useDemoStore.getState().signIn({ name: 'Closed Member' });
      stubUnauthorized(ACCOUNT_INACTIVE_MESSAGE);
      renderApp('/safety');

      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      expect(useDemoStore.getState().authStatus).toBe('anonymous');
      expect(await screen.findByRole('heading', { name: /sign in to luvzy/i })).toBeInTheDocument();
      // An admin suspended or closed the account: admin changes never toast the member.
      expect(screen.queryByText(ACCOUNT_INACTIVE_MESSAGE)).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const calls = vi.mocked(fetch).mock.calls.length;
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(vi.mocked(fetch).mock.calls.length).toBe(calls);
    });

    it('signs out an ended session without a toast', async () => {
      useDemoStore.getState().signIn({ name: 'Expired Member' });
      stubUnauthorized('Unauthenticated.');
      renderApp('/safety');
      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      expect(screen.queryByText(/session has ended/i)).not.toBeInTheDocument();
    });

    it('does not show a signed-out message to a visitor who was never signed in', async () => {
      stubUnauthorized('Unauthenticated.');
      renderApp('/login');
      await screen.findByRole('heading', { name: /sign in to luvzy/i });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByText(/session has ended|account is not active/i)).not.toBeInTheDocument();
    });
  });

  describe('Home with server data only', () => {
    function stubHome(overrides: { online?: number; unread?: number } = {}) {
      vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: overrides.online ?? 0 });
      vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
      vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
      vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
      vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({ enabled: true, visible: false, pricing: { one_day: 1, three_day: 1, seven_day: 1, custom_per_day: 1 }, minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: '' });
      vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: true, comments_enabled: true, reactions_enabled: true });
      vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
      vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
      vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: overrides.unread ?? 0 });
    }

    it('takes the activity counts from the API, not a fixture or a fixed number', async () => {
      signInWithStubs({ role: 'boy' });
      stubHome({ online: 4, unread: 2 });
      renderApp('/home');
      expect(await screen.findByText('4 Girls Online')).toBeInTheDocument();
      expect(await screen.findByText('2 Unread Chats')).toBeInTheDocument();
      expect(screen.queryByText('3 Unread Chats')).not.toBeInTheDocument();
    });

    it('names boys for a girl account and shows zero unread chats when there are none', async () => {
      signInWithStubs({ role: 'girl' });
      vi.spyOn(customerApi, 'home').mockResolvedValue(snapshot(storedProfile({ role: 'girl' })));
      stubHome({ online: 1 });
      renderApp('/home');
      expect(await screen.findByText('1 Boys Online')).toBeInTheDocument();
      expect(await screen.findByText('0 Unread Chats')).toBeInTheDocument();
    });
  });
});
