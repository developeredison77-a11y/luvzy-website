import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

// Realtime reports "connected" for this file: the waiting page must still re-check now and then in case the
// approval signal was missed (queue worker down, channel auth failed…).
vi.mock('../src/services/realtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/realtime')>()),
  isRealtimeConnected: () => true,
}));

describe('verification waiting page while realtime is connected', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); Reflect.deleteProperty(document, 'visibilityState'); });

  it('re-checks the account every 30 s as a safety check, not every 15 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', verificationPending: true });
    const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: null, city: null, notifications_enabled: true, verification_status: 'pending' } });
    render(<MemoryRouter initialEntries={['/verification-pending']}><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Your profile is being verified' });
    expect(screen.getByText(/This page updates live/)).toBeInTheDocument();
    const before = me.mock.calls.length;

    await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
    expect(me.mock.calls.length).toBe(before);
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(me.mock.calls.length).toBe(before + 1);
  });
});
