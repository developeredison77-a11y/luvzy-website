export type Role = 'boy' | 'girl';
/** Why a member is locked out of the member pages: `deactivated` (closed or suspended) or `unverified` (the LUVZY team removed the verification). */
export type AccountLock = 'deactivated' | 'unverified';
export type ContactAction = 'video' | 'audio' | 'chat';

export interface Person {
  id: number;
  /** Website handle for links ("meera-nair-k7x9q2mb"); links fall back to the id when it is missing. */
  handle?: string;
  name: string;
  age: number;
  ageKnown?: boolean;
  city: string;
  bio: string;
  work: string;
  interests: string[];
  photo: string;
  role: Role;
  distance: string;
  availableActions?: ContactAction[];
  coinsPerMinute?: number;
  /** True when the host's call rate is not known to this view; the server confirms it when the call starts. */
  rateUnknown?: boolean;
  audioCoinsPerMinute?: number;
  profileKey?: string;
  verified?: boolean;
  online?: boolean;
  /** Explore: whether I have liked this member (the heart) or sent them interest. */
  liked?: boolean;
  interestSent?: boolean;
}

export type AgeCheck = 'required' | 'restricted' | null;
/** A host's acceptance of the Host Terms & Conditions: `required` until she accepts the current version. */
export interface HostTermsState {
  status: 'accepted' | 'required';
  currentVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
}

export interface Profile {
  id?: number;
  name: string;
  age: number;
  city: string;
  role: Role;
  photo?: string;
  /** A girl whose profile the LUVZY team has not verified yet: she only sees the waiting page (/verification-pending). */
  verificationPending?: boolean;
  /** Set while the account is locked: the member only sees the Deactivated or Unverified page and can contact support. */
  accountLock?: AccountLock | null;
  /** Host Terms acceptance (girls only; null/absent for everyone else). `required` also sends her to /verification-pending. */
  /** 18+ check from the server: `required` (confirm date of birth) or `restricted` (under 18). */
  ageCheck?: AgeCheck;
  memberTerms?: import('../services/customerApi').MemberTermsPayload | null; hostTerms?: HostTermsState | null;
}

/** Why a girl's phone cannot ring for calls yet (server-reported; website calling is parked, so calls only ring in the Android app). */
export type CallReadinessReason = 'no_device' | 'notifications_denied' | 'call_alerts_blocked';
export type CallReadiness = { ready: boolean; reason: CallReadinessReason | null };

export interface DemoState {
  signedIn: boolean;
  profile: Profile;
  /** Server-reported presence (girls only can change it); null until it has been read from the API. */
  online: boolean | null;
}
