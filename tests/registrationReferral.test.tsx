import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError, customerApi, type Customer } from '../src/services/customerApi';
import { REFERRAL_CODE_STORAGE_KEY } from '../src/stores/registrationStore';
import { renderApp, resetAppState } from './helpers';

const registered: Customer = { id: 11, name: 'New Member', email: null, profile_type: 'boy', date_of_birth: null, city: 'Kochi', notifications_enabled: false };

async function verifyPhone(path: string) {
  const user = userEvent.setup();
  renderApp(path);
  await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
  await user.click(screen.getByRole('button', { name: /send verification code/i }));
  await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
  await user.click(screen.getByRole('button', { name: /verify phone number/i }));
  await user.type(await screen.findByLabelText(/full name/i), 'New Member');
  // The browser date field (as on edit profile) choosing a date.
  fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: '1995-06-15' } });
  await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
  await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
  return user;
}

describe('registration referral code', () => {
  let createAccount: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetAppState();
    sessionStorage.clear();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'c1', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'c1', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    createAccount = vi.spyOn(customerApi, 'register').mockResolvedValue({ user: registered });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });

  const sentBody = async () => { await waitFor(() => expect(createAccount).toHaveBeenCalled()); return createAccount.mock.calls[0][0] as { referral_code?: string }; };

  it('prefills the normalized ?ref= code for a boy, stores it, and sends it', async () => {
    const user = await verifyPhone('/register?ref=ab-cd%202345');
    expect(screen.queryByLabelText(/referral code/i)).not.toBeInTheDocument(); // default type is girl
    await user.click(screen.getByRole('button', { name: 'Boy' }));
    expect(screen.getByLabelText(/referral code/i)).toHaveValue('ABCD2345');
    expect(sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)).toBe('ABCD2345');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect((await sentBody()).referral_code).toBe('ABCD2345');
    await waitFor(() => expect(sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)).toBeNull());
  });

  it('never sends the code for a girl, and omits an empty code for a boy', async () => {
    const user = await verifyPhone('/register?ref=ABCD2345');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await sentBody()).not.toHaveProperty('referral_code');
    cleanup();
    createAccount.mockClear();
    resetAppState();
    sessionStorage.clear();
    const second = await verifyPhone('/register');
    await second.click(screen.getByRole('button', { name: 'Boy' }));
    await second.click(screen.getByRole('button', { name: /create account/i }));
    expect(await sentBody()).not.toHaveProperty('referral_code');
  });

  it('shows the 422 error under the field and keeps the code', async () => {
    createAccount.mockRejectedValue(new ApiRequestError('The given data was invalid.', { referral_code: ["This referral code can't be used. Check it or leave the field empty."] }, 422));
    const user = await verifyPhone('/register?ref=ABCD2345');
    await user.click(screen.getByRole('button', { name: 'Boy' }));
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/can't be used/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/referral code/i)).toHaveValue('ABCD2345');
    expect(sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)).toBe('ABCD2345');
  });

  it('hides the field until the phone is verified', () => {
    renderApp('/register?ref=ABCD2345');
    expect(screen.queryByLabelText(/referral code/i)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)).toBe('ABCD2345');
  });
});
