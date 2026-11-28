import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { customerApi, type ChatConversation } from '../src/services/customerApi';
import { chatConversation, resetAppState, signInWithStubs } from './helpers';

const HANDLE = 'chat-partner-k7x9q2mb';

function AddressProbe() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /><AddressProbe /></MemoryRouter>);
}

const address = () => screen.getByTestId('address').textContent;

function stubChat(existing: boolean) {
  const conversation: ChatConversation = { ...chatConversation(), participant: { ...chatConversation().participant, handle: HANDLE } };
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: existing ? [conversation] : [], current_page: 1, last_page: 1, total: existing ? 1 : 0 });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [], has_more: false, next_before_id: null, next_after_id: null });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  return vi.spyOn(customerApi, 'openChatConversation').mockResolvedValue({ data: conversation });
}

describe('readable member addresses', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('opens a chat from its handle address', async () => {
    signInWithStubs({ role: 'boy' });
    const open = stubChat(false);
    renderAt(`/chats/${HANDLE}`);

    expect(await screen.findByRole('textbox', { name: /type a message/i })).toBeInTheDocument();
    expect(open).toHaveBeenCalledWith(HANDLE, true); // quiet: the page shows its own panel, no toast
    expect(address()).toBe(`/chats/${HANDLE}`);
  });

  it('moves an old numeric chat link to the handle address', async () => {
    signInWithStubs({ role: 'boy' });
    const open = stubChat(true);
    renderAt('/chats/3');

    await screen.findByRole('textbox', { name: /type a message/i });
    await waitFor(() => expect(address()).toBe(`/chats/${HANDLE}`));
    // Old links still send the numeric id, which the server accepts.
    for (const [reference] of open.mock.calls) expect(['3', HANDLE]).toContain(reference);
  });

  it('shows why a chat cannot open and does not retry it on every list refresh', async () => {
    signInWithStubs({ role: 'girl' });
    const list = vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], current_page: 1, last_page: 1, total: 0 });
    const open = vi.spyOn(customerApi, 'openChatConversation').mockRejectedValue(new Error('This member is not available for chat right now.'));
    renderAt('/chats/someone-k7x9q2mb');

    expect(await screen.findByText('This member is not available for chat right now.')).toBeInTheDocument();
    const calls = list.mock.calls.length;
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } })); });
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(calls));
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getByText('This member is not available for chat right now.')).toBeInTheDocument();
  });

  it('moves old profile links to /u/{handle} and rejects malformed addresses', async () => {
    signInWithStubs({ role: 'boy' });
    const fetchProfile = vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({
      data: { id: 8, handle: 'meera-nair-abcd2345', name: 'Meera Nair', age: 25, city: 'Kochi', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true },
      liked: false, interest_sent: false,
    });
    const { unmount } = renderAt('/home/profile/8');

    expect(await screen.findByRole('heading', { name: 'Meera Nair, 25' })).toBeInTheDocument();
    await waitFor(() => expect(address()).toBe('/u/meera-nair-abcd2345'));
    expect(fetchProfile).toHaveBeenCalledWith('8');
    unmount();

    fetchProfile.mockClear();
    renderAt('/u/not_valid!');
    expect(await screen.findByText('This profile is not available.')).toBeInTheDocument();
    expect(fetchProfile).not.toHaveBeenCalled();
  });
});
