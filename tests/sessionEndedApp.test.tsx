import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { SESSION_ENDED_EVENT, customerApi, type ActionToast } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}

describe('App: the server ended the session', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Wallet Member', email: null, profile_type: 'boy', date_of_birth: '2001-01-01', city: 'Pune', notifications_enabled: true } } as Awaited<ReturnType<typeof customerApi.me>>);
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    signInWithStubs();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('signs out once and goes to the start page without a toast (admin changes never toast), however many times it is told', async () => {
    const toasts: ActionToast[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent<ActionToast>).detail);
    window.addEventListener('luvzy:toast', onToast);
    const signOut = vi.spyOn(useDemoStore.getState(), 'signOut');
    render(<MemoryRouter initialEntries={['/help']}><App /><Address /></MemoryRouter>);
    expect(useDemoStore.getState().authStatus).toBe('authenticated');

    const message = 'Your account is no longer verified. Please sign in again.';
    const end = () => window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { code: 'verification_removed', message } }));
    await act(async () => { end(); end(); });

    window.removeEventListener('luvzy:toast', onToast);
    expect(useDemoStore.getState().authStatus).not.toBe('authenticated');
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(toasts).toHaveLength(0);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(screen.getByTestId('address').textContent).toBe('/');
  });
});
