import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError, customerApi, type Customer } from '../src/services/customerApi';
import { renderApp, resetAppState } from './helpers';

/** The browser date field (as on edit profile) choosing a date. */
const pickDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

const registered: Customer = { id: 11, name: 'New Member', email: null, profile_type: 'boy', date_of_birth: null, city: 'Kochi', notifications_enabled: false };

async function toProfileStep() {
  const user = userEvent.setup();
  renderApp('/register');
  await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
  await user.click(screen.getByRole('button', { name: /send verification code/i }));
  await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
  await user.click(screen.getByRole('button', { name: /verify phone number/i }));
  await user.type(await screen.findByLabelText(/full name/i), 'New Member');
  await user.click(screen.getByRole('button', { name: 'Boy' }));
  pickDate(screen.getByLabelText(/date of birth/i), '1995-06-15');
  await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
  await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
  return user;
}

describe('registration city', () => {
  let createAccount: ReturnType<typeof vi.spyOn>;
  let getCurrentPosition: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    resetAppState();
    getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition, watchPosition: vi.fn() } });
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'c1', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'c1', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    createAccount = vi.spyOn(customerApi, 'register').mockResolvedValue({ user: registered });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /create account/i }));
  const sentCity = async () => { await waitFor(() => expect(createAccount).toHaveBeenCalled()); return (createAccount.mock.calls[0][0] as { city?: string }).city; };

  it('starts at Kochi without asking for the browser location', async () => {
    const user = await toProfileStep();
    expect(screen.getByLabelText(/^city/i)).toHaveValue('Kochi');
    await submit(user);
    expect(await sentCity()).toBe('Kochi');
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('sends a city the member typed', async () => {
    const user = await toProfileStep();
    const input = screen.getByLabelText(/^city/i);
    pickDate(input, '');
    await user.type(input, 'Pune');
    await submit(user);
    expect(await sentCity()).toBe('Pune');
  });

  it('sends Kochi for a blank city', async () => {
    const user = await toProfileStep();
    await user.clear(screen.getByLabelText(/^city/i));
    await submit(user);
    expect(await sentCity()).toBe('Kochi');
  });
});
