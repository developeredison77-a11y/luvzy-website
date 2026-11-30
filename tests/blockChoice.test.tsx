import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type BlockedProfile, type ChatConversation } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const emptyPage = { data: [], has_more: false, next_before_id: null, next_after_id: null };

function setupChat() {
  signInWithStubs({ role: 'boy' });
  const state = { conversation: chatConversation() as ChatConversation };
  vi.spyOn(customerApi, 'chatConversations').mockImplementation(async () => ({ data: [state.conversation], current_page: 1, last_page: 1, total: 1 }));
  vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => ({ data: state.conversation }));
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue(emptyPage);
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  return state;
}

const openChatBlockDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Contact info for Chat Partner' }));
  const panel = await screen.findByRole('dialog', { name: 'Contact info' });
  await user.click(within(panel).getByRole('button', { name: 'Block Chat Partner' }));
  return screen.findByRole('dialog', { name: 'Block Chat Partner' });
};

const profileDetail = {
  data: { id: 8, name: 'Backend Profile', age: 25, city: 'Mysuru', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true },
  liked: false, interest_sent: false,
} as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>;

describe('block choice', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('has no default choice: confirm stays disabled until a card is picked, and its label follows the pick', async () => {
    setupChat();
    const block = vi.spyOn(customerApi, 'blockChatConversation');
    const user = userEvent.setup();
    renderApp('/chats/3');
    const dialog = await openChatBlockDialog(user);
    const messagesOnly = within(dialog).getByRole('radio', { name: /Block messages only/ });
    const everywhere = within(dialog).getByRole('radio', { name: /Block on LUVZY/ });
    expect(messagesOnly).not.toBeChecked();
    expect(everywhere).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Block' })).toBeDisabled();
    await user.click(everywhere);
    expect(within(dialog).getByRole('button', { name: 'Block on LUVZY' })).toBeEnabled();
    await user.click(messagesOnly);
    expect(within(dialog).getByRole('button', { name: 'Block messages' })).toBeEnabled();
    expect(block).not.toHaveBeenCalled();
  });

  it('chat: blocks messages only, tells the member exactly that, and the Unblock bar says so too', async () => {
    const state = setupChat();
    const block = vi.spyOn(customerApi, 'blockChatConversation').mockImplementation(async () => {
      state.conversation = { ...state.conversation, messaging: { ...state.conversation.messaging, can_send: false, blocked: 'by_me', block_scope: 'chat' } };
      return { data: state.conversation };
    });
    const unblock = vi.spyOn(customerApi, 'unblockChatConversation').mockImplementation(async () => {
      state.conversation = { ...state.conversation, messaging: { ...state.conversation.messaging, can_send: true, blocked: null, block_scope: null } };
      return { data: state.conversation };
    });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const dialog = await openChatBlockDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: /Block messages only/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block messages' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(44, 'chat'));
    expect(await screen.findByText('You blocked messages from Chat Partner')).toBeInTheDocument();
    expect(screen.getByText("They can't message you, and you can't message them.")).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(unblock).toHaveBeenCalledWith(44));
    expect(await screen.findByText('You unblocked messages from Chat Partner')).toBeInTheDocument();
    expect(screen.getByText('You can message each other again.')).toBeInTheDocument();
  });

  it('chat: blocks on LUVZY and says so', async () => {
    setupChat();
    const block = vi.spyOn(customerApi, 'blockChatConversation').mockResolvedValue({ blocked: 'all' });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const dialog = await openChatBlockDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: /Block on LUVZY/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block on LUVZY' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(44, 'all'));
    expect(await screen.findByText('Chat Partner is blocked on LUVZY')).toBeInTheDocument();
    expect(screen.getByText(/Unblock anytime in Settings/)).toBeInTheDocument();
  });

  it('profile: a messages-only block stays on the profile and shows the messages toast', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(profileDetail);
    const block = vi.spyOn(customerApi, 'blockMember').mockResolvedValue({ blocked: 'chat', user_id: 8 });
    const user = userEvent.setup();
    renderApp('/home/profile/8');
    await user.click(await screen.findByRole('button', { name: /^block$/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Block Backend Profile' });
    await user.click(within(dialog).getByRole('radio', { name: /Block messages only/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block messages' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(8, 'chat'));
    expect(await screen.findByText('You blocked messages from Backend Profile')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^block$/i })).toBeInTheDocument();
  });

  it('profile: a block on LUVZY goes to /home and shows the LUVZY toast', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(profileDetail);
    const block = vi.spyOn(customerApi, 'blockMember').mockResolvedValue({ blocked: 'all', user_id: 8 });
    const user = userEvent.setup();
    renderApp('/home/profile/8');
    await user.click(await screen.findByRole('button', { name: /^block$/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Block Backend Profile' });
    await user.click(within(dialog).getByRole('radio', { name: /Block on LUVZY/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block on LUVZY' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(8, 'all'));
    expect(await screen.findByText('Backend Profile is blocked on LUVZY')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^report$/i })).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Safety center' })).not.toBeInTheDocument();
  });

  it('blocked list: labels each block and unblocks messages-only rows with scope chat', async () => {
    signInWithStubs();
    const chatBlock: BlockedProfile = { id: 42, name: 'Asha', age: 27, photo: null, blocked_at: '2026-11-19T06:30:00.000000Z', scope: 'chat' };
    const fullBlock: BlockedProfile = { id: 43, name: 'Mira', age: 25, photo: null, blocked_at: '2026-11-19T06:20:00.000000Z', scope: 'all' };
    const noScope: BlockedProfile = { id: 44, name: 'Nila', age: 25, photo: null, blocked_at: '2026-11-19T06:10:00.000000Z' };
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue({ data: [chatBlock, fullBlock, noScope], meta: { current_page: 1, last_page: 1, per_page: 20, total: 3 } });
    const unblock = vi.spyOn(customerApi, 'unblockProfile').mockResolvedValue({ active: false });
    const user = userEvent.setup();
    renderApp('/safety');
    expect(await screen.findByText('Asha')).toBeInTheDocument();
    expect(screen.getAllByText('Messages only')).toHaveLength(1);
    expect(screen.getAllByText('Blocked on LUVZY')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Unblock Asha' }));
    await waitFor(() => expect(unblock).toHaveBeenCalledWith(42, 'chat'));
    expect(await screen.findByText('You unblocked messages from Asha')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Asha')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Unblock Mira' }));
    await waitFor(() => expect(unblock).toHaveBeenLastCalledWith(43));
    expect(await screen.findByText('Mira is unblocked')).toBeInTheDocument();
    expect(screen.getByText('Nila')).toBeInTheDocument();
  });
});
