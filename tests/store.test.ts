import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialState } from '../src/mocks/fixtures';
import { useDemoStore } from '../src/stores/demoStore';
import { useWalletStore } from '../src/stores/walletStore';
import { customerApi } from '../src/services/customerApi';

describe('local demo state transitions', () => {
  beforeEach(() => {
    localStorage.clear();
    useDemoStore.getState().reset();
  });

  it('has no local wallet, call-history, safety or withdrawal paths that could fake server data', () => {
    const state = useDemoStore.getState() as unknown as Record<string, unknown>;
    for (const key of ['walletCoins', 'addCoins', 'spendCoins', 'calls', 'recordCall', 'removeCall', 'blocked', 'blockPerson', 'unblockPerson', 'reports', 'saveReport', 'likes', 'toggleLike', 'toggleInterest', 'rewardCoins', 'requestWithdrawal', 'withdrawals']) expect(state[key]).toBeUndefined();
  });

  it('ignores server-owned data persisted by older versions, including the retired membership preview', async () => {
    localStorage.setItem('luvzy-react-demo-v1', JSON.stringify({ state: { walletCoins: 9999, calls: [{ id: 'old' }], likes: [4], blocked: [2], reports: [{ id: 'r' }], profile: { name: 'Someone Else' }, membership: 'Plus' }, version: 3 }));
    const state = useDemoStore.getState() as unknown as Record<string, unknown>;
    for (const key of ['walletCoins', 'calls', 'likes', 'blocked', 'reports']) expect(state[key]).toBeUndefined();
    expect(useDemoStore.getState().profile.name).not.toBe('Someone Else');
    expect(state.membership).toBeUndefined();
  });

  it('clears the member profile and presence on sign-out', () => {
    useDemoStore.getState().signIn({ name: 'Signed In Member', role: 'girl' });
    useDemoStore.getState().setOnline(true);
    useDemoStore.getState().signOut();
    expect(useDemoStore.getState().profile.name).toBe(initialState.profile.name);
    expect(useDemoStore.getState().online).toBeNull();
    expect(useDemoStore.getState().authStatus).toBe('anonymous');
  });

  it('does not persist the browser-only signed-in flag', () => {
    useDemoStore.getState().signIn({ name: 'Authenticated Member' });
    expect(localStorage.getItem('luvzy-react-demo-v1')).toBeNull();
    expect(useDemoStore.getState().authStatus).toBe('authenticated');
  });
});

describe('server wallet state', () => {
  beforeEach(() => { useWalletStore.getState().reset(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('holds the server balance and payments flag from GET /wallet', async () => {
    const wallet = vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 610, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test', dummy_enabled: false } } });
    expect(useWalletStore.getState().balance).toBeNull();
    await Promise.all([useWalletStore.getState().refresh(), useWalletStore.getState().refresh()]);
    expect(wallet).toHaveBeenCalledOnce();
    expect(useWalletStore.getState().balance).toBe(610);
    expect(useWalletStore.getState().payments?.mode).toBe('test');
    useWalletStore.getState().setBalance(570);
    expect(useWalletStore.getState().balance).toBe(570);
  });

  it('keeps the last known balance when a refresh fails', async () => {
    useWalletStore.getState().setBalance(40);
    vi.spyOn(customerApi, 'wallet').mockRejectedValue(new Error('offline'));
    await useWalletStore.getState().refresh();
    expect(useWalletStore.getState().balance).toBe(40);
  });
});
