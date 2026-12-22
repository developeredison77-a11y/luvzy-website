import { create } from 'zustand';
import { initialState } from '../mocks/fixtures';
import type { CallReadiness, DemoState, Profile } from '../types/models';

type DemoStore = DemoState & {
  authStatus: 'checking' | 'authenticated' | 'anonymous';
  signIn: (profile?: Partial<Profile>) => void;
  signOut: () => void;
  updateProfile: (profile: Profile) => void;
  setOnline: (online: boolean | null) => void;
  /** Girl's ring-phone readiness from the server; null while unknown (the 409 on go-online is then the gate). */
  callReadiness: CallReadiness | null;
  setCallReadiness: (readiness: CallReadiness | null) => void;
  reset: () => void;
};

export const useDemoStore = create<DemoStore>()((set) => ({
  ...initialState,
  authStatus: 'checking',
  callReadiness: null,
  signIn: (profile = {}) => set(() => ({ signedIn: true, authStatus: 'authenticated', profile: { ...initialState.profile, ...profile } })),
  signOut: () => set({ signedIn: false, authStatus: 'anonymous', profile: initialState.profile, online: null, callReadiness: null }),
  updateProfile: (profile) => set({ profile }),
  setOnline: (online) => set({ online }),
  setCallReadiness: (callReadiness) => set({ callReadiness }),
  reset: () => set({ ...initialState, signedIn: false, authStatus: 'anonymous', callReadiness: null }),
}));

export type { DemoStore };
