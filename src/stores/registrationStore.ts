import { create } from 'zustand';

/** A verified phone waiting for profile details. Kept in memory only: history.state and storage survive Back/reload on a shared computer. */
export type PendingRegistration = { phone: string; challengeId: string; token: string };

/** Where a referral code from `?ref=` waits (this tab only) until the member finishes registering. */
export const REFERRAL_CODE_STORAGE_KEY = 'luvzy.referral_code';

/** A referral code as typed or shared: upper case, without spaces or hyphens. */
export function normalizeReferralCode(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[\s-]+/g, '');
}

function readStoredReferral(): string {
  try {
    return normalizeReferralCode(sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY));
  } catch {
    return '';
  }
}

function writeStoredReferral(code: string) {
  try {
    if (code) sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code);
    else sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY);
  } catch {
    // Storage can be blocked: the code then only lives in memory.
  }
}

type RegistrationStore = {
  pending: PendingRegistration | null;
  /** Optional referral code for a new boy account; survives leaving /register (unlike `pending`) until registration succeeds. */
  referralCode: string;
  begin: (pending: PendingRegistration) => void;
  clear: () => void;
  setReferralCode: (code: string) => void;
  clearReferral: () => void;
};

export const useRegistrationStore = create<RegistrationStore>()((set) => ({
  pending: null,
  referralCode: readStoredReferral(),
  begin: (pending) => set({ pending }),
  clear: () => set({ pending: null }),
  setReferralCode: (code) => {
    const normalized = normalizeReferralCode(code);
    writeStoredReferral(normalized);
    set({ referralCode: normalized });
  },
  clearReferral: () => {
    writeStoredReferral('');
    set({ referralCode: '' });
  },
}));
