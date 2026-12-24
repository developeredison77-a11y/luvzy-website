import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import DeleteAccountPage from '../src/app/DeleteAccountPage';
import { ApiRequestError, customerApi } from '../src/services/customerApi';
import { resetAppState } from './helpers';
import { useDemoStore } from '../src/stores/demoStore';
import { useAppStatusStore } from '../src/services/appStatus';

const NEUTRAL = 'If this number has an account, we sent a code.';

describe('signed-out account deletion', () => {
  let sendCode: ReturnType<typeof vi.spyOn>;
  let confirm: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
    sendCode = vi.spyOn(customerApi, 'requestDeletionOtp').mockResolvedValue({ challenge_id: 'ch-1', message: NEUTRAL });
    confirm = vi.spyOn(customerApi, 'confirmDeletion').mockResolvedValue({ message: 'Your account has been closed.', closed_at: '2026-12-19T10:00:00Z' });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  async function openRecovery() {
    const user = userEvent.setup();
    render(<MemoryRouter><DeleteAccountPage /></MemoryRouter>);
    await user.click(screen.getByRole('tab', { name: /can't sign in/i }));
    return user;
  }
  async function sendAndReachConfirm(user: ReturnType<typeof userEvent.setup>, phone = '98765 43210') {
    await user.type(screen.getByLabelText(/mobile number linked/i), phone);
    await user.click(screen.getByRole('button', { name: /send code/i }));
    await screen.findByLabelText(/6-digit code/i);
  }
  async function fillConfirm(user: ReturnType<typeof userEvent.setup>, { otp = '123456', word = 'DELETE', reason = '' } = {}) {
    await user.type(screen.getByLabelText(/6-digit code/i), otp);
    await user.type(screen.getByLabelText(/type delete/i), word);
    if (reason) await user.type(screen.getByLabelText(/reason/i), reason);
    await user.click(screen.getByRole('checkbox', { name: /understand/i }));
    await user.click(screen.getByRole('button', { name: /delete my account/i }));
  }

  it('rejects an invalid number without calling the API', async () => {
    const user = await openRecovery();
    await user.type(screen.getByLabelText(/mobile number linked/i), '12345');
    await user.click(screen.getByRole('button', { name: /send code/i }));
    expect(await screen.findByText(/10-digit mobile number/i, { selector: '[role="alert"]' })).toBeInTheDocument();
    expect(sendCode).not.toHaveBeenCalled();
  });

  it('sends the code with a +91 number and shows neutral copy', async () => {
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    expect(sendCode).toHaveBeenCalledWith('+919876543210');
    expect(screen.getByText(NEUTRAL, { selector: '[role="alert"]' })).toBeInTheDocument();
  });

  it('accepts a number typed with +91', async () => {
    const user = await openRecovery();
    await sendAndReachConfirm(user, '+91 98765 43210');
    expect(sendCode).toHaveBeenCalledWith('+919876543210');
  });

  it('confirms deletion and shows the closed panel', async () => {
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user, { reason: 'No longer needed' });
    expect(await screen.findByRole('heading', { name: /your account has been closed/i })).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith({ phone: '+919876543210', challenge_id: 'ch-1', otp: '123456', confirmation: 'DELETE', reason: 'No longer needed' });
  });

  it('shows the already-closed panel', async () => {
    confirm.mockResolvedValueOnce({ already_closed: true, message: 'This account is already closed.' });
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user);
    expect(await screen.findByRole('heading', { name: /already closed/i })).toBeInTheDocument();
  });

  it('shows the wrong-code error and stays on the form', async () => {
    confirm.mockRejectedValueOnce(new ApiRequestError('Invalid.', { otp: ['That code is not correct.'] }, 422));
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user);
    expect(await screen.findByText('That code is not correct.')).toBeInTheDocument();
    expect(screen.getByLabelText(/6-digit code/i)).toBeInTheDocument();
  });

  it('shows the account-blocked error', async () => {
    confirm.mockRejectedValueOnce(new ApiRequestError('Invalid.', { account: ['You cannot close your account while a withdrawal is pending.'] }, 422));
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user);
    expect(await screen.findByText(/withdrawal is pending/i)).toBeInTheDocument();
  });

  it('shows a friendly message on 429 for confirm and for send', async () => {
    confirm.mockRejectedValueOnce(new ApiRequestError('Too Many Attempts.', {}, 429));
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user);
    expect(await screen.findByText(/too many attempts\. please try again later/i)).toBeInTheDocument();
    sendCode.mockRejectedValueOnce(new ApiRequestError('Too Many Attempts.', {}, 429));
    await user.click(screen.getByRole('button', { name: /resend code/i }));
    await waitFor(() => expect(sendCode).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/too many attempts\. please try again later/i)).toBeInTheDocument();
  });

  it('requires DELETE and the acknowledgement before calling confirm', async () => {
    const user = await openRecovery();
    await sendAndReachConfirm(user);
    await fillConfirm(user, { word: 'delete' });
    expect(await screen.findByText(/type delete in capital letters/i)).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('account deletion during website maintenance', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); useAppStatusStore.getState().reset(); });

  it('points to the SMS code when the session check is refused, instead of loading forever', async () => {
    useDemoStore.setState({ authStatus: 'checking', signedIn: false });
    useAppStatusStore.setState({ maintenance: { enabled: true, title: 'Back soon', description: '', restoreMessage: '' } });
    const user = userEvent.setup();
    render(<MemoryRouter><DeleteAccountPage /></MemoryRouter>);
    expect(screen.getByText(/can’t check your sign-in/i)).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /use an sms code/i }));
    expect(screen.getByLabelText(/mobile number linked/i)).toBeVisible();
  });

  it('keeps the loading state while the session check runs outside maintenance', () => {
    useDemoStore.setState({ authStatus: 'checking', signedIn: false });
    render(<MemoryRouter><DeleteAccountPage /></MemoryRouter>);
    expect(screen.queryByText(/can’t check your sign-in/i)).not.toBeInTheDocument();
  });
});
