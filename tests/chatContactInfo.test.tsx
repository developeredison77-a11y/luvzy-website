import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type ChatConversation, type ChatMessageRecord } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const incoming = (id: number): ChatMessageRecord => ({ id, sender_id: 3, body: `Incoming ${id}`, mine: false, read_at: null, delivered_at: null, created_at: new Date().toISOString() });
const outgoing = (id: number): ChatMessageRecord => ({ id, sender_id: 7, body: `Outgoing ${id}`, mine: true, read_at: null, delivered_at: null, created_at: new Date().toISOString() });
const page = (data: ChatMessageRecord[]) => ({ data, has_more: false, next_before_id: null, next_after_id: null });

/** Serves one conversation (kept in `state.conversation` so block calls can change it) and the given messages. */
function setup(participant: Partial<ChatConversation['participant']> = {}, messaging: Partial<ChatConversation['messaging']> = {}, messages: ChatMessageRecord[] = [incoming(1), outgoing(2), incoming(3)]) {
  signInWithStubs({ role: 'boy' });
  const base = chatConversation(messaging);
  const state = { conversation: { ...base, participant: { ...base.participant, ...participant } } as ChatConversation };
  vi.spyOn(customerApi, 'chatConversations').mockImplementation(async () => ({ data: [state.conversation], current_page: 1, last_page: 1, total: 1 }));
  vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => ({ data: state.conversation }));
  vi.spyOn(customerApi, 'chatMessages').mockImplementation(async (_id, options) => options?.after_id !== undefined ? page([]) : page(messages));
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  vi.spyOn(customerApi, 'markChatRead').mockResolvedValue({ read_count: 0 });
  return state;
}

const openPanel = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Contact info for Chat Partner' }));
  return screen.findByRole('dialog', { name: 'Contact info' });
};

describe('chat Contact info panel', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('opens from the header, shows presence and a profile link, and closes on Escape', async () => {
    setup({ online: true });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    expect(within(panel).getByText('Online')).toBeInTheDocument();
    expect(within(panel).getByText('Chat Partner, 25')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /View profile/ })).toHaveAttribute('href', '/u/3');
    expect(within(panel).getByRole('button', { name: 'Report Chat Partner' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Block Chat Partner' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows a last seen time when offline', async () => {
    const seen = new Date();
    seen.setHours(5, 39, 0, 0);
    setup({ online: false, last_seen_at: seen.toISOString() });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    expect(within(panel).getByText(/^last seen today at 5:39\s?am$/i)).toBeInTheDocument();
    expect(within(panel).queryByText('Online')).not.toBeInTheDocument();
  });

  it('shows no presence line when the member is offline with no known last seen', async () => {
    setup({ online: false, last_seen_at: null });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    expect(within(panel).queryByText(/last seen/i)).not.toBeInTheDocument();
    expect(within(panel).queryByText('Online')).not.toBeInTheDocument();
  });

  it('shows the year for a last seen date in an earlier year', async () => {
    setup({ online: false, last_seen_at: '2020-11-12T09:15:00' });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    expect(within(panel).getByText(/^last seen 12 Nov 2020 at 9:15\s?am$/i)).toBeInTheDocument();
  });

  it('reports without messages and sends no conversation_id', async () => {
    setup();
    const report = vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 1, status: 'open', created_at: '' }, duplicate: false, blocked: false });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Report Chat Partner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report Chat Partner' });
    await user.click(within(dialog).getByRole('radio', { name: /spam/i }));
    await user.click(within(dialog).getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(report).toHaveBeenCalledWith({ user_id: 3, category: 'spam' }));
  });

  it('reports with a reason and two selected messages, listing only the other member\'s messages', async () => {
    setup();
    const report = vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 1, status: 'open', created_at: '' }, duplicate: false, blocked: false });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Report Chat Partner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report Chat Partner' });
    expect(within(dialog).queryByText('Outgoing 2')).not.toBeInTheDocument();
    // Newest first.
    const boxes = within(dialog).getAllByRole('checkbox', { name: /Incoming/ });
    expect(boxes.map((box) => box.closest('label')?.textContent)).toEqual([expect.stringContaining('Incoming 3'), expect.stringContaining('Incoming 1')]);
    const submit = within(dialog).getByRole('button', { name: 'Submit report' });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: /harassment/i }));
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument();
    await user.click(submit);
    await waitFor(() => expect(report).toHaveBeenCalledWith({ user_id: 3, category: 'harassment', conversation_id: 44, message_ids: [3, 1] }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Report Chat Partner' })).not.toBeInTheDocument());
  });

  it('does not let a 21st message be selected', async () => {
    setup({}, {}, Array.from({ length: 25 }, (_, index) => incoming(index + 1)));
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Report Chat Partner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report Chat Partner' });
    const boxes = within(dialog).getAllByRole('checkbox', { name: /Incoming/ });
    expect(boxes).toHaveLength(25);
    for (const box of boxes.slice(0, 20)) await user.click(box);
    expect(within(dialog).getByText(/^20 selected/)).toBeInTheDocument();
    expect(boxes[20]).toBeDisabled();
    await user.click(boxes[20]);
    expect(within(dialog).getByText(/^20 selected/)).toBeInTheDocument();
  });

  it('blocks messages, swaps the composer for a bar, and unblocks', async () => {
    const state = setup();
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
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Block Chat Partner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Block Chat Partner' });
    expect(within(dialog).getByRole('radio', { name: /Block messages only/ })).not.toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: /Block messages only/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block messages' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(44, 'chat'));
    expect(await screen.findByText('You blocked messages from Chat Partner.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /type a message/i })).not.toBeInTheDocument();
    // The panel now offers to unblock instead.
    expect(within(screen.getByRole('dialog', { name: 'Contact info' })).getByRole('button', { name: 'Unblock messages from Chat Partner' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(unblock).toHaveBeenCalledWith(44));
    expect(await screen.findByRole('textbox', { name: /type a message/i })).toBeInTheDocument();
    expect(screen.queryByText(/You blocked messages/)).not.toBeInTheDocument();
  });

  it('leaves the chat when blocking everywhere', async () => {
    setup();
    const block = vi.spyOn(customerApi, 'blockChatConversation').mockResolvedValue({ blocked: 'all' });
    const user = userEvent.setup();
    renderApp('/chats/3');
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Block Chat Partner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Block Chat Partner' });
    await user.click(within(dialog).getByRole('radio', { name: /Block on LUVZY/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Block on LUVZY' }));
    await waitFor(() => expect(block).toHaveBeenCalledWith(44, 'all'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Contact info for Chat Partner' })).not.toBeInTheDocument();
    expect(await screen.findByText('Your next conversation starts with a connection.')).toBeInTheDocument();
  });

  it('shows a bar and no composer when the other member blocked messages', async () => {
    setup({}, { can_send: false, blocked: 'by_them' });
    renderApp('/chats/3');
    expect(await screen.findByText("You can't send messages in this chat.")).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /type a message/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unblock' })).not.toBeInTheDocument();
  });

  it('hides the allowance, limit panel and package purchase while messages are blocked', async () => {
    const extension = { messages: 20, coins: 50, plan_name: 'Plan', wallet_balance: 500 };
    setup({}, { limit_reached: true, remaining: 0, extension, can_send: false, blocked: 'by_me', block_scope: 'chat' });
    renderApp('/chats/3');
    expect(await screen.findByText('You blocked messages from Chat Partner.')).toBeInTheDocument();
    expect(document.querySelector('.nc-chat-allowance')).toBeNull();
    expect(document.querySelector('.nc-chat-limit-panel')).toBeNull();
    expect(screen.queryByRole('button', { name: /get 20 messages/i })).not.toBeInTheDocument();
  });

  it('leaves the chat when unblocking answers that the member is blocked everywhere', async () => {
    setup({}, { can_send: false, blocked: 'by_me', block_scope: 'chat' });
    const unblock = vi.spyOn(customerApi, 'unblockChatConversation').mockResolvedValue({ blocked: 'all' });
    const user = userEvent.setup();
    renderApp('/chats/3');
    await user.click(await screen.findByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(unblock).toHaveBeenCalledWith(44));
    expect(await screen.findByText('Your next conversation starts with a connection.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Contact info for Chat Partner' })).not.toBeInTheDocument();
  });
});
