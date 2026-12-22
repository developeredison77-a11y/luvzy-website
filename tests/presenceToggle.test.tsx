import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { ApiRequestError, customerApi } from '../src/services/customerApi';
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

describe('girl go-online needs a ring-capable phone', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().setOnline(false);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const reasons = [
    ['no_device', 'Install the LUVZY app on your Android phone'],
    ['notifications_denied', 'Allow notifications for LUVZY in your phone settings'],
    ['call_alerts_blocked', 'Turn on the Incoming calls notification category'],
  ] as const;

  it.each(reasons)('disables the switch when readiness says %s and explains it', async (reason, text) => {
    useDemoStore.getState().setCallReadiness({ ready: false, reason });
    const presence = vi.spyOn(customerApi, 'setPresence').mockResolvedValue({ online: true });
    const user = userEvent.setup();
    renderApp('/notifications');

    const toggle = await screen.findByRole('switch', { name: 'You are offline. Switch to go online' });
    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    expect(toggle).toHaveTextContent('Phone needed');
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Your phone must be ready to go online' });
    expect(dialog).toHaveTextContent(text);
    expect(dialog).not.toHaveTextContent(/guarantee/i);
    expect(screen.queryByRole('dialog', { name: 'Go online?' })).not.toBeInTheDocument();
    expect(presence).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('dialog', { name: 'Your phone must be ready to go online' })).not.toBeInTheDocument();
  });

  it('keeps the normal confirm when readiness is ready or unknown', async () => {
    useDemoStore.getState().setCallReadiness({ ready: true, reason: null });
    const user = userEvent.setup();
    renderApp('/notifications');
    const toggle = await screen.findByRole('switch', { name: 'You are offline. Switch to go online' });
    expect(toggle).not.toHaveAttribute('aria-disabled');
    await user.click(toggle);
    expect(await screen.findByRole('dialog', { name: 'Go online?' })).toBeInTheDocument();
  });

  it.each(reasons)('maps a 409 ring_device_required (%s) to the dialog and stays offline', async (reason, text) => {
    const presence = vi.spyOn(customerApi, 'setPresence').mockRejectedValue(new ApiRequestError('Phone needed.', {}, 409, { message: 'Phone needed.', code: 'ring_device_required', reason }));
    const user = userEvent.setup();
    renderApp('/notifications');

    await user.click(await screen.findByRole('switch', { name: 'You are offline. Switch to go online' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Go online?' })).getByRole('button', { name: 'Go online' }));
    expect(presence).toHaveBeenCalledWith(true);
    const dialog = await screen.findByRole('dialog', { name: 'Your phone must be ready to go online' });
    expect(dialog).toHaveTextContent(text);
    expect(useDemoStore.getState().online).toBe(false);
    expect(useDemoStore.getState().callReadiness).toEqual({ ready: false, reason });
    expect(screen.queryByText('Status not changed')).not.toBeInTheDocument();
  });

  it('still lets a girl go offline even when her phone is not ready', async () => {
    useDemoStore.getState().setOnline(true);
    useDemoStore.getState().setCallReadiness({ ready: false, reason: 'no_device' });
    const presence = vi.spyOn(customerApi, 'setPresence').mockResolvedValue({ online: false });
    const user = userEvent.setup();
    renderApp('/notifications');

    const toggle = await screen.findByRole('switch', { name: 'You are online. Switch to go offline' });
    expect(toggle).not.toHaveAttribute('aria-disabled');
    await user.click(toggle);
    await user.click(within(await screen.findByRole('dialog', { name: 'Go offline?' })).getByRole('button', { name: 'Go offline' }));
    expect(presence).toHaveBeenCalledWith(false);
  });

  it('keeps the generic toast for other errors', async () => {
    vi.spyOn(customerApi, 'setPresence').mockRejectedValue(new ApiRequestError('Server busy.', {}, 500, { message: 'Server busy.' }));
    const user = userEvent.setup();
    renderApp('/notifications');

    await user.click(await screen.findByRole('switch', { name: 'You are offline. Switch to go online' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Go online?' })).getByRole('button', { name: 'Go online' }));
    expect(await screen.findByText('Status not changed')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Your phone must be ready to go online' })).not.toBeInTheDocument();
    expect(useDemoStore.getState().online).toBe(false);
  });
});

describe('girl blocked by phone readiness re-checks on click', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().setOnline(false);
    useDemoStore.getState().setCallReadiness({ ready: false, reason: 'no_device' });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const homeWith = (readiness: { ready: boolean; reason: 'no_device' | 'notifications_denied' | 'call_alerts_blocked' | null }) =>
    ({ profile: { online: false, call_readiness: readiness } }) as unknown as Awaited<ReturnType<typeof customerApi.home>>;

  it('opens the go-online confirm when the fresh readiness is ready', async () => {
    let installed = false;
    vi.spyOn(customerApi, 'home').mockImplementation(async () => homeWith(installed ? { ready: true, reason: null } : { ready: false, reason: 'no_device' }));
    const user = userEvent.setup();
    renderApp('/notifications');

    const toggle = await screen.findByRole('switch', { name: 'You are offline. Switch to go online' });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-disabled', 'true'));
    installed = true;
    await user.click(toggle);
    expect(await screen.findByRole('dialog', { name: 'Go online?' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Your phone must be ready to go online' })).not.toBeInTheDocument();
    expect(useDemoStore.getState().callReadiness).toEqual({ ready: true, reason: null });
  });

  it('shows the fresh reason when she is still not ready', async () => {
    let fresh = false;
    vi.spyOn(customerApi, 'home').mockImplementation(async () => homeWith(fresh ? { ready: false, reason: 'notifications_denied' } : { ready: false, reason: 'no_device' }));
    const user = userEvent.setup();
    renderApp('/notifications');

    const toggle = await screen.findByRole('switch', { name: 'You are offline. Switch to go online' });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-disabled', 'true'));
    fresh = true;
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Your phone must be ready to go online' });
    expect(dialog).toHaveTextContent('Allow notifications for LUVZY in your phone settings');
    expect(screen.queryByRole('dialog', { name: 'Go online?' })).not.toBeInTheDocument();
  });
});
