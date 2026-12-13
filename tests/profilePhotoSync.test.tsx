import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, type Customer } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

const PHOTO_V1 = 'https://api.test/api/v1/home/profiles/7/photo?v=aaaaaaaaaaaa';
const PHOTO_V2 = 'https://api.test/api/v1/home/profiles/7/photo?v=bbbbbbbbbbbb';

const customer = (photo: string | null): Customer => ({
  id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true,
  verification_status: 'verified', account_lock: null, photo,
});

const headerAvatarSrc = () => document.querySelector('.avatar-top img')?.getAttribute('src') ?? null;
const hint = (resources: string[]) => act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources } })); });

describe('an approved profile picture reaches the open page without a reload', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', photo: PHOTO_V1 });
    vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('swaps the header avatar to the new versioned URL on the realtime account hint', async () => {
    const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(PHOTO_V1) });
    render(<MemoryRouter initialEntries={['/home']}><App /></MemoryRouter>);
    await waitFor(() => expect(headerAvatarSrc()).toBe(PHOTO_V1));

    // Unrelated hints do not re-read the account.
    const before = me.mock.calls.length;
    hint(['wallet']);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(me.mock.calls.length).toBe(before);

    // The admin approves a new picture: the account hint re-reads `me`, which carries the new `?v=` URL.
    me.mockResolvedValue({ user: customer(PHOTO_V2) });
    hint(['profile', 'account']);
    await waitFor(() => expect(headerAvatarSrc()).toBe(PHOTO_V2));
    expect(useDemoStore.getState().profile.photo).toBe(PHOTO_V2);
    expect(screen.queryByText('M', { selector: '.avatar-top' })).toBeNull();
  });
});
