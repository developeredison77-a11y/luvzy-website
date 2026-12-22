import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type CallPayload } from '../src/services/customerApi';
import { callPayload, renderApp, resetAppState, signInWithStubs } from './helpers';

vi.mock('agora-rtc-sdk-ng', () => ({ default: {} }));

const NOW = new Date('2026-11-19T10:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const row = (id: number, name: string, overrides: Partial<CallPayload> = {}): CallPayload => callPayload({
  id, status: 'ended', end_reason: 'hangup', peer: { id: 30 + id, name, age: 26, photo: '/images/offline_3.webp', role: 'girl' },
  duration_seconds: 420, coins_charged: 560, created_at: minutesAgo(45), rate_coins_per_minute: 80, billing: null, ...overrides,
});

const meta = (current: number, last: number, total: number) => ({ current_page: current, last_page: last, per_page: 20, total });

describe('call history', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
    resetAppState();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('lists real calls with direction, type, duration and coins, and derives its stats from them', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({
      data: [
        row(1, 'Dev'),
        row(2, 'Aarav', { type: 'audio', direction: 'incoming', duration_seconds: 180, coins_charged: 240, created_at: minutesAgo(26 * 60), earnings: { paise: 1200, amount: '12.00' } }),
        row(3, 'Arjun', { status: 'missed', end_reason: 'timeout', direction: 'incoming', duration_seconds: 0, coins_charged: 0, created_at: minutesAgo(29 * 60) }),
        row(4, 'Mira', { status: 'rejected', end_reason: 'rejected', duration_seconds: 0, coins_charged: 0, created_at: minutesAgo(30 * 60) }),
      ],
      meta: meta(1, 1, 4),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    // While loading, the same list shows inert placeholder rows; wait for the real calls.
    const list = await waitFor(() => {
      const found = screen.getByLabelText('Call history');
      expect(within(found).getByText('Dev')).toBeInTheDocument();
      return found;
    });
    expect(within(list).getAllByRole('article')).toHaveLength(4);
    expect(within(list).getByText(/Duration: 7 min/)).toHaveTextContent('560 coins');
    expect(within(list).getByText(/Duration: 3 min/)).toHaveTextContent('₹12.00');
    expect(within(list).getByText('Declined')).toBeInTheDocument();
    expect(screen.getByText('Missed Calls').closest('button')).toHaveTextContent('(1)');
    // 3 video, 1 audio, 7 + 3 min talked, 5 min average over the two connected calls
    expect(screen.getByText('Video Calls').previousElementSibling).toHaveTextContent('3');
    expect(screen.getByText('Total Talk Time').previousElementSibling).toHaveTextContent('10m');
    expect(screen.getByText('Avg. Call Length').previousElementSibling).toHaveTextContent('5m');
    expect(screen.queryByText('Avg. Rating')).not.toBeInTheDocument();
    expect(screen.queryByText('4.8')).not.toBeInTheDocument();
    expect(screen.queryByText(/fictional|demo/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /delete call with/i })).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: /missed calls/i }));
    expect(within(screen.getByLabelText('Call history')).getAllByRole('article')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /all activity/i }));
    await user.type(screen.getByLabelText('Search calls by name'), 'aar');
    expect(within(screen.getByLabelText('Call history')).getAllByRole('article')).toHaveLength(1);
    await user.click(within(screen.getByLabelText('Call history')).getByRole('button', { name: /view audio call with aarav/i }));
    const detail = await screen.findByRole('dialog', { name: /audio call with aarav/i });
    expect(within(detail).getByText(/Duration 3m 0s/)).toBeInTheDocument();
  });

  it('loads more pages and shows a clear error with retry when history cannot be loaded', async () => {
    signInWithStubs();
    const calls = vi.spyOn(customerApi, 'calls')
      .mockRejectedValueOnce(new ApiRequestError('History is unavailable.', {}, 500))
      .mockResolvedValueOnce({ data: [row(1, 'Dev')], meta: meta(1, 2, 2) })
      .mockResolvedValueOnce({ data: [row(2, 'Older Call', { created_at: minutesAgo(3 * 60) })], meta: meta(2, 2, 2) });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    expect(await screen.findByText('History is unavailable.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Dev')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more calls' }));
    expect(await screen.findByText('Older Call')).toBeInTheDocument();
    expect(calls).toHaveBeenLastCalledWith(2, 20, undefined);
    expect(screen.queryByRole('button', { name: 'Load more calls' })).not.toBeInTheDocument();
  });

  it('shows the empty state when there is no call activity', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [], meta: meta(1, 1, 0) });
    renderApp('/calls');
    expect(await screen.findByText('No calls found')).toBeInTheDocument();
    expect(screen.getByText('Avg. Call Length').previousElementSibling).toHaveTextContent('—');
  });

  it('Call Again hands the call off to the mobile app instead of starting one on the web', async () => {
    signInWithStubs({ balance: 500 });
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev', { peer: { id: 31, name: 'Dev', age: 26, photo: '/images/offline_3.webp', role: 'girl', call_options: { audio: false, video: true } } })], meta: meta(1, 1, 1) });
    const startCall = vi.spyOn(customerApi, 'startCall');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: 'Call Again' }));
    const handoff = await screen.findByRole('dialog', { name: /video calls are in the luvzy app/i });
    expect(within(handoff).getByText(/open the app to call dev/i)).toBeInTheDocument();
    expect(within(handoff).getByRole('link', { name: /get it on google play/i })).toHaveAttribute('href', expect.stringContaining('play.google.com'));
    expect(startCall).not.toHaveBeenCalled();
  });

  it('hides Call Again when the peer call_options is null, false for that type, or missing', async () => {
    signInWithStubs({ balance: 500 });
    const peer = (id: number, name: string, call_options: { audio: boolean; video: boolean } | null | undefined) => ({ id, name, age: 26, photo: '/images/offline_3.webp', role: 'girl' as const, ...(call_options === undefined ? {} : { call_options }) });
    vi.spyOn(customerApi, 'calls').mockResolvedValue({
      data: [
        row(1, 'Nullo', { peer: peer(31, 'Nullo', null) }),
        row(2, 'Videooff', { peer: peer(32, 'Videooff', { audio: true, video: false }) }),
        row(3, 'Missing', { peer: peer(33, 'Missing', undefined) }),
        row(4, 'Audioyes', { type: 'audio', peer: peer(34, 'Audioyes', { audio: true, video: false }) }),
      ],
      meta: meta(1, 1, 4),
    });
    renderApp('/calls');

    await screen.findByLabelText('Call history');
    const buttons = await screen.findAllByRole('button', { name: 'Call Again' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest('article')).toHaveTextContent('Audioyes');
  });

  it('removes a call from history through the API from the row delete action', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev'), row(2, 'Aarav')], meta: meta(1, 1, 2) });
    const deleteCall = vi.spyOn(customerApi, 'deleteCall').mockResolvedValue({ data: { id: 1, hidden: true } });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    const remove = await screen.findByRole('button', { name: 'Delete call with Dev' });
    expect(remove).toHaveClass('nc-call-delete-action');
    await user.click(remove);
    expect(deleteCall).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete call with Dev' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Delete call with Aarav' })).toBeInTheDocument();
  });

  it('removes a call from the details dialog with "Remove from history"', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev')], meta: meta(1, 1, 1) });
    const deleteCall = vi.spyOn(customerApi, 'deleteCall').mockResolvedValue({ data: { id: 1, hidden: true } });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: /view video call with dev/i }));
    const details = await screen.findByRole('dialog', { name: /video call with dev/i });
    await user.click(within(details).getByRole('button', { name: 'Remove from history' }));
    expect(deleteCall).toHaveBeenCalledWith(1);
    expect(await screen.findByText('No calls found')).toBeInTheDocument();
  });

  it('puts the call back and explains why when the server refuses the removal', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev')], meta: meta(1, 1, 1) });
    vi.spyOn(customerApi, 'deleteCall').mockRejectedValue(new ApiRequestError('You can remove a call after it has ended.', {}, 409));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: 'Delete call with Dev' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You can remove a call after it has ended.');
    expect(screen.getByRole('button', { name: 'Delete call with Dev' })).toBeInTheDocument();
  });
  it('clears history after confirmation: POST with the newest loaded id, then reloads page 1', async () => {
    signInWithStubs();
    const calls = vi.spyOn(customerApi, 'calls')
      .mockResolvedValueOnce({ data: [row(7, 'Dev'), row(5, 'Aarav')], meta: meta(1, 1, 2) })
      .mockResolvedValue({ data: [], meta: meta(1, 1, 0) });
    const clear = vi.spyOn(customerApi, 'clearCallHistory').mockResolvedValue({ data: { cleared_through_id: 7, cleared: true } });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: /clear history/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Clear call history?' });
    expect(clear).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(clear).toHaveBeenCalledWith(7);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Clear call history?' })).not.toBeInTheDocument());
    expect(calls).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('No calls found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear history/i })).not.toBeInTheDocument();
  });

  it('cancelling the clear dialog sends nothing and keeps the list', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev')], meta: meta(1, 1, 1) });
    const clear = vi.spyOn(customerApi, 'clearCallHistory');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: /clear history/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Clear call history?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Clear call history?' })).not.toBeInTheDocument();
    expect(clear).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete call with Dev' })).toBeInTheDocument();
  });

  it('keeps the dialog open with the error inside it when clearing fails, and the list stays', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [row(1, 'Dev')], meta: meta(1, 1, 1) });
    vi.spyOn(customerApi, 'clearCallHistory').mockRejectedValue(new ApiRequestError('Too many attempts. Try again soon.', {}, 429));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/calls');

    await user.click(await screen.findByRole('button', { name: /clear history/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Clear call history?' });
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Too many attempts. Try again soon.');
    expect(screen.getByRole('dialog', { name: 'Clear call history?' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Clear' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Delete call with Dev' })).toBeInTheDocument();
  });

  it('shows no Clear history button when there are no calls', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'calls').mockResolvedValue({ data: [], meta: meta(1, 1, 0) });
    renderApp('/calls');
    expect(await screen.findByText('No calls found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear history/i })).not.toBeInTheDocument();
  });
});
