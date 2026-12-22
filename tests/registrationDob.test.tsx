import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError, customerApi, type Customer } from '../src/services/customerApi';
import { renderApp, resetAppState } from './helpers';

/** The date of birth is chosen with the calendar only (typing is blocked): this is the picker choosing a date. */
const pickDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

const registered: Customer = { id: 11, name: 'New Member', email: null, profile_type: 'boy', date_of_birth: '1995-06-15', city: 'Kochi', notifications_enabled: false };
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yearsAgo = (years: number, dayOffset = 0) => {
  // Mirror the app: 29 Feb falls back to 28 Feb in a non-leap year instead of rolling into March.
  const now = new Date();
  const year = now.getFullYear() - years;
  const d = new Date(year, now.getMonth(), Math.min(now.getDate(), new Date(year, now.getMonth() + 1, 0).getDate()));
  d.setDate(d.getDate() + dayOffset);
  return iso(d);
};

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

describe('registration date of birth', () => {
  let createAccount: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'c1', message: 'Demo code: 123456' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'c1', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    createAccount = vi.spyOn(customerApi, 'register').mockResolvedValue({ user: registered });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /create account/i }));

  it('limits the picker to 18 to 111 years and blocks submit until a date is chosen', async () => {
    await toProfileStep();
    const input = screen.getByLabelText(/date of birth/i);
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('max', yearsAgo(18));
    expect(input).toHaveAttribute('min', yearsAgo(111, 1));
    expect(screen.getByRole('button', { name: /create account/i })).toBeDisabled();
    pickDate(input, '1995-06-15');
    expect(screen.getByRole('button', { name: /create account/i })).toBeEnabled();
  });

  it('opens on 1 January, 25 years ago, and cannot be typed or pasted into', async () => {
    const user = await toProfileStep();
    const input = screen.getByLabelText(/date of birth/i) as HTMLInputElement;
    const start = `${new Date().getFullYear() - 25}-01-01`;
    expect(input).toHaveValue('');
    // A click opens the picker; an empty field first selects 1 January, 25 years ago.
    await user.click(input);
    expect(input).toHaveValue(start);
    // Typing and pasting change nothing: only the calendar can set the date.
    await user.type(input, '1995-06-15');
    expect(input).toHaveValue(start);
    await user.paste('2001-02-03');
    expect(input).toHaveValue(start);
    expect(input).toHaveAttribute('inputmode', 'none');
    // A date chosen in the picker stays when the field is opened again.
    pickDate(input, '1995-06-15');
    await user.click(input);
    expect(input).toHaveValue('1995-06-15');
  });

  it('sends the chosen date_of_birth', async () => {
    const user = await toProfileStep();
    pickDate(screen.getByLabelText(/date of birth/i), '1995-06-15');
    await submit(user);
    await waitFor(() => expect(createAccount).toHaveBeenCalled());
    expect(createAccount.mock.calls[0][0]).toMatchObject({ date_of_birth: '1995-06-15' });
  });

  it('does not enable submit for an under-18 or too-old date', async () => {
    await toProfileStep();
    const input = screen.getByLabelText(/date of birth/i);
    pickDate(input, yearsAgo(17));
    expect(screen.getByRole('button', { name: /create account/i })).toBeDisabled();
    pickDate(input, '');
    pickDate(input, yearsAgo(111));
    expect(screen.getByRole('button', { name: /create account/i })).toBeDisabled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it('explains an under-18 date inline and keeps submit disabled', async () => {
    await toProfileStep();
    const input = screen.getByLabelText(/date of birth/i);
    expect(screen.queryByText(/please select your date of birth/i)).not.toBeInTheDocument();
    pickDate(input, yearsAgo(17));
    expect(await screen.findByText('You must be at least 18 years old to join.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: /create account/i })).toBeDisabled();
  });

  it('shows the server date_of_birth error under the field', async () => {
    createAccount.mockRejectedValueOnce(new ApiRequestError('Invalid.', { date_of_birth: ['You must be at least 18 years old to join.'] }, 422));
    const user = await toProfileStep();
    pickDate(screen.getByLabelText(/date of birth/i), '1995-06-15');
    await submit(user);
    expect(await screen.findByText('You must be at least 18 years old to join.')).toBeInTheDocument();
  });
});
