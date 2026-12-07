import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError, customerApi, type Customer } from '../src/services/customerApi';
import { renderApp, resetAppState } from './helpers';

const registered: Customer = { id: 11, name: 'New Member', email: null, profile_type: 'boy', date_of_birth: null, city: 'Kochi', notifications_enabled: false };
type GeoCallbacks = { success: PositionCallback; error: PositionErrorCallback };
const chennai = { coords: { latitude: 13.0827, longitude: 80.2707 } } as GeolocationPosition;

function stubGeolocation(behaviour: 'none' | 'granted' | 'denied' | 'timeout' | 'pending') {
  const callbacks: GeoCallbacks[] = [];
  if (behaviour === 'none') { vi.stubGlobal('navigator', { ...navigator, geolocation: undefined }); return callbacks; }
  const getCurrentPosition = vi.fn((success: PositionCallback, error: PositionErrorCallback) => {
    callbacks.push({ success, error });
    if (behaviour === 'granted') success(chennai);
    if (behaviour === 'denied') error({ code: 1, message: 'denied' } as GeolocationPositionError);
    if (behaviour === 'timeout') error({ code: 3, message: 'timeout' } as GeolocationPositionError);
  });
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
  return callbacks;
}

async function toProfileStep() {
  const user = userEvent.setup();
  renderApp('/register');
  await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
  await user.click(screen.getByRole('button', { name: /send verification code/i }));
  await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
  await user.click(screen.getByRole('button', { name: /verify phone number/i }));
  await user.type(await screen.findByLabelText(/full name/i), 'New Member');
  await user.click(screen.getByRole('button', { name: 'Boy' }));
  await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
  return user;
}

describe('registration city', () => {
  let createAccount: ReturnType<typeof vi.spyOn>;
  let resolveCity: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'c1', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'c1', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    createAccount = vi.spyOn(customerApi, 'register').mockResolvedValue({ user: registered });
    resolveCity = vi.spyOn(customerApi, 'resolveCity').mockResolvedValue({ city: 'Chennai' });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /create account/i }));
  const sentCity = async () => { await waitFor(() => expect(createAccount).toHaveBeenCalled()); return (createAccount.mock.calls[0][0] as { city?: string }).city; };

  it('fills Chennai when location is granted and sends it', async () => {
    stubGeolocation('granted');
    const user = await toProfileStep();
    await waitFor(() => expect(screen.getByLabelText(/^city/i)).toHaveValue('Chennai'));
    // Rounded to two decimals (~1 km) before leaving the browser.
    expect(resolveCity).toHaveBeenCalledWith(13.08, 80.27);
    expect(screen.getByText('Detected from your location')).toHaveAttribute('aria-live', 'polite');
    await submit(user);
    expect(await sentCity()).toBe('Chennai');
  });

  it.each([['denied'], ['timeout'], ['none']] as const)('keeps Kochi when location is %s', async (behaviour) => {
    stubGeolocation(behaviour);
    const user = await toProfileStep();
    await waitFor(() => expect(screen.getByText('Default city')).toBeInTheDocument());
    expect(screen.getByLabelText(/^city/i)).toHaveValue('Kochi');
    expect(resolveCity).not.toHaveBeenCalled();
    await submit(user);
    expect(await sentCity()).toBe('Kochi');
  });

  it.each([['an API error'], ['a null city']])('keeps Kochi when the lookup returns %s', async (kind) => {
    stubGeolocation('granted');
    if (kind === 'an API error') resolveCity.mockRejectedValue(new Error('429')); else resolveCity.mockResolvedValue({ city: null });
    const user = await toProfileStep();
    await waitFor(() => expect(screen.getByText('Default city')).toBeInTheDocument());
    expect(screen.getByLabelText(/^city/i)).toHaveValue('Kochi');
    await submit(user);
    expect(await sentCity()).toBe('Kochi');
  });

  it('keeps a city the member typed before detection finishes', async () => {
    const callbacks = stubGeolocation('pending');
    const user = await toProfileStep();
    await waitFor(() => expect(screen.getByText('Detecting your city…')).toBeInTheDocument());
    const input = screen.getByLabelText(/^city/i);
    await user.clear(input);
    await user.type(input, 'Pune');
    callbacks[0].success(chennai);
    await waitFor(() => expect(resolveCity).toHaveBeenCalled());
    // The hint reflects the member's own entry, not the default.
    await waitFor(() => expect(screen.getByText('Entered by you')).toBeInTheDocument());
    await submit(user);
    expect(await sentCity()).toBe('Pune');
    expect(screen.getByLabelText(/^city/i)).toHaveValue('Pune');
  });

  it('sends Kochi for a blank city', async () => {
    stubGeolocation('denied');
    const user = await toProfileStep();
    await waitFor(() => expect(screen.getByText('Default city')).toBeInTheDocument());
    await user.clear(screen.getByLabelText(/^city/i));
    await submit(user);
    expect(await sentCity()).toBe('Kochi');
  });
});
