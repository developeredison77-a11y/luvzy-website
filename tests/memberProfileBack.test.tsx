import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

const profileDetail = {
  data: { id: 8, name: 'Backend Profile', age: 25, city: 'Mysuru', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true },
  liked: false, interest_sent: false,
} as unknown as Awaited<ReturnType<typeof customerApi.homeProfile>>;

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}

async function pressBack(entries: string[], role: 'boy' | 'girl', idx: number | undefined, detail = profileDetail) {
  signInWithStubs({ role });
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: {
    id: 7, name: 'Database Member', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false,
  } });
  useDemoStore.setState({ authStatus: 'authenticated', signedIn: true });
  vi.spyOn(customerApi, 'homeProfile').mockResolvedValue(detail);
  window.history.replaceState(idx === undefined ? null : { idx }, '');
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}><App /><Address /></MemoryRouter>);
  await user.click(await screen.findByRole('button', { name: /^back$/i }));
}

describe('member profile Back button', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, ''); });

  it('a boy who opened the profile directly goes to Explore, not out of the site', async () => {
    await pressBack(['/u/8'], 'boy', 0);
    expect(await screen.findByTestId('address')).toHaveTextContent(/^\/explore$/);
  });

  it('a girl who opened the profile directly goes to Home', async () => {
    await pressBack(['/u/8'], 'girl', 0);
    expect(await screen.findByTestId('address')).toHaveTextContent(/^\/home$/);
  });

  it('a Home profile link opened directly goes to Home, even for a boy', async () => {
    await pressBack(['/home/profile/8'], 'boy', undefined);
    expect(await screen.findByTestId('address')).toHaveTextContent(/^\/home$/);
  });

  it('a Home profile link with a handle still goes Home after the /u/{handle} redirect', async () => {
    const withHandle = { ...profileDetail, data: { ...profileDetail.data, handle: 'backend-profile' } } as typeof profileDetail;
    await pressBack(['/home/profile/8'], 'boy', undefined, withHandle);
    expect(await screen.findByTestId('address')).toHaveTextContent(/^\/home$/);
  });

  it('with earlier history in the app it steps back in the history', async () => {
    await pressBack(['/chats', '/u/8'], 'boy', 1);
    expect(await screen.findByTestId('address')).toHaveTextContent(/^\/chats$/);
  });
});
