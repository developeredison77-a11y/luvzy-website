import { create } from 'zustand';

/** A verified phone waiting for profile details. Kept in memory only: history.state and storage survive Back/reload on a shared computer. */
export type PendingRegistration = { phone: string; challengeId: string; token: string };

type RegistrationStore = {
  pending: PendingRegistration | null;
  begin: (pending: PendingRegistration) => void;
  clear: () => void;
};

export const useRegistrationStore = create<RegistrationStore>()((set) => ({
  pending: null,
  begin: (pending) => set({ pending }),
  clear: () => set({ pending: null }),
}));
