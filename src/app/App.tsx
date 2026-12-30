import { Fragment, Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, ArrowUpDown, BadgeCheck, Ban, Bell, BookOpen, CalendarDays, Check, CheckCheck, ChevronDown, ChevronRight, CreditCard, CircleHelp, CloudUpload, Crown, Flame, Gift, Clock3, Compass, Coins, Eye, EyeOff, FileText, Flag, Headphones, Heart, HeartHandshake, ChartNoAxesColumn, Image as ImageIcon, Info, Landmark, Briefcase, Camera, ChefHat, ChevronLeft, ShieldAlert, Lock, Hourglass, LifeBuoy, UserRoundCheck, Coffee, Dumbbell, Film, Flower2, Gamepad2, Mic, Mountain, Music, Palette, PawPrint, PenLine, Plane, Shirt, Trophy, Utensils, Home, Mail, ShieldCheck, SquarePlay, UserRoundX, Layers3, LockKeyhole, LogOut, MapPin, Megaphone, MessageCircle, MoreHorizontal, Pencil, Phone, Play, Plus, RefreshCw, Search, Send, Settings, Shield, SlidersHorizontal, Sparkles, Star, Trash2, Upload, UserRound, UsersRound, Video, Wallet, X, Zap, MessageCircleOff, ShieldOff, CircleX, CircleCheck } from 'lucide-react';
import { interests } from '../mocks/fixtures';
import { useDemoStore } from '../stores/demoStore';
import { normalizeReferralCode, useRegistrationStore } from '../stores/registrationStore';
import { useWalletStore } from '../stores/walletStore';
import type { AccountLock, AgeCheck, CallReadinessReason, ContactAction, HostTermsState, Person, Profile, Role } from '../types/models';
import { ageFromDateOfBirth } from '../utils/validation';
import { previewWithdrawalFee } from '../utils/withdrawalFee';
import { reveal } from '../utils/reveal';
import { bonusPercent, coinPackTiers } from '../utils/coinPacks';
import { TextWithLinks, ENGLISH_LOCALE, englishText, formatDate, formatNumber, formatRelative, type MessageKey, type TranslateFn } from '../text';
import { acceptAttribute, fileKind, formatArticle, formatLabel, formatLabels, megabytes, resolveLimits } from '../services/uploadLimits';
import { ApiRequestError, SESSION_ENDED_EVENT, holdSessionEnd, isAccountClosing, VERIFICATION_PENDING_EVENT, backendAssetUrl, customerApi, isUploadCancelled, showToast, type ActionToast, type BlockedProfile, type SafetyReportCategory, type BlockScope, type ActiveProfile, type CallPayload, type CallType, type ChatAllowance, type ChatConversation, type ChatParticipant, type ChatMessageRecord, type Customer, type ExploreProfileRecord, type HomeProfile, type ReceivedLikeProfile, type HomeStory, type HomeStoryComment, type HomeStorySettings, type HostEarningsChart, type HostEarningsMetric, type HostPayoutAccount, type HostWithdrawalEligibility, type HostWithdrawalRecord, type InboxNotification, type NotificationTab, type CoinPackage, type CurrentHostPlan, type HostPlan, type SpotlightBooking, type SpotlightSettings, type WalletOrder, type WalletOrderStatus, type WalletInsightsSummary, type WalletTransaction, type CommunicationSettings } from '../services/customerApi';
import { notificationLinkToPath } from '../utils/notificationLinks';
import { PLAY_STORE_URL, androidAppIntentUrl, isAndroid } from '../config/appLinks';
import { loadRazorpay, checkoutLogo, CHECKOUT_THEME } from '../services/razorpay';
import { useAppStatusStore, useAppStatusSync } from '../services/appStatus';
import { useCallSessionStore } from '../services/callSession';
import MaintenancePage from './MaintenancePage';
import PlayStoreBanner from './PlayStoreBanner';
import { connectRealtime, isRealtimeConnected, useRealtimeRefresh } from '../services/realtime';
import type { ContactPrefill } from './ContactUsPage';
import { CONTACT_REFERENCE } from './contactReference';
import { ModalPortal } from './dialog';
import { AcceptTermsPrompt } from './AcceptTermsPage';
import { useDialogAccessibility } from './useDialogAccessibility';
import { MaybeSkeleton, SkeletonScope } from './SkeletonScope';
import { PageLoadingFallback, SessionChecking } from './PageLoadingFallback';
import { clearSessionHint, useRestoringSession, writeSessionHint } from './sessionHint';
import { SKELETON_EARNINGS_AMOUNT, SKELETON_EARNINGS_CHART, SKELETON_ELIGIBILITY_CHECKS, SKELETON_IMAGE, skeletonActiveProfiles, skeletonBlocked, skeletonCalls, skeletonChatMessages, skeletonCoinPacks, skeletonOrders, skeletonTransactions, skeletonConversation, skeletonConversations, skeletonLikes, skeletonMemberDetail, skeletonPeople, skeletonHostPlans, skeletonNotifications, skeletonPickRows, skeletonStoryGroups, skeletonWithdrawals } from './skeletonData';
import { rememberStoriesEnabled, storiesLastKnownEnabled } from './storiesVisibility';
import './shared-site-chrome.css';
import './chats.css';
import './earnings.css';
import './safety-center.css';
import './member-profile.css';
import './verification-pending.css';

// Standalone pages load on demand so their code is not part of the main bundle.
const PAGE_LOADERS = {
  spotlight: () => import('./FeaturedSpotlightPage'),
  privacy: () => import('./PrivacyPolicyPage'),
  terms: () => import('./TermsOfServicePage'),
  help: () => import('./HelpFAQPage'),
  guidelines: () => import('./CommunityGuidelinesPage'),
  deleteAccount: () => import('./DeleteAccountPage'),
  childSafety: () => import('./ChildSafetyStandardsPage'),
  ratings: () => import('./HostRatingsPage').then((module) => ({ default: module.HostRatingsPage })),
  contact: () => import('./ContactUsPage'),
  referrals: () => import('./ReferralsPage').then((module) => ({ default: module.ReferralsPage })),
};
const FeaturedSpotlightPage = lazy(PAGE_LOADERS.spotlight);
const PrivacyPolicyPage = lazy(PAGE_LOADERS.privacy);
const ChildSafetyStandardsPage = lazy(PAGE_LOADERS.childSafety);
const TermsOfServicePage = lazy(PAGE_LOADERS.terms);
const HelpFAQPage = lazy(PAGE_LOADERS.help);
const CommunityGuidelinesPage = lazy(PAGE_LOADERS.guidelines);
const DeleteAccountPage = lazy(PAGE_LOADERS.deleteAccount);
const HostRatingsPage = lazy(PAGE_LOADERS.ratings);
const ContactUsPage = lazy(PAGE_LOADERS.contact);
const ReferralsPage = lazy(PAGE_LOADERS.referrals);
/** Downloads the lazy pages' code once the app is idle, so their loading fallback practically never shows. Failures are ignored: the page loads on demand as before. */
function prefetchLazyPages() {
  const run = () => { for (const load of Object.values(PAGE_LOADERS)) void load().catch(() => undefined); };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 4000 });
  else window.setTimeout(run, 1500);
}
/** Shown while a lazy page's own code is on its way: a neutral page-shaped skeleton. */
const pageLoadingFallback = <PageLoadingFallback />;
// Pages shown on their own, outside the member routes; maintenance keeps them reachable.
const STANDALONE_PATHS = new Set(['/privacy-policy', '/terms', '/help', '/community-guidelines', '/delete-account', '/child-safety-standards']);
const EXPLORE_PAGE_SIZE = 24;
const noop = () => undefined;
/** Home hero front card: a sample member of the profile type the viewer meets (boys see a woman, girls a man). */
const HOME_HERO_FRONT_IMAGE: Record<'boy' | 'girl', string> = { boy: '/images/users/default/girl_portrait.webp', girl: '/images/users/default/boy_portrait.webp' };
/** How many of the newest "Liked you" members the Home page shows. */
const HOME_LIKED_YOU_COUNT = 6;
const HOME_ACTIVE_PROFILE_SKELETON_COUNT = 6;
const HOME_STORY_SKELETON_COUNT = 6;
const randomCallPlaceholder: Person = {
  id: 0, name: 'Available host', age: 0, city: '', bio: '', work: '', interests: [],
  photo: '', role: 'girl', distance: '',
};
const profilePhotos = {
  boy: Array.from({ length: 38 }, (_, index) => `/images/users/men/man_${String(index + 1).padStart(3, '0')}.webp`),
  girl: Array.from({ length: 41 }, (_, index) => `/images/users/women/wome_${String(index + 1).padStart(3, '0')}.webp`),
} satisfies Record<Role, string[]>;
/** A boy whose next pack cannot start while coin spending is paused: nothing can be sent. */
function packStartBlocked(messaging: ChatAllowance) {
  return !messaging.unlimited && messaging.pack_start_blocked === true && messaging.remaining === 0;
}
/** Pay-on-completion: 'paused' while coin spending is paused, 'recharge' when the balance does not cover the pack's charging message, else null. */
function chatChargeState(messaging: ChatAllowance): 'paused' | 'recharge' | null {
  if (messaging.unlimited) return null;
  if (packStartBlocked(messaging)) return 'paused';
  if (messaging.next_charge_coins == null) return null;
  if (messaging.spending_paused) return 'paused';
  return messaging.can_afford_next_charge === false ? 'recharge' : null;
}

function fallbackProfilePhoto(name: string, role: Role) {
  const photos = profilePhotos[role];
  const hash = Array.from(name).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 0);
  return photos[hash % photos.length];
}
function currentDateInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
/** Earnings is for girls only; Explore is for boys only (girls browse boys from Home, Likes and Matches). */
function navLinkVisible(path: string, role: Role | undefined) {
  if (path === '/earnings') return role === 'girl';
  if (path === '/explore') return role !== 'girl';
  if (path === '/referrals') return role === 'boy';
  return true;
}
const menu = [
  ['/home', 'common.nav.home', Home], ['/explore', 'common.nav.explore', Compass], ['/likes', 'common.nav.liked_you', Heart], ['/matches', 'common.nav.matches', HeartHandshake],
  ['/chats', 'common.nav.chats', MessageCircle], ['/calls', 'common.nav.calls', Video], ['/earnings', 'common.nav.earnings', Star],
] as const;
const allLinks = [
  ['/home', 'common.nav.home'], ['/explore', 'common.nav.explore_people'], ['/likes', 'common.nav.liked_you'],
  ['/matches', 'common.nav.matches'], ['/chats', 'common.nav.chats'], ['/calls', 'common.nav.calls'],
  ['/earnings', 'common.nav.earnings'], ['/wallet', 'common.nav.coin_packages'], ['/referrals', 'common.nav.referrals'], ['/featured-spotlight', 'common.nav.featured_spotlight'], ['/notifications', 'common.nav.notifications'],
  ['/profile', 'common.nav.my_profile'], ['/settings', 'common.nav.settings'], ['/safety', 'common.nav.safety_center'], ['/safety#blocked-profiles', 'common.nav.blocked_profiles'], ['/help', 'common.nav.help_faq'], ['/contact-us', 'common.nav.contact_us'],
] as const;
/** Browser-tab names for pages without a dedicated title (English shows them lowercase, as the route name). */
const PAGE_NAME_KEYS: Record<string, MessageKey> = {
  home: 'common.page_name.home', explore: 'common.page_name.explore', likes: 'common.page_name.likes', matches: 'common.page_name.matches', online: 'common.page_name.online',
  calls: 'common.page_name.calls', earnings: 'common.page_name.earnings', wallet: 'common.page_name.wallet', notifications: 'common.page_name.notifications', profile: 'common.page_name.profile',
  edit: 'common.page_name.edit', settings: 'common.page_name.settings', safety: 'common.page_name.safety', login: 'common.page_name.login', register: 'common.page_name.register',
  'featured-spotlight': 'common.page_name.featured_spotlight', referrals: 'common.page_name.referrals', 'host-plans': 'common.page_name.host_plans',
};
function customerProfile(user: Customer) {
  return {
    id: user.id,
    name: user.name,
    // 0 = not known: nothing is shown rather than a made-up age.
    age: user.date_of_birth ? ageFromDateOfBirth(user.date_of_birth) ?? 0 : 0,
    city: user.city ?? 'Nearby',
    role: user.profile_type ?? 'boy',
    photo: user.photo ?? undefined,
    verificationPending: user.verification_status === 'pending',
    accountLock: user.account_lock ?? null,
    ageCheck: user.age_check ?? null,
    hostTerms: hostTermsFrom(user.host_terms),
    memberTerms: user.member_terms ?? null,
  };
}
function hostTermsFrom(hostTerms: Customer['host_terms']): HostTermsState | null {
  return hostTerms ? { status: hostTerms.status, currentVersion: hostTerms.current_version, acceptedVersion: hostTerms.accepted_version, acceptedAt: hostTerms.accepted_at } : null;
}
const sameHostTerms = (a: HostTermsState | null | undefined, b: HostTermsState | null | undefined) => (a ?? null) === (b ?? null)
  || (!!a && !!b && a.status === b.status && a.currentVersion === b.currentVersion && a.acceptedVersion === b.acceptedVersion && a.acceptedAt === b.acceptedAt);
/** A girl who has to accept the (updated) Host Terms before she can use the member pages. */
const hostTermsRequired = (profile: Profile) => profile.role === 'girl' && profile.hostTerms?.status === 'required';
/** A locked account (deactivated, or verification removed by the team): the member only sees the matching lock page and support. */
const accountLocked = (profile: Profile) => profile.accountLock === 'deactivated' || profile.accountLock === 'unverified';
/** The page a gated member belongs on: a lock page when the account is locked, else an 18+ page, else the waiting page. */
const gatePath = (profile: Profile) => profile.accountLock === 'deactivated' ? '/account-deactivated' : profile.accountLock === 'unverified' ? '/account-unverified'
  : profile.ageCheck === 'required' ? '/confirm-date-of-birth' : profile.ageCheck === 'restricted' ? '/age-restricted' : '/verification-pending';
/** Members who only see one gate page: a locked account, an 18+ check, a girl waiting for verification, or one who must accept the Host Terms. */
const accountGated = (profile: Profile) => accountLocked(profile) || Boolean(profile.ageCheck) || profile.verificationPending === true || hostTermsRequired(profile);


/** Sign-in and registration show their messages inline on the form, so they never show toasts. */
const TOAST_FREE_PATHS = new Set(['/login', '/register']);

/** How long a toast stays; its countdown bar runs for the same time. */
const TOAST_DURATION_MS = 4500;

function ToastHost() {
  const [toast, setToast] = useState<ActionToast | null>(null);
  // Each toast gets a fresh id so its countdown bar restarts even when the same text is shown twice.
  const [toastId, setToastId] = useState(0);
  const timeoutRef = useRef<number | null>(null);
  const { pathname } = useLocation();
  const toastsAllowed = !TOAST_FREE_PATHS.has(pathname.replace(/\/+$/, '') || '/');
  const toastsAllowedRef = useRef(toastsAllowed);
  toastsAllowedRef.current = toastsAllowed;
  // Arriving on sign-in or registration also clears a toast left over from the previous page.
  useEffect(() => { if (!toastsAllowed) setToast(null); }, [toastsAllowed]);
  useEffect(() => {
    const show = (event: Event) => {
      if (!toastsAllowedRef.current) return;
      const custom = event as CustomEvent<ActionToast>;
      setToast(custom.detail);
      setToastId((id) => id + 1);
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => setToast(null), TOAST_DURATION_MS);
    };
    window.addEventListener('luvzy:toast', show);
    return () => {
      window.removeEventListener('luvzy:toast', show);
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);
  const urgent = toast?.type === 'warning' || toast?.type === 'error';
  const ToastIcon = toast?.type === 'success' ? CircleCheck : toast?.type === 'info' ? Info : toast?.type === 'error' ? CircleX : AlertTriangle;
  return <div className={`toast ${toast ? 'show' : ''} ${toast?.type ?? ''}`} role={urgent ? 'alert' : 'status'} aria-live={urgent ? 'assertive' : 'polite'}>
    {toast && <><span className="toast-icon" aria-hidden="true"><ToastIcon size={24} strokeWidth={2.2} /></span><span className="toast-copy"><strong>{toast.title}</strong><span>{toast.message}</span></span><button type="button" className="toast-dismiss" aria-label={"Dismiss notification"} onClick={() => setToast(null)}><X size={18} /></button><span className="toast-progress" aria-hidden="true"><i key={toastId} style={{ animationDuration: `${TOAST_DURATION_MS}ms` }} /></span></>}
  </div>;
}


/** Sent to boys when a girl comes online; `data.member_id` is her id. */
const MEMBER_ONLINE_NOTIFICATION = 'member_online';
/** How often live counts (notifications, unread chats) re-check while the realtime connection is down. */
const LIVE_FALLBACK_POLL_MS = 3_000;
/**
 * Tells the header's unread chat count that messages were just read: `justRead` drops it at once (opening a chat),
 * without it the count is re-checked from the server (after the read is saved).
 */
function announceChatRead(justRead = 0) {
  window.dispatchEvent(new CustomEvent('luvzy:chat-read', { detail: { justRead } }));
}
/** Even with realtime connected, live counts re-check this often in case a signal was missed. */
const LIVE_SAFETY_CHECK_MS = 30_000;
/** Explore lists re-check this often while realtime is down (lists are heavier than counts). */
const EXPLORE_FALLBACK_POLL_MS = 10_000;
const INBOX_COUNT_CHANGED = 'luvzy:inbox-count-changed';

/** Ticks on my own chat messages: one = sent, two grey = delivered to their app or site, two blue = read. */
function MessageTicks({ message }: { message: { read_at: string | null; delivered_at?: string | null } }) {
  const state = message.read_at ? 'read' : message.delivered_at ? 'delivered' : 'sent';
  const label = state === 'read' ? "Read" : state === 'delivered' ? "Delivered" : "Sent";
  return <span className={`nc-chat-ticks is-${state}`} role="img" aria-label={label} title={label}>{state === 'sent' ? <Check size={14} aria-hidden="true" /> : <CheckCheck size={14} aria-hidden="true" />}</span>;
}

/** "Meera, 24", or just the name when the age is not shown (boys) or unknown. */
function nameWithAge(person: { name: string; age?: number | null; ageKnown?: boolean }) {
  return person.ageKnown === false || !person.age ? person.name : `${person.name}, ${person.age}`;
}
/** Link to a member's profile: `/u/{handle}` ("meera-nair-k7x9q2mb"), or the id when an older API sent no handle. */
function memberPath(member: { id?: number | null; handle?: string | null }) {
  return `/u/${encodeURIComponent(member.handle || String(member.id ?? ''))}`;
}
/** Link to the chat with a member: `/chats/{handle}` (or id). */
function chatPath(member: { id?: number | null; handle?: string | null }) {
  return `/chats/${encodeURIComponent(member.handle || String(member.id ?? ''))}`;
}
/** True when a URL reference (handle, bare code or id) points at this member. */
function memberRefMatches(member: { id: number; handle?: string | null }, reference: string) {
  if (/^\d+$/.test(reference)) return member.id === Number(reference);
  const code = (value: string) => value.toLowerCase().split('-').pop() ?? '';
  return Boolean(member.handle) && code(member.handle!) === code(reference);
}
const MEMBER_REF_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

/** Signs out on the server first, so a failed request never shows a signed-out screen over a live session. */
function useSignOut() {
  const { signOut } = useDemoStore();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const busy = useRef(false);
  const run = useCallback(async () => {
    if (busy.current) return false;
    busy.current = true; setSigningOut(true);
    try {
      await customerApi.logout();
      signOut();
      navigate('/');
      return true;
    } catch (cause) {
      showToast({ type: 'warning', title: "Could not sign out", message: cause instanceof Error && cause.message ? cause.message : "Sign out failed. You are still signed in." });
      return false;
    } finally {
      busy.current = false; setSigningOut(false);
    }
  }, [navigate, signOut]);
  return { signingOut, signOutNow: run };
}

/** The API's 403 for a member under 18 on Stories: its `code`, or (until every API sends one) its old English message. */
const isStoriesAgeRestricted = (error: unknown) => error instanceof ApiRequestError && error.status === 403 && (error.code === 'stories_age_restricted' || error.message.includes('18 or over'));

function MaintenanceRoute({ signedIn }: { signedIn: boolean }) {
  const { signingOut, signOutNow } = useSignOut();
  return <MaintenancePage signedIn={signedIn} signingOut={signingOut} onSignOut={() => void signOutNow()} />;
}

function App() {
  const t = englishText;
  useAppStatusSync();
  useEffect(() => { prefetchLazyPages(); }, []);
  const { signedIn, signIn, signOut, profile } = useDemoStore();
  // Remember what kind of member is signed in, so the next page load can show the signed-in layout while the session is restored.
  const authState = useDemoStore((state) => state.authStatus);
  useEffect(() => {
    if (authState === 'authenticated') writeSessionHint(profile.role);
    else if (authState === 'anonymous') clearSessionHint();
  }, [authState, profile.role]);
  // A girl waiting for verification (or who must accept the Host Terms) only sees that page: nothing that needs the member APIs runs for her.
  const verificationPending = signedIn && accountGated(profile);
  const memberActive = signedIn && !verificationPending;
  const location = useLocation();
  const navigate = useNavigate();
  // A verified-phone registration token lives only while the member is on /register: any other page abandons it.
  const clearRegistration = useRegistrationStore((state) => state.clear);
  useEffect(() => { if (location.pathname !== '/register') clearRegistration(); }, [location.pathname, clearRegistration]);
  const [unreadChats, setUnreadChats] = useState<number | null>(null);
  const chatUnreadRequest = useRef<AbortController | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(isRealtimeConnected);
  const isPrivacyPolicy = location.pathname === '/privacy-policy';
  const isTermsOfService = location.pathname === '/terms';
  const refreshUnreadChats = useCallback(() => {
    chatUnreadRequest.current?.abort();
    chatUnreadRequest.current = null;
    if (!memberActive) {
      setUnreadChats(0);
      return;
    }

    const controller = new AbortController();
    chatUnreadRequest.current = controller;
    void customerApi.chatUnreadCount(controller.signal)
      .then(({ unread_count }) => {
        if (!controller.signal.aborted) setUnreadChats(unread_count);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnreadChats((current) => current ?? 0);
      });
  }, [memberActive]);
  useRealtimeRefresh(['chat'], refreshUnreadChats);
  useEffect(() => {
    const onChatRead = (event: Event) => {
      const justRead = (event as CustomEvent<{ justRead?: number }>).detail?.justRead ?? 0;
      if (justRead > 0) setUnreadChats((current) => current === null ? current : Math.max(0, current - justRead));
      else refreshUnreadChats();
    };
    window.addEventListener('luvzy:chat-read', onChatRead);
    return () => window.removeEventListener('luvzy:chat-read', onChatRead);
  }, [refreshUnreadChats]);
  useEffect(() => {
    refreshUnreadChats();
    return () => {
      chatUnreadRequest.current?.abort();
      chatUnreadRequest.current = null;
    };
  }, [signedIn, profile.id, refreshUnreadChats]);
  useEffect(() => {
    const handleRealtimeStatus = (event: Event) => setRealtimeConnected(Boolean((event as CustomEvent<{ connected?: boolean }>).detail?.connected));
    window.addEventListener('luvzy:realtime-status', handleRealtimeStatus);
    return () => window.removeEventListener('luvzy:realtime-status', handleRealtimeStatus);
  }, []);
  useEffect(() => {
    if (!memberActive) return;
    // Realtime updates the unread chat count at once; without it, re-check every few seconds (and now and then
    // even when connected), plus whenever the tab becomes visible, so it never needs a page reload.
    let lastChecked = Date.now();
    const check = () => { lastChecked = Date.now(); refreshUnreadChats(); };
    const fallbackTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!realtimeConnected || Date.now() - lastChecked >= LIVE_SAFETY_CHECK_MS) check();
    }, LIVE_FALLBACK_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(fallbackTimer); document.removeEventListener('visibilitychange', onVisible); };
  }, [memberActive, realtimeConnected, refreshUnreadChats]);
  // While website maintenance blocks the session check the member stays "checking" (not signed out); the check runs again once maintenance ends.
  const maintenanceActive = useAppStatusStore((state) => state.maintenance.enabled);
  const wasBlockedByMaintenance = useRef(false);
  useEffect(() => {
    if (maintenanceActive && wasBlockedByMaintenance.current) return;
    let current = true;
    void customerApi.me()
      .then(({ user }) => {
        if (current && useDemoStore.getState().authStatus === 'checking') { signIn(customerProfile(user)); }
      })
      .catch((cause: unknown) => {
        if (cause instanceof ApiRequestError && cause.code === 'website_maintenance') { wasBlockedByMaintenance.current = true; return; }
        if (current && useDemoStore.getState().authStatus === 'checking') signOut();
      });
    return () => { current = false; };
  }, [signIn, signOut, maintenanceActive]);
  useEffect(() => {
    if (!signedIn || !profile.id) return;
    let disposed = false;
    let disconnect: () => void = () => undefined;
    // While she waits for verification only her own channel is joined (it tells her when she is verified).
    void connectRealtime(profile.id, profile.role, { audience: !verificationPending }).then((cleanup) => {
      if (disposed) cleanup();
      else disconnect = cleanup;
    });
    return () => {
      disposed = true;
      disconnect();
    };
  }, [signedIn, profile.id, profile.role, verificationPending]);
  useEffect(() => {
    // Whether the member waits for verification can change at any time (an admin verifies her, or removes it): re-read
    // the account when the server says so (realtime `account`, or a 403 `verification_pending` from any request).
    // A trigger that arrives while a check is running (e.g. the approval signal during a check that started just
    // before it) runs one more check afterwards, so a stale answer can never swallow it.
    let inFlight = false;
    let again = false;
    const refreshAccount = () => {
      if (useDemoStore.getState().authStatus !== 'authenticated') return;
      if (inFlight) { again = true; return; }
      inFlight = true;
      void customerApi.me()
        .then(({ user }) => {
          const state = useDemoStore.getState();
          if (state.authStatus !== 'authenticated' || state.profile.id !== user.id) return;
          const pending = user.verification_status === 'pending';
          const hostTerms = hostTermsFrom(user.host_terms);
          const accountLock = user.account_lock ?? null;
          const memberTerms = user.member_terms ?? null;
          const ageCheck = user.age_check ?? null;
          const ageChanged = ageCheck !== (state.profile.ageCheck ?? null);
          const termsChanged = JSON.stringify(memberTerms) !== JSON.stringify(state.profile.memberTerms ?? null);
          const pendingChanged = pending !== (state.profile.verificationPending === true);
          const lockChanged = accountLock !== (state.profile.accountLock ?? null);
          // An approved profile picture arrives as a new versioned URL; every avatar reads it from the profile, so it updates without a reload.
          const photo = user.photo ?? undefined;
          const photoChanged = photo !== state.profile.photo;
          if (!pendingChanged && !lockChanged && !photoChanged && !termsChanged && !ageChanged && sameHostTerms(state.profile.hostTerms, hostTerms)) return;
          state.updateProfile({ ...state.profile, verificationPending: pending, accountLock, ageCheck, hostTerms, memberTerms, photo });
          // No toast: verification, Host Terms and the account lock change only through an admin, and admin changes never toast the member.
          // The page she lands on (a lock page, the waiting page, or Home) shows the new state.
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
          if (again) { again = false; refreshAccount(); }
        });
    };
    const onRealtime = (event: Event) => {
      const resources = (event as CustomEvent<{ resources?: string[] }>).detail?.resources ?? [];
      if (resources.includes('*') || resources.includes('account')) refreshAccount();
    };
    window.addEventListener(VERIFICATION_PENDING_EVENT, refreshAccount);
    window.addEventListener('luvzy:realtime', onRealtime);
    window.addEventListener('luvzy:account-check', refreshAccount);
    return () => {
      window.removeEventListener(VERIFICATION_PENDING_EVENT, refreshAccount);
      window.removeEventListener('luvzy:realtime', onRealtime);
      window.removeEventListener('luvzy:account-check', refreshAccount);
    };
  }, []);
  useEffect(() => {
    const refreshSharedData = (event: Event) => {
      if (accountGated(useDemoStore.getState().profile)) return;
      const resources = (event as CustomEvent<{ resources?: string[] }>).detail?.resources ?? [];
      if (resources.includes('*') || ['wallet', 'calls', 'earnings'].some((resource) => resources.includes(resource))) {
        void useWalletStore.getState().refresh();
      }
      if (resources.includes('*') || resources.includes('notifications')) window.dispatchEvent(new Event('luvzy:inbox-updated'));
    };
    window.addEventListener('luvzy:realtime', refreshSharedData);
    return () => window.removeEventListener('luvzy:realtime', refreshSharedData);
  }, []);
  useEffect(() => {
    // A 401 after sign-in means the session is gone or the account was suspended/closed: drop local state once.
    const sessionEnded = () => {
      if (useDemoStore.getState().authStatus !== 'authenticated') return;
      // This device is closing its own account: the delete page signs out and shows its confirmation itself. The end is
      // held, so a closure that fails (an admin may have suspended the account meanwhile) still signs out.
      if (isAccountClosing()) { holdSessionEnd(); return; }
      signOut();
      useWalletStore.getState().reset();
      // No toast: a forced sign-out comes from an admin action (suspension, removed verification, ended sessions) or the
      // server, and admin changes never toast the member.
      navigate('/', { replace: true });
    };
    window.addEventListener(SESSION_ENDED_EVENT, sessionEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, sessionEnded);
  }, [signOut, navigate]);
  useEffect(() => {
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1));
      const scrollToTarget = () => {
        const target = document.getElementById(id);
        target?.scrollIntoView({ behavior: 'instant' });
        return target !== null;
      };
      if (scrollToTarget()) return;
      // A page that loads on demand draws its sections a moment later: scroll once the target appears.
      const observer = new MutationObserver(() => { if (scrollToTarget()) stop(); });
      const timer = window.setTimeout(() => stop(), 5000);
      const stop = () => { observer.disconnect(); window.clearTimeout(timer); };
      observer.observe(document.body, { childList: true, subtree: true });
      return stop;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.hash, location.pathname]);
  useEffect(() => {
    const isHelp = location.pathname === '/help';
    const isCommunityGuidelines = location.pathname === '/community-guidelines';
    const isDeleteAccount = location.pathname === '/delete-account';
    const isChildSafety = location.pathname === '/child-safety-standards';
    const slug = location.pathname.split('/').filter(Boolean).at(-1);
    const pageName = slug === undefined ? "Chat, Call, Connect" : Object.hasOwn(PAGE_NAME_KEYS, slug) ? t(PAGE_NAME_KEYS[slug]) : slug.replace(/-/g, ' ');
    document.title = isChildSafety ? "Child Safety Standards · LUVZY" : isDeleteAccount ? "Delete Account · LUVZY" : isCommunityGuidelines ? "Community Guidelines · LUVZY" : isHelp ? "Help & FAQ · LUVZY" : isPrivacyPolicy ? "Privacy Policy · LUVZY" : isTermsOfService ? "Terms of Service · LUVZY" : /^\/chats\//.test(location.pathname) ? "Chats · LUVZY" : /^\/contact-us(\/|$)/.test(location.pathname) ? "Contact us · LUVZY" : location.pathname === '/confirm-date-of-birth' ? `${t('age_check.required.title')} · LUVZY` : location.pathname === '/age-restricted' ? `${t('age_check.restricted.title')} · LUVZY` : location.pathname === '/verification-pending' ? "Verification pending · LUVZY" : location.pathname === '/account-deactivated' ? "Account deactivated · LUVZY" : location.pathname === '/account-unverified' ? "Account unverified · LUVZY" : /^\/(u|home\/profile|profile)\/[^/]+/.test(location.pathname) ? "Profile · LUVZY" : t('common.title.page', { page: pageName });
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = isChildSafety ? "Read LUVZY’s standards against child sexual abuse and exploitation." : isDeleteAccount ? "Learn about account deletion and review the available steps for your LUVZY account." : isCommunityGuidelines ? "Read LUVZY’s community standards for respectful, authentic and safer connections." : isHelp ? "Find answers about your LUVZY account, connections, Coins, safety and more." : isPrivacyPolicy ? "Review LUVZY’s draft Privacy Policy and how the service handles personal information." : isTermsOfService ? "Read LUVZY’s Terms of Service, including account, safety, privacy and purchase terms." : "LUVZY — chat, call, connect.";
  }, [isPrivacyPolicy, isTermsOfService, location.pathname, t]);
  const standalonePage = isPrivacyPolicy ? <PrivacyPolicyPage />
    : isTermsOfService ? <TermsOfServicePage />
      : location.pathname === '/help' ? <HelpFAQPage />
        : location.pathname === '/community-guidelines' ? <CommunityGuidelinesPage />
          : location.pathname === '/delete-account' ? <DeleteAccountPage />
          : location.pathname === '/child-safety-standards' ? <ChildSafetyStandardsPage />
            : null;
  // Maintenance replaces every page except the standalone legal/document pages and account deletion; a running call is never cut off.
  const restoringSession = useRestoringSession() !== null;
  const callIdle = useCallSessionStore((state) => state.phase === 'idle');
  // Legal aliases (/privacy, trailing slashes) go to their standalone page first, so maintenance never hides them.
  const trimmedPath = location.pathname.replace(/\/+$/, '') || '/';
  const canonicalLegalPath = trimmedPath === '/privacy' ? '/privacy-policy' : trimmedPath;
  if (canonicalLegalPath !== location.pathname && STANDALONE_PATHS.has(canonicalLegalPath)) {
    return <Navigate to={{ pathname: canonicalLegalPath, search: location.search, hash: location.hash }} replace />;
  }
  if (maintenanceActive && callIdle && !standalonePage) return <>
    <MaintenanceRoute signedIn={signedIn || restoringSession} />
    <ToastHost />
  </>;
  return <div className="app-shell">
    <PlayStoreBanner />
    <Header unreadChats={unreadChats} />
    {standalonePage ? <div className="standalone-page"><Suspense fallback={pageLoadingFallback}>{standalonePage}</Suspense></div> : <main id="main" className="wrap" tabIndex={-1}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/welcome" element={<Navigate to="/" replace />} />
        <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/home" element={<Protected><HomePage /></Protected>} />
        <Route path="/featured-spotlight" element={<Protected><Suspense fallback={pageLoadingFallback}><FeaturedSpotlightPage /></Suspense></Protected>} />
        <Route path="/u/:id" element={<Protected><HomeMemberProfilePage /></Protected>} />
        <Route path="/home/profile/:id" element={<Protected><HomeMemberProfilePage /></Protected>} />
        <Route path="/discover" element={<Navigate to="/explore" replace />} />
        <Route path="/explore" element={<Protected><BoyOnlyExploreRoute /></Protected>} />
        <Route path="/profile/:id" element={<Protected><MemberProfileRedirect /></Protected>} />
        <Route path="/likes" element={<Protected><LikesPage /></Protected>} />
        <Route path="/matches" element={<Protected><ProfileDirectoryPage mode="matches" /></Protected>} />
        <Route path="/online" element={<Protected><ProfileDirectoryPage mode="online" /></Protected>} />
        <Route path="/chats" element={<Protected><ChatsPage /></Protected>} />
        <Route path="/chats/:id" element={<Protected><ChatsPage /></Protected>} />
        <Route path="/calls" element={<Protected><CallsPage /></Protected>} />
        <Route path="/earnings" element={<Protected allowHostTermsLock allowAgeLock><HostOnlyEarningsRoute /></Protected>} />
        <Route path="/ratings" element={<Protected><HostOnlyRoute><Suspense fallback={pageLoadingFallback}><HostRatingsPage /></Suspense></HostOnlyRoute></Protected>} />
        <Route path="/referrals" element={<Protected><BoyOnlyRoute><Suspense fallback={pageLoadingFallback}><ReferralsPage /></Suspense></BoyOnlyRoute></Protected>} />
        <Route path="/wallet" element={<Protected allowAgeLock><WalletPage /></Protected>} />
        <Route path="/coin-packages" element={<Navigate to="/wallet" replace />} />
        <Route path="/host-plans" element={<Protected><HostPlansPage /></Protected>} />
        <Route path="/premium" element={<Navigate to="/wallet" replace />} />
        <Route path="/notifications" element={<Protected allowHostTermsLock><NotificationsPage /></Protected>} />
        <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
        <Route path="/edit" element={<Protected><EditPage /></Protected>} />
        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="/safety" element={<Protected allowHostTermsLock><SafetyPage /></Protected>} />
        <Route path="/contact-us/:reference?" element={<Suspense fallback={pageLoadingFallback}><ContactUsPage /></Suspense>} />
        <Route path="/verification-pending" element={<VerificationPendingRoute />} />
        <Route path="/account-deactivated" element={<AccountLockRoute lock="deactivated" />} />
        <Route path="/account-unverified" element={<AccountLockRoute lock="unverified" />} />
        <Route path="/confirm-date-of-birth" element={<AgeCheckRoute check="required" />} />
        <Route path="/age-restricted" element={<AgeCheckRoute check="restricted" />} />
        <Route path="*" element={<Navigate to={location.pathname.length > 1 && location.pathname.endsWith('/') ? { pathname: location.pathname.replace(/\/+$/, '') || '/', search: location.search, hash: location.hash } : signedIn ? '/home' : '/'} replace />} />
      </Routes>
    </main>}
    <Footer />
    <BottomNav unreadChats={unreadChats} />
    <ToastHost />
    {memberActive && <CallLayer />}
    <AcceptTermsPrompt hidden={standalonePage !== null || !callIdle || accountGated(profile)} />
  </div>;
}

function usePresence() {
  const online = useDemoStore((state) => state.online);
  const setOnline = useDemoStore((state) => state.setOnline);
  const setCallReadiness = useDemoStore((state) => state.setCallReadiness);
  const [ringReason, setRingReason] = useState<CallReadinessReason | null>(null);
  const saving = useRef(false);
  const toggle = useCallback(async () => {
    if (online === null || saving.current) return;
    const next = !online;
    saving.current = true;
    setOnline(next);
    try {
      const result = await customerApi.setPresence(next);
      setOnline(result.online);
    } catch (cause) {
      setOnline(!next);
      if (next && cause instanceof ApiRequestError && cause.status === 409 && cause.code === 'ring_device_required') {
        const reason = (cause.payload as { reason?: unknown } | undefined)?.reason;
        const known: CallReadinessReason = reason === 'notifications_denied' || reason === 'call_alerts_blocked' ? reason : 'no_device';
        setCallReadiness({ ready: false, reason: known });
        setRingReason(known);
        return;
      }
      showToast({ type: 'warning', title: "Status not changed", message: cause instanceof Error && cause.message ? cause.message : "Your online status could not be updated." });
    } finally {
      saving.current = false;
    }
  }, [online, setOnline, setCallReadiness]);
  // Re-reads her readiness from the server (she may have just installed the app); undefined when the read failed.
  const refreshReadiness = useCallback(async () => {
    try {
      const { profile: me } = await customerApi.home();
      setOnline(me.online);
      setCallReadiness(me.call_readiness ?? null);
      return me.call_readiness ?? null;
    } catch {
      return undefined;
    }
  }, [setOnline, setCallReadiness]);
  return { online, toggle, ringReason, openRingDialog: setRingReason, refreshReadiness };
}

/** Asks a girl to confirm before her online status changes; one tap on the confirm button applies it. */
function PresenceConfirmDialog({ goingOnline, onConfirm, onCancel }: { goingOnline: boolean; onConfirm: () => void; onCancel: () => void }) {
  useDialogAccessibility(true, onCancel);
  return <ModalPortal onClick={onCancel}><section className="dialog-card nc-presence-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-presence-confirm-title" aria-describedby="nc-presence-confirm-text" onClick={(event) => event.stopPropagation()}>
    <span className={`nc-presence-confirm-icon ${goingOnline ? 'online' : ''}`} aria-hidden="true"><span className="nc-status-track"><span className="nc-status-thumb" /></span></span>
    <h2 id="nc-presence-confirm-title">{goingOnline ? "Go online?" : "Go offline?"}</h2>
    <p id="nc-presence-confirm-text">{goingOnline ? "Boys will see you in Online Hosts and can call you. They will also be told that you are online now. Answer calls in the LUVZY mobile app." : "You will be hidden from Online Hosts and boys cannot call you until you go online again."}</p>
    <div className="nc-presence-confirm-actions"><button type="button" className="btn outline" onClick={onCancel}>{"Cancel"}</button><button type="button" className={`btn primary ${goingOnline ? 'nc-presence-go-online' : ''}`} onClick={onConfirm}>{goingOnline ? "Go online" : "Go offline"}</button></div>
  </section></ModalPortal>;
}

const RING_PHONE_TEXT: Record<CallReadinessReason, string> = {
  no_device: "Install the LUVZY app on your Android phone, sign in with this account and allow notifications. Calls ring on your phone.",
  notifications_denied: "Allow notifications for LUVZY in your phone settings. Calls ring through notifications.",
  call_alerts_blocked: "Turn on the Incoming calls notification category for LUVZY in your phone settings.",
};

/** Explains why a girl cannot go online from the website yet: calls ring on her phone. No delivery guarantee is promised. */
function RingPhoneRequiredDialog({ reason, onClose }: { reason: CallReadinessReason; onClose: () => void }) {
  useDialogAccessibility(true, onClose);
  return <ModalPortal onClick={onClose}><section className="dialog-card nc-presence-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-ring-phone-title" aria-describedby="nc-ring-phone-text" onClick={(event) => event.stopPropagation()}>
    <h2 id="nc-ring-phone-title">{"Your phone must be ready to go online"}</h2>
    <p id="nc-ring-phone-text">{RING_PHONE_TEXT[reason]}</p>
    <div className="nc-presence-confirm-actions"><button type="button" className="btn outline" onClick={onClose}>{"OK"}</button><a className="btn primary" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={onClose}>{"How to install"}</a></div>
  </section></ModalPortal>;
}

function Header({ unreadChats }: { unreadChats: number | null }) {
  const t = englishText;
  const { signedIn: accountSignedIn, profile: storeProfile } = useDemoStore();
  // While a remembered session is being restored the signed-in header renders as placeholders (see sessionHint.ts), never the signed-out one.
  const restoring = useRestoringSession();
  const profile = restoring ? { ...storeProfile, role: restoring.role, name: 'Member', photo: undefined } : storeProfile;
  // A girl waiting for verification gets a plain header (logo and Sign out): no member links, wallet, bell or status.
  const waitingForVerification = accountSignedIn && accountGated(profile);
  const memberReady = accountSignedIn && !waitingForVerification;
  const signedIn = memberReady || restoring !== null;
  const presence = usePresence();
  const callReadiness = useDemoStore((state) => state.callReadiness);
  // Offline girl whose phone cannot ring yet: the switch is blocked and explained. Going offline always works.
  const phoneNeeded = presence.online === false && callReadiness?.ready === false;
  const walletBalance = useWalletStore((state) => state.balance);
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [presenceConfirmOpen, setPresenceConfirmOpen] = useState(false);
  const { signingOut, signOutNow } = useSignOut();
  const [walletAlertOpen, setWalletAlertOpen] = useState(false);
  const [realUnread, setRealUnread] = useState(0);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const siteMenuRef = useRef<HTMLElement>(null);
  const walletAlertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !siteMenuRef.current?.contains(event.target) && !menuToggleRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);
  useEffect(() => {
    if (!walletAlertOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !walletAlertRef.current?.contains(event.target)) setWalletAlertOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setWalletAlertOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [walletAlertOpen]);
  useEffect(() => {
    if (!memberReady) { setRealUnread(0); return; }
    let lastChecked = 0;
    let lastCount: number | null = null;
    const refresh = () => {
      lastChecked = Date.now();
      void customerApi.inbox().then((data) => {
        setRealUnread(data.meta.unread_count);
        // An open Notifications page reloads (and marks read) when the count changes or anything is still unread.
        if ((lastCount !== null && lastCount !== data.meta.unread_count) || data.meta.unread_count > 0) window.dispatchEvent(new Event(INBOX_COUNT_CHANGED));
        lastCount = data.meta.unread_count;
      }).catch(() => setRealUnread(0));
    };
    refresh();
    window.addEventListener('luvzy:inbox-updated', refresh);
    // Realtime refreshes the bell the moment a notification arrives. While it is not connected the bell checks every
    // few seconds instead, and even when connected it re-checks now and then in case a signal was missed.
    const fallback = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!isRealtimeConnected() || Date.now() - lastChecked >= LIVE_SAFETY_CHECK_MS) refresh();
    }, LIVE_FALLBACK_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('luvzy:inbox-updated', refresh);
      window.clearInterval(fallback);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [memberReady]);
  const shownCoins = walletBalance ?? 0;
  const shownCoinsLabel = restoring ? '1,250' : walletBalance == null ? '—' : formatNumber(walletBalance);
  const role = profile.role;
  const [presenceVersion, setPresenceVersion] = useState(0);
  // The server can change her status too (an admin, or three missed calls in a row): re-read it when told.
  useRealtimeRefresh(['presence', 'account'], () => setPresenceVersion((version) => version + 1));
  useEffect(() => {
    // Presence lives on the server; girls read their current status once per sign-in and after a realtime hint.
    if (!memberReady || role !== 'girl') return;
    let current = true;
    void customerApi.home().then(({ profile: me }) => { if (!current) return; useDemoStore.getState().setOnline(me.online); useDemoStore.getState().setCallReadiness(me.call_readiness ?? null); }).catch(() => undefined);
    return () => { current = false; };
  }, [memberReady, role, presenceVersion]);
  const letter = profile.name.trim().charAt(0).toUpperCase() || 'L';
  const landingHref = (section: string) => location.pathname === '/' ? `#${section}` : `/#${section}`;
  if (waitingForVerification) return <header className="top nc-verify-header" id="header">
    <Link to={gatePath(profile)} className="logo luvzy-header-brand" aria-label={"LUVZY home"}><img className="luvzy-header-logo" src="/images/luvzy_logo.webp" width={606} height={169} alt={"LUVZY · Chat, Call, Connect"} /></Link>
    <div className="top-right"><span className="nc-verify-header-pill">{profile.accountLock === 'deactivated' ? <Lock size={15} aria-hidden="true" /> : profile.accountLock === 'unverified' ? <ShieldAlert size={15} aria-hidden="true" /> : profile.ageCheck ? <CalendarDays size={15} aria-hidden="true" /> : <Hourglass size={15} aria-hidden="true" />} {profile.accountLock === 'deactivated' ? "Account deactivated" : profile.accountLock === 'unverified' ? "Account unverified" : profile.ageCheck ? t('age_check.header_pill') : profile.verificationPending ? "Verification pending" : "Host Terms required"}</span><button type="button" className="nc-verify-header-signout" disabled={signingOut} onClick={() => void signOutNow()}><LogOut size={16} aria-hidden="true" />{signingOut ? "Signing out…" : "Sign out"}</button></div>
  </header>;
  return <header className="top" id="header">
    <Link to={signedIn ? '/home' : '/'} className="logo luvzy-header-brand" aria-label={"LUVZY home"}>
      <img className="luvzy-header-logo" src="/images/luvzy_logo.webp" width={606} height={169} alt={"LUVZY · Chat, Call, Connect"} />
    </Link>
    {signedIn ? <MaybeSkeleton skeleton={restoring !== null} label=""><nav className="top-nav" aria-label={"Main navigation"}>{menu.filter(([path]) => navLinkVisible(path, profile.role)).map(([path, label, Icon]) => <NavLink key={path} to={path} label={t(label)} icon={<Icon size={17} />} unreadCount={path === '/chats' ? unreadChats : null} />)}</nav></MaybeSkeleton> : <nav className="landing-nav" aria-label={"Landing page"}><a href={landingHref('how-it-works')}>{"How it works"}</a><a href={landingHref('why-luvzy')}>{"Why LUVZY"}</a><a href={landingHref('your-safety')}>{"Your safety"}</a><a href={landingHref('faqs')}>{"FAQs"}</a></nav>}
    <div className="top-right">
      {signedIn ? <MaybeSkeleton skeleton={restoring !== null} label=""><>
        {profile.role === 'girl' ? <button className="nc-status-switch" role="switch" aria-checked={presence.online === true} aria-label={presence.online === null ? "Checking your status" : presence.online ? "You are online. Switch to go offline" : "You are offline. Switch to go online"} aria-disabled={phoneNeeded ? true : undefined} disabled={presence.online === null} onClick={() => { if (!phoneNeeded) { setPresenceConfirmOpen(true); return; } void presence.refreshReadiness().then((fresh) => { if (fresh === undefined) presence.openRingDialog(callReadiness?.reason ?? 'no_device'); else if (fresh === null || fresh.ready) setPresenceConfirmOpen(true); else presence.openRingDialog(fresh.reason ?? 'no_device'); }); }}><span className="nc-status-track" aria-hidden="true"><span className="nc-status-thumb" /></span><span className="nc-status-label">{presence.online === null ? "Checking…" : presence.online ? "Online" : "Offline"}</span>{phoneNeeded && <span className="nc-status-hint">{"Phone needed"}</span>}</button> : walletBalance !== null && shownCoins < 100 ? <div className="nc-wallet-alert-wrap" ref={walletAlertRef}>
          <button type="button" className={`nc-header-wallet is-low${walletAlertOpen ? ' is-open' : ''}`} aria-label={t(walletAlertOpen ? 'common.wallet.low_balance_close_aria' : 'common.wallet.low_balance_open_aria', { coins: shownCoins })} aria-expanded={walletAlertOpen} aria-controls="nc-low-balance-popover" onClick={() => setWalletAlertOpen((open) => !open)}><Coins size={17} /> <span>{formatNumber(shownCoins)}</span><i aria-hidden="true">!</i></button>
          {walletAlertOpen && <section className="nc-low-balance-popover" id="nc-low-balance-popover" role="dialog" aria-labelledby="nc-low-wallet-title">
            <header className="nc-low-wallet-heading"><h2 id="nc-low-wallet-title">{"Your Luvzy Wallet"}</h2><span>{"Low Balance"}</span></header>
            <div className="nc-low-wallet-balance"><span className="nc-low-wallet-coin-art"><Coins size={34} /></span><div><p><TextWithLinks k="common.wallet.coins_amount" params={{ amount: <strong>{formatNumber(shownCoins)}</strong> }} /></p><span>{"Available balance"}</span></div></div>
            <div className="nc-low-wallet-message"><span className="nc-low-wallet-video-icon"><Video size={21} /></span><div><strong>{"Keep the conversation going 💜"}</strong><p>{"Top up your coins for more audio and video calling time."}</p></div></div>
            <Link to="/wallet" className="nc-low-wallet-recharge" onClick={() => setWalletAlertOpen(false)}><Wallet size={21} /> {"Recharge Coins Now"} <ArrowRight size={19} /></Link>
          </section>}
        </div> : <Link to="/wallet" className="nc-header-wallet"><Coins size={16} /> {shownCoinsLabel}</Link>}
        <Link to="/notifications" className="round nc-notification-button" aria-label={t('common.notifications.bell_aria', { unread: realUnread })}><Bell size={19} />{realUnread > 0 && <span className="nc-notification-badge">{realUnread}</span>}</Link>
        <Link to="/profile" className="avatar-top" aria-label={"My profile"}>{profile.photo ? <img src={profile.photo} alt="" /> : letter}</Link>
        <button ref={menuToggleRef} type="button" className="nc-site-menu-toggle" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><SlidersHorizontal size={19} /></button>
      </></MaybeSkeleton> : <><Link className="btn ghost landing-sign-in" to="/login">{"Sign in"}</Link><Link className="btn primary landing-join" to="/register">{"Join now"}</Link><button ref={menuToggleRef} type="button" className="landing-mobile-menu" aria-label={menuOpen ? "Close landing page menu" : "Open landing page menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><SlidersHorizontal size={18} /></button></>}
    </div>
    {signedIn && menuOpen && <nav ref={siteMenuRef} className="nc-site-menu" aria-label={"All website sections"}>{allLinks.filter(([path]) => navLinkVisible(path, profile.role)).map(([path, label]) => path === '/wallet' && profile.role === 'girl' ? ['/host-plans', 'common.nav.host_plans'] as const : [path, label] as const).filter(([path]) => path !== '/featured-spotlight' || profile.role === 'boy').map(([path, label]) => <Link onClick={() => setMenuOpen(false)} key={path} to={path}>{t(label)}<ArrowRight size={14} /></Link>)}<Link to="/settings" onClick={() => setMenuOpen(false)}>{"Preferences"} <Settings size={15} /></Link><button type="button" className="nc-site-menu-logout" disabled={signingOut} onClick={() => void signOutNow().then((done) => { if (done) setMenuOpen(false); })}>{signingOut ? "Logging out…" : "Log out"} <LogOut size={15} aria-hidden="true" /></button></nav>}

    {presenceConfirmOpen && presence.online !== null && <PresenceConfirmDialog goingOnline={!presence.online} onCancel={() => setPresenceConfirmOpen(false)} onConfirm={() => { setPresenceConfirmOpen(false); void presence.toggle(); }} />}
    {presence.ringReason && <RingPhoneRequiredDialog reason={presence.ringReason} onClose={() => presence.openRingDialog(null)} />}
    {!signedIn && menuOpen && <nav ref={siteMenuRef} className="landing-mobile-dropdown" aria-label={"Website links"}>{([['how-it-works', 'common.landing_nav.how_it_works'], ['why-luvzy', 'common.landing_nav.why_luvzy'], ['your-safety', 'common.landing_nav.your_safety'], ['faqs', 'common.landing_nav.faqs']] as const).map(([section, label]) => <a key={section} href={landingHref(section)} onClick={() => setMenuOpen(false)}>{t(label)}<ArrowRight size={14} /></a>)}<Link to="/help" onClick={() => setMenuOpen(false)}>{"Help & FAQ"}<ArrowRight size={14} /></Link><Link to="/privacy-policy" onClick={() => setMenuOpen(false)}>{"Privacy policy"}<ArrowRight size={14} /></Link><Link to="/terms" onClick={() => setMenuOpen(false)}>{"Terms of service"}<ArrowRight size={14} /></Link><Link to="/community-guidelines" onClick={() => setMenuOpen(false)}>{"Community Guidelines"}<ArrowRight size={14} /></Link><Link to="/login" onClick={() => setMenuOpen(false)}>{"Sign in"}<ArrowRight size={14} /></Link><Link to="/register" onClick={() => setMenuOpen(false)}>{"Join now"}<ArrowRight size={14} /></Link></nav>}
  </header>;
}

function NavLink({ to, label, icon, unreadCount }: { to: string; label: string; icon: React.ReactNode; unreadCount?: number | null }) {
  const t = englishText;
  const location = useLocation();
  const unread = unreadCount ?? 0;
  return <Link to={to} className={`nav-btn ${location.pathname === to ? 'active' : ''}`} aria-label={unread > 0 ? t('common.nav.item_unread', { label, unread }) : undefined}>{icon}{label}{unread > 0 && <span className="nc-chat-unread-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</Link>;
}

function Footer() {
  const accountSignedIn = useDemoStore((state) => state.signedIn);
  const restoring = useRestoringSession();
  const signedIn = accountSignedIn || restoring !== null;
  const { pathname } = useLocation();
  const landingHref = (section: string) => pathname === '/' ? `#${section}` : `/#${section}`;
  if (signedIn || ['/login', '/register'].includes(pathname)) {
    return <footer className="auth-footer"><div className="auth-footer-inner"><Link to="/" className="auth-footer-logo" aria-label={"LUVZY home"}><img src="/images/luvzy_logo.webp" width={606} height={169} alt="LUVZY" /></Link><p>{`© ${new Date().getFullYear()} LUVZY. All rights reserved.`}</p></div></footer>;
  }
  return <footer className="landing-footer"><div className="landing-footer-inner"><div className="landing-footer-brand"><Link to="/" className="footer-wordmark"><img src="/images/luvzy_logo.webp" width={606} height={169} alt="LUVZY" /></Link><p>{"More meaningful conversations, more personal connections, and more room to be yourself."}</p><span className="landing-adult-note"><Shield size={13} /> {"For adults 18 and above"}</span></div><div className="landing-footer-column"><strong>{"Explore"}</strong><a href={landingHref('how-it-works')}>{"How it works"}</a><a href={landingHref('why-luvzy')}>{"Features"}</a><a href={landingHref('your-safety')}>{"Safety"}</a></div><div className="landing-footer-column"><strong>{"Connect"}</strong><Link to="/register">{"Create account"}</Link><Link to="/login">{"Sign in"}</Link><Link to="/help">{"Help & FAQ"}</Link><Link to="/delete-account">{"Delete account"}</Link></div><div className="landing-footer-column"><strong>{"Information"}</strong><Link to="/privacy-policy">{"Privacy policy"}</Link><Link to="/terms">{"Terms of service"}</Link><Link to="/community-guidelines">{"Community Guidelines"}</Link><Link to="/child-safety-standards">{"Child Safety Standards"}</Link></div><div className="landing-footer-bottom"><span>{`© ${new Date().getFullYear()} LUVZY. All rights reserved.`}</span><span>{"Some features, including calls and coin purchases, are available only when enabled."}</span></div></div></footer>;
}

function BottomNav({ unreadChats }: { unreadChats: number | null }) {
  const t = englishText;
  const { signedIn: accountSignedIn, profile: storeProfile } = useDemoStore();
  const location = useLocation();
  // While a remembered session is being restored the member's tab bar renders as placeholders.
  const restoring = useRestoringSession();
  const profile = restoring ? { ...storeProfile, role: restoring.role } : storeProfile;
  if (!(accountSignedIn || restoring) || accountGated(profile)) return null;
  const tabs = [['/home', 'common.nav.home', Home], ['/explore', 'common.nav.explore', Compass], ['/calls', 'common.nav.calls', Video], ['/chats', 'common.nav.chats', MessageCircle], ['/earnings', 'common.nav.earnings', Star]] as const;
  return <nav className="bottom-nav" aria-label={"Mobile app navigation"}><MaybeSkeleton skeleton={restoring !== null} label="">{tabs.filter(([path]) => navLinkVisible(path, profile.role)).map(([path, label, Icon]) => <Link key={path} to={path} className={`bottom-btn ${location.pathname.startsWith(path) ? 'active' : ''}`} aria-label={path === '/chats' && (unreadChats ?? 0) > 0 ? t('common.nav.item_unread', { label: t(label), unread: unreadChats ?? 0 }) : undefined}><Icon size={19} /><span>{t(label)}</span>{path === '/chats' && (unreadChats ?? 0) > 0 && <span className="nc-chat-unread-badge" aria-hidden="true">{(unreadChats ?? 0) > 99 ? '99+' : unreadChats}</span>}</Link>)}</MaybeSkeleton></nav>;
}

/** An 18+ locked member who may open her money history: not for a locked account or a girl still waiting for verification. */
const ageLockedReadable = (profile: Profile) => Boolean(profile.ageCheck) && !accountLocked(profile) && profile.verificationPending !== true;

/** `allowHostTermsLock`: a verified girl who has not accepted the current Host Terms may still open this page (Earnings, Notifications, Safety). A pending girl never may.
 * `allowAgeLock`: an 18+ locked member may still read this page (Wallet, Earnings); the server refuses purchases and withdrawals. */
function Protected({ children, allowHostTermsLock = false, allowAgeLock = false }: { children: React.ReactNode; allowHostTermsLock?: boolean; allowAgeLock?: boolean }) {
  const { signedIn, authStatus, profile } = useDemoStore();
  const location = useLocation();
  if (authStatus === 'checking') return <SessionChecking />;
  if (!signedIn) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  // A girl waiting for the team's verification, or who must accept the Host Terms, cannot use member pages yet.
  // A locked account never gets the Host Terms exception: it only has its lock page.
  const gated = accountGated(profile) && !(allowHostTermsLock && profile.verificationPending !== true && !accountLocked(profile) && !profile.ageCheck)
    && !(allowAgeLock && ageLockedReadable(profile));
  return gated ? <Navigate to={gatePath(profile)} replace /> : <>{children}</>;
}

/** Only a signed-in girl who waits for verification or must accept the Host Terms sees this page; everyone else goes where they belong. */
function VerificationPendingRoute() {
  const { signedIn, authStatus, profile } = useDemoStore();
  if (authStatus === 'checking') return <SessionChecking />;
  if (!signedIn) return <Navigate to="/login" replace />;
  if (accountLocked(profile) || profile.ageCheck) return <Navigate to={gatePath(profile)} replace />;
  return accountGated(profile) ? <VerificationPendingPage /> : <Navigate to="/home" replace />;
}

/** Only a signed-in member with the matching account lock sees a lock page; a locked member with the other lock goes to hers, everyone else where they belong. */
function AccountLockRoute({ lock }: { lock: AccountLock }) {
  const { signedIn, authStatus, profile } = useDemoStore();
  if (authStatus === 'checking') return <SessionChecking />;
  if (!signedIn) return <Navigate to="/login" replace />;
  if (profile.accountLock !== lock) return <Navigate to={accountGated(profile) ? gatePath(profile) : '/home'} replace />;
  return lock === 'deactivated' ? <DeactivatedAccountPage /> : <UnverifiedAccountPage />;
}

/** Only a signed-in member with the matching 18+ check sees these pages; a locked account keeps its lock page. */
function AgeCheckRoute({ check }: { check: NonNullable<AgeCheck> }) {
  const { signedIn, authStatus, profile } = useDemoStore();
  if (authStatus === 'checking') return <SessionChecking />;
  if (!signedIn) return <Navigate to="/login" replace />;
  if (accountLocked(profile) || profile.ageCheck !== check) return <Navigate to={accountGated(profile) ? gatePath(profile) : '/home'} replace />;
  return <AgeCheckPage check={check} />;
}

/** A clock time such as "09:05 am" in the current language (Latin digits). */
function clockTime(value: Date) {
  const locale = ENGLISH_LOCALE;
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  try { return value.toLocaleTimeString(locale === 'en' ? 'en-IN' : [`${locale}-u-nu-latn`, 'en-IN'], options); } catch { return value.toLocaleTimeString('en-IN', options); }
}

/** How often the waiting page re-checks the account when realtime is not connected (and the tab is visible). */
const VERIFICATION_POLL_MS = 15_000;

function VerificationPendingPage() {
  const t = englishText;
  const profile = useDemoStore((state) => state.profile);
  const { signingOut, signOutNow } = useSignOut();
  const [connected, setConnected] = useState(isRealtimeConnected);
  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  // Host Terms: a girl who has not accepted the current version accepts them here (pending: with her submission; verified: to continue).
  const termsRequired = hostTermsRequired(profile);
  const reAccepting = termsRequired && profile.verificationPending !== true;
  const firstName = profile.name.trim().split(/\s+/)[0] || "there";
  const initial = profile.name.trim().charAt(0).toUpperCase() || 'L';
  const check = useCallback(() => {
    setChecking(true);
    window.dispatchEvent(new Event('luvzy:account-check'));
    // The account check runs in the app shell; this only shows that a check happened.
    window.setTimeout(() => { setChecking(false); setLastChecked(new Date()); }, 600);
  }, []);
  useEffect(() => {
    const onStatus = (event: Event) => setConnected(Boolean((event as CustomEvent<{ connected?: boolean }>).detail?.connected));
    window.addEventListener('luvzy:realtime-status', onStatus);
    return () => window.removeEventListener('luvzy:realtime-status', onStatus);
  }, []);
  useEffect(() => {
    // Realtime opens Home the moment she is verified. Without it the page checks every 15 s, and even when connected it
    // re-checks now and then in case the signal was missed; also whenever she comes back to the tab.
    let lastAuto = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (isRealtimeConnected() && Date.now() - lastAuto < LIVE_SAFETY_CHECK_MS) return;
      lastAuto = Date.now();
      check();
    }, VERIFICATION_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [check]);
  const signOutButton = <button type="button" className="nc-verify-secondary" disabled={signingOut} onClick={() => void signOutNow()}><LogOut size={18} />{signingOut ? "Signing out…" : "Sign out"}</button>;
  const steps = [
    { key: 'created', icon: <Check size={18} />, title: "Account created", text: "Your mobile number is verified and your account is ready.", state: 'done' },
    termsRequired
      ? { key: 'terms', icon: <FileText size={18} />, title: "Accept Host Terms", text: reAccepting ? "Read and accept the updated Host Terms to continue." : "Read and accept the Host Terms, then our team reviews your profile.", state: 'current' }
      : { key: 'review', icon: <Hourglass size={18} />, title: "Profile review", text: "Our team is checking your profile to keep LUVZY safe and genuine.", state: 'current' },
    { key: 'connect', icon: <Heart size={18} />, title: "Start connecting", text: reAccepting ? "Explore profiles, chat and take calls as soon as you accept." : "Explore profiles, chat and take calls as soon as you are verified.", state: 'next' },
  ] as const;
  return <section className="page nc-verify-page" aria-labelledby="nc-verify-title">
    <div className="nc-verify-hero">
      <div className="nc-verify-art" aria-hidden="true">
        <span className="nc-verify-ring" /><span className="nc-verify-ring is-outer" />
        <span className="nc-verify-avatar">{profile.photo ? <PhotoOrFallback src={profile.photo} fallback={<b>{initial}</b>} /> : <b>{initial}</b>}</span>
        <span className="nc-verify-badge"><Hourglass size={20} /></span>
      </div>
      <div className="nc-verify-copy">
        <span className="nc-verify-eyebrow">{reAccepting ? "HOST TERMS" : "PROFILE REVIEW"}</span>
        <h1 id="nc-verify-title">{reAccepting ? "Our Host Terms have been updated" : "Your profile is being verified"}</h1>
        <p>{reAccepting
          ? t('host_verification.pending.intro_terms', { name: firstName })
          : t('host_verification.pending.intro_review', { name: firstName })}</p>
        {termsRequired
          ? <HostTermsConsentForm profile={profile} submitLabel={reAccepting ? "Accept and continue" : "Submit for verification"} signOutButton={signOutButton} showEarningsLink={reAccepting} />
          : <>
            <div className="nc-verify-status" role="status" aria-live="polite"><i aria-hidden="true" /><span><strong>{"Waiting for verification"}</strong><small>{connected ? "This page updates live." : "We check again every 15 seconds."}{lastChecked ? ` ${t('host_verification.pending.last_checked', { time: clockTime(lastChecked) })}` : ''}</small></span></div>
            <div className="nc-verify-actions"><button type="button" className="nc-verify-primary" disabled={checking} onClick={check}><RefreshCw size={18} className={checking ? 'is-spinning' : undefined} />{checking ? "Checking…" : "Check now"}</button>{signOutButton}</div>
          </>}
      </div>
    </div>
    <ol className="nc-verify-steps" aria-label={"Verification progress"}>{steps.map((step, index) => <li key={step.key} className={`is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}><span className="nc-verify-step-icon">{step.icon}</span><span><small>{step.state === 'done' ? t('host_verification.pending.step_done', { number: index + 1 }) : step.state === 'current' ? t('host_verification.pending.step_current', { number: index + 1 }) : t('host_verification.pending.step_next', { number: index + 1 })}</small><strong>{step.title}</strong><em>{step.text}</em></span></li>)}</ol>
    <section className="nc-verify-wait" aria-labelledby="nc-verify-wait-title">
      <h2 id="nc-verify-wait-title">{"While you wait"}</h2>
      <div className="nc-verify-links">
        <Link to="/contact-us"><span><LifeBuoy size={22} /></span><strong>{"Contact support"}</strong><small>{"Questions about your verification? Message our team."}</small><ChevronRight size={18} /></Link>
        <Link to="/community-guidelines"><span><UserRoundCheck size={22} /></span><strong>{"Community Guidelines"}</strong><small>{"How we keep LUVZY respectful and safe."}</small><ChevronRight size={18} /></Link>
        <Link to="/help"><span><CircleHelp size={22} /></span><strong>{"Help & FAQ"}</strong><small>{"Answers about calls, coins, earnings and more."}</small><ChevronRight size={18} /></Link>
      </div>
    </section>
  </section>;
}

/** The Host Terms consent form (checkbox, note, submit): its own state, identical markup on the waiting page and the Unverified page. */
function HostTermsConsentForm({ profile, submitLabel, signOutButton, showEarningsLink }: { profile: Profile; submitLabel: string; signOutButton: React.ReactNode; showEarningsLink: boolean }) {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsSubmitting, setTermsSubmitting] = useState(false);
  const [termsError, setTermsError] = useState('');
  const termsSubmittingRef = useRef(false);
  const termsSubmitRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // After a failed submit the button is enabled again; keep her on it so keyboard focus is not lost with the disabled state.
    if (termsError) termsSubmitRef.current?.focus();
  }, [termsError]);
  const submitTerms = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!termsAccepted || termsSubmittingRef.current) return;
    termsSubmittingRef.current = true;
    setTermsSubmitting(true);
    setTermsError('');
    try {
      // The version she agrees to is the one the server says is current (it answers 409 if that changed meanwhile).
      const version = profile.hostTerms?.currentVersion ?? '';
      const { host_terms: accepted } = await customerApi.acceptHostTerms(version);
      const state = useDemoStore.getState();
      if (accepted?.status === 'accepted' && state.profile.id === profile.id) state.updateProfile({ ...state.profile, hostTerms: hostTermsFrom(accepted) });
      // The shared account check confirms it with the server and moves her on (waiting state, or Home once verified).
      window.dispatchEvent(new Event('luvzy:account-check'));
    } catch (cause) {
      setTermsError(cause instanceof ApiRequestError && cause.status === 409
        ? "The Host Terms were just updated. Please reload the page and review them again. If this keeps happening, try again later."
        : "We could not record your agreement. Please check your connection and try again.");
    } finally {
      termsSubmittingRef.current = false;
      setTermsSubmitting(false);
    }
  };
  return <form className="nc-verify-consent" onSubmit={(event) => void submitTerms(event)} noValidate>
    <div className="nc-consent-field">
      <label className="check-line nc-consent"><input type="checkbox" name="host_terms_accepted" required checked={termsAccepted} aria-describedby={`nc-verify-terms-notice${termsError ? ' nc-verify-terms-error' : ''}`} onChange={(event) => { setTermsAccepted(event.currentTarget.checked); setTermsError(''); }} /><span><TextWithLinks k="host_verification.pending.consent" params={{ terms: <Link to="/terms#host-terms" target="_blank" rel="noopener noreferrer">{"Host Terms & Conditions"}</Link> }} /></span></label>
      <p id="nc-verify-terms-notice" className="nc-verify-consent-note"><TextWithLinks k="host_verification.pending.consent_note" params={{ privacy: <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">{"Privacy Policy"}</Link> }} /></p>
      {termsError && <p id="nc-verify-terms-error" className="nc-field-error nc-consent-error" role="alert">{termsError}</p>}
    </div>
    <div className="nc-verify-actions"><button ref={termsSubmitRef} type="submit" className="nc-verify-primary" disabled={!termsAccepted || termsSubmitting} aria-busy={termsSubmitting}>{termsSubmitting ? "Submitting…" : submitLabel}</button>{signOutButton}</div>
    {showEarningsLink && <p className="nc-verify-earnings-link"><Link to="/earnings">{"View or withdraw your earnings"}</Link></p>}
  </form>;
}

/** The lock pages re-check the account the way the waiting page does: live with realtime, every 15 s without it, and when the tab is shown again. */
function useAccountLockWatch() {
  const [connected, setConnected] = useState(isRealtimeConnected);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const check = useCallback(() => {
    window.dispatchEvent(new Event('luvzy:account-check'));
    // The account check runs in the app shell; this only shows that a check happened.
    window.setTimeout(() => setLastChecked(new Date()), 600);
  }, []);
  useEffect(() => {
    const onStatus = (event: Event) => setConnected(Boolean((event as CustomEvent<{ connected?: boolean }>).detail?.connected));
    window.addEventListener('luvzy:realtime-status', onStatus);
    return () => window.removeEventListener('luvzy:realtime-status', onStatus);
  }, []);
  useEffect(() => {
    let lastAuto = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (isRealtimeConnected() && Date.now() - lastAuto < LIVE_SAFETY_CHECK_MS) return;
      lastAuto = Date.now();
      check();
    }, VERIFICATION_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [check]);
  return { connected, lastChecked };
}

/** Shared layout of the Deactivated and Unverified pages: the waiting page's markup and classes, with Contact us as the main action. */
function AccountLockPage({ lock }: { lock: AccountLock }) {
  const t = englishText;
  const profile = useDemoStore((state) => state.profile);
  const { signingOut, signOutNow } = useSignOut();
  const { connected, lastChecked } = useAccountLockWatch();
  const deactivated = lock === 'deactivated';
  const initial = profile.name.trim().charAt(0).toUpperCase() || 'L';
  const contactState: { contact: ContactPrefill } = { contact: { topic: deactivated ? 'account-deactivated' : 'account-unverified' } };
  const BadgeIcon = deactivated ? Lock : ShieldAlert;
  const steps = [
    { key: 'contact', icon: <MessageCircle size={18} />, title: "Contact our team", text: deactivated ? "Tell us why you would like your account back." : "Ask why the verification was removed and what to do next.", state: 'current' },
    { key: 'review', icon: <Hourglass size={18} />, title: "We review your account", text: "Our team looks at your request and replies in your support chat.", state: 'next' },
    { key: 'back', icon: <Heart size={18} />, title: "Back to LUVZY", text: "Home opens automatically as soon as your account is active again.", state: 'next' },
  ] as const;
  const signOutButton = <button type="button" className="nc-verify-secondary" disabled={signingOut} onClick={() => void signOutNow()}><LogOut size={18} />{signingOut ? "Signing out…" : "Sign out"}</button>;
  return <section className="page nc-verify-page" aria-labelledby="nc-verify-title">
    <div className="nc-verify-hero">
      <div className="nc-verify-art" aria-hidden="true">
        <span className="nc-verify-ring" /><span className="nc-verify-ring is-outer" />
        <span className="nc-verify-avatar">{profile.photo ? <PhotoOrFallback src={profile.photo} fallback={<b>{initial}</b>} /> : <b>{initial}</b>}</span>
        <span className="nc-verify-badge"><BadgeIcon size={20} /></span>
      </div>
      <div className="nc-verify-copy">
        <span className="nc-verify-eyebrow">{deactivated ? "ACCOUNT DEACTIVATED" : "VERIFICATION REMOVED"}</span>
        <h1 id="nc-verify-title">{deactivated ? "Your account has been deactivated" : "Your account is no longer verified"}</h1>
        <p>{deactivated
          ? "Your LUVZY account is deactivated, so Home, Explore, chats and calls are paused. If your account was suspended and you think this is a mistake, contact our team. Deleted accounts cannot be restored."
          : "The LUVZY team removed the verification from your account, so member features are paused. Contact our team to find out why and what to do next."}</p>
        <div className="nc-verify-status" role="status" aria-live="polite"><i aria-hidden="true" /><span><strong>{deactivated ? "Account deactivated" : "Account not verified"}</strong><small>{connected ? "This page updates live." : "We check again every 15 seconds."}{lastChecked ? ` ${t('host_verification.pending.last_checked', { time: clockTime(lastChecked) })}` : ''}</small></span></div>
        <div className="nc-verify-actions"><Link to="/contact-us" state={contactState} className="nc-verify-primary"><LifeBuoy size={18} />{"Contact us"}</Link>{signOutButton}</div>
        {!deactivated && hostTermsRequired(profile) && <HostTermsConsentForm profile={profile} submitLabel="Accept Host Terms" signOutButton={null} showEarningsLink={false} />}
      </div>
    </div>
    <ol className="nc-verify-steps" aria-label={"Account status progress"}>{steps.map((step, index) => <li key={step.key} className={`is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}><span className="nc-verify-step-icon">{step.icon}</span><span><small>{step.state === 'current' ? t('host_verification.pending.step_current', { number: index + 1 }) : t('host_verification.pending.step_next', { number: index + 1 })}</small><strong>{step.title}</strong><em>{step.text}</em></span></li>)}</ol>
    <section className="nc-verify-wait" aria-labelledby="nc-verify-wait-title">
      <h2 id="nc-verify-wait-title">{"Need help?"}</h2>
      <div className="nc-verify-links">
        <Link to="/contact-us" state={contactState}><span><LifeBuoy size={22} /></span><strong>{"Contact support"}</strong><small>{deactivated ? "Ask our team to look at your account." : "Questions about your verification? Message our team."}</small><ChevronRight size={18} /></Link>
        <Link to="/community-guidelines"><span><UserRoundCheck size={22} /></span><strong>{"Community Guidelines"}</strong><small>{"How we keep LUVZY respectful and safe."}</small><ChevronRight size={18} /></Link>
        <Link to="/help"><span><CircleHelp size={22} /></span><strong>{"Help & FAQ"}</strong><small>{"Answers about calls, coins, earnings and more."}</small><ChevronRight size={18} /></Link>
      </div>
    </section>
  </section>;
}

/** Sign-in lands here for a closed or suspended account: only Contact us (support chat) and Sign out work. */
function DeactivatedAccountPage() {
  return <AccountLockPage lock="deactivated" />;
}

/** Sign-in lands here when the LUVZY team removed the account's verification. */
function UnverifiedAccountPage() {
  return <AccountLockPage lock="unverified" />;
}

/** Confirm date of birth (`required`) or the under-18 lock (`restricted`): the waiting page's markup and classes. */
function AgeCheckPage({ check }: { check: NonNullable<AgeCheck> }) {
  const t = englishText;
  const { signingOut, signOutNow } = useSignOut();
  const profile = useDemoStore((state) => state.profile);
  const host = profile.role === 'girl';
  // Re-reads the account now and then, so a correction by the team opens the app without a reload.
  useAccountLockWatch();
  const required = check === 'required';
  const signOutButton = <button type="button" className="nc-verify-secondary" disabled={signingOut} onClick={() => void signOutNow()}><LogOut size={18} />{signingOut ? "Signing out…" : "Sign out"}</button>;
  return <section className="page nc-verify-page" aria-labelledby="nc-verify-title">
    <div className="nc-verify-hero">
      <div className="nc-verify-art" aria-hidden="true">
        <span className="nc-verify-ring" /><span className="nc-verify-ring is-outer" />
        <span className="nc-verify-avatar"><b>18+</b></span>
        <span className="nc-verify-badge">{required ? <CalendarDays size={20} /> : <Lock size={20} />}</span>
      </div>
      <div className="nc-verify-copy">
        <h1 id="nc-verify-title">{t(required ? 'age_check.required.title' : 'age_check.restricted.title')}</h1>
        <p>{t(required ? 'age_check.required.text' : 'age_check.restricted.text')}</p>
        {!required && host && <p>{t('age_check.restricted.host_earnings')}</p>}
        {required
          ? <DateOfBirthConfirmForm signOutButton={signOutButton} />
          : <div className="nc-verify-actions"><Link to="/contact-us" className="nc-verify-primary"><LifeBuoy size={18} />{"Contact support"}</Link>{signOutButton}</div>}
      </div>
    </div>
    <section className="nc-verify-wait" aria-labelledby="nc-verify-wait-title">
      <h2 id="nc-verify-wait-title">{"Need help?"}</h2>
      <div className="nc-verify-links">
        {ageLockedReadable(profile) && (host
          ? <Link to="/earnings"><span><Star size={22} /></span><strong>{t('age_check.earnings_title')}</strong><small>{t('age_check.earnings_text')}</small><ChevronRight size={18} /></Link>
          : <Link to="/wallet"><span><Wallet size={22} /></span><strong>{t('age_check.wallet_title')}</strong><small>{t('age_check.wallet_text')}</small><ChevronRight size={18} /></Link>)}
        <Link to="/contact-us"><span><LifeBuoy size={22} /></span><strong>{"Contact support"}</strong><small>{t('age_check.support_text')}</small><ChevronRight size={18} /></Link>
        <Link to="/delete-account"><span><Trash2 size={22} /></span><strong>{"Delete account"}</strong><small>{t('age_check.delete_text')}</small><ChevronRight size={18} /></Link>
        <Link to="/help"><span><CircleHelp size={22} /></span><strong>{"Help & FAQ"}</strong><small>{"Answers about calls, coins, earnings and more."}</small><ChevronRight size={18} /></Link>
      </div>
    </section>
  </section>;
}

function DateOfBirthConfirmForm({ signOutButton }: { signOutButton: React.ReactNode }) {
  const t = englishText;
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // The team is reviewing the date: the server's message replaces the form.
  const [underReview, setUnderReview] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const invalid = dateOfBirthError(dateOfBirth);
    setError(invalid ?? '');
    setMessage('');
    if (invalid) return;
    setSubmitting(true);
    try {
      const result = await customerApi.confirmDateOfBirth(dateOfBirth);
      const state = useDemoStore.getState();
      if (state.signedIn) state.updateProfile({ ...state.profile, ageCheck: result.age_check ?? null, age: ageFromDateOfBirth(result.date_of_birth) ?? state.profile.age });
      window.dispatchEvent(new Event('luvzy:account-check'));
    } catch (cause) {
      const fieldError = cause instanceof ApiRequestError ? cause.fieldErrors.date_of_birth?.[0] : undefined;
      if (fieldError) setError(fieldError);
      // Confirmed meanwhile (another device): the account check moves the member on.
      else if (cause instanceof ApiRequestError && cause.code === 'date_of_birth_already_set') window.dispatchEvent(new Event('luvzy:account-check'));
      else if (cause instanceof ApiRequestError && cause.code === 'date_of_birth_under_review') setUnderReview(cause.message);
      else setMessage(t('age_check.required.failed'));
    } finally {
      setSubmitting(false);
    }
  };
  if (underReview) return <>
    <p role="alert">{underReview}</p>
    <div className="nc-verify-actions">{signOutButton}</div>
  </>;
  return <form className="nc-verify-consent" onSubmit={(event) => void submit(event)} noValidate>
    <Field label={"Date of birth"} required error={error || undefined}><input name="date_of_birth" type="date" max={eighteenYearsAgo()} value={dateOfBirth} onChange={(event) => { setDateOfBirth(event.target.value); setError(''); }} required aria-invalid={error ? true : undefined} /></Field>
    {message && <p className="nc-field-error nc-consent-error" role="alert">{message}</p>}
    <div className="nc-verify-actions"><button type="submit" className="nc-verify-primary" disabled={submitting} aria-busy={submitting}>{submitting ? "Saving…" : t('age_check.required.submit')}</button>{signOutButton}</div>
  </form>;
}

function HostOnlyRoute({ children }: { children: React.ReactNode }) {
  const role = useDemoStore((state) => state.profile.role);
  return role === 'girl' ? <>{children}</> : <Navigate to="/home" replace />;
}

function BoyOnlyRoute({ children }: { children: React.ReactNode }) {
  const role = useDemoStore((state) => state.profile.role);
  return role === 'girl' ? <Navigate to="/home" replace /> : <>{children}</>;
}

function BoyOnlyExploreRoute() {
  const role = useDemoStore((state) => state.profile.role);
  return role === 'girl' ? <Navigate to="/home" replace /> : <ProfileDirectoryPage mode="explore" />;
}

function HostOnlyEarningsRoute() {
  const role = useDemoStore((state) => state.profile.role);
  return role === 'girl' ? <EarningsPage /> : <Navigate to="/home" replace />;
}

function SectionTitle({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="page-hero-row"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

function Landing() {
  const { signedIn } = useDemoStore();
  if (signedIn) return <Navigate to="/home" replace />;
  return <section className="page landing-layout">
    <div className="landing-section landing-hero-section"><div className="landing-inner"><div className="hero-landing"><div className="landing-copy"><span className="landing-eyebrow-pill"><Sparkles size={13} /> {"A MORE PERSONAL WAY TO TALK"}</span><h1><TextWithLinks k="auth.landing.hero_title" params={{ accent: <span><TextWithLinks k="auth.landing.hero_accent" params={{ br: <br className="desktop-break" /> }} /></span> }} /></h1><p>{"Explore profiles, chat with members and start video calls. Chats and calls with hosts are paid in coins, and the price is shown first."}</p><div className="landing-actions"><Link className="btn primary" to="/register">{"Start connecting"} <ArrowRight size={16} /></Link><a className="btn outline" href="#how-it-works">{"See how it works"}</a></div><div className="landing-proof"><span><Shield size={13} /> {"For adults 18+"}</span><span><Heart size={13} /> {"Connect at your pace"}</span></div></div><div className="landing-photo"><img className="landing-hero-image" src="/images/main-model.webp" width={1024} height={1536} alt={"A smiling woman chatting on her phone"} loading="eager" fetchPriority="high" decoding="async" /><span className="landing-image-badge"><Sparkles size={12} /> {"Made for meaningful moments"}</span><span className="landing-photo-caption"><span className="eyebrow">{"✦ CONNECTIONS WORTH MAKING"}</span><strong>{"Talk to people your way."}</strong><small>{"Explore · Connect · Message · Video intro"}</small></span><span className="landing-photo-heart" aria-hidden="true"><Heart size={17} /></span></div></div><div className="landing-value-strip"><span><Compass size={15} /> {"Explore people who feel like your kind"}</span><span><MessageCircle size={15} /> {"Make the first hello meaningful"}</span><span><Video size={15} /> {"Talk face to face in the app"}</span></div></div></div>

    <div className="landing-section landing-how-section" id="how-it-works"><div className="landing-inner"><div className="landing-section-heading centered"><span className="landing-overline">{"SIMPLE BY DESIGN"}</span><h2><TextWithLinks k="auth.landing.how_title" params={{ br: <br className="desktop-break" />, accent: <em>{"a conversation at your own pace."}</em> }} /></h2><p>{"Conversations take more than a swipe. Explore, start talking, and see where your story goes."}</p></div><div className="landing-step-grid"><article className="landing-step"><span className="landing-icon"><Compass size={17} /></span><span className="landing-step-number">{"01 / EXPLORE"}</span><h3>{"Find shared interests"}</h3><p>{"Explore profiles, find interesting people, and notice the little things that catch your eye."}</p></article><article className="landing-step"><span className="landing-icon"><MessageCircle size={17} /></span><span className="landing-step-number">{"02 / CONNECT"}</span><h3>{"Start with a hello"}</h3><p>{"Show interest, open a conversation, and get to know someone without rushing the moment."}</p></article><article className="landing-step"><span className="landing-icon"><Video size={17} /></span><span className="landing-step-number">{"03 / VIDEO CALL"}</span><h3>{"Talk face to face"}</h3><p>{"When you’re ready, take the conversation further with an in-app video introduction."}</p></article></div></div></div>

    <div className="landing-section landing-chemistry-section" id="why-luvzy"><div className="landing-inner landing-chemistry"><div className="landing-chemistry-copy"><span className="landing-overline">{"MORE THAN A PROFILE"}</span><h2><TextWithLinks k="auth.landing.why_title" params={{ br: <br className="desktop-break" />, accent: <em><TextWithLinks k="auth.landing.why_accent" params={{ br: <br className="desktop-break" /> }} /></em> }} /></h2><p>{"Designed to make getting to know someone feel warm, real, and a little more human."}</p><ul><li><Check size={14} /><span><strong>{"Explore with intention"}</strong><small>{"Find people you’d genuinely like to know."}</small></span></li><li><Check size={14} /><span><strong>{"Go beyond an introduction"}</strong><small>{"From a first message to a more personal interaction."}</small></span></li><li><Check size={14} /><span><strong>{"Always on your pace"}</strong><small>{"Choose the conversations and connections that feel right for you."}</small></span></li></ul></div><div className="landing-moment-grid"><article className="landing-moment landing-moment-wide"><span className="landing-icon"><Video size={17} /></span><h3>{"From messages to moments."}</h3><p>{"Take a conversation beyond text with a more personal, face-to-face video introduction."}</p></article><article className="landing-moment"><span className="landing-icon"><Heart size={17} /></span><h3>{"Show your interest"}</h3><p>{"Let someone know you’d like to chat."}</p></article><article className="landing-moment landing-moment-blue"><span className="landing-icon"><MessageCircle size={17} /></span><h3>{"Keep talking"}</h3><p>{"Make room for conversations worth continuing."}</p></article></div></div></div>

    <div className="landing-section landing-safety-section" id="your-safety"><div className="landing-inner"><div className="landing-safety-panel"><div><span className="landing-overline">{"YOUR SPACE, YOUR CHOICE"}</span><h2><TextWithLinks k="auth.landing.safety_title" params={{ br: <br />, accent: <em><TextWithLinks k="auth.landing.safety_accent" params={{ br: <br className="mobile-break" /> }} /></em> }} /></h2><p>{"LUVZY is designed around personal choice and respectful interactions. Set your boundaries and connect with confidence."}</p><span className="landing-adult-note"><Shield size={13} /> {"Adults-only experience · 18+"}</span></div><div className="landing-safety-list"><article><span className="landing-icon"><LockKeyhole size={16} /></span><span><strong>{"Connect on your terms"}</strong><small>{"Choose when you want to engage and who you want to talk to."}</small></span></article><article><span className="landing-icon"><Shield size={16} /></span><span><strong>{"Respect comes first"}</strong><small>{"Tools for reporting or blocking unwanted interactions."}</small></span></article><article><span className="landing-icon"><Heart size={16} /></span><span><strong>{"Own your experience"}</strong><small>{"Stay in control of your profile and the pace of your conversations."}</small></span></article></div></div><article className="landing-clear-card"><span className="landing-icon"><Coins size={17} /></span><span><strong>{"Clear before you connect"}</strong><small>{"Some interactions may use coins. Display any applicable cost before a paid call, so members can decide whether to continue. Coin use and availability depend on the feature and account."}</small></span></article></div></div>

    <div className="landing-section landing-faq-section" id="faqs"><div className="landing-inner landing-faq-layout"><div><span className="landing-overline">{"GOOD TO KNOW"}</span><h2><TextWithLinks k="auth.landing.faq_title" params={{ br: <br className="desktop-break" />, accent: <em>{"wondering."}</em> }} /></h2><p>{"Start your journey with a little more clarity."}</p></div><div className="landing-faq-list"><details><summary>{"Who can use LUVZY?"}<span>+</span></summary><p>{"LUVZY is designed for adults aged 18 and above."}</p></details><details><summary>{"How do I start connecting with someone?"}<span>+</span></summary><p>{"Explore profiles, show interest, and start a conversation when someone feels right to you."}</p></details><details><summary>{"Can I talk to people on video?"}<span>+</span></summary><p>{"When you’re ready, you can use an in-app video introduction to make the conversation more personal."}</p></details><details><summary>{"What are coins used for?"}<span>+</span></summary><p>{"Some features may use coins. Any applicable cost is shown before you choose to continue."}</p></details><details><summary>{"How do I handle an uncomfortable interaction?"}<span>+</span></summary><p>{"You can set boundaries and use the available block and report tools. Visit the Safety Center for guidance."}</p></details></div></div></div>

    <div className="landing-section landing-cta-section"><div className="landing-inner"><div className="landing-cta"><span className="landing-overline">{"YOUR NEXT HELLO STARTS HERE"}</span><h2><TextWithLinks k="auth.landing.cta_title" params={{ br: <br className="desktop-break" />, accent: <em>{"a hello."}</em> }} /></h2><p>{"Come as you are. Explore profiles, start a conversation, and make moments that feel a little more meaningful."}</p><Link className="btn primary" to="/register">{"Join LUVZY"} <ArrowRight size={16} /></Link><small>{"For adults 18+ · Join at your own pace"}</small></div></div></div>
  </section>;
}

const DEFAULT_CITY = 'Kochi';

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const t = englishText;
  const register = mode === 'register';
  const location = useLocation();
  const navigate = useNavigate();
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const routeState = location.state as { phone?: string; registrationIntent?: boolean } | null;
  const pendingRegistration = useRegistrationStore((state) => state.pending);
  const beginRegistration = useRegistrationStore((state) => state.begin);
  const clearRegistration = useRegistrationStore((state) => state.clear);
  const referralCode = useRegistrationStore((state) => state.referralCode);
  const setReferralCode = useRegistrationStore((state) => state.setReferralCode);
  const clearReferral = useRegistrationStore((state) => state.clearReferral);
  const [searchParams] = useSearchParams();
  const refParam = register ? searchParams.get('ref') : null;
  // A ?ref= link prefills the optional referral field; the code waits in sessionStorage until the member registers.
  useEffect(() => { if (refParam !== null) { const code = normalizeReferralCode(refParam); if (code) setReferralCode(code); } }, [refParam, setReferralCode]);
  const initialPhone = routeState?.phone ?? (register ? pendingRegistration?.phone : undefined) ?? '';
  const [phoneDigits, setPhoneDigits] = useState(() => initialPhone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').slice(0, 10));
  const [otpDigits, setOtpDigits] = useState('');
  const [fullName, setFullName] = useState('');
  const [city, setCity] = useState(DEFAULT_CITY);
  const [adultConsent, setAdultConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // Starts on the latest 18+ date (today - 18 years); the member can change it.
  const [dateOfBirth, setDateOfBirth] = useState(eighteenYearsAgo);
  const [accountType, setAccountType] = useState<Role | ''>('girl');
  const [linkEmailValue, setLinkEmailValue] = useState('');
  const [linkPasswordValue, setLinkPasswordValue] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [linkOtpRequested, setLinkOtpRequested] = useState(false);
  const [accountLink, setAccountLink] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const registrationChallengeId = register ? pendingRegistration?.challengeId ?? '' : '';
  const registrationToken = register ? pendingRegistration?.token ?? '' : '';
  const registrationIntent = routeState?.registrationIntent === true;
  const registrationVerified = Boolean(registrationChallengeId && registrationToken && phoneDigits.length === 10);
  const registrationReady = Boolean(fullName.trim().length >= 2 && accountType && adultConsent && termsAccepted && dateOfBirthError(dateOfBirth) === null);
  const signIn = useDemoStore((state) => state.signIn);
  const authStatus = useDemoStore((state) => state.authStatus);
  const otpStep = register ? !registrationVerified && otpRequested : otpRequested || linkOtpRequested;
  useEffect(() => {
    if (authStatus === 'authenticated') navigate('/home', { replace: true });
  }, [authStatus, navigate]);
  useEffect(() => {
    if (otpStep) otpRefs.current[0]?.focus();
  }, [otpStep]);
  function updatePhone(raw: string) {
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
    setPhoneDigits(digits.slice(0, 10));
    clearFieldError('phone');
  }
  function updateOtp(index: number, raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    const start = digits.length === 6 ? 0 : Math.min(index, otpDigits.length);
    const next = Array.from({ length: 6 }, (_, position) => otpDigits[position] ?? '');
    for (let offset = 0; offset < digits.length && start + offset < 6; offset += 1) {
      next[start + offset] = digits[offset];
    }
    if (!digits && index < otpDigits.length) next.splice(index, 1);
    setOtpDigits(next.join(''));
    clearFieldError('otp');
    if (digits.length > 1) {
      const last = Math.min(start + digits.length - 1, 5);
      otpRefs.current[last < 5 ? last + 1 : last]?.focus();
    } else if (digits && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }
  function pasteOtp(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    event.preventDefault();
    updateOtp(index, digits);
  }
  function handleOtpKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      const next = otpDigits.split('');
      const target = next[index] ? index : Math.min(index - 1, next.length - 1);
      if (target >= 0 && target < next.length) next.splice(target, 1);
      setOtpDigits(next.join(''));
      otpRefs.current[Math.max(target, 0)]?.focus();
      clearFieldError('otp');
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      otpRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < 5) {
      event.preventDefault();
      otpRefs.current[index + 1]?.focus();
    }
  }
  function getFieldError(field: string) {
    if (field === 'adult_consent' && fieldErrors.adult_consent?.length) return "Please confirm you are 18 or older to create an account.";
    return fieldErrors[field]?.[0];
  }
  // Server error wins; otherwise explain a typed-in date that keeps Create account disabled (never "required" before input).
  const dobInlineError = getFieldError('date_of_birth') ?? (dateOfBirth ? dateOfBirthError(dateOfBirth) ?? undefined : undefined);
  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }
  function showApiError(cause: unknown) {
    if (cause instanceof ApiRequestError) {
      // A field error with no input on the current step (for example an expired phone verification while creating
      // the account) is shown as the form message, so a failed request never looks like nothing happened.
      const shownFields = new Set(register && registrationVerified
        ? ['name', 'city', 'account_type', 'adult_consent', 'terms_accepted', 'date_of_birth', ...(accountType === 'boy' ? ['referral_code'] : [])]
        : [otpStep ? 'otp' : 'phone', ...(accountLink ? ['email', 'password'] : [])]);
      const hiddenMessage = Object.entries(cause.fieldErrors).find(([field, messages]) => !shownFields.has(field) && messages?.length)?.[1]?.[0];
      setFieldErrors(cause.fieldErrors);
      setError(hiddenMessage ?? (Object.keys(cause.fieldErrors).length ? '' : cause.message || "The request could not be completed. Please try again."));
    } else {
      setFieldErrors({});
      setError(cause instanceof Error ? cause.message : "Could not connect to LUVZY. Check your connection and try again.");
    }
  }
  async function resendCode() {
    setError(''); setNotice(''); setFieldErrors({}); setBusy(true);
    try {
      const result = accountLink
        ? await customerApi.requestWebsitePhoneLinkOtp(linkEmailValue.trim().toLowerCase(), linkPasswordValue, `+91${phoneDigits}`)
        : await customerApi.requestWebsiteLoginOtp(`+91${phoneDigits}`);
      if (!result.challenge_id) {
        setError(result.message);
        return;
      }
      setChallengeId(result.challenge_id);
      setNotice(result.message);
      setOtpDigits('');
    } catch (cause) {
      showApiError(cause);
    } finally { setBusy(false); }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (register && registrationVerified && !registrationReady) {
      const dobMessage = dateOfBirthError(dateOfBirth);
      if (dobMessage) setFieldErrors({ date_of_birth: [dobMessage] });
      return;
    }
    setError(''); if (!otpStep) setNotice(''); setFieldErrors({}); setBusy(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    const password = String(form.get('password') ?? '');
    const mobile = phoneDigits;
    try {
      let user: Customer;
      let destination = '/home';
      if (register && !registrationVerified) {
        const phone = `+91${mobile}`;
        if (!otpRequested) {
          const result = await customerApi.requestWebsiteLoginOtp(phone);
          if (!result.challenge_id) throw new Error(result.message);
          setChallengeId(result.challenge_id);
          setOtpRequested(true);
          setNotice(result.message);
          setOtpDigits('');
          return;
        }
        const result = await customerApi.verifyWebsiteLoginOtp(phone, challengeId, otpDigits);
        if (result.registration_required) {
          if (!result.challenge_id || !result.registration_token) throw new Error("Phone verification could not be completed. Request a new code and try again.");
          beginRegistration({ phone, challengeId: result.challenge_id, token: result.registration_token });
          navigate('/register', { replace: true });
          return;
        }
        if (!result.user) throw new Error("The server did not return an account. Please try signing in again.");
        user = result.user;
        destination = '/home';
      } else if (register) {
        const phone = `+91${mobile}`;
        user = (await customerApi.register({
          phone,
          challenge_id: registrationChallengeId,
          registration_token: registrationToken,
          name: fullName.trim(),
          city: city.trim() || DEFAULT_CITY,
          account_type: accountType as Role,
          notifications_enabled: Boolean(form.get('notifications_enabled')),
          adult_consent: adultConsent,
          terms_accepted: termsAccepted,
          date_of_birth: dateOfBirth,
          ...(accountType === 'boy' && referralCode ? { referral_code: referralCode } : {}),
        })).user;
        clearReferral();
      } else if (accountLink) {
        const phone = `+91${mobile}`;
        if (!linkOtpRequested) {
          const result = await customerApi.requestWebsitePhoneLinkOtp(email, password, phone);
          setChallengeId(result.challenge_id);
          setLinkOtpRequested(true);
          setNotice(result.message);
          setOtpDigits('');
          return;
        }
        user = (await customerApi.verifyWebsitePhoneLinkOtp(phone, challengeId, otpDigits)).user;
      } else {
        const phone = `+91${mobile}`;
        if (!otpRequested) {
          const result = await customerApi.requestWebsiteLoginOtp(phone);
          if (!result.challenge_id) throw new Error(result.message);
          setChallengeId(result.challenge_id);
          setOtpRequested(true);
          setNotice(result.message);
          setOtpDigits('');
          return;
        }
        const result = await customerApi.verifyWebsiteLoginOtp(phone, challengeId, otpDigits);
        if (result.registration_required) {
          if (!result.challenge_id || !result.registration_token) throw new Error("Phone verification could not be completed. Request a new code and try again.");
          beginRegistration({ phone, challengeId: result.challenge_id, token: result.registration_token });
          navigate('/register', { replace: true });
          return;
        }
        if (!result.user) throw new Error("The server did not return an account. Please try signing in again.");
        user = result.user;
      }
      const profile = customerProfile(user);
      // Only the photo saved on the account is shown; a new member sees their initial until they upload one.
      signIn(profile);
      navigate(destination, { replace: true });
    } catch (cause) {
      showApiError(cause);
      // The phone verification expired or was already used: go back to verifying the same number. The name and
      // profile type entered so far stay filled in.
      if (register && registrationVerified && cause instanceof ApiRequestError && (cause.fieldErrors.challenge_id || cause.fieldErrors.registration_token)) {
        setOtpRequested(false);
        setChallengeId('');
        setOtpDigits('');
        clearRegistration();
        navigate('/register', { replace: true, state: { phone: `+91${phoneDigits}` } });
      }
    } finally { setBusy(false); }
  }
  return <section className="auth-wrap page nc-auth-screen"><aside className="auth-art"><span className="pill auth-art-badge"><Heart size={14} /> LUVZY</span><div className="auth-art-caption"><h2>{"Connection starts with a hello."}</h2><p>{"A warm, modern space to explore profiles, chat, and introduce yourself."}</p></div><img className="auth-art-image" src="/images/main-model.webp" width={1024} height={1536} alt="" aria-hidden="true" loading="lazy" decoding="async" /></aside><div className="auth-card nc-auth-card"><Link className="link nc-back" to="/"><ArrowLeft size={16} /> {"Back"}</Link><div className="nc-auth-intro"><span className="eyebrow">{register ? "JOIN THE COMMUNITY" : registrationIntent ? "SECURE REGISTRATION" : "WELCOME BACK"}</span><h1>{register ? (registrationVerified ? "Create your account" : "Verify your mobile number") : accountLink ? "Link your mobile number" : registrationIntent ? "Verify your mobile number" : "Sign in to LUVZY"}</h1><p>{register ? (registrationVerified ? "Your mobile number is verified. Complete your profile to continue." : "Enter your number and verify it first. Then complete your profile to join.") : accountLink ? "Verify your existing account once to link a mobile number for future sign-ins." : registrationIntent ? "Enter your number and verify it first. New numbers will continue to account setup." : "Continue securely with your mobile number."}</p></div>
    <form onSubmit={submit} noValidate><div className="form-stack">
      {otpStep && notice && <p className="nc-auth-notice" role="status">{notice}</p>}
      {!register && accountLink && !otpStep && <Field label={"Email address"} required error={fieldErrors.email?.[0]}><input name="email" type="email" autoComplete="email" placeholder="you@example.com" value={linkEmailValue} aria-invalid={Boolean(fieldErrors.email)} onChange={(event) => { setLinkEmailValue(event.currentTarget.value); clearFieldError('email'); }} /></Field>}
      {register && registrationVerified && <p className="nc-auth-notice" role="status">{t('registration.form.phone_verified', { phone: phoneDigits })}</p>}
      {register && registrationVerified && <>
        <Field label={"Full name"} required error={getFieldError('name')}><input name="name" autoComplete="name" maxLength={120} required value={fullName} aria-invalid={Boolean(getFieldError('name'))} onChange={(event) => { setFullName(event.currentTarget.value); clearFieldError('name'); }} /></Field>
        <Field label={"Date of birth"} required error={dobInlineError}><input name="date_of_birth" type="date" max={eighteenYearsAgo()} value={dateOfBirth} onChange={(event) => { setDateOfBirth(event.target.value); clearFieldError('date_of_birth'); }} required aria-invalid={Boolean(dobInlineError)} /></Field>
        <Field label={"City"} error={getFieldError('city')}><input name="city" autoComplete="address-level2" maxLength={120} value={city} aria-invalid={Boolean(getFieldError('city'))} onChange={(event) => { setCity(event.currentTarget.value); clearFieldError('city'); }} /></Field>

        <fieldset className={`nc-profile-type${getFieldError('account_type') ? ' is-invalid' : ''}`} aria-invalid={Boolean(getFieldError('account_type'))} aria-describedby={getFieldError('account_type') ? 'account-type-error' : undefined}><legend>{"Profile type"} <i>*</i></legend><div className="nc-profile-toggle" role="group" aria-label={"Profile type"}><button type="button" className={accountType === 'boy' ? 'selected' : ''} aria-pressed={accountType === 'boy'} onClick={() => { setAccountType('boy'); clearFieldError('account_type'); }}>{"Boy"}</button><button type="button" className={accountType === 'girl' ? 'selected' : ''} aria-pressed={accountType === 'girl'} onClick={() => { setAccountType('girl'); clearFieldError('account_type'); }}>{"Girl"}</button></div>{getFieldError('account_type') && <small id="account-type-error" className="nc-field-error" role="alert">{getFieldError('account_type')}</small>}</fieldset>
        {accountType === 'boy' && <Field label={"Referral code (optional)"} error={getFieldError('referral_code')}><input name="referral_code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={16} value={referralCode} aria-invalid={Boolean(getFieldError('referral_code'))} onChange={(event) => { setReferralCode(event.currentTarget.value); clearFieldError('referral_code'); }} /></Field>}
      </>}
      {accountLink && !otpStep && <Field label={"Current account password"} required error={fieldErrors.password?.[0]}><input name="password" type="password" autoComplete="current-password" value={linkPasswordValue} aria-invalid={Boolean(fieldErrors.password)} onChange={(event) => { setLinkPasswordValue(event.currentTarget.value); clearFieldError('password'); }} /></Field>}
      {(!register || !registrationVerified) && !otpStep && <Field label={"Mobile number"} required error={fieldErrors.phone?.[0]}><div className="nc-phone-input"><span aria-hidden="true">+91</span><input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder={"10-digit mobile number"} value={phoneDigits} aria-invalid={Boolean(fieldErrors.phone)} onChange={(event) => updatePhone(event.currentTarget.value)} /></div></Field>}
      {otpStep && <Field label={"Verification code"} error={fieldErrors.otp?.[0]}><div className="nc-otp-cells" role="group" aria-label={"Verification code"}>{Array.from({ length: 6 }, (_, index) => <input key={index} ref={(element) => { otpRefs.current[index] = element; }} className="nc-otp-cell" name={index === 0 ? 'otp' : undefined} type="text" inputMode="numeric" autoComplete={index === 0 ? 'one-time-code' : 'off'} aria-label={t('auth.otp.digit_aria', { number: index + 1 })} aria-invalid={Boolean(fieldErrors.otp)} value={otpDigits[index] ?? ''} onChange={(event) => updateOtp(index, event.currentTarget.value)} onKeyDown={(event) => handleOtpKeyDown(index, event)} onPaste={(event) => pasteOtp(index, event)} />)}</div></Field>}
      {register && registrationVerified && <><div className="nc-consent-field"><label className="check-line nc-consent"><input type="checkbox" name="adult_consent" required checked={adultConsent} aria-invalid={Boolean(getFieldError('adult_consent'))} aria-describedby={getFieldError('adult_consent') ? 'adult-consent-error' : undefined} onChange={(event) => { setAdultConsent(event.currentTarget.checked); clearFieldError('adult_consent'); }} /><span><TextWithLinks k="registration.form.adult_consent" params={{ privacy: <Link to="/privacy-policy">{"Privacy Policy"}</Link> }} /></span></label>{getFieldError('adult_consent') && <p id="adult-consent-error" className="nc-field-error nc-consent-error" role="alert">{getFieldError('adult_consent')}</p>}</div><div className="nc-consent-field"><label className="check-line nc-consent"><input type="checkbox" name="terms_accepted" required checked={termsAccepted} aria-invalid={Boolean(getFieldError('terms_accepted'))} onChange={(event) => { setTermsAccepted(event.currentTarget.checked); clearFieldError('terms_accepted'); }} /><span>{"I agree to the "}<a href="/terms" target="_blank" rel="noopener noreferrer">{"Terms of Service"}</a>{" and "}<a href="/community-guidelines" target="_blank" rel="noopener noreferrer">{"Community Guidelines"}</a></span></label>{getFieldError('terms_accepted') && <p className="nc-field-error nc-consent-error" role="alert">{getFieldError('terms_accepted')}</p>}</div><label className="check-line nc-consent"><input type="checkbox" name="notifications_enabled" defaultChecked /><span>{"Send me in-app notifications about messages, calls and likes. You can turn this off later in Settings."}</span></label></>}
    </div>{error && <p className="form-error" role="alert">{error}</p>}{otpStep && <div className="nc-otp-actions"><button className="link" type="button" onClick={() => { setOtpRequested(false); setLinkOtpRequested(false); setOtpDigits(''); setChallengeId(''); setError(''); setNotice(''); setFieldErrors({}); }}>{"Change number"}</button><button className="link" type="button" onClick={() => void resendCode()} disabled={busy}>{"Resend code"}</button></div>}<button className="btn primary nc-submit" type="submit" disabled={busy || (register && registrationVerified && !registrationReady)}>{busy ? "Connecting…" : register ? registrationVerified ? "Create account" : otpStep ? "Verify phone number" : "Send verification code" : otpStep ? accountLink ? "Verify and link account" : "Verify and sign in" : "Send verification code"} <ArrowRight size={16} /></button></form>
    {!register && <button className="link nc-link-account" type="button" onClick={() => { setAccountLink((current) => !current); setOtpRequested(false); setLinkOtpRequested(false); setOtpDigits(''); setChallengeId(''); setError(''); setNotice(''); }}>{accountLink ? "Back to phone sign in" : "First time here? Link an existing account"}</button>}
    <div className="auth-bottom nc-auth-switch">{register ? "Already have an account?" : "New to LUVZY?"} <Link to={register ? '/login' : '/register'}>{register ? "Sign in" : "Create an account"}</Link></div><p className="nc-auth-disclaimer"><Shield size={14} /> {"Secure account sign-in."}</p>
  </div></section>;
}

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return <label className={`field nc-field${error ? ' is-invalid' : ''}`}><span>{label}{required && <i> *</i>}</span>{children}{error && <small className="nc-field-error" role="alert">{error}</small>}</label>;
}

function HomePage() {
  const { profile } = useDemoStore();
  const [spotlightProfile, setSpotlightProfile] = useState<HomeProfile | null>(null);
  const [spotlightBooking, setSpotlightBooking] = useState<SpotlightBooking | null>(null);
  const [spotlightSettings, setSpotlightSettings] = useState<SpotlightSettings | null>(null);
  // Members who liked me or showed interest in me: the newest few for the Home section, and how many in total.
  const [likedYou, setLikedYou] = useState<{ people: ReceivedLikeProfile[]; total: number | null } | null>(null);
  const [likedYouError, setLikedYouError] = useState(false);
  const [activeSettled, setActiveSettled] = useState(false);
  const [featuredSettled, setFeaturedSettled] = useState(false);
  const [spotlightSettled, setSpotlightSettled] = useState(false);
  const markActiveSettled = useCallback(() => setActiveSettled(true), []);
  const likedYouRequest = useRef(0);
  const loadLikedYou = useCallback(() => {
    const generation = ++likedYouRequest.current;
    void customerApi.likesReceived(1, HOME_LIKED_YOU_COUNT).then(({ data, meta }) => {
      if (generation !== likedYouRequest.current) return;
      if (!Array.isArray(data)) throw new Error('The likes response was invalid.');
      setLikedYou({ people: data, total: typeof meta?.total === 'number' ? meta.total : data.length });
      setLikedYouError(false);
    }).catch(() => {
      if (generation !== likedYouRequest.current) return;
      // Keep what was shown before; with nothing loaded yet, the count is unknown rather than 0.
      setLikedYou((current) => current ?? { people: [], total: null });
      setLikedYouError(true);
    });
  }, []);
  const loadFeaturedProfile = useCallback(() => {
    void customerApi.spotlightCurrent()
      .then(({ data }) => setSpotlightProfile(data))
      .catch(() => setSpotlightProfile(null))
      .finally(() => setFeaturedSettled(true));
  }, []);
  const loadSpotlightStatus = useCallback(() => {
    void Promise.all([customerApi.spotlightSettings(), customerApi.spotlightBookings()]).then(([settings, history]) => {
      setSpotlightSettings(settings);
      const today = currentDateInTimezone(settings.timezone || 'UTC');
      setSpotlightBooking(history.data.find((booking) => booking.status === 'confirmed' && booking.dates.some((date) => date >= today)) ?? null);
    }).catch(() => {
      setSpotlightSettings(null);
      setSpotlightBooking(null);
    }).finally(() => setSpotlightSettled(true));
  }, []);
  useRealtimeRefresh(['home', 'likes', 'spotlight'], () => {
    loadLikedYou();
    loadFeaturedProfile();
    loadSpotlightStatus();
  });
  useEffect(() => {
    loadFeaturedProfile();
    loadSpotlightStatus();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') loadFeaturedProfile();
    };
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [loadFeaturedProfile, loadSpotlightStatus]);
  useEffect(() => {
    loadLikedYou();
    // Without realtime, re-check now and then so a new like shows in "Liked you" without a reload.
    const timer = window.setInterval(() => {
      if (!document.hidden && !isRealtimeConnected()) loadLikedYou();
    }, LIVE_FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadLikedYou]);
  const spotlightLoading = !featuredSettled || !spotlightSettled;
  // Only boys buy a Spotlight; the team picks the featured girls. can_book === false from the API closes it for a boy too.
  const canBookSpotlight = profile.role === 'boy' && spotlightSettings?.can_book !== false;
  // The hero does not wait for the likes list.
  const homeHeroLoading = !activeSettled;
  const randomCall = <CallButton person={randomCallPlaceholder} featured label={"Start Random Call"} />;
  return <section className="page nc-home">
    {homeHeroLoading
      ? <SkeletonScope label="Loading Home overview"><HomeCallHero skeleton profile={{ ...profile, photo: SKELETON_IMAGE }} randomCall={randomCall} /></SkeletonScope>
      : <HomeCallHero profile={profile} randomCall={randomCall} />}
    <HomeActiveProfilesSection key={profile.role} targetType={profile.role === 'girl' ? 'boy' : 'girl'} onSettled={markActiveSettled} />
    {profile.role === 'boy' && <section className="nc-random-call nc-random-call-home" aria-labelledby="home-random-title">
      <div className="nc-random-mark"><Video size={28}/></div>
      <div className="nc-random-copy"><span className="nc-random-tag">{"✦ EXPLORE A SURPRISE CONNECTION"}</span><h2 id="home-random-title">{"Random Video Calls"}</h2><p>{"Get a surprise suggestion from active profiles and start a spontaneous video call."}</p></div>
      <div className="nc-random-selection"><small>{"Verified profiles matched to your balance"}</small></div>
      <div className="nc-random-actions"><CallButton person={randomCallPlaceholder} featured label={"Find Random Call"} /></div>
    </section>}
    <HomeStories />
    {spotlightLoading
      ? <SkeletonScope label="Loading featured spotlight"><HomeSpotlightPromotion enabled canBook={profile.role === 'boy'} /></SkeletonScope>
      : <>
        {/* Today's featured member stays on Home for everyone; boys are also invited to book their own day. */}
        {spotlightProfile && <HomeSpotlightProfile person={spotlightProfile} canCall={profile.role === 'boy'} timezone={spotlightSettings?.timezone ?? 'UTC'} invite={canBookSpotlight && !spotlightBooking && spotlightSettings?.visible === true && spotlightSettings.enabled} />}
        {spotlightBooking
          ? <HomeSpotlightStatus booking={spotlightBooking} timezone={spotlightSettings?.timezone ?? 'UTC'} readOnly={profile.role === 'girl'} />
          : canBookSpotlight && !spotlightProfile && spotlightSettings?.visible && <HomeSpotlightPromotion enabled={spotlightSettings.enabled} />}
      </>}
    <HomeLikedYou people={likedYou?.people ?? []} total={likedYou?.total ?? null} loading={likedYou === null} error={likedYouError} onRetry={loadLikedYou} />
  </section>;
}

function HomeActiveProfilesSection({ targetType, onFavoriteChange, onSummary, onSettled }: { targetType: Role; onFavoriteChange?: () => void; onSummary?: (summary: { online: number; featured: { name: string; photo: string | null } | null }) => void; onSettled?: () => void }) {
  const t = englishText;
  const trackRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [activeProfiles, setActiveProfiles] = useState<ActiveProfile[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pendingLikes, setPendingLikes] = useState<string[]>([]);
  const requestGeneration = useRef(0);
  const hasSuccessfulLoad = useRef(false);
  const activeProfilesRequest = useRef<AbortController | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(isRealtimeConnected);
  const loadActiveProfiles = useCallback(async () => {
    const generation = ++requestGeneration.current;
    activeProfilesRequest.current?.abort();
    const controller = new AbortController();
    activeProfilesRequest.current = controller;
    if (!hasSuccessfulLoad.current) setLoading(true);
    setError(false);
    try {
      const result = await customerApi.activeProfiles(controller.signal, ACTIVE_CAROUSEL_LIMIT);
      if (generation !== requestGeneration.current || controller.signal.aborted) return;
      const online = result.data.filter((person) => person.online);
      setActiveProfiles(online);
      setOnlineCount(result.online_count);
      onSummary?.({ online: result.online_count, featured: online[0] ? { name: online[0].name, photo: online[0].photo } : null });
      hasSuccessfulLoad.current = true;
    } catch {
      if (generation !== requestGeneration.current || controller.signal.aborted || hasSuccessfulLoad.current) return;
      setError(true);
    } finally {
      if (generation === requestGeneration.current) {
        activeProfilesRequest.current = null;
        setLoading(false);
        onSettled?.();
      }
    }
  }, [onSummary, onSettled]);
  useRealtimeRefresh(['profiles', 'presence', 'home', 'favorites', 'likes'], () => { void loadActiveProfiles(); });
  useEffect(() => {
    const handleStatus = (event: Event) => setRealtimeConnected(Boolean((event as CustomEvent<{ connected?: boolean }>).detail?.connected));
    window.addEventListener('luvzy:realtime-status', handleStatus);
    return () => window.removeEventListener('luvzy:realtime-status', handleStatus);
  }, []);
  useEffect(() => {
    if (realtimeConnected) return;
    const fallbackTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadActiveProfiles();
    }, 15000);
    return () => window.clearInterval(fallbackTimer);
  }, [realtimeConnected, loadActiveProfiles]);
  useEffect(() => {
    void loadActiveProfiles();
    return () => {
      requestGeneration.current += 1;
      activeProfilesRequest.current?.abort();
      activeProfilesRequest.current = null;
    };
  }, [loadActiveProfiles]);

  const toggleLike = async (person: ActiveProfile) => {
    setPendingLikes((pending) => [...pending, person.profile_key]);
    try {
      await customerApi.setActiveProfileLike(person.profile_key, !person.liked);
      setActiveProfiles((profiles) => profiles.map((item) => item.profile_key === person.profile_key ? { ...item, liked: !person.liked } : item));
      onFavoriteChange?.();
    } finally {
      setPendingLikes((pending) => pending.filter((key) => key !== person.profile_key));
    }
  };

  const scrollProfiles = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' });
  };

  // While loading, this same section renders placeholder profiles inside a skeleton scope.
  const shownProfiles = loading ? skeletonActiveProfiles(HOME_ACTIVE_PROFILE_SKELETON_COUNT) : activeProfiles;
  const shownOnline = loading ? 24 : onlineCount;
  const content = <>
    <div className="nc-connect-head">
      <div><span className="nc-connect-kicker"><i className="nc-connect-pulse" /> <TextWithLinks k="home.active.kicker" params={{ live: <b>{"LIVE"}</b> }} /></span><h2 id="home-connect-title">{targetType === 'boy' ? "Active Boys" : "Online Hosts"}</h2><p>{"Explore members who are online now."}</p></div>
      <div className="nc-connect-tools"><span className={`nc-connect-count${shownOnline === 0 ? ' is-empty' : ''}`}><i className="nc-activity-online" /> {t('home.active.count', { number: shownOnline })}</span>{!error && shownOnline > 0 && <Link className="nc-interested-all nc-online-all" to="/online">{"View all online"} <ArrowRight size={17} aria-hidden="true" /></Link>}{shownProfiles.length > 1 && <div className="nc-active-scroll-controls" aria-label={"Scroll active profiles"}><button type="button" aria-label={"Show previous profiles"} onClick={() => scrollProfiles(-1)}><ArrowLeft size={17}/></button><button type="button" aria-label={"Show more profiles"} onClick={() => scrollProfiles(1)}><ArrowRight size={17}/></button></div>}</div>
    </div>
    {error ? <div className="nc-home-empty" role="alert"><p>{"Active profiles could not be loaded."}</p><button className="btn outline" type="button" onClick={() => void loadActiveProfiles()}>{"Try again"}</button></div> : shownProfiles.length ? <div className="nc-active-carousel"><div id="active-profiles-track" className="nc-dashboard-people nc-active-track" ref={trackRef} role="region" aria-label={targetType === 'boy' ? "Online boys profiles" : "Online host profiles"} tabIndex={0}>{shownProfiles.map((person, index) => {
      const contactOptions = [
        { mode: 'video' as const, enabled: person.video_call_enabled, rate: person.is_paid_host ? person.coins_per_minute_video ?? 0 : 0, label: "Video Call", Icon: Video },
        { mode: 'audio' as const, enabled: person.audio_call_enabled, rate: person.is_paid_host ? person.coins_per_minute_audio ?? 0 : 0, label: "Audio Call", Icon: Phone },
        { mode: 'chat' as const, enabled: person.chat_enabled, rate: person.chat_coins_per_package ?? 0, label: '', Icon: MessageCircle },
      ].filter((option) => option.enabled && (targetType !== 'boy' || option.mode === 'chat'));
      const callPerson: Person = {
        id: -(index + 1), name: person.name, age: person.age ?? 0, ageKnown: person.age != null, city: '', bio: '', work: '', interests: [],
        photo: person.photo ?? fallbackProfilePhoto(person.name, targetType), role: targetType, distance: '', profileKey: person.profile_key, verified: person.verified,
      };
      const fallbackPhoto = fallbackProfilePhoto(person.name, targetType);
      const accessibleName = person.age ? `${person.name}, ${person.age}` : person.name;
      const photoContent = <><img src={callPerson.photo} alt={person.photo ? t('common.profile.photo_alt', { name: person.name }) : t('common.profile.photo_alt_sample', { name: person.name })} loading="lazy" onError={(event) => { if (event.currentTarget.src !== new URL(fallbackPhoto, window.location.href).href) event.currentTarget.src = fallbackPhoto; }}/><span className="nc-dashboard-online">{"Online"}</span></>;
      // Opens the member's profile page, like an Explore card. Needs the member's handle or id from the API; without one the photo stays static.
      const photo = person.handle || person.id
        ? <button type="button" className="nc-dashboard-photo nc-explore-person-open" onClick={() => navigate(memberPath(person), { state: { from: '/home' } })} aria-label={t('home.active.view_aria', { name: accessibleName })}>{photoContent}</button>
        : <div className="nc-dashboard-photo" aria-label={accessibleName}>{photoContent}</div>;
      return <article className={`nc-dashboard-person${contactOptions.length ? '' : ' nc-dashboard-person-no-actions'}`} key={person.profile_key} ref={reveal}>
        {photo}
        {targetType !== 'boy' && <button className="nc-dashboard-like" type="button" aria-label={t(person.liked ? 'home.active.unlike_aria' : 'home.active.like_aria', { name: person.name })} aria-pressed={person.liked} disabled={pendingLikes.includes(person.profile_key)} onClick={() => void toggleLike(person)}><Heart size={18} fill={person.liked ? 'currentColor' : 'none'} /></button>}
        <div className="nc-dashboard-person-info"><strong>{accessibleName} {person.verified && <span aria-label={"Verified"}>✓</span>}</strong></div>
        {(contactOptions.length > 0 || targetType === 'boy') && <div className={`nc-dashboard-person-actions nc-active-actions nc-active-actions-${contactOptions.length + (targetType === 'boy' ? 1 : 0)}${contactOptions.length + (targetType === 'boy' ? 1 : 0) === 3 ? '' : ' nc-actions-equal'}`} role="group" aria-label={t('home.active.contact_options_aria', { name: person.name })}>
          {targetType === 'boy' && <button type="button" className={`nc-active-interest-action${person.liked ? ' is-interested' : ''}`} aria-pressed={person.liked} aria-label={t(person.liked ? 'home.active.interest_withdraw_aria' : 'home.active.interest_show_aria', { name: person.name })} disabled={pendingLikes.includes(person.profile_key)} onClick={() => void toggleLike(person)}><Heart size={17} fill={person.liked ? 'currentColor' : 'none'} /><span>{person.liked ? "Interested" : "Interest"}</span></button>}
          {contactOptions.map(({ mode, rate, label, Icon }) => mode === 'chat'
            ? <div key={mode} className={`nc-dashboard-action-icon nc-dashboard-action-${mode}`} role="img" title={person.is_paid_host ? t('home.active.chat_paid_title', { rate, limit: person.chat_message_limit ?? 20 }) : "Standard interaction · no paid rate"} aria-label={person.is_paid_host ? t('home.active.chat_paid_aria', { rate, limit: person.chat_message_limit ?? 20 }) : "Chat available as a standard interaction with no paid rate"}><Icon size={21} aria-hidden="true" /><span className="nc-active-action-label" aria-hidden="true">{"Chat"}</span></div>
            : <CallButton key={mode} person={{ ...callPerson, coinsPerMinute: rate }} mode={mode} compact activeOption dashboardAction label={label} />)}
        </div>}
      </article>;
    })}</div></div> : <div className="nc-active-empty" aria-live="polite">
      <div className="nc-active-empty-art" aria-hidden="true"><span className="nc-active-empty-glow"/><span className="nc-active-empty-icon"><UsersRound size={28}/></span><i className="nc-active-empty-dot"/></div>
      <div className="nc-active-empty-copy"><span className="nc-active-empty-kicker">{"A QUIET MOMENT"}</span><h3>{"No eligible profiles are online"}</h3><p>{"Members appear here when they’re online."}</p></div>
      <button className="nc-active-empty-refresh" type="button" onClick={() => void loadActiveProfiles()}><RefreshCw size={16}/> {"Check again"}</button>
    </div>}
  </>;
  return <section className="nc-connect-section" aria-labelledby="home-connect-title">
    {loading ? <SkeletonScope label={targetType === 'boy' ? "Loading active boys" : "Loading online hosts"}>{content}</SkeletonScope> : content}
  </section>;
}

function HomeSpotlightPromotion({ enabled, canBook = true }: { enabled: boolean; canBook?: boolean }) {
  return <section className="nc-spotlight-promotion"><span className="spotlight-mark"><Sparkles size={23} /></span><div><span className="eyebrow">{"FEATURED SPOTLIGHT"}</span><h2>{"Your Moment in the Spotlight"}</h2><p>{"Feature your profile and get noticed by more people."}</p></div>{!canBook ? null : enabled ? <Link to="/featured-spotlight" className="btn primary">{"Get Featured"} <ArrowRight size={17} /></Link> : <span className="spotlight-disabled-label">{"Bookings temporarily unavailable"}</span>}</section>;
}

function HomeSpotlightStatus({ booking, timezone, readOnly = false }: { booking: SpotlightBooking; timezone: string; readOnly?: boolean }) {
  const t = englishText;
  const today = currentDateInTimezone(timezone);
  const active = booking.dates.includes(today);
  const future = booking.dates.filter((date) => date > today);
  const dates = future.join(', ');
  return <section className="nc-spotlight-status"><span className="spotlight-mark"><Sparkles size={20} /></span><div><span className="eyebrow">{"YOUR FEATURED SPOTLIGHT"}</span><h2>{active ? "You're in the Spotlight!" : "Your Spotlight Is Scheduled"}</h2><p>{active ? t('home.spotlight.status_active_text', { reference: booking.reference }) : t('home.spotlight.status_scheduled_text', { dates })}</p></div>{readOnly
    ? <span className="btn outline spotlight-status-label"><Check size={16} aria-hidden="true" /> {active ? "You're featured today" : "You're scheduled"}</span>
    : <Link to="/featured-spotlight" className="btn outline">{active ? "Manage Spotlight" : "View Booking"} <ArrowRight size={16} /></Link>}</section>;
}

/**
 * Today's featured member. Only boys start calls (girls receive them), so a girl sees Send interest and Chat. The "today" calendar
 * badge and the optional invite link show other members that a Spotlight is a one-day feature they can book too.
 */
function HomeSpotlightProfile({ person, canCall, timezone, invite }: { person: HomeProfile; canCall: boolean; timezone: string; invite: boolean }) {
  const t = englishText;
  const photo = person.photo;
  const today = new Date(`${currentDateInTimezone(timezone)}T00:00:00Z`);
  const todayDay = new Intl.DateTimeFormat('en-IN', { day: 'numeric', timeZone: 'UTC' }).format(today);
  const todayMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(today);
  const interests = person.interests ?? [];
  // Girls cannot call: they get the same Send interest toggle as the profile page and the story viewer.
  const [interested, setInterested] = useState(false);
  const [interestSaving, setInterestSaving] = useState(false);
  const interestState = useRef({ liked: false, interestSent: false });
  // A like or interest changed elsewhere (a listing, the profile page, another device): read it again.
  const [interestVersion, setInterestVersion] = useState(0);
  useRealtimeRefresh(['profiles', 'likes', 'favorites'], () => setInterestVersion((version) => version + 1));
  useEffect(() => {
    if (canCall) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const detail = await customerApi.homeProfile(person.id);
        if (cancelled || !detail) return;
        interestState.current = { liked: Boolean(detail.liked), interestSent: Boolean(detail.interest_sent) };
        setInterested(Boolean(detail.liked || detail.interest_sent));
      } catch { /* The button starts as not sent. */ }
    })();
    return () => { cancelled = true; };
  }, [canCall, person.id, interestVersion]);
  const toggleInterest = async () => {
    if (interestSaving) return;
    const next = !interested;
    setInterestSaving(true);
    setInterested(next);
    try {
      const result = await setMemberInterest(person.id, person.role, interestState.current, next);
      interestState.current = result;
      setInterested(result.liked || result.interestSent);
    } catch {
      setInterested(!next); // The API layer shows the error toast.
    } finally { setInterestSaving(false); }
  };
  return <section className="nc-featured-profile" aria-labelledby="home-featured-title" style={{ '--featured-photo': photo ? `url("${photo}")` : 'none' } as React.CSSProperties}>
    <div className="nc-featured-profile-photo">{photo ? <img src={photo} alt={t('common.profile.portrait_alt', { name: person.name })} loading="lazy" /> : <UsersRound size={40} aria-label={"No profile image uploaded"} />}<span className="nc-featured-today" role="img" aria-label={`Featured today, ${todayDay} ${todayMonth}`}><small>{"TODAY"}</small><strong>{todayDay}</strong><em>{todayMonth}</em></span></div>
    <div className="nc-featured-profile-details">
      <span className="nc-featured-profile-label"><Star size={15} fill="currentColor" /> {"Featured Spotlight"}<span className="nc-featured-profile-label-day">{"Today"}</span></span>
      <h2 id="home-featured-title">{nameWithAge(person)} {person.verified && <span aria-label={"Verified profile"}><Check size={15} /></span>}</h2>
      <p className="nc-featured-profile-location"><MapPin size={16} /> {person.city || "India"} <i /> <span className={`nc-featured-profile-online${person.online ? '' : ' is-offline'}`}><b /> {person.online ? "Online now" : "Featured member"}</span></p>
      <p className="nc-featured-profile-bio">“{person.bio}”</p>
      <div className="nc-featured-profile-interests" aria-label={"Interests"}>{interests.slice(0, 3).map((interest) => <span key={interest}>{interest}</span>)}</div>
    </div>
    <div className={`nc-featured-profile-actions${canCall ? "" : " is-interest"}`}>
      {canCall && <CallButton person={{
        id: person.id,
        name: person.name,
        age: person.age ?? 18,
        ageKnown: person.age != null,
        city: person.city,
        bio: person.bio,
        work: person.work,
        interests,
        photo: photo ?? '',
        role: person.role,
        distance: '',
        rateUnknown: true,
        verified: person.verified,
      }} label={"Video Call"} />}
      {!canCall && <button type="button" className={`nc-featured-interest${interested ? ' is-interested' : ''}`} aria-pressed={interested} aria-label={interested ? t('discovery.member.interested_aria', { name: person.name }) : t('discovery.member.send_interest_aria', { name: person.name })} disabled={interestSaving} onClick={() => void toggleInterest()}>{interested ? <><Check size={19} aria-hidden="true" />{"Interested"}</> : <><Heart size={19} aria-hidden="true" />{"Send interest"}</>}</button>}
      <Link to={chatPath(person)}><MessageCircle size={19} /> {"Chat now"}</Link>
      {invite && <Link to="/featured-spotlight" className="nc-featured-invite"><Sparkles size={15} aria-hidden="true" /> {"Get featured for a day"} <ArrowRight size={14} aria-hidden="true" /></Link>}
    </div>
  </section>;
}


/** Why this member appears in "Liked you": a like, an interest, or both (and whether it is mutual). */
function likedYouReason(person: ReceivedLikeProfile) {
  if (person.liked_back) return person.liked_you ? "♥ Mutual like" : "✦ Mutual interest";
  if (person.liked_you && person.interested_in_you) return "♥ Liked you · Interested";
  return person.liked_you ? "♥ Liked you" : "✦ Interested in you";
}

function HomeLikedYou({ people, total: loadedTotal, loading, error, onRetry }: { people: ReceivedLikeProfile[]; total: number | null; loading: boolean; error: boolean; onRetry: () => void }) {
  const t = englishText;
  // While loading, this same section renders placeholder members inside a skeleton scope.
  const total = loading ? 24 : loadedTotal;
  const featuredPeople = (loading ? skeletonLikes(HOME_LIKED_YOU_COUNT) : people).slice(0, HOME_LIKED_YOU_COUNT);
  const isEmpty = !loading && !error && featuredPeople.length === 0;
  const content = <>
    <header className="nc-interested-header">
      <div className="nc-interested-heading">
        <span className="nc-interested-icon"><Heart size={23} fill="currentColor" /></span>
        <span className="nc-interested-divider" aria-hidden="true" />
        <div><h2 id="home-liked-you-title">{"Liked you"}</h2><p>{"People who liked you or showed interest in you."}</p></div>
        {total !== null && <span className="nc-interested-count">{t('home.liked_you.count', { count: total, total })}</span>}
      </div>
      {!error && (total ?? 0) > 0 && <Link className="nc-interested-all" to="/likes">{"View all likes"} <ArrowRight size={17} /></Link>}
    </header>
    {error && featuredPeople.length === 0 ? <div className="nc-home-empty" role="alert"><p>{"Likes could not be loaded."}</p><button className="btn outline" type="button" onClick={onRetry}>{"Try again"}</button></div> : featuredPeople.length === 0 ? <div className="nc-favorites-empty" role="status">
      <svg className="nc-favorites-empty-art" viewBox="0 0 180 116" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="favorites-heart-fill" x1="61" y1="29" x2="115" y2="94" gradientUnits="userSpaceOnUse"><stop stopColor="#FF5BD6"/><stop offset="1" stopColor="#8B2BDD"/></linearGradient>
          <linearGradient id="favorites-heart-stroke" x1="58" y1="25" x2="123" y2="91" gradientUnits="userSpaceOnUse"><stop stopColor="#FFD1FF"/><stop offset=".52" stopColor="#FF69E9"/><stop offset="1" stopColor="#C65BFF"/></linearGradient>
          <filter id="favorites-heart-glow" x="32" y="4" width="117" height="115" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="8"/></filter>
        </defs>
        <path d="M89 96 52 63C28 41 62 14 89 43c27-29 61-2 37 20L89 96Z" fill="#F439D2" opacity=".62" filter="url(#favorites-heart-glow)"/>
        <path d="M89 91 56 61C35 42 64 20 89 47c25-27 54-5 33 14L89 91Z" fill="url(#favorites-heart-fill)" stroke="url(#favorites-heart-stroke)" strokeWidth="2.4"/>
        <ellipse cx="90" cy="60" rx="62" ry="15" transform="rotate(-12 90 60)" stroke="#F35BDF" strokeWidth="1.5"/>
        <path d="m143 10 2.8 7.2L153 20l-7.2 2.8L143 30l-2.8-7.2L133 20l7.2-2.8L143 10Z" fill="#F6A6FF"/>
        <path d="m30 91 2.1 5.4 5.4 2.1-5.4 2.1-2.1 5.4-2.1-5.4-5.4-2.1 5.4-2.1L30 91Z" fill="#F6A6FF"/>
        <ellipse cx="90" cy="105" rx="32" ry="3" fill="#F449D5" opacity=".6"/>
      </svg>
      <p>{"When someone likes you or shows interest in you, they’ll appear here."}</p>
    </div> : <div className="nc-interested-grid">
      {featuredPeople.map((person, index) => <Link ref={reveal} className={`nc-interest-card${index === 0 ? ' is-featured' : ''}`} key={person.id} to={memberPath(person)} state={{ from: '/home' }} aria-label={t('home.liked_you.card_aria', { name: person.name, reason: likedYouReason(person).replace(/^[♥✦]\s*/u, ''), time: storyRelativeTime(person.received_at) })}>
        <img src={person.photo ?? fallbackProfilePhoto(person.name, person.role)} alt={person.photo ? t('common.profile.portrait_alt', { name: person.name }) : t('common.profile.photo_alt_sample', { name: person.name })} loading="lazy" />
        {person.online && <span className="nc-interest-online"><i /> {"Online"}</span>}
        <span className="nc-interest-like" aria-hidden="true">{person.liked_you ? <Heart size={18} fill="currentColor" /> : <Sparkles size={18} />}</span>
        <span className="nc-interest-card-copy"><span className="nc-interest-you">{likedYouReason(person)}</span><strong>{person.age === null ? person.name : `${person.name}, ${person.age}`} {person.verified && <span aria-label={"Verified"}>✓</span>}</strong><small><MapPin size={14} /> {person.city || "India"} · {storyRelativeTime(person.received_at)}</small></span>
      </Link>)}
    </div>}
  </>;
  return <section id="home-liked-you" className={`nc-interested${featuredPeople.length === 1 ? ' has-one' : featuredPeople.length === 2 ? ' has-two' : ''}${isEmpty ? ' is-empty' : ''}`} aria-labelledby="home-liked-you-title" aria-busy={loading}>
    {loading ? <SkeletonScope label="Loading likes">{content}</SkeletonScope> : content}
  </section>;
}

type HomeStoryGroup = { user: HomeStory['author']; stories: HomeStory[] };
/** "2 hours ago" in English. */
const storyRelativeTime = (value: string | null) => value ? formatRelative(value) : "Recently";

/** The story's accepted formats and sizes: the server's `upload_limits`, else the older flat fields and today's formats. */
const storyLimits = (settings: HomeStorySettings | null) => resolveLimits(settings?.upload_limits, settings);
const storyFileKind = (file: File, settings: HomeStorySettings | null): 'image' | 'video' | null => fileKind(file, storyLimits(settings));
const storyByteLimit = (kind: 'image' | 'video' | null, settings: HomeStorySettings | null) => { const limits = storyLimits(settings); return kind === 'video' ? limits.maxVideoBytes : kind === 'image' ? limits.maxImageBytes : undefined; };
/** Synchronous type and size checks against the server's effective limits; returns an error message, or '' when the file is acceptable. */
function validateStoryFile(file: File, settings: HomeStorySettings | null, t: TranslateFn): string {
  const kind = storyFileKind(file, settings);
  if (!kind) {
    const limits = storyLimits(settings);
    const images = formatLabel(limits.imageExtensions);
    const videos = formatLabel(limits.videoExtensions);
    return `Choose ${formatArticle(images)} ${images} image, or ${formatArticle(videos)} ${videos} video.`;
  }
  if (file.size === 0) return "This file is empty. Choose another one.";
  const limit = storyByteLimit(kind, settings);
  if (limit && file.size > limit) return t(kind === 'video' ? 'stories.upload.too_large_video' : 'stories.upload.too_large_image', { size: megabytes(limit) });
  return '';
}
/** Reads a video's duration from its metadata; resolves null when the browser cannot read it so the server stays the judge. */
function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (value: number | null) => { window.clearTimeout(timer); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); resolve(value); };
    const timer = window.setTimeout(() => finish(null), 4000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => finish(null);
    video.src = url;
  });
}
/** Per-story reaction sync: what the user wants, and the last state the server confirmed (the rollback target). */
type ReactionSync = { desired: string | null; confirmed: string | null; confirmedCount: number };
/** Tapping the heart likes a story; holding it (or right-click, or the Up arrow key) offers these reactions. */
const STORY_LIKE = '❤️';
const STORY_REACTIONS = [['❤️', 'stories.reaction.love'], ['😂', 'stories.reaction.laugh'], ['😮', 'stories.reaction.wow'], ['😍', 'stories.reaction.heart_eyes'], ['😢', 'stories.reaction.sad'], ['🔥', 'stories.reaction.fire']] as const;
const STORY_LONG_PRESS_MS = 450;
const compactStoryCount = (value: number) => formatNumber(value, { notation: 'compact', maximumFractionDigits: 1 });
/** The size limits line under the file picker, as one sentence (the settings decide which parts exist). */
function storyLimitsText(settings: HomeStorySettings, t: TranslateFn): string {
  const limits = storyLimits(settings);
  const image = limits.maxImageBytes ? megabytes(limits.maxImageBytes) : '';
  const video = limits.maxVideoBytes ? megabytes(limits.maxVideoBytes) : '';
  const seconds = limits.maxVideoSeconds;
  if (image && video) return seconds ? t('stories.upload.limits_both_seconds', { image, video, seconds }) : t('stories.upload.limits_both', { image, video });
  if (image) return t('stories.upload.limits_image', { image });
  return seconds ? t('stories.upload.limits_video_seconds', { video, seconds }) : t('stories.upload.limits_video', { video });
}
function storyUploadErrorMessage(error: unknown, file: File | null, settings: HomeStorySettings | null, t: TranslateFn): string {
  const message = error instanceof Error && error.message ? error.message : "Story upload failed. Try again.";
  if (error instanceof ApiRequestError && error.status === 413) {
    const limit = file ? storyByteLimit(storyFileKind(file, settings), settings) : undefined;
    return limit ? `${message.replace(/\s+$/, '')} ${t('stories.upload.max_size', { size: megabytes(limit) })}` : message;
  }
  if (error instanceof ApiRequestError) return error.fieldErrors.media?.[0] ?? message;
  return message;
}

/** A member photo that shows the given fallback (their initial) when the photo cannot be loaded, e.g. a 404 or 403. */
function PhotoOrFallback({ src, fallback, loading }: { src: string; fallback: React.ReactNode; loading?: 'lazy' | 'eager' }) {
  const [failed, setFailed] = useState(false);
  return failed ? <>{fallback}</> : <img src={src} alt="" loading={loading} onError={() => setFailed(true)} />;
}

/** The story circle shows the member's latest story (an image, or a video's first frame); `fallback` (their profile photo) if it cannot load. */
function StoryRingCover({ story, fallback }: { story: HomeStory; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return story.media_type === 'video'
    ? <video src={`${story.media_url}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} onError={() => setFailed(true)} />
    : <img src={story.media_url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

const STORIES_VISIBILITY_REFRESH_MS = 30_000;

function HomeStories() {
  const t = englishText;
  const { profile } = useDemoStore();
  const [filter, setFilter] = useState<'all' | 'following'>('all');
  const [stories, setStories] = useState<HomeStory[]>([]);
  const [myStories, setMyStories] = useState<HomeStory[]>([]);
  const [settings, setSettings] = useState<HomeStorySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  // Only a member with a saved date of birth under 18 may not use stories; the strip explains instead of failing.
  const [notEligible, setNotEligible] = useState(false);
  const [viewingUserId, setViewingUserId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  // The browser cannot draw every accepted photo (Chrome shows no HEIC): then the dialog keeps its empty preview.
  const [previewFailed, setPreviewFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // True once the whole upload body reached the server: it may be publishing the story, so the dialog can no longer be cancelled.
  const [processing, setProcessing] = useState(false);
  const processingRef = useRef(false);
  const [checkingFile, setCheckingFile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileCheck = useRef(0);
  const uploadAbort = useRef<AbortController | null>(null);
  const lateRefresh = useRef<number | undefined>(undefined);
  // Stories this viewer session already reported as seen; shared with the viewer so a story is posted to /view once.
  const viewedStoryIds = useRef(new Set<number>());
  // Only the newest load may write results, so a late (silent) refresh never overwrites a newer filter's stories.
  const storiesGeneration = useRef(0);
  // When the strip last started loading; coming back to the tab reloads it only when this is 30 s old.
  const lastLoadAt = useRef(Date.now());

  // `silent` refreshes the strip in the background (after an upload) without swapping it back to the skeleton.
  const loadStories = useCallback(async (selectedFilter: 'all' | 'following' = filter, silent = false) => {
    const generation = ++storiesGeneration.current;
    lastLoadAt.current = Date.now();
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      // The member's own stories do not depend on the story settings, so both requests start together.
      const storySettingsPromise = customerApi.homeStorySettings();
      const ownStoriesPromise = customerApi.myHomeStories();
      // Both are awaited below unless the settings request throws or this load is superseded; without this
      // handler a failure of the own-stories request in those cases would surface as an unhandled rejection.
      ownStoriesPromise.catch(() => undefined);
      const storySettings = await storySettingsPromise;
      if (generation !== storiesGeneration.current) return;
      // Keep the limits even if the feed fails, so the create dialog still checks file size and type.
      setSettings(storySettings);
      rememberStoriesEnabled(storySettings.enabled !== false);
      const incomplete = storySettings.eligible === false;
      setNotEligible(incomplete);
      const [feed, own] = await Promise.all([
        storySettings.enabled && !incomplete ? customerApi.homeStories(selectedFilter) : Promise.resolve({ data: [], next_cursor: null }),
        ownStoriesPromise,
      ]);
      if (generation !== storiesGeneration.current) return;
      const merged = [...feed.data];
      own.data.filter((story) => story.status === 'approved' && story.expires_at && Date.parse(story.expires_at) > Date.now())
        .forEach((story) => { if (!merged.some((existing) => existing.id === story.id)) merged.push(story); });
      setStories(merged);
      setNextCursor(feed.next_cursor);
      setMyStories(own.data);
    } catch (requestError) {
      if (generation !== storiesGeneration.current) return;
      if (isStoriesAgeRestricted(requestError)) { setNotEligible(true); return; }
      if (!silent) setError(requestError instanceof Error && requestError.message ? requestError.message : "Stories could not be loaded.");
    } finally {
      if (generation === storiesGeneration.current) setLoading(false);
    }
  }, [filter]);
  useRealtimeRefresh(['stories'], () => { void loadStories(filter, true); });
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadAt.current >= STORIES_VISIBILITY_REFRESH_MS) void loadStories(filter, true);
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [filter, loadStories]);
  const loadMoreStories = async () => {
    if (!nextCursor || loadingMore) return;
    const generation = storiesGeneration.current;
    setLoadingMore(true);
    try {
      const page = await customerApi.homeStories(filter, nextCursor);
      if (generation !== storiesGeneration.current) return;
      setStories((current) => {
        const ids = new Set(current.map((story) => story.id));
        return [...current, ...page.data.filter((story) => !ids.has(story.id))];
      });
      setNextCursor(page.next_cursor);
    } catch (requestError) {
      if (generation !== storiesGeneration.current) return;
      setError(requestError instanceof Error && requestError.message ? requestError.message : "More stories could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadStories(filter);
    return () => { storiesGeneration.current += 1; };
  }, [filter, loadStories]);
  useEffect(() => () => { uploadAbort.current?.abort(); window.clearTimeout(lateRefresh.current); }, []);
  // The server may still publish a story whose upload was cancelled or lost at the last moment; look again shortly after so it is not left invisible.
  const refreshStoriesLater = () => {
    window.clearTimeout(lateRefresh.current);
    lateRefresh.current = window.setTimeout(() => void loadStories(filter, true), 1500);
  };
  // On a short screen the error sits below the fold of the scrolling dialog; bring it into view above the sticky actions.
  useEffect(() => {
    if (uploadError) document.querySelector('.nc-story-create-dialog .nc-story-upload-error')?.scrollIntoView?.({ block: 'nearest' });
  }, [uploadError]);
  useEffect(() => {
    setPreviewFailed(false);
    if (!file) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const groups = (() => {
    const grouped = new Map<number, HomeStoryGroup>();
    for (const story of stories) {
      if (story.status !== 'approved' || (story.expires_at && Date.parse(story.expires_at) <= Date.now())) continue;
      const group = grouped.get(story.user_id) ?? { user: story.author, stories: [] };
      group.stories.push(story);
      grouped.set(story.user_id, group);
    }
    return [...grouped.values()].map((group) => ({ ...group, stories: group.stories.sort((a, b) => Date.parse(a.published_at ?? a.created_at ?? '') - Date.parse(b.published_at ?? b.created_at ?? '')) }))
      .sort((a, b) => Number(a.stories.every((story) => story.viewed)) - Number(b.stories.every((story) => story.viewed)) || Date.parse(b.stories.at(-1)?.published_at ?? '') - Date.parse(a.stories.at(-1)?.published_at ?? '') || a.user.id - b.user.id);
  })();
  const ownActive = groups.find((group) => group.stories.some((story) => story.is_mine));
  const otherGroups = groups.filter((group) => !group.stories.every((story) => story.is_mine));
  const pendingCount = myStories.filter((story) => story.status === 'pending').length;
  const openGroup = (userId: number) => setViewingUserId(userId);
  const resetCreateForm = () => { fileCheck.current += 1; setFile(null); setUploadError(''); setCheckingFile(false); };
  // Closing (Cancel, X, Escape) while an upload is running aborts it and closes quietly: no error, progress reset.
  // Once the body is sent the server owns the request, so closing is refused until it answers.
  const closeCreate = () => {
    if (processingRef.current) return;
    const wasUploading = uploadAbort.current !== null;
    uploadAbort.current?.abort();
    uploadAbort.current = null;
    setSubmitting(false);
    setUploadProgress(null);
    setCreateOpen(false);
    resetCreateForm();
    if (wasUploading) refreshStoriesLater();
  };
  useDialogAccessibility(createOpen, closeCreate);
  // Stories switched off while the viewer or the create dialog is open: close both (and stop an upload) so they do not
  // reappear by themselves when stories come back on.
  useEffect(() => {
    if (settings?.enabled !== false || processingRef.current) return;
    uploadAbort.current?.abort();
    uploadAbort.current = null;
    fileCheck.current += 1;
    setSubmitting(false);
    setUploadProgress(null);
    setCreateOpen(false);
    setFile(null);
    setUploadError('');
    setCheckingFile(false);
    setViewingUserId(null);
  }, [settings?.enabled]);
  useEffect(() => {
    if (processing) document.querySelector<HTMLElement>('.nc-story-create-dialog')?.focus();
  }, [processing]);
  const chooseFile = async (chosen: File | null) => {
    const check = ++fileCheck.current;
    setUploadError('');
    setFile(null);
    setCheckingFile(false);
    if (!chosen) return;
    const problem = validateStoryFile(chosen, settings, t);
    if (problem) { setUploadError(problem); return; }
    const maxSeconds = storyLimits(settings).maxVideoSeconds;
    if (storyFileKind(chosen, settings) === 'video' && maxSeconds) {
      setCheckingFile(true);
      const seconds = await readVideoDuration(chosen);
      if (check !== fileCheck.current) return;
      setCheckingFile(false);
      if (seconds !== null && seconds > maxSeconds) {
        setUploadError(t('stories.upload.too_long', { seconds: maxSeconds }));
        return;
      }
    }
    setFile(chosen);
  };
  const submitStory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file || submitting) return;
    const problem = validateStoryFile(file, settings, t);
    if (problem) { setUploadError(problem); return; }
    const controller = new AbortController();
    uploadAbort.current = controller;
    setSubmitting(true);
    setUploadError('');
    setUploadProgress(0);
    try {
      const result = await customerApi.uploadHomeStory(file, (progress) => { if (uploadAbort.current === controller) setUploadProgress(progress); }, controller.signal, () => {
        if (uploadAbort.current !== controller) return;
        processingRef.current = true;
        setProcessing(true);
        setUploadProgress(100);
      });
      if (uploadAbort.current !== controller) return;
      const published: HomeStory = { ...result.data, is_mine: true };
      // Show the new story right away; the background refresh below reconciles with the server.
      // A story waiting for admin approval never joins the rail; it shows in "Your story submissions" instead.
      const awaitingReview = (result.moderation_status ?? result.data.status) === 'pending';
      if (!awaitingReview) setStories((current) => current.some((story) => story.id === published.id) ? current : [...current, published]);
      setMyStories((current) => [published, ...current.filter((story) => story.id !== published.id)]);
      if (awaitingReview) showToast({ type: 'success', title: "Submitted for review", message: "It goes live once approved." });
      setCreateOpen(false);
      resetCreateForm();
      void loadStories(filter, true);
    } catch (requestError) {
      if (uploadAbort.current !== controller || isUploadCancelled(requestError)) return;
      // The whole body was sent but no answer arrived (timeout, dropped connection): the story may exist anyway.
      if (processingRef.current && requestError instanceof ApiRequestError && requestError.status === 0) refreshStoriesLater();
      setUploadError(storyUploadErrorMessage(requestError, file, settings, t));
    } finally {
      if (uploadAbort.current === controller) {
        uploadAbort.current = null;
        processingRef.current = false;
        setProcessing(false);
        setSubmitting(false);
        setUploadProgress(null);
      }
    }
  };
  // Stories seen in the viewer turn their ring grey locally; no refetch is needed just to learn that.
  const closeViewer = () => {
    setViewingUserId(null);
    const seen = viewedStoryIds.current;
    setStories((current) => current.some((story) => seen.has(story.id) && !story.viewed) ? current.map((story) => seen.has(story.id) ? { ...story, viewed: true } : story) : current);
  };

  // The admin switched stories off: hide the whole section. A settings change arrives as a 'stories' realtime update and reloads it.
  const storiesOff = settings ? settings.enabled === false : !storiesLastKnownEnabled();
  if (storiesOff) return null;
  const processingNote = "Your story is being processed. It can no longer be cancelled; this dialog closes when it is ready.";
  const emptyStoryState = !loading && groups.length === 0;
  const rowGroups = loading ? skeletonStoryGroups(HOME_STORY_SKELETON_COUNT) : otherGroups;
  return <section className={`nc-home-stories${emptyStoryState ? ' nc-home-stories--empty' : ''}`} aria-labelledby="home-stories-title">
    <div className="nc-home-stories-top">
      <div className="nc-home-stories-heading"><span className="nc-home-stories-icon"><Video size={22} /></span><div><span className="nc-home-stories-eyebrow">{emptyStoryState ? "YOUR DAILY MOMENTS" : "YOUR DAILY MOMENT"}</span><h2 id="home-stories-title">{"Stories"} <span aria-hidden="true">{emptyStoryState ? <Play size={17} fill="currentColor" /> : '▶'}</span></h2><p>{"Real moments, daily updates, and stories from people on Luvzy."}</p></div></div>
      <div className="nc-home-stories-filters" role="group" aria-label={"Filter stories"}><button type="button" className={filter === 'all' ? 'selected' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{emptyStoryState && <Layers3 size={19} />}{"All Stories"}</button><button type="button" className={filter === 'following' ? 'selected' : ''} aria-pressed={filter === 'following'} onClick={() => setFilter('following')}>{emptyStoryState && <UsersRound size={19} />}{"Favourites"}</button></div>
    </div>
    {emptyStoryState ? <div className="nc-home-stories-empty-state">
      <svg className="nc-home-stories-empty-art" viewBox="0 0 360 250" aria-hidden="true">
        <defs><linearGradient id="storyCard" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#b7a3c8" stopOpacity=".35" /><stop offset="1" stopColor="#7d648f" stopOpacity=".17" /></linearGradient><linearGradient id="storyCloud" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#d6c5ec" /></linearGradient></defs>
        <g fill="url(#storyCard)" stroke="#d7c2e4" strokeOpacity=".78" strokeWidth="4"><rect x="48" y="82" width="112" height="170" rx="17" transform="rotate(-13 48 82)" /><rect x="198" y="79" width="112" height="170" rx="17" transform="rotate(13 198 79)" /></g>
        <g fill="url(#storyCard)" stroke="#f0d8f4" strokeWidth="5"><rect x="124" y="38" width="112" height="200" rx="18" /></g>
        <circle cx="144" cy="59" r="7" fill="none" stroke="#f3d9f2" strokeWidth="3" /><path d="M160 59h23" stroke="#dfc5e8" strokeWidth="3" strokeLinecap="round" />
        <circle cx="180" cy="124" r="34" fill="none" stroke="#e8d9ed" strokeWidth="4" strokeDasharray="10 8" /><path d="m174 109 24 15-24 15z" fill="#fff" />
        <path d="m258 33 8-15m13 28 17-8m-13 25 17 5" fill="none" stroke="#ff35a9" strokeWidth="8" strokeLinecap="round" />
        <path d="M145 215c0-16 21-25 35-13 14-12 35-3 35 13 0 21-35 40-35 40s-35-19-35-40Z" fill="url(#storyCloud)" />
        <path d="M168 224c0-7 9-11 12-5 4-6 13-2 13 5 0 8-13 15-13 15s-12-7-12-15Z" fill="#eb34b6" />
        <path d="M0 244h360" stroke="#e92db8" strokeOpacity=".35" strokeWidth="2" />
      </svg>
      <h3>{notEligible ? "Stories aren’t available" : error ? "Stories are taking a moment" : filter === 'following' ? "No Stories from Favourites Yet" : "No Stories Yet"}</h3><p role={error ? 'alert' : undefined}>{notEligible ? "Stories are only available to members aged 18 or over." : error ? "We couldn’t load stories right now. Try again in a moment." : filter === 'following' ? "Stories from people in your favourites will appear here." : "Stories from people on Luvzy will appear here."}</p>
      {notEligible ? null : <button className="nc-home-stories-create-empty" type="button" onClick={() => setCreateOpen(true)}><Plus size={22} />{"Create Your Story"}</button>}
      {error && !notEligible && <button className="nc-home-stories-retry" type="button" onClick={() => void loadStories(filter)}><RefreshCw size={15} />{"Try again"}</button>}
    </div> : <div className="nc-home-stories-row" aria-label={"Stories from Luvzy members"} aria-busy={loading}>
      {(() => { const rowItems = <>{ownActive
        ? <div className="nc-home-story-person nc-home-story-create has-active-story">
          <span className={`nc-home-story-ring${ownActive.stories.every((story) => story.viewed) ? ' seen' : ''}`}>
            <button className="nc-home-story-own-avatar nc-home-story-open" type="button" aria-label={"Watch your stories"} onClick={() => openGroup(ownActive.user.id)}>{ownActive.stories.at(-1) ? <StoryRingCover key={ownActive.stories.at(-1)!.id} story={ownActive.stories.at(-1)!} fallback={profile.photo ? <img src={profile.photo} alt="" /> : profile.name.slice(0, 1).toUpperCase()} /> : profile.photo ? <img src={profile.photo} alt="" /> : profile.name.slice(0, 1).toUpperCase()}</button>
            <button className="nc-home-story-add nc-home-story-add-button" type="button" aria-label={"Add another story"} title={"Add another story"} onClick={() => setCreateOpen(true)}><Plus size={16} aria-hidden="true" /></button>
          </span>
          <strong onClick={() => openGroup(ownActive.user.id)}>{"Your story"}</strong>{pendingCount > 0 && <small className="nc-home-story-pending">{t('stories.row.pending', { number: pendingCount })}</small>}
        </div>
        : <button className="nc-home-story-person nc-home-story-create" type="button" onClick={() => setCreateOpen(true)} aria-label={"Create a story"}>
          <span className="nc-home-story-ring"><span className="nc-home-story-own-avatar">{profile.photo ? <img src={profile.photo} alt="" /> : profile.name.slice(0, 1).toUpperCase()}</span><i className="nc-home-story-add">+</i></span><strong>{"Your story"}</strong>{pendingCount > 0 && <small className="nc-home-story-pending">{t('stories.row.pending', { number: pendingCount })}</small>}
        </button>}
      {!error && rowGroups.map((group) => <button ref={reveal} className="nc-home-story-person" type="button" onClick={() => openGroup(group.user.id)} key={group.user.id} aria-label={t('stories.row.watch_aria', { name: group.user.name })}>
        <span className={`nc-home-story-ring${group.stories.every((story) => story.viewed) ? ' seen' : ''}`}>{(() => {
          const avatar = group.user.photo ? <PhotoOrFallback key={group.user.photo} src={group.user.photo} loading="lazy" fallback={<span className="nc-home-story-own-avatar">{group.user.name.slice(0, 1).toUpperCase()}</span>} /> : <span className="nc-home-story-own-avatar">{group.user.name.slice(0, 1).toUpperCase()}</span>;
          const latest = group.stories.at(-1);
          return latest ? <StoryRingCover key={latest.id} story={latest} fallback={avatar} /> : avatar;
        })()}</span>
        {group.user.online && <span className="nc-home-story-online" aria-label={"Online"} />}
        {group.stories.some((story) => story.media_type === 'video') && <span className="nc-home-story-video" aria-label={"Video story"}><Video size={15} fill="currentColor" /></span>}
        <strong>{group.user.name}</strong>
      </button>)}</>; return loading ? <SkeletonScope label="Loading stories">{rowItems}</SkeletonScope> : rowItems; })()}
      {!loading && error && <div className="nc-home-stories-empty" role="alert"><span>{error}</span><button type="button" onClick={() => void loadStories(filter)}>{"Try again"}</button></div>}
      {!loading && !error && otherGroups.length === 0 && (filter === 'all' ? (pendingCount > 0 && <div className="nc-home-stories-empty-wrap">
        <small className="nc-home-stories-empty-pending">{"Your submission is waiting for review."}</small>
      </div>) : <p className="nc-home-stories-empty">{"Follow members to see their stories here."}</p>)}
      {!loading && nextCursor && <button type="button" className="nc-home-story-load-more" disabled={loadingMore} onClick={() => void loadMoreStories()}>{loadingMore ? "Loading stories…" : "Load more stories"}</button>}
    </div>}
    {myStories.some((story) => story.status !== 'approved' || (story.expires_at && Date.parse(story.expires_at) <= Date.now())) && <aside className="nc-home-story-submissions" aria-label={"Your story submissions"}><strong>{"Your story submissions"}</strong>{myStories.filter((story) => story.status !== 'approved' || (story.expires_at && Date.parse(story.expires_at) <= Date.now())).slice(0, 4).map((story) => <div key={story.id}><span>{story.media_type === 'video' ? "Video story" : "Image story"}<small>{story.status === 'approved' ? "Expired" : story.status === 'rejected' ? "Rejected" : story.status === 'removed' ? "Removed" : story.status === 'hidden' ? "Hidden" : story.status === 'expired' ? "Expired" : "Pending review"}</small>{story.status === 'hidden' && <small className="nc-home-story-submission-note">{"This story is hidden from other members."}</small>}{story.status === 'rejected' && story.rejection_reason && <small className="nc-home-story-submission-note">{`Reason: ${story.rejection_reason}`}</small>}</span>{story.status !== 'removed' && <button type="button" onClick={async () => { if (window.confirm("Delete this story?")) { await customerApi.deleteHomeStory(story.id); await loadStories(filter); } }}>{"Delete"}</button>}</div>)}</aside>}
    {viewingUserId !== null && <HomeStoryViewer groups={groups} initialUserId={viewingUserId} settings={settings} viewedIds={viewedStoryIds.current} onClose={closeViewer} onRefresh={() => void loadStories(filter)} />}
    {createOpen && createPortal(<div className="nc-story-create-backdrop" role="presentation" onClick={() => { if (!submitting) closeCreate(); }}><section className="nc-story-create-dialog" role="dialog" aria-modal="true" aria-labelledby="nc-story-create-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}><button className="nc-story-create-close" type="button" aria-label={"Close"} disabled={processing} title={processing ? processingNote : undefined} aria-describedby={processing ? 'nc-story-processing-note' : undefined} onClick={closeCreate}><X size={20} /></button><span className="nc-home-stories-eyebrow">{"YOUR MOMENT"}</span><h2 id="nc-story-create-title">{"Create a story"}</h2><p>{"Share one image or video. Your story goes live after our team approves it."}</p><button type="button" className={`nc-story-upload-preview${submitting ? ' is-disabled' : ''}`} disabled={submitting} onClick={() => fileInput.current?.click()}>{previewUrl && !previewFailed ? file && storyFileKind(file, settings) === 'video' ? <video src={previewUrl} muted playsInline /> : <img src={previewUrl} alt={"Story preview"} onError={() => setPreviewFailed(true)} /> : <><Plus size={30} /><span>{checkingFile ? "Checking video…" : "Choose one image or video"}</span></>}</button><input ref={fileInput} className="sr-only" type="file" accept={acceptAttribute(storyLimits(settings), { video: true })} aria-label={"Story image or video"} disabled={submitting} onChange={(event) => { const chosen = event.target.files?.[0] ?? null; void chooseFile(chosen); event.target.value = ''; }} />{settings && Boolean(storyLimits(settings).maxImageBytes || storyLimits(settings).maxVideoBytes) && <p className="nc-story-upload-limits">{storyLimitsText(settings, t)}</p>}{file && <p className="nc-story-upload-filename">{t('stories.create.file_info', { name: file.name, size: (file.size / 1024 / 1024).toFixed(1) })}</p>}{uploadProgress !== null && <div className="nc-story-upload-progress" role="progressbar" aria-label={"Upload progress"} aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${uploadProgress}%` }} /></div>}{processing && <p id="nc-story-processing-note" className="nc-story-upload-processing" role="status">{processingNote}</p>}{uploadError && <p className="form-error nc-story-upload-error" role="alert">{uploadError}</p>}<footer><button type="button" className="nc-story-create-cancel" disabled={processing} title={processing ? processingNote : undefined} aria-describedby={processing ? 'nc-story-processing-note' : undefined} onClick={closeCreate}>{"Cancel"}</button><button type="button" className="nc-story-create-submit" disabled={!file || submitting || checkingFile || settings?.enabled === false} onClick={(event) => { const form = (event.currentTarget as HTMLButtonElement).closest('.nc-story-create-dialog')?.querySelector('form'); form?.requestSubmit(); }}>{processing ? "Processing…" : submitting ? "Uploading…" : "Submit story"}</button></footer><form noValidate className="sr-only" onSubmit={submitStory}><button type="submit" tabIndex={-1} aria-hidden="true">Submit</button></form></section></div>, document.body)}
  </section>;
}

function HomeStoryViewer({ groups, initialUserId, settings, viewedIds, onClose, onRefresh }: { groups: HomeStoryGroup[]; initialUserId: number; settings: HomeStorySettings | null; viewedIds: Set<number>; onClose: () => void; onRefresh: () => void }) {
  const t = englishText;
  const [groupIndex, setGroupIndex] = useState(Math.max(0, groups.findIndex((group) => group.user.id === initialUserId)));
  const [storyIndex, setStoryIndex] = useState(0);
  // When the feed refreshes (e.g. an administrator hid or deleted a story), keep showing the same story at its new
  // position, or, if it is gone, move on and say so. Done during render so effects never see a mismatched story.
  const [shownGroups, setShownGroups] = useState(groups);
  const [storyRemovedNotice, setStoryRemovedNotice] = useState(0);
  if (groups !== shownGroups) {
    setShownGroups(groups);
    const shown = shownGroups[groupIndex]?.stories[storyIndex];
    if (shown) {
      // Typed through a cast: assigned inside the callback below, which TypeScript's narrowing does not see.
      let found = null as [number, number] | null;
      groups.forEach((group, nextGroupIndex) => { const index = group.stories.findIndex((item) => item.id === shown.id); if (index >= 0 && !found) found = [nextGroupIndex, index]; });
      if (found) {
        const [nextGroupIndex, nextStoryIndex] = found;
        if (nextGroupIndex !== groupIndex) setGroupIndex(nextGroupIndex);
        if (nextStoryIndex !== storyIndex) setStoryIndex(nextStoryIndex);
      } else {
        const sameUser = groups.findIndex((group) => group.user.id === shown.user_id && group.stories.length > 0);
        if (sameUser >= 0) { setGroupIndex(sameUser); setStoryIndex(Math.min(storyIndex, groups[sameUser].stories.length - 1)); }
        else { setGroupIndex(Math.min(groupIndex, Math.max(0, groups.length - 1))); setStoryIndex(0); }
        if (!shown.expires_at || Date.parse(shown.expires_at) > Date.now()) setStoryRemovedNotice((count) => count + 1);
      }
    }
  }
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  // A comment waiting for the member to confirm its deletion, and the button that asked (focus goes back to it).
  const [pendingDelete, setPendingDelete] = useState<HomeStoryComment | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);
  const pendingDeleteRef = useRef<HomeStoryComment | null>(null);
  pendingDeleteRef.current = pendingDelete;
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
  const closeDeleteConfirm = () => {
    setPendingDelete(null);
    const trigger = deleteTriggerRef.current;
    deleteTriggerRef.current = null;
    if (trigger?.isConnected) trigger.focus();
  };
  const closeDeleteConfirmRef = useRef(closeDeleteConfirm);
  closeDeleteConfirmRef.current = closeDeleteConfirm;
  const [comments, setComments] = useState<HomeStoryComment[]>([]);
  const [commentCount, setCommentCount] = useState(groups[groupIndex]?.stories[storyIndex]?.comment_count ?? 0);
  const [commentPage, setCommentPage] = useState(1);
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [replies, setReplies] = useState<Record<number, HomeStoryComment[]>>({});
  const [expandedThreads, setExpandedThreads] = useState<Record<number, boolean>>({});
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<HomeStoryComment | null>(null);
  const [commentSending, setCommentSending] = useState(false);
  const [selectedReaction, setSelectedReaction] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [reactionCount, setReactionCount] = useState(0);
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [reactionTrayOpen, setReactionTrayOpen] = useState(false);
  // Interest sent to each story owner while the viewer is open (one member's stories share it); falls back to the server value.
  const [interestByUser, setInterestByUser] = useState<Record<number, boolean>>({});
  const [interestSaving, setInterestSaving] = useState(false);
  const reactionTrayOpenRef = useRef(false);
  reactionTrayOpenRef.current = reactionTrayOpen;
  const likePressTimer = useRef<number | null>(null);
  const likeLongPressed = useRef(false);
  const resumeVideoAfterTray = useRef(false);
  const myId = useDemoStore((state) => state.profile.id);
  const [reportedComment, setReportedComment] = useState<HomeStoryComment | null>(null);
  const reportedCommentRef = useRef<HomeStoryComment | null>(null);
  reportedCommentRef.current = reportedComment;
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('inappropriate_media');
  const [reportDescription, setReportDescription] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const elapsedRef = useRef(0);
  const lastTickRef = useRef(0);
  const expiryHandledRef = useRef(false);
  const initializedStoryId = useRef<number | null>(null);
  const reactionSync = useRef(new Map<number, ReactionSync>());
  const onCloseRef = useRef(onClose);
  const onRefreshRef = useRef(onRefresh);
  const currentGroup = groups[groupIndex];
  const story = currentGroup?.stories[storyIndex];
  const storyIdRef = useRef(story?.id);
  storyIdRef.current = story?.id;
  onCloseRef.current = onClose;
  onRefreshRef.current = onRefresh;
  const goNext = useCallback(() => {
    if (!currentGroup) return;
    if (storyIndex + 1 < currentGroup.stories.length) { setStoryIndex(storyIndex + 1); return; }
    for (let nextGroup = groupIndex + 1; nextGroup < groups.length; nextGroup += 1) {
      if (groups[nextGroup].stories.length) { setGroupIndex(nextGroup); setStoryIndex(0); return; }
    }
    onCloseRef.current();
  }, [currentGroup, groupIndex, groups, storyIndex]);
  const goPrevious = useCallback(() => {
    if (storyIndex > 0) { setStoryIndex(storyIndex - 1); return; }
    for (let previousGroup = groupIndex - 1; previousGroup >= 0; previousGroup -= 1) {
      const lastIndex = groups[previousGroup].stories.length - 1;
      if (lastIndex >= 0) { setGroupIndex(previousGroup); setStoryIndex(lastIndex); return; }
    }
    onCloseRef.current();
  }, [groupIndex, groups, storyIndex]);
  const nextRef = useRef(goNext);
  nextRef.current = goNext;
  // Escape closes an open reaction tray first (the story's own key handler does that), not the whole story.
  // Escape while the comment-delete confirmation or the reaction tray is open closes only that (see onKey), not the story.
  useDialogAccessibility(true, () => { if (!reactionTrayOpenRef.current && !pendingDeleteRef.current && !reportedCommentRef.current) onClose(); });

  // An administrator can switch story comments or reactions off while this viewer is open: close what they control.
  const commentsAllowed = Boolean(settings?.comments_enabled);
  const reactionsAllowed = Boolean(settings?.reactions_enabled);
  useEffect(() => {
    if (commentsAllowed || !commentsOpen) return;
    setCommentsOpen(false);
    setReplyTo(null);
    setPaused(false);
    void videoRef.current?.play().catch(() => undefined);
  }, [commentsAllowed, commentsOpen]);
  useEffect(() => {
    if (!reactionsAllowed) closeReactionTrayRef.current();
  }, [reactionsAllowed]);
  useEffect(() => {
    if (!storyRemovedNotice) return;
    setCommentsOpen(false);
    setReportOpen(false);
    setActionMenuOpen(false);
    setReactionTrayOpen(false);
    setPaused(false);
    showToast({ type: 'warning', title: "Story no longer available", message: "That story was removed or hidden." });
  }, [storyRemovedNotice]);
  useEffect(() => {
    document.body.classList.add('nc-story-open');
    return () => document.body.classList.remove('nc-story-open');
  }, []);
  useEffect(() => {
    if (!story) { onCloseRef.current(); return; }
    if (story.expires_at && Date.parse(story.expires_at) <= Date.now()) { nextRef.current(); return; }
    // A refreshed copy of the story I am already showing (or StrictMode's second effect run) must not restart it or re-post the view.
    if (initializedStoryId.current === story.id) return;
    initializedStoryId.current = story.id;
    elapsedRef.current = 0;
    expiryHandledRef.current = false;
    setProgress(0);
    setMediaError(false);
    setSelectedReaction(story.reaction);
    setReactionTrayOpen(false);
    setActionMenuOpen(false);
    setIsFollowing(story.is_following);
    setReactionCount(story.reaction_count);
    setCommentCount(story.comment_count);
    setComments([]);
    setCommentPage(1);
    setReplies({});
    setExpandedThreads({});
    if (!story.viewed && !viewedIds.has(story.id)) {
      viewedIds.add(story.id);
      void customerApi.viewHomeStory(story.id).catch(() => { viewedIds.delete(story.id); });
    }
  }, [story, viewedIds]);
  useEffect(() => {
    if (!story?.expires_at) return;
    const timer = window.setInterval(() => {
      if (!expiryHandledRef.current && Date.parse(story.expires_at!) <= Date.now()) {
        expiryHandledRef.current = true;
        nextRef.current();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [story]);
  useEffect(() => {
    if (!story || story.media_type !== 'image' || paused || commentsOpen || reactionTrayOpen) return;
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      elapsedRef.current += now - lastTickRef.current;
      lastTickRef.current = now;
      const amount = Math.min(100, (elapsedRef.current / 6000) * 100);
      setProgress(amount);
      if (amount >= 100) nextRef.current();
    }, 100);
    return () => window.clearInterval(interval);
  }, [story, paused, commentsOpen, reactionTrayOpen]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The comment Report dialog handles its own keys.
      if (reportedCommentRef.current) return;
      if (event.key === 'Escape') { if (pendingDeleteRef.current) closeDeleteConfirmRef.current(); else if (reactionTrayOpenRef.current) closeReactionTrayRef.current(); else onClose(); return; }
      if (commentsOpen || reportOpen || reactionTrayOpenRef.current) return;
      if (event.key === 'ArrowRight') nextRef.current();
      if (event.key === 'ArrowLeft') goPrevious();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [commentsOpen, reportOpen, goPrevious, onClose]);

  const loadComments = useCallback(async (page = 1) => {
    if (!story) return;
    setLoadingComments(true);
    setCommentError('');
    try {
      const response = await customerApi.homeStoryComments(story.id, page);
      setComments((current) => page === 1 ? response.data.data : [...current, ...response.data.data]);
      setCommentPage(page);
      setHasMoreComments(page < response.data.last_page);
    } catch (requestError) {
      setCommentError(requestError instanceof Error && requestError.message ? requestError.message : "Comments could not be loaded.");
    } finally { setLoadingComments(false); }
  }, [story]);
  const refreshOpenComments = useCallback(async () => {
    if (!story || !commentsOpen) return;
    await loadComments(1);
    const openReplyIds = Object.entries(expandedThreads).filter(([, expanded]) => expanded).map(([id]) => Number(id));
    if (!openReplyIds.length) return;
    const refreshedReplies = await Promise.all(openReplyIds.map(async (commentId) => {
      try {
        const response = await customerApi.homeStoryReplies(story.id, commentId);
        return [commentId, response.data.data] as const;
      } catch {
        return null;
      }
    }));
    setReplies((current) => {
      const next = { ...current };
      refreshedReplies.forEach((entry) => { if (entry) next[entry[0]] = entry[1]; });
      return next;
    });
  }, [commentsOpen, expandedThreads, loadComments, story]);
  useRealtimeRefresh(['stories'], () => { void refreshOpenComments(); });
  const openComments = () => {
    setCommentsOpen(true);
    setPaused(true);
    if (videoRef.current) videoRef.current.pause();
    if (!comments.length) void loadComments(1);
  };
  const toggleReplyList = async (comment: HomeStoryComment) => {
    if (expandedThreads[comment.id]) { setExpandedThreads((value) => ({ ...value, [comment.id]: false })); return; }
    setExpandedThreads((value) => ({ ...value, [comment.id]: true }));
    if (replies[comment.id]) return;
    try {
      const response = await customerApi.homeStoryReplies(story!.id, comment.id);
      setReplies((value) => ({ ...value, [comment.id]: response.data.data }));
    } catch (requestError) { setCommentError(requestError instanceof Error ? requestError.message : "Replies could not be loaded."); }
  };
  const submitComment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = commentText.trim();
    if (!story || !body || commentSending) return;
    setCommentSending(true);
    setCommentError('');
    try {
      const key = crypto.randomUUID();
      const response = replyTo
        ? await customerApi.createHomeStoryReply(story.id, replyTo.id, body, key)
        : await customerApi.createHomeStoryComment(story.id, body, key);
      const item = response.data;
      if (replyTo) {
        setReplies((value) => ({ ...value, [replyTo.id]: [item, ...(value[replyTo.id] ?? [])] }));
        setExpandedThreads((value) => ({ ...value, [replyTo.id]: true }));
        setComments((value) => value.map((comment) => comment.id === replyTo.id ? { ...comment, reply_count: comment.reply_count + 1 } : comment));
      } else setComments((value) => [item, ...value]);
      setCommentCount((value) => value + 1);
      setCommentText('');
      setReplyTo(null);
    } catch (requestError) { setCommentError(requestError instanceof Error ? requestError.message : "Your comment could not be sent."); }
    finally { setCommentSending(false); }
  };
  const removeComment = async (comment: HomeStoryComment) => {
    if (!story) return;
    try {
      await customerApi.deleteHomeStoryComment(story.id, comment.id);
      if (comment.parent_id) {
        setReplies((value) => ({ ...value, [comment.parent_id!]: (value[comment.parent_id!] ?? []).filter((item) => item.id !== comment.id) }));
        setComments((value) => value.map((item) => item.id === comment.parent_id ? { ...item, reply_count: Math.max(0, item.reply_count - 1) } : item));
        setCommentCount((value) => Math.max(0, value - 1));
      } else {
        setComments((value) => value.filter((item) => item.id !== comment.id));
        setReplies((value) => { const next = { ...value }; delete next[comment.id]; return next; });
        setCommentCount((value) => Math.max(0, value - 1 - comment.reply_count));
      }
    } catch (requestError) { setCommentError(requestError instanceof Error ? requestError.message : "Comment could not be deleted."); }
  };
  const confirmDeleteComment = async () => {
    if (!pendingDelete || deletingComment) return;
    setDeletingComment(true);
    try { await removeComment(pendingDelete); } finally { setDeletingComment(false); setPendingDelete(null); deleteTriggerRef.current = null; }
  };
  // Reactions are sent one at a time per story: rapid toggles only update the desired state, and once the request in
  // flight settles the latest desired state is sent if it still differs from what the server confirmed.
  const sendReaction = async (storyId: number, sync: ReactionSync) => {
    const showing = () => storyIdRef.current === storyId;
    for (;;) {
      const sending = sync.desired;
      try {
        const response = await customerApi.setHomeStoryReaction(storyId, sending, sending !== null);
        sync.confirmed = response.reaction;
        if (typeof response.reaction_count === 'number') sync.confirmedCount = response.reaction_count;
        if (sync.desired !== sending && sync.desired !== sync.confirmed) continue;
        reactionSync.current.delete(storyId);
        if (showing()) {
          setSelectedReaction(sync.confirmed);
          setReactionCount(sync.confirmedCount);
        }
        return;
      } catch {
        // The API layer displays the server toast. Drop anything queued behind the failure and show what the server has.
        reactionSync.current.delete(storyId);
        if (showing()) {
          setSelectedReaction(sync.confirmed);
          setReactionCount(sync.confirmedCount);
        }
        return;
      }
    }
  };
  const react = (emoji: string) => {
    if (!story || !settings?.reactions_enabled) return;
    const storyId = story.id;
    const queued = reactionSync.current.get(storyId);
    const previous = { reaction: queued ? queued.desired : selectedReaction, count: reactionCount };
    const next = previous.reaction === emoji ? null : emoji;
    // Update the highlight and the count at once; the response (or a failure) then reconciles them.
    setSelectedReaction(next);
    setReactionCount(Math.max(0, previous.count + (next !== null ? 1 : 0) - (previous.reaction !== null ? 1 : 0)));
    if (queued) { queued.desired = next; return; }
    const sync: ReactionSync = { desired: next, confirmed: previous.reaction, confirmedCount: previous.count };
    reactionSync.current.set(storyId, sync);
    void sendReaction(storyId, sync);
  };
  // The story holds still while the reaction tray is open, like Instagram, and carries on once it closes.
  const openReactionTray = () => {
    if (!settings?.reactions_enabled || reactionTrayOpenRef.current) return;
    setActionMenuOpen(false);
    setReactionTrayOpen(true);
    const video = videoRef.current;
    resumeVideoAfterTray.current = Boolean(video && !video.paused);
    video?.pause();
  };
  const closeReactionTray = () => {
    setReactionTrayOpen(false);
    if (resumeVideoAfterTray.current) {
      resumeVideoAfterTray.current = false;
      void videoRef.current?.play().catch(() => undefined);
    }
  };
  const closeReactionTrayRef = useRef(closeReactionTray);
  closeReactionTrayRef.current = closeReactionTray;
  const cancelLikePress = () => {
    if (likePressTimer.current !== null) window.clearTimeout(likePressTimer.current);
    likePressTimer.current = null;
  };
  useEffect(() => () => { if (likePressTimer.current !== null) window.clearTimeout(likePressTimer.current); }, []);
  const startLikePress = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    likeLongPressed.current = false;
    cancelLikePress();
    likePressTimer.current = window.setTimeout(() => {
      likePressTimer.current = null;
      likeLongPressed.current = true;
      openReactionTray();
    }, STORY_LONG_PRESS_MS);
  };
  // A tap likes the story, or takes back whatever reaction I gave it; the click that ends a long press does nothing.
  const tapLike = () => {
    cancelLikePress();
    if (likeLongPressed.current) { likeLongPressed.current = false; return; }
    if (reactionTrayOpenRef.current) { closeReactionTray(); return; }
    react(selectedReaction ?? STORY_LIKE);
  };
  const pickReaction = (emoji: string) => {
    react(emoji);
    closeReactionTray();
  };
  const report = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!story || reportSending) return;
    setReportSending(true);
    try { await customerApi.reportHomeStory(story.id, reportCategory, reportDescription); setReportOpen(false); setReportDescription(''); }
    catch { /* The API layer displays the server toast. */ }
    finally { setReportSending(false); }
  };
  const interestSent = currentGroup && story ? (interestByUser[currentGroup.user.id] ?? Boolean(story.interest_sent)) : false;
  // The same interest as the profile page's "Send interest" button: tap to send, tap again to withdraw.
  const toggleInterest = async () => {
    if (!story || !currentGroup || story.is_mine || interestSaving) return;
    const ownerId = currentGroup.user.id;
    const next = !interestSent;
    setInterestSaving(true);
    setInterestByUser((current) => ({ ...current, [ownerId]: next }));
    try {
      const result = await setMemberInterest(ownerId, currentGroup.user.role, { liked: !next, interestSent: !next }, next);
      setInterestByUser((current) => ({ ...current, [ownerId]: result.liked || result.interestSent }));
    } catch {
      setInterestByUser((current) => ({ ...current, [ownerId]: !next }));
    } finally { setInterestSaving(false); }
  };
  const follow = async () => {
    if (!story || !currentGroup || story.is_mine) return;
    try { await customerApi.setHomeInteraction(currentGroup.user.id, 'follow', !isFollowing); setIsFollowing((value) => !value); }
    catch { /* The API layer displays the server toast. */ }
  };
  const blockUser = async () => {
    if (!story || !currentGroup || story.is_mine || !window.confirm(t('stories.viewer.block_confirm', { name: currentGroup.user.name }))) return;
    try {
      await customerApi.setHomeInteraction(currentGroup.user.id, 'block', true);
      onCloseRef.current();
    } catch { /* The API layer displays the server toast. */ }
  };
  const deleteOwnStory = async () => {
    if (!story || !story.is_mine || !window.confirm("Delete this story?")) return;
    try { await customerApi.deleteHomeStory(story.id); onRefresh(); nextRef.current(); }
    catch { /* The API layer displays the server toast. */ }
  };
  const relative = storyRelativeTime(story?.published_at ?? story?.created_at ?? null);
  const commentTree = (comment: HomeStoryComment, depth = 0): React.ReactNode => {
    const childReplies = depth === 0 ? (replies[comment.id] ?? []) : [];
    const expanded = Boolean(expandedThreads[comment.id]);
    const threadId = `story-replies-${story?.id}-${comment.id}`;
    return <Fragment key={comment.id}><article className={`nc-story-comment${depth ? ' nc-story-comment-reply' : ''}`}><span className="nc-story-comment-avatar">{comment.author.name.slice(0, 1).toUpperCase()}</span><div className="nc-story-comment-content"><strong>{comment.author.name}</strong><p>{comment.body}</p><div className="nc-story-comment-ops">{depth === 0 && <button type="button" onClick={() => setReplyTo(comment)}>{"Reply"}</button>}{depth === 0 && comment.reply_count > 0 && <button className={`nc-story-thread-toggle${expanded ? ' expanded' : ''}`} type="button" aria-expanded={expanded} aria-controls={threadId} onClick={() => void toggleReplyList(comment)}><ChevronDown size={13} />{expanded ? "Hide replies" : t('stories.viewer.view_replies', { count: comment.reply_count, number: comment.reply_count })}</button>}<span className="nc-story-comment-meta">{storyRelativeTime(comment.created_at)}</span>{comment.can_delete && <button type="button" aria-label={"Delete your comment"} onClick={(event) => { deleteTriggerRef.current = event.currentTarget; setPendingDelete(comment); }}><Trash2 size={13} /></button>}{comment.author.id !== myId && <button type="button" aria-label={`Report comment by ${comment.author.name}`} onClick={() => setReportedComment(comment)}><Flag size={13} /></button>}</div></div></article>{depth === 0 && childReplies.length > 0 && <div className="nc-story-comment-children" id={threadId} hidden={!expanded}>{childReplies.map((reply) => commentTree(reply, 1))}</div>}</Fragment>;
  };

  if (!story || !currentGroup) return null;
  return createPortal(<div className="nc-story-overlay" onClick={onClose}><section className="nc-story-shell nc-story-shell-fullscreen" role="dialog" aria-modal="true" aria-label={t('stories.viewer.story_of', { name: currentGroup.user.name })} onClick={(event) => event.stopPropagation()}>
    <div className="nc-story-progress" aria-label={t('stories.viewer.progress_aria', { number: storyIndex + 1, total: currentGroup.stories.length })}>{currentGroup.stories.map((item, index) => <span className="nc-story-track" key={item.id}><span style={{ width: index < storyIndex ? '100%' : index > storyIndex ? '0%' : `${progress}%` }} /></span>)}</div>
    <header className="nc-story-header"><span className="nc-story-author nc-story-when"><small>{currentGroup.user.city || 'Luvzy'} · {relative}</small></span><button type="button" aria-label={"Close story"} onClick={onClose}><X /></button></header>
    <div className="nc-story-visual" onTouchStart={(event) => { (event.currentTarget as HTMLElement).dataset.touchX = String(event.touches[0]?.clientX ?? 0); }} onTouchEnd={(event) => { const start = Number((event.currentTarget as HTMLElement).dataset.touchX ?? 0); const end = event.changedTouches[0]?.clientX ?? start; if (Math.abs(end - start) > 60) { if (end < start) goNext(); else goPrevious(); } }}>
      {mediaError ? <div className="nc-story-media-error" role="alert">{"This story could not be played."}</div> : story.media_type === 'video' ? <video ref={videoRef} className="nc-story-media" src={story.media_url} playsInline autoPlay onTimeUpdate={(event) => { const video = event.currentTarget; if (video.duration > 0) setProgress((video.currentTime / video.duration) * 100); }} onEnded={goNext} onError={() => setMediaError(true)} onPlay={() => setPaused(false)} onPause={() => setPaused(true)} /> : <img className="nc-story-media" src={story.media_url} alt={t('stories.viewer.story_of', { name: currentGroup.user.name })} onError={() => setMediaError(true)} />}
      <button className="nc-story-tap prev" type="button" aria-label={"Previous story"} onClick={goPrevious} /><button className="nc-story-tap next" type="button" aria-label={"Next story"} onClick={goNext} />
    </div>
    <div className="nc-story-owner">
      {(() => {
        const ownerInner = <><span className="nc-story-author-photo nc-story-owner-photo">{currentGroup.user.photo ? <PhotoOrFallback key={currentGroup.user.photo} src={currentGroup.user.photo} fallback={currentGroup.user.name.slice(0, 1).toUpperCase()} /> : currentGroup.user.name.slice(0, 1).toUpperCase()}</span><strong className="nc-story-owner-name">{currentGroup.user.name}</strong></>;
        // Only link when the profile page really opens for me (it does not for e.g. a girl without a saved birth date).
        return story.is_mine || story.author.can_open !== false
          ? <Link className="nc-story-owner-link" to={story.is_mine ? '/profile' : memberPath(currentGroup.user)} state={{ from: '/home' }} aria-label={story.is_mine ? "View your profile" : t('stories.viewer.view_profile', { name: currentGroup.user.name })} title={currentGroup.user.name}>{ownerInner}</Link>
          : <span className="nc-story-owner-link is-static" title={currentGroup.user.name}>{ownerInner}</span>;
      })()}
      {!story.is_mine && story.author.can_open !== false && <button className={`nc-story-interest${interestSent ? ' is-sent' : ''}`} type="button" aria-pressed={interestSent} aria-label={interestSent ? t('stories.viewer.interest_withdraw_aria', { name: currentGroup.user.name }) : t('stories.viewer.interest_send_aria', { name: currentGroup.user.name })} disabled={interestSaving} onClick={() => void toggleInterest()}>{interestSent ? <><Check size={14} aria-hidden="true" />{"Interested"}</> : <><Heart size={14} aria-hidden="true" />{"Interest"}</>}</button>}
    </div>
    <div className="nc-story-caption"><span>{story.media_type === 'video' ? "VIDEO STORY" : "STORY"}{currentGroup.user.city ? ` · ${currentGroup.user.city.toUpperCase()}` : ''}</span></div>
    {reactionTrayOpen && <div className="nc-story-reaction-scrim" aria-hidden="true" onClick={closeReactionTray} onContextMenu={(event) => event.preventDefault()} />}
    {!commentsOpen && <aside className="nc-story-rail" aria-label={"Story options"}>
      {settings?.reactions_enabled && <div className="nc-story-rail-item">
        <button className={`nc-story-rail-button nc-story-like${selectedReaction ? ' is-liked' : ''}${selectedReaction && selectedReaction !== STORY_LIKE ? ' has-emoji' : ''}`} type="button" aria-label={t('stories.viewer.like_aria', { action: selectedReaction ? (selectedReaction === STORY_LIKE ? "Unlike" : (() => { const named = STORY_REACTIONS.find(([emoji]) => emoji === selectedReaction); return named ? t('stories.viewer.reaction_remove', { reaction: t(named[1]) }) : "Remove your reaction"; })()) : "Like", reactions: t('stories.viewer.reaction_count', { count: reactionCount, number: reactionCount }) })} aria-pressed={selectedReaction !== null} aria-haspopup="true" aria-expanded={reactionTrayOpen} onPointerDown={startLikePress} onPointerUp={() => { if (likePressTimer.current !== null) cancelLikePress(); }} onPointerLeave={cancelLikePress} onPointerCancel={cancelLikePress} onContextMenu={(event) => { event.preventDefault(); cancelLikePress(); likeLongPressed.current = true; openReactionTray(); }} onKeyDown={(event) => { if (event.key === 'ArrowUp') { event.preventDefault(); openReactionTray(); } else if (event.key === 'Enter' || event.key === ' ') likeLongPressed.current = false; }} onClick={tapLike}>{selectedReaction && selectedReaction !== STORY_LIKE ? <span className="emoji" aria-hidden="true">{selectedReaction}</span> : <Heart size={28} fill={selectedReaction ? 'currentColor' : 'none'} aria-hidden="true" />}</button>
        {reactionCount > 0 && <span className="nc-story-rail-count" aria-hidden="true">{compactStoryCount(reactionCount)}</span>}
        {reactionTrayOpen && <div className="nc-story-reaction-tray" role="group" aria-label={"Story reactions"}>{STORY_REACTIONS.map(([emoji, label], index) => <button className={`nc-story-react${selectedReaction === emoji ? ' selected' : ''}`} type="button" key={emoji} autoFocus={index === 0} style={{ animationDelay: `${index * 25}ms` }} aria-label={t('stories.viewer.react_with_aria', { reaction: t(label), reactions: t('stories.viewer.reaction_count', { count: reactionCount, number: reactionCount }) })} aria-pressed={selectedReaction === emoji} onClick={() => pickReaction(emoji)}><span className="emoji">{emoji}</span></button>)}</div>}
      </div>}
      {settings?.comments_enabled && <div className="nc-story-rail-item"><button className="nc-story-rail-button" type="button" aria-label={t('stories.viewer.open_comments_aria', { number: commentCount })} onClick={openComments}><MessageCircle size={27} aria-hidden="true" /></button>{commentCount > 0 && <span className="nc-story-rail-count" aria-hidden="true">{compactStoryCount(commentCount)}</span>}</div>}
      <div className="nc-story-rail-item"><button className="nc-story-rail-button" type="button" aria-label={"Story actions"} aria-haspopup="menu" aria-expanded={actionMenuOpen} onClick={() => { closeReactionTray(); setActionMenuOpen((value) => !value); }}><MoreHorizontal size={26} aria-hidden="true" /></button>
        {actionMenuOpen && <div className="nc-story-action-menu nc-story-rail-menu">{story.is_mine ? <button type="button" onClick={() => void deleteOwnStory()}><Trash2 size={15} />{"Delete story"}</button> : <><button type="button" onClick={() => { setActionMenuOpen(false); void follow(); }}><UsersRound size={15} />{isFollowing ? t('stories.viewer.unfollow', { name: currentGroup.user.name }) : t('stories.viewer.follow', { name: currentGroup.user.name })}</button><button type="button" onClick={() => { setActionMenuOpen(false); setReportOpen(true); }}><Flag size={15} />{"Report story"}</button><button type="button" onClick={() => void blockUser()}><Shield size={15} />{t('stories.viewer.block', { name: currentGroup.user.name })}</button></>}</div>}
      </div>
    </aside>}
    <footer className="nc-story-footer">
      {settings?.comments_enabled && <div className="nc-story-footer-actions nc-story-instagram-actions"><button className="nc-story-comment-open" type="button" onClick={openComments}>{"Add comment…"}</button></div>}
      <p className="nc-story-hint">{"Tap either side to browse stories"}</p>
    </footer>
    <button className="nc-story-floating-nav prev" type="button" aria-label={"Previous story"} onClick={goPrevious}><ArrowLeft size={19} /></button><button className="nc-story-floating-nav next" type="button" aria-label={"Next story"} onClick={goNext}><ArrowRight size={19} /></button>
    {commentsOpen && commentsAllowed && <section className="nc-story-comments" aria-label={"Story comments"} onClick={(event) => event.stopPropagation()}>{pendingDelete && <ModalPortal onClick={() => { if (!deletingComment) closeDeleteConfirm(); }}><section className="dialog-card nc-story-delete-confirm" role="alertdialog" aria-modal="true" aria-labelledby="nc-story-delete-title" aria-describedby="nc-story-delete-text" onClick={(event) => event.stopPropagation()}><h2 id="nc-story-delete-title">{pendingDelete.parent_id ? "Delete this reply?" : "Delete this comment?"}</h2><p id="nc-story-delete-text">{pendingDelete.parent_id ? "Your reply will be removed. This cannot be undone." : pendingDelete.reply_count > 0 ? `Your comment and its ${pendingDelete.reply_count} ${pendingDelete.reply_count === 1 ? 'reply' : 'replies'} will be removed. This cannot be undone.` : "Your comment will be removed. This cannot be undone."}</p><div className="nc-story-delete-actions"><button type="button" className="btn outline" autoFocus disabled={deletingComment} onClick={closeDeleteConfirm}>{"Cancel"}</button><button type="button" className="btn primary nc-story-delete-yes" disabled={deletingComment} onClick={() => void confirmDeleteComment()}>{deletingComment ? "Deleting…" : "Delete"}</button></div></section></ModalPortal>}<span className="nc-story-sheet-handle" /><header className="nc-story-comments-header"><span className="nc-story-comments-title"><strong>{"Comments"}</strong><small>{t('stories.viewer.comments_on', { number: commentCount, name: currentGroup.user.name })}</small></span><button className="nc-story-comments-close" type="button" aria-label={"Close comments"} onClick={() => { setCommentsOpen(false); setReplyTo(null); setPaused(false); if (story.media_type === 'video') void videoRef.current?.play(); }}>×</button></header>
      <div className="nc-story-comments-list" aria-live="polite">{loadingComments && !comments.length ? <p className="nc-story-comment-empty">{"Loading comments…"}</p> : comments.length ? comments.map((comment) => commentTree(comment)) : <p className="nc-story-comment-empty">{"No comments yet. Start the conversation."}</p>}{commentError && <p className="nc-story-feedback-error" role="alert">{commentError}</p>}{hasMoreComments && <button className="nc-story-load-more" type="button" disabled={loadingComments} onClick={() => void loadComments(commentPage + 1)}>{"Load more comments"}</button>}</div>
      {replyTo && <div className="nc-story-reply-indicator">{t('stories.viewer.replying_to', { name: replyTo.author.name })}<button type="button" onClick={() => setReplyTo(null)}>{"Cancel"}</button></div>}
      <form noValidate className="nc-story-comment-form" onSubmit={(event) => void submitComment(event)}><input autoFocus aria-label={replyTo ? "Write a reply" : "Write a comment"} placeholder={replyTo ? "Write a reply…" : "Write a comment…"} maxLength={240} value={commentText} onChange={(event) => setCommentText(event.target.value)} /><button type="submit" disabled={!commentText.trim() || commentSending}>{commentSending ? "Sending…" : replyTo ? "Reply" : "Send"}</button></form>
    </section>}
    {reportedComment && <div onClick={(event) => event.stopPropagation()}><ReportMemberDialog member={{ id: reportedComment.author.id, name: reportedComment.author.name }} storyCommentId={reportedComment.id} onClose={() => setReportedComment(null)} /></div>}
    {reportOpen && <div className="nc-story-report-backdrop" onClick={() => setReportOpen(false)}><form noValidate className="nc-story-report-dialog" role="dialog" aria-modal="true" aria-labelledby="nc-story-report-title" onSubmit={(event) => void report(event)} onClick={(event) => event.stopPropagation()}><h3 id="nc-story-report-title">{"Report this story"}</h3><label>{"Reason"}<select value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}><option value="inappropriate_media">{"Inappropriate media"}</option><option value="nudity">{"Nudity or sexual content"}</option><option value="harassment">{"Harassment"}</option><option value="spam">{"Spam"}</option><option value="fake_or_misleading">{"Fake or misleading"}</option><option value="serious_safety">{"Other serious safety concern"}</option><option value="other">{"Other"}</option><optgroup label="Child safety"><option value="minor_involved">{"Minor involved"}</option><option value="child_exploitation">{"Suspected child exploitation"}</option><option value="csam">{"Child sexual abuse material"}</option></optgroup></select></label><textarea maxLength={1000} value={reportDescription} onChange={(event) => setReportDescription(event.target.value)} placeholder={"Add details (optional)"} /><footer><button type="button" onClick={() => setReportOpen(false)}>{"Cancel"}</button><button type="submit" disabled={reportSending}>{reportSending ? "Submitting…" : "Submit report"}</button></footer></form></div>}
  </section></div>, document.body);
}

/** `skeleton`: rendered inside a SkeletonScope, so it must not request the hero image. */
function HomeCallHero({ profile, randomCall, skeleton = false }: { profile: { name: string; photo?: string; role?: Role }; randomCall: React.ReactNode; skeleton?: boolean }) {
  const t = englishText;
  return <section className="nc-home-hero nc-home-hero--no-promo" aria-labelledby="home-welcome-title">
    <div className="nc-home-hero-copy"><span className="nc-home-hero-eyebrow">{"A PRIVATE SPACE TO CONNECT"}</span><h1 id="home-welcome-title"><TextWithLinks k="home.hero.greeting" params={{ name: <em>{t('home.hero.greeting_name', { name: profile.name.split(' ')[0] })}</em> }} /> </h1><p>{"Chat and call with members."}</p><div className="nc-home-hero-actions">{randomCall}{profile.role !== 'girl' && <Link className="nc-home-discover-button" to="/explore"><Compass size={18} /> {"Explore People"}</Link>}</div></div>
    <div className="nc-home-hero-visual" aria-label={"Community profile preview"}><div className="nc-home-hero-orbit" /><Heart className="nc-home-hero-heart" size={36} /><div className="nc-home-hero-portrait nc-home-hero-portrait-back nc-home-hero-user-portrait">{profile.photo ? <PhotoOrFallback key={profile.photo} src={profile.photo} fallback={<span aria-hidden="true">{profile.name.trim().slice(0, 1).toUpperCase()}</span>} /> : <span aria-hidden="true">{profile.name.trim().slice(0, 1).toUpperCase()}</span>}</div><div className="nc-home-hero-portrait nc-home-hero-portrait-main"><img src={skeleton ? SKELETON_IMAGE : backendAssetUrl(HOME_HERO_FRONT_IMAGE[profile.role === 'girl' ? 'girl' : 'boy'])} alt="" /><span><UsersRound size={17} /><i /></span></div></div>
  </section>;
}

function explorePerson(person: ExploreProfileRecord): Person {
  return {
    id: person.id,
    handle: person.handle,
    name: person.name,
    age: person.age ?? 18,
    ageKnown: person.age !== null,
    city: person.city,
    bio: person.bio,
    work: person.work,
    interests: person.interests,
    photo: person.photo ?? fallbackProfilePhoto(person.name, person.role),
    role: person.role,
    distance: '',
    availableActions: person.available_actions,
    coinsPerMinute: person.video_coins_per_minute,
    audioCoinsPerMinute: person.audio_coins_per_minute,
    online: person.online,
    verified: person.verified,
    liked: person.liked ?? false,
    interestSent: person.interest_sent ?? false,
  };
}

type MatchesTab = 'mutual' | 'liked';

/** Profiles Home's Active carousel shows; "View all online" opens the full, paged /online list. */
const ACTIVE_CAROUSEL_LIMIT = 20;

/** Heading copy for Explore, Matches and Online now. The loading skeleton renders the same text, so both lay out identically. */
function directoryHeading(mode: 'explore' | 'matches' | 'online', matchesTab: MatchesTab) {
  if (mode === 'matches') return { eyebrow: "YOUR CONNECTIONS", title: "Connections", description: matchesTab === 'mutual' ? "People who like you back. The interest is mutual, so say hello." : "Everyone you liked or showed interest in." };
  if (mode === 'online') return { eyebrow: "NOW ONLINE · LIVE", title: "Online now", description: "Members who are online right now. Say hello or start a call while they’re here." };
  return { eyebrow: "FIND YOUR PEOPLE", title: "Explore", description: "Find amazing people in your city and beyond. Chat and call with members." };
}

function ProfileDirectoryPage({ mode }: { mode: 'explore' | 'matches' | 'online' }) {
  const t = englishText;
  // A girl browsing boys gets no age or "Available for" filters.
  const viewerRole = useDemoStore((state) => state.profile.role);
  const showMoreFilters = viewerRole !== 'girl';
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  // Matches: "Matches" = people who like you back; "You liked" = everyone you liked or showed interest in.
  const [matchesTab, setMatchesTab] = useState<MatchesTab>('mutual');
  const listScope: boolean | 'mutual' | 'online' = mode === 'matches' ? (matchesTab === 'mutual' ? 'mutual' : true) : mode === 'online' ? 'online' : false;
  const [result, setResult] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [exploreMeta, setExploreMeta] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [retryToken, setRetryToken] = useState(0);
  // Which search the shown results belong to. The page skeleton is only for the very first load: after that the search
  // field stays mounted (keeping focus while typing) and only the results area shows that a new search is running.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useRealtimeRefresh([mode === 'matches' ? 'favorites' : 'explore', 'profiles', 'presence', 'likes'], () => setRetryToken((token) => token + 1));
  useEffect(() => {
    // Without realtime, re-check now and then so members hidden or shown by the LUVZY team update without a reload.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isRealtimeConnected()) setRetryToken((token) => token + 1);
    }, EXPLORE_FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [actionFilters, setActionFilters] = useState<ContactAction[]>([]);
  const [ageRange, setAgeRange] = useState('any');
  const [pendingToggles, setPendingToggles] = useState<number[]>([]);
  // The heart (girls) and Interest (boys) work like Home's cards; the profile page uses the same interest.
  const toggleInterest = async (person: Person) => {
    if (pendingToggles.includes(person.id)) return;
    const patch = (values: Partial<Person>) => setResult((current) => current.map((item) => item.id === person.id ? { ...item, ...values } : item));
    const current = { liked: Boolean(person.liked), interestSent: Boolean(person.interestSent) };
    const next = !(current.liked || current.interestSent);
    setPendingToggles((pending) => [...pending, person.id]);
    patch(next ? (person.role === 'girl' ? { liked: true } : { interestSent: true }) : { liked: false, interestSent: false });
    try {
      const saved = await setMemberInterest(person.id, person.role, current, next);
      if (mode === 'matches' && !saved.liked && !saved.interestSent) {
        // Matches lists only the people you like: once the like is removed, the card leaves the list straight away.
        setResult((list) => list.filter((item) => item.id !== person.id));
        setExploreMeta((meta) => ({ ...meta, total: Math.max(0, meta.total - 1) }));
      } else {
        patch(saved);
      }
    } catch {
      patch(current);
    } finally {
      setPendingToggles((pending) => pending.filter((id) => id !== person.id));
    }
  };
  const requestGeneration = useRef(0);
  const loadingMoreRef = useRef(false);
  const nextPageController = useRef<AbortController | null>(null);
  const loadMoreSentinel = useRef<HTMLElement | null>(null);
  const loadMoreRef = useRef<() => Promise<void>>(async () => undefined);
  const searchKey = JSON.stringify([mode, matchesTab, query.trim(), actionFilters, ageRange]);
  const hasLoadedOnce = useRef(false);
  useEffect(() => {
    let active = true;
    const generation = ++requestGeneration.current;
    const controller = new AbortController();
    // Same shape as searchKey, so a background refresh of the same search keeps the cards on screen.
    const key = JSON.stringify([mode, matchesTab, query.trim(), actionFilters, ageRange]);
    setLoading(true);
    setRequestError('');
    setMoreError('');
    setLoadingMore(false);
    loadingMoreRef.current = false;
    nextPageController.current?.abort();
    nextPageController.current = null;
    const timer = window.setTimeout(() => {
      void customerApi.exploreProfiles({ query, city: 'All', interest: 'All', ageRange, actions: actionFilters }, 1, controller.signal, listScope, 24).then((response) => {
        if (!active || generation !== requestGeneration.current) return;
        setResult(response.data.map(explorePerson));
        setExploreMeta(response.meta);
        setLoadedKey(key);
        hasLoadedOnce.current = true;
        setLoading(false);
      }).catch((reason: unknown) => {
        if (!active || controller.signal.aborted || generation !== requestGeneration.current) return;
        setResult([]);
        setRequestError(reason instanceof Error && reason.message ? reason.message : "Unable to load profiles. Check your profile details and try again.");
        setLoading(false);
      });
    // Wait for a pause in typing before searching; the first load goes straight away.
    }, hasLoadedOnce.current ? 350 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
      nextPageController.current?.abort();
      nextPageController.current = null;
      loadingMoreRef.current = false;
    };
  }, [query, mode, matchesTab, listScope, actionFilters, ageRange, retryToken]);
  const loadMoreProfiles = async () => {
    if (loadingMoreRef.current || exploreMeta.current_page >= exploreMeta.last_page) return;
    const controller = new AbortController();
    nextPageController.current = controller;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError('');
    const generation = requestGeneration.current;
    try {
      const response = await customerApi.exploreProfiles(
        { query, city: 'All', interest: 'All', ageRange, actions: actionFilters },
        exploreMeta.current_page + 1,
        controller.signal,
        listScope,
        24,
      );
      if (controller.signal.aborted || generation !== requestGeneration.current) return;
      setResult((current) => [...current, ...response.data.map(explorePerson)]);
      setExploreMeta(response.meta);
    } catch (reason) {
      if (!controller.signal.aborted && generation === requestGeneration.current) {
        setMoreError(reason instanceof Error && reason.message ? reason.message : "Unable to load more profiles.");
      }
    } finally {
      if (nextPageController.current === controller) {
        nextPageController.current = null;
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };
  loadMoreRef.current = loadMoreProfiles;
  // The very first load renders this same page with placeholder cards, inside a skeleton scope.
  const skeleton = loading && loadedKey === null;
  const visibleResults = skeleton ? skeletonPeople(EXPLORE_PAGE_SIZE, viewerRole === 'girl' ? 'boy' : 'girl') : result;
  const totalResults = exploreMeta.total;
  const hasMoreResults = exploreMeta.current_page < exploreMeta.last_page;
  // Re-observed after every page: a fast scroll can leave the sentinel on screen while a page loads, and an observer
  // that is already watching would never report it again, so observing afresh checks it once more and loads the next page.
  useEffect(() => {
    const target = loadMoreSentinel.current;
    if (loading || loadingMore || !hasMoreResults || moreError || !target) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreRef.current();
    }, { rootMargin: '350px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, loadingMore, hasMoreResults, moreError, exploreMeta.current_page]);
  // A new search or filter is running; a background refresh of the same search keeps the current results on screen.
  const searching = !skeleton && loading && loadedKey !== searchKey;
  const clearSearch = () => { setQuery(''); searchInput.current?.focus(); };
  const heading = directoryHeading(mode, matchesTab);
  const page = <section className="page nc-explore-page">
    <header className="nc-explore-heading"><span className="nc-explore-heading-mark" /><div><span className="nc-explore-eyebrow">{heading.eyebrow}</span><h1>{heading.title}</h1><p>{heading.description}</p></div></header>
    {mode === 'matches' && <div className="nc-matches-tabs" role="tablist" aria-label={"Connections lists"}>
      <button type="button" role="tab" aria-selected={matchesTab === 'mutual'} className={matchesTab === 'mutual' ? 'active' : ''} onClick={() => setMatchesTab('mutual')}><HeartHandshake size={17} aria-hidden="true" />{"Connections"}</button>
      <button type="button" role="tab" aria-selected={matchesTab === 'liked'} className={matchesTab === 'liked' ? 'active' : ''} onClick={() => setMatchesTab('liked')}><Heart size={17} aria-hidden="true" />{"You liked"}</button>
      <Link to="/likes" className="nc-matches-liked-you">{"See who liked you"} <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>}
    <div className="nc-explore-filters">
      <label className="nc-explore-search"><Search size={20} /><input ref={searchInput} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape' && query) { event.preventDefault(); clearSearch(); } }} placeholder={mode === 'matches' ? "Search your connections..." : "Search people..."} aria-label={mode === 'matches' ? "Search connections by name, city, or interests" : "Search people"} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search" />{searching && <span className="nc-explore-search-spinner" aria-hidden="true" />}{query && <button className="nc-explore-search-clear" type="button" aria-label={"Clear search"} onClick={clearSearch}><X size={16} /></button>}</label>
      {mode !== 'matches' && showMoreFilters && <button className={`nc-explore-more${moreFiltersOpen ? ' is-open' : ''}`} type="button" aria-expanded={moreFiltersOpen} aria-controls="nc-explore-more-panel" onClick={() => setMoreFiltersOpen((open) => !open)}><SlidersHorizontal size={19} />{"More Filters"}<span className="nc-explore-filter-dot" aria-hidden="true" /></button>}
    </div>
    {mode !== 'matches' && showMoreFilters && moreFiltersOpen && <section id="nc-explore-more-panel" className="nc-explore-more-panel" aria-label={"More profile filters"}><div><strong>{"Available for"}</strong><div className="nc-explore-filter-options">{(['video', 'audio', 'chat'] as ContactAction[]).map((action) => <button key={action} type="button" className={actionFilters.includes(action) ? 'selected' : ''} aria-pressed={actionFilters.includes(action)} onClick={() => setActionFilters((current) => current.includes(action) ? current.filter((item) => item !== action) : [...current, action])}>{action === 'video' ? <Video size={16} /> : action === 'audio' ? <Phone size={16} /> : <MessageCircle size={16} />}{action === 'video' ? "Video call" : action === 'audio' ? "Audio call" : "Chat"}</button>)}</div></div><label><strong>{"Age range"}</strong><select value={ageRange} onChange={(event) => setAgeRange(event.target.value)}><option value="any">{"Any age"}</option><option value="18-24">18–24</option><option value="25-29">25–29</option><option value="30+">30+</option></select></label><button className="nc-explore-clear" type="button" onClick={() => { setActionFilters([]); setAgeRange('any'); setQuery(''); }}>{"Clear filters"}</button></section>}
    <span className="sr-only" role="status">{searching ? "Searching…" : loadedKey !== null && !requestError ? t(mode === 'matches' ? 'discovery.directory.found_matches' : 'discovery.directory.found_profiles', { count: totalResults }) : ''}</span>
    {searching ? <div className={`nc-explore-grid${mode === 'matches' ? ' nc-matches-grid' : ''}`} aria-busy="true" aria-label={t(mode === 'matches' ? 'discovery.directory.searching_matches_aria' : 'discovery.directory.searching_profiles_aria')}><ExploreSkeletonCards count={8} /></div> : requestError ? <Empty title={"Profiles could not be loaded"} text={requestError} action={<button className="nc-explore-clear" type="button" onClick={() => setRetryToken((value) => value + 1)}>{"Try again"}</button>} /> : visibleResults.length ? <div className={`nc-explore-grid${mode === 'matches' ? ' nc-matches-grid' : ''}`} aria-busy={loadingMore}>{visibleResults.map((person) => <ExploreProfileCard key={person.id} person={person} pending={pendingToggles.includes(person.id)} onToggle={(item) => void toggleInterest(item)} onOpen={() => navigate(memberPath(person), { state: { from: `/${mode}` } })} />)}{loadingMore && <ExploreSkeletonCards count={EXPLORE_PAGE_SIZE} />}</div> : mode === 'matches' && !query.trim() ? <Empty title={matchesTab === 'mutual' ? "No connections yet" : "You haven’t liked anyone yet"} text={matchesTab === 'mutual' ? "When someone you like likes you back, they appear here. Like someone who already liked you to connect straight away." : "Explore profiles and like someone to see them here."} action={matchesTab === 'mutual' ? <Link className="btn primary" to="/likes">{"See who liked you"}</Link> : <Link className="btn primary" to="/explore">{"Explore profiles"}</Link>} /> : mode === 'online' && !query.trim() && !actionFilters.length && ageRange === 'any' ? <Empty title={"Nobody is online right now"} text={"Members appear here as soon as they come online. Check back soon, or explore every profile."} action={<Link className="btn primary" to="/explore">{"Explore profiles"}</Link>} /> : <Empty title={mode === 'matches' ? "No connections found" : "No profiles found"} text={query.trim() ? t('discovery.directory.no_results_for', { query: query.trim() }) : "Try another search or clear a filter."} action={query ? <button className="nc-explore-clear" type="button" onClick={clearSearch}>{"Clear search"}</button> : undefined} />}
    {!searching && hasMoreResults && <section ref={loadMoreSentinel} className="nc-explore-load-more" aria-label={"More profiles"}>
      <div className="nc-explore-load-count"><UsersRound size={27} aria-hidden="true" /><span><TextWithLinks k={mode === 'matches' ? 'discovery.directory.showing_matches' : 'discovery.directory.showing_profiles'} params={{ shown: <strong>{mode === 'matches' ? visibleResults.length : result.length}</strong>, total: <strong>{totalResults}</strong> }} /></span></div>
      <div className="nc-explore-load-progress" role="progressbar" aria-label={t(mode === 'matches' ? 'discovery.directory.matches_shown_aria' : 'discovery.directory.profiles_shown_aria')} aria-valuemin={0} aria-valuemax={totalResults} aria-valuenow={mode === 'matches' ? visibleResults.length : result.length}><span style={{ width: `${((mode === 'matches' ? visibleResults.length : result.length) / totalResults) * 100}%` }} /></div>
      <div className="nc-explore-load-decoration" aria-hidden="true"><i /><Heart size={20} /><i /></div>
      {moreError
        ? <div role="alert" className="nc-explore-load-count"><span>{moreError}</span><button className="nc-explore-load-button" type="button" onClick={() => void loadMoreRef.current()}>{"Try again"}</button></div>
        : <p role="status" className="nc-explore-load-count">{loadingMore ? "Loading more profiles…" : "Scroll to load more profiles"}</p>}
    </section>}
  </section>;
  return skeleton ? <SkeletonScope label="Loading profiles">{page}</SkeletonScope> : page;
}

/**
 * One "interested" state across the app. Home's heart and Explore save a `like`; the profile page and stories used to
 * save an `interest`. Either counts as interested; sending uses `like` for girls (the heart) and `interest` for boys,
 * and withdrawing removes both, so every screen agrees.
 */
async function setMemberInterest(memberId: number, memberRole: Role | undefined, current: { liked: boolean; interestSent: boolean }, next: boolean) {
  if (next) {
    if (memberRole === 'girl') {
      await customerApi.setHomeInteraction(memberId, 'like', true);
      return { liked: true, interestSent: current.interestSent };
    }
    await customerApi.setHomeInteraction(memberId, 'interest', true);
    return { liked: current.liked, interestSent: true };
  }
  if (current.interestSent) await customerApi.setHomeInteraction(memberId, 'interest', false);
  if (current.liked) await customerApi.setHomeInteraction(memberId, 'like', false);
  return { liked: false, interestSent: false };
}

/** Explore / Matches card: the same design, buttons and behaviour as Home's "Active" cards. Tapping the card opens the profile. */
function ExploreProfileCard({ person, onOpen, onToggle, pending }: { person: Person; onOpen: () => void; onToggle: (person: Person) => void; pending: boolean }) {
  const t = englishText;
  const ageLabel = person.ageKnown === false ? '' : `, ${person.age}`;
  const accessibleName = `${person.name}${ageLabel}`;
  const available = new Set<ContactAction>(person.availableActions ?? ['video']);
  // As on Home: girls are called or messaged; boys can only be messaged (girls never call boys).
  const contact = (['video', 'audio', 'chat'] as ContactAction[]).filter((action) => available.has(action) && (person.role !== 'boy' || action === 'chat'));
  const interested = Boolean(person.liked || person.interestSent);
  const slots = contact.length + (person.role === 'boy' ? 1 : 0);
  const fallbackPhoto = fallbackProfilePhoto(person.name, person.role);
  return <article ref={reveal} className={`nc-dashboard-person nc-explore-person${slots ? '' : ' nc-dashboard-person-no-actions'}`}>
    <button type="button" className="nc-dashboard-photo nc-explore-person-open" onClick={onOpen} aria-label={t('discovery.card.view_aria', { name: accessibleName })}><img src={person.photo} alt={t('common.profile.photo_alt', { name: person.name })} loading="lazy" onError={(event) => { if (event.currentTarget.src !== new URL(fallbackPhoto, window.location.href).href) event.currentTarget.src = fallbackPhoto; }} /><span className={`nc-dashboard-online${person.online === false ? ' is-offline' : ''}`}>{person.online === false ? "Offline" : "Online"}</span></button>
    {person.role === 'girl' && <button className="nc-dashboard-like" type="button" aria-label={t(interested ? 'discovery.card.unlike_aria' : 'discovery.card.like_aria', { name: person.name })} aria-pressed={interested} disabled={pending} onClick={() => onToggle(person)}><Heart size={18} fill={interested ? 'currentColor' : 'none'} /></button>}
    <div className="nc-dashboard-person-info"><strong>{accessibleName} {person.verified !== false && <span aria-label={"Verified"}>✓</span>}</strong></div>
    {slots > 0 && <div className={`nc-dashboard-person-actions nc-active-actions nc-active-actions-${slots}${slots === 3 ? '' : ' nc-actions-equal'}`} role="group" aria-label={t('discovery.card.contact_options_aria', { name: person.name })}>
      {person.role === 'boy' && <button type="button" className={`nc-active-interest-action${interested ? ' is-interested' : ''}`} aria-pressed={interested} aria-label={t(interested ? 'discovery.card.withdraw_interest_aria' : 'discovery.card.show_interest_aria', { name: person.name })} disabled={pending} onClick={() => onToggle(person)}><Heart size={17} fill={interested ? 'currentColor' : 'none'} /><span>{interested ? "Interested" : "Interest"}</span></button>}
      {contact.map((mode) => mode === 'chat'
        ? <Link key={mode} className="nc-dashboard-action-icon nc-dashboard-action-chat" to={chatPath(person)} aria-label={t('chat.action.chat_with', { name: person.name })} title={t('chat.action.chat_with', { name: person.name })}><MessageCircle size={21} aria-hidden="true" /><span className="nc-active-action-label" aria-hidden="true">{"Chat"}</span></Link>
        : <CallButton key={mode} person={{ ...person, coinsPerMinute: mode === 'audio' ? person.audioCoinsPerMinute ?? person.coinsPerMinute : person.coinsPerMinute }} mode={mode} compact activeOption dashboardAction label={mode === 'video' ? "Video Call" : "Audio Call"} />)}
    </div>}
  </article>;
}

/** Skeleton cards for a new search or the next page: the real card with placeholder members. */
function ExploreSkeletonCards({ count }: { count: number }) {
  const role = useDemoStore((state) => state.profile.role) === 'girl' ? 'boy' : 'girl';
  return <SkeletonScope label="Loading profiles">{skeletonPeople(count, role).map((person) => <ExploreProfileCard key={person.id} person={person} pending={false} onOpen={noop} onToggle={noop} />)}</SkeletonScope>;
}

const INTEREST_ICONS: Record<string, typeof Heart> = {
  art: Palette, books: BookOpen, reading: BookOpen, coffee: Coffee, cooking: ChefHat, cricket: Trophy, dancing: Music, fashion: Shirt, fitness: Dumbbell,
  food: Utensils, football: Trophy, gaming: Gamepad2, hiking: Mountain, movies: Film, music: Music, pets: PawPrint, photography: Camera, singing: Mic,
  travel: Plane, writing: PenLine, yoga: Flower2,
};
/** The icon beside an interest chip on a member's profile; interests without one get a sparkle. */
function interestIcon(interest: string) {
  return INTEREST_ICONS[interest.trim().toLowerCase()] ?? Sparkles;
}

/**
 * The profile page's photo panel. Arrows, the "1 / N" counter and thumbnails appear only when a member has more than one
 * photo; a photo that fails to load shows the member's initial.
 */
function MemberProfilePhotos({ name, photos }: { name: string; photos: string[] }) {
  const t = englishText;
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const count = photos.length;
  const current = count ? photos[Math.min(index, count - 1)] : null;
  const show = (next: number) => setIndex((next + count) % count);
  const initial = <span className="nc-member-profile-initial" role="img" aria-label={t('discovery.member.no_photo_aria', { name })}>{name.trim().slice(0, 1).toUpperCase() || '?'}</span>;
  return <div className="nc-member-profile-photos" role={count > 1 ? 'region' : undefined} aria-roledescription={count > 1 ? 'carousel' : undefined} aria-label={count > 1 ? t('discovery.member.photos_aria', { name }) : undefined}>
    <div className="nc-member-profile-photo">
      {current && !failed.has(current) ? <img key={current} src={current} alt={count > 1 ? t('discovery.member.photo_n_of', { index: Math.min(index, count - 1) + 1, total: count, name }) : t('common.profile.photo_alt', { name })} onError={() => setFailed((items) => new Set(items).add(current))} /> : initial}
      {count > 1 && <>
        <span className="nc-member-profile-counter" aria-live="polite">{Math.min(index, count - 1) + 1} / {count}</span>
        <button type="button" className="nc-member-profile-nav is-prev" aria-label={"Previous photo"} onClick={() => show(index - 1)}><ChevronLeft size={22} /></button>
        <button type="button" className="nc-member-profile-nav is-next" aria-label={"Next photo"} onClick={() => show(index + 1)}><ChevronRight size={22} /></button>
      </>}
    </div>
    {count > 1 && <div className="nc-member-profile-thumbs">{photos.map((photo, position) => <button type="button" key={photo} className={position === index ? 'is-active' : undefined} aria-label={t('discovery.member.show_photo', { index: position + 1 })} aria-current={position === index ? 'true' : undefined} onClick={() => setIndex(position)}>{failed.has(photo) ? <span aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span> : <img src={photo} alt="" />}</button>)}</div>}
  </div>;
}

/** Decorative glowing heart line art in the profile card's top corner. */
function MemberProfileHeartArt() {
  return <svg className="nc-member-profile-art" viewBox="0 0 460 170" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="nc-member-profile-art-line" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#b14dff" stopOpacity="0" /><stop offset=".45" stopColor="#d65cff" /><stop offset="1" stopColor="#ff7ae0" stopOpacity=".5" /></linearGradient>
      <radialGradient id="nc-member-profile-art-fill" cx=".45" cy=".35" r=".8"><stop offset="0" stopColor="#f36bff" stopOpacity=".55" /><stop offset="1" stopColor="#7b1fd6" stopOpacity=".08" /></radialGradient>
    </defs>
    <path d="M10 150 C 120 70, 210 80, 290 125 S 410 140, 460 95" fill="none" stroke="url(#nc-member-profile-art-line)" strokeWidth="2.4" />
    <path d="M345 132 C 300 96, 268 70, 268 42 C 268 20, 285 6, 305 6 C 322 6, 336 16, 345 31 C 354 16, 368 6, 385 6 C 405 6, 422 20, 422 42 C 422 70, 390 96, 345 132 Z" fill="url(#nc-member-profile-art-fill)" stroke="#e780ff" strokeWidth="2.2" />
  </svg>;
}

function HomeMemberProfilePage() {
  const t = englishText;
  const { id = '' } = useParams();
  const viewerRole = useDemoStore((state) => state.profile.role);
  const { pathname } = useLocation();
  // Where the page was opened from: the canonical /u/{handle} replace below changes pathname, but Back keeps using the entry path.
  const entryPath = useRef(pathname);
  const navigate = useNavigate();
  const [loadedDetail, setDetail] = useState<Awaited<ReturnType<typeof customerApi.homeProfile>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  useRealtimeRefresh(['profile', 'profiles', 'explore', 'favorites', 'likes', 'safety'], () => setRefreshVersion((version) => version + 1));

  // The member whose profile is on screen. A realtime refresh of that member updates the page in place, so an open call
  // dialog, the Report dialog and keyboard focus survive it; only opening another member shows the loading state.
  const shownId = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const quiet = shownId.current === id;
    if (!quiet) {
      shownId.current = null;
      setLoading(true);
      setError('');
      setDetail(null);
    }
    if (!MEMBER_REF_PATTERN.test(id) || id === '0') {
      setError("This profile is not available.");
      setLoading(false);
      return () => { cancelled = true; };
    }
    void customerApi.homeProfile(id)
      .then((response) => {
        if (cancelled) return;
        shownId.current = id;
        setDetail(response);
        // Old links (/home/profile/102) and renamed members' links switch to the current /u/{handle}.
        const canonical = response.data.handle ? `/u/${response.data.handle}` : null;
        if (canonical && pathname !== canonical) navigate(canonical, { replace: true, state: window.history.state?.usr });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        // A failed background refresh keeps the profile, unless the member is no longer available to this viewer.
        if (quiet && !(reason instanceof ApiRequestError && (reason.status === 403 || reason.status === 404))) return;
        shownId.current = null;
        setDetail(null);
        setError(reason instanceof Error ? reason.message : "Unable to load this profile.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, pathname, refreshVersion, navigate]);

  // While loading, this same page renders a placeholder member inside a skeleton scope.
  const detail = loading ? skeletonMemberDetail(viewerRole === 'girl' ? 'boy' : 'girl') : loadedDetail;
  if (!detail) return <section className="page"><button className="link" onClick={() => navigate('/home')}><ArrowLeft size={16} /> {"Back to Home"}</button><Empty title={"Profile unavailable"} text={error || "This profile is no longer available."} /></section>;

  const person = detail.data;
  // Interested = a like (Home / Explore heart) or an interest (this page); the same button sends or withdraws it.
  const interested = detail.liked || detail.interest_sent;
  const toggleInterest = async () => {
    setSaving(true);
    try {
      const result = await setMemberInterest(person.id, person.role, { liked: detail.liked, interestSent: detail.interest_sent }, !interested);
      setDetail({ ...detail, liked: result.liked, interest_sent: result.interestSent });
    } catch { /* The API layer shows the server message; the button keeps its state. */ } finally {
      setSaving(false);
    }
  };

  const blockMember = async (scope: BlockScope) => {
    await customerApi.blockMember(person.id, scope);
    showToast(blockedToast(person.name, scope));
    // A block on LUVZY makes this profile unavailable, so leave it; a messages-only block keeps it.
    if (scope === 'all') navigate('/home');
    else setBlockOpen(false);
  };

  const contactActions = new Set(person.available_actions ?? []);
  const canMessage = contactActions.has('chat');
  // As on Explore cards: girls can be called (by boys); boys are only messaged.
  const callModes = viewerRole === 'boy' && person.role === 'girl' ? (['video', 'audio'] as const).filter((mode) => contactActions.has(mode)) : [];
  const callPerson: Person = {
    id: person.id, handle: person.handle, name: person.name, age: person.age ?? 0, ageKnown: person.age !== null, city: person.city, bio: person.bio,
    work: person.work, interests: person.interests, photo: person.photo ?? '', role: person.role, distance: '', online: person.online, verified: person.verified,
  };
  const facts = [
    person.city && { key: 'city', icon: <MapPin size={18} />, label: person.city },
    person.work && { key: 'work', icon: <Briefcase size={18} />, label: person.work },
    // Age is already shown in the heading ("Julia, 18"), so it is not repeated here.
  ].filter((fact): fact is { key: string; icon: React.ReactElement; label: string } => Boolean(fact));

  const page = <section className="page nc-member-profile-page">
    <button type="button" className="nc-member-profile-back" onClick={() => {
      // A profile opened directly (link, new tab) has no earlier page of ours: going back would leave the site.
      if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
      else navigate(entryPath.current.startsWith('/home/') || viewerRole === 'girl' ? '/home' : '/explore', { replace: true });
    }}><ArrowLeft size={18} /> {"Back"}</button>
    <div className="nc-member-profile">
      <MemberProfilePhotos name={person.name} photos={person.photo ? [person.photo] : []} />
      <article className="nc-member-profile-card" aria-labelledby="member-profile-name">
        <MemberProfileHeartArt />
        <span className="nc-member-profile-pill"><Shield size={15} /> {"Community profile"}</span>
        <div className="nc-member-profile-title"><h1 id="member-profile-name">{person.name}{person.age === null ? '' : `, ${person.age}`}</h1>{person.online ? <span className="nc-member-profile-status is-online"><i aria-hidden="true" />{"Online now"}</span> : <span className="nc-member-profile-status"><i aria-hidden="true" />{"Offline"}</span>}</div>
        {facts.length > 0 && <ul className="nc-member-profile-facts" aria-label={"Profile details"}>{facts.map((fact) => <li key={fact.key}>{fact.icon}<span>{fact.label}</span></li>)}</ul>}
        <section className="nc-member-profile-section" aria-labelledby="member-profile-about"><h2 id="member-profile-about"><UserRound size={22} /> {t('discovery.member.about', { name: person.name })}</h2><p>{person.bio || "No introduction added yet."}</p></section>
        <section className="nc-member-profile-section" aria-labelledby="member-profile-interests"><h2 id="member-profile-interests"><Heart size={22} /> {"Interests"}</h2>{person.interests.length ? <ul className="nc-member-profile-interests">{person.interests.map((item) => { const Icon = interestIcon(item); return <li key={item}><Icon size={17} aria-hidden="true" />{item}</li>; })}</ul> : <p className="nc-member-profile-muted">{"No interests added yet."}</p>}</section>
        <div className={`nc-member-profile-actions has-${1 + (canMessage ? 1 : 0) + callModes.length}`}>
          <button type="button" className={`nc-member-profile-interest${interested ? ' is-interested' : ''}`} disabled={saving} aria-pressed={interested} aria-label={person.role === 'girl' ? t(interested ? 'discovery.card.unlike_aria' : 'discovery.card.like_aria', { name: person.name }) : interested ? t('discovery.member.interested_aria', { name: person.name }) : t('discovery.member.send_interest_aria', { name: person.name })} title={interested ? (person.role === 'girl' ? "Tap to unlike" : "Tap to withdraw interest") : undefined} onClick={() => void toggleInterest()}><Heart size={20} fill={interested ? 'currentColor' : 'none'} />{person.role === 'girl' ? (interested ? "Liked" : "Like") : (interested ? "Undo interest" : "Send interest")}</button>
          {canMessage && <Link className="nc-member-profile-outline" to={chatPath(person)}><MessageCircle size={20} /> {"Message"}</Link>}
          {callModes.map((mode) => <CallButton key={mode} person={{ ...callPerson, coinsPerMinute: mode === 'audio' ? person.audio_coins_per_minute ?? 0 : person.video_coins_per_minute ?? 0 }} mode={mode} triggerClassName="nc-member-profile-outline" label={callModes.length > 1 ? (mode === 'video' ? "Video call" : "Audio call") : "Call"} />)}
        </div>
        <div className="nc-member-profile-safety"><button type="button" onClick={() => setReportOpen(true)}><ShieldAlert size={20} /> {"Report"}</button><button type="button" onClick={() => setBlockOpen(true)}><Ban size={20} /> {"Block"}</button></div>
      </article>
    </div>
    {reportOpen && <ReportMemberDialog member={{ id: person.id, name: person.name }} onClose={() => setReportOpen(false)} />}
    {blockOpen && <BlockChoiceDialog name={person.name} onConfirm={blockMember} onClose={() => setBlockOpen(false)} />}
  </section>;
  return loading ? <SkeletonScope label="Loading profile">{page}</SkeletonScope> : page;
}

const reportCategories: Array<[SafetyReportCategory, string]> = [
  ['inappropriate_content', englishText('safety.report.category.inappropriate_content')], ['spam', englishText('stories.report.spam')], ['harassment', englishText('stories.report.harassment')], ['impersonation', englishText('safety.report.category.impersonation')],
  ['offline_meeting_solicitation', "Offline meeting or payment request"], ['serious_safety', "Other serious safety concern"], ['other', englishText('stories.report.other')],
];
const childSafetyCategories: Array<[SafetyReportCategory, string]> = [
  ['minor_involved', "Minor involved"], ['child_exploitation', "Suspected child exploitation"], ['csam', "Child sexual abuse material"], ['grooming_solicitation', "Grooming or solicitation"],
];

/** `context` says what the report is about (e.g. a chat or call picked in the Safety center); the report itself is about the member. */
function ReportMemberDialog({ member, context, storyCommentId, onClose }: { member: { id: number; name: string }; context?: string; storyCommentId?: number; onClose: () => void }) {
  const t = englishText;
  const [category, setCategory] = useState<SafetyReportCategory | ''>('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [failure, setFailure] = useState('');
  useDialogAccessibility(true, onClose);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    // UX check only; the server also requires a valid category.
    if (!category) { setErrors({ category: ["Choose a reason for your report."] }); return; }
    setSending(true);
    setErrors({});
    setFailure('');
    try {
      const result = await customerApi.reportMember({ user_id: member.id, category, ...(details.trim() ? { details: details.trim() } : {}), ...(storyCommentId === undefined ? {} : { source: 'story_comment' as const, story_comment_id: storyCommentId }) });
      showToast(result.duplicate
        ? { type: 'success', title: "Already reported", message: t('safety.report.toast_duplicate_message', { name: member.name }) }
        : { type: 'success', title: "Report sent", message: "Thank you. Our moderation team will review it." });
      onClose();
    } catch (cause) {
      if (cause instanceof ApiRequestError && Object.keys(cause.fieldErrors).length) setErrors(cause.fieldErrors);
      else setFailure(cause instanceof Error && cause.message ? cause.message : "The report could not be sent. Try again.");
      setSending(false);
    }
  };
  return <ModalPortal onClick={onClose}><section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" aria-label={"Close report"} onClick={onClose}><X /></button><h2 id="report-title">{t('safety.report.dialog_title', { name: member.name })}</h2>{context && <p className="report-context">{context}</p>}<p>{"Reports are sent to our moderation team for review."}</p><form noValidate className="form-stack" onSubmit={(event) => void submit(event)}><Field label={"Reason"} error={errors.category?.[0] ?? errors.user_id?.[0]}><select name="reason" required value={category} onChange={(event) => { setCategory(event.target.value as SafetyReportCategory); setErrors(({ category: _category, user_id: _userId, ...rest }) => rest); }}><option value="" disabled>{"Choose a reason"}</option>{reportCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}<optgroup label="Child safety">{childSafetyCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</optgroup></select></Field><Field label={"Additional details"} error={errors.details?.[0]}><textarea name="details" maxLength={500} value={details} onChange={(event) => { setDetails(event.target.value); setErrors(({ details: _details, ...rest }) => rest); }} placeholder={"Add optional details"} /></Field>{failure && <p className="form-error" role="alert">{failure}</p>}<button className="btn primary" type="submit" disabled={sending}>{sending ? "Sending…" : "Submit report"}</button></form></section></ModalPortal>;
}

function MemberProfileRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/u/${encodeURIComponent(id)}`} replace />;
}

function peerPerson(call: CallPayload): Person {
  return {
    id: call.peer.id, name: call.peer.name, age: call.peer.age ?? 0, ageKnown: call.peer.age != null, city: '', bio: '', work: '', interests: [],
    photo: call.peer.photo ?? '', role: call.peer.role, distance: '', verified: true,
    coinsPerMinute: call.is_billable ? call.rate_coins_per_minute : 0,
  };
}

/** Calls run only in the mobile app; the website just keeps the wallet fresh. */
function CallLayer() {
  useEffect(() => {
    void useWalletStore.getState().refresh();
    return () => { useWalletStore.getState().reset(); };
  }, []);
  return null;
}

/** `triggerClassName` replaces the trigger's own styling (the profile page's outline Call buttons). */
function CallButton({ person, featured = false, compact = false, activeOption = false, dashboardAction = false, mode = 'video', label, dock = false, chatAction = false, triggerClassName }: { person: Person; featured?: boolean; compact?: boolean; activeOption?: boolean; dashboardAction?: boolean; mode?: 'video' | 'audio'; label?: string; dock?: boolean; chatAction?: boolean; triggerClassName?: string }) {
  const t = englishText;
  const [open, setOpen] = useState(false);
  const rate = featured ? 0 : person.coinsPerMinute ?? 0;
  const rateUnknown = !featured && person.rateUnknown === true;
  const MediaIcon = mode === 'audio' ? Phone : Video;
  const closeDialog = useCallback(() => setOpen(false), []);
  useDialogAccessibility(open, closeDialog);
  const activeModeClass = activeOption ? ` nc-active-contact-option nc-active-contact-option-${mode}${dashboardAction ? ` nc-dashboard-action-icon nc-dashboard-action-${mode}` : ''}` : '';
  const rateLabel = rate > 0 ? t('calls.button.rate_per_minute', { rate }) : rateUnknown ? "rate confirmed when the call starts" : "Standard interaction · no paid rate";
  const android = isAndroid();
  const kind = mode === 'audio' ? 'Audio' : 'Video';
  const title = featured ? "Calls are in the LUVZY app" : `${kind} calls are in the LUVZY app`;
  const text = featured ? "Calls happen in the LUVZY mobile app. Open the app to talk to someone new." : `Calls happen in the LUVZY mobile app. Open the app to call ${person.name}.`;
  return <>
    <button className={triggerClassName ?? `btn ${chatAction ? `nc-chat-chat-action nc-chat-chat-action-${mode}` : featured ? 'nc-home-call-button' : compact ? `nc-card-call-button${activeModeClass}` : 'primary'}${dock ? ' nc-random-dock-trigger' : ''}`} onClick={() => setOpen(true)} aria-label={dock ? "Open Random Call" : chatAction ? t(mode === 'audio' ? 'calls.button.details_aria_audio' : 'calls.button.details_aria_video', { name: person.name }) : activeOption || triggerClassName ? t(mode === 'audio' ? 'calls.button.call_aria_audio' : 'calls.button.call_aria_video', { name: person.name, rate: rateLabel }) : undefined} title={chatAction || activeOption || triggerClassName ? t(mode === 'audio' ? 'calls.button.call_title_audio' : 'calls.button.call_title_video', { rate: rateLabel }) : undefined}>
      {dock ? <span className="nc-random-dock-icon" aria-hidden="true"><Video size={34} strokeWidth={1.8} /></span> : <MediaIcon size={dashboardAction ? mode === 'video' ? 20 : 21 : triggerClassName ? 19 : 16} />}{dock && <span className="nc-random-dock-badge" aria-hidden="true"><Heart size={11} fill="currentColor" /></span>}{!chatAction && <span className={dock ? 'nc-random-dock-copy' : activeOption ? 'nc-active-action-label' : undefined}>{label ?? (featured ? "Preview a video intro" : compact ? "Call" : t('calls.button.video_intro_rate', { rate }))}{dock && <small>{"Start a random call"}</small>}</span>}{dock && <span className="nc-random-dock-dots" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</span>}
    </button>
    {open && <ModalPortal onClick={closeDialog}>
      <section className="dialog-card nc-app-handoff" role="dialog" aria-modal="true" aria-labelledby="appHandoffTitle" aria-describedby="appHandoffText" onClick={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={closeDialog} aria-label={"Dismiss"}><X /></button>
        <header className="nc-app-handoff-heading">
          <span className="nc-call-confirm-icon"><MediaIcon size={35} fill="currentColor" /></span>
          <h2 id="appHandoffTitle">{title}</h2>
          <p id="appHandoffText">{text}</p>
        </header>
        <div className="nc-app-handoff-actions">
          {android
            ? <><button type="button" className="btn primary" onClick={() => { window.location.href = androidAppIntentUrl(); }}>{"Open LUVZY app"}</button>
              <a className="btn outline" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">{"Get it on Google Play"}</a></>
            : <><a className="btn primary" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">{"Get it on Google Play"}</a>
              <p className="nc-app-handoff-note">{"Available for Android phones."}</p></>}
          <button type="button" className="btn outline" onClick={closeDialog}>{"Close"}</button>
        </div>
      </section>
    </ModalPortal>}
  </>;
}

/** Heading copy of /likes. */
const likesHeading = () => ({ eyebrow: "WHO LIKES YOU", title: "Liked you", description: "People who liked you or showed interest in you, newest first. Open a profile to like them back, chat or call." });

function LikesSkeletonCards({ count }: { count: number }) {
  return <SkeletonScope label="Loading likes">{skeletonLikes(count).map((person) => <LikedYouCard key={person.id} person={person} onClick={noop} />)}</SkeletonScope>;
}

function LikedYouCard({ person, onClick }: { person: ReceivedLikeProfile; onClick: () => void }) {
  const t = englishText;
  const reason = likedYouReason(person);
  const when = storyRelativeTime(person.received_at);
  return <button ref={reveal} type="button" className="profile-tile profile-card nc-liked-you-card" onClick={onClick} aria-label={t('discovery.liked_you.card_aria', { name: `${person.name}${person.age ? `, ${person.age}` : ''}`, reason: reason.replace(/^[♥✦]\s*/u, ''), time: when })}><span className="pic-wrap"><img src={person.photo ?? fallbackProfilePhoto(person.name, person.role)} alt="" loading="lazy" /></span><span className="gradient" /><span className={`topbadge nc-liked-you-reason${person.liked_back ? ' is-mutual' : ''}`}>{reason}</span><span className="info"><span><h3>{person.name}{person.age ? `, ${person.age}` : ''}</h3><p>{person.city || "India"} · {when}</p></span></span></button>;
}

/** /likes: everyone who liked me or showed interest in me, newest first. */
function LikesPage() {
  const isGirl = useDemoStore((state) => state.profile.role === 'girl');
  const t = englishText;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<ReceivedLikeProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [moreError, setMoreError] = useState('');
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [retryToken, setRetryToken] = useState(0);
  // Which search the shown list belongs to: the page skeleton is only for the first load, so the search field stays
  // mounted (and focused) while typing.
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const hasLoadedOnce = useRef(false);
  const refreshingSameSearch = useRef(false);
  const loadedQueryRef = useRef<string | null>(null);
  loadedQueryRef.current = loadedQuery;
  const errorRef = useRef('');
  errorRef.current = error;
  // Only likes and blocks change this list; presence/profile updates from other members would reset the scroll position.
  useRealtimeRefresh(['likes', 'safety'], () => setRetryToken((token) => token + 1));
  // Without realtime (not running, or reconnecting), check every few seconds for new or withdrawn likes. The list is
  // only reloaded when something changed, so a member who scrolled further down is not pulled back to the top.
  const shownRef = useRef({ query: '', total: 0, firstIds: '' });
  shownRef.current = { query: loadedQuery ?? '', total: meta.total, firstIds: people.slice(0, EXPLORE_PAGE_SIZE).map((person) => person.id).join(',') };
  useEffect(() => {
    let checking = false;
    const timer = window.setInterval(() => {
      if (checking || document.hidden || isRealtimeConnected() || loadingMoreRef.current) return;
      checking = true;
      const shown = shownRef.current;
      void customerApi.likesReceived(1, EXPLORE_PAGE_SIZE, shown.query)
        .then((response) => {
          const latest = shownRef.current;
          if (latest.query !== shown.query) return;
          const firstIds = response.data.map((person) => person.id).join(',');
          if (response.meta.total !== latest.total || firstIds !== latest.firstIds) setRetryToken((token) => token + 1);
        })
        .catch(() => undefined)
        .finally(() => { checking = false; });
    }, LIVE_FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const generation = useRef(0);
  const loadingMoreRef = useRef(false);
  const nextPageController = useRef<AbortController | null>(null);
  const loadMoreSentinel = useRef<HTMLElement | null>(null);
  const loadMoreRef = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    const currentGeneration = ++generation.current;
    const controller = new AbortController();
    const searched = query.trim();
    refreshingSameSearch.current = loadedQueryRef.current === searched && !errorRef.current;
    setLoading(true);
    setError('');
    setMoreError('');
    setLoadingMore(false);
    loadingMoreRef.current = false;
    nextPageController.current?.abort();
    nextPageController.current = null;
    const timer = window.setTimeout(() => {
      void customerApi.likesReceived(1, EXPLORE_PAGE_SIZE, searched, controller.signal)
        .then((response) => {
          if (controller.signal.aborted || currentGeneration !== generation.current) return;
          setPeople(response.data);
          setMeta(response.meta);
          setLoadedQuery(searched);
          hasLoadedOnce.current = true;
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted && currentGeneration === generation.current) {
            // A failed background refresh of the same search keeps the list on screen.
            if (refreshingSameSearch.current) return;
            setPeople([]);
            setLoadedQuery(searched);
            setError(reason instanceof Error && reason.message ? reason.message : "Unable to load who liked you. Please try again.");
          }
        })
        .finally(() => { if (!controller.signal.aborted && currentGeneration === generation.current) setLoading(false); });
    }, hasLoadedOnce.current ? 350 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      nextPageController.current?.abort();
      nextPageController.current = null;
      loadingMoreRef.current = false;
    };
  }, [query, retryToken]);
  const loadMoreLikes = async () => {
    if (loadingMoreRef.current || meta.current_page >= meta.last_page) return;
    const controller = new AbortController();
    nextPageController.current = controller;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError('');
    const currentGeneration = generation.current;
    try {
      const response = await customerApi.likesReceived(meta.current_page + 1, EXPLORE_PAGE_SIZE, query, controller.signal);
      if (controller.signal.aborted || currentGeneration !== generation.current) return;
      // A like that arrived meanwhile can shift pages; never show the same member twice.
      setPeople((current) => [...current, ...response.data.filter((person) => !current.some((item) => item.id === person.id))]);
      setMeta(response.meta);
    } catch (reason) {
      if (!controller.signal.aborted && currentGeneration === generation.current) {
        setMoreError(reason instanceof Error && reason.message ? reason.message : "Unable to load more likes.");
      }
    } finally {
      if (nextPageController.current === controller) {
        nextPageController.current = null;
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };
  loadMoreRef.current = loadMoreLikes;
  const hasMore = meta.current_page < meta.last_page;
  // The very first load renders this same page with placeholder cards, inside a skeleton scope.
  const skeleton = loading && loadedQuery === null;
  const searching = !skeleton && loading && loadedQuery !== query.trim();
  // Re-observed after every page, so a fast scroll that leaves the sentinel on screen still loads the next page.
  useEffect(() => {
    const target = loadMoreSentinel.current;
    if (loading || loadingMore || !hasMore || moreError || !target) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreRef.current();
    }, { rootMargin: '350px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, loadingMore, hasMore, moreError, meta.current_page]);
  const clearSearch = () => { setQuery(''); searchInput.current?.focus(); };
  const heading = likesHeading();
  const displayedPeople = skeleton ? skeletonLikes(EXPLORE_PAGE_SIZE) : people;
  const page = <section className="page nc-likes-page"><SectionTitle eyebrow={heading.eyebrow} title={heading.title} description={heading.description} />
    <div className="nc-explore-filters"><label className="nc-explore-search"><Search size={20} /><input ref={searchInput} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape' && query) { event.preventDefault(); clearSearch(); } }} placeholder={"Search by name or city..."} aria-label={"Search people who liked you"} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search" />{searching && <span className="nc-explore-search-spinner" aria-hidden="true" />}{query && <button className="nc-explore-search-clear" type="button" aria-label={"Clear search"} onClick={clearSearch}><X size={16} /></button>}</label></div>
    <span className="sr-only" role="status">{searching ? "Searching…" : !error ? t('discovery.liked_you.found', { count: meta.total }) : ''}</span>
    {searching ? <div className="profile-grid" aria-busy="true" aria-label={"Searching likes"}><LikesSkeletonCards count={8} /></div>
      : error ? <Empty title={"Likes could not be loaded"} text={error} action={<button className="btn primary" type="button" onClick={() => setRetryToken((token) => token + 1)}>{"Try again"}</button>} />
      : displayedPeople.length ? <div className="profile-grid" aria-busy={loadingMore}>{displayedPeople.map((person) => <LikedYouCard key={person.id} person={person} onClick={() => navigate(memberPath(person), { state: { from: '/likes' } })} />)}{loadingMore && <LikesSkeletonCards count={EXPLORE_PAGE_SIZE} />}</div>
      : query.trim() ? <Empty title={"No one found"} text={t('discovery.liked_you.none_found_text', { query: query.trim() })} action={<button className="nc-explore-clear" type="button" onClick={clearSearch}>{"Clear search"}</button>} />
      : <Empty title={"No likes yet"} text={"When someone likes you or shows interest in you, they’ll appear here. A complete profile with a clear photo helps."} action={isGirl ? undefined : <Link className="btn primary" to="/explore">{"Explore people"}</Link>} />}
    {!searching && hasMore && <section ref={loadMoreSentinel} className="nc-explore-load-more" aria-label={"More people who liked you"}><div className="nc-explore-load-count"><UsersRound size={27} aria-hidden="true" /><span><TextWithLinks k="discovery.liked_you.showing" params={{ shown: <strong>{people.length}</strong>, total: <strong>{meta.total}</strong> }} /></span></div><div className="nc-explore-load-progress" role="progressbar" aria-label={"People shown"} aria-valuemin={0} aria-valuemax={meta.total} aria-valuenow={people.length}><span style={{ width: `${(people.length / Math.max(meta.total, 1)) * 100}%` }} /></div>{moreError ? <div role="alert" className="nc-explore-load-count"><span>{moreError}</span><button className="nc-explore-load-button" type="button" onClick={() => void loadMoreRef.current()}>{"Try again"}</button></div> : <p role="status" className="nc-explore-load-count">{loadingMore ? "Loading more…" : "Scroll to load more"}</p>}</section>}
  </section>;
  return skeleton ? <SkeletonScope label="Loading likes">{page}</SkeletonScope> : page;
}

/** A message erased with its sender's account keeps its place in the thread. */
function messageText(message: ChatMessageRecord) {
  return message.removed ? "Message removed" : message.body;
}

function ChatListRow({ conversation, selected, onChoose }: { conversation: ChatConversation; selected: boolean; onChoose: () => void }) {
  const t = englishText;
  return <button ref={reveal} type="button" className={`nc-chat-row${selected ? ' selected' : ''}`} onClick={onChoose}>
            <span className="nc-chat-avatar">{conversation.participant.photo && !conversation.participant.deleted ? <img src={conversation.participant.photo} alt="" /> : <b>{conversation.participant.name.slice(0, 1).toUpperCase()}</b>}</span>
            <span className="nc-chat-row-copy"><strong>{conversation.participant.name}</strong><span>{conversation.latest_message?.mine && <MessageTicks message={conversation.latest_message} />}{conversation.latest_message ? (conversation.latest_message.mine ? t('chat.list.latest_mine', { message: messageText(conversation.latest_message) }) : messageText(conversation.latest_message)) : "Start a conversation"}</span></span>
            <span className="nc-chat-row-side"><time>{conversation.latest_message ? chatTimestamp(conversation.latest_message.created_at) : ''}</time>{conversation.unread_count > 0 && <b>{conversation.unread_count > 99 ? '99+' : conversation.unread_count}</b>}</span>
  </button>;
}

function ChatMessageItem({ message, participant, day }: { message: ChatMessageRecord; participant: ChatParticipant; day: string | null }) {
  return <>{day && <div className="nc-chat-day"><span>{day}</span></div>}<div className={`nc-chat-message ${message.mine ? 'mine' : ''}`}>{!message.mine && participant.deleted && <span className="nc-chat-message-initial" aria-hidden="true">{participant.name.slice(0, 1).toUpperCase()}</span>}{!message.mine && !participant.deleted && <Link className="nc-chat-message-avatar" to={memberPath(participant)} aria-label={`View ${participant.name}'s profile`}>{participant.photo ? <img src={participant.photo} alt="" /> : <span className="nc-chat-message-initial">{participant.name.slice(0, 1).toUpperCase()}</span>}</Link>}<p>{messageText(message)}<time>{chatTimestamp(message.created_at)}{message.mine && <MessageTicks message={message} />}</time></p></div></>;
}

function ChatsPage() {
  const isGirl = useDemoStore((state) => state.profile.role === 'girl');
  const t = englishText;
  // Only boys start calls; girls receive them, so a girl's chat header has no call buttons.
  const viewerRole = useDemoStore((state) => state.profile.role);
  const { id: routeParticipantId } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | 'Unread'>('All');
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const [listError, setListError] = useState('');
  const [threadError, setThreadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [beforeId, setBeforeId] = useState<number | null>(null);
  const [confirmExtension, setConfirmExtension] = useState(false);
  const [extensionBusy, setExtensionBusy] = useState(false);
  const [extensionError, setExtensionError] = useState('');
  // The chat whose Contact info panel is open (it closes by itself when another chat is selected).
  const [contactFor, setContactFor] = useState<number | null>(null);
  const [unblocking, setUnblocking] = useState(false);
  // Contact info never carries over to another chat, nor reopens when going back to this one.
  const [panelChatId, setPanelChatId] = useState(selectedId);
  if (panelChatId !== selectedId) { setPanelChatId(selectedId); setContactFor(null); }
  const [conversationLastPage, setConversationLastPage] = useState(1);
  const [realtimeConnected, setRealtimeConnected] = useState(isRealtimeConnected);
  const selected = conversations.find((item) => item.id === selectedId) ?? null;
  const paymentsEnabled = useWalletStore((state) => state.payments?.enabled ?? false);
  const walletBalance = useWalletStore((state) => state.balance);
  const selectedIdRef = useRef<number | null>(selectedId);
  const lastMessageIdRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const keepAtBottomRef = useRef(true);
  const pollingRef = useRef(false);
  const threadAgainRef = useRef(false);
  const activePollControllerRef = useRef<AbortController | null>(null);
  const openingTargetRef = useRef<string | null>(null);
  // The address as it is now (open requests finish later, after the member may have moved on), and the last
  // address whose chat could not be opened, so list refreshes do not retry it every few seconds.
  const routeRef = useRef({ reference: routeParticipantId ?? '', pathname });
  const failedReferenceRef = useRef<string | null>(null);
  const pendingSendRef = useRef<{ body: string; key: string } | null>(null);
  const listRequestRef = useRef(false);
  const listAgainRef = useRef(false);
  // True once the first conversation list load has started, so only later search keystrokes wait for a pause in typing.
  const listLoadedOnceRef = useRef(false);
  // A refresh queued while the page was open must not run after the member leaves it (it would mark messages read).
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  selectedIdRef.current = selectedId;
  const conversationsRef = useRef<ChatConversation[]>([]);
  conversationsRef.current = conversations;
  // Opening a chat with unread messages: its badge and the header count drop at once, and the read is saved straight
  // away from the newest incoming message (the thread's own load marks it read again, harmlessly).
  useEffect(() => {
    if (selectedId === null) return;
    const opened = conversationsRef.current.find((item) => item.id === selectedId);
    if (!opened || opened.unread_count === 0) return;
    setConversations((current) => current.map((item) => item.id === selectedId ? { ...item, unread_count: 0 } : item));
    announceChatRead(opened.unread_count);
    const latest = opened.latest_message;
    if (latest && !latest.mine) void customerApi.markChatRead(selectedId, latest.id).then(() => announceChatRead()).catch(() => undefined);
  }, [selectedId]);

  const updateConversation = useCallback((updated: ChatConversation) => {
    setConversations((current) => [updated, ...current.filter((item) => item.id !== updated.id)].sort((a, b) => Date.parse(b.updated_at ?? '') - Date.parse(a.updated_at ?? '')));
    // Ticks in the open chat follow the conversation: delivered (two grey) and read (two blue) up to these ids.
    const readThrough = updated.read_through_id ?? 0;
    const deliveredThrough = Math.max(updated.delivered_through_id ?? 0, readThrough);
    if (selectedIdRef.current === updated.id && deliveredThrough > 0) {
      setMessages((current) => {
        let changed = false;
        const next = current.map((message) => {
          if (!message.mine) return message;
          const read = message.read_at ?? (message.id <= readThrough ? updated.read_through_at ?? new Date().toISOString() : null);
          const delivered = message.delivered_at ?? (message.id <= deliveredThrough ? read ?? new Date().toISOString() : null);
          if (read === message.read_at && delivered === (message.delivered_at ?? null)) return message;
          changed = true;
          return { ...message, read_at: read, delivered_at: delivered };
        });
        return changed ? next : current;
      });
    }
  }, []);

  const loadConversations = useCallback(async (signal?: AbortSignal, page = 1) => {
    if (listRequestRef.current) {
      if (page === 1 && signal === undefined) listAgainRef.current = true;
      return null;
    }
    listRequestRef.current = true;
    try {
      setListError('');
      const response = await customerApi.chatConversations(query.trim(), page, signal);
      setConversations((current) => page === 1 ? response.data : [...current, ...response.data.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setConversationLastPage(response.last_page);
      return response;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setListError(error instanceof Error ? error.message : "Conversations could not be loaded.");
      return null;
    } finally {
      listRequestRef.current = false;
      setLoadingList(false);
      if (listAgainRef.current) {
        listAgainRef.current = false;
        if (mountedRef.current) void loadConversationsRef.current?.();
      }
    }
  }, [query]);
  const loadConversationsRef = useRef(loadConversations);
  loadConversationsRef.current = loadConversations;

  useEffect(() => {
    const controller = new AbortController();
    // Wait for a pause in typing before searching; the first list load goes straight away.
    const debounce = window.setTimeout(() => {
      listLoadedOnceRef.current = true;
      setLoadingList(true);
      void loadConversations(controller.signal);
    }, listLoadedOnceRef.current ? 250 : 0);
    return () => { window.clearTimeout(debounce); controller.abort(); };
  }, [loadConversations]);

  useEffect(() => {
    const handleStatus = (event: Event) => setRealtimeConnected(Boolean((event as CustomEvent<{ connected?: boolean }>).detail?.connected));
    window.addEventListener('luvzy:realtime-status', handleStatus);
    return () => window.removeEventListener('luvzy:realtime-status', handleStatus);
  }, []);

  // The address names the other member by handle (/chats/meera-nair-k7x9q2mb); older links use their id.
  useEffect(() => {
    const reference = routeParticipantId ?? '';
    if (routeRef.current.reference !== reference) failedReferenceRef.current = null;
    routeRef.current = { reference, pathname };
    if (!MEMBER_REF_PATTERN.test(reference) || reference === '0') {
      setSelectedId(null);
      setDraft('');
      return;
    }
    const tidyAddress = (participant: ChatConversation['participant']) => {
      const canonical = participant.handle ? `/chats/${participant.handle}` : null;
      if (canonical && routeRef.current.pathname !== canonical) navigate(canonical, { replace: true });
    };
    const stillHere = () => routeRef.current.reference === reference;
    const existing = conversations.find((item) => memberRefMatches(item.participant, reference));
    if (existing) {
      setSelectedId(existing.id);
      tidyAddress(existing.participant);
      return;
    }
    if (openingTargetRef.current === reference || failedReferenceRef.current === reference) return;
    openingTargetRef.current = reference;
    setLoadingThread(true);
    setThreadError('');
    void customerApi.openChatConversation(reference, true).then((response) => {
      updateConversation(response.data);
      if (stillHere()) { setSelectedId(response.data.id); tidyAddress(response.data.participant); }
    }).catch((error) => {
      if (!stillHere()) return;
      failedReferenceRef.current = reference;
      setThreadError(error instanceof Error ? error.message : "This conversation could not be opened.");
    }).finally(() => {
      if (openingTargetRef.current === reference) openingTargetRef.current = null;
      if (stillHere()) setLoadingThread(false);
    });
  }, [routeParticipantId, pathname, conversations, updateConversation, navigate]);

  useEffect(() => {
    if (selectedId === null) {
      setMessages([]);
      setHasOlder(false);
      setBeforeId(null);
      lastMessageIdRef.current = null;
      return;
    }
    const controller = new AbortController();
    setLoadingThread(true);
    setThreadError('');
    keepAtBottomRef.current = true;
    void customerApi.chatMessages(selectedId, { limit: 50 }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      setMessages(response.data);
      lastMessageIdRef.current = response.data.at(-1)?.id ?? null;
      setHasOlder(response.has_more);
      setBeforeId(response.next_before_id);
      const lastIncoming = response.data.filter((message) => !message.mine).at(-1);
      if (lastIncoming) void customerApi.markChatRead(selectedId, lastIncoming.id).then(() => { void loadConversationsRef.current?.(); announceChatRead(); }).catch(() => undefined);
    }).catch((error) => {
      if (!controller.signal.aborted) setThreadError(error instanceof Error ? error.message : "Messages could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoadingThread(false); });
    return () => controller.abort();
  }, [selectedId]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element && keepAtBottomRef.current) element.scrollTop = element.scrollHeight;
  }, [messages]);

  const reconcileThread = useCallback(async () => {
    const conversationId = selectedIdRef.current;
    if (conversationId === null || document.hidden || pollingRef.current) {
      if (pollingRef.current && conversationId !== null && !document.hidden) threadAgainRef.current = true;
      return;
    }
    pollingRef.current = true;
    const controller = new AbortController();
    activePollControllerRef.current = controller;
    try {
      const [detail, updates] = await Promise.all([
        customerApi.chatConversation(conversationId, controller.signal),
        customerApi.chatMessages(conversationId, { after_id: lastMessageIdRef.current ?? 0, limit: 100 }, controller.signal),
      ]);
      if (controller.signal.aborted || selectedIdRef.current !== conversationId) return;
      updateConversation(detail.data);
      if (updates.data.length) {
        const nearBottom = scrollRef.current ? scrollRef.current.scrollHeight - scrollRef.current.scrollTop - scrollRef.current.clientHeight < 120 : true;
        keepAtBottomRef.current = nearBottom;
        setMessages((current) => {
          const known = new Set(current.map((item) => item.id));
          return [...current, ...updates.data.filter((item) => !known.has(item.id))].sort((a, b) => a.id - b.id);
        });
        lastMessageIdRef.current = updates.data.at(-1)?.id ?? lastMessageIdRef.current;
        const lastIncoming = updates.data.filter((message) => !message.mine).at(-1);
        if (lastIncoming) { await customerApi.markChatRead(conversationId, lastIncoming.id); announceChatRead(); }
        void loadConversations();
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setThreadError(error instanceof Error ? error.message : "Chat is reconnecting.");
    } finally {
      pollingRef.current = false;
      if (activePollControllerRef.current === controller) activePollControllerRef.current = null;
      if (threadAgainRef.current) {
        threadAgainRef.current = false;
        if (mountedRef.current) void reconcileThreadRef.current?.();
      }
    }
  }, [loadConversations, updateConversation]);
  const reconcileThreadRef = useRef(reconcileThread);
  reconcileThreadRef.current = reconcileThread;

  useRealtimeRefresh(['chat', 'wallet'], () => {
    void loadConversations();
    void reconcileThread();
  });

  useEffect(() => {
    // Without realtime, the conversation list (unread badges, last message) re-checks every few seconds, whether or
    // not a conversation is open; the open thread has its own check below.
    if (realtimeConnected) return;
    const fallbackTimer = window.setInterval(() => { if (!document.hidden) void loadConversations(); }, LIVE_FALLBACK_POLL_MS);
    return () => window.clearInterval(fallbackTimer);
  }, [realtimeConnected, loadConversations]);

  useEffect(() => {
    if (selectedId === null) return;
    const onVisible = () => { if (!document.hidden) { void loadConversations(); void reconcileThread(); } };
    document.addEventListener('visibilitychange', onVisible);
    const fallbackTimer = realtimeConnected ? undefined : window.setInterval(() => { if (!document.hidden) void reconcileThread(); }, LIVE_FALLBACK_POLL_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      if (fallbackTimer !== undefined) window.clearInterval(fallbackTimer);
      activePollControllerRef.current?.abort();
      activePollControllerRef.current = null;
    };
  }, [selectedId, realtimeConnected, loadConversations, reconcileThread]);

  const chooseConversation = (conversation: ChatConversation) => {
    setSelectedId(conversation.id);
    setDraft('');
    setSendError('');
    setExtensionError('');
    setConfirmExtension(false);
    keepAtBottomRef.current = true;
    navigate(chatPath(conversation.participant));
  };

  const loadOlderMessages = async () => {
    if (!selectedId || !beforeId || loadingOlder) return;
    const element = scrollRef.current;
    const oldHeight = element?.scrollHeight ?? 0;
    setLoadingOlder(true);
    try {
      const older = await customerApi.chatMessages(selectedId, { before_id: beforeId, limit: 50 });
      keepAtBottomRef.current = false;
      setMessages((current) => [...older.data.filter((item) => !current.some((existing) => existing.id === item.id)), ...current].sort((a, b) => a.id - b.id));
      setHasOlder(older.has_more);
      setBeforeId(older.next_before_id);
      requestAnimationFrame(() => { if (element) element.scrollTop += element.scrollHeight - oldHeight; });
    } catch (error) {
      setThreadError(error instanceof Error ? error.message : "Older messages could not be loaded.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const loadMoreConversations = async () => {
    if (loadingMoreConversations || loadingList || listRequestRef.current) return;
    setLoadingMoreConversations(true);
    try {
      const nextPage = Math.floor(conversations.length / 20) + 1;
      await loadConversations(undefined, Math.min(conversationLastPage, nextPage));
    } finally {
      setLoadingMoreConversations(false);
    }
  };

  const submitMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !draft.trim() || sending || (selected.messaging.limit_reached && !selected.messaging.unlimited) || packStartBlocked(selected.messaging)) return;
    const body = draft.trim();
    if (!pendingSendRef.current || pendingSendRef.current.body !== body) pendingSendRef.current = { body, key: crypto.randomUUID() };
    setSending(true);
    setSendError('');
    try {
      const response = await customerApi.sendChatMessage(selected.id, body, pendingSendRef.current.key, selected.messaging.package?.coins);
      pendingSendRef.current = null;
      setMessages((current) => current.some((message) => message.id === response.data.id) ? current : [...current, response.data]);
      lastMessageIdRef.current = Math.max(lastMessageIdRef.current ?? 0, response.data.id);
      keepAtBottomRef.current = true;
      setDraft('');
      // A boy's send may have paid for a package: refresh his coin balance.
      if (!selected.messaging.unlimited) void useWalletStore.getState().refresh();
      // The message is saved at this point: a failed refresh is not a send error. The next realtime update or
      // poll brings the counter and list up to date.
      const [detail] = await Promise.all([customerApi.chatConversation(selected.id).catch(() => null), loadConversations()]);
      if (detail) updateConversation(detail.data);
    } catch (error) {
      const contactPolicyError = error instanceof ApiRequestError ? error.fieldErrors.body?.[0] : undefined;
      setSendError(contactPolicyError ?? (error instanceof Error ? error.message : "Message could not be sent. Retry when your connection is ready."));
      // 409: the allowance changed. 403: the chat was blocked meanwhile, so the composer should give way to the block bar.
      if (error instanceof ApiRequestError && (error.status === 409 || error.status === 403)) {
        const detail = await customerApi.chatConversation(selected.id).catch(() => null);
        if (detail) updateConversation(detail.data);
      }
    } finally {
      setSending(false);
    }
  };

  // Blocked everywhere: the chat is gone for both members, so leave it.
  const blockedEverywhere = () => {
    if (!selected) return;
    const { id, participant } = selected;
    setContactFor(null);
    setConversations((current) => current.filter((item) => item.id !== id));
    setSelectedId(null);
    setDraft('');
    showToast(blockedToast(participant.name, 'all'));
    navigate('/chats');
  };

  const unblockMessages = async () => {
    if (!selected || unblocking) return;
    setUnblocking(true);
    setSendError('');
    try {
      const response = await customerApi.unblockChatConversation(selected.id);
      if (response.data && response.blocked !== 'all') {
        updateConversation(response.data);
        showToast(unblockedToast(selected.participant.name, 'chat'));
      } else blockedEverywhere();
    } catch (error) {
      setSendError(error instanceof Error && error.message ? error.message : "Messages could not be unblocked. Try again.");
    } finally {
      setUnblocking(false);
    }
  };

  const purchaseExtension = async () => {
    if (!selected || !selected.messaging.extension || extensionBusy) return;
    setExtensionBusy(true);
    setExtensionError('');
    try {
      const response = await customerApi.purchaseChatExtension(selected.id, crypto.randomUUID(), selected.messaging.extension.coins);
      updateConversation(response.data);
      setConfirmExtension(false);
      void useWalletStore.getState().refresh();
      await loadConversations();
    } catch (error) {
      setExtensionError(error instanceof Error ? error.message : "The message package could not be purchased.");
      const detail = await customerApi.chatConversation(selected.id).catch(() => null);
      if (detail) updateConversation(detail.data);
      void useWalletStore.getState().refresh();
    } finally {
      setExtensionBusy(false);
    }
  };

  const filtered = conversations.filter((conversation) => filter === 'All' || conversation.unread_count > 0);
  const unreadTotal = conversations.reduce((sum, conversation) => sum + conversation.unread_count, 0);
  // Opening a conversation that is still loading renders the same thread with a placeholder member inside a skeleton scope.
  const wholeSkeleton = !selected && (loadingThread || (Boolean(routeParticipantId) && loadingList && !threadError));
  const view = selected ?? (wholeSkeleton ? skeletonConversation(viewerRole === 'girl' ? 'boy' : 'girl') : null);
  // Pack amounts use the live wallet balance when the store has one, not the conversation snapshot.
  const liveWalletBalance = walletBalance ?? view?.messaging.wallet_balance ?? 0;
  // A refreshed balance that no longer covers the pack closes its confirmation, so it never reopens by itself.
  const packCoins = view?.messaging.extension?.coins;
  useEffect(() => {
    if (packCoins !== undefined && liveWalletBalance < packCoins) setConfirmExtension(false);
  }, [liveWalletBalance, packCoins]);
  const skeletonBubbles = (loadingThread || wholeSkeleton) && !messages.length && view ? skeletonChatMessages(view.participant.id).map((message, index) => <ChatMessageItem key={message.id} message={message} participant={view.participant} day={index === 0 ? 'Today' : null} />) : null;
  const callPerson = view ? {
    id: view.participant.id,
    name: view.participant.name,
    age: view.participant.age ?? 0,
    ageKnown: view.participant.age != null,
    city: '', bio: '', work: '', interests: [], photo: view.participant.photo ?? '',
    role: view.participant.role, distance: '',
  } satisfies Person : null;
  let previousDay = '';

  return <section className="page nc-chats-page">
    <header className="nc-chats-heading"><div><span className="eyebrow">{"SAY HELLO"}</span><h1>{"Chats"}</h1><p>{"Continue your conversations and connect instantly."}</p></div></header>
    <div className={`nc-chat-workspace${selectedId !== null || wholeSkeleton ? ' has-selected-chat' : ''}`}>
      <aside className="nc-chat-sidebar">
        <div className="nc-chat-search"><Search size={19} /><input value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder={"Search conversations..."} aria-label={"Search conversations"} /></div>
        <div className="nc-chat-filters" role="group" aria-label={"Filter conversations"}><button type="button" className={filter === 'All' ? 'active' : ''} aria-pressed={filter === 'All'} onClick={() => setFilter('All')}>{"All"}</button><button type="button" className={filter === 'Unread' ? 'active' : ''} aria-pressed={filter === 'Unread'} onClick={() => setFilter('Unread')}>{"Unread"}{unreadTotal > 0 && <span>{unreadTotal}</span>}</button></div>
        <div className="nc-chat-list" aria-live="polite">
          {loadingList && !conversations.length && <SkeletonScope label="Loading conversations">{skeletonConversations(8, viewerRole === 'girl' ? 'boy' : 'girl').map((conversation) => <ChatListRow key={conversation.id} conversation={conversation} selected={false} onChoose={noop} />)}</SkeletonScope>}
          {listError && <div className="nc-chat-list-error" role="alert">{listError}<button type="button" onClick={() => void loadConversations()}>{"Try again"}</button></div>}
          {!loadingList && !listError && !filtered.length && <div className="nc-chat-empty-list">{query ? "No matching conversations." : filter === 'Unread' ? "You have no unread messages." : "Your conversations will appear here."}</div>}
          {filtered.map((conversation) => <ChatListRow key={conversation.id} conversation={conversation} selected={selectedId === conversation.id} onChoose={() => chooseConversation(conversation)} />)}
          {conversations.length > 0 && Math.ceil(conversations.length / 20) < conversationLastPage && <button type="button" className="nc-chat-load-older" disabled={loadingMoreConversations} onClick={() => void loadMoreConversations()}>{loadingMoreConversations ? "Loading…" : "Load more conversations"}</button>}
        </div>
      </aside>
      <section className="nc-chat-conversation">
        {view && callPerson ? <MaybeSkeleton skeleton={wholeSkeleton} label="Opening conversation"><>
          <header className="nc-chat-person">
            <button type="button" className="nc-chat-back" aria-label={"Back to conversations"} onClick={() => { setSelectedId(null); setDraft(''); navigate('/chats'); }}><ArrowLeft size={20} /></button>
            <button type="button" className="nc-chat-person-info" aria-label={`Contact info for ${view.participant.name}`} aria-haspopup="dialog" disabled={view.participant.deleted} onClick={() => setContactFor(view.id)}>
              <span className="nc-chat-avatar">{view.participant.photo && !view.participant.deleted ? <img src={view.participant.photo} alt="" /> : <b>{view.participant.name.slice(0, 1).toUpperCase()}</b>}</span>
              <span className="nc-chat-person-name"><strong>{view.participant.name}</strong><small>{"Private conversation"}</small></span>
            </button>
            <div className="nc-chat-person-actions">
              {viewerRole === 'boy' && view.participant.role === 'girl' && !view.participant.deleted && view.participant.video_call_enabled && <CallButton person={{ ...callPerson, coinsPerMinute: view.participant.video_coins_per_minute }} mode="video" chatAction />}
              {viewerRole === 'boy' && view.participant.role === 'girl' && !view.participant.deleted && view.participant.audio_call_enabled && <CallButton person={{ ...callPerson, coinsPerMinute: view.participant.audio_coins_per_minute }} mode="audio" chatAction />}
            </div>
          </header>
          {/* Girls message for free with no limit, so they get no allowance line at all. */}
          {!view.participant.deleted && !view.messaging.unlimited && !view.messaging.blocked && !view.messaging.chat_off && <div className="nc-chat-allowance" role="status" aria-live="polite">
            {view.messaging.remaining === 0 ? <span className="is-limit">{chatChargeState(view.messaging) === 'paused' ? "Coin spending is paused on your account." : chatChargeState(view.messaging) === 'recharge' ? "Not enough coins to send your next message." : view.messaging.extension && liveWalletBalance < view.messaging.extension.coins ? "Not enough coins to message this host." : "Messaging this host is unavailable right now."}</span> : view.messaging.remaining === 1 ? <span className="is-low">{"Last message remaining."}</span> : view.messaging.remaining !== null && view.messaging.remaining <= view.messaging.warning_threshold ? <span className="is-low">{t('chat.page.only_remaining', { count: view.messaging.remaining })}</span> : <span className="is-normal">{t('chat.page.remaining', { count: view.messaging.remaining ?? 0 })}</span>}
            {view.messaging.package && <span className="nc-chat-allowance-price">{` · ${view.messaging.package.coins} coins per ${view.messaging.package.messages} messages, charged when the last one is sent`}</span>}
          </div>}
          {!view.participant.deleted && (!view.messaging.limit_reached || packStartBlocked(view.messaging)) && chatChargeState(view.messaging) !== null && !view.messaging.blocked && !view.messaging.chat_off && <div className="nc-chat-limit-panel" data-testid="chat-charge-note">
            {chatChargeState(view.messaging) === 'paused' ? <><strong>{"Coin spending is paused"}</strong><p>{"Coin spending is paused on your account while a payment is reviewed, so a message pack cannot be completed right now. Please contact support."}</p></> : <>
              <strong>{"Add coins to keep chatting"}</strong>
              <p>{`You can send ${view.messaging.messages_until_charge ?? 0} more messages. Your pack is charged ${formatNumber(view.messaging.next_charge_coins ?? 0)} coins when its last message is sent, and you have ${formatNumber(liveWalletBalance)}.`}</p>
              {paymentsEnabled ? <Link to="/wallet" className="btn outline">{"Get More Coins"}</Link> : <button type="button" className="btn outline" disabled title={"Coin top-up is not configured in this application yet"}>{"Get More Coins"}</button>}
            </>}
          </div>}
          {!view.participant.deleted && view.messaging.limit_reached && !view.messaging.unlimited && !packStartBlocked(view.messaging) && !view.messaging.blocked && !view.messaging.chat_off && <div className="nc-chat-limit-panel">
            <strong>{"Continue your conversation"}</strong><p>{view.messaging.extension ? `Messages to this host cost ${view.messaging.extension.coins} coins for every ${view.messaging.extension.messages} messages, paid from your coin balance.` : chatChargeState(view.messaging) === 'paused' ? "Coin spending is paused on your account while a payment is reviewed, so a message pack cannot be completed right now. Please contact support." : chatChargeState(view.messaging) === 'recharge' ? `Your next message completes your pack and charges ${formatNumber(view.messaging.next_charge_coins ?? 0)} coins. You have ${formatNumber(liveWalletBalance)}. Add coins to send it.` : "You’ve used your available messages with this host."}</p>
            {view.messaging.extension && liveWalletBalance >= view.messaging.extension.coins ? <button type="button" className="btn primary" onClick={() => { setExtensionError(''); setConfirmExtension(true); void useWalletStore.getState().refresh(); }}>{t('chat.page.get_package', { messages: view.messaging.extension.messages, coins: view.messaging.extension.coins })}</button> : view.messaging.extension ? (paymentsEnabled ? <Link to="/wallet" className="btn outline">{"Get More Coins"}</Link> : <button type="button" className="btn outline" disabled title={"Coin top-up is not configured in this application yet"}>{"Get More Coins"}</button>) : chatChargeState(view.messaging) === 'recharge' ? (paymentsEnabled ? <Link to="/wallet" className="btn outline">{"Get More Coins"}</Link> : <button type="button" className="btn outline" disabled title={"Coin top-up is not configured in this application yet"}>{"Get More Coins"}</button>) : chatChargeState(view.messaging) === 'paused' ? null : <p>{"This host does not have an active message package available."}</p>}
            {view.messaging.extension && liveWalletBalance < view.messaging.extension.coins && <small>{paymentsEnabled ? t('chat.page.need_more_coins', { coins: formatNumber(view.messaging.extension.coins - liveWalletBalance) }) : "Top-ups are not configured here. No coins were charged."}</small>}
            {extensionError && <small role="alert">{extensionError}</small>}
          </div>}
          {confirmExtension && !view.participant.deleted && view.messaging.extension && liveWalletBalance >= view.messaging.extension.coins && !view.messaging.blocked && !view.messaging.chat_off && <div className="nc-chat-extension-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-chat-extension-title">
            <div><h2 id="nc-chat-extension-title">{"Confirm message package"}</h2><p>{t('chat.page.confirm_line', { messages: view.messaging.extension.messages, name: view.participant.name, coins: formatNumber(view.messaging.extension.coins) })}</p><small>{t('chat.page.balance_after', { coins: formatNumber(liveWalletBalance - view.messaging.extension.coins) })}</small></div>
            {extensionError && <p role="alert">{extensionError}</p>}
            <div><button type="button" className="btn outline" disabled={extensionBusy} onClick={() => setConfirmExtension(false)}>{"Cancel"}</button><button type="button" className="btn primary" disabled={extensionBusy} onClick={() => void purchaseExtension()}>{extensionBusy ? "Processing…" : "Confirm purchase"}</button></div>
          </div>}
          <div className="nc-chat-messages" ref={scrollRef} onScroll={(event) => { const element = event.currentTarget; keepAtBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100; }}>
            {hasOlder && <button type="button" className="nc-chat-load-older" disabled={loadingOlder} onClick={() => void loadOlderMessages()}>{loadingOlder ? "Loading…" : "Load older messages"}</button>}
            {skeletonBubbles && (wholeSkeleton ? skeletonBubbles : <SkeletonScope label="Loading messages">{skeletonBubbles}</SkeletonScope>)}
            {threadError && <div className="nc-chat-thread-error" role="alert">{threadError}<button type="button" onClick={() => void customerApi.chatMessages(view.id, { limit: 50 }).then((page) => { setMessages(page.data); setHasOlder(page.has_more); setBeforeId(page.next_before_id); setThreadError(''); }).catch(() => undefined)}>{"Retry"}</button></div>}
            {!loadingThread && !messages.length && !threadError && <div className="nc-chat-empty">{t('chat.page.say_hello', { name: view.participant.name })}</div>}
            {messages.map((message) => {
              const day = formatDate(message.created_at, 'dateLong');
              const showDay = day !== previousDay;
              previousDay = day;
              return <ChatMessageItem key={message.id} message={message} participant={view.participant} day={showDay ? day : null} />;
            })}
            <div aria-hidden="true" />
          </div>
          {sendError && <p className="nc-chat-send-error" role="alert">{sendError}</p>}
          {!sendError && <p className="nc-chat-safety-note"><ShieldCheck size={13} aria-hidden="true" /><span>{"For your safety, don't share phone numbers, email addresses, social handles or links."}</span></p>}
          {view.participant.deleted ? <div className="nc-chat-blocked-bar" role="status"><span>{"This member deleted their account. You can read past messages, but you can't send new ones."}</span></div> : view.messaging.blocked === 'by_me' ? <div className="nc-chat-blocked-bar" role="status">
            <span>{`You blocked messages from ${view.participant.name}.`}</span>
            <button type="button" className="btn outline" disabled={unblocking} onClick={() => void unblockMessages()}>{unblocking ? "Unblocking…" : "Unblock"}</button>
          </div> : view.messaging.blocked === 'by_them' ? <div className="nc-chat-blocked-bar" role="status"><span>{"You can't send messages in this chat."}</span></div> : view.messaging.chat_off === 'by_them' ? <div className="nc-chat-blocked-bar" role="status"><span>{"Chat is turned off. You can read past messages."}</span></div> : view.messaging.chat_off === 'by_me' ? <div className="nc-chat-blocked-bar" role="status"><span>{"You turned chat off. Turn it on in Settings to send messages."}</span><Link to="/settings" className="btn outline">{"Open Settings"}</Link></div> : <form noValidate className="nc-chat-compose" onSubmit={(event) => void submitMessage(event)}>
            <input value={draft} onChange={(event) => setDraft(event.currentTarget.value)} maxLength={2000} placeholder={packStartBlocked(view.messaging) ? "Coin spending is paused" : view.messaging.limit_reached && !view.messaging.unlimited ? (chatChargeState(view.messaging) === 'recharge' || (view.messaging.extension && liveWalletBalance < view.messaging.extension.coins) ? "Not enough coins" : "Messaging unavailable") : "Type a message..."} aria-label={"Type a message"} disabled={sending || (view.messaging.limit_reached && !view.messaging.unlimited) || packStartBlocked(view.messaging)} />
            <button type="submit" aria-label={"Send message"} disabled={!draft.trim() || sending || (view.messaging.limit_reached && !view.messaging.unlimited) || packStartBlocked(view.messaging)}>{sending ? <Clock3 size={20} /> : <Send size={20} />}</button>
          </form>}
          {contactFor === view.id && !view.participant.deleted && <ChatContactPanel conversation={view} messages={messages} onClose={() => setContactFor(null)} onUpdated={updateConversation} onBlockedEverywhere={blockedEverywhere} />}
        </></MaybeSkeleton> : threadError ? <div className="nc-chat-welcome" role="alert"><span className="nc-chat-welcome-icon"><MessageCircle size={31} /></span><h2>{"Chat unavailable"}</h2><p>{threadError}</p><Link to={isGirl ? '/home' : '/explore'} className="btn outline">{isGirl ? "Back to Home" : "Back to Explore"}</Link></div> : <div className="nc-chat-welcome"><span className="nc-chat-welcome-icon"><MessageCircle size={31} /></span><span className="eyebrow">{"A LITTLE HELLO GOES A LONG WAY"}</span><h2>{"Your next conversation starts with a connection."}</h2><p>{isGirl ? "See who liked you or showed interest, and start a conversation when you’re ready." : "Explore people, find someone you’d like to know, and start a conversation when you’re ready."}</p>{isGirl ? <Link to="/likes" className="btn primary"><Heart size={16} /> {"See who liked you"}</Link> : <Link to="/explore" className="btn primary"><Search size={16} /> {"Explore people"}</Link>}<small className="nc-chat-welcome-note">{"Your messages are private to this conversation."}</small></div>}
      </section>
    </div>
  </section>;
}

/** What the member is told after blocking or unblocking, by how far the block goes. */
function blockedToast(name: string, scope: BlockScope): ActionToast {
  return scope === 'chat'
    ? { type: 'success', title: `You blocked messages from ${name}`, message: "They can't message you, and you can't message them." }
    : { type: 'success', title: `${name} is blocked on LUVZY`, message: "They can't see your profile or contact you. Unblock anytime in Settings \u203a Blocked profiles." };
}
function unblockedToast(name: string, scope: BlockScope): ActionToast {
  return scope === 'chat'
    ? { type: 'success', title: `You unblocked messages from ${name}`, message: "You can message each other again." }
    : { type: 'success', title: `${name} is unblocked`, message: "You can see each other on LUVZY again." };
}

/** Asks how far to block a member. Nothing is chosen up front, so a block is always a deliberate pick. `onConfirm` throws to show an error here. */
function BlockChoiceDialog({ name, onConfirm, onClose }: { name: string; onConfirm: (scope: BlockScope) => Promise<void>; onClose: () => void }) {
  const [scope, setScope] = useState<BlockScope | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  useDialogAccessibility(true, onClose);
  const confirm = async () => {
    if (!scope || busy) return;
    setBusy(true);
    setFailure('');
    try {
      await onConfirm(scope);
    } catch (cause) {
      setFailure(cause instanceof Error && cause.message ? cause.message : "This member could not be blocked. Try again.");
      setBusy(false);
    }
  };
  const options: Array<{ value: BlockScope; icon: React.ReactElement; title: string; text: string }> = [
    { value: 'chat', icon: <MessageCircleOff size={24} />, title: "Block messages only", text: `${name} can't send you messages and you can't message them. You can still see each other's profiles.` },
    { value: 'all', icon: <ShieldOff size={24} />, title: "Block on LUVZY", text: `Like Facebook: ${name} can't see your profile, stories or activity, and can't message, call or find you on LUVZY. You won't see theirs either.` },
  ];
  return <ModalPortal onClick={onClose}><section className="dialog-card nc-chat-dialog nc-block-dialog" role="dialog" aria-modal="true" aria-labelledby="nc-block-title" onClick={(event) => event.stopPropagation()}>
    <h2 id="nc-block-title">{`Block ${name}`}</h2>
    <fieldset className="nc-block-options"><legend className="nc-chat-sr">{"How far to block"}</legend>
      {options.map((option) => <label key={option.value} className={`nc-block-card${scope === option.value ? ' is-selected' : ''}`}>
        <input type="radio" name="block-scope" checked={scope === option.value} onChange={() => setScope(option.value)} />
        <span className="nc-block-card-icon" aria-hidden="true">{option.icon}</span>
        <span className="nc-block-card-copy"><strong>{option.title}</strong><small>{option.text}</small></span>
      </label>)}
    </fieldset>
    {failure && <p className="form-error" role="alert">{failure}</p>}
    <div className="nc-chat-dialog-actions"><button type="button" className="btn outline" disabled={busy} onClick={onClose}>{"Cancel"}</button><button type="button" className="btn primary nc-chat-danger" disabled={!scope || busy} onClick={() => void confirm()}>{busy ? "Blocking…" : scope === 'chat' ? "Block messages" : scope === 'all' ? "Block on LUVZY" : "Block"}</button></div>
  </section></ModalPortal>;
}

/** "Online", or "last seen today at 5:39 am" / "last seen yesterday at …" / "last seen 12 Nov at …" (with the year for an earlier year); empty when unknown. */
function chatPresenceText(participant: { online?: boolean; last_seen_at?: string | null }): string {
  if (participant.online) return "Online";
  const date = participant.last_seen_at ? new Date(participant.last_seen_at) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const time = formatDate(date, 'time');
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return `last seen today at ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `last seen yesterday at ${time}`;
  return `last seen ${formatDate(date, date.getFullYear() === new Date().getFullYear() ? 'monthDay' : 'date')} at ${time}`;
}

/** True on phones, where Contact info is a full-screen layer on the page (not a panel inside the chat). */
function usePhoneLayout(): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const query = window.matchMedia('(max-width: 680px)');
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 680px)').matches,
    () => false,
  );
}

const MAX_REPORT_MESSAGES = 20;

/** WhatsApp-style "Contact info": presence, profile link, report and block. Slides over the thread (full screen on phones). */
function ChatContactPanel({ conversation, messages, onClose, onUpdated, onBlockedEverywhere }: {
  conversation: ChatConversation; messages: ChatMessageRecord[]; onClose: () => void;
  onUpdated: (conversation: ChatConversation) => void; onBlockedEverywhere: () => void;
}) {
  const { participant } = conversation;
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [actionError, setActionError] = useState('');
  // Escape belongs to the dialog opened over the panel, not to the panel under it.
  const subOpenRef = useRef(false);
  subOpenRef.current = reportOpen || blockOpen;
  useDialogAccessibility(true, () => { if (!subOpenRef.current) onClose(); });
  const messagesBlocked = conversation.messaging.block_scope === 'chat';
  const presence = chatPresenceText(participant);
  const phone = usePhoneLayout();
  const unblock = async () => {
    if (unblocking) return;
    setUnblocking(true);
    setActionError('');
    try {
      const response = await customerApi.unblockChatConversation(conversation.id);
      if (response.data && response.blocked !== 'all') {
        onUpdated(response.data);
        showToast(unblockedToast(participant.name, 'chat'));
      } else onBlockedEverywhere();
    } catch (cause) {
      setActionError(cause instanceof Error && cause.message ? cause.message : "Messages could not be unblocked. Try again.");
    } finally {
      setUnblocking(false);
    }
  };
  const panel = <section className="nc-chat-info" role="dialog" aria-modal="true" aria-labelledby="nc-chat-info-title" tabIndex={-1}>
    <header className="nc-chat-info-head">
      <button type="button" className="nc-chat-info-close" aria-label={"Close contact info"} onClick={onClose}><X size={20} /></button>
      <h2 id="nc-chat-info-title">{"Contact info"}</h2>
    </header>
    <div className="nc-chat-info-body">
      <div className="nc-chat-info-summary">
        <div className="nc-chat-info-photo">{participant.photo ? <img src={participant.photo} alt="" /> : <b aria-hidden="true">{participant.name.slice(0, 1).toUpperCase()}</b>}</div>
        <div className="nc-chat-info-main">
          <h3 className="nc-chat-info-name">{participant.name}{participant.age == null ? '' : `, ${participant.age}`}</h3>
          {presence && <p className={`nc-chat-info-presence${participant.online ? ' is-online' : ''}`}>{participant.online && <i aria-hidden="true" />}{presence}</p>}
          <div className="nc-chat-info-actions">
            <Link className="nc-chat-info-action" to={memberPath(participant)}><UserRound size={20} /><span>{"View profile"}</span></Link>
            <button type="button" className="nc-chat-info-action is-danger" aria-label={`Report ${participant.name}`} onClick={() => setReportOpen(true)}><ShieldAlert size={20} /><span>{"Report"}</span></button>
            {messagesBlocked
              ? <button type="button" className="nc-chat-info-action is-danger" aria-label={`Unblock messages from ${participant.name}`} disabled={unblocking} onClick={() => void unblock()}><Ban size={20} /><span>{"Unblock messages"}</span></button>
              : <button type="button" className="nc-chat-info-action is-danger" aria-label={`Block ${participant.name}`} onClick={() => setBlockOpen(true)}><Ban size={20} /><span>{"Block"}</span></button>}
          </div>
          {actionError && <p className="form-error" role="alert">{actionError}</p>}
        </div>
      </div>
    </div>
  </section>;
  return <>
    {phone ? createPortal(panel, document.body) : panel}
    {reportOpen && <ChatReportDialog conversation={conversation} messages={messages} onClose={() => setReportOpen(false)} onUpdated={onUpdated} onBlockedEverywhere={onBlockedEverywhere} />}
    {blockOpen && <ChatBlockDialog conversation={conversation} onClose={() => setBlockOpen(false)} onUpdated={onUpdated} onBlockedEverywhere={onBlockedEverywhere} />}
  </>;
}

function ChatBlockDialog({ conversation, onClose, onUpdated, onBlockedEverywhere }: {
  conversation: ChatConversation; onClose: () => void; onUpdated: (conversation: ChatConversation) => void; onBlockedEverywhere: () => void;
}) {
  const name = conversation.participant.name;
  const confirm = async (scope: BlockScope) => {
    const response = await customerApi.blockChatConversation(conversation.id, scope);
    if (scope === 'all' || response.blocked === 'all') { onBlockedEverywhere(); return; }
    onUpdated(response.data ?? (await customerApi.chatConversation(conversation.id)).data);
    showToast(blockedToast(name, 'chat'));
    onClose();
  };
  return <BlockChoiceDialog name={name} onConfirm={confirm} onClose={onClose} />;
}

function ChatReportDialog({ conversation, messages, onClose, onUpdated, onBlockedEverywhere }: {
  conversation: ChatConversation; messages: ChatMessageRecord[]; onClose: () => void; onUpdated: (conversation: ChatConversation) => void; onBlockedEverywhere: () => void;
}) {
  const t = englishText;
  const member = conversation.participant;
  const [category, setCategory] = useState<SafetyReportCategory | ''>('');
  const [details, setDetails] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [blockScope, setBlockScope] = useState<'chat' | 'all'>('chat');
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [failure, setFailure] = useState('');
  useDialogAccessibility(true, onClose);
  // Only what the other member sent can be reported: newest first, the latest 50.
  const candidates = messages.filter((message) => !message.mine).sort((a, b) => b.id - a.id).slice(0, 50);
  const limitReached = selectedIds.length >= MAX_REPORT_MESSAGES;
  const toggle = (id: number) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length >= MAX_REPORT_MESSAGES ? current : [...current, id]);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!category || sending) return;
    setSending(true);
    setErrors({});
    setFailure('');
    try {
      const result = await customerApi.reportMember({
        user_id: member.id, category, ...(details.trim() ? { details: details.trim() } : {}),
        ...(selectedIds.length ? { conversation_id: conversation.id, message_ids: selectedIds } : {}),
        ...(alsoBlock ? { block: true, block_scope: blockScope } : {}),
      });
      showToast(result.duplicate
        ? { type: 'success', title: "Already reported", message: t('safety.report.toast_duplicate_message', { name: member.name }) }
        : { type: 'success', title: "Report sent.", message: "Our team will review it." });
      if (alsoBlock && blockScope === 'all') { onBlockedEverywhere(); return; }
      if (alsoBlock) {
        const detail = await customerApi.chatConversation(conversation.id).catch(() => null);
        if (detail) onUpdated(detail.data);
      }
      onClose();
    } catch (cause) {
      if (cause instanceof ApiRequestError && Object.keys(cause.fieldErrors).length) setErrors(cause.fieldErrors);
      else setFailure(cause instanceof Error && cause.message ? cause.message : "The report could not be sent. Try again.");
      setSending(false);
    }
  };
  const fieldError = errors.category?.[0] ?? errors.user_id?.[0] ?? errors.details?.[0] ?? errors.message_ids?.[0] ?? errors.conversation_id?.[0];
  return <ModalPortal onClick={onClose}><section className="dialog-card nc-chat-dialog nc-chat-report" role="dialog" aria-modal="true" aria-labelledby="nc-chat-report-title" onClick={(event) => event.stopPropagation()}>
    <button type="button" className="modal-close" aria-label={"Close report"} onClick={onClose}><X /></button>
    <h2 id="nc-chat-report-title">{`Report ${member.name}`}</h2>
    <p>{"Reports are sent to our moderation team for review."}</p>
    <form noValidate className="nc-chat-report-form" onSubmit={(event) => void submit(event)}>
      <div className="nc-chat-report-body">
      <fieldset className="nc-chat-choices nc-chat-report-reasons"><legend>{"Reason"}</legend>
        {reportCategories.map(([value, label]) => <label key={value} className={`nc-chat-choice${category === value ? ' is-selected' : ''}`}><input type="radio" name="report-reason" value={value} checked={category === value} onChange={() => setCategory(value)} /><span><strong>{label}</strong></span></label>)}
        <p className="nc-chat-report-count">{"Child safety"}</p>
        {childSafetyCategories.map(([value, label]) => <label key={value} className={`nc-chat-choice${category === value ? ' is-selected' : ''}`}><input type="radio" name="report-reason" value={value} checked={category === value} onChange={() => setCategory(value)} /><span><strong>{label}</strong></span></label>)}
      </fieldset>
      <label className="nc-chat-field"><span>{"Additional details (optional)"}</span><textarea name="details" maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} placeholder={"Add optional details"} /></label>
      <fieldset className="nc-chat-choices"><legend>{"Select messages to include (optional)"}</legend>
        <p className="nc-chat-report-count" aria-live="polite">{`${selectedIds.length} selected`}{limitReached ? ` (maximum ${MAX_REPORT_MESSAGES})` : ''}</p>
        {candidates.length === 0 ? <p className="nc-chat-report-empty">{`No messages from ${member.name} in this chat yet.`}</p> : <ul className="nc-chat-report-messages">
          {candidates.map((message) => {
            const checked = selectedIds.includes(message.id);
            return <li key={message.id}><label className={`nc-chat-report-message${checked ? ' is-selected' : ''}`}><input type="checkbox" checked={checked} disabled={!checked && limitReached} onChange={() => toggle(message.id)} /><span><span className="nc-chat-report-text">{message.body}</span><time>{`${formatDate(message.created_at, 'monthDay')}, ${formatDate(message.created_at, 'time')}`}</time></span></label></li>;
          })}
        </ul>}
      </fieldset>
      <label className="nc-chat-also-block"><input type="checkbox" checked={alsoBlock} onChange={(event) => setAlsoBlock(event.target.checked)} /><span>{`Also block ${member.name}`}</span></label>
      {alsoBlock && <fieldset className="nc-chat-choices"><legend className="nc-chat-sr">{"Block options"}</legend>
        <label className={`nc-chat-choice${blockScope === 'chat' ? ' is-selected' : ''}`}><input type="radio" name="report-block-scope" checked={blockScope === 'chat'} onChange={() => setBlockScope('chat')} /><span><strong>{"Messages only"}</strong></span></label>
        <label className={`nc-chat-choice${blockScope === 'all' ? ' is-selected' : ''}`}><input type="radio" name="report-block-scope" checked={blockScope === 'all'} onChange={() => setBlockScope('all')} /><span><strong>{"Everywhere"}</strong></span></label>
      </fieldset>}
      </div>
      <div className="nc-chat-report-footer">
        {(fieldError || failure) && <p className="form-error" role="alert">{failure || fieldError}</p>}
        <button type="button" className="btn outline" disabled={sending} onClick={onClose}>{"Cancel"}</button>
        <button className="btn primary" type="submit" disabled={!category || sending}>{sending ? "Sending…" : "Submit report"}</button>
      </div>
    </form>
  </section></ModalPortal>;
}

function chatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (date.toDateString() === new Date().toDateString()) return formatDate(date, 'time');
  return formatDate(date, 'monthDay');
}

function formatCallTimestamp(value: string, t: TranslateFn = englishText) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const time = formatDate(date, 'time');
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return t('calls.page.today_at', { time });
  if (date.toDateString() === yesterday.toDateString()) return t('calls.page.yesterday_at', { time });
  return t('calls.page.date_at', { date: formatDate(date, 'monthDay'), time });
}

function formatTalkTime(seconds: number, t: TranslateFn = englishText) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours ? t('calls.page.talk_hours', { hours, minutes: remainingMinutes }) : t('calls.page.talk_minutes', { minutes });
}

function callStatusView(call: CallPayload): { tone: 'completed' | 'missed'; label: string } {
  switch (call.status) {
    case 'missed': return { tone: 'missed', label: "Missed" };
    case 'rejected': return { tone: 'missed', label: "Declined" };
    case 'cancelled': return { tone: 'missed', label: "Cancelled" };
    case 'failed': return { tone: 'missed', label: "Failed" };
    case 'ringing': return { tone: 'completed', label: "Ringing" };
    case 'ongoing': return { tone: 'completed', label: "In progress" };
    default: return { tone: 'completed', label: "Completed" };
  }
}

function callCostText(call: CallPayload, t: TranslateFn = englishText) {
  return call.direction === 'incoming' && call.earnings ? t('calls.page.cost_earned', { amount: call.earnings.amount }) : t('calls.page.cost_coins', { coins: call.coins_charged });
}

const CALL_END_REASON_KEYS: Partial<Record<NonNullable<CallPayload['end_reason']>, MessageKey>> = {
  insufficient_balance: 'calls.page.end_insufficient_balance',
  connection_lost: 'calls.page.end_connection_lost',
  timeout: 'calls.page.end_timeout',
  rejected: 'calls.page.end_rejected',
  cancelled: 'calls.page.end_cancelled',
  blocked: 'calls.page.end_blocked',
  ineligible: 'calls.page.end_ineligible',
  admin_ended: 'calls.page.end_admin_ended',
};
/** The sentence for why a call ended, or undefined for a reason without one. */
function callEndReasonText(reason: CallPayload['end_reason'], t: TranslateFn = englishText): string | undefined {
  const key = reason ? CALL_END_REASON_KEYS[reason] : undefined;
  return key ? t(key) : undefined;
}

function CallsPage() {
  const t = englishText;
  const { profile } = useDemoStore();
  const [calls, setCalls] = useState<CallPayload[]>([]);
  const [pageInfo, setPageInfo] = useState({ current: 0, last: 1 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const [period, setPeriod] = useState<'7' | '30' | 'all'>('7');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CallPayload | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  const removing = useRef(new Set<number>());
  /** Removes a finished call from this member's history only; the row comes back if the server refuses. */
  const removeCall = useCallback(async (call: CallPayload) => {
    if (removing.current.has(call.id)) return;
    removing.current.add(call.id);
    setCalls((current) => current.filter((item) => item.id !== call.id));
    setError('');
    try {
      await customerApi.deleteCall(call.id);
    } catch (cause) {
      setCalls((current) => current.some((item) => item.id === call.id) ? current : [...current, call].sort((a, b) => b.id - a.id));
      setError(cause instanceof Error && cause.message ? cause.message : "This call could not be removed. Try again.");
    } finally {
      removing.current.delete(call.id);
    }
  }, []);
  const loadPage = useCallback(async (pageNumber: number, signal?: AbortSignal) => {
    try {
      const response = await customerApi.calls(pageNumber, 20, signal);
      if (signal?.aborted) return;
      setCalls((current) => pageNumber === 1 ? response.data : [...current, ...response.data.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setPageInfo({ current: response.meta.current_page, last: response.meta.last_page });
      setError('');
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error && cause.message ? cause.message : "Call history could not be loaded.");
    }
  }, []);
  /** Clears this member's finished calls up to the newest one loaded; the dialog closes only when the server accepted it. */
  const clearHistory = async () => {
    if (clearing || !calls.length) return;
    setClearing(true);
    setClearError('');
    try {
      await customerApi.clearCallHistory(Math.max(...calls.map((call) => call.id)));
      setClearOpen(false);
      await loadPage(1);
    } catch (cause) {
      setClearError(cause instanceof Error && cause.message ? cause.message : "Call history could not be cleared. Try again.");
    } finally {
      setClearing(false);
    }
  };
  useRealtimeRefresh(['calls'], () => { void loadPage(1); });
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void loadPage(1, controller.signal).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loadPage]);
  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    await loadPage(pageInfo.current + 1);
    setLoadingMore(false);
  };
  const now = Date.now();
  const rangeStart = period === 'all' ? 0 : now - Number(period) * 24 * 60 * 60 * 1000;
  // While loading, this same page renders placeholder calls inside a skeleton scope.
  const skeleton = loading && !calls.length && !error;
  const periodCalls = (skeleton ? skeletonCalls(5, profile.role === 'girl' ? 'boy' : 'girl') : calls).filter((call) => new Date(call.created_at).getTime() >= rangeStart);
  const missedCount = periodCalls.filter((call) => call.status === 'missed').length;
  const videoCalls = periodCalls.filter((call) => call.type === 'video').length;
  const audioCalls = periodCalls.filter((call) => call.type === 'audio').length;
  const connectedCalls = periodCalls.filter((call) => call.status === 'ended' && call.duration_seconds > 0);
  const talkSeconds = connectedCalls.reduce((total, call) => total + call.duration_seconds, 0);
  const averageSeconds = connectedCalls.length ? Math.round(talkSeconds / connectedCalls.length) : 0;
  const visibleCalls = [...periodCalls]
    .filter((call) => filter !== 'missed' || call.status === 'missed')
    .filter((call) => call.peer.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => sort === 'newest' ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at));

  const page = <section className="page nc-calls-page">
    <header className="nc-call-activity-hero">
      <div className="nc-call-activity-copy"><span className="nc-call-activity-eyebrow">{"CALL ACTIVITY"}</span><h1>{"Calls"}</h1><p>{"Your call history, missed calls, and call activity in one place."}</p></div>
      <div className="nc-call-hero-art" aria-hidden="true"><span className="nc-call-art-heart nc-call-art-heart-one"><Heart size={23} fill="currentColor" /></span><span className="nc-call-art-video"><Video size={58} strokeWidth={1.6} /></span><span className="nc-call-art-phone"><Phone size={27} /></span><span className="nc-call-art-heart nc-call-art-heart-two"><Heart size={18} fill="currentColor" /></span></div>
    </header>

    <section className="nc-call-overview" aria-labelledby="nc-call-overview-title">
      <div className="nc-call-overview-lead"><h2 id="nc-call-overview-title">{"Call Overview"}</h2><label className="nc-call-period-select"><CalendarDays size={15} /><select value={period} onChange={(event) => setPeriod(event.target.value as '7' | '30' | 'all')} aria-label={"Call history date range"}><option value="7">{"Last 7 Days"}</option><option value="30">{"Last 30 Days"}</option><option value="all">{"All Time"}</option></select><ChevronDown size={15} /></label></div>
      <div className="nc-call-stat-grid">
        <article className="nc-call-stat nc-call-stat-video"><span className="nc-call-stat-icon"><Video size={24} /></span><div><strong>{videoCalls}</strong><span>{"Video Calls"}</span></div></article>
        <article className="nc-call-stat nc-call-stat-audio"><span className="nc-call-stat-icon"><Phone size={23} /></span><div><strong>{audioCalls}</strong><span>{"Audio Calls"}</span></div></article>
        <article className="nc-call-stat nc-call-stat-time"><span className="nc-call-stat-icon"><Clock3 size={24} /></span><div><strong>{formatTalkTime(talkSeconds, t)}</strong><span>{"Total Talk Time"}</span></div></article>
        <article className="nc-call-stat nc-call-stat-rating"><span className="nc-call-stat-icon"><Star size={24} /></span><div><strong>{connectedCalls.length ? formatTalkTime(averageSeconds, t) : '—'}</strong><span>{"Avg. Call Length"}</span></div></article>
      </div>
    </section>

    <div className="nc-call-activity-toolbar">
      <div className="nc-call-activity-tabs" role="group" aria-label={"Filter call activity"}>
        <button type="button" className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}><Layers3 size={18} />{"All Activity"} <span>({periodCalls.length})</span></button>
        <button type="button" className={filter === 'missed' ? 'active' : ''} aria-pressed={filter === 'missed'} onClick={() => setFilter('missed')}><Phone size={17} />{"Missed Calls"} <span>({missedCount})</span></button>
      </div>
      <div className="nc-call-activity-tools"><label className="nc-call-search"><Search size={19} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={"Search by name..."} aria-label={"Search calls by name"} /></label><label className="nc-call-sort"><ArrowUpDown size={17} /><select value={sort} onChange={(event) => setSort(event.target.value as 'newest' | 'oldest')} aria-label={"Sort call history"}><option value="newest">{"Newest First"}</option><option value="oldest">{"Oldest First"}</option></select><ChevronDown size={16} /></label>{calls.length > 0 && !skeleton && <button type="button" className="btn outline nc-call-clear" onClick={() => { setClearError(''); setClearOpen(true); }}><Trash2 size={16} aria-hidden="true" /> {"Clear history"}</button>}</div>
    </div>

    {error && !calls.length ? <div className="nc-call-activity-empty" role="alert"><span><Phone size={25} /></span><strong>{"Call history unavailable"}</strong><p>{error}</p><button type="button" className="btn outline" onClick={() => { setLoading(true); void loadPage(1).finally(() => setLoading(false)); }}>{"Try again"}</button></div>
      : visibleCalls.length ? <div className="nc-call-activity-list" aria-label={"Call history"}>{visibleCalls.map((call) => {
      const personName = call.peer.name;
      const personPhoto = call.peer.photo ?? fallbackProfilePhoto(personName, call.peer.role);
      const mode = call.type;
      const ModeIcon = mode === 'video' ? Video : Phone;
      const status = callStatusView(call);
      // A call that never connected and cost nothing shows why it ended instead of "0 min · 0 coins".
      const unansweredReason = !call.answered_at && call.duration_seconds === 0 && !call.coins_charged && !call.earnings ? callEndReasonText(call.end_reason, t) : undefined;
      return <article ref={reveal} className="nc-call-activity-row" key={call.id}>
        <button type="button" className="nc-call-activity-person" onClick={() => setSelected(call)} aria-label={t(mode === 'video' ? 'calls.page.view_video' : 'calls.page.view_audio', { name: personName })}><span className="nc-call-activity-avatar"><img src={personPhoto} alt="" /><i aria-hidden="true" /></span><span className="nc-call-activity-person-copy"><strong>{personName}</strong><time>{formatCallTimestamp(call.created_at, t)}</time></span></button>
        <span className="nc-call-activity-divider" aria-hidden="true" />
        <div className="nc-call-activity-type"><ModeIcon size={25} /><div><strong>{mode === 'video' ? "Video Call" : "Audio Call"}</strong><span>{unansweredReason ?? <>{t('calls.page.duration_min', { minutes: Math.floor(call.duration_seconds / 60) })} <i>·</i> {callCostText(call, t)}</>}</span></div></div>
        <span className={`nc-call-activity-status ${status.tone}`}><i aria-hidden="true" />{status.label}</span>
        <div className="nc-call-activity-actions"><Link className="nc-call-chat-action" to={chatPath(call.peer)} aria-label={t('chat.action.chat_with', { name: personName })} title={t('chat.action.chat_with', { name: personName })}><MessageCircle size={20} /></Link>{profile.role === 'boy' && !['ringing', 'ongoing'].includes(call.status) && call.peer.call_options?.[mode] === true && <span className="nc-call-retry"><CallButton person={{ ...peerPerson(call), photo: personPhoto, coinsPerMinute: undefined, rateUnknown: true }} mode={mode} label={"Call Again"} /></span>}<button type="button" className="nc-call-delete-action" aria-label={t('calls.page.delete_aria', { name: personName })} onClick={() => void removeCall(call)}><Trash2 size={19} /></button></div>
      </article>;
    })}</div> : <div className="nc-call-activity-empty"><span><Phone size={25} /></span><strong>{filter === 'missed' ? "No missed calls here" : "No calls found"}</strong><p>{query ? "Try another name or clear your search." : "Your call activity for this time period will appear here."}</p></div>}
    {error && calls.length > 0 && <p className="form-error" role="alert">{error}</p>}
    {pageInfo.current < pageInfo.last && <button type="button" className="btn outline" style={{ display: 'flex', margin: '14px auto 0' }} disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more calls"}</button>}
    {profile.role !== 'girl' && <p className="nc-call-activity-note">{"Call history · Coins are charged per started minute."}</p>}
    {selected && <ModalPortal onClick={() => setSelected(null)}><section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="call-detail-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" aria-label={"Close call details"} onClick={() => setSelected(null)}><X /></button><h2 id="call-detail-title">{t(selected.type === 'video' ? 'calls.page.detail_title_video' : 'calls.page.detail_title_audio', { name: selected.peer.name })}</h2><p>{selected.status === 'ended' ? t('calls.page.detail_duration', { minutes: Math.floor(selected.duration_seconds / 60), seconds: selected.duration_seconds % 60, cost: callCostText(selected, t) }) : t('calls.page.detail_status', { status: callStatusView(selected).label, direction: selected.direction === 'incoming' ? "Incoming" : "Outgoing" })}</p><p className="call-disclaimer">{callEndReasonText(selected.end_reason, t) ?? t(selected.direction === 'incoming' ? 'calls.page.detail_note_incoming' : 'calls.page.detail_note_outgoing', { time: formatCallTimestamp(selected.created_at, t) })}</p><button className="btn outline" onClick={() => { void removeCall(selected); setSelected(null); }}>{"Remove from history"}</button></section></ModalPortal>}
    {clearOpen && <ClearCallHistoryDialog clearing={clearing} error={clearError} onConfirm={() => void clearHistory()} onCancel={() => { if (!clearing) setClearOpen(false); }} />}
  </section>;
  return skeleton ? <SkeletonScope label="Loading calls">{page}</SkeletonScope> : page;
}


function ClearCallHistoryDialog({ clearing, error, onConfirm, onCancel }: { clearing: boolean; error: string; onConfirm: () => void; onCancel: () => void }) {
  useDialogAccessibility(true, onCancel);
  return <ModalPortal onClick={onCancel}><section className="dialog-card nc-presence-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-call-clear-title" aria-describedby="nc-call-clear-text" onClick={(event) => event.stopPropagation()}>
    <h2 id="nc-call-clear-title">{"Clear call history?"}</h2>
    <p id="nc-call-clear-text">{"Finished calls will be removed from your call history on all your devices. A call still in progress, and any call after it, stays. This cannot be undone."}</p>
    {error && <p role="alert" className="nc-host-plan-error">{error}</p>}
    <div className="nc-presence-confirm-actions"><button type="button" className="btn outline" onClick={onCancel} disabled={clearing}>{"Cancel"}</button><button type="button" className="btn primary" onClick={onConfirm} disabled={clearing} aria-busy={clearing}>{clearing ? "Clearing…" : "Clear"}</button></div>
  </section></ModalPortal>;
}

function EarningsPage() {
  const t = englishText;
  const { profile } = useDemoStore();
  // The earnings endpoints are host-only: a boy account never calls them and sees the same non-host state a 403 produced.
  const hostOnlyBlocked = profile.role === 'boy';
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof customerApi.hostEarningsOverview>>['data'] | null>(null);
  const [statistics, setStatistics] = useState<Awaited<ReturnType<typeof customerApi.hostEarningsStatistics>>['data'] | null>(null);
  const [chart, setChart] = useState<HostEarningsChart | null>(null);
  const [eligibility, setEligibility] = useState<HostWithdrawalEligibility | null>(null);
  const [payoutAccount, setPayoutAccount] = useState<HostPayoutAccount | null>(null);
  const [withdrawals, setWithdrawals] = useState<HostWithdrawalRecord[]>([]);
  const [withdrawalPage, setWithdrawalPage] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState('');
  const [chartError, setChartError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'withdrawal' | 'payout'>('withdrawal');
  const [showAccountNumber, setShowAccountNumber] = useState(false);
  const [formError, setFormError] = useState('');
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  // Shown in the Recent Withdrawals card, beside the button that failed (not in the withdrawal or payout form).
  const [cancelError, setCancelError] = useState('');
  // Field messages from the server (422 errors), shown under each field.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  // What is typed in the withdrawal amount field, for the service fee preview.
  const [typedAmount, setTypedAmount] = useState('');
  // The overview shows the last 7 days only (no period tabs).
  const range = '7d' as const;
  const [showAllWithdrawals, setShowAllWithdrawals] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const withdrawalIdempotencyKey = useRef('');
  useRealtimeRefresh(['earnings', 'wallet', 'calls'], () => setRefreshVersion((value) => value + 1));

  useEffect(() => {
    if (hostOnlyBlocked) { setPageError("Earnings and withdrawals are available to eligible, verified host accounts."); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    setPageError('');
    void Promise.all([
      customerApi.hostEarningsOverview(controller.signal),
      customerApi.hostEarningsStatistics(controller.signal),
      customerApi.hostWithdrawalEligibility(controller.signal),
      customerApi.hostPayoutAccount(controller.signal),
      customerApi.hostWithdrawals(1, 20, controller.signal),
    ]).then(([overviewResponse, statisticsResponse, eligibilityResponse, payoutResponse, withdrawalsResponse]) => {
      if (controller.signal.aborted) return;
      setOverview(overviewResponse.data);
      setStatistics(statisticsResponse.data);
      setEligibility(eligibilityResponse.data);
      setPayoutAccount(payoutResponse.data.payout_account);
      setWithdrawals(withdrawalsResponse.data.data);
      setWithdrawalPage({ current_page: withdrawalsResponse.data.current_page, last_page: withdrawalsResponse.data.last_page, total: withdrawalsResponse.data.total });
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      const error = reason instanceof ApiRequestError ? reason : null;
      setPageError(error?.status === 403
        ? "Earnings and withdrawals are available to eligible, verified host accounts."
        : reason instanceof Error && reason.message ? reason.message : "Earnings could not be loaded. Try again.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refreshVersion, hostOnlyBlocked]);

  useEffect(() => {
    if (hostOnlyBlocked) { setChartLoading(false); return; }
    const controller = new AbortController();
    setChartLoading(true);
    setChartError('');
    void customerApi.hostEarningsChart(range, controller.signal)
      .then((response) => { if (!controller.signal.aborted) setChart(response.data); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setChartError(reason instanceof Error && reason.message ? reason.message : "Chart data could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setChartLoading(false); });
    return () => controller.abort();
  }, [refreshVersion, hostOnlyBlocked]);

  const currency = overview?.currency ?? eligibility?.currency ?? 'INR';
  const formatRupees = (value: string | null | undefined) => {
    if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
  };
  const formatCompactRupees = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(value);
  const metricCards: { label: string; metric: HostEarningsMetric | undefined }[] = [
    { label: "Today", metric: statistics?.today },
    { label: "This Week", metric: statistics?.this_week },
    { label: "This Month", metric: statistics?.this_month },
  ];
  // While loading, this same page renders placeholder amounts, bars and rows inside a skeleton scope.
  const chartView = chartLoading ? SKELETON_EARNINGS_CHART : chart;
  const chartValues = chartView?.points.map((point) => point.earnings_amount == null ? null : Number(point.earnings_amount)) ?? [];
  const chartMaximum = Math.max(...chartValues.filter((value): value is number => value !== null && Number.isFinite(value)), 0);
  const minimumAmount = Number(overview?.withdrawal?.minimum_amount ?? eligibility?.minimum_withdrawal ?? 0);
  const withdrawableAmount = Math.max(0, Number(overview?.withdrawable_balance ?? 0) || 0);
  const canWithdraw = eligibility?.is_eligible === true && payoutAccount?.verification_status === 'verified';
  // Hidden without a minimum or a balance (like the app). "You can request" only when every check passes, not just the minimum.
  const minimumProgress = !loading && Number.isFinite(minimumAmount) && minimumAmount > 0 && overview?.withdrawable_balance != null
    ? (() => {
      const reached = withdrawableAmount >= minimumAmount;
      // Floor below the minimum so the bar never looks full before it is reached.
      const percent = reached ? 100 : Math.min(99, Math.floor((withdrawableAmount / minimumAmount) * 100));
      return { minimum: minimumAmount, current: Math.min(withdrawableAmount, minimumAmount), percent, reached, text: reached ? (canWithdraw ? "You've reached the minimum. You can request a withdrawal." : "You've reached the minimum.") : `${formatRupees((minimumAmount - withdrawableAmount).toFixed(2))} more to reach the minimum` };
    })()
    : null;
  // Shown only while the server charges a fee; a preview of its arithmetic, never the source of truth.
  const feeBasisPoints = eligibility?.withdrawal_fee?.service_fee_basis_points ?? 0;
  const feePreview = feeBasisPoints > 0 ? previewWithdrawalFee(typedAmount, feeBasisPoints, eligibility?.withdrawal_fee?.handling_charge) : null;
  const formatPaise = (paise: number | undefined) => formatRupees(paise == null ? null : (paise / 100).toFixed(2));
  const pendingWithdrawalStatuses = ['pending', 'under_review', 'approved', 'processing'];
  const recent = loading ? skeletonWithdrawals(3) : showAllWithdrawals ? withdrawals : withdrawals.slice(0, 3);
  const toggleWithdrawalForm = () => { setFormMode('withdrawal'); setFormError(''); setFieldErrors({}); setTypedAmount(''); setFormOpen((open) => !open || formMode !== 'withdrawal'); };
  const openPayoutForm = () => { setFormMode('payout'); setFormError(''); setFieldErrors({}); setTypedAmount(''); setFormOpen(true); };
  const fieldError = (name: string) => fieldErrors[name]?.[0];
  const clearFieldError = (name: string) => setFieldErrors((current) => {
    if (!current[name]) return current;
    const next = { ...current };
    delete next[name];
    return next;
  });
  // Messages for the form's own fields go under those fields; anything else (eligibility, idempotency) is a form message.
  const showFormErrors = (reason: unknown, fields: string[]) => {
    if (reason instanceof ApiRequestError && Object.keys(reason.fieldErrors).length) {
      const own = Object.fromEntries(Object.entries(reason.fieldErrors).filter(([name]) => fields.includes(name)));
      const other = Object.entries(reason.fieldErrors).filter(([name]) => !fields.includes(name)).flatMap(([, messages]) => messages)[0];
      setFieldErrors(own);
      setFormError(other ?? (Object.keys(own).length ? '' : errorText(reason)));
      return;
    }
    setFieldErrors({});
    setFormError(errorText(reason));
  };
  const earningsField = (name: string, label: string, control: React.ReactNode) => <div className={`earnings-field${fieldError(name) ? ' is-invalid' : ''}`}><label htmlFor={`earnings-${name}`}>{label}</label>{control}{fieldError(name) && <small id={`earnings-${name}-error`} className="nc-field-error" role="alert">{fieldError(name)}</small>}</div>;
  const fieldProps = (name: string) => ({ id: `earnings-${name}`, name, 'aria-invalid': fieldError(name) ? true : undefined, 'aria-describedby': fieldError(name) ? `earnings-${name}-error` : undefined, onInput: () => clearFieldError(name) });
  const errorText = (reason: unknown) => {
    if (reason instanceof ApiRequestError) {
      const firstFieldError = Object.values(reason.fieldErrors).flat()[0];
      return firstFieldError ?? reason.message ?? "The request could not be completed.";
    }
    return reason instanceof Error && reason.message ? reason.message : "The request could not be completed.";
  };
  const savePayoutAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    const values = new FormData(event.currentTarget);
    try {
      const response = await customerApi.saveHostPayoutAccount({
        account_holder_name: String(values.get('account_holder_name') ?? '').trim(),
        bank_name: String(values.get('bank_name') ?? '').trim(),
        account_number: String(values.get('account_number') ?? '').trim(),
        ifsc_code: String(values.get('ifsc_code') ?? '').trim().toUpperCase(),
      });
      setPayoutAccount(response.data.payout_account);
      setNotice(response.data.payout_account.verification_status === 'verified'
        ? "Payout account saved."
        : "Payout account submitted. Manual verification is required before withdrawals.");
      setFormOpen(false);
      setRefreshVersion((value) => value + 1);
    } catch (reason) {
      showFormErrors(reason, ['account_holder_name', 'bank_name', 'account_number', 'ifsc_code']);
    } finally {
      setBusy(false);
    }
  };
  const submitWithdrawal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWithdraw || !payoutAccount) return;
    const values = new FormData(event.currentTarget);
    setFormError('');
    // The confirmation is a UX step only; amount, balance and account rules are checked by the server.
    if (!values.get('confirm')) { setFieldErrors({ confirm: ["Confirm this withdrawal is for your verified payout account."] }); return; }
    setFieldErrors({});
    setBusy(true);
    withdrawalIdempotencyKey.current ||= `host-withdrawal:${crypto.randomUUID()}`;
    // The fee she was shown, so the server refuses the request if it has changed since.
    const shownFee = eligibility.withdrawal_fee_missing ? undefined : eligibility.withdrawal_fee;
    try {
      const response = await customerApi.createHostWithdrawal({
        amount: String(values.get('amount') ?? '').trim(),
        payout_account_id: payoutAccount.id,
        idempotency_key: withdrawalIdempotencyKey.current,
        ...(shownFee && { expected_service_fee_basis_points: shownFee.service_fee_basis_points, expected_handling_charge: shownFee.handling_charge }),
      });
      withdrawalIdempotencyKey.current = '';
      setNotice(t('earnings.notice.withdrawal_submitted', { reference: response.data.reference }));
      setFormOpen(false);
      setShowAllWithdrawals(false);
      setRefreshVersion((value) => value + 1);
    } catch (reason) {
      showFormErrors(reason, ['amount', 'payout_account_id']);
      // A refused amount may mean the fee changed: reload it without blanking the page or the form.
      if (reason instanceof ApiRequestError && reason.status === 422 && reason.fieldErrors.amount) {
        void customerApi.hostWithdrawalEligibility().then((response) => setEligibility(response.data)).catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };
  const loadMoreWithdrawals = async () => {
    if (withdrawalPage.current_page >= withdrawalPage.last_page || busy) return;
    setBusy(true);
    setFormError('');
    try {
      const response = await customerApi.hostWithdrawals(withdrawalPage.current_page + 1, 20);
      setWithdrawals((current) => [...current, ...response.data.data]);
      setWithdrawalPage({ current_page: response.data.current_page, last_page: response.data.last_page, total: response.data.total });
    } catch (reason) {
      setFormError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const cancelWithdrawal = async (item: HostWithdrawalRecord) => {
    if (cancellingId !== null) return;
    if (!window.confirm("Cancel this withdrawal request? The amount held for it goes back to your available balance.")) return;
    setCancellingId(item.id);
    setCancelError('');
    try {
      const response = await customerApi.cancelHostWithdrawal(item.id);
      setWithdrawals((current) => current.map((row) => row.id === item.id ? response.data : row));
      setRefreshVersion((value) => value + 1);
    } catch (reason) {
      setCancelError(errorText(reason));
      // The server answered (for example an admin reviewed it meanwhile): reload so the row shows its real status.
      if ((reason as { status?: number } | null)?.status) setRefreshVersion((value) => value + 1);
    } finally {
      setCancellingId(null);
    }
  };
  const paidBy = (item: HostWithdrawalRecord) => item.suggested_payout_at ? ` · usually paid by ${formatDate(item.suggested_payout_at)}` : '';
  const withdrawalInfo = (item: HostWithdrawalRecord) => {
    const returned = "The amount is back in your available balance.";
    switch (item.status) {
      case 'pending': return `Waiting for review${paidBy(item)}. You can cancel it until it is reviewed.`;
      case 'approved': return `Approved — bank transfer not yet made${paidBy(item)}.`;
      case 'completed': return item.settlement_reference || item.completed_at
        ? `Paid${item.completed_at ? ` ${formatDate(item.completed_at)}` : ''}${item.settlement_reference ? ` · Ref ${item.settlement_reference}` : ''}`
        : "Paid";
      case 'rejected': return item.host_message || returned;
      case 'failed': return item.host_message || "Payout failed — the amount is back in your available balance.";
      case 'cancelled': return `Cancelled${item.cancelled_at ? ` ${formatDate(item.cancelled_at)}` : ''} · the amount is back in your available balance.`;
      default: return '';
    }
  };
  // Known statuses are englishTextd; an unknown one falls back to its code in title case.
  const displayStatus = (status: string) => {
    const key = EARNINGS_STATUS_KEYS[status];
    return key ? t(key) : status.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
  };

  const page = <section className="page nc-earnings-page">
    <header className="earnings-heading"><div><span className="nc-kicker">{"YOUR REWARDS"}</span><h1>{"Earnings"}</h1><p>{"Track your eligible balance, withdrawal requests, and earnings data."}</p><Link className="btn outline earnings-ratings-link" to="/ratings"><Star size={16} aria-hidden="true" /> {"Your ratings"}</Link></div><div className="earnings-hero-art" aria-hidden="true"><span className="earnings-coin coin-one">★</span><span className="earnings-coin coin-two">★</span><span className="earnings-moneybag">★</span></div></header>
    {pageError && <p className="form-error" role="alert">{pageError}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="earnings-dashboard">
      <div className="earnings-main-column">
        <div className="earnings-summary-grid">
          <section className="earnings-balance-card"><div className="earnings-card-title"><Wallet size={23} /><h2>{"Withdrawal Balance"}</h2></div><strong className="earnings-balance">{loading ? SKELETON_EARNINGS_AMOUNT : formatRupees(overview?.withdrawable_balance)}</strong>{overview?.pending_earnings != null && Number(overview.pending_earnings) > 0 && <div className="earnings-coin-balance earnings-pending-balance" data-testid="earnings-pending">{`Pending: ${formatRupees(overview.pending_earnings)}`}</div>}{eligibility?.referral_review_balance != null && Number(eligibility.referral_review_balance) > 0 && <div className="earnings-coin-balance earnings-pending-balance" data-testid="earnings-under-review">{`${formatRupees(eligibility.referral_review_balance)} of your earnings is under review and cannot be withdrawn yet.`}</div>}{minimumProgress && <div className="earnings-minimum" data-testid="earnings-minimum-progress"><div className="earnings-minimum-label" id="earnings-minimum-label">{`Minimum withdrawal: ${formatRupees(minimumProgress.minimum.toFixed(2))}`}</div><div className="earnings-minimum-bar" role="progressbar" aria-labelledby="earnings-minimum-label" aria-valuemin={0} aria-valuemax={minimumProgress.minimum} aria-valuenow={minimumProgress.current} aria-valuetext={minimumProgress.text}><span className={minimumProgress.reached ? 'is-reached' : undefined} style={{ width: `${minimumProgress.percent}%` }} /></div><small className="earnings-minimum-text">{minimumProgress.text}</small></div>}{overview?.reserved_withdrawals != null ? <><div className="earnings-coin-balance" data-testid="earnings-reserved">{`Reserved for withdrawal requests: ${formatRupees(overview.reserved_withdrawals)}`}</div>{Number(overview.reserved_withdrawals) > 0 && <p className="earnings-pending-note" data-testid="earnings-reserved-note">{"Reserved money is held for your open withdrawal requests and cannot be withdrawn again. Cancel a pending request to get it back."}</p>}</> : <div className="earnings-coin-balance">{overview?.earnings_data_available ? "Finalized earnings data available" : "Interaction earnings data unavailable"}</div>}{overview?.total_withdrawn != null && <div className="earnings-coin-balance" data-testid="earnings-total-withdrawn">{`Total withdrawn: ${formatRupees(overview.total_withdrawn)}`}</div>}{overview?.total_paid_out != null && <div className="earnings-coin-balance" data-testid="earnings-total-paid-out">{`Total paid out: ${formatRupees(overview.total_paid_out)}`}</div>}<div className="earnings-balance-actions"><button className="earnings-primary-action" disabled={!canWithdraw || busy} onClick={toggleWithdrawalForm}><ArrowRight size={17} /> {"Request Withdrawal"}</button><button className="earnings-secondary-action" type="button" disabled={loading || !!pageError} onClick={openPayoutForm}><Landmark size={17} /> {"Payout Account"}</button></div></section>
          <div className="earnings-stat-stack">{metricCards.map(({ label, metric }) => <article className="earnings-stat-card" key={label}><span className="earnings-stat-icon"><CalendarDays size={18} /></span><div><small>{label}</small><strong>{loading ? SKELETON_EARNINGS_AMOUNT : formatRupees(metric?.amount)}</strong></div><b>{metric?.growth_percentage == null ? '—' : `${metric.growth_percentage > 0 ? '↑ ' : ''}${metric.growth_percentage}%`}</b></article>)}</div>
        </div>
        <MaybeSkeleton skeleton={chartLoading && !loading} label="Loading earnings chart"><section className="earnings-chart-card"><div className="earnings-section-heading"><h2><ChartNoAxesColumn size={22} /> {"Earnings Overview"}</h2><span className="earnings-period-label">{"Last 7 Days"}</span></div><div className="earnings-chart" role="img" aria-label={chart?.earnings_data_available ? t(CHART_ARIA_KEYS[range]) : "Earnings chart data unavailable"}><div className="earnings-y-axis">{[6, 5, 4, 3, 2, 1, 0].map((line) => <span key={line}>{chartMaximum > 0 ? formatCompactRupees(chartMaximum * line / 6) : line === 0 ? formatCompactRupees(0) : '—'}</span>)}</div><div className="earnings-plot">{[6, 5, 4, 3, 2, 1, 0].map((line) => <i key={line} style={{ bottom: `${(line / 6) * 100}%` }} />)}<div className="earnings-bars">{(chartView?.points ?? []).map((point) => { const value = point.earnings_amount == null ? null : Number(point.earnings_amount); return <div className={`earnings-bar-column${value != null && chartMaximum > 0 && value === chartMaximum ? ' highlighted' : ''}`} key={point.date}><span className="earnings-bar" style={{ height: `${value != null && chartMaximum > 0 ? Math.max(0, value / chartMaximum * 100) : 0}%` }} /><small>{point.label}</small></div>; })}</div></div></div><p className="earnings-chart-caption">{chartError || (chartLoading ? t('earnings.chart.caption', { currency, total: SKELETON_EARNINGS_AMOUNT }) : chart?.earnings_data_available ? t('earnings.chart.caption', { currency, total: formatRupees(chart.total_earnings) }) : "Finalized interaction earnings are not available yet. No sample values are shown.")}</p></section></MaybeSkeleton>
      </div>
      <aside className="earnings-side-column">
        <section className="earnings-quick-card"><div className="earnings-card-title"><Wallet size={23} /><h2>{"Quick Withdraw"}</h2></div><p>{payoutAccount ? `${payoutAccount.bank_name} · ${payoutAccount.masked_account_number} · ${displayStatus(payoutAccount.verification_status)}` : "Add a payout account to request a withdrawal."}</p><button className="earnings-quick-button" disabled={loading || !!pageError || busy} onClick={canWithdraw ? toggleWithdrawalForm : openPayoutForm}>{canWithdraw ? "Request Withdrawal" : payoutAccount ? "Manage Payout Account" : "Add Payout Account"} <ArrowRight size={18} /></button>{formOpen && <div className="earnings-inline-form">{formMode === 'payout' ? <><h3>{payoutAccount ? "Update payout account" : "Add payout account"}</h3><p>{"Account details are encrypted and shown masked. Any changed details need manual verification."}</p><form noValidate onSubmit={(event) => void savePayoutAccount(event)}>{earningsField('account_holder_name', "Account holder name", <input type="text" {...fieldProps('account_holder_name')} autoComplete="name" maxLength={120} required />)}{earningsField('bank_name', "Bank name", <input type="text" {...fieldProps('bank_name')} autoComplete="organization" maxLength={120} required />)}{earningsField('account_number', "Account number", <span className="earnings-secret-field"><input type={showAccountNumber ? 'text' : 'password'} {...fieldProps('account_number')} inputMode="numeric" autoComplete="off" maxLength={18} required /><button type="button" className="earnings-secret-toggle" aria-label={showAccountNumber ? "Hide account number" : "Show account number"} title={showAccountNumber ? "Hide account number" : "Show account number"} aria-pressed={showAccountNumber} onClick={() => setShowAccountNumber((shown) => !shown)}>{showAccountNumber ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>)}{earningsField('ifsc_code', "IFSC code", <input type="text" {...fieldProps('ifsc_code')} autoComplete="off" maxLength={11} required />)}{formError && <p className="form-error" role="alert">{formError}</p>}<button type="submit" disabled={busy}>{busy ? "Saving…" : "Save Payout Account"}</button></form></> : <><h3>{"Request a withdrawal"}</h3><p>{"Requests are reviewed manually. Funds are reserved after submission; approval does not initiate a bank transfer."}</p><form noValidate onSubmit={(event) => void submitWithdrawal(event)}>{earningsField('amount', "Amount in rupees", <input type="number" {...fieldProps('amount')} onInput={(event) => { clearFieldError('amount'); setTypedAmount(event.currentTarget.value); }} min={eligibility?.minimum_withdrawal ?? undefined} max={eligibility?.maximum_withdrawal ?? undefined} step="0.01" required disabled={!canWithdraw} />)}{feeBasisPoints > 0 && <div className="earnings-fee-preview" data-testid="earnings-fee-preview" aria-live="polite"><span>{`Service fee (${feeBasisPoints / 100}%): ${formatPaise(feePreview?.feePaise)}`}</span><span>{`Handling charge: ${Number(eligibility?.withdrawal_fee?.handling_charge ?? 0) > 0 ? formatRupees(eligibility?.withdrawal_fee?.handling_charge) : 'FREE'}`}</span><strong>{`You receive ${formatPaise(feePreview?.netPaise)}`}</strong><small>{"LUVZY confirms the final amount when the request is created."}</small></div>}<label>{"Verified payout account"}<input type="text" value={payoutAccount ? `${payoutAccount.bank_name} · ${payoutAccount.masked_account_number}` : "No payout account"} readOnly /></label><label className={`earnings-consent${fieldError('confirm') ? ' is-invalid' : ''}`}><input type="checkbox" name="confirm" required disabled={!canWithdraw} aria-invalid={fieldError('confirm') ? true : undefined} aria-describedby={fieldError('confirm') ? 'earnings-confirm-error' : undefined} onChange={() => clearFieldError('confirm')} /> {"I confirm this withdrawal request is for my verified payout account."}</label>{fieldError('confirm') && <small id="earnings-confirm-error" className="nc-field-error" role="alert">{fieldError('confirm')}</small>}{formError && <p className="form-error" role="alert">{formError}</p>}<button type="button" className="earnings-secondary-action" onClick={openPayoutForm}>{"Manage Payout Account"}</button><button type="submit" disabled={!canWithdraw || busy}>{busy ? "Submitting…" : "Submit Withdrawal Request"}</button></form></>}</div>}</section>
        <section className="earnings-eligibility-card"><div className="earnings-section-heading"><h2><Shield size={20} /> {"Withdrawal Eligibility"}</h2><CircleHelp size={17} /></div>{eligibility?.pending_balance != null && Number(eligibility.pending_balance) > 0 && <p className="earnings-pending-note" data-testid="eligibility-pending">{`${formatRupees(eligibility.pending_balance)} is still pending and cannot be withdrawn yet`}{eligibility.pending_next_release_at ? ` (next release ${formatDate(eligibility.pending_next_release_at)})` : ''}.</p>}<ul>{(loading ? SKELETON_ELIGIBILITY_CHECKS : eligibility?.checks)?.map((check) => <li key={check.key}>{check.passed ? <Check size={17} /> : <AlertTriangle size={17} />} {check.label} <b className={check.passed ? 'met' : 'unmet'}>{check.passed ? "Met" : "Not met"}</b></li>)}</ul></section>
        <section className="earnings-recent-card" id="recent-withdrawals"><div className="earnings-section-heading"><h2><Clock3 size={20} /> {"Recent Withdrawals"}</h2><a href="#recent-withdrawals" onClick={(event) => { event.preventDefault(); setShowAllWithdrawals((show) => !show); }}>{showAllWithdrawals ? "Show Recent" : "View All"}</a></div>{cancelError && <p className="form-error earnings-cancel-error" role="alert">{cancelError}</p>}{recent.length ? <><div className="earnings-recent-list">{recent.map((item) => { const date = item.requested_at ? new Date(item.requested_at) : null; const pending = pendingWithdrawalStatuses.includes(item.status); return <article ref={reveal} key={item.id}><span className="earnings-bank-icon"><Landmark size={18} /></span><span><strong>{formatRupees(item.amount)}</strong><small>{date && !Number.isNaN(date.getTime()) ? localizedDateFormat(DATE_TIME_2DIGIT).format(date) : "Date unavailable"}</small></span><b className={pending ? 'pending' : item.status === 'failed' || item.status === 'rejected' ? 'failed' : item.status === 'cancelled' ? 'cancelled' : 'completed'}>{displayStatus(item.status)}</b>{item.fee_applied && !['cancelled', 'rejected', 'failed'].includes(item.status) && <small className="earnings-withdrawal-info">{`Fee ${formatRupees(item.service_fee_amount)} · You receive ${formatRupees(item.net_amount)}`}</small>}{withdrawalInfo(item) && <small className="earnings-withdrawal-info">{withdrawalInfo(item)}</small>}{item.can_cancel === true && <button type="button" className="earnings-cancel-request" disabled={cancellingId !== null} aria-busy={cancellingId === item.id} onClick={() => void cancelWithdrawal(item)}>{cancellingId === item.id ? "Cancelling…" : "Cancel request"}</button>}</article>; })}</div>{showAllWithdrawals && withdrawalPage.current_page < withdrawalPage.last_page && <button className="earnings-secondary-action" type="button" disabled={busy} onClick={() => void loadMoreWithdrawals()}>{busy ? "Loading…" : "Load More Withdrawals"}</button>}</> : <div className="earnings-no-withdrawals"><span><Clock3 size={18} /></span><strong>{"No withdrawals yet"}</strong><small>{"Your withdrawal requests will appear here."}</small></div>}</section>
      </aside>
    </div>
    {formError && !formOpen && <p className="form-error" role="alert">{formError}</p>}
    <p className="nc-earn-demo-note">{"Interaction earnings and chart values appear when finalized earnings data is available. Withdrawal requests require eligibility and manual review."}</p>
  </section>;
  return loading ? <SkeletonScope label="Loading earnings">{page}</SkeletonScope> : page;
}

/** Withdrawal request and payout account statuses the API sends. */
const EARNINGS_STATUS_KEYS: Record<string, MessageKey> = {
  pending: 'earnings.withdrawals.status_pending', under_review: 'earnings.status.under_review', approved: 'earnings.withdrawals.status_approved', processing: 'earnings.withdrawals.status_processing',
  completed: 'earnings.withdrawals.status_completed', rejected: 'earnings.withdrawals.status_rejected', cancelled: 'earnings.withdrawals.status_cancelled', failed: 'earnings.withdrawals.status_failed',
  verified: 'earnings.payout.verified', finalized: 'earnings.status.finalized',
};

/** Date/time pieces use the existing English India format. */
function localizedDateFormat(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-IN', options);
}
const DATE_TIME_2DIGIT: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };

const CHART_ARIA_KEYS: Record<'7d' | '30d' | 'month', MessageKey> = { '7d': 'earnings.chart.aria_7d', '30d': 'earnings.chart.aria_30d', month: 'earnings.chart.aria_month' };
const ORDER_POLL_INTERVAL_MS = 1500;
const ORDER_POLL_ATTEMPTS = 5;
const ORDER_POLL_MAX_ERRORS = 4;
const ORDER_POLL_MAX_BACKOFF_MS = 8000;
/** A payment still `processing` this recently is confirmed again after a refresh or restart (older ones are left to the webhook / reconciliation). */
const ORDER_RESUME_WINDOW_MS = 30 * 60 * 1000;

/** Admin-uploaded pack art when the server sends a valid http(s) URL; swaps once to the built-in tier art if it fails to load. */
function CoinPackArt({ imageUrl, tier }: { imageUrl?: string | null; tier: number }) {
  const tierSrc = `/images/coin-packs/tier-${tier}.png`;
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  let custom: string | null = null;
  // The skeleton's placeholder pack uses a built-in transparent image: no tier art is requested for it.
  const placeholderPack = imageUrl === SKELETON_IMAGE;
  if (placeholderPack) custom = imageUrl;
  else if (imageUrl) { try { const u = new URL(imageUrl); if (u.protocol === 'http:' || u.protocol === 'https:') custom = u.href; } catch { /* invalid URL: tier art */ } }
  const showingCustom = custom !== null && !failed;
  const src = showingCustom ? custom! : tierSrc;
  // While the upload loads, the tier art shows behind it (removed once loaded, so a transparent upload never shows it).
  const placeholder = showingCustom && !loaded && !placeholderPack ? { backgroundImage: `url(${tierSrc})`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' } : undefined;
  return <img className="nc-coin-tile-art" src={src} alt="" aria-hidden="true" width={160} height={120} loading="lazy" decoding="async" style={placeholder} onLoad={showingCustom ? () => setLoaded(true) : undefined} onError={showingCustom ? () => setFailed(true) : undefined} />;
}

function formatPackPrice(pack: CoinPackage) {
  const amount = Number(pack.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return pack.currency === 'INR' ? `₹${amount}` : `${pack.currency} ${amount}`;
}

function formatTransactionDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : localizedDateFormat(DATE_TIME_2DIGIT).format(date);
}

/** How many transactions the history shows before "View all". */
const WALLET_HISTORY_PREVIEW = 5;

/** Friendly chip text and tone for a coin-purchase order status. */
const WALLET_ORDER_STATUS: Record<WalletOrderStatus, { label: string; tone: 'is-credit' | 'is-debit' | 'is-pending' }> = {
  paid: { label: "Paid", tone: 'is-credit' },
  processing: { label: "Processing", tone: 'is-pending' },
  created: { label: "Awaiting payment", tone: 'is-pending' },
  failed: { label: "Failed", tone: 'is-debit' },
  expired: { label: "Expired", tone: 'is-debit' },
  refunded: { label: "Refunded", tone: 'is-pending' },
  partially_refunded: { label: "Partially refunded", tone: 'is-pending' },
};

/** ₹ from paise, e.g. 240 → "₹2.40". */
/** Whole rupees for thresholds: "₹20,000" (paise only when there are some). */
function rupeesThreshold(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function rupeesFromPaise(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "29 Nov 2026, 3:40 pm": when a host can change her plan again. */
function planChangeDate(value: Date) {
  return formatDate(value, 'dateTime');
}
/** Router state for /contact-us: fills the subject and message for a plan-change request. */
function hostPlanContactState(currentPlan: string | null | undefined, nextChangeAt: string | null | undefined, requestedPlan?: string | null): { contact: ContactPrefill } {
  return { contact: { topic: 'host-plan', currentPlan: currentPlan ?? null, requestedPlan: requestedPlan ?? null, nextChangeAt: nextChangeAt ?? null } };
}

/**
 * Girls do not buy coin packs: they are hosts. Here a girl sees her plan, what members pay her on each plan and what
 * she earns from it (her plan share of every chat pack and call minute), and can switch plans.
 */
function HostPlansPage() {
  const t = englishText;
  const role = useDemoStore((state) => state.profile.role);
  const [plans, setPlans] = useState<HostPlan[] | null>(null);
  const [current, setCurrent] = useState<CurrentHostPlan | null>(null);
  const [lifetimeWithdrawn, setLifetimeWithdrawn] = useState<number | null>(null);
  const [error, setError] = useState('');
  // 403: the account is not (yet) a host, e.g. no plan existed at sign-up or the team switched earning off.
  const [notHost, setNotHost] = useState(false);
  const [choosing, setChoosing] = useState<HostPlan | null>(null);
  // She tapped a plan while her change wait is still running: show when she can change, and the help desk.
  const [waitNotice, setWaitNotice] = useState<HostPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [retryToken, setRetryToken] = useState(0);
  useRealtimeRefresh(['earnings', 'profile', 'account'], () => setRetryToken((token) => token + 1));
  useEffect(() => {
    if (role !== 'girl') return;
    const controller = new AbortController();
    setError('');
    void Promise.all([customerApi.hostPlans(controller.signal), customerApi.currentHostPlan(controller.signal)])
      .then(([list, mine]) => { setPlans(list.data); setCurrent(mine.data); setLifetimeWithdrawn(list.lifetime_withdrawn_minor ?? mine.data.lifetime_withdrawn_minor ?? null); setNotHost(false); })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiRequestError && cause.status === 403) { setNotHost(true); return; }
        setError(cause instanceof Error && cause.message ? cause.message : "Host plans could not be loaded.");
      });
    return () => controller.abort();
  }, [role, retryToken]);
  if (role !== 'girl') return <Navigate to="/wallet" replace />;
  if (notHost) return <section className="page nc-wallet-page nc-host-plans-page">
    <header className="nc-wallet-head"><div><span className="eyebrow">{"YOUR EARNINGS"}</span><h1>{"Host Plans"}</h1></div></header>
    <Empty title={"Earning is not active on your account"} text={"Your account is not set up to earn from chats and calls yet. The LUVZY team turns this on; please contact us if you think this is a mistake."} action={<Link className="btn primary" to="/contact-us">{"Contact us"}</Link>} />
  </section>;

  const currentId = current?.plan?.id ?? null;
  const share = current?.plan?.commission_percentage ?? plans?.[0]?.commission_percentage;
  const nextChange = current?.next_change_at ? new Date(current.next_change_at) : null;
  const locked = nextChange !== null && nextChange.getTime() > Date.now();
  const interval = current?.change_interval_days ?? 7;
  const choose = async () => {
    if (!choosing) return;
    setSaving(true);
    setSaveError('');
    try {
      const response = await customerApi.selectHostPlan(choosing.id);
      setCurrent(response.data);
      if (response.data.lifetime_withdrawn_minor !== undefined) setLifetimeWithdrawn(response.data.lifetime_withdrawn_minor);
      const next = response.data.next_change_at ? new Date(response.data.next_change_at) : null;
      const planName = response.data.plan?.name ?? choosing.name;
      setNotice(next
        ? t('host_plans.notice.switched_with_date', { plan: planName, date: planChangeDate(next) })
        : t('host_plans.notice.switched', { plan: planName }));
      setChoosing(null);
    } catch (cause) {
      setSaveError(cause instanceof Error && cause.message ? cause.message : "Your plan could not be changed. Please try again.");
      // The server refused (e.g. her wait has not ended): reload so the page shows the real next change date.
      setRetryToken((token) => token + 1);
    } finally {
      setSaving(false);
    }
  };

  // While loading, the page renders placeholder plans inside a skeleton scope.
  const shownPlans = plans ?? (error ? null : skeletonHostPlans(3));
  // Plans that unlock by withdrawals, lowest first, for the rule note.
  const unlockSteps = (plans ?? []).filter((plan) => (plan.minimum_lifetime_withdrawal_minor ?? 0) > 0).sort((a, b) => (a.minimum_lifetime_withdrawal_minor ?? 0) - (b.minimum_lifetime_withdrawal_minor ?? 0));
  const freePlan = (plans ?? []).find((plan) => (plan.minimum_lifetime_withdrawal_minor ?? 0) === 0);
  return <section className="page nc-wallet-page nc-host-plans-page">
    <header className="nc-wallet-head">
      <div><span className="eyebrow">{"YOUR EARNINGS"}</span><h1>{"Host Plans"}</h1><p>{share ? t('host_plans.page.subtitle_percent', { percent: `${Number(share)}%` }) : "Choose what members pay to chat and call with you. You earn your share of every chat pack and call minute."}</p></div>
    </header>

    <MaybeSkeleton skeleton={current === null && !error} label="Loading your plan"><div className="wallet-balance nc-wallet-hero">
      <div className="nc-wallet-coin-art" aria-hidden="true"><span className="nc-wallet-coin back" /><span className="nc-wallet-coin mid" /><span className="nc-wallet-coin front"><Crown size={44} strokeWidth={2.2} /></span><span className="nc-wallet-orbit" /></div>
      <div className="nc-wallet-hero-copy">
        <span className="nc-wallet-hero-label"><Crown size={20} aria-hidden="true" /> {"Your plan"}</span>
        <p className="nc-wallet-hero-amount"><strong>{current === null ? (error ? '—' : "Standard") : current.plan?.name ?? "No plan"}</strong> {current?.plan && current.selected_at === null && current.plan.is_default && <span>{"default"}</span>}</p>
        <p className="nc-wallet-hero-note">{current === null ? (error ? "" : t('host_plans.plan.can_change', { count: interval })) : locked ? <TextWithLinks k="host_plans.plan.locked_note" params={{ date: <strong>{planChangeDate(nextChange!)}</strong>, contact: <Link to="/contact-us" state={hostPlanContactState(current.plan?.name, current.next_change_at)}>{"Contact us"}</Link> }} /> : t('host_plans.plan.can_change', { count: interval })} <Link to="/earnings">{"See your earnings"}</Link></p>
      </div>
    </div></MaybeSkeleton>

    {notice && <p className="nc-wallet-info" role="status"><Check size={18} aria-hidden="true" /><span>{notice}</span></p>}
    {error && <div className="privacy-box" role="alert"><span>{error} </span><button type="button" className="btn outline" onClick={() => setRetryToken((token) => token + 1)}>{"Try again"}</button></div>}
    {plans !== null && !plans.length && <p className="muted-line" role="status">{"No host plans are available right now."}</p>}
    {shownPlans && shownPlans.length > 0 && <MaybeSkeleton skeleton={plans === null} label="Loading host plans"><div className="nc-wallet-grid">{shownPlans.map((plan) => {
      const isCurrent = plan.id === currentId;
      const unlocked = plan.eligible !== false;
      const earn = plan.earnings_paise;
      return <article ref={reveal} className={`nc-wallet-pack nc-host-plan${isCurrent ? ' popular is-current' : ''}`} key={plan.id} aria-label={isCurrent ? t('host_plans.card.aria_current', { name: plan.name }) : t('host_plans.card.aria', { name: plan.name })}>
        {isCurrent && <span className="nc-pack-ribbon" aria-hidden="true"><Check size={16} /></span>}
        <span className="nc-host-plan-badge">{isCurrent ? "Your plan" : plan.is_default ? "Default" : "Plan"}</span>
        <h2><span className="nc-coin-icon" aria-hidden="true"><Crown size={15} strokeWidth={2.4} /></span>{plan.name}</h2>
        {plan.description && <p>{plan.description}</p>}
        <dl className="nc-host-plan-rates">
          <div><dt><MessageCircle size={15} aria-hidden="true" /> {"Chat"}</dt><dd>{t('host_plans.rate.chat_value', { coins: plan.chat_coins_per_package, messages: plan.chat_message_limit })}{earn && <small>{t('host_plans.rate.you_earn', { amount: rupeesFromPaise(earn.chat_package) })}</small>}</dd></div>
          <div><dt><Phone size={15} aria-hidden="true" /> {"Audio call"}</dt><dd>{t('host_plans.rate.coins_per_min', { coins: plan.audio_coins_per_minute })}{earn && <small>{t('host_plans.rate.you_earn_per_min', { amount: rupeesFromPaise(earn.audio_minute) })}</small>}</dd></div>
          <div><dt><Video size={15} aria-hidden="true" /> {"Video call"}</dt><dd>{t('host_plans.rate.coins_per_min', { coins: plan.video_coins_per_minute })}{earn && <small>{t('host_plans.rate.you_earn_per_min', { amount: rupeesFromPaise(earn.video_minute) })}</small>}</dd></div>
        </dl>
        {isCurrent
          ? <button type="button" className="btn outline nc-pack-buy" disabled>{"Current plan"}</button>
          : !unlocked
            ? <button type="button" className="btn outline nc-pack-buy" disabled aria-label={`${plan.name} is locked`}><Lock size={16} aria-hidden="true" /> {"Locked"}</button>
            : <button type="button" className="btn primary nc-pack-buy" disabled={current === null} onClick={() => { setSaveError(''); setNotice(''); if (locked) setWaitNotice(plan); else setChoosing(plan); }}>{t('host_plans.plan.choose', { name: plan.name })} <ArrowRight size={18} aria-hidden="true" /></button>}
        {!isCurrent && !unlocked && <small className="nc-host-plan-unlock">{`Unlocks after ${rupeesThreshold(plan.minimum_lifetime_withdrawal_minor ?? 0)} withdrawn`}</small>}
        {!isCurrent && unlocked && locked && <small>{t('host_plans.plan.switch_on', { date: planChangeDate(nextChange!) })}</small>}
      </article>;
    })}</div></MaybeSkeleton>}

    <MaybeSkeleton skeleton={plans === null && !error} label="Loading plan rules"><p className="nc-wallet-info nc-host-plan-rule"><Info size={18} aria-hidden="true" /><span>{plans === null || !unlockSteps.length
      ? "Higher plans unlock as your total successful withdrawals grow."
      : `${freePlan?.name ?? 'The first plan'} is open to everyone. ${unlockSteps.map((plan) => `${plan.name} unlocks after ${rupeesThreshold(plan.minimum_lifetime_withdrawal_minor ?? 0)}`).join(' and ')} in total successful withdrawals.`}{lifetimeWithdrawn !== null && <strong>{` You have withdrawn ${rupeesThreshold(lifetimeWithdrawn)} so far.`}</strong>}</span></p></MaybeSkeleton>
    <p className="nc-wallet-info"><Info size={18} aria-hidden="true" /><span>{"Members pay in coins at your plan's rates. Your share is added to Earnings as ₹ after every chat pack and call minute; withdraw it from the Earnings page."}</span></p>
    {choosing && <HostPlanConfirmDialog plan={choosing} interval={interval} saving={saving} error={saveError} contactState={hostPlanContactState(current?.plan?.name, current?.next_change_at, choosing.name)} onConfirm={() => void choose()} onCancel={() => { if (!saving) setChoosing(null); }} />}
    {waitNotice && nextChange && <HostPlanWaitDialog nextChange={nextChange} contactState={hostPlanContactState(current?.plan?.name, current?.next_change_at, waitNotice.name)} onClose={() => setWaitNotice(null)} />}
  </section>;
}

function HostPlanConfirmDialog({ plan, interval, saving, error, contactState, onConfirm, onCancel }: { plan: HostPlan; interval: number; saving: boolean; error: string; contactState: { contact: ContactPrefill }; onConfirm: () => void; onCancel: () => void }) {
  const t = englishText;
  useDialogAccessibility(true, onCancel);
  const nextChange = new Date(Date.now() + interval * 86_400_000);
  return <ModalPortal onClick={onCancel}><section className="dialog-card nc-presence-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-host-plan-confirm-title" aria-describedby="nc-host-plan-confirm-text" onClick={(event) => event.stopPropagation()}>
    <h2 id="nc-host-plan-confirm-title">{t('host_plans.confirm.title', { name: plan.name })}</h2>
    <p id="nc-host-plan-confirm-text"><TextWithLinks k="host_plans.confirm.text" params={{ chat_coins: plan.chat_coins_per_package, chat_messages: plan.chat_message_limit, audio_coins: plan.audio_coins_per_minute, video_coins: plan.video_coins_per_minute, date: <strong>{planChangeDate(nextChange)}</strong>, count: interval }} /></p>
    {error && <p role="alert" className="nc-host-plan-error">{error} <Link to="/contact-us" state={contactState}>{"Contact us"}</Link></p>}
    <div className="nc-presence-confirm-actions"><button type="button" className="btn outline" onClick={onCancel} disabled={saving}>{"Cancel"}</button><button type="button" className="btn primary" onClick={onConfirm} disabled={saving} aria-busy={saving}>{saving ? "Switching…" : t('host_plans.confirm.switch_to', { name: plan.name })}</button></div>
  </section></ModalPortal>;
}

function HostPlanWaitDialog({ nextChange, contactState, onClose }: { nextChange: Date; contactState: { contact: ContactPrefill }; onClose: () => void }) {
  const t = englishText;
  useDialogAccessibility(true, onClose);
  return <ModalPortal onClick={onClose}><section className="dialog-card nc-presence-confirm" role="dialog" aria-modal="true" aria-labelledby="nc-host-plan-wait-title" aria-describedby="nc-host-plan-wait-text" onClick={(event) => event.stopPropagation()}>
    <h2 id="nc-host-plan-wait-title">{t('host_plans.wait.title', { date: planChangeDate(nextChange) })}</h2>
    <p id="nc-host-plan-wait-text">{"Plans can be changed once per waiting period. If you need to change your plan sooner, send us a request and the LUVZY team will look at it."}</p>
    <div className="nc-presence-confirm-actions"><button type="button" className="btn outline" onClick={onClose}>{"OK"}</button><Link className="btn primary" to="/contact-us" state={contactState}>{"Contact us"}</Link></div>
  </section></ModalPortal>;
}

/** /wallet: boys buy coin packs; girls are hosts and choose a host plan instead. */
function WalletPage() {
  const isGirl = useDemoStore((state) => state.profile.role === 'girl');
  return isGirl ? <Navigate to="/host-plans" replace /> : <CoinPackagesPage />;
}

function CoinPackagesPage() {
  const t = englishText;
  const balance = useWalletStore((state) => state.balance);
  const payments = useWalletStore((state) => state.payments);
  const [packs, setPacks] = useState<CoinPackage[] | null>(null);
  const [packsError, setPacksError] = useState('');
  const [busyPackId, setBusyPackId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [transactionPage, setTransactionPage] = useState({ current: 0, last: 1 });
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [transactionsLoadingMore, setTransactionsLoadingMore] = useState(false);
  const [transactionsError, setTransactionsError] = useState('');
  const [summary, setSummary] = useState<WalletInsightsSummary | null>(null);
  // The list's own total, still shown when the server sends no summary.
  const [transactionsTotal, setTransactionsTotal] = useState<number | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [orders, setOrders] = useState<WalletOrder[]>([]);
  const [orderPage, setOrderPage] = useState({ current: 0, last: 1 });
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [ordersExpanded, setOrdersExpanded] = useState(false);
  const mounted = useRef(true);
  const paymentsDisabled = payments !== null && !payments.enabled;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // background: a reload after a purchase or a realtime change keeps the shown packs when it fails.
  const loadPacks = useCallback(async (signal?: AbortSignal, background = false) => {
    if (!background) setPacksError('');
    try {
      const response = await customerApi.walletPackages(signal);
      if (!signal?.aborted) { setPacks(response.data); setPacksError(''); }
    } catch (cause) {
      if (!signal?.aborted && !background) setPacksError(cause instanceof Error && cause.message ? cause.message : "Coin packs could not be loaded.");
    }
  }, []);
  const loadTransactions = useCallback(async (pageNumber: number, signal?: AbortSignal) => {
    try {
      const response = await customerApi.walletTransactions(pageNumber, 20, signal);
      if (signal?.aborted) return;
      setTransactions((current) => pageNumber === 1 ? response.data : [...current, ...response.data.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setTransactionPage({ current: response.meta.current_page, last: response.meta.last_page });
      // No summary from the server: show '—', never a made-up +0.
      setSummary(response.summary ?? null);
      setTransactionsTotal(response.meta.total);
      setTransactionsError('');
    } catch (cause) {
      if (!signal?.aborted) setTransactionsError(cause instanceof Error && cause.message ? cause.message : "Transactions could not be loaded.");
    }
  }, []);
  const loadOrders = useCallback(async (pageNumber: number, signal?: AbortSignal) => {
    try {
      const response = await customerApi.walletOrders(pageNumber, 20, signal);
      if (signal?.aborted) return;
      setOrders((current) => pageNumber === 1 ? response.data : [...current, ...response.data.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setOrderPage({ current: response.meta.current_page, last: response.meta.last_page });
      setOrdersError('');
    } catch (cause) {
      if (!signal?.aborted) setOrdersError(cause instanceof Error && cause.message ? cause.message : "Payment history could not be loaded.");
    }
  }, []);
  useRealtimeRefresh(['wallet', 'calls'], () => {
    void useWalletStore.getState().refresh();
    // A purchase credited elsewhere can remove the first-purchase-only Welcome plan.
    void loadPacks(undefined, true);
    void loadTransactions(1);
    void loadOrders(1);
  });
  useEffect(() => {
    const controller = new AbortController();
    void useWalletStore.getState().refresh();
    void loadPacks(controller.signal);
    setTransactionsLoading(true);
    void loadTransactions(1, controller.signal).finally(() => { if (!controller.signal.aborted) setTransactionsLoading(false); });
    setOrdersLoading(true);
    void loadOrders(1, controller.signal).finally(() => { if (!controller.signal.aborted) setOrdersLoading(false); });
    return () => controller.abort();
  }, [loadPacks, loadTransactions, loadOrders]);

  const credited = (order: { coins: number }, newBalance?: number) => {
    if (typeof newBalance === 'number') useWalletStore.getState().setBalance(newBalance);
    else void useWalletStore.getState().refresh();
    setNotice('');
    showToast({ type: 'success', title: "Coins added", message: t('wallet.toast.coins_added_message', { coins: formatNumber(order.coins) }) });
    // The first purchase removes the Welcome plan.
    void loadPacks(undefined, true);
    void loadTransactions(1);
    void loadOrders(1);
  };
  const pollOrder = async (orderId: number) => {
    let reads = 0;
    let errors = 0;
    try {
      while (reads < ORDER_POLL_ATTEMPTS && errors < ORDER_POLL_MAX_ERRORS) {
        // Back off after a failed read so a brief outage is ridden out without hammering the API.
        await new Promise((resolve) => window.setTimeout(resolve, Math.min(ORDER_POLL_INTERVAL_MS * 2 ** errors, ORDER_POLL_MAX_BACKOFF_MS)));
        if (!mounted.current) return;
        let order: WalletOrder;
        try {
          order = (await customerApi.walletOrder(orderId)).data.order;
        } catch (cause) {
          // An unauthorised/missing order will not recover; anything else (network, 5xx) is transient.
          if (cause instanceof ApiRequestError && [401, 403, 404].includes(cause.status)) break;
          errors += 1;
          continue;
        }
        errors = 0;
        reads += 1;
        if (order.status === 'paid') { credited(order); return; }
        if (order.status === 'failed') {
          showToast({ type: 'warning', title: "Payment failed", message: order.failure_reason ?? "The payment was not completed. No coins were added." });
          return;
        }
        if (order.status === 'expired') {
          // The order expired before the payment was confirmed: an authorized payment is not captured, so the bank returns it.
          setNotice('');
          showToast({ type: 'warning', title: "Payment not completed", message: "This order expired before the payment was confirmed. No coins were added; any amount held by your bank is returned automatically." });
          return;
        }
      }
      setNotice("Your payment is still being confirmed. Your coins will appear here as soon as it completes.");
      showToast({ type: 'warning', title: "Payment processing", message: "Your coins will be added once the payment is confirmed." });
    } finally {
      void loadOrders(1);
      // Whatever the outcome (credited, failed, unconfirmed, page left), the header and wallet must show the server balance.
      void useWalletStore.getState().refresh();
    }
  };
  // A refresh or app restart mid-confirmation loses the in-memory poll: pick the newest recent `processing` order up again
  // (once per visit) so the member still sees the outcome. The server stays the only source of truth.
  const resumedOrder = useRef(false);
  useEffect(() => {
    if (ordersLoading || resumedOrder.current || busyPackId !== null) return;
    resumedOrder.current = true;
    const pending = orders.find((order) => order.status === 'processing' && order.created_at !== null && Date.now() - new Date(order.created_at).getTime() < ORDER_RESUME_WINDOW_MS);
    if (!pending) return;
    setNotice("We're confirming your last payment. Your coins will appear here as soon as it completes.");
    void pollOrder(pending.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once after the first payment history load
  }, [ordersLoading]);
  const verifyPayment = async (orderId: number, payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
    try {
      const { data } = await customerApi.verifyWalletOrder(orderId, payment);
      if (data.order.status === 'paid') credited(data.order, data.wallet?.balance);
      else if (data.order.status === 'processing') await pollOrder(orderId);
      else showToast({ type: 'warning', title: "Payment failed", message: data.order.failure_reason ?? "The payment was not completed. No coins were added." });
    } catch (cause) {
      // Only a 422 means the server rejected the payment. A network error or 5xx says nothing about the charge, so the
      // order is polled instead of telling the member the payment failed.
      if (cause instanceof ApiRequestError && cause.status === 422) {
        const message = cause.message || "The payment could not be verified.";
        setNotice(message);
        showToast({ type: 'warning', title: "Payment not verified", message });
        return;
      }
      await pollOrder(orderId);
    }
  };
  const reportFailure = async (orderId: number, report: { reason: 'cancelled' | 'failed'; code?: string | null; description?: string | null; razorpay_payment_id?: string | null }) => {
    showToast(report.reason === 'cancelled'
      ? { type: 'warning', title: "Payment cancelled", message: "No coins were added. You can try again any time." }
      : { type: 'warning', title: "Payment failed", message: report.description || "The payment did not go through. No coins were added." });
    try { await customerApi.failWalletOrder(orderId, report); } catch { /* the order stays retryable on the server */ }
  };
  const buy = async (pack: CoinPackage) => {
    if (busyPackId !== null) return;
    if (payments === null) return;
    if (paymentsDisabled) {
      setNotice(unavailableText);
      showToast({ type: 'warning', title: "Payments unavailable", message: unavailableText });
      return;
    }
    setBusyPackId(pack.id);
    setNotice('');
    try {
      if (payments.dummy_enabled) {
        const confirmed = window.confirm(t('wallet.confirm.demo', { coins: formatNumber(pack.total_coins) }));
        if (!confirmed) return;
        const { data } = await customerApi.createDemoWalletPurchase(pack.id, crypto.randomUUID());
        credited(data.order, data.wallet.balance);
        return;
      }
      const { data } = await customerApi.createWalletOrder(pack.id, crypto.randomUUID());
      const orderId = data.order.id;
      const [Razorpay, image] = await Promise.all([loadRazorpay(), checkoutLogo()]);
      await new Promise<void>((resolve) => {
        let paid = false;
        let failureReported = false;
        const checkout = new Razorpay({
          ...data.checkout,
          ...(image ? { image } : {}),
          theme: CHECKOUT_THEME,
          handler: (payment) => { paid = true; void verifyPayment(orderId, payment).finally(resolve); },
          modal: {
            confirm_close: true,
            ondismiss: () => {
              if (paid) return;
              if (!failureReported) void reportFailure(orderId, { reason: 'cancelled' });
              resolve();
            },
          },
        });
        checkout.on('payment.failed', (event) => {
          failureReported = true;
          void reportFailure(orderId, { reason: 'failed', code: event.error.code ?? null, description: event.error.description ?? null, razorpay_payment_id: event.error.metadata?.payment_id ?? null });
        });
        checkout.open();
      });
    } catch (cause) {
      const message = cause instanceof Error && cause.message ? cause.message : "The payment could not be started.";
      setNotice(message);
      showToast({ type: 'warning', title: "Could not start payment", message });
      void useWalletStore.getState().refresh();
    } finally {
      if (mounted.current) setBusyPackId(null);
    }
  };
  const loadMoreTransactions = async () => {
    if (transactionsLoadingMore) return;
    setTransactionsLoadingMore(true);
    await loadTransactions(transactionPage.current + 1);
    setTransactionsLoadingMore(false);
  };

  const loadMoreOrders = async () => {
    if (ordersLoadingMore) return;
    setOrdersLoadingMore(true);
    await loadOrders(orderPage.current + 1);
    setOrdersLoadingMore(false);
  };
  // While loading, each block renders placeholder rows inside a skeleton scope.
  const ordersSkeleton = ordersLoading && !orders.length;
  const txSkeleton = transactionsLoading && !transactions.length;
  const shownPacks = packs ?? (packsError ? null : skeletonCoinPacks(6));
  const shownOrders = ordersSkeleton ? skeletonOrders(WALLET_HISTORY_PREVIEW) : ordersExpanded ? orders : orders.slice(0, WALLET_HISTORY_PREVIEW);
  const hasMoreOrders = orderPage.current < orderPage.last;
  const canViewAllOrders = !ordersExpanded && (orders.length > WALLET_HISTORY_PREVIEW || hasMoreOrders);
  const viewAllOrders = async () => {
    setOrdersExpanded(true);
    if (hasMoreOrders) await loadMoreOrders();
  };
  const orderAmount = (item: WalletOrder) => item.currency === 'INR' ? rupeesFromPaise(item.amount_minor) : `${item.price} ${item.currency}`;
  const shownTransactions = txSkeleton ? skeletonTransactions(WALLET_HISTORY_PREVIEW) : historyExpanded ? transactions : transactions.slice(0, WALLET_HISTORY_PREVIEW);
  const hasMoreHistory = transactionPage.current < transactionPage.last;
  const canViewAll = !historyExpanded && (transactions.length > WALLET_HISTORY_PREVIEW || hasMoreHistory);
  const viewAll = async () => {
    setHistoryExpanded(true);
    if (hasMoreHistory) await loadMoreTransactions();
  };
  const checkoutBadge = paymentsDisabled ? "UNAVAILABLE" : payments?.dummy_enabled ? "DEMO CHECKOUT" : payments?.mode === 'test' ? "TEST MODE" : "SECURE CHECKOUT";
  const unavailableHere = paymentsDisabled && (payments?.unavailable_reason === 'platform_disabled' || payments?.unavailable_reason === 'billing_not_enrolled');
  const unavailableText = unavailableHere ? "Coin purchases are not available here yet." : "Payments are not configured yet.";
  const infoText = notice || (paymentsDisabled ? unavailableText : payments?.dummy_enabled ? "Demo purchases do not charge a payment method. Coins are credited to your wallet immediately." : "Secure checkout by Razorpay. Coins are added after your payment is verified. Purchased coins have no cash value.");
  const packTiers = coinPackTiers(packs ?? []);
  const packBadge = (label: string) => {
    const lower = label.toLowerCase();
    const Icon = lower.includes('hot') || lower.includes('trending') ? Flame : lower.includes('popular') ? Star : Sparkles;
    return <span className="nc-coin-tile-badge"><Icon size={12} aria-hidden="true" /><span>{label}</span></span>;
  };

  return <section className="page nc-wallet-page">
    <header className="nc-wallet-head">
      <div><span className="eyebrow">{"COIN STORE"}</span><h1>{"Coin Packages"}</h1><p>{"Top up your LUVZY wallet with coins to pay for chats and calls with hosts."}</p></div>
    </header>

    <div className="nc-coin-topbar">
      <div className="wallet-balance nc-coin-balance"><Coins size={20} aria-hidden="true" /><strong>{balance === null ? (transactionsLoading ? <SkeletonScope tag="span" label="Loading balance">{'12,500'}</SkeletonScope> : '—') : balance.toLocaleString('en-IN')}</strong><span>{"coins"}</span></div>
      <span className="nc-sample-badge">{checkoutBadge}</span>
    </div>

    {packsError && <div className="privacy-box" role="alert"><span>{packsError} </span><button type="button" className="btn outline" onClick={() => void loadPacks()}>{"Try again"}</button></div>}
    {packs !== null && !packs.length && <p className="muted-line" role="status">{"No coin packs are available right now."}</p>}
    {shownPacks && shownPacks.length > 0 && <MaybeSkeleton skeleton={packs === null} label="Loading coin packs"><div className="nc-coin-grid">{shownPacks.map((pack) => {
      const percent = bonusPercent(pack.coins, pack.bonus_coins);
      const bonusLine = pack.bonus_coins > 0 ? (percent >= 1 ? `${percent}% More` : `+${formatNumber(pack.bonus_coins)} bonus`) : '';
      const total = formatNumber(pack.total_coins);
      const price = formatPackPrice(pack);
      const busy = busyPackId === pack.id;
      return <article ref={reveal} className="nc-coin-tile" key={pack.id}>
        {pack.label && packBadge(pack.label)}
        <p className="nc-coin-tile-total"><Coins size={18} aria-hidden="true" /><strong>{total}</strong></p>
        <p className="nc-coin-tile-bonus">{bonusLine}</p>
        <CoinPackArt key={pack.image_url ?? ""} imageUrl={pack.image_url} tier={packTiers.get(pack.id) ?? 1} />
        <button type="button" className="nc-coin-tile-buy" disabled={busyPackId !== null || payments === null} aria-busy={busy} aria-label={busy ? undefined : `Buy ${total} coins for ${price}`} onClick={() => void buy(pack)}>{busy ? (payments?.dummy_enabled ? "Adding coins…" : "Opening checkout…") : price}</button>
      </article>;
    })}</div></MaybeSkeleton>}

    <p className="nc-wallet-info" role="status"><Info size={18} aria-hidden="true" /><span>{infoText}</span></p>

    <section className="nc-wallet-insights" aria-label={"Wallet insights"}>
      <div className="nc-wallet-insights-title"><span className="nc-wallet-insight-icon"><ChartNoAxesColumn size={20} aria-hidden="true" /></span><span><strong>{"Wallet Insights"}</strong><small>{"A quick look at your coin activity."}</small></span></div>
      <div className="nc-wallet-insight"><span className="nc-wallet-insight-icon"><Coins size={18} aria-hidden="true" /></span><span><strong>{balance === null ? (transactionsLoading ? <SkeletonScope tag="span" label="Loading balance">{'12,500'}</SkeletonScope> : '—') : balance.toLocaleString('en-IN')}</strong><small>{"Current balance"}</small></span></div>
      <div className="nc-wallet-insight"><span className="nc-wallet-insight-icon"><Plus size={18} aria-hidden="true" /></span><span><strong>{summary === null ? (transactionsLoading ? <SkeletonScope tag="span" label="Loading total added">{'+25,000'}</SkeletonScope> : '—') : `+${summary.total_added.toLocaleString('en-IN')}`}</strong><small>{"Total added"}</small></span></div>
      <div className="nc-wallet-insight"><span className="nc-wallet-insight-icon"><Layers3 size={18} aria-hidden="true" /></span><span><strong>{summary === null ? (transactionsLoading ? <SkeletonScope tag="span" label="Loading transactions">{'48'}</SkeletonScope> : transactionsTotal === null ? '—' : transactionsTotal.toLocaleString('en-IN')) : summary.transactions.toLocaleString('en-IN')}</strong><small>{"Total transactions"}</small></span></div>
    </section>

    <section className="nc-wallet-history" aria-labelledby="wallet-history-title">
      <div className="nc-wallet-history-head"><h2 id="wallet-history-title"><Clock3 size={22} aria-hidden="true" /> {"Transaction History"}</h2>{canViewAll && <button type="button" className="nc-wallet-view-all" disabled={transactionsLoadingMore} onClick={() => void viewAll()}>{"View all"} <ArrowRight size={16} aria-hidden="true" /></button>}{historyExpanded && transactions.length > WALLET_HISTORY_PREVIEW && <button type="button" className="nc-wallet-view-all" onClick={() => setHistoryExpanded(false)}>{"Show less"}</button>}</div>
      {transactions.length || txSkeleton ? <><MaybeSkeleton skeleton={txSkeleton} label="Loading transactions"><div className="nc-wallet-history-list">{shownTransactions.map((item) => <article ref={reveal} key={item.id}><span className="nc-wallet-insight-icon"><Coins size={18} aria-hidden="true" /></span><span className="nc-wallet-history-copy"><strong>{item.description}</strong><small>{formatTransactionDate(item.created_at)}{item.balance_after !== null ? <> <span aria-hidden="true">·</span> {t('wallet.history.balance', { balance: formatNumber(item.balance_after) })}</> : ''}</small></span><b className={item.direction === 'credit' ? 'is-credit' : 'is-debit'}>{item.direction === 'credit' ? '+' : '−'}{t('wallet.pack.total_coins', { coins: formatNumber(item.coins) })}</b></article>)}</div></MaybeSkeleton>{historyExpanded && hasMoreHistory && <button className="nc-wallet-load-more" type="button" disabled={transactionsLoadingMore} onClick={() => void loadMoreTransactions()}>{transactionsLoadingMore ? "Loading…" : "Load more"}</button>}</>
        : <div className="nc-wallet-history-empty" role={transactionsError ? 'alert' : 'status'}><span className="nc-wallet-insight-icon"><Clock3 size={18} aria-hidden="true" /></span><span><strong>{transactionsError ? "Transactions unavailable" : "No transactions yet"}</strong><small>{transactionsError || "Coin purchases and spending will appear here."}</small></span>{transactionsError && !transactionsLoading && <button className="nc-wallet-view-all" type="button" onClick={() => { setTransactionsLoading(true); void loadTransactions(1).finally(() => setTransactionsLoading(false)); }}>{"Try again"}</button>}</div>}
    </section>

    <section className="nc-wallet-history nc-wallet-orders" aria-labelledby="wallet-orders-title">
      <div className="nc-wallet-history-head"><h2 id="wallet-orders-title"><CreditCard size={22} aria-hidden="true" /> {"Payment history"}</h2>{canViewAllOrders && <button type="button" className="nc-wallet-view-all" disabled={ordersLoadingMore} onClick={() => void viewAllOrders()}>{"View all"} <ArrowRight size={16} aria-hidden="true" /></button>}{ordersExpanded && orders.length > WALLET_HISTORY_PREVIEW && <button type="button" className="nc-wallet-view-all" onClick={() => setOrdersExpanded(false)}>{"Show less"}</button>}</div>
      {orders.length || ordersSkeleton ? <><MaybeSkeleton skeleton={ordersSkeleton} label="Loading payment history"><div className="nc-wallet-history-list">{shownOrders.map((item) => {
        const status = WALLET_ORDER_STATUS[item.status] ?? { label: item.status, tone: 'is-pending' as const };
        return <article ref={reveal} key={item.id}><span className="nc-wallet-insight-icon"><CreditCard size={18} aria-hidden="true" /></span><span className="nc-wallet-history-copy"><strong>{item.package_name}</strong><small>{t('wallet.pack.total_coins', { coins: formatNumber(item.coins) })} <span aria-hidden="true">·</span> {orderAmount(item)} <span aria-hidden="true">·</span> {formatTransactionDate(item.paid_at ?? item.created_at)}</small>{item.status === 'failed' && item.failure_reason && <small>{item.failure_reason}</small>}</span><b className={status.tone}>{status.label}</b></article>;
      })}</div></MaybeSkeleton>{ordersExpanded && hasMoreOrders && <button className="nc-wallet-load-more" type="button" disabled={ordersLoadingMore} onClick={() => void loadMoreOrders()}>{ordersLoadingMore ? "Loading…" : "Load more"}</button>}</>
        : <div className="nc-wallet-history-empty" role={ordersError ? 'alert' : 'status'}><span className="nc-wallet-insight-icon"><CreditCard size={18} aria-hidden="true" /></span><span><strong>{ordersError ? "Payment history unavailable" : "No payments yet"}</strong><small>{ordersError || "Your coin purchase payments will appear here."}</small></span>{ordersError && !ordersLoading && <button className="nc-wallet-view-all" type="button" onClick={() => { setOrdersLoading(true); void loadOrders(1).finally(() => setOrdersLoading(false)); }}>{"Try again"}</button>}</div>}
    </section>
  </section>;
}

const NOTIFICATION_TABS: Array<[NotificationTab, MessageKey, typeof Heart | null]> = [['all', 'chat.page.filter_all', null], ['matches', 'common.nav.matches', Heart], ['chats', 'common.nav.chats', MessageCircle], ['calls', 'common.nav.calls', Video], ['system', 'notifications.tab.system', Settings]];
const NOTIFICATION_EMPTY: Record<NotificationTab, MessageKey> = {
  all: 'notifications.empty.all',
  matches: 'notifications.empty.matches',
  chats: 'notifications.empty.chats',
  calls: 'notifications.empty.calls',
  system: 'notifications.empty.system',
};

function notificationDayLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const startOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return localizedDateFormat({ day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' }).format(date);
}

function NotificationIcon({ item }: { item: InboxNotification }) {
  const type = item.type ?? '';
  const [Icon, tone] = type === 'profile.like' ? [Heart, 'love']
    : type === 'profile.match' ? [HeartHandshake, 'love']
    : type === 'profile.interest' ? [Sparkles, 'love']
    : type === MEMBER_ONLINE_NOTIFICATION ? [Zap, 'online']
    : type === 'chat.message' ? [MessageCircle, 'chat']
    : type === 'call.missed' ? [Phone, 'call']
    : type.startsWith('wallet.') ? [Coins, 'coins']
    : type.startsWith('withdrawal.') ? [Landmark, 'coins']
    : type === 'support.reply' ? [Headphones, 'system']
    : type.startsWith('story.') ? [Layers3, 'chat']
    : [Megaphone, 'system'];
  return <span className={`nc-notif-icon is-${tone}`} aria-hidden="true"><Icon size={22} /></span>;
}

function NotificationActions({ item, viewerRole }: { item: InboxNotification; viewerRole?: Role }) {
  const record = item.person ?? null;
  const type = item.type ?? '';
  const actions: React.ReactNode[] = [];
  if (record) {
    const person = explorePerson(record);
    const canChat = record.available_actions.includes('chat');
    const callType: CallType = item.data?.call_type === 'audio' ? 'audio' : 'video';
    // Like Explore cards: boys can call girls; girls message boys.
    const canCall = viewerRole === 'boy' && record.available_actions.includes(callType);
    if (type === 'chat.message' && canChat) actions.push(<Link key="reply" className="nc-notif-action" to={chatPath(record)}><MessageCircle size={16} /> {"Reply"}</Link>);
    else if (type === 'chat.message') actions.push(<Link key="view-chat" className="nc-notif-action" to={chatPath(record)}><MessageCircle size={16} /> {"View chat"}</Link>);
    else if ((type === MEMBER_ONLINE_NOTIFICATION || type === 'call.missed' || type.startsWith('profile.')) && canChat) actions.push(<Link key="message" className="nc-notif-action" to={chatPath(record)}><MessageCircle size={16} /> {type.startsWith('profile.') ? "Send message" : "Message"}</Link>);
    if ((type === MEMBER_ONLINE_NOTIFICATION || type === 'call.missed') && canCall) actions.push(<span key="call" className={`nc-notif-call ${type === 'call.missed' ? 'is-outline' : ''}`}><CallButton person={person} mode={callType} label={type === 'call.missed' ? "Call back" : "Call"} /></span>);
  } else if (type === 'support.reply') {
    // Links to the request by its reference (/contact-us/SR-XXXXXXXX); older notifications open the list.
    const reference = typeof item.data?.request_reference === 'string' && CONTACT_REFERENCE.test(item.data.request_reference) ? item.data.request_reference : null;
    actions.push(<Link key="support" className="nc-notif-action" to={reference ? `/contact-us/${reference}` : '/contact-us'}><Headphones size={16} /> {"View reply"}</Link>);
  } else if (type === 'wallet.coins_added') {
    actions.push(<Link key="wallet" className="nc-notif-action" to="/wallet"><Wallet size={16} /> {"View wallet"}</Link>);
  } else if (type.startsWith('withdrawal.')) {
    actions.push(<Link key="earnings" className="nc-notif-action" to="/earnings"><Landmark size={16} /> {"View earnings"}</Link>);
  }
  return actions.length ? <div className="nc-notif-actions">{actions}</div> : null;
}

function NotificationsPage() {
  const t = englishText;
  const navigate = useNavigate();
  const viewerRole = useDemoStore((state) => state.profile.role);
  const [tab, setTab] = useState<NotificationTab>('all');
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [counts, setCounts] = useState<Partial<Record<NotificationTab, number>>>({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Notifications that were unread when they reached this page: they keep the "New" highlight for this visit even
  // though opening the page marks them read.
  const [fresh, setFresh] = useState<Set<number>>(() => new Set());
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  // One refresh at a time; a request that arrives meanwhile runs once more afterwards.
  const running = useRef(false);
  const again = useRef(false);
  // Ids already sent to "mark all read", and the unread total last cleared, so nothing is marked twice or loops.
  const marked = useRef(new Set<number>());
  const clearedCount = useRef(0);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const markAllRead = useCallback(async (unreadIds: number[], quiet = true) => {
    unreadIds.forEach((id) => marked.current.add(id));
    try {
      // Opening the page marks things read by itself, so that never shows a toast; the button does.
      await customerApi.readAll(quiet);
      const readAt = new Date().toISOString();
      setItems((current) => current.map((item) => item.read_at ? item : { ...item, read_at: readAt }));
      setUnreadCount(0);
      // Only after something was marked read, so the bell and this page never keep triggering each other.
      window.dispatchEvent(new Event('luvzy:inbox-updated'));
      return true;
    } catch {
      unreadIds.forEach((id) => marked.current.delete(id));
      return false;
    }
  }, []);

  const refresh = useCallback(async () => {
    if (running.current) { again.current = true; return; }
    running.current = true;
    const shownTab = tabRef.current;
    setBusy(true); setError('');
    try {
      const result = await customerApi.notificationsPage(shownTab, 1);
      if (tabRef.current !== shownTab) { again.current = true; return; }
      const unread = result.data.filter((item) => !item.read_at);
      setItems(result.data);
      setPage(1);
      setLastPage(result.meta.last_page);
      setCounts(result.meta.counts ?? {});
      setUnreadCount(result.meta.unread_count);
      if (unread.length) setFresh((current) => new Set([...current, ...unread.map((item) => item.id)]));
      if (result.meta.unread_count === 0) clearedCount.current = 0;
      // Seeing the inbox counts as reading it: everything (and anything arriving while it is open) is marked read.
      const toMark = unread.map((item) => item.id).filter((id) => !marked.current.has(id));
      const unseenElsewhere = result.meta.unread_count > 0 && clearedCount.current !== result.meta.unread_count;
      if ((toMark.length || unseenElsewhere) && document.visibilityState === 'visible') {
        if (await markAllRead(toMark)) clearedCount.current = result.meta.unread_count;
      }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Sign in to view notifications."); }
    finally {
      setBusy(false);
      running.current = false;
      if (again.current) { again.current = false; void refreshRef.current(); }
    }
  }, [markAllRead]);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useRealtimeRefresh(['notifications'], () => { void refresh(); });
  useEffect(() => { void refresh(); }, [refresh, tab]);
  useEffect(() => {
    const reload = () => { void refresh(); };
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    window.addEventListener(INBOX_COUNT_CHANGED, reload);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener(INBOX_COUNT_CHANGED, reload); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: Event) => { if (!(event instanceof KeyboardEvent) || event.key === 'Escape') { if (event instanceof KeyboardEvent || !menuRef.current?.contains(event.target as Node)) setMenuOpen(false); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [menuOpen]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await customerApi.notificationsPage(tab, page + 1);
      setItems((current) => [...current, ...result.data.filter((item) => !current.some((known) => known.id === item.id))]);
      setPage(result.meta.current_page);
      setLastPage(result.meta.last_page);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "More notifications could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  };

  const chooseTab = (next: NotificationTab) => {
    if (next === tab) return;
    setItems([]);
    setTab(next);
  };

  // While loading, the list renders placeholder notifications inside a skeleton scope.
  const skeleton = busy && !items.length;
  const groups: Array<[string, InboxNotification[]]> = [];
  for (const item of skeleton ? skeletonNotifications(6) : items) {
    const label = notificationDayLabel(item.created_at);
    const group = groups.at(-1);
    if (group && group[0] === label) group[1].push(item);
    else groups.push([label, [item]]);
  }

  return <section className="page nc-notifications-page">
    <div className="nc-notif-layout">
      <div className="nc-notif-main-column">
        <header className="nc-notif-hero">
          <div>
            <span className="eyebrow">{"IN THE LOOP"}</span>
            <h1>{"Notifications"}</h1>
            <p>{"Updates, alerts and activity from your LUVZY account."}</p>
          </div>
          <div className="nc-notif-hero-art" aria-hidden="true"><span className="nc-notif-hero-glow" /><span className="nc-notif-hero-bell"><Bell size={58} strokeWidth={1.6} /></span><span className="nc-notif-hero-dot" /><span className="nc-notif-hero-base" /></div>
        </header>

        <div className="nc-notif-toolbar">
          <div className="nc-notif-tabs" role="tablist" aria-label={"Notification types"}>
            {NOTIFICATION_TABS.map(([value, label, Icon]) => <button key={value} type="button" role="tab" aria-selected={tab === value} className={`nc-notif-tab ${tab === value ? 'active' : ''}`} onClick={() => chooseTab(value)}>{Icon && <Icon size={17} aria-hidden="true" />}<span>{t(label)}{counts[value] !== undefined ? ` (${counts[value]})` : skeleton ? <SkeletonScope tag="span" label="">{' (00)'}</SkeletonScope> : ''}</span></button>)}
          </div>
          <div className="nc-notif-tools">
            <button type="button" className="nc-notif-mark" disabled={unreadCount === 0} title={unreadCount === 0 ? "Everything is read" : undefined} onClick={() => void markAllRead(items.filter((item) => !item.read_at).map((item) => item.id), false)}><Check size={16} /> {"Mark all as read"}</button>
            <div className="nc-notif-more" ref={menuRef}>
              <button type="button" className="nc-notif-more-button" aria-label={"More notification options"} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><MoreHorizontal size={18} /></button>
              {menuOpen && <div className="nc-notif-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void refresh(); }}><RefreshCw size={15} /> {"Refresh"}</button>
                <Link role="menuitem" to="/settings?section=notifications" onClick={() => setMenuOpen(false)}><Settings size={15} /> {"Notification settings"}</Link>
              </div>}
            </div>
          </div>
        </div>

        {error && <div role="alert" className="privacy-box"><Shield size={16} /><span>{error} <Link to="/login">{"Sign in"}</Link></span></div>}
        {skeleton || items.length ? <MaybeSkeleton skeleton={skeleton} label="Loading notifications"><div className="nc-notif-list">{groups.map(([label, groupItems]) => <section key={label} className="nc-notif-group" aria-label={label}>
            <h2 className="nc-notif-day"><span>{label}</span></h2>
            {groupItems.map((item) => {
              const isNew = fresh.has(item.id);
              const record = item.person ?? null;
              const opensProfile = record ? memberPath(record) : null;
              // Only internal paths: never an address that leaves the site.
              const opensLink = typeof item.link === 'string' && /^\/(?![/\\])/.test(item.link) ? notificationLinkToPath(item.link, record) : null;
              const main = <>
                {record ? <span className="nc-notif-avatar">{record.photo ? <PhotoOrFallback src={record.photo} fallback={<span className="nc-notif-avatar-letter">{record.name.charAt(0)}</span>} /> : <span className="nc-notif-avatar-letter">{record.name.charAt(0)}</span>}{record.online && <i className="nc-notif-avatar-online" aria-hidden="true" />}</span> : <NotificationIcon item={item} />}
                <span className="nc-notif-copy"><span className="nc-notif-title"><strong>{item.title}</strong>{isNew && <span className="nc-notif-new">{"New"}</span>}</span><span className="nc-notif-message">{item.message}</span></span>
                {item.image && <img className="nc-notif-thumb" src={item.image} alt={item.title} loading="lazy" decoding="async" />}
                <span className="nc-notif-time"><time dateTime={item.created_at}>{formatDate(item.created_at, 'time')}</time>{isNew && <i className="nc-notif-unread-dot" aria-hidden="true" />}</span>
              </>;
              return <article ref={reveal} key={item.id} className={`nc-notif-item${isNew ? ' unread' : ''}`}>
                {opensLink ? <button type="button" className="nc-notif-main" aria-label={item.title} onClick={() => { void customerApi.read(item.id).catch(() => undefined); void customerApi.engagement(item.id, 'clicked').catch(() => undefined); navigate(opensLink); }}>{main}</button> : opensProfile ? <button type="button" className="nc-notif-main" aria-label={record?.role === 'boy' ? t('notifications.item.open_his_aria', { title: item.title }) : t('notifications.item.open_her_aria', { title: item.title })} onClick={() => navigate(opensProfile)}>{main}</button> : <div className="nc-notif-main">{main}</div>}
                <NotificationActions item={item} viewerRole={viewerRole} />
              </article>;
            })}
          </section>)}
            {page < lastPage && <button type="button" className="btn outline nc-notif-load-more" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Show older notifications"}</button>}
          </div></MaybeSkeleton>
          : !error && <div className="nc-notif-empty"><span className="nc-notif-icon is-system"><Bell size={22} /></span><p>{t(NOTIFICATION_EMPTY[tab])}</p></div>}
      </div>

      <aside className="nc-notif-side" aria-label={"Notification options"}>
        <Link to="/settings?section=notifications" className="nc-notif-settings-card"><span className="nc-notif-icon is-system"><Bell size={20} /></span><span><strong>{"Notification Settings"}</strong><small>{"Customize what you want to receive."}</small></span><ChevronRight size={18} /></Link>
        <div className="nc-notif-promo"><strong>{"Stay in the loop"}</strong><p>{"Get connection, message, call and account updates instantly."}</p><span className="nc-notif-promo-heart big" aria-hidden="true"><Heart size={52} fill="currentColor" /></span><span className="nc-notif-promo-heart small" aria-hidden="true"><Heart size={26} fill="currentColor" /></span><span className="nc-notif-promo-wave" aria-hidden="true" /></div>
      </aside>
    </div>
  </section>;
}

function ProfilePage() {
  const t = englishText;
  const { profile } = useDemoStore();
  const online = useDemoStore((state) => state.online);
  const { signingOut, signOutNow: handleSignOut } = useSignOut();
  const [aboutMe, setAboutMe] = useState<HomeProfile | null>(null);
  const [matchesCount, setMatchesCount] = useState<number | null>(null);
  const [likedYouCount, setLikedYouCount] = useState<number | null>(null);
  // Both counts have answered (or failed): a count that is still missing then shows a dash instead of a placeholder.
  const [countsSettled, setCountsSettled] = useState(false);
  // Matches are people who like you back (the Matches page's first tab).
  const loadMatches = useCallback(() => customerApi.exploreProfiles({ query: '', city: 'All', interest: 'All', ageRange: 'any', actions: [] }, 1, undefined, 'mutual', 1).then(({ meta }) => setMatchesCount(meta.total)).catch(() => undefined), []);
  useEffect(() => {
    let current = true;
    void customerApi.home().then(({ profile: me }) => { if (current) setAboutMe(me ?? null); }).catch(() => undefined);
    const likes = customerApi.likesReceived(1, 1).then(({ meta }) => { if (current) setLikedYouCount(meta.total); }).catch(() => undefined);
    void Promise.all([loadMatches(), likes]).then(() => { if (current) setCountsSettled(true); });
    return () => { current = false; };
  }, [loadMatches]);
  const [photoUrl, setPhotoUrl] = useState<string | null>(profile.photo ?? null);
  const [photoStatus, setPhotoStatus] = useState<{ status: 'approved' | 'pending' | 'rejected'; reason: string | null } | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [chosenFile, setChosenFile] = useState('');
  const [photoLimits, setPhotoLimits] = useState(() => resolveLimits());
  const refreshPhotoStatus = useCallback(async () => {
    try {
      const result = await customerApi.profileImageReviewStatus();
      setPhotoStatus({ status: result.status, reason: result.reason });
      setPhotoUrl(result.photo);
      setPhotoLimits(resolveLimits(result.upload_limits));
    } catch {
      setPhotoStatus(null);
    }
  }, []);
  useRealtimeRefresh(['likes'], () => {
    void customerApi.likesReceived(1, 1).then(({ meta }) => setLikedYouCount(meta.total)).catch(() => undefined);
    void loadMatches();
  });
  useRealtimeRefresh(['profile', 'account', 'safety'], () => {
    void customerApi.home().then(({ profile: me }) => setAboutMe(me ?? null)).catch(() => undefined);
    void loadMatches();
    void refreshPhotoStatus();
  });
  useEffect(() => { void refreshPhotoStatus(); }, [refreshPhotoStatus]);
  async function submitProfilePhoto(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = (form.elements.namedItem('profile_image') as HTMLInputElement | null)?.files?.[0];
    if (photoBusy || photoStatus?.status === 'pending') return;
    if (!file) { setPhotoError("Choose a photo to upload first."); return; }
    // Same checks as the server, from its published limits, so a wrong file never starts an upload.
    if (fileKind(file, photoLimits) !== 'image') { setPhotoError(`Choose ${formatArticle(formatLabel(photoLimits.imageExtensions))} ${formatLabel(photoLimits.imageExtensions)} photo.`); return; }
    if (photoLimits.maxImageBytes && file.size > photoLimits.maxImageBytes) { setPhotoError(`Choose a photo under ${megabytes(photoLimits.maxImageBytes)} MB.`); return; }
    setPhotoBusy(true); setPhotoError(''); setPhotoMessage('');
    try {
      const response = await customerApi.uploadProfileImage(file);
      setPhotoStatus({ status: response.status, reason: null });
      setPhotoMessage(response.message);
      if (response.status === 'approved') await refreshPhotoStatus();
      form.reset();
      setChosenFile('');
    } catch (cause) {
      const fieldError = cause instanceof ApiRequestError ? cause.fieldErrors.profile_image?.[0] : undefined;
      setPhotoError(fieldError ?? (cause instanceof Error ? cause.message : "The profile photo could not be submitted."));
    } finally {
      setPhotoBusy(false);
    }
  }
  // Boys' age is not shown anywhere on the site, their own profile included.
  const age = (aboutMe?.role ?? profile.role) === 'boy' ? null : aboutMe?.age ?? (profile.age || null);
  const city = aboutMe?.city || profile.city;
  const role = aboutMe?.role ?? profile.role;
  const isOnline = role === 'boy' || online === true;
  const uploadLocked = photoBusy || photoStatus?.status === 'pending';
  const accountLinks: Array<[string, string, string, typeof Settings, string]> = [
    ['/edit', "Edit profile", "Update your introduction, photos and details", Pencil, 'is-green'],
    ['/settings', "Settings", "Explore and notifications", SlidersHorizontal, 'is-teal'],
    role === 'girl' ? ['/host-plans', "Host plans", "Choose your plan and see what you earn", Crown, 'is-gold'] : ['/wallet', "Coin packages", "Buy coins for calls and chat", Coins, 'is-gold'],
    ...(role === 'girl' ? [] : [['/referrals', "Invite friends", "Share your code and earn bonus coins", Gift, 'is-violet'] as [string, string, string, typeof Settings, string]]),
    ['/notifications', "Notifications", "Your latest updates and alerts", Bell, 'is-violet'],
    ['/safety', "Safety center", "Block, report and privacy tools", Shield, 'is-green'],
    ['/help', "Help & FAQ", "Answers to common questions", CircleHelp, 'is-blue'],
  ];

  return <section className="page nc-profile-page">
    <header className="nc-profile-hero">
      <div><span className="eyebrow">{"YOUR OWN SPACE"}</span><h1>{"My profile"}</h1><p>{"Your profile, notifications and safety settings are saved to your account."}</p></div>
      <span className="nc-profile-hero-heart" aria-hidden="true"><Heart size={120} strokeWidth={1.4} /></span>
    </header>

    <div className="nc-profile-card premium-banner">
      <div className="profile-summary">
        <span className="nc-profile-avatar avatar-top large">{photoUrl ? <img src={photoUrl} alt="" /> : profile.name[0]}{isOnline && <i className="nc-profile-online" aria-label={"Online"} />}</span>
        <div>
          <h2>{aboutMe?.name || profile.name}{aboutMe?.verified && <BadgeCheck className="nc-profile-verified" size={26} aria-label={"Verified"} />}</h2>
          <p>{[age ? t('profile.my_profile.age', { count: age }) : null, city || null, role ? (role === 'girl' ? "Girl profile" : "Boy profile") : null].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <Link className="btn primary nc-profile-edit" to="/edit"><Pencil size={18} aria-hidden="true" /> {"Edit profile"}</Link>
    </div>

    <section className="nc-profile-panel nc-profile-photo" aria-labelledby="nc-profile-photo-title">
      <div className="nc-profile-photo-copy">
        <span className="nc-profile-panel-icon" aria-hidden="true"><ImageIcon size={22} /></span>
        <div><h2 id="nc-profile-photo-title">{"Profile photo"}</h2><p>{`Upload ${formatArticle(formatLabel(photoLimits.imageExtensions, { oxford: true }))} ${formatLabel(photoLimits.imageExtensions, { oxford: true })} image${photoLimits.maxImageBytes ? ` up to ${megabytes(photoLimits.maxImageBytes)} MB` : ''}.`}</p><small>{"When manual review is enabled, your current approved photo stays visible until the new one is approved."}</small></div>
      </div>
      <form noValidate onSubmit={(event) => void submitProfilePhoto(event)} className="nc-profile-photo-form">
        <span className="nc-profile-photo-current">{photoUrl ? <img src={photoUrl} alt={"Your current profile photo"} /> : <span className="nc-profile-photo-empty">{profile.name[0]}</span>}{photoStatus?.status === 'approved' && photoUrl && <i aria-label={"Approved"}><Check size={13} strokeWidth={3} /></i>}</span>
        <label className={`nc-profile-dropzone${uploadLocked ? ' is-disabled' : ''}`}>
          <input name="profile_image" type="file" accept={acceptAttribute(photoLimits)} aria-label={"Choose a profile photo"} disabled={uploadLocked} onChange={(event) => { setChosenFile(event.currentTarget.files?.[0]?.name ?? ''); setPhotoError(''); }} />
          <CloudUpload size={26} aria-hidden="true" /><strong>{chosenFile ? "Photo selected" : "Upload photo"}</strong><small>{chosenFile || formatLabels(photoLimits.imageExtensions).join(', ')}</small>{!chosenFile && photoLimits.maxImageBytes && <small>{`Up to ${megabytes(photoLimits.maxImageBytes)} MB`}</small>}
        </label>
        <div className="nc-profile-photo-actions">
          <button className="btn primary" type="submit" disabled={uploadLocked}><Upload size={18} aria-hidden="true" /> {photoBusy ? "Submitting…" : photoStatus?.status === 'pending' ? "Waiting for review" : "Submit photo"}</button>
          <button className="btn outline" type="button" onClick={() => void refreshPhotoStatus()}><RefreshCw size={18} aria-hidden="true" /> {"Refresh review status"}</button>
        </div>
      </form>
      {(photoStatus?.status === 'pending' || photoStatus?.status === 'rejected' || photoMessage || photoError) && <div className="nc-profile-photo-messages">
        {photoStatus?.status === 'pending' && <p role="status" className="is-pending">{"Your new photo is waiting for admin review."}</p>}
        {photoStatus?.status === 'rejected' && <p role="alert" className="is-error">{photoStatus.reason ? t('profile.page.photo_rejected_reason', { reason: photoStatus.reason }) : "The latest photo was rejected."}</p>}
        {photoMessage && <p role="status">{photoMessage}</p>}
        {photoError && <p role="alert" className="is-error">{photoError}</p>}
      </div>}
    </section>

    <div className="nc-profile-columns">
      <div className="nc-profile-stack">
        <section className="nc-profile-panel" aria-labelledby="nc-profile-about-title">
          <header className="nc-profile-panel-head"><span className="nc-profile-panel-icon" aria-hidden="true"><FileText size={22} /></span><h2 id="nc-profile-about-title">{"About me"}</h2><Link to="/edit" className="nc-profile-panel-edit" aria-label={"Edit about me"}><Pencil size={20} /></Link></header>
          <p className="nc-profile-bio">{aboutMe === null ? <SkeletonScope tag="span" label="Loading your introduction">{"Coffee lover and weekend traveller. Here for good conversations."}</SkeletonScope> : aboutMe.bio || "Add a short introduction so people get to know you."}</p>
          <div className="nc-profile-facts">
            {age && <span><CalendarDays size={20} aria-hidden="true" />{t('profile.my_profile.age', { count: age })}</span>}
            {city && <span><MapPin size={20} aria-hidden="true" />{city}</span>}
            {role && <span><UserRound size={20} aria-hidden="true" />{role === 'girl' ? "Girl" : "Boy"}</span>}
          </div>
          {aboutMe === null ? <div className="chips nc-profile-interests"><SkeletonScope label="Loading your interests">{['Travel', 'Music', 'Movies', 'Cooking'].map((item) => <span className="chip" key={item}>{item}</span>)}</SkeletonScope></div> : aboutMe.interests.length > 0 && <div className="chips nc-profile-interests">{aboutMe.interests.map((item) => <span className="chip" key={item}>{item}</span>)}</div>}
        </section>

        <section className="nc-profile-panel" aria-labelledby="nc-profile-connections-title">
          <header className="nc-profile-panel-head"><span className="nc-profile-panel-icon" aria-hidden="true"><Heart size={22} /></span><h2 id="nc-profile-connections-title">{"My connections"}</h2></header>
          <div className="nc-profile-connections">
            <Link to="/likes"><span className="nc-profile-panel-icon" aria-hidden="true"><Heart size={22} /></span><span><strong>{likedYouCount === null ? (countsSettled ? t('profile.page.liked_you_count', { total: '—' }) : <SkeletonScope tag="span" label="Loading likes">{t('profile.page.liked_you_count', { total: 24 })}</SkeletonScope>) : t('profile.page.liked_you_count', { total: likedYouCount })}</strong><small>{"People who liked you or showed interest"}</small></span><ArrowRight size={20} aria-hidden="true" /></Link>
            <Link to="/matches"><span className="nc-profile-panel-icon" aria-hidden="true"><UsersRound size={22} /></span><span><strong>{matchesCount === null ? (countsSettled ? t('profile.page.matches_count', { total: '—' }) : <SkeletonScope tag="span" label="Loading connections">{t('profile.page.matches_count', { total: 12 })}</SkeletonScope>) : t('profile.page.matches_count', { total: matchesCount })}</strong><small>{"People who like you back"}</small></span><ArrowRight size={20} aria-hidden="true" /></Link>
          </div>
        </section>
      </div>

      <section className="nc-profile-panel nc-profile-account" aria-labelledby="nc-profile-account-title">
        <header className="nc-profile-panel-head"><span className="nc-profile-panel-icon" aria-hidden="true"><Settings size={22} /></span><h2 id="nc-profile-account-title">{"Account & preferences"}</h2></header>
        <div className="nc-profile-links">
          {accountLinks.map(([path, title, subtitle, Icon, tone]) => <Link key={path} to={path}><span className={`nc-profile-link-icon ${tone}`} aria-hidden="true"><Icon size={24} /></span><span><strong>{title}</strong><small>{subtitle}</small></span><ChevronRight size={20} aria-hidden="true" /></Link>)}
          <button type="button" disabled={signingOut} onClick={() => void handleSignOut()}><span className="nc-profile-link-icon is-violet" aria-hidden="true"><LogOut size={24} /></span><span><strong>{signingOut ? "Signing out…" : "Sign out"}</strong><small>{"Return to welcome screen"}</small></span><ChevronRight size={20} aria-hidden="true" /></button>
          <Link to="/delete-account" className="is-danger"><span className="nc-profile-link-icon is-red" aria-hidden="true"><Trash2 size={24} /></span><span><strong>{"Delete account"}</strong><small>{"Close your account and sign out"}</small></span><ChevronRight size={20} aria-hidden="true" /></Link>
        </div>
      </section>
    </div>

    <section className="nc-profile-trust" aria-label={"Your account"}>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><Shield size={22} /></span><span><strong>{"Your data is safe"}</strong><small>{"We protect your privacy and keep your data secure."}</small></span></div>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><UserRound size={22} /></span><span><strong>{"You’re in control"}</strong><small>{"Manage your visibility, notifications and account."}</small></span></div>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><Zap size={22} /></span><span><strong>{"Instant updates"}</strong><small>{"Changes are applied in real time."}</small></span></div>
      <Link to="/help"><span className="nc-profile-panel-icon" aria-hidden="true"><Headphones size={22} /></span><span><strong>{"Need help?"}</strong><small>{"Visit Help & FAQ for quick support."}</small></span></Link>
    </section>
  </section>;
}

const isoDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** Today shifted back by whole years; 29 Feb falls back to 28 Feb in a non-leap year (never rolls into March). */
function yearsAgo(years: number, now = new Date()) {
  const year = now.getFullYear() - years;
  const day = Math.min(now.getDate(), new Date(year, now.getMonth() + 1, 0).getDate());
  return new Date(year, now.getMonth(), day);
}
/** Sign-up date-of-birth range, matching the server: on or before today - 18y, after today - 111y. */
function registrationDobBounds(now = new Date()) {
  const min = yearsAgo(111, now);
  min.setDate(min.getDate() + 1);
  return { min: isoDate(min), max: isoDate(yearsAgo(18, now)) };
}
function dateOfBirthError(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Please select your date of birth.";
  const { min, max } = registrationDobBounds();
  if (value > max) return "You must be at least 18 years old to join.";
  if (value < min) return "Please check the year in your date of birth.";
  return null;
}

/** Latest date of birth for an 18+ member (sign-up and edit profile share it); 29 Feb never rolls into March. */
function eighteenYearsAgo() {
  return registrationDobBounds().max;
}

type StoredProfile = { dateOfBirth: string; city: string; bio: string; work: string; interests: string[] };

const EDIT_BIO_MAX = 300;

/** One labelled row of the Edit profile form: icon, title, help text and the field. */
function EditRow({ id, icon: Icon, label, help, required, error, children, className = '' }: { id: string; icon: typeof Settings; label: string; help: string; required?: boolean; error?: string; children: React.ReactNode; className?: string }) {
  return <div className={`nc-edit-row ${className}`}>
    <div className="nc-edit-row-label"><Icon size={22} aria-hidden="true" /><span><label htmlFor={id}>{label}</label>{required && <b aria-hidden="true"> *</b>}<small id={`${id}-help`}>{help}</small></span></div>
    <div className="nc-edit-row-field">{children}{error && <p className="nc-edit-error" role="alert">{error}</p>}</div>
  </div>;
}

function EditPage() {
  const t = englishText;
  const { profile, updateProfile } = useDemoStore(); const navigate = useNavigate();
  const online = useDemoStore((state) => state.online);
  const [stored, setStored] = useState<StoredProfile | null>(null);
  const [me, setMe] = useState<HomeProfile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [retryToken, setRetryToken] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  useRealtimeRefresh(['profile', 'account'], () => setRetryToken((token) => token + 1));
  useEffect(() => {
    let current = true;
    setStored(null);
    setLoadError('');
    void Promise.all([customerApi.me(), customerApi.home()]).then(([{ user }, home]) => {
      if (!current) return;
      const next = { dateOfBirth: user.date_of_birth ?? '', city: user.city ?? home.profile.city, bio: home.profile.bio, work: home.profile.work, interests: home.profile.interests };
      setStored(next);
      setMe(home.profile ?? null);
      setSelected(next.interests);
      setDateOfBirth(next.dateOfBirth);
      setCity(next.city ?? '');
      setBio(next.bio ?? '');
    }).catch((cause: unknown) => { if (current) setLoadError(cause instanceof Error && cause.message ? cause.message : "Your profile could not be loaded."); });
    return () => { current = false; };
  }, [retryToken]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stored || saving) return;
    const trimmedCity = city.trim();
    setFieldErrors({});
    if (ageFromDateOfBirth(dateOfBirth) === undefined || trimmedCity.length < 2) return setError("Enter a date of birth (18 or older) and your city.");
    if (selected.length < 2) return setError("Select at least two interests.");
    setError('');
    setSaving(true);
    try {
      await customerApi.updateHomeProfile({ date_of_birth: dateOfBirth, city: trimmedCity, bio: bio.trim(), occupation: stored.work, interests: selected });
      updateProfile({ ...profile, age: ageFromDateOfBirth(dateOfBirth) ?? profile.age, city: trimmedCity });
      showToast({ type: 'success', title: "Profile saved", message: "Your changes were saved to your account." });
      navigate('/profile');
    } catch (cause) {
      if (cause instanceof ApiRequestError && Object.keys(cause.fieldErrors).length) {
        setFieldErrors(cause.fieldErrors);
        const unmapped = Object.entries(cause.fieldErrors).filter(([key]) => !['date_of_birth', 'city', 'bio'].includes(key)).flatMap(([, messages]) => messages);
        setError(unmapped[0] ?? '');
      } else {
        setError(cause instanceof Error && cause.message ? cause.message : "Your profile could not be saved. Try again.");
      }
      setSaving(false);
    }
  }
  const description = "Update your details, introduce yourself and show what you’re interested in.";
  const hero = <header className="nc-profile-hero nc-edit-hero"><div><span className="eyebrow">{"YOUR PROFILE"}</span><h1>{"Edit profile"}</h1><p>{description}</p></div><span className="nc-profile-hero-heart" aria-hidden="true"><Heart size={120} strokeWidth={1.4} /></span></header>;
  if (!stored && loadError) return <section className="page nc-profile-page nc-edit-page">{hero}<Empty title={"Profile could not be loaded"} text={loadError} action={<button className="btn primary" type="button" onClick={() => setRetryToken((token) => token + 1)}>{"Try again"}</button>} /></section>;

  // While the profile loads, this same form renders empty inside a skeleton scope.
  const choices = [...new Set([...interests, ...(stored?.interests ?? [])])];
  const name = me?.name || profile.name;
  const role = me?.role ?? profile.role;
  const age = role === 'boy' ? null : ageFromDateOfBirth(dateOfBirth) ?? me?.age ?? null;
  const photo = stored ? me?.photo ?? profile.photo ?? null : SKELETON_IMAGE;
  // Completeness follows what is in the form right now, so it moves as the member types.
  const checklist: Array<[string, boolean]> = [
    ["Add your name", Boolean(name.trim())],
    ["Add date of birth", ageFromDateOfBirth(dateOfBirth) !== undefined],
    ["Choose a profile type", role === 'boy' || role === 'girl'],
    ["Add a short introduction", bio.trim().length > 0],
    ["Select at least two interests", selected.length >= 2],
  ];
  const percent = Math.round((checklist.filter(([, done]) => done).length / checklist.length) * 100);

  const page = <section className="page nc-profile-page nc-edit-page">
    {hero}
    <div className="nc-edit-layout">
      <form className="nc-profile-panel nc-edit-form" onSubmit={(event) => void save(event)} noValidate>
        <div className="nc-edit-summary">
          <span className="nc-profile-avatar avatar-top large">{photo ? <img src={photo} alt="" /> : name[0]}{(role === 'boy' || online === true) && <i className="nc-profile-online" aria-label={"Online"} />}</span>
          <div><h2>{name}{me?.verified && <BadgeCheck className="nc-profile-verified" size={24} aria-label={"Verified"} />}</h2><p>{[age ? t('profile.my_profile.age', { count: age }) : null, city.trim() || null, role ? (role === 'girl' ? "Girl profile" : "Boy profile") : null].filter(Boolean).join(' · ')}</p></div>
          <Link className="btn outline nc-edit-change-photo" to="/profile"><ImageIcon size={18} aria-hidden="true" /> {"Change photo"}</Link>
        </div>

        <EditRow id="edit-name" icon={UserRound} label={"Full name"} help={"Your name as you'd like it to appear on LUVZY."} required>
          <input id="edit-name" name="name" defaultValue={name} maxLength={45} readOnly aria-describedby="edit-name-help" title={"Your name can't be changed here."} />
        </EditRow>
        <div className="nc-edit-pair">
          <EditRow id="edit-dob" icon={CalendarDays} label={"Date of birth"} help={"Helps us show you to the right people."} required error={fieldErrors.date_of_birth?.[0]}>
            <input id="edit-dob" name="date_of_birth" type="date" max={eighteenYearsAgo()} value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} required aria-describedby="edit-dob-help" aria-invalid={Boolean(fieldErrors.date_of_birth)} />
          </EditRow>
          <EditRow id="edit-city" icon={MapPin} label={"City"} help={"Your current city or nearby location."} error={fieldErrors.city?.[0]}>
            <input id="edit-city" name="city" value={city} onChange={(event) => setCity(event.target.value)} maxLength={60} required aria-describedby="edit-city-help" aria-invalid={Boolean(fieldErrors.city)} />
          </EditRow>
        </div>
        <EditRow id="edit-role" icon={UserRound} label={"Profile type"} help={"Choose the profile that best describes you."} required>
          <select id="edit-role" name="role" value={role} disabled aria-describedby="edit-role-help"><option value="boy">{"Boy"}</option><option value="girl">{"Girl"}</option></select>
        </EditRow>
        <EditRow id="edit-bio" icon={FileText} label={"A short introduction"} help={"Tell others a bit about yourself, your interests and what you're looking for."} error={fieldErrors.bio?.[0]}>
          <textarea id="edit-bio" name="bio" value={bio} onChange={(event) => setBio(event.target.value)} maxLength={EDIT_BIO_MAX} placeholder={"Hi! Tell us about yourself…"} aria-describedby="edit-bio-help edit-bio-count" aria-invalid={Boolean(fieldErrors.bio)} />
          <small id="edit-bio-count" className="nc-edit-count">{bio.length} / {EDIT_BIO_MAX}</small>
        </EditRow>
        <div className="nc-edit-row">
          <div className="nc-edit-row-label"><Heart size={22} aria-hidden="true" /><span><strong id="edit-interests-label">{"Interests (at least two)"}</strong><b aria-hidden="true"> *</b><small>{"Pick a few things you love. This helps you find people with shared interests."}</small></span></div>
          <div className="nc-edit-row-field"><div className="interest-picker nc-edit-interests" role="group" aria-labelledby="edit-interests-label">{choices.map((item) => { const on = selected.includes(item); return <button type="button" key={item} className={on ? 'selected' : ''} aria-pressed={on} onClick={() => setSelected((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item])}>{on && <Check size={15} strokeWidth={3} aria-hidden="true" />}{item}</button>; })}</div></div>
        </div>

        {error && <p className="nc-edit-error is-form" role="alert">{error}</p>}
        <div className="nc-edit-actions">
          <button className="btn primary" type="submit" disabled={saving}><Check size={18} aria-hidden="true" /> {saving ? "Saving…" : "Save profile"}</button>
          <Link className="btn outline" to="/profile"><X size={18} aria-hidden="true" /> {"Cancel"}</Link>
        </div>
      </form>

      <aside className="nc-edit-side">
        <section className="nc-profile-panel nc-edit-complete" aria-labelledby="nc-edit-complete-title">
          <header><span className="nc-profile-panel-icon" aria-hidden="true"><BadgeCheck size={24} /></span><span><h2 id="nc-edit-complete-title">{"Profile completeness"}</h2><small>{"A more complete profile gets more views and better connections."}</small></span><strong className="nc-edit-percent">{percent}%</strong></header>
          <div className="nc-edit-bar" role="progressbar" aria-label={"Profile completeness"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: `${percent}%` }} /></div>
          <ul>{checklist.map(([label, done]) => <li key={label} className={done ? 'is-done' : ''}><span aria-hidden="true">{done && <Check size={13} strokeWidth={3} />}</span>{label}<span className="sr-only">{' '}{done ? "(done)" : "(to do)"}</span></li>)}</ul>
        </section>
        <section className="nc-profile-panel nc-edit-tips" aria-labelledby="nc-edit-tips-title">
          <header className="nc-profile-panel-head"><span className="nc-profile-panel-icon" aria-hidden="true"><Sparkles size={22} /></span><h2 id="nc-edit-tips-title">{"Tips for a great profile"}</h2></header>
          <div><span className="nc-profile-panel-icon" aria-hidden="true"><UserRound size={20} /></span><span><strong>{"Be yourself"}</strong><small>{"Write a genuine intro that shows your personality."}</small></span></div>
          <div><span className="nc-profile-panel-icon" aria-hidden="true"><ImageIcon size={20} /></span><span><strong>{"Use a clear photo"}</strong><small>{"A recent, high-quality photo helps your profile stand out."}</small></span></div>
          <div><span className="nc-profile-panel-icon" aria-hidden="true"><Shield size={20} /></span><span><strong>{"Stay safe"}</strong><small>{"Keep your personal and sensitive information private."}</small></span></div>
        </section>
      </aside>
    </div>

    <section className="nc-profile-trust" aria-label={"Your account"}>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><Shield size={22} /></span><span><strong>{"Your data is safe"}</strong><small>{"We protect your privacy and keep your data secure."}</small></span></div>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><UserRound size={22} /></span><span><strong>{"You’re in control"}</strong><small>{"Update your profile anytime and choose what you share."}</small></span></div>
      <div><span className="nc-profile-panel-icon" aria-hidden="true"><Zap size={22} /></span><span><strong>{"Instant updates"}</strong><small>{"Changes are saved to your account in real time."}</small></span></div>
      <Link to="/help"><span className="nc-profile-panel-icon" aria-hidden="true"><Headphones size={22} /></span><span><strong>{"Need help?"}</strong><small>{"Visit Help & FAQ for quick support."}</small></span></Link>
    </section>
  </section>;
  return stored ? page : <SkeletonScope label="Loading your profile">{page}</SkeletonScope>;
}

type SettingsSection = 'general' | 'notifications' | 'privacy' | 'account' | 'coins' | 'help' | 'about';
const SETTINGS_SECTIONS: Array<[SettingsSection, MessageKey, typeof Settings, MessageKey]> = [
  ['general', 'settings.section.general_title', Settings, 'settings.section.general_desc'],
  ['notifications', 'common.nav.notifications', Bell, 'settings.section.notifications_desc'],
  ['privacy', 'settings.section.privacy_title', Shield, 'settings.section.privacy_desc'],
  ['account', 'settings.section.account_title', UserRound, 'settings.section.account_desc'],
  ['coins', 'settings.section.coins_title', Wallet, 'settings.section.coins_desc'],
  ['help', 'settings.section.help_title', CircleHelp, 'settings.section.help_desc'],
  ['about', 'settings.section.about_title', FileText, 'settings.section.about_desc'],
];

function SettingsGroup({ icon: Icon, title, description, children, tone }: { icon: typeof Settings; title: string; description: string; children: React.ReactNode; tone?: 'danger' }) {
  return <section className={`nc-settings-group${tone === 'danger' ? ' is-danger' : ''}`} aria-label={title}>
    <header><span className="nc-settings-group-icon" aria-hidden="true"><Icon size={24} /></span><span><h3>{title}</h3><p>{description}</p></span></header>
    <div className="nc-settings-rows">{children}</div>
  </section>;
}

/** A row with an on/off switch. `note` explains a setting that cannot be changed (shown under the description). */
function SettingsToggle({ icon: Icon, title, description, checked, disabled, note, onClick }: { icon: typeof Settings; title: string; description: string; checked: boolean; disabled?: boolean; note?: string; onClick?: () => void }) {
  return <button type="button" className="nc-settings-row" aria-pressed={checked} disabled={disabled} onClick={onClick}>
    <span className="nc-settings-row-icon" aria-hidden="true"><Icon size={20} /></span>
    <span className="nc-settings-row-copy"><strong>{title}</strong><small>{description}</small>{note && <em className="nc-settings-note">{note}</em>}</span>
    <span className={`nc-settings-switch${checked ? ' on' : ''}`} aria-hidden="true"><i /></span>
  </button>;
}

/** `descriptionLang` / `descriptionDir` mark a description written in another language than the page (the language row shows each language's own name). */
function SettingsLink({ icon: Icon, title, description, descriptionLang, descriptionDir, to, onClick, tone, busy }: { icon: typeof Settings; title: string; description: string; descriptionLang?: string; descriptionDir?: 'ltr' | 'rtl'; to?: string; onClick?: () => void; tone?: 'danger'; busy?: boolean }) {
  const body = <><span className="nc-settings-row-icon" aria-hidden="true"><Icon size={20} /></span><span className="nc-settings-row-copy"><strong>{title}</strong><small lang={descriptionLang} dir={descriptionDir}>{description}</small></span><ChevronRight className="nc-settings-chevron" size={20} aria-hidden="true" /></>;
  const className = `nc-settings-row${tone === 'danger' ? ' is-danger' : ''}`;
  return to ? <Link className={className} to={to}>{body}</Link> : <button type="button" className={className} disabled={busy} onClick={onClick}>{body}</button>;
}

function SettingsInfo({ icon: Icon, title, description, paused }: { icon: typeof Settings; title: string; description: string; paused?: boolean }) {
  return <div className={`nc-settings-row is-info${paused ? ' is-paused' : ''}`}><span className="nc-settings-row-icon" aria-hidden="true"><Icon size={20} /></span><span className="nc-settings-row-copy"><strong>{title}</strong><small>{description}</small></span>{paused ? <span className="nc-settings-off">{"Off"}</span> : <Check className="nc-settings-check" size={18} aria-label={"On"} />}</div>;
}

const DEFAULT_COMMUNICATION: CommunicationSettings = { video_call_enabled: true, audio_call_enabled: true, chat_enabled: true };

function SettingsPage() {
  const t = englishText;
  const role = useDemoStore((state) => state.profile.role);
  const walletBalance = useWalletStore((state) => state.balance);
  const { signingOut, signOutNow } = useSignOut();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('section') as SettingsSection | null;
  const section: SettingsSection = SETTINGS_SECTIONS.some(([key]) => key === requested) ? requested! : 'general';
  const [inAppEnabled, setInAppEnabled] = useState<boolean | null>(null);
  const [exploreVisible, setExploreVisible] = useState(true);
  const [savingInApp, setSavingInApp] = useState(false);
  const [promoEnabled, setPromoEnabled] = useState<boolean | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);
  const [communication, setCommunication] = useState<CommunicationSettings | null>(null);
  const [savingCommunication, setSavingCommunication] = useState(false);
  // What the server last said; sent as `expected` so a stale page can never overwrite newer changes.
  const communicationBaseline = useRef<CommunicationSettings | null>(null);
  const [blockedCount, setBlockedCount] = useState<number | null>(null);
  const loadAccount = useCallback(() => { void customerApi.me().then(({ user }) => { setInAppEnabled(user.notifications_enabled); setExploreVisible(user.explore_visible !== false); const loaded = user.communication ?? DEFAULT_COMMUNICATION; communicationBaseline.current = loaded; setCommunication(loaded); }).catch(() => undefined); }, []);
  const loadPromo = useCallback(() => { void Promise.resolve(customerApi.notificationPreferences()).then((prefs) => { if (prefs && typeof prefs.promotional_notifications_enabled === 'boolean') setPromoEnabled(prefs.promotional_notifications_enabled); }).catch(() => undefined); }, []);
  const loadBlocked = useCallback(() => { void customerApi.blockedProfiles(1, 1).then(({ meta }) => setBlockedCount(meta.total)).catch(() => undefined); }, []);
  useRealtimeRefresh(['account', 'profile', 'safety'], () => { loadAccount(); loadBlocked(); });
  useEffect(() => { loadAccount(); loadBlocked(); loadPromo(); }, [loadAccount, loadBlocked, loadPromo]);
  useEffect(() => {
    // Changes made by the LUVZY team (notifications, Explore visibility) show without a reload even when realtime is down.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isRealtimeConnected()) loadAccount();
    }, LIVE_FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadAccount]);
  async function toggleInApp() {
    if (inAppEnabled === null || savingInApp) return;
    const next = !inAppEnabled;
    setInAppEnabled(next); setSavingInApp(true);
    try { await customerApi.preference(next); } catch { setInAppEnabled(!next); } finally { setSavingInApp(false); }
  }
  async function togglePromo() {
    if (promoEnabled === null || savingPromo) return;
    const next = !promoEnabled;
    setPromoEnabled(next); setSavingPromo(true);
    try { await customerApi.promotionalPreference(next); } catch { setPromoEnabled(!next); } finally { setSavingPromo(false); }
  }
  async function toggleCommunication(key: 'video_call_enabled' | 'audio_call_enabled' | 'chat_enabled') {
    if (communication === null || savingCommunication) return;
    const next: CommunicationSettings = key === 'video_call_enabled'
      ? { ...communication, video_call_enabled: !communication.video_call_enabled }
      : key === 'audio_call_enabled'
        ? { ...communication, audio_call_enabled: !communication.audio_call_enabled }
        : { ...communication, chat_enabled: !communication.chat_enabled };
    // At least one way to reach her must stay on.
    if (!next.video_call_enabled && !next.audio_call_enabled && !next.chat_enabled) return;
    const previous = communication;
    setCommunication(next); setSavingCommunication(true);
    try {
      const saved = await customerApi.setCommunication(next, communicationBaseline.current ?? undefined);
      communicationBaseline.current = saved.communication; setCommunication(saved.communication);
    } catch (cause) {
      const current = cause instanceof ApiRequestError && cause.status === 409 && cause.code === 'stale_settings' ? (cause.payload as { communication?: CommunicationSettings }).communication : undefined;
      if (cause instanceof ApiRequestError && cause.status === 409 && cause.code === 'stale_settings') {
        // request() already showed the server's `toast` when the response carried one; add ours only as a fallback.
        if (!(cause.payload as { toast?: unknown }).toast) showToast({ type: 'error', title: "Settings changed", message: cause.message });
        if (current) { communicationBaseline.current = current; setCommunication(current); } else { setCommunication(previous); loadAccount(); }
      } else setCommunication(previous);
    } finally { setSavingCommunication(false); }
  }
  const girl = role === 'girl';
  const chooseSection = (next: SettingsSection) => setSearchParams(next === 'general' ? {} : { section: next }, { replace: true });
  const [, titleKey, , descriptionKey] = SETTINGS_SECTIONS.find(([key]) => key === section)!;
  const navRef = useRef<HTMLElement>(null);
  // On phones the section menu scrolls sideways: keep the open section's pill in view.
  useEffect(() => { navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [section]);

  const visibleInExplore = <SettingsToggle key="explore" icon={UsersRound} title={"Visible in Explore"} description={exploreVisible ? "Show your profile to others in Explore." : "Your profile is hidden from Explore."} note={exploreVisible ? "Always on while your profile is complete" : "Hidden by the LUVZY team. Contact support to change this."} checked={exploreVisible} disabled />;
  const blocked = <SettingsLink key="blocked" icon={Ban} title={"Blocked profiles"} description={blockedCount === null ? "Manage the profiles you have blocked" : t('settings.blocked.hidden_count', { count: blockedCount })} to="/safety" />;
  const privacyPolicy = <SettingsLink key="policy" icon={FileText} title={"Privacy policy"} description={"Read how LUVZY handles personal information."} to="/privacy-policy" />;
  const inApp = <SettingsToggle key="inapp" icon={Bell} title={"In-app notifications"} description={inAppEnabled === false ? "Off: you will not get any notifications." : "Receive messages, connections, calls and updates."} checked={inAppEnabled === true} disabled={inAppEnabled === null || savingInApp} onClick={() => void toggleInApp()} />;
  const onlyOn = communication !== null && Object.values(communication).filter(Boolean).length === 1;
  const communicationRow = (key: 'video_call_enabled' | 'audio_call_enabled' | 'chat_enabled') => {
    const enabled = communication?.[key] ?? true;
    const verb = key === 'video_call_enabled' ? 'video call' : key === 'audio_call_enabled' ? 'audio call' : 'message';
    const label = key === 'video_call_enabled' ? 'Video calls' : key === 'audio_call_enabled' ? 'Audio calls' : 'Chat';
    const Icon = key === 'video_call_enabled' ? Video : key === 'audio_call_enabled' ? Phone : MessageCircle;
    const isLast = onlyOn && communication?.[key] === true;
    return <SettingsToggle key={key} icon={Icon} title={label} description={enabled ? `Boys can ${verb} you.` : key === 'chat_enabled' ? "Off: boys cannot message you. Past chats stay readable." : `Off: boys cannot ${verb} you.`} checked={enabled} disabled={communication === null || savingCommunication || isLast} note={isLast ? "Keep at least one way to reach you turned on." : undefined} onClick={() => void toggleCommunication(key)} />;
  };
  const callsAndChat = <SettingsGroup icon={Phone} title={"Calls and chat"} description={"Choose how boys can reach you."}>{[communicationRow('video_call_enabled'), communicationRow('audio_call_enabled'), communicationRow('chat_enabled')]}</SettingsGroup>;
  const help = <SettingsLink key="help" icon={CircleHelp} title={"Help center"} description={"FAQs, guides and support."} to="/help" />;
  const buyCoins = girl
    ? <SettingsLink key="coins" icon={Crown} title={"Host plans"} description={"Choose your plan and see what you earn from chats and calls."} to="/host-plans" />
    : <SettingsLink key="coins" icon={Coins} title={"Buy coins"} description={"Add coins to your wallet for calls, chats and more."} to="/wallet" />;
  const myProfile = <SettingsLink key="profile" icon={UserRound} title={"My profile"} description={"View and update your profile information."} to="/profile" />;
  const safetyCenter = <SettingsLink key="safety" icon={Shield} title={"Safety center"} description={"Block, report and stay safe while you connect."} to="/safety" />;
  const guidelines = <SettingsLink key="guidelines" icon={BookOpen} title={"Community guidelines"} description={"How we keep LUVZY respectful."} to="/community-guidelines" />;

  const groups: React.ReactNode = section === 'general' ? <>
    <SettingsGroup icon={Eye} title={"Privacy and Explore"} description={"Control your visibility and discovery."}>{[visibleInExplore, blocked, privacyPolicy]}</SettingsGroup>
    {girl && callsAndChat}
    <SettingsGroup icon={UserRound} title={"Account"} description={"Manage your account and app preferences."}>{[inApp, help, buyCoins, myProfile]}</SettingsGroup>
  </> : section === 'notifications' ? <>
    <SettingsGroup icon={Bell} title={"Your inbox"} description={"Turn all notifications on or off."}>{[inApp, <SettingsToggle key="promo" icon={Megaphone} title={"Promotional notifications"} description={"Offers and campaigns."} note={"Essential account and transaction notifications are not affected."} checked={promoEnabled === true} disabled={promoEnabled === null || savingPromo} onClick={() => void togglePromo()} />, <SettingsLink key="open" icon={Bell} title={"Open notifications"} description={"See everything sent to your inbox."} to="/notifications" />]}</SettingsGroup>
    <SettingsGroup icon={Check} title={inAppEnabled === false ? "Paused while notifications are off" : "What you are notified about"} description={inAppEnabled === false ? "Turn notifications on to get these again." : "Delivered to your inbox while notifications are on."}>
      <SettingsInfo paused={inAppEnabled === false} icon={MessageCircle} title={"Messages"} description={"New messages from your chats."} />
      <SettingsInfo paused={inAppEnabled === false} icon={Phone} title={"Calls"} description={"Missed audio and video calls."} />
      <SettingsInfo paused={inAppEnabled === false} icon={Heart} title={"Likes and interest"} description={"When someone likes you or shows interest."} />
      {!girl && <SettingsInfo paused={inAppEnabled === false} icon={Zap} title={"Online alerts"} description={"When a girl comes online."} />}
      <SettingsInfo paused={inAppEnabled === false} icon={Wallet} title={"Wallet and account"} description={"Coins, withdrawals and story reviews."} />
    </SettingsGroup>
  </> : section === 'privacy' ? <>
    <SettingsGroup icon={Eye} title={"Visibility"} description={"Choose how others see you."}>{[visibleInExplore]}</SettingsGroup>
    {girl && callsAndChat}
    <SettingsGroup icon={Shield} title={"Safety"} description={"Tools and rules that keep you safe."}>{[blocked, safetyCenter, guidelines, privacyPolicy]}</SettingsGroup>
  </> : section === 'account' ? <>
    <SettingsGroup icon={UserRound} title={"Profile"} description={"What others see about you."}>{[myProfile, <SettingsLink key="edit" icon={Pencil} title={"Edit profile"} description={"Update your introduction, city and interests."} to="/edit" />]}</SettingsGroup>
    <SettingsGroup icon={LockKeyhole} title={"Account access"} description={"Sign out or close your account."} tone="danger">
      <SettingsLink icon={LogOut} title={signingOut ? "Signing out…" : "Sign out"} description={"Return to the welcome screen."} busy={signingOut} onClick={() => void signOutNow()} />
      <SettingsLink icon={Trash2} title={"Delete account"} description={"Close your account and sign out."} to="/delete-account" tone="danger" />
    </SettingsGroup>
  </> : section === 'coins' ? <>
    <SettingsGroup icon={Wallet} title={"Coin wallet"} description={"Coins pay for calls, chats and Spotlight."}>
      <div className="nc-settings-row is-info"><span className="nc-settings-row-icon" aria-hidden="true"><Coins size={20} /></span><span className="nc-settings-row-copy"><strong>{"Coin balance"}</strong><small>{"Available for calls, chats and more."}</small></span><span className="nc-settings-balance">{walletBalance === null ? '—' : walletBalance.toLocaleString('en-IN')} {"coins"}</span></div>
      {buyCoins}
    </SettingsGroup>
    {girl && <SettingsGroup icon={Landmark} title={"Earnings"} description={"What you earn from calls and chats."}>{[<SettingsLink key="earnings" icon={Landmark} title={"Earnings and withdrawals"} description={"See your earnings and request a payout."} to="/earnings" />]}</SettingsGroup>}
  </> : section === 'help' ? <>
    <SettingsGroup icon={CircleHelp} title={"Get help"} description={"Find answers and stay safe."}>{[help, safetyCenter, guidelines]}</SettingsGroup>
  </> : <>
    <SettingsGroup icon={FileText} title={"About LUVZY"} description={"The rules and policies that apply to you."}>{[<SettingsLink key="terms" icon={FileText} title={"Terms of service"} description={"The agreement for using LUVZY."} to="/terms" />, privacyPolicy, guidelines]}</SettingsGroup>
  </>;

  return <section className="page nc-settings-page">
    <header className="nc-settings-hero">
      <div><span className="eyebrow">{"PREFERENCES"}</span><h1>{"Settings"}</h1><p>{"Control your profile, notifications, privacy and account."}</p></div>
      <div className="nc-settings-hero-art" aria-hidden="true"><span className="nc-settings-hero-glow" /><span className="nc-settings-hero-tile"><Settings size={64} strokeWidth={1.8} /></span><span className="nc-settings-hero-base" /></div>
    </header>
    <div className="nc-settings-layout">
      <nav ref={navRef} className="nc-settings-nav" aria-label={"Settings sections"}>
        {SETTINGS_SECTIONS.map(([key, label, Icon]) => <button key={key} type="button" className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined} onClick={() => chooseSection(key)}><Icon size={20} aria-hidden="true" />{t(label)}</button>)}
      </nav>
      <div className="nc-settings-content">
        <header className="nc-settings-content-head"><h2>{t(titleKey)}</h2><p>{t(descriptionKey)}</p></header>
        <div className="nc-settings-groups">{groups}</div>
      </div>
    </div>

  </section>;
}

/** Tiles at the top of the Safety center; each opens the matching section, help topic or guidelines. */
const SAFETY_PRINCIPLES: Array<{ icon: typeof Shield; title: MessageKey; text: MessageKey; to?: string; section?: string; action: MessageKey }> = [
  { icon: Shield, title: 'safety.center.consent.title', text: 'safety.principle.consent_text', to: '/help?topic=video', action: 'safety.principle.consent_action' },
  { icon: Heart, title: 'auth.landing.safety_item1_title', text: 'safety.principle.terms_text', section: 'blocked-profiles', action: 'safety.principle.terms_action' },
  { icon: MessageCircle, title: 'safety.principle.report_title', text: 'safety.principle.report_text', section: 'reporting', action: 'safety.principle.report_action' },
  { icon: Check, title: 'safety.principle.private_title', text: 'safety.principle.private_text', to: '/community-guidelines', action: 'safety.principle.private_action' },
];
type SafetyReportKind = 'user' | 'chat' | 'call' | 'story';
const SAFETY_REPORT_OPTIONS: Array<{ kind: SafetyReportKind; icon: typeof Shield; title: MessageKey; text: MessageKey }> = [
  { kind: 'user', icon: UserRound, title: 'safety.report_option.user_title', text: 'safety.report_option.user_text' },
  { kind: 'chat', icon: MessageCircle, title: 'safety.report_option.chat_title', text: 'safety.report_option.chat_text' },
  { kind: 'call', icon: Phone, title: 'safety.report_option.call_title', text: 'safety.report_option.call_text' },
  { kind: 'story', icon: SquarePlay, title: 'safety.report_option.story_title', text: 'safety.report_option.story_text' },
];
const SAFETY_TIPS: Array<{ icon: typeof Shield; title: MessageKey; text: MessageKey }> = [
  { icon: LockKeyhole, title: 'safety.tip.privacy_title', text: 'safety.tip.privacy_text' },
  { icon: UsersRound, title: 'safety.tip.know_title', text: 'safety.tip.know_text' },
  { icon: ShieldCheck, title: 'safety.tip.instincts_title', text: 'safety.tip.instincts_text' },
  { icon: Heart, title: 'safety.tip.respect_title', text: 'safety.tip.respect_text' },
];
const SAFETY_HELP_LINKS: Array<{ icon: typeof Shield; title: MessageKey; text: MessageKey; to: string }> = [
  { icon: BookOpen, title: 'common.nav.help_faq', text: 'safety.help_link.faq_text', to: '/help' },
  { icon: Layers3, title: 'common.footer.community_guidelines', text: 'safety.help_link.guidelines_text', to: '/community-guidelines' },
  { icon: Mail, title: 'safety.help_link.contact_title', text: 'safety.help_link.contact_text', to: '/contact-us' },
];
/** Blocked profiles shown on the page itself; the rest are in the "Manage blocked users" dialog. */
const BLOCKED_PREVIEW_COUNT = 3;
const BLOCKED_PAGE_SIZE = 20;
const safetyDate = (value: string | null | undefined) => (value ? formatDate(value, 'date') : '');

function SafetyPage() {
  const t = englishText;
  const [blocked, setBlocked] = useState<BlockedProfile[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [manageOpen, setManageOpen] = useState(false);
  const [reportKind, setReportKind] = useState<SafetyReportKind | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: number; name: string; context: string } | null>(null);
  // After the first load, refreshes (realtime events) are quiet: the list stays on screen and a failed refresh keeps it.
  const shownOnce = useRef(false);
  const errorRef = useRef(error);
  errorRef.current = error;
  // While "Manage blocked users" is open a refresh would cut the loaded pages back to the first one, so it waits.
  const manageOpenRef = useRef(manageOpen);
  manageOpenRef.current = manageOpen;
  const refreshWaiting = useRef(false);
  useRealtimeRefresh(['safety', 'profiles', 'explore', 'favorites', 'likes'], () => {
    if (manageOpenRef.current) { refreshWaiting.current = true; return; }
    setRefreshToken((token) => token + 1);
  });
  useEffect(() => {
    const controller = new AbortController();
    const quiet = shownOnce.current && !errorRef.current;
    if (!quiet) { setLoading(true); setError(''); }
    void customerApi.blockedProfiles(1, BLOCKED_PAGE_SIZE, controller.signal)
      .then(({ data, meta }) => { shownOnce.current = true; setBlocked(data); setTotal(meta.total ?? data.length); setError(''); setLoading(false); })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || quiet) return;
        setError(cause instanceof Error && cause.message ? cause.message : "Blocked profiles could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [refreshToken]);
  const closeManage = () => {
    setManageOpen(false);
    if (refreshWaiting.current) { refreshWaiting.current = false; setRefreshToken((token) => token + 1); }
  };
  /** Next page from how many are loaded, not a page number: each unblock moves later members up one place. */
  async function loadMore(current = blocked) {
    if (loadingMore) return;
    setLoadingMore(true);
    setActionError('');
    try {
      const { data, meta } = await customerApi.blockedProfiles(Math.floor(current.length / BLOCKED_PAGE_SIZE) + 1, BLOCKED_PAGE_SIZE);
      setBlocked((latest) => [...latest, ...data.filter((item) => !latest.some((existing) => blockKey(existing) === blockKey(item)))]);
      if (typeof meta.total === 'number') setTotal(meta.total);
    } catch (cause) {
      setActionError(cause instanceof Error && cause.message ? cause.message : "More blocked profiles could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }
  async function unblock(member: BlockedProfile) {
    if (unblocking !== null) return;
    setUnblocking(blockKey(member));
    setActionError('');
    const scope: BlockScope = member.scope === 'chat' ? 'chat' : 'all';
    try {
      await (scope === 'chat' ? customerApi.unblockProfile(member.id, 'chat') : customerApi.unblockProfile(member.id));
      const remaining = blocked.filter((item) => blockKey(item) !== blockKey(member));
      const left = Math.max(0, total - 1);
      setBlocked(remaining);
      setTotal(left);
      showToast(unblockedToast(member.name, scope));
      // The pressed button is gone: keep keyboard focus in the dialog or panel.
      window.requestAnimationFrame(() => (document.querySelector<HTMLElement>('.safety-dialog') ?? document.getElementById('blocked-profiles'))?.focus());
      if (!remaining.length && left > 0) void loadMore(remaining);
    } catch (cause) {
      setActionError(cause instanceof Error && cause.message ? cause.message : t('safety.page.unblock_failed', { name: member.name }));
    } finally {
      setUnblocking(null);
    }
  }
  const goToSection = (id: string) => {
    const section = document.getElementById(id);
    if (!section) return;
    section.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    section.focus({ preventScroll: true });
  };
  const blockedTotal = Math.max(total, blocked.length);
  const hasMore = blocked.length < total;
  const hiddenCount = Math.max(0, blockedTotal - BLOCKED_PREVIEW_COUNT);
  const blockedRows = (members: BlockedProfile[]) => members.map((member) => <BlockedProfileRow key={blockKey(member)} member={member} busy={unblocking !== null} unblocking={unblocking === blockKey(member)} onUnblock={() => void unblock(member)} />);

  return <section className="page nc-safety-page safety-center">
    <header className="safety-hero">
      <div className="safety-hero-copy"><span className="eyebrow">{"YOUR SAFETY"}</span><h1>{"Safety center"}</h1><p>{"Your privacy, respectful connections, and full control — for a safer, more positive experience on LUVZY."}</p></div>
      <SafetyHeroArt />
    </header>

    <div className="safety-principles">{SAFETY_PRINCIPLES.map(({ icon: Icon, title, text, to, section, action }, index) => {
      const body = <><span className="safety-icon-tile" aria-hidden="true"><Icon size={20} /></span><span className="safety-principle-title">{t(title)}</span><span className="safety-principle-text" id={`safety-tip-${index}`}>{t(text)}</span><span className="safety-principle-arrow" aria-hidden="true"><ChevronRight size={16} /></span></>;
      const label = { 'aria-label': t('safety.principle.aria', { title: t(title), action: t(action) }), 'aria-describedby': `safety-tip-${index}` };
      return to
        ? <Link key={title} className="safety-principle" to={to} {...label}>{body}</Link>
        : <button key={title} type="button" className="safety-principle" {...label} onClick={() => goToSection(section ?? '')}>{body}</button>;
    })}</div>

    <div className="safety-columns">
      <section className="safety-panel safety-blocked" id="blocked-profiles" tabIndex={-1} aria-labelledby="blocked-profiles-title">
        <header className="safety-panel-head"><Ban size={26} aria-hidden="true" /><div><h2 id="blocked-profiles-title">{"Blocked profiles"}</h2><p>{"Profiles you block won’t be able to view your profile, message you, or call you."}</p></div></header>
        <div className="safety-blocked-body">
          {loading ? <SkeletonScope label="Loading blocked profiles"><div className="safety-blocked-list">{blockedRows(skeletonBlocked(BLOCKED_PREVIEW_COUNT))}</div></SkeletonScope>
            : error ? <p className="muted-line" role="alert">{error} <button className="link" type="button" onClick={() => setRefreshToken((token) => token + 1)}>{"Try again"}</button></p>
            : blocked.length ? <>
              <div className="safety-blocked-list">{blockedRows(blocked.slice(0, BLOCKED_PREVIEW_COUNT))}</div>
              {hiddenCount > 0 && <p className="safety-blocked-more">{t('safety.page.blocked_more', { count: hiddenCount })}</p>}
            </>
            : hasMore ? <p className="muted-line" role="status">{"Loading blocked profiles…"}</p>
            : <div className="safety-blocked-empty"><span className="safety-empty-art" aria-hidden="true"><UserRoundX size={38} /></span><strong>{"No profiles blocked yet"}</strong><p>{"You haven’t blocked any profiles. If someone makes you uncomfortable, you can block them anytime."}</p></div>}
          {!loading && !error && <button type="button" className="safety-pill-button" onClick={() => setManageOpen(true)}>{"Manage blocked users"}{blockedTotal > 0 && <span className="safety-count">{blockedTotal}</span>}<ArrowRight size={15} /></button>}
          {actionError && !manageOpen && <p className="form-error" role="alert">{actionError}</p>}
        </div>
      </section>

      <section className="safety-panel safety-reporting" id="reporting" tabIndex={-1} aria-labelledby="reporting-title">
        <header className="safety-panel-head"><Flag size={26} aria-hidden="true" /><div><h2 id="reporting-title">{"Reporting"}</h2><p>{"Help keep LUVZY safe and respectful by reporting content or behaviour that goes against our guidelines."}</p></div></header>
        <div className="safety-report-grid">{SAFETY_REPORT_OPTIONS.map(({ kind, icon: Icon, title, text }) => <button key={kind} type="button" className="safety-report-tile" onClick={() => setReportKind(kind)}><Icon size={26} aria-hidden="true" /><strong>{t(title)}</strong><small>{t(text)}</small></button>)}</div>
      </section>
    </div>

    <section className="safety-panel safety-tips" aria-labelledby="safety-tips-title">
      <header className="safety-panel-head"><Sparkles size={26} aria-hidden="true" /><div><h2 id="safety-tips-title">{"Stay safe on LUVZY"}</h2><p>{"Simple tips to help you have a safer, more respectful experience."}</p></div></header>
      <ul className="safety-tip-grid">{SAFETY_TIPS.map(({ icon: Icon, title, text }) => <li key={title}><span className="safety-icon-tile"><Icon size={20} aria-hidden="true" /></span><span><strong>{t(title)}</strong><small>{t(text)}</small></span></li>)}</ul>
    </section>

    <section className="safety-panel safety-quick-help" aria-labelledby="safety-help-title">
      <div className="safety-quick-help-intro"><Headphones size={34} aria-hidden="true" /><div><h2 id="safety-help-title">{"Quick help"}</h2><p>{"Need more information or support? Explore the resources below."}</p></div></div>
      <nav className="safety-help-links" aria-label={"Safety help"}>{SAFETY_HELP_LINKS.map(({ icon: Icon, title, text, to }) => <Link key={to} to={to}><Icon size={24} aria-hidden="true" /><span><strong>{t(title)}</strong><small>{t(text)}</small></span><ChevronRight size={16} aria-hidden="true" /></Link>)}</nav>
    </section>

    {manageOpen && <BlockedProfilesDialog loading={loadingMore} hasMore={hasMore} error={actionError} onLoadMore={() => void loadMore()} onClose={closeManage}>{blocked.length ? blockedRows(blocked) : null}</BlockedProfilesDialog>}
    {reportKind && <SafetyReportPicker kind={reportKind} onClose={() => setReportKind(null)} onPick={(target) => { setReportKind(null); setReportTarget(target); }} />}
    {reportTarget && <ReportMemberDialog member={reportTarget} context={reportTarget.context} onClose={() => setReportTarget(null)} />}
  </section>;
}

/** The glowing shield in the Safety center header (decorative). */
function SafetyHeroArt() {
  return <div className="safety-hero-art" aria-hidden="true">
    <span className="safety-orbit" />
    <span className="safety-float is-phone"><Phone size={22} /></span>
    <span className="safety-float is-lock"><LockKeyhole size={22} /></span>
    <span className="safety-float is-user"><UserRound size={22} /></span>
    <span className="safety-float is-chat"><MessageCircle size={22} /></span>
    <svg className="safety-shield" viewBox="0 0 120 140" role="presentation">
      <defs>
        <linearGradient id="safety-shield-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c86cff" /><stop offset=".55" stopColor="#7b2bd6" /><stop offset="1" stopColor="#3b1371" /></linearGradient>
        <linearGradient id="safety-shield-edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd6ff" /><stop offset="1" stopColor="#b44dff" /></linearGradient>
      </defs>
      <path d="M60 6 106 22v38c0 34-20 58-46 72C34 118 14 94 14 60V22Z" fill="url(#safety-shield-fill)" stroke="url(#safety-shield-edge)" strokeWidth="4" strokeLinejoin="round" />
      <path d="M60 20 94 32v28c0 26-15 45-34 56-19-11-34-30-34-56V32Z" fill="#2a0d4d" fillOpacity=".55" stroke="#f3b6ff" strokeOpacity=".45" strokeWidth="1.5" />
      <path d="M60 92 40 72a12 12 0 0 1 17-17l3 3 3-3a12 12 0 0 1 17 17Z" fill="#ff8af0" stroke="#ffe3fb" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
    <span className="safety-glow-ring" />
  </div>;
}

/** Member photo, or their initial when there is none or it can't be shown (a blocked member's photo is not served). */
function SafetyAvatar({ name, photo }: { name: string; photo: string | null }) {
  const [failed, setFailed] = useState(false);
  return <span className="safety-avatar" aria-hidden="true">{photo && !failed ? <img src={photo} alt="" onError={() => setFailed(true)} /> : name.trim().charAt(0).toUpperCase()}</span>;
}

/** One row per member and kind of block: a member can be blocked for messages only and later on LUVZY. */
const blockKey = (member: BlockedProfile) => `${member.id}:${member.scope === 'chat' ? 'chat' : 'all'}`;

function BlockedProfileRow({ member, busy, unblocking, onUnblock }: { member: BlockedProfile; busy: boolean; unblocking: boolean; onUnblock: () => void }) {
  const t = englishText;
  const blockedOn = safetyDate(member.blocked_at);
  return <div ref={reveal} className="blocked-row">
    <SafetyAvatar name={member.name} photo={member.photo} />
    <span className="safety-blocked-name"><strong>{member.name}</strong>{(member.age || blockedOn) && <small>{[member.age ? `${member.age}` : '', blockedOn ? t('safety.row.blocked_on', { date: blockedOn }) : ''].filter(Boolean).join(' · ')}</small>}<small className="safety-block-scope">{member.scope === 'chat' ? "Messages only" : "Blocked on LUVZY"}</small></span>
    <button className="btn outline" type="button" aria-label={t('safety.row.unblock_aria', { name: member.name })} disabled={busy} onClick={onUnblock}>{unblocking ? "Unblocking…" : "Unblock"}</button>
  </div>;
}

function BlockedProfilesDialog({ loading, hasMore, error, onLoadMore, onClose, children }: { loading: boolean; hasMore: boolean; error: string; onLoadMore: () => void; onClose: () => void; children: React.ReactNode }) {
  const isGirl = useDemoStore((state) => state.profile.role === 'girl');
  useDialogAccessibility(true, onClose);
  return <ModalPortal onClick={onClose}><section className="dialog-card safety-dialog" role="dialog" aria-modal="true" aria-labelledby="blocked-dialog-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
    <button className="modal-close" aria-label={"Close blocked users"} onClick={onClose}><X /></button>
    <h2 id="blocked-dialog-title">{"Blocked users"}</h2>
    <p>{"Blocked members can’t view your profile, message you, or call you. Unblocking lets them find you again."}</p>
    {children ? <div className="safety-dialog-list">{children}</div> : hasMore ? <p className="muted-line" role="status">{"Loading…"}</p> : <div className="safety-dialog-empty"><strong>{"No one is blocked"}</strong><p><TextWithLinks k="safety.dialog.empty_text" params={{ block: <b>{"Block"}</b> }} /></p>{!isGirl && <Link className="safety-pill-button" to="/explore" onClick={onClose}>{"Explore profiles"} <ArrowRight size={15} /></Link>}</div>}
    {hasMore && children && <button className="link safety-show-more" type="button" disabled={loading} onClick={onLoadMore}>{loading ? "Loading…" : "Show more"}</button>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section></ModalPortal>;
}

type SafetyReportCandidate = { id: number; name: string; age: number | null; photo: string | null; detail: string; context: string };
const SAFETY_PICKER_COPY: Record<Exclude<SafetyReportKind, 'story'>, { title: MessageKey; text: MessageKey; empty: MessageKey }> = {
  user: { title: 'safety.report_option.user_title', text: 'safety.picker.user_text', empty: 'safety.picker.user_empty' },
  chat: { title: 'safety.report_option.chat_title', text: 'safety.picker.chat_text', empty: 'safety.picker.chat_empty' },
  call: { title: 'safety.report_option.call_title', text: 'safety.picker.call_text', empty: 'safety.picker.call_empty' },
};

/** Lets a member pick who to report from their own chats and calls; stories are reported from the story itself. */
function SafetyPickRow({ item, onPick }: { item: SafetyReportCandidate; onPick: (target: { id: number; name: string; context: string }) => void }) {
  const t = englishText;
  return <button type="button" className="safety-pick-row" aria-label={t('safety.picker.row_aria', { name: item.name, detail: item.detail })} onClick={() => onPick({ id: item.id, name: item.name, context: item.context })}>
        <SafetyAvatar name={item.name} photo={item.photo} />
        <span className="safety-blocked-name"><strong>{item.name}{item.age ? `, ${item.age}` : ''}</strong><small>{item.detail}</small></span>
        <ChevronRight size={16} aria-hidden="true" />
  </button>;
}

function SafetyReportPicker({ kind, onPick, onClose }: { kind: SafetyReportKind; onPick: (target: { id: number; name: string; context: string }) => void; onClose: () => void }) {
  const t = englishText;
  const [candidates, setCandidates] = useState<SafetyReportCandidate[]>([]);
  const [loading, setLoading] = useState(kind !== 'story');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useDialogAccessibility(true, onClose);
  useEffect(() => {
    if (kind === 'story') return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const chats = kind === 'call' ? Promise.resolve<SafetyReportCandidate[]>([]) : customerApi.chatConversations('', 1, controller.signal).then(({ data }) => data.filter((conversation) => !conversation.participant.deleted).map((conversation): SafetyReportCandidate => {
      const when = safetyDate(conversation.latest_message?.created_at ?? conversation.updated_at);
      return { id: conversation.participant.id, name: conversation.participant.name, age: conversation.participant.age, photo: conversation.participant.photo, detail: when ? englishText('safety.picker.chat_detail', { date: when }) : "Chat", context: englishText('safety.picker.chat_context', { name: conversation.participant.name }) };
    }));
    const calls = kind === 'chat' ? Promise.resolve<SafetyReportCandidate[]>([]) : customerApi.calls(1, 20, controller.signal).then(({ data }) => data.map((call): SafetyReportCandidate => {
      const when = safetyDate(call.created_at);
      const audio = call.type === 'audio';
      const label = audio ? "Audio call" : "Video call";
      const context = audio
        ? (when ? englishText('safety.picker.audio_context_on', { name: call.peer.name, date: when }) : englishText('safety.picker.audio_context', { name: call.peer.name }))
        : (when ? englishText('safety.picker.video_context_on', { name: call.peer.name, date: when }) : englishText('safety.picker.video_context', { name: call.peer.name }));
      return { id: call.peer.id, name: call.peer.name, age: call.peer.age, photo: call.peer.photo, detail: when ? englishText('safety.picker.call_detail', { label, date: when }) : label, context };
    }));
    void Promise.all([chats, calls]).then(([chatItems, callItems]) => {
      const items = [...chatItems, ...callItems];
      // "Report a user" lists each member once; chats and calls list each conversation or call.
      setCandidates(kind === 'user' ? items.filter((item, index) => items.findIndex((other) => other.id === item.id) === index).map((item) => ({ ...item, context: '' })) : items);
      setLoading(false);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error && cause.message ? cause.message : "This list could not be loaded.");
      setLoading(false);
    });
    return () => controller.abort();
  }, [kind, retry]);

  if (kind === 'story') return <ModalPortal onClick={onClose}><section className="dialog-card safety-dialog" role="dialog" aria-modal="true" aria-labelledby="report-picker-title" onClick={(event) => event.stopPropagation()}>
    <button className="modal-close" aria-label={"Close"} onClick={onClose}><X /></button>
    <h2 id="report-picker-title">{"Report a story"}</h2>
    <ol className="safety-steps"><li>{"Open the story from Home."}</li><li><TextWithLinks k="safety.picker.story_step_menu" params={{ menu: <b>⋯</b> }} /></li><li><TextWithLinks k="safety.picker.story_step_report" params={{ action: <b>{"Report story"}</b> }} /></li></ol>
    <p>{"Our moderation team reviews every story report."}</p>
    <Link className="safety-pill-button" to="/home" onClick={onClose}>{"Go to stories"} <ArrowRight size={15} /></Link>
  </section></ModalPortal>;

  const copy = SAFETY_PICKER_COPY[kind];
  return <ModalPortal onClick={onClose}><section className="dialog-card safety-dialog" role="dialog" aria-modal="true" aria-labelledby="report-picker-title" onClick={(event) => event.stopPropagation()}>
    <button className="modal-close" aria-label={"Close"} onClick={onClose}><X /></button>
    <h2 id="report-picker-title">{t(copy.title)}</h2>
    <p>{t(copy.text)}</p>
    {loading ? <SkeletonScope label="Loading"><div className="safety-dialog-list">{skeletonPickRows(5).map((item) => <SafetyPickRow key={item.id} item={item} onPick={noop} />)}</div></SkeletonScope>
      : error ? <p className="muted-line" role="alert">{error} <button className="link" type="button" onClick={() => setRetry((value) => value + 1)}>{"Try again"}</button></p>
      : candidates.length ? <div className="safety-dialog-list">{candidates.map((item, index) => <SafetyPickRow key={`${item.id}-${index}`} item={item} onPick={onPick} />)}</div>
      : <p className="muted-line">{t(copy.empty)}</p>}
  </section></ModalPortal>;
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty-state"><Heart size={26} /><h3>{title}</h3><p>{text}</p>{action}</div>;
}

export default App;
