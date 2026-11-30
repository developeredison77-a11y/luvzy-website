import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type ChatConversation, type ChatMessageRecord } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const message = (id: number, mine: boolean, state: 'sent' | 'delivered' | 'read' = 'sent'): ChatMessageRecord => ({
  id, sender_id: mine ? 7 : 3, body: `Message ${id}`, mine, created_at: new Date().toISOString(),
  delivered_at: state === 'sent' ? null : new Date().toISOString(), read_at: state === 'read' ? new Date().toISOString() : null,
});

describe('chat ticks and unread count', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows one tick for sent, two grey for delivered and two blue for read, and updates them live', async () => {
    signInWithStubs({ role: 'girl' });
    let conversation: ChatConversation = { ...chatConversation(), delivered_through_id: null, read_through_id: null };
    vi.spyOn(customerApi, 'chatConversations').mockImplementation(async () => ({ data: [conversation], current_page: 1, last_page: 1, total: 1 }));
    vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => ({ data: conversation }));
    vi.spyOn(customerApi, 'chatMessages').mockImplementation(async (_id, options) => options?.after_id !== undefined
      ? { data: [], has_more: false, next_before_id: null, next_after_id: null }
      : { data: [message(1, true, 'read'), message(2, true, 'delivered'), message(3, true, 'sent')], has_more: false, next_before_id: null, next_after_id: null });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderApp('/chats/3');

    const thread = await screen.findByText('Message 3');
    const bubble = (text: string) => screen.getByText(text).closest('.nc-chat-message') as HTMLElement;
    expect(within(bubble('Message 1')).getByRole('img', { name: 'Read' })).toHaveClass('is-read');
    expect(within(bubble('Message 2')).getByRole('img', { name: 'Delivered' })).toHaveClass('is-delivered');
    expect(within(thread.closest('.nc-chat-message') as HTMLElement).getByRole('img', { name: 'Sent' })).toHaveClass('is-sent');

    // The other member's app receives message 3, then they read everything: the ticks change without a reload.
    conversation = { ...conversation, delivered_through_id: 3 };
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } })); });
    await waitFor(() => expect(within(bubble('Message 3')).getByRole('img', { name: 'Delivered' })).toBeInTheDocument());
    conversation = { ...conversation, read_through_id: 3, read_through_at: new Date().toISOString() };
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } })); });
    await waitFor(() => expect(within(bubble('Message 3')).getByRole('img', { name: 'Read' })).toBeInTheDocument());
    expect(within(bubble('Message 2')).getByRole('img', { name: 'Read' })).toBeInTheDocument();
  });

  it('shows a girl (unlimited messaging) no allowance line and no call buttons, and links the message photo to the profile', async () => {
    signInWithStubs({ role: 'girl' });
    const girlView: ChatConversation = { ...chatConversation({ unlimited: true, remaining: null, limit_reached: false }), participant: { ...chatConversation().participant, role: 'boy', name: 'Boy Partner' } };
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [girlView], current_page: 1, last_page: 1, total: 1 });
    vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: girlView });
    vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [message(1, false)], has_more: false, next_before_id: null, next_after_id: null });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    const view = renderApp('/chats/3');
    await screen.findByText('Message 1');
    expect(screen.queryByText('No message limit')).not.toBeInTheDocument();
    expect(document.querySelector('.nc-chat-allowance')).toBeNull();
    // Girls receive calls; they never start one from the chat header.
    expect(screen.queryByRole('button', { name: /video call|audio call|call/i })).not.toBeInTheDocument();
    // The photo beside their message opens their profile; the header opens Contact info instead.
    const profileLinks = screen.getAllByRole('link', { name: "View Boy Partner's profile" });
    expect(profileLinks).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Contact info for Boy Partner' })).toBeInTheDocument();
    profileLinks.forEach((link) => expect(link).toHaveAttribute('href', '/u/3'));
    view.unmount();
  });

  it('drops the unread count the moment a chat is opened', async () => {
    signInWithStubs({ role: 'boy' });
    const unreadConversation: ChatConversation = { ...chatConversation(), unread_count: 2, latest_message: message(9, false) };
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [unreadConversation], current_page: 1, last_page: 1, total: 1 });
    vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: unreadConversation });
    // The thread load is slow: the count must not wait for it.
    vi.spyOn(customerApi, 'chatMessages').mockImplementation(() => new Promise(() => undefined));
    let serverUnread = 2;
    vi.spyOn(customerApi, 'chatUnreadCount').mockImplementation(async () => ({ unread_count: serverUnread }));
    const markRead = vi.spyOn(customerApi, 'markChatRead').mockImplementation(async () => { serverUnread = 0; return { read_count: 2 }; });
    const user = userEvent.setup();
    renderApp('/chats');

    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Chats, 2 unread' }).length).toBeGreaterThan(0));
    await user.click(await screen.findByRole('button', { name: /Chat Partner/ }));

    await waitFor(() => expect(screen.queryAllByRole('link', { name: /Chats, \d+ unread/ })).toHaveLength(0));
    expect(markRead).toHaveBeenCalledWith(44, 9);
  });

  it('keeps the sent message and shows no send error when the refresh after a successful send is rate limited', async () => {
    signInWithStubs({ role: 'boy' });
    const conversation = chatConversation();
    let sent = false;
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
    // Loading the thread works; the refresh after the send gets 429 Too Many Attempts.
    const detail = vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => {
      if (sent) throw new ApiRequestError('Too Many Attempts.', {}, 429);
      return { data: conversation };
    });
    vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [], has_more: false, next_before_id: null, next_after_id: null });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    const send = vi.spyOn(customerApi, 'sendChatMessage').mockImplementation(async (_id, body) => {
      sent = true;
      return { data: { id: 91, sender_id: 7, body, mine: true, read_at: null, delivered_at: null, created_at: new Date().toISOString() } };
    });
    const user = userEvent.setup();
    renderApp('/chats/3');

    await user.type(await screen.findByRole('textbox', { name: /type a message/i }), 'Still delivered');
    const callsBefore = detail.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /send message/i }));

    expect(await screen.findByText('Still delivered')).toBeInTheDocument();
    await waitFor(() => expect(detail.mock.calls.length).toBeGreaterThan(callsBefore));
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/too many attempts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/could not be sent/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  const emptyPage = { data: [], has_more: false, next_before_id: null, next_after_id: null };
  const chatEvent = () => act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } })); });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

  it('runs exactly one more thread refresh when chat events arrive while one is in flight', async () => {
    signInWithStubs({ role: 'girl' });
    const conversation: ChatConversation = { ...chatConversation(), delivered_through_id: null, read_through_id: null };
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
    vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    vi.spyOn(customerApi, 'markChatRead').mockResolvedValue({ read_count: 1 });
    let release: (value: typeof emptyPage) => void = () => undefined;
    let hang = false;
    const messages = vi.spyOn(customerApi, 'chatMessages').mockImplementation(async (_id, options) => {
      if (options?.after_id === undefined) return { ...emptyPage, data: [message(1, true, 'read'), message(2, true, 'sent')] };
      if (hang) { hang = false; return new Promise<typeof emptyPage>((resolve) => { release = resolve; }); }
      return { ...emptyPage, data: [message(3, false)] };
    });
    renderApp('/chats/3');
    await screen.findByText('Message 2');
    await settle();
    const refreshes = () => messages.mock.calls.filter(([, options]) => options?.after_id !== undefined).length;
    const before = refreshes();

    hang = true;
    await chatEvent();
    await waitFor(() => expect(refreshes()).toBe(before + 1));
    // Two more events while the first refresh hangs: they must collapse into a single follow-up run.
    await chatEvent();
    await chatEvent();
    expect(refreshes()).toBe(before + 1);
    expect(screen.queryByText('Message 3')).not.toBeInTheDocument();

    await act(async () => { release(emptyPage); });
    expect(await screen.findByText('Message 3')).toBeInTheDocument();
    await settle();
    expect(refreshes()).toBe(before + 2);
  });

  it('runs exactly one more conversation list refresh when chat events arrive while one is in flight', async () => {
    signInWithStubs({ role: 'girl' });
    let conversation: ChatConversation = { ...chatConversation(), delivered_through_id: null, read_through_id: null, unread_count: 0 };
    let release: (value: { data: ChatConversation[]; current_page: number; last_page: number; total: number }) => void = () => undefined;
    let hang = false;
    const list = vi.spyOn(customerApi, 'chatConversations').mockImplementation(async () => {
      if (hang) { hang = false; return new Promise((resolve) => { release = resolve; }); }
      return { data: [conversation], current_page: 1, last_page: 1, total: 1 };
    });
    vi.spyOn(customerApi, 'chatConversation').mockImplementation(async () => ({ data: conversation }));
    vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ ...emptyPage });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderApp('/chats');
    await screen.findByRole('button', { name: /Chat Partner/ });
    await settle();
    const before = list.mock.calls.length;

    hang = true;
    await chatEvent();
    await waitFor(() => expect(list.mock.calls.length).toBe(before + 1));
    conversation = { ...conversation, unread_count: 4, latest_message: message(9, false) };
    await chatEvent();
    await chatEvent();
    expect(list.mock.calls.length).toBe(before + 1);

    await act(async () => { release({ data: [{ ...conversation, unread_count: 0 }], current_page: 1, last_page: 1, total: 1 }); });
    await waitFor(() => expect(list.mock.calls.length).toBe(before + 2));
    await settle();
    expect(list.mock.calls.length).toBe(before + 2);
    await waitFor(() => expect(screen.getAllByText('Message 9').length).toBeGreaterThan(0));
  });
});
