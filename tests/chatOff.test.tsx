import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type ChatConversation, type ExploreProfileRecord, type InboxNotification } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const emptyPage = { data: [], has_more: false, next_before_id: null, next_after_id: null };
const pack = { messages: 20, coins: 100, plan_name: 'Plan', wallet_balance: 500 };

function setupChat(role: 'boy' | 'girl', conversation: ChatConversation) {
  signInWithStubs({ role });
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue(emptyPage);
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
}

describe('chat turned off (read-only)', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('boy sees the "turned off" bar and no composer', async () => {
    setupChat('boy', chatConversation({ can_send: false, chat_off: 'by_them' }));
    renderApp('/chats/3');
    expect(await screen.findByText('Chat is turned off. You can read past messages.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Type a message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument();
    expect(screen.queryByText('Open Settings')).not.toBeInTheDocument();
  });

  it('girl sees the bar with a Settings link and no composer', async () => {
    setupChat('girl', chatConversation({ can_send: false, chat_off: 'by_me' }));
    renderApp('/chats/3');
    const bar = (await screen.findByText('You turned chat off. Turn it on in Settings to send messages.')).closest('.nc-chat-blocked-bar') as HTMLElement;
    expect(within(bar).getByRole('link', { name: 'Open Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('textbox', { name: 'Type a message' })).not.toBeInTheDocument();
  });

  it('shows no allowance strip or buy panel when the limit is reached and chat is off', async () => {
    setupChat('boy', chatConversation({ can_send: false, chat_off: 'by_them', remaining: 0, limit_reached: true, extension: pack, package: null }));
    renderApp('/chats/3');
    await screen.findByText('Chat is turned off. You can read past messages.');
    expect(screen.queryByText('Continue your conversation')).not.toBeInTheDocument();
    expect(screen.queryByText(/Messaging this host is unavailable|Not enough coins/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get 20 messages|Get More Coins/ })).not.toBeInTheDocument();
  });

  it('still shows the composer when chat is on', async () => {
    setupChat('boy', chatConversation({ chat_off: null }));
    renderApp('/chats/3');
    expect(await screen.findByRole('textbox', { name: 'Type a message' })).toBeInTheDocument();
    expect(screen.queryByText('Chat is turned off. You can read past messages.')).not.toBeInTheDocument();
  });

  it('notification for a message from someone I cannot chat with links to "View chat"', async () => {
    signInWithStubs({ role: 'boy' });
    const person: ExploreProfileRecord = {
      id: 9, name: 'Meera Shah', age: 24, city: 'Kochi', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true,
      available_actions: ['video'], video_coins_per_minute: 40, audio_coins_per_minute: 20, host_call_plan: null,
    };
    const item: InboxNotification = { id: 1, title: 'New message', message: 'Hi', type: 'chat.message', category: 'chats', data: {}, person, read_at: null, created_at: new Date().toISOString() };
    const page = { data: [item], meta: { unread_count: 1, current_page: 1, last_page: 1, counts: { all: 1, matches: 0, chats: 1, calls: 0, system: 0 } } };
    vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
    vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
    renderApp('/notifications');
    const link = await screen.findByRole('link', { name: /View chat/ });
    expect(link).toHaveAttribute('href', '/chats/9');
    expect(screen.queryByRole('link', { name: /Reply/ })).not.toBeInTheDocument();
  });

  it('Settings describes chat off as read-only for past chats', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Settings Member', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true, communication: { video_call_enabled: true, audio_call_enabled: true, chat_enabled: false } } });
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total: 0 } });
    renderApp('/settings');
    expect(await screen.findByText('Off: boys cannot message you. Past chats stay readable.')).toBeInTheDocument();
  });
});
