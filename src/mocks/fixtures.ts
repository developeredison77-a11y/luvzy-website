import type { DemoState } from '../types/models';

export const initialState: DemoState = {
  signedIn: false,
  profile: { name: 'LUVZY Member', age: 26, city: 'Nearby', role: 'boy' },
  online: null,
};

/** Choices offered by the profile editor; members' stored interests outside this list are still shown. */
export const interests = ['Art', 'Books', 'Coffee', 'Fitness', 'Food', 'Movies', 'Music', 'Travel'];
