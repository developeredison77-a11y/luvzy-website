import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActiveCallScreen } from '../src/app/CallScreen';
import { conclusionToast, useCallSessionStore } from '../src/services/callSession';
import { customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { callPayload, renderApp, resetAppState, wallet } from './helpers';

const activeState = (patch: Partial<ReturnType<typeof useCallSessionStore.getState>> = {}) => ({ ...useCallSessionStore.getState(), phase: 'ongoing' as const, ...patch });
const ongoing = (billing: { seconds_remaining: number | null; low_balance: boolean }) => callPayload({ status: 'ongoing', billing: { balance: 5, funded_until: null, ...billing } });

describe('low-coin warning on the caller screen', () => {
  afterEach(() => cleanup());

  it('links to the coin page in a new tab so the call stays connected', () => {
    const call = ongoing({ seconds_remaining: 40, low_balance: true });
    render(<ActiveCallScreen call={call} state={activeState({ lowBalance: true, secondsRemaining: 40 })} walletBalance={5} />);
    const link = screen.getByRole('link', { name: /buy coins/i });
    expect(link).toHaveAttribute('href', '/wallet');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('warns under a minute left even when the server flag is off', () => {
    const call = ongoing({ seconds_remaining: 59, low_balance: false });
    render(<ActiveCallScreen call={call} state={activeState({ lowBalance: false, secondsRemaining: 59 })} walletBalance={5} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/low balance/i);
  });

  it('stays quiet with plenty of time left, and for the receiving host', () => {
    const call = ongoing({ seconds_remaining: 600, low_balance: false });
    const { rerender } = render(<ActiveCallScreen call={call} state={activeState({ secondsRemaining: 600 })} walletBalance={500} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(<ActiveCallScreen call={{ ...call, direction: 'incoming' }} state={activeState({ lowBalance: true, secondsRemaining: 10 })} walletBalance={500} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('call ended by an admin', () => {
  it.each(['ended', 'failed'] as const)('shows the neutral support sentence for a %s call', (status) => {
    const toast = conclusionToast(callPayload({ status, end_reason: 'admin_ended' }));
    expect(toast?.title).toBe('Call ended');
    expect(toast?.message).toBe('This call was ended by LUVZY support.');
  });
});

describe('call concluded because the host went offline', () => {
  it('tells the caller the host is offline', () => {
    const toast = conclusionToast(callPayload({ status: 'failed', end_reason: 'ineligible' }));
    expect(toast?.type).toBe('warning');
    expect(toast?.message).toMatch(/Chat Partner is offline/);
  });
  it('keeps the generic message for other failures', () => {
    expect(conclusionToast(callPayload({ status: 'failed', end_reason: null }))?.message).toBe('The call could not be completed.');
  });
});

describe('rating API calls', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 201, headers: { 'Content-Type': 'application/json' } })));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('posts stars and comment, and skips', async () => {
    await customerApi.rateCall(9, { stars: 5, comment: 'Lovely' });
    await customerApi.skipCallRating(9);
    const posts = fetchMock.mock.calls.filter(([url]) => String(url).includes('/calls/9/rating'));
    expect(String(posts[0][0])).toMatch(/\/api\/v1\/calls\/9\/rating$/);
    expect(JSON.parse(posts[0][1].body)).toEqual({ stars: 5, comment: 'Lovely' });
    expect(String(posts[1][0])).toMatch(/\/calls\/9\/rating\/skip$/);
  });

  it('surfaces a 409 as an ApiRequestError with its status', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ message: 'Already rated.' }), { status: 409, headers: { 'Content-Type': 'application/json' } })));
    await expect(customerApi.rateCall(9, { stars: 4 })).rejects.toMatchObject({ status: 409, message: 'Already rated.' });
  });
});

describe('host ratings page', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  function signIn(role: 'boy' | 'girl') {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Host', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue(wallet(10));
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Host', role });
  }

  it('shows the average, distribution and reviews, and pages in more', async () => {
    signIn('girl');
    const rating = (id: number, stars: number, comment: string | null, rater: { name: string; photo: null } | null) => ({ call_id: id, stars, comment, created_at: '2026-12-01T10:00:00+00:00', call_type: 'video' as const, duration_seconds: 125, rater });
    const spy = vi.spyOn(customerApi, 'hostRatings')
      .mockResolvedValueOnce({ summary: { average: 4.5, total: 2, distribution: { '5': 1, '4': 1 } }, data: [rating(1, 5, 'Great chat', { name: 'Arun', photo: null })], meta: { current_page: 1, last_page: 2, per_page: 1, total: 2 } })
      .mockResolvedValueOnce({ summary: { average: 4.5, total: 2, distribution: { '5': 1, '4': 1 } }, data: [rating(2, 4, null, null)], meta: { current_page: 2, last_page: 2, per_page: 1, total: 2 } });
    renderApp('/ratings');

    expect(await screen.findByRole('heading', { name: 'Your ratings' })).toBeInTheDocument();
    expect(await screen.findByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('2 ratings')).toBeInTheDocument();
    expect(screen.getByText('Great chat')).toBeInTheDocument();
    expect(screen.getByText(/Arun/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('A member')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('keeps boys out of the host-only page', async () => {
    signIn('boy');
    const spy = vi.spyOn(customerApi, 'hostRatings');
    renderApp('/ratings');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Your ratings' })).not.toBeInTheDocument());
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows the empty state', async () => {
    signIn('girl');
    vi.spyOn(customerApi, 'hostRatings').mockResolvedValue({ summary: { average: null, total: 0, distribution: {} }, data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
    renderApp('/ratings');
    expect(await screen.findByText(/No ratings yet/)).toBeInTheDocument();
  });
});
