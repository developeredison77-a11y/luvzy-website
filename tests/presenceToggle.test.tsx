import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

describe('girl online/offline header toggle', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().setOnline(true);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('is a switch that only changes the status after she confirms', async () => {
    const presence = vi.spyOn(customerApi, 'setPresence').mockResolvedValue({ online: false });
    const user = userEvent.setup();
    renderApp('/notifications');

    const toggle = await screen.findByRole('switch', { name: 'You are online. Switch to go offline' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle.querySelector('.nc-status-track .nc-status-thumb')).not.toBeNull();

    // Cancel keeps her online and sends nothing.
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Go offline?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Go offline?' })).not.toBeInTheDocument();
    expect(presence).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    // Escape also cancels.
    await user.click(toggle);
    await screen.findByRole('dialog', { name: 'Go offline?' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Go offline?' })).not.toBeInTheDocument();
    expect(presence).not.toHaveBeenCalled();

    // Confirming applies it straight away; no reason is asked for.
    await user.click(toggle);
    const confirm = await screen.findByRole('dialog', { name: 'Go offline?' });
    expect(within(confirm).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Go offline' }));
    expect(presence).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'You are offline. Switch to go online' })).toHaveAttribute('aria-checked', 'false'));
  });

  it('asks "Go online?" when she is offline and tells her boys will be notified', async () => {
    useDemoStore.getState().setOnline(false);
    const presence = vi.spyOn(customerApi, 'setPresence').mockResolvedValue({ online: true });
    const user = userEvent.setup();
    renderApp('/notifications');

    await user.click(await screen.findByRole('switch', { name: 'You are offline. Switch to go online' }));
    const dialog = await screen.findByRole('dialog', { name: 'Go online?' });
    expect(dialog).toHaveTextContent('told that you are online now');
    await user.click(within(dialog).getByRole('button', { name: 'Go online' }));
    expect(presence).toHaveBeenCalledWith(true);
  });
});
