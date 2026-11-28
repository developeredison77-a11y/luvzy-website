import { create } from 'zustand';
import { initialState } from '../mocks/fixtures';
import type { DemoState, Profile } from '../types/models';

type DemoStore = DemoState & {
  authStatus: 'checking' | 'authenticated' | 'anonymous';
  signIn: (profile?: Partial<Profile>) => void;
  signOut: () => void;
  updateProfile: (profile: Profile) => void;
  setOnline: (online: boolean | null) => void;
  reset: () => void;
};

export const useDemoStore = create<DemoStore>()((set) => ({
  ...initialState,
  authStatus: 'checking',
  signIn: (profile = {}) => set(() => ({ signedIn: true, authStatus: 'authenticated', profile: { ...initialState.profile, ...profile } })),
  signOut: () => set({ signedIn: false, authStatus: 'anonymous', profile: initialState.profile, online: null }),
  updateProfile: (profile) => set({ profile }),
  setOnline: (online) => set({ online }),
  reset: () => set({ ...initialState, signedIn: false, authStatus: 'anonymous' }),
}));

export type { DemoStore };
