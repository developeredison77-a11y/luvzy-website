import { create } from 'zustand';
import { customerApi, type WalletPaymentsInfo } from '../services/customerApi';

type WalletStore = {
  /** Server-reported coin balance; null until the first successful GET /wallet. */
  balance: number | null;
  payments: WalletPaymentsInfo | null;
  refresh: () => Promise<void>;
  setBalance: (balance: number) => void;
  reset: () => void;
};

// `epoch` changes on sign-out so a late response never lands in another session; `version` changes whenever a
// fresher balance arrives from a purchase or call response so an older GET /wallet cannot overwrite it.
let epoch = 0;
let version = 0;
let pending: { promise: Promise<void>; version: number } | null = null;

export const useWalletStore = create<WalletStore>()((set) => ({
  balance: null,
  payments: null,
  refresh: () => {
    if (pending && pending.version === version) return pending.promise;
    const startedEpoch = epoch;
    const startedVersion = version;
    const promise: Promise<void> = customerApi.wallet()
      .then(({ data }) => {
        if (epoch !== startedEpoch) return;
        set(version === startedVersion ? { balance: data.balance, payments: data.payments } : { payments: data.payments });
      })
      .catch(() => undefined)
      .finally(() => { if (pending?.promise === promise) pending = null; });
    pending = { promise, version: startedVersion };
    return promise;
  },
  setBalance: (balance) => { version += 1; set({ balance }); },
  reset: () => { epoch += 1; version += 1; pending = null; set({ balance: null, payments: null }); },
}));
