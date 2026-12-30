import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type ChatConversation } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const emptyPage = { data: [], has_more: false, next_before_id: null, next_after_id: null };

function setupChat(conversation: ChatConversation) {
  signInWithStubs({ role: 'boy', balance: conversation.messaging.wallet_balance });
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue(emptyPage);
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
}

describe('chat pay-on-completion states', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('says the pack is charged when its last message is sent and shows no recharge note when affordable', async () => {
    setupChat(chatConversation({ remaining: 40, package: { messages: 20, coins: 10 }, next_charge_coins: 10, messages_until_charge: 19, can_afford_next_charge: true, spending_paused: false }));
    renderApp('/chats/3');
    // The thread first renders inert placeholders (which also carry an allowance line); wait for the real composer.
    expect(await screen.findByRole('textbox', { name: 'Type a message' })).toBeEnabled();
    expect(screen.getByText(/10 coins per 20 messages, charged when the last one is sent/)).toBeInTheDocument();
    expect(screen.queryByTestId('chat-charge-note')).not.toBeInTheDocument();
  });

  it('asks for coins while earlier messages of the pack stay open', async () => {
    setupChat(chatConversation({ remaining: 9, wallet_balance: 100, next_charge_coins: 150, messages_until_charge: 9, can_afford_next_charge: false, spending_paused: false }));
    renderApp('/chats/3');
    const note = await screen.findByTestId('chat-charge-note');
    expect(note).toHaveTextContent('Add coins to keep chatting');
    expect(note).toHaveTextContent('You can send 9 more messages. Your pack is charged 150 coins when its last message is sent, and you have 100.');
    expect(screen.getByText('Get More Coins')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Type a message' })).toBeEnabled();
  });

  it('closes the composer with a recharge prompt when only the charging message is left and unaffordable', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: true, wallet_balance: 100, next_charge_coins: 150, messages_until_charge: 0, can_afford_next_charge: false, spending_paused: false }));
    renderApp('/chats/3');
    expect(await screen.findByText('Your next message completes your pack and charges 150 coins. You have 100. Add coins to send it.')).toBeInTheDocument();
    expect(screen.getByText('Not enough coins to send your next message.')).toBeInTheDocument();
    expect(screen.queryByText(/Messaging this host is unavailable/)).not.toBeInTheDocument();
    expect(screen.queryByText('This host does not have an active message package available.')).not.toBeInTheDocument();
    expect(screen.getByText('Get More Coins')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Type a message' })).toBeDisabled();
  });

  it('shows the paused note and no Add coins prompt while spending is paused', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: true, next_charge_coins: 150, messages_until_charge: 0, can_afford_next_charge: false, spending_paused: true }));
    renderApp('/chats/3');
    expect((await screen.findAllByText(/Coin spending is paused on your account/)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Get More Coins')).not.toBeInTheDocument();
    expect(screen.queryByText(/Add coins to send it/)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Type a message' })).toBeDisabled();
  });

  it('an older API without the new fields behaves as before', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: true }));
    renderApp('/chats/3');
    expect(await screen.findByText('Messaging this host is unavailable right now.')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-charge-note')).not.toBeInTheDocument();
  });
  it('shows the live wallet balance, grouped, in the pack offer and its confirmation', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: true, wallet_balance: 100, extension: { messages: 20, coins: 50, plan_name: 'Plan', wallet_balance: 100 } }));
    // The wallet changed since the conversation was loaded: the live balance wins over the snapshot.
    const wallet = vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 1200, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } } as Awaited<ReturnType<typeof customerApi.wallet>>);
    const user = userEvent.setup();
    renderApp('/chats/3');
    await user.click(await screen.findByRole('button', { name: /get 20 messages/i }));
    expect(await screen.findByText('Balance after purchase: 1,150 coins')).toBeInTheDocument();
    await waitFor(() => expect(wallet).toHaveBeenCalled());
  });

  it('closes the pack confirmation when the refreshed balance no longer covers the pack', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: true, wallet_balance: 100, extension: { messages: 20, coins: 50, plan_name: 'Plan', wallet_balance: 100 } }));
    const walletReply = (balance: number) => ({ data: { balance, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } } as Awaited<ReturnType<typeof customerApi.wallet>>);
    let live = 100;
    const wallet = vi.spyOn(customerApi, 'wallet').mockImplementation(async () => walletReply(live));
    const user = userEvent.setup();
    renderApp('/chats/3');
    const getPack = await screen.findByRole('button', { name: /get 20 messages/i });
    live = 10;
    await user.click(getPack);
    await waitFor(() => expect(wallet).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(/Balance after purchase/)).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /confirm purchase/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Get More Coins' })).toHaveAttribute('href', '/wallet');
    expect(screen.queryByRole('button', { name: /get 20 messages/i })).not.toBeInTheDocument();
  });
});
