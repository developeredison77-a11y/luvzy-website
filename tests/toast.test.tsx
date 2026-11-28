import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showToast } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

describe('toasts', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it.each(['/login', '/register'])('never shows a toast on %s (messages there are shown on the form)', async (path) => {
    renderApp(path);
    await screen.findAllByRole('button');
    act(() => showToast({ type: 'warning', title: 'Action needs attention', message: 'Invalid verification code.' }));
    expect(screen.queryByText('Action needs attention')).not.toBeInTheDocument();
    expect(screen.queryByText('Invalid verification code.')).not.toBeInTheDocument();
  });

  it('still shows toasts on other pages', async () => {
    signInWithStubs();
    renderApp('/notifications');
    await screen.findAllByRole('link');
    act(() => showToast({ type: 'success', title: 'Saved', message: 'Your changes were saved.' }));
    expect(screen.getByText('Your changes were saved.')).toBeInTheDocument();
  });
});
