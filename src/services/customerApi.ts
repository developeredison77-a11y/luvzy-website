import { apiBase } from '../config/env';
import type { MemberUploadLimits } from './uploadLimits';

/** A file served from the backend's public folder (e.g. `/images/default/man_036.webp`). */
export const backendAssetUrl = (path: string) => `${apiBase}/${path.replace(/^\//, '')}`;

export type ActionToast = { type: 'success' | 'info' | 'warning' | 'error'; title: string; message: string };

export function showToast(toast: ActionToast) {
  window.dispatchEvent(new CustomEvent<ActionToast>('luvzy:toast', { detail: toast }));
}

function dispatchActionToast(toast: unknown) {
  if (!toast || typeof toast !== 'object') return;
  const value = toast as Partial<ActionToast>;
  if (!['success', 'info', 'warning', 'error'].includes(value.type as string) || typeof value.title !== 'string' || typeof value.message !== 'string') return;
  window.dispatchEvent(new CustomEvent<ActionToast>('luvzy:toast', { detail: value as ActionToast }));
}

/** `host_terms` as the API returns it for a girl: `required` until she accepts `current_version`. */
export type HostTermsPayload = { status: 'accepted' | 'required'; current_version: string; accepted_version: string | null; accepted_at: string | null };
/** `member_terms` as the API returns it: acceptance of the current Terms of Service and Community Guidelines. */
export type MemberTermsVersion = { current_version: string; accepted_version: string | null };
export type MemberTermsPayload = { status: 'accepted' | 'required'; terms_of_service: MemberTermsVersion; community_guidelines: MemberTermsVersion };
/** How a girl lets boys reach her: video, audio or chat. All true by default. */
export type CommunicationSettings = { video_call_enabled: boolean; audio_call_enabled: boolean; chat_enabled: boolean };
export type Customer = { id: number; name: string; email: string | null; profile_type: 'boy' | 'girl' | null; date_of_birth: string | null; age_check?: 'required' | 'restricted' | null; city: string | null; photo?: string | null; notifications_enabled: boolean; /** False when the LUVZY team has hidden the member from Explore. */ explore_visible?: boolean; /** `pending`: a girl waiting for the LUVZY team to verify her profile (older APIs omit it). */ verification_status?: 'verified' | 'pending'; /** Set while the account is locked: `deactivated` (closed or suspended) or `unverified` (the LUVZY team removed the verification). Null when not locked (older APIs omit it). */ account_lock?: 'deactivated' | 'unverified' | null; /** Host Terms acceptance: null for boys (and older APIs omit it). */ host_terms?: HostTermsPayload | null; /** Absent on an older API: treated as accepted. */ member_terms?: MemberTermsPayload | null; /** Girls choose how boys can reach them; null for boys (and older APIs omit it). */ communication?: CommunicationSettings | null; };
export type ProfileImageReviewStatus = { status: 'approved' | 'pending' | 'rejected'; reason: string | null; submitted_at: string | null; reviewed_at: string | null; photo: string | null; upload_limits?: MemberUploadLimits };
export type NotificationCategory = 'matches' | 'chats' | 'calls' | 'system';
export type NotificationTab = 'all' | NotificationCategory;
export type InboxNotification = {
  id: number; title: string; message: string; type?: string | null; data?: Record<string, unknown> | null; read_at: string | null; created_at: string;
  /** The Notifications page tab it belongs to. */
  category?: NotificationCategory;
  /** The member it is about (came online, liked you, messaged or called you), only when you may open their profile. */
  person?: ExploreProfileRecord | null;
  /** Optional picture (URL) sent with the notification. */
  image?: string | null;
  /** Internal path the notification opens (already allowlisted by the server). */
  link?: string | null;
  template_key?: string | null;
  expires_at?: string | null;
};
export type NotificationPreferences = { notifications_enabled: boolean; promotional_notifications_enabled: boolean };
export type NotificationsPageResponse = { data: InboxNotification[]; meta: { unread_count: number; current_page: number; last_page: number; counts?: Partial<Record<NotificationTab, number>> } };
/** `scope`: 'chat' for a messages-only block, 'all' (or absent on an older API) for a block on LUVZY. */
export type BlockScope = 'chat' | 'all';
export type BlockedProfile = { id: number; name: string; age: number | null; photo: string | null; blocked_at: string; scope?: BlockScope };
export type BlockedProfilesPage = { data: BlockedProfile[]; meta: { current_page: number; last_page: number; per_page: number; total: number } };
export type SafetyReportCategory = 'spam' | 'harassment' | 'impersonation' | 'inappropriate_content' | 'other'
  | 'minor_involved' | 'child_exploitation' | 'csam' | 'grooming_solicitation' | 'serious_safety' | 'offline_meeting_solicitation';
export type SafetyReportInput = {
  user_id: number; category: SafetyReportCategory; details?: string; block?: boolean;
  /** Report from a chat: the messages (sent by the other member, at most 20) to attach, and how far to block. */
  conversation_id?: number; message_ids?: number[]; block_scope?: 'chat' | 'all';
  /** Report on a story comment; `user_id` is its author. */
  source?: 'story_comment'; story_comment_id?: number;
};
export type SafetyReportResult = { data: { id: number; status: string; created_at: string }; duplicate: boolean; blocked: boolean };
export type HomeProfileUpdate = { date_of_birth: string; city: string; bio?: string; occupation?: string; interests?: string[] };
export type HomeProfile = {
  id: number; name: string; age: number | null; city: string; bio: string; work: string;
  interests: string[]; photo: string | null; role: 'boy' | 'girl'; online: boolean; verified: boolean;
  /** Website handle for links, e.g. "meera-nair-k7x9q2mb" (/u/…, /chats/…). */
  handle?: string;
  /** Own profile of a girl only; absent on an older API (treat as unknown). */
  call_readiness?: { ready: boolean; reason: 'no_device' | 'notifications_denied' | 'call_alerts_blocked' | null } | null;
};
export type SpotlightProfileResponse = { data: HomeProfile | null };
export type SpotlightSettings = { enabled: boolean; visible: boolean; pricing: { one_day: number; three_day: number; seven_day: number; custom_per_day: number }; minimum_days: number; maximum_days: number; advance_days: number; timezone: string; cancellation_policy: string; /** False for girls: the LUVZY team picks the featured girls. */ can_book?: boolean };
export type SpotlightBooking = { reference: string; gender_category: 'boy' | 'girl'; dates: string[]; day_count: number; package: string; coins_charged: number; pricing_snapshot: Record<string, unknown>; status: 'confirmed' | 'cancelled'; payment_status: 'paid' | 'refunded' | 'complimentary'; created_at: string | null };
export type SpotlightQuote = { dates: string[]; day_count: number; package: string; coins: number; daily_rate: number; discount_coins: number; balance: number; missing_coins: number; remaining_balance: number; pricing_snapshot: Record<string, unknown> };
export type SpotlightAvailability = { gender_category: 'boy' | 'girl'; data: { date: string; status: 'available' | 'reserved' | 'blocked' | 'past' | 'outside_window' }[] };
export type ActiveProfile = {
  /** Member id and website handle (/u/{handle}); the profile page link needs one of them. */
  id?: number | null; handle?: string | null;
  profile_key: string; name: string; age: number | null; photo: string | null;
  online: true; verified: boolean; liked: boolean; interested: boolean;
  is_paid_host?: boolean; chat_message_limit?: number | null; chat_coins_per_package?: number | null;
  host_call_plan?: { id: number; name: string; chat_message_limit: number; chat_coins_per_package: number; audio_coins_per_minute: number; video_coins_per_minute: number } | null;
  video_call_enabled: boolean; audio_call_enabled: boolean; chat_enabled: boolean;
  coins_per_minute_video: number | null; coins_per_minute_audio: number | null;
};
export type ActiveProfilesResponse = { data: ActiveProfile[]; online_count: number };
/** A host plan a girl can choose: what members pay her, and what she earns (paise) per unit. */
export type HostPlan = {
  id: number; name: string; slug: string; description: string | null; is_default?: boolean;
  chat_message_limit: number; chat_coins_per_package: number; audio_coins_per_minute: number; video_coins_per_minute: number;
  commission_percentage?: string;
  /** Lifetime completed withdrawals (paise) she needs before she may use this plan; absent on an older API. */
  minimum_lifetime_withdrawal_minor?: number;
  /** false: not unlocked yet. Absent on an older API: treated as unlocked (the server stays the authority). */
  eligible?: boolean;
  earnings_paise?: { chat_package: number; audio_minute: number; video_minute: number };
};
/** `selected_at` null: the default plan from sign-up (not her own choice). `next_change_at` null: she can change now. */
/** One message in a member's contact request chat with the LUVZY team. */
export type SupportMessage = { id: number; mine: boolean; sender: string; body: string; created_at: string | null; read_at: string | null };
export type SupportRequestStatus = 'open' | 'resolved';
/** A contact request in the member's list (/contact-us). `replied`: the team wrote last. */
/** Topics on /contact-us (stored with the request). */
export type SupportTopic = 'account' | 'coins' | 'earnings' | 'host_plan' | 'safety' | 'technical';
/** `reference` (SR-XXXXXXXX) addresses a request in URLs and the API; members never see its database id. */
export type SupportRequestSummary = { reference: string; subject: string; topic: SupportTopic | null; status: SupportRequestStatus; unread_count: number; replied: boolean; last_message: string | null; last_message_at: string | null; created_at: string | null };
export type SupportThread = { reference: string; subject: string; topic: SupportTopic | null; status: SupportRequestStatus; unread_count: number; created_at: string | null; messages: SupportMessage[] };
export type CurrentHostPlan = { plan: HostPlan | null; selected_at: string | null; lifetime_withdrawn_minor?: number; change_interval_days?: number; next_change_at?: string | null };
export type FavoriteProfile = {
  /** Numeric member id used for `/home/profile/:id`; `null` (with `can_open: false`) when the profile cannot be opened, absent on an older API. */
  id?: number | null; handle?: string | null; can_open?: boolean; profile_key: string; name: string; age: number | null; city: string;
  photo: string | null; online: boolean; verified: boolean; role: 'boy' | 'girl';
};
export type RandomCallProfile = {
  profile_key: string; name: string; age: number; photo: string; coins_per_minute_video: number | null; coins_per_minute_audio: number | null; is_paid_host?: boolean;
};
export type RandomCallProfilesResponse = {
  data: RandomCallProfile[]; mode: 'video' | 'audio'; minimum_coins_per_minute: number | null;
  minimum_coins_per_minute_video?: number | null; minimum_coins_per_minute_audio?: number | null;
};
/** One member's profile page. The contact fields (how the member can be reached, a paid host's rates) are absent on older APIs. */
export type HomeProfileDetail = {
  data: HomeProfile & Partial<Pick<ExploreProfileRecord, 'available_actions' | 'video_coins_per_minute' | 'audio_coins_per_minute' | 'host_call_plan'>>;
  liked: boolean; interest_sent: boolean;
};
export type ExploreProfileRecord = HomeProfile & {
  available_actions: Array<'video' | 'audio' | 'chat'>;
  video_coins_per_minute: number;
  audio_coins_per_minute: number;
  host_call_plan: ActiveProfile['host_call_plan'];
  /** My own like / interest for this member (older APIs omit them). */
  liked?: boolean;
  interest_sent?: boolean;
  /** When an admin approved it; null while pending or rejected. */
  approved_at?: string | null;
  /** The admin's reason, only on my own rejected stories. */
  rejection_reason?: string | null;
};
/** A member who liked the signed-in member or showed interest in them (GET /home/likes-received). */
export type ReceivedLikeProfile = HomeProfile & {
  liked_you: boolean;
  interested_in_you: boolean;
  /** When they last liked or showed interest (ISO 8601). */
  received_at: string | null;
  /** Whether the signed-in member has liked them or shown interest in them too. */
  liked_back: boolean;
};
export type ReceivedLikesResponse = { data: ReceivedLikeProfile[]; meta: { current_page: number; last_page: number; total: number } };
export type ExploreProfilesResponse = {
  data: ExploreProfileRecord[];
  meta: { current_page: number; last_page: number; total: number };
  filters: { cities: string[]; interests: string[] };
};
export type HostEarningsMetric = { amount: string | null; previous_period_amount: string | null; growth_percentage: number | null; status: 'available' | 'unavailable' };
export type HostEarningsOverview = {
  currency: string; withdrawable_balance: string | null; available_balance: string | null;
  pending_earnings: string | null; reserved_withdrawals: string | null; lifetime_earnings: string | null;
  total_withdrawn: string | null; earnings_data_available: boolean; coin_display: string | null;
  /** Rupees actually paid to her (after fees); null on an older API. */
  total_paid_out: string | null;
  /** Legacy hold fields: since 2026-12-21 earnings are withdrawable at once, so pending is "0.00" and the release date null. `earnings_hold_days` is the informational payout window. */
  pending_next_release_at?: string | null; earnings_hold_days?: number | null;
  /** Informational payout window in days (not a withdrawal restriction). */
  payout_target_days?: number | null;
  withdrawal: { minimum_amount: string | null; currency: string; is_eligible: boolean };
};
export type HostEarningsStatistics = {
  currency: string; basis: string; earnings_data_available: boolean;
  today: HostEarningsMetric; this_week: HostEarningsMetric; this_month: HostEarningsMetric;
};
export type HostEarningsChart = {
  period: '7d' | '30d' | 'month'; currency: string; granularity: 'day';
  earnings_data_available: boolean; total_earnings: string | null;
  points: { date: string; label: string; earnings_amount: string | null }[];
};
export type HostWithdrawalEligibility = {
  is_eligible: boolean; minimum_withdrawal: string | null; withdrawable_balance: string | null;
  maximum_withdrawal: string | null; currency: string;
  /** Legacy hold field: always "0.00" since earnings became withdrawable at once (2026-12-21). */
  pending_balance?: string | null; pending_next_release_at?: string | null; earnings_hold_days?: number | null;
  /** Rupees held while a referral or payment review runs; already excluded from withdrawable_balance. */
  referral_review_balance?: string | null;
  checks: { key: string; label: string; passed: boolean }[]; blocking_reasons: string[];
  /** All zero means no fee (also the default for an older API). */
  withdrawal_fee: HostWithdrawalFee;
  /** Set when the server sent no `withdrawal_fee` block, so the zeros above are defaults and are not echoed back. */
  withdrawal_fee_missing?: boolean;
};
export type HostWithdrawalFee = { service_fee_basis_points: number; service_fee_percent: string; handling_charge: string; rounding: string };
export type HostPayoutAccount = {
  id: number; bank_name: string; account_holder_name: string; masked_account_number: string;
  ifsc_code: string; verification_status: 'pending' | 'verified' | 'rejected'; verified_at: string | null;
};
export type HostWithdrawalRecord = {
  id: number; reference: string; amount: string; currency: string;
  /** `gross_amount` equals `amount`; `net_amount` is what she receives. */
  gross_amount: string; service_fee_percent: string; service_fee_amount: string; handling_charge_amount: string; net_amount: string; fee_applied: boolean;
  /** `completed` carries `completed_at` and `settlement_reference`; `failed` means the payout failed and the funds were returned. */
  status: string;
  requested_at: string | null; processed_at: string | null; completed_at: string | null;
  settlement_reference: string | null; payout_method: { bank_name: string; masked_account_number: string } | null;
  rejection_reason: string | null;
  /** Optional admin note for a rejected or failed request. */
  host_message?: string | null; cancelled_at?: string | null;
  /** Informational target (request date + payout target days); never a deadline. */
  suggested_payout_at?: string | null;
  /** Only an explicit `true` shows the cancel button (an older API omits it). */
  can_cancel?: boolean;
};
export type HostWithdrawalPage = { data: HostWithdrawalRecord[]; current_page: number; last_page: number; total: number };
export type HostEarningsApiResponse<T> = { data: T };

/** A request from before the service fee (or an older API) has no fee: she receives the whole amount. */
export function normaliseHostWithdrawal(record: HostWithdrawalRecord): HostWithdrawalRecord {
  return {
    ...record,
    gross_amount: record.gross_amount ?? record.amount,
    service_fee_percent: record.service_fee_percent ?? '0.00',
    service_fee_amount: record.service_fee_amount ?? '0.00',
    handling_charge_amount: record.handling_charge_amount ?? '0.00',
    net_amount: record.net_amount ?? record.amount,
    fee_applied: record.fee_applied === true,
  };
}
export function normaliseHostWithdrawalEligibility(eligibility: HostWithdrawalEligibility): HostWithdrawalEligibility {
  const fee: Partial<HostWithdrawalFee> = eligibility.withdrawal_fee ?? {};
  return {
    ...eligibility,
    withdrawal_fee_missing: !eligibility.withdrawal_fee,
    withdrawal_fee: {
      service_fee_basis_points: Number.isSafeInteger(fee.service_fee_basis_points) ? Math.max(0, fee.service_fee_basis_points as number) : 0,
      service_fee_percent: fee.service_fee_percent ?? '0.00',
      handling_charge: fee.handling_charge ?? '0.00',
      rounding: fee.rounding ?? 'half_up_paise',
    },
  };
}
export function normaliseHostEarningsOverview(overview: HostEarningsOverview): HostEarningsOverview {
  return { ...overview, total_paid_out: overview.total_paid_out ?? null };
}
const withdrawalResponse = (response: HostEarningsApiResponse<HostWithdrawalRecord>) => ({ ...response, data: normaliseHostWithdrawal(response.data) });
export type HomeStoryComment = {
  id: number; parent_id: number | null; body: string; created_at: string; can_delete: boolean;
  reply_count: number; author: { id: number; name: string };
};
export type HomeStory = {
  id: number; user_id: number;
  /** `can_open`: whether this member's profile page (and Send interest) is available to me. */
  author: HomeProfile & { can_open?: boolean }; caption: string | null;
  media_type: 'image' | 'video'; media_url: string; status: 'pending' | 'approved' | 'rejected' | 'removed' | 'hidden' | 'expired';
  created_at: string | null; published_at: string | null; expires_at: string | null; is_mine: boolean;
  is_following: boolean; viewed: boolean; view_count: number; reaction: string | null; reaction_count: number; comment_count: number;
  /** Whether I have sent interest to this story's owner (same interest as the profile page). */
  interest_sent?: boolean;
  /** When an admin approved it; null while pending or rejected. */
  approved_at?: string | null;
  /** The admin's reason, only on my own rejected stories. */
  rejection_reason?: string | null;
};
export type HomeStoryPage = { data: HomeStory[]; next_cursor: string | null };
export type HomeStoryCommentPage = { data: { data: HomeStoryComment[]; current_page: number; last_page: number; total: number } };
export type HomeStorySettings = {
  enabled: boolean; comments_enabled: boolean; reactions_enabled: boolean;
  /** False only for a member who may not use stories (a saved date of birth under 18). */
  eligible?: boolean;
  /** Effective server upload limits; optional so an older API response still works. */
  max_image_bytes?: number; max_video_bytes?: number; max_video_seconds?: number;
  /** Accepted formats and sizes (the same values as the flat fields above); absent on an older API. */
  upload_limits?: MemberUploadLimits;
};
export type HomeStoryUploadResult = { data: HomeStory; moderation_status?: string; video_duration_seconds?: number | null };
export type HomeSnapshot = {
  profile: HomeProfile; profile_complete: boolean; people: HomeProfile[]; liked_ids: number[]; interests_sent: number[];
  interested_people: HomeProfile[]; following_ids: number[]; stories: HomeStory[];
  posts?: unknown[]; wallet_coins: number; people_count: number; online_count: number; interest_count: number;
};
export type ChatParticipant = {
  id: number; handle?: string; name: string; role: 'boy' | 'girl'; age: number | null; photo: string | null;
  /** The member deleted their account: the thread is read-only. Absent on an older API. */
  deleted?: boolean;
  audio_call_enabled: boolean; video_call_enabled: boolean; audio_coins_per_minute: number; video_coins_per_minute: number;
  /** Absent on an older API. */
  online?: boolean; last_seen_at?: string | null;
};
export type ChatAllowance = {
  unlimited: boolean; remaining: number | null; limit_reached: boolean; warning_threshold: number;
  extension: { messages: number; coins: number; plan_name: string; wallet_balance: number } | null;
  /** What one message package costs now (a boy, active plan); null otherwise. */
  package: { messages: number; coins: number } | null;
  wallet_balance: number;
  /** Pay-on-completion (absent on an older API): a pack is charged when its last message is sent. `messages_until_charge` = messages sendable before that one, `next_charge_coins` = its price, `can_afford_next_charge` = the balance covers it. */
  messages_until_charge?: number | null; next_charge_coins?: number | null; can_afford_next_charge?: boolean | null;
  /** Coin spending is paused on the account (a payment review): adding coins does not help. */
  spending_paused?: boolean | null;
  /** A boy whose next pack cannot start (coin spending paused): with no open pack `remaining` is 0 and sending answers 422 on `coins`. */
  pack_start_blocked?: boolean | null;
  /** Absent on an older API: `blocked` says who stopped messages, `block_scope` is 'chat' for a messages-only block. */
  can_send?: boolean; blocked?: null | 'by_me' | 'by_them'; block_scope?: null | 'chat';
  /** Set when the girl's chat switch is off: 'by_me' = I turned it off, 'by_them' = she did. Past messages stay readable; nobody can send. */
  chat_off?: null | 'by_me' | 'by_them';
};
/** `delivered_at`: reached the other member's app or site (two grey ticks); `read_at`: they opened the chat (two blue ticks). */
export type ChatMessageRecord = { id: number; sender_id: number; body: string; /** Erased with its sender's account; `body` is then empty. */ removed?: boolean; mine: boolean; read_at: string | null; delivered_at?: string | null; created_at: string };
export type ChatConversation = {
  id: number; participant: ChatParticipant; latest_message: ChatMessageRecord | null;
  unread_count: number; updated_at: string | null; read_through_id: number | null; read_through_at: string | null;
  /** My messages up to this id have been delivered (absent on an older API). */
  delivered_through_id?: number | null; messaging: ChatAllowance;
};
export type ChatConversationPage = { data: ChatConversation[]; current_page: number; last_page: number; total: number };
export type ChatMessagesPage = { data: ChatMessageRecord[]; has_more: boolean; next_before_id: number | null; next_after_id: number | null };

export type PageMeta = { current_page: number; last_page: number; per_page: number; total: number };
/** Whole-wallet totals for the Wallet Insights row. */
export type WalletInsightsSummary = { total_added: number; total_spent: number; transactions: number };
export type WalletPaymentsInfo = {
  enabled: boolean; provider: string | null; mode: 'test' | 'live' | null; dummy_enabled: boolean;
  /** Absent on an older API. */
  platform?: 'website' | 'android' | 'ios';
  unavailable_reason?: null | 'disabled' | 'not_configured' | 'platform_disabled' | 'billing_not_enrolled';
};
export type WalletSummary = { balance: number; unit: string; payments: WalletPaymentsInfo };
export type CoinPackage = {
  id: number; code: string; name: string; coins: number; bonus_coins: number; total_coins: number;
  price_minor: number; price: string; currency: string; label: string | null;
  /** Admin-uploaded coin art (absolute URL). Null or absent on an older API: use the built-in tier art. */
  image_url?: string | null;
};
export type WalletTransaction = {
  id: string; direction: 'credit' | 'debit'; coins: number; balance_after: number | null;
  type: 'purchase' | 'refund' | 'call' | 'chat' | 'spotlight' | 'adjustment' | 'other'; description: string; created_at: string;
};
export type WalletOrderStatus = 'created' | 'processing' | 'paid' | 'failed' | 'expired' | 'refunded' | 'partially_refunded';
export type WalletOrder = {
  id: number; status: WalletOrderStatus; package_name: string; coins: number; amount_minor: number; price: string;
  currency: string; created_at: string; paid_at: string | null; failure_reason: string | null; refunded_minor?: number | null;
};
export type RazorpayCheckoutPayload = {
  key: string; order_id: string; amount: number; currency: string; name: string; description: string;
  prefill?: { name?: string; contact?: string; email?: string }; notes?: Record<string, string>;
};
export type RazorpayPaymentResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
export type RazorpayFailureReport = { reason: 'cancelled' | 'failed'; code?: string | null; description?: string | null; razorpay_payment_id?: string | null };
export type CallType = 'audio' | 'video';
export type CallStatus = 'ringing' | 'ongoing' | 'ended' | 'rejected' | 'missed' | 'cancelled' | 'failed';
export type CallEndReason = 'hangup' | 'insufficient_balance' | 'connection_lost' | 'timeout' | 'rejected' | 'cancelled' | 'blocked' | 'ineligible' | 'admin_ended';
export type CallPeer = { id: number; handle?: string; name: string; age: number | null; photo: string | null; role: 'boy' | 'girl'; call_options?: { audio: boolean; video: boolean } | null };
export type CallPayload = {
  id: number; type: CallType; mode: 'direct' | 'random'; status: CallStatus; direction: 'incoming' | 'outgoing'; peer: CallPeer;
  rate_coins_per_minute: number; is_billable: boolean; billed_minutes: number; coins_charged: number;
  created_at: string; ring_expires_at: string | null; answered_at: string | null; ended_at: string | null;
  duration_seconds: number; end_reason: CallEndReason | null;
  billing?: { balance: number; funded_until: string | null; seconds_remaining: number | null; low_balance: boolean } | null;
  earnings?: { paise: number; amount: string } | null;
  rating?: CallRatingState | null;
};
/** Present on an ended call once the boy may rate it: `can_rate` is true while the rating window is open. */
export type CallRatingState = { can_rate: boolean; rated?: boolean; stars?: number | null };
export type HostRating = {
  call_id: number; stars: number; comment: string | null; created_at: string; call_type: CallType; duration_seconds: number;
  rater: { name: string; photo: string | null } | null;
};
export type ReferralStatus = 'in_progress' | 'reward_earned' | 'under_review' | 'not_eligible' | 'reversed';
export type ReferredFriend = { id: number; name: string; joined_at: string; spent_minor: number; progress_percent: number; status: ReferralStatus };
export type ReferralRewardEntry = { id: number; referral_id: number; name: string; coins: number; status: string; at: string };
export type ReferralsSummary = {
  code: string;
  share_url: string;
  qr: { size: number; rows: string[] };
  program: { threshold_minor: number; reward_coins: number; currency: string };
  totals: { invited: number; qualified: number; coins_earned: number };
  referrals: { data: ReferredFriend[]; current_page: number; last_page: number; per_page: number; total: number };
  rewards: ReferralRewardEntry[];
};
export type HostRatingsSummary = { average: number | null; total: number; distribution: Record<string, number> };
export type HostRatingsPage = { summary: HostRatingsSummary; data: HostRating[]; meta: PageMeta };
export type RtcPayload = { app_id: string; channel: string; uid: number; token: string; expires_at: string };
export type CallConfig = { enabled: boolean; app_id: string | null; ring_timeout_seconds: number; heartbeat_interval_seconds: number };
/** `random: true` with a `profile_key` places a random-mode call to the host the member was shown on the match step. */
export type StartCallInput = { type: CallType; callee_id?: number; profile_key?: string; random?: boolean };
export type CallPage = { data: CallPayload[]; meta: PageMeta };

function xsrfToken(): string | undefined {
  const entry = document.cookie.split('; ').find((item) => item.startsWith('XSRF-TOKEN='));
  return entry ? decodeURIComponent(entry.slice('XSRF-TOKEN='.length)) : undefined;
}

export const SESSION_ENDED_EVENT = 'luvzy:session-ended';
export const ACCOUNT_INACTIVE_MESSAGE = 'Your account is not active.';
/** Fired when the API answers 403 `verification_pending`, `host_terms_required`, `account_deactivated`, `account_unverified`, `date_of_birth_required` or `age_restricted`: the member must be re-checked (waiting for verification, Host Terms to accept, or the account is locked). */
export const VERIFICATION_PENDING_EVENT = 'luvzy:verification-pending';
/** Fired when the API answers 403 `terms_acceptance_required`; `detail` is its `member_terms`. */
export const MEMBER_TERMS_REQUIRED_EVENT = 'luvzy:member-terms-required';
/** 403 codes of the server's 18+ check. */
const isAgeCheckCode = (code: unknown) => code === 'date_of_birth_required' || code === 'age_restricted';
function announceTermsRequired(body: { member_terms?: unknown }) {
  window.dispatchEvent(new CustomEvent(MEMBER_TERMS_REQUIRED_EVENT, { detail: body.member_terms }));
}

let accountClosing = false;
let heldSessionEnd = false;
/**
 * True while this device is closing its own account. The server pushes a session-ended event to every device of the
 * member, including this one, and that push can arrive before the deletion response; the listener holds it meanwhile.
 */
export const isAccountClosing = () => accountClosing;
export function setAccountClosing(value: boolean) {
  accountClosing = value;
  if (value) heldSessionEnd = false;
}
/** Records a session end that arrived while this device was closing its own account. */
export function holdSessionEnd() { heldSessionEnd = true; }
/** Whether a session end was held during the closure; clears it. A failed closure replays it, a successful one drops it. */
export function takeHeldSessionEnd() {
  const held = heldSessionEnd;
  heldSessionEnd = false;
  return held;
}

/** A 401 means the server no longer accepts this session (expired, or the account was suspended or closed). */
function announceSessionEnded(message: string, code = '') {
  window.dispatchEvent(new CustomEvent<{ message: string; code: string }>(SESSION_ENDED_EVENT, { detail: { message, code } }));
}

/**
 * Identical GETs that are in flight at the same time share one network request (React StrictMode's double effects,
 * sibling sections asking for the same data). The entry is dropped when the request settles, and any completed write
 * clears them all so a read started after a mutation is never answered with data from before it.
 * Only for calls without a caller-owned AbortSignal: one consumer's abort must not reject the others.
 */
const sharedReads = new Map<string, Promise<unknown>>();
function sharedRead<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = sharedReads.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise: Promise<T> = load().finally(() => { if (sharedReads.get(key) === promise) sharedReads.delete(key); });
  sharedReads.set(key, promise);
  return promise;
}

/** `quiet`: never show the server's action toast (for actions the app does by itself, not on a tap). */
async function request<T>(path: string, init: RequestInit = {}, options: { quiet?: boolean } = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !(init.keepalive && xsrfToken())) {
    await fetch(`${apiBase}/sanctum/csrf-cookie`, { credentials: 'include' });
  }
  const response = await fetch(`${apiBase}/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(xsrfToken() ? { 'X-XSRF-TOKEN': xsrfToken()! } : {}),
            ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) announceSessionEnded(typeof body.message === 'string' ? body.message : '', typeof body.code === 'string' ? body.code : '');
    // 403 `verification_pending`, `host_terms_required`, `account_deactivated`, `account_unverified` or an 18+ check code: the member is (again) gated; all re-check the account.
    const accountGated = response.status === 403 && (body.code === 'verification_pending' || body.code === 'host_terms_required' || body.code === 'account_deactivated' || body.code === 'account_unverified' || isAgeCheckCode(body.code));
    // The waiting page explains it; no warning toast for each blocked request.
    if (accountGated) window.dispatchEvent(new Event(VERIFICATION_PENDING_EVENT));
    // 403 `terms_acceptance_required`: the accept-terms dialog explains it.
    else if (response.status === 403 && body.code === 'terms_acceptance_required') announceTermsRequired(body);
    // 503 `website_maintenance`: the maintenance page (driven by the app-status store) replaces the UI; no error toast.
    else if (response.status === 503 && body.code === 'website_maintenance') window.dispatchEvent(new Event(APP_STATUS_CHECK_EVENT));
    else if (!options.quiet) dispatchActionToast(body.toast);
    const errors = body.errors as Record<string, string[]> | undefined;
    throw new ApiRequestError(typeof body.message === 'string' ? body.message : '', errors ?? {}, response.status, body);
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { sharedReads.clear(); if (!options.quiet) dispatchActionToast(body.toast); }
  return body as T;
}

const uploadCancelledError = () => new DOMException('The upload was cancelled.', 'AbortError');
/** True for the rejection of an upload whose AbortSignal fired; callers close quietly instead of showing an error. */
export const isUploadCancelled = (error: unknown) => error instanceof Error && error.name === 'AbortError';

export class ApiRequestError extends Error {
  constructor(message: string, readonly fieldErrors: Record<string, string[]>, readonly status = 0, readonly payload?: unknown) {
    super(message);
    this.name = 'ApiRequestError';
  }

  /** The API's machine-readable error `code` (for example `account_inactive`), when the response carried one. */
  get code(): string | undefined {
    const code = (this.payload as { code?: unknown } | undefined)?.code;
    return typeof code === 'string' ? code : undefined;
  }
}

export type LegalDocumentName = 'terms-of-service' | 'privacy-policy' | 'community-guidelines' | 'child-safety-standards' | 'faq';
export type LegalDocumentResponse<T = unknown> = {
  data: T;
  meta: { document: LegalDocumentName; locale: string; host_terms?: { version: string; sha256: string } };
};

/**
 * A GET of public documents: no cookies are sent or accepted, so the browser and CDN can
 * cache it, and no custom header is added, which keeps it a simple cross-origin request without a preflight.
 */
export async function publicGet<T>(path: string, signal?: AbortSignal, cache?: RequestCache): Promise<T> {
  const response = await fetch(`${apiBase}/api/v1${path}`, { credentials: 'omit', headers: { Accept: 'application/json' }, signal, ...(cache ? { cache } : {}) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiRequestError(typeof body.message === 'string' ? body.message : '', (body.errors as Record<string, string[]> | undefined) ?? {}, response.status, body);
  return body as T;
}

let currentCustomerRequest: Promise<{ user: Customer }> | null = null;

function currentCustomer(): Promise<{ user: Customer }> {
  if (!currentCustomerRequest) {
    currentCustomerRequest = request<{ user: Customer }>('/auth/me').finally(() => { currentCustomerRequest = null; });
  }
  return currentCustomerRequest;
}

/** Website part of `GET /app-status` (admin App Settings). Every field may be null or missing. */
export type AppStatusResponse = {
  data: {
    website?: {
      maintenance?: { enabled?: boolean; title?: string | null; description?: string | null; restore_message?: string | null } | null;
      play_banner?: { enabled?: boolean; text?: string | null; button_text?: string | null; store_url?: string | null } | null;
    } | null;
    updated_at?: string | null;
  };
};

/** Raised by `request()` on a 503 `website_maintenance` so the app-status store re-reads the status. */
export const APP_STATUS_CHECK_EVENT = 'luvzy:app-status-check';

export const customerApi = {
  /** Public, uncached read of the maintenance switch and the Play Store banner. */
  appStatus: (signal?: AbortSignal) => publicGet<AppStatusResponse>('/app-status', signal, 'no-store'),
  requestWebsiteLoginOtp: (phone: string) => request<{ challenge_id: string; message: string }>('/website/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) }),
  verifyWebsiteLoginOtp: (phone: string, challengeId: string, otp: string) => request<{ user?: Customer; registration_required?: boolean; registration_token?: string; challenge_id?: string; message?: string }>('/website/auth/otp/verify', { method: 'POST', body: JSON.stringify({ phone, challenge_id: challengeId, otp }) }),
  requestWebsitePhoneLinkOtp: (email: string, password: string, phone: string) => request<{ challenge_id: string; message: string }>('/website/auth/phone/link/request', { method: 'POST', body: JSON.stringify({ email, password, phone }) }),
  verifyWebsitePhoneLinkOtp: (phone: string, challengeId: string, otp: string) => request<{ user: Customer }>('/website/auth/phone/link/verify', { method: 'POST', body: JSON.stringify({ phone, challenge_id: challengeId, otp }) }),
  register: (data: { phone: string; challenge_id: string; registration_token: string; name: string; account_type: 'boy' | 'girl'; notifications_enabled: boolean; adult_consent: boolean; date_of_birth: string; city?: string; referral_code?: string; terms_accepted?: boolean }) => request<{ user: Customer }>('/website/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  me: currentCustomer,
  profileImageReviewStatus: () => request<ProfileImageReviewStatus>('/home/profile/photo/status', { cache: 'no-store' }),
  uploadProfileImage: (file: File) => {
    const data = new FormData();
    data.append('profile_image', file);
    return request<{ status: 'approved' | 'pending'; message: string }>('/home/profile/photo', { method: 'POST', body: data });
  },
  /** Records the host's acceptance of the Host Terms version she was shown. 409 `host_terms_outdated` when it is stale. */
  acceptHostTerms: (version: string) => request<{ host_terms: HostTermsPayload }>('/host-terms/acceptance', { method: 'POST', body: JSON.stringify({ version, accepted: true }) }, { quiet: true }),
  /** The member's saved language. */
  /** Records that the member accepted the versions shown. 422 `terms_outdated` when one is stale. */
  acceptMemberTerms: (versions: { terms_of_service_version: string; community_guidelines_version: string }) => request<{ member_terms: MemberTermsPayload }>('/legal/acceptance', { method: 'POST', body: JSON.stringify(versions) }, { quiet: true }),
  /** A legal or FAQ document in `locale`; `meta.is_fallback` is true when it is shown in English instead. */
  getLegalDocument: <T = unknown>(document: LegalDocumentName, signal?: AbortSignal) => publicGet<LegalDocumentResponse<T>>(`/documents/${document}`, signal),
  /** Confirms the date of birth of a member without one. 422 field errors on `date_of_birth`; 409 `date_of_birth_already_set` or `date_of_birth_under_review`. */
  confirmDateOfBirth: (dateOfBirth: string) => request<{ age_check: null; date_of_birth: string }>('/profile/date-of-birth', { method: 'POST', body: JSON.stringify({ date_of_birth: dateOfBirth }) }, { quiet: true }),
  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),
  inbox: () => sharedRead('inbox', () => request<{ data: InboxNotification[]; meta: { unread_count: number; current_page: number; last_page: number } }>('/notifications')),
  /** One tab of the Notifications page (newest first, 20 per page) with every tab's total in `meta.counts`. */
  notificationsPage: (category: NotificationTab = 'all', page = 1) => request<NotificationsPageResponse>(`/notifications?${new URLSearchParams({ ...(category === 'all' ? {} : { category }), page: String(page) })}`, { cache: 'no-store' }),
  chatConversations: (search = '', page = 1, signal?: AbortSignal) => {
    // An empty search is omitted: the API rejects or ignores a bare `search=`.
    const query = new URLSearchParams();
    if (search.trim()) query.set('search', search.trim());
    query.set('page', String(page));
    const load = () => request<ChatConversationPage>(`/chat/conversations?${query}`, { signal, cache: 'no-store' });
    return signal ? load() : sharedRead(`chat/conversations?${query}`, load);
  },
  hostPlans: (signal?: AbortSignal) => request<{ data: HostPlan[]; lifetime_withdrawn_minor?: number }>('/host/plans', { signal, cache: 'no-store' }),
  currentHostPlan: (signal?: AbortSignal) => request<{ data: CurrentHostPlan }>('/host/plans/current', { signal, cache: 'no-store' }),
  selectHostPlan: (planId: number) => request<{ data: CurrentHostPlan }>('/host/plans/selection', { method: 'PUT', body: JSON.stringify({ plan_id: planId }) }),
  supportRequests: (signal?: AbortSignal) => request<{ data: SupportRequestSummary[] }>('/support/requests', { signal, cache: 'no-store' }),
  createSupportRequest: (topic: SupportTopic, subject: string, message: string) => request<{ data: SupportThread }>('/support/requests', { method: 'POST', body: JSON.stringify({ topic, subject, message }) }),
  supportRequest: (reference: string, signal?: AbortSignal) => request<{ data: SupportThread }>(`/support/requests/${encodeURIComponent(reference)}`, { signal, cache: 'no-store' }),
  sendSupportMessage: (reference: string, body: string) => request<{ data: SupportMessage }>(`/support/requests/${encodeURIComponent(reference)}/messages`, { method: 'POST', body: JSON.stringify({ body }) }),
  markSupportRead: (reference: string) => request<{ read_count: number }>(`/support/requests/${encodeURIComponent(reference)}/read`, { method: 'PATCH' }, { quiet: true }),
  chatUnreadCount: (signal?: AbortSignal) => request<{ unread_count: number }>('/chat/unread-count', { signal, cache: 'no-store' }),
  /** `participant`: the member's numeric id or website handle. */
  /** `quiet`: the chat page shows its own "Chat unavailable" panel when this fails, so no toast as well. */
  openChatConversation: (participant: number | string, quiet = false) => request<{ data: ChatConversation }>('/chat/conversations', { method: 'POST', body: JSON.stringify(typeof participant === 'number' || /^\d+$/.test(participant) ? { participant_id: Number(participant) } : { participant }) }, { quiet }),
  chatConversation: (conversationId: number, signal?: AbortSignal) => request<{ data: ChatConversation }>(`/chat/conversations/${conversationId}`, { signal, cache: 'no-store' }),
  chatMessages: (conversationId: number, params: { after_id?: number; before_id?: number; limit?: number } = {}, signal?: AbortSignal) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
    return request<ChatMessagesPage>(`/chat/conversations/${conversationId}/messages${search.size ? `?${search}` : ''}`, { signal, cache: 'no-store' });
  },
  sendChatMessage: (conversationId: number, body: string, idempotencyKey: string, expectedPackageCoins?: number) => request<{ data: ChatMessageRecord }>(`/chat/conversations/${conversationId}/messages`, { method: 'POST', body: JSON.stringify({ body, idempotency_key: idempotencyKey, ...(expectedPackageCoins !== undefined ? { expected_package_coins: expectedPackageCoins } : {}) }) }),
  markChatRead: (conversationId: number, throughId: number) => request<{ read_count: number }>(`/chat/conversations/${conversationId}/read`, { method: 'PATCH', body: JSON.stringify({ through_id: throughId }) }),
  blockChatConversation: (conversationId: number, scope: 'chat' | 'all') => request<{ data?: ChatConversation; blocked?: 'all' }>(`/chat/conversations/${conversationId}/block`, { method: 'POST', body: JSON.stringify({ scope }) }, { quiet: true }),
  unblockChatConversation: (conversationId: number) => request<{ data?: ChatConversation; blocked?: 'all' }>(`/chat/conversations/${conversationId}/block`, { method: 'DELETE' }, { quiet: true }),
  /** `expectedCoins`: the price the member confirmed; the server charges its own price and refuses (409) if it changed. */
  purchaseChatExtension: (conversationId: number, idempotencyKey: string, expectedCoins?: number) => request<{ message: string; data: ChatConversation }>(`/chat/conversations/${conversationId}/extensions`, { method: 'POST', body: JSON.stringify({ idempotency_key: idempotencyKey, ...(expectedCoins === undefined ? {} : { expected_coins: expectedCoins }) }) }),
  read: (id: number) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  /** `quiet` when the Notifications page marks everything read on its own. */
  readAll: (quiet = false) => request('/notifications/read-all', { method: 'PATCH' }, { quiet }),
  preference: (enabled: boolean) => request('/notification-preferences', { method: 'PATCH', body: JSON.stringify({ notifications_enabled: enabled }) }),
  notificationPreferences: () => request<NotificationPreferences>('/notification-preferences', { cache: 'no-store' }),
  /** The offers and campaigns switch; it never changes `notifications_enabled`. */
  promotionalPreference: (enabled: boolean) => request<NotificationPreferences>('/notification-preferences', { method: 'PATCH', body: JSON.stringify({ promotional_notifications_enabled: enabled }) }),
  /** Reports that the member opened or tapped an inbox notification. Callers ignore failures. */
  engagement: (id: number, event: 'opened' | 'clicked') => request(`/notifications/${id}/engagement`, { method: 'POST', body: JSON.stringify({ event, source: 'inbox' }) }, { quiet: true }),
  home: () => sharedRead('home', () => request<HomeSnapshot>('/home')),
  hostEarningsOverview: (signal?: AbortSignal) => request<HostEarningsApiResponse<HostEarningsOverview>>('/host/earnings/overview', { signal, cache: 'no-store' }).then((response) => ({ ...response, data: normaliseHostEarningsOverview(response.data) })),
  hostEarningsStatistics: (signal?: AbortSignal) => request<HostEarningsApiResponse<HostEarningsStatistics>>('/host/earnings/statistics', { signal, cache: 'no-store' }),
  hostEarningsChart: (period: HostEarningsChart['period'], signal?: AbortSignal) => request<HostEarningsApiResponse<HostEarningsChart>>(`/host/earnings/chart?period=${period}`, { signal, cache: 'no-store' }),
  hostWithdrawalEligibility: (signal?: AbortSignal) => request<HostEarningsApiResponse<HostWithdrawalEligibility>>('/host/withdrawals/eligibility', { signal, cache: 'no-store' }).then((response) => ({ ...response, data: normaliseHostWithdrawalEligibility(response.data) })),
  hostWithdrawals: (page = 1, perPage = 20, signal?: AbortSignal) => request<HostEarningsApiResponse<HostWithdrawalPage>>(`/host/withdrawals?page=${page}&per_page=${perPage}`, { signal, cache: 'no-store' }).then((response) => ({ ...response, data: { ...response.data, data: response.data.data.map(normaliseHostWithdrawal) } })),
  hostPayoutAccount: (signal?: AbortSignal) => request<HostEarningsApiResponse<{ payout_account: HostPayoutAccount | null }>>('/host/payout-account', { signal, cache: 'no-store' }),
  saveHostPayoutAccount: (details: { account_holder_name: string; bank_name: string; account_number: string; ifsc_code: string }) => request<HostEarningsApiResponse<{ payout_account: HostPayoutAccount }>>('/host/payout-account', { method: 'POST', body: JSON.stringify(details) }),
  cancelHostWithdrawal: (id: number) => request<HostEarningsApiResponse<HostWithdrawalRecord>>(`/host/withdrawals/${id}/cancel`, { method: 'POST' }).then(withdrawalResponse),
  createHostWithdrawal: (details: { amount: string; payout_account_id: number; idempotency_key: string; expected_service_fee_basis_points?: number; expected_handling_charge?: string }) => request<HostEarningsApiResponse<HostWithdrawalRecord>>('/host/withdrawals', { method: 'POST', body: JSON.stringify(details) }).then(withdrawalResponse),
  wallet: (signal?: AbortSignal) => signal ? request<{ data: WalletSummary }>('/wallet', { signal, cache: 'no-store' }) : sharedRead('wallet', () => request<{ data: WalletSummary }>('/wallet', { cache: 'no-store' })),
  walletPackages: (signal?: AbortSignal) => request<{ data: CoinPackage[] }>('/wallet/packages', { signal, cache: 'no-store' }),
  walletTransactions: (page = 1, perPage = 20, signal?: AbortSignal) => request<{ data: WalletTransaction[]; meta: PageMeta; summary?: WalletInsightsSummary }>(`/wallet/transactions?page=${page}&per_page=${perPage}`, { signal, cache: 'no-store' }),
  walletOrders: (page = 1, perPage = 20, signal?: AbortSignal) => request<{ data: WalletOrder[]; meta: PageMeta }>(`/wallet/orders?page=${page}&per_page=${perPage}`, { signal, cache: 'no-store' }),
  walletOrder: (orderId: number, signal?: AbortSignal) => request<{ data: { order: WalletOrder } }>(`/wallet/orders/${orderId}`, { signal, cache: 'no-store' }),
  createWalletOrder: (packageId: number, idempotencyKey: string) => request<{ data: { order: WalletOrder; checkout: RazorpayCheckoutPayload } }>('/wallet/orders', { method: 'POST', body: JSON.stringify({ package_id: packageId, idempotency_key: idempotencyKey }) }),
  createDemoWalletPurchase: (packageId: number, idempotencyKey: string) => request<{ data: { order: WalletOrder; wallet: { balance: number } } }>('/wallet/demo-purchases', { method: 'POST', body: JSON.stringify({ package_id: packageId, idempotency_key: idempotencyKey }) }),
  verifyWalletOrder: (orderId: number, payment: RazorpayPaymentResult) => request<{ data: { order: WalletOrder; wallet?: { balance: number } } }>(`/wallet/orders/${orderId}/verify`, { method: 'POST', body: JSON.stringify(payment) }),
  failWalletOrder: (orderId: number, report: RazorpayFailureReport) => request<{ data?: { order: WalletOrder } }>(`/wallet/orders/${orderId}/failure`, { method: 'POST', body: JSON.stringify(report) }),
  callConfig: () => request<{ data: CallConfig }>('/calls/config', { cache: 'no-store' }),
  calls: (page = 1, perPage = 20, signal?: AbortSignal) => request<CallPage>(`/calls?page=${page}&per_page=${perPage}`, { signal, cache: 'no-store' }),
  startCall: (input: StartCallInput, idempotencyKey: string) => request<{ data: { call: CallPayload; rtc: RtcPayload } }>('/calls', { method: 'POST', body: JSON.stringify({ ...input, idempotency_key: idempotencyKey }) }),
  /** Hides a finished call from the viewer's own history; 409 while the call is ringing or ongoing. Idempotent. */
  deleteCall: (callId: number) => request<{ data: { id: number; hidden: boolean } }>(`/calls/${callId}`, { method: 'DELETE' }),
  /** Clears the viewer's finished calls up to `upToId` (the newest loaded); calls in progress stay. The server clamps it. */
  clearCallHistory: (upToId: number) => request<{ data: { cleared_through_id: number; cleared: boolean } }>('/calls/history/clear', { method: 'POST', body: JSON.stringify({ up_to_id: upToId }) }),
  incomingCall: (signal?: AbortSignal) => signal ? request<{ data: CallPayload | null }>('/calls/incoming', { signal, cache: 'no-store' }) : sharedRead('calls/incoming', () => request<{ data: CallPayload | null }>('/calls/incoming', { cache: 'no-store' })),
  call: (callId: number, signal?: AbortSignal) => request<{ data: { call: CallPayload } }>(`/calls/${callId}`, { signal, cache: 'no-store' }),
  acceptCall: (callId: number) => request<{ data: { call: CallPayload; rtc: RtcPayload } }>(`/calls/${callId}/accept`, { method: 'POST' }),
  rejectCall: (callId: number) => request<{ data: { call: CallPayload } }>(`/calls/${callId}/reject`, { method: 'POST' }),
  cancelCall: (callId: number, keepalive = false) => request<{ data: { call: CallPayload } }>(`/calls/${callId}/cancel`, { method: 'POST', keepalive }),
  heartbeatCall: (callId: number) => request<{ data: { call: CallPayload } }>(`/calls/${callId}/heartbeat`, { method: 'POST' }),
  endCall: (callId: number, reason: 'hangup' | 'connection_lost' = 'hangup', keepalive = false) => request<{ data: { call: CallPayload } }>(`/calls/${callId}/end`, { method: 'POST', body: JSON.stringify({ reason }), keepalive }),
  /** The host's own ratings: the summary (average, total, distribution by stars) and one page of the newest reviews. */
  /** The boy's referral code, share link, QR, and the friends who joined with it (boys only; 403 for girls). */
  referrals: (page = 1, signal?: AbortSignal) => request<ReferralsSummary>(`/referrals?page=${page}`, { signal, cache: 'no-store' }),
  hostRatings: (page = 1, signal?: AbortSignal) => request<HostRatingsPage>(`/host/ratings?page=${page}`, { signal, cache: 'no-store' }),
  /** 201 on success; 403 when blocked, 409 when already rated or the window closed, 422 for invalid stars or comment. */
  rateCall: (callId: number, rating: { stars: number; comment?: string }) => request<{ data: unknown }>(`/calls/${callId}/rating`, { method: 'POST', body: JSON.stringify(rating) }),
  skipCallRating: (callId: number) => request<{ data: unknown }>(`/calls/${callId}/rating/skip`, { method: 'POST' }),
  renewCallToken: (callId: number) => request<{ data: { rtc: RtcPayload } }>(`/calls/${callId}/token`, { method: 'POST' }),
  spotlightCurrent: () => sharedRead('spotlight/current', () => request<SpotlightProfileResponse>('/spotlight/current', { cache: 'no-store' })),
  spotlightSettings: () => sharedRead('spotlight', () => request<SpotlightSettings>('/spotlight')),
  spotlightAvailability: (from: string, to: string) => request<SpotlightAvailability>(`/spotlight/availability?from=${from}&to=${to}`, { cache: 'no-store' }),
  spotlightQuote: (dates: string[]) => request<SpotlightQuote>('/spotlight/quote', { method: 'POST', body: JSON.stringify({ dates }) }),
  spotlightBook: (dates: string[], idempotencyKey: string) => request<{ message: string; data: SpotlightBooking; wallet_balance: number }>('/spotlight/bookings', { method: 'POST', body: JSON.stringify({ dates, idempotency_key: idempotencyKey }) }),
  spotlightBookings: () => sharedRead('spotlight/bookings', () => request<{ data: SpotlightBooking[] }>('/spotlight/bookings')),
  /** `limit`: Home's carousel shows the first few; the full list is the /online page. `online_count` is always the total. */
  activeProfiles: (signal?: AbortSignal, limit?: number) => {
    const path = limit ? `/home/active-profiles?limit=${limit}` : '/home/active-profiles';
    const load = () => request<ActiveProfilesResponse>(path, { signal, cache: 'no-store' });
    return signal ? load() : sharedRead(path.slice(1), load);
  },
  favorites: () => sharedRead('home/favorites', () => request<{ data: FavoriteProfile[] }>('/home/favorites', { cache: 'no-store' })),
  randomCallProfiles: (mode: 'video' | 'audio' = 'video') => request<RandomCallProfilesResponse>(`/home/random-call-profiles?mode=${mode}`),
  setActiveProfileLike: (profileKey: string, active: boolean) => request<{ active: boolean }>(`/home/active-profiles/${encodeURIComponent(profileKey)}/like`, { method: 'PUT', body: JSON.stringify({ active }) }),
  setActiveProfileInterest: (profileKey: string, active: boolean) => request<{ active: boolean }>(`/home/active-profiles/${encodeURIComponent(profileKey)}/interest`, { method: 'PUT', body: JSON.stringify({ active }) }),
  /** `member`: numeric id or website handle ("meera-nair-k7x9q2mb"). */
  homeProfile: (member: number | string) => request<HomeProfileDetail>(`/home/profiles/${encodeURIComponent(String(member))}`),
  /** `scope`: true = people you liked (favorites), 'mutual' = matches (you liked each other). */
  exploreProfiles: (filters: { query: string; city: string; interest: string; ageRange: string; actions: string[] }, page = 1, signal?: AbortSignal, scope: boolean | 'mutual' | 'online' = false, perPage = 8) => {
    const search = new URLSearchParams();
    if (filters.query.trim()) search.set('q', filters.query.trim());
    if (filters.city !== 'All') search.set('city', filters.city);
    if (filters.interest !== 'All') search.set('interest', filters.interest);
    if (filters.ageRange !== 'any') search.set('age_range', filters.ageRange);
    for (const action of filters.actions) search.append('actions[]', action);
    search.set('page', String(page));
    search.set('per_page', String(perPage));
    if (scope === 'mutual') search.set('mutual_only', '1');
    else if (scope === 'online') search.set('online_only', '1');
    else if (scope) search.set('favorites_only', '1');
    return request<ExploreProfilesResponse>(`/home/explore?${search.toString()}`, { signal, cache: 'no-store' });
  },
  /** Members who liked me or showed interest in me, newest first. */
  likesReceived: (page = 1, perPage = 24, query = '', signal?: AbortSignal) => {
    const search = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (query.trim()) search.set('q', query.trim());
    return request<ReceivedLikesResponse>(`/home/likes-received?${search.toString()}`, { signal, cache: 'no-store' });
  },
  setHomeInteraction: (targetId: number, type: 'like' | 'interest' | 'follow' | 'block', active: boolean) => request<{ active: boolean }>(`/home/interactions/${targetId}`, { method: 'PUT', body: JSON.stringify({ type, active }) }),
  setPresence: (online: boolean) => request<{ online: boolean }>('/home/presence', { method: 'PATCH', body: JSON.stringify({ online }) }),
  /** `expected`: the values this page last loaded; the server answers 409 `stale_settings` (writing nothing) when they have since changed. */
  setCommunication: (settings: CommunicationSettings, expected?: CommunicationSettings) => request<{ communication: CommunicationSettings; message: string }>('/home/communication', { method: 'PATCH', body: JSON.stringify(expected ? { ...settings, expected } : settings) }),
  updateHomeProfile: (data: HomeProfileUpdate) => request<{ message: string }>('/home/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  blockedProfiles: (page = 1, perPage = 20, signal?: AbortSignal) => request<BlockedProfilesPage>(`/safety/blocked?include=chat&page=${page}&per_page=${perPage}`, { signal, cache: 'no-store' }),
  /** `scope: 'chat'` removes a messages-only block; without it the block on LUVZY is removed. */
  unblockProfile: (userId: number, scope?: BlockScope) => request<{ active: boolean }>(`/safety/blocked/${userId}${scope === 'chat' ? '?scope=chat' : ''}`, { method: 'DELETE' }, { quiet: true }),
  blockMember: (userId: number, scope: BlockScope) => request<{ blocked: string; user_id: number }>('/safety/blocked', { method: 'POST', body: JSON.stringify({ user_id: userId, scope }) }, { quiet: true }),
  reportMember: (report: SafetyReportInput) => request<SafetyReportResult>('/safety/reports', { method: 'POST', body: JSON.stringify(report) }),
  /** Signed-out account closure: the answer is the same whether or not the number has an account. */
  requestDeletionOtp: (phone: string) => request<{ challenge_id: string; message: string }>('/website/account/deletion/otp', { method: 'POST', body: JSON.stringify({ phone }) }),
  confirmDeletion: (data: { phone: string; challenge_id: string; otp: string; confirmation: string; reason?: string }) => request<{ message: string; closed_at?: string; already_closed?: boolean; erasure?: string; data?: { closed_at?: string; erasure?: string } }>('/website/account/deletion/confirm', { method: 'POST', body: JSON.stringify({ ...data, reason: data.reason?.trim() || undefined }) }),
  deleteAccount: (confirmation: string, reason = '') => request<{ message: string; data?: { closed_at: string; erasure?: string } }>('/account/deletion', { method: 'POST', body: JSON.stringify({ confirmation, ...(reason.trim() ? { reason: reason.trim() } : {}) }) }),
  homeStorySettings: () => sharedRead('home/stories/settings', () => request<HomeStorySettings>('/home/stories/settings', { cache: 'no-store' })),
  homeStories: (filter: 'all' | 'following' = 'all', cursor?: string | null) => {
    const path = `/home/stories?filter=${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    return sharedRead(path, () => request<HomeStoryPage>(path, { cache: 'no-store' }));
  },
  myHomeStories: () => sharedRead('home/stories/mine', () => request<{ data: HomeStory[] }>('/home/stories/mine', { cache: 'no-store' })),
  /**
   * Aborting `signal` cancels the upload; the promise then rejects with an `AbortError` (see `isUploadCancelled`).
   * `onBodySent` fires once the whole request body has reached the server: from then on the server may be processing and
   * publishing the story, so a caller should stop offering a cancel and just wait for the answer.
   */
  uploadHomeStory: async (media: File, onProgress?: (progress: number) => void, signal?: AbortSignal, onBodySent?: () => void) => {
    const form = new FormData();
    form.set('media', media);
    if (signal?.aborted) throw uploadCancelledError();
    try {
      await fetch(`${apiBase}/sanctum/csrf-cookie`, { credentials: 'include', signal });
    } catch {
      throw signal?.aborted ? uploadCancelledError() : new ApiRequestError('The upload could not reach the server.', {});
    }
    if (signal?.aborted) throw uploadCancelledError();
    return new Promise<HomeStoryUploadResult>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const abort = () => xhr.abort();
      const finish = () => { settled = true; signal?.removeEventListener('abort', abort); };
      const fail = (message: string, errors: Record<string, string[]> = {}, status = 0, payload?: unknown) => {
        if (settled) return;
        finish();
        reject(signal?.aborted ? uploadCancelledError() : new ApiRequestError(message, errors, status, payload));
      };
      signal?.addEventListener('abort', abort, { once: true });
      xhr.open('POST', `${apiBase}/api/v1/home/stories`);
      xhr.withCredentials = true;
      xhr.timeout = 5 * 60 * 1000;
      xhr.setRequestHeader('Accept', 'application/json');
      const token = xsrfToken();
      if (token) xhr.setRequestHeader('X-XSRF-TOKEN', token);
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)); };
      xhr.upload.onload = () => { if (!settled) onBodySent?.(); };
      xhr.onerror = () => fail('The upload could not reach the server.');
      xhr.onabort = () => fail('The upload was cancelled.');
      xhr.ontimeout = () => fail('The upload took too long. Check your connection and try again.');
      xhr.onload = () => {
        // A proxy or PHP can answer with a non-JSON body (for example an HTML 413 page), so parsing must never throw.
        let body: Record<string, unknown> = {};
        try {
          const parsed: unknown = JSON.parse(xhr.responseText || '{}');
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
        } catch { /* keep the empty body and fall back to a status-based message */ }
        if (xhr.status < 200 || xhr.status >= 300) {
          if (xhr.status === 401) announceSessionEnded(typeof body.message === 'string' ? body.message : '', typeof body.code === 'string' ? body.code : '');
          if (xhr.status === 403 && body.code === 'terms_acceptance_required') announceTermsRequired(body);
          else if (xhr.status === 403 && isAgeCheckCode(body.code)) window.dispatchEvent(new Event(VERIFICATION_PENDING_EVENT));
          else dispatchActionToast(body.toast);
          const errors = body.errors && typeof body.errors === 'object' ? body.errors as Record<string, string[]> : {};
          const fallback = xhr.status === 413 ? 'This file is too large to upload.' : 'Story upload failed. Try again.';
          fail(typeof body.message === 'string' && body.message ? body.message : fallback, errors, xhr.status, body);
          return;
        }
        if (!body.data || typeof body.data !== 'object') { fail('Story upload failed. Try again.', {}, xhr.status, body); return; }
        finish();
        sharedReads.clear();
        dispatchActionToast(body.toast);
        resolve(body as HomeStoryUploadResult);
      };
      try {
        xhr.send(form);
      } catch {
        fail('The upload could not be started.');
      }
    });
  },
  deleteHomeStory: (storyId: number) => request<{ message: string }>(`/home/stories/${storyId}`, { method: 'DELETE' }),
  viewHomeStory: (storyId: number) => request<{ viewed: boolean }>(`/home/stories/${storyId}/view`, { method: 'POST' }),
  setHomeStoryReaction: (storyId: number, reaction: string | null, active: boolean) => request<{ active: boolean; reaction: string | null; reaction_count: number }>(`/home/stories/${storyId}/reaction`, { method: 'PUT', body: JSON.stringify({ reaction, active }) }),
  homeStoryComments: (storyId: number, page = 1) => request<HomeStoryCommentPage>(`/home/stories/${storyId}/comments?page=${page}`),
  homeStoryReplies: (storyId: number, commentId: number, page = 1) => request<HomeStoryCommentPage>(`/home/stories/${storyId}/comments/${commentId}/replies?page=${page}`),
  createHomeStoryComment: (storyId: number, body: string, idempotencyKey: string) => request<{ data: HomeStoryComment }>(`/home/stories/${storyId}/comments`, { method: 'POST', body: JSON.stringify({ body, idempotency_key: idempotencyKey }) }),
  createHomeStoryReply: (storyId: number, commentId: number, body: string, idempotencyKey: string) => request<{ data: HomeStoryComment }>(`/home/stories/${storyId}/comments/${commentId}/replies`, { method: 'POST', body: JSON.stringify({ body, idempotency_key: idempotencyKey }) }),
  deleteHomeStoryComment: (storyId: number, commentId: number) => request<{ message: string }>(`/home/stories/${storyId}/comments/${commentId}`, { method: 'DELETE' }),
  reportHomeStory: (storyId: number, category: string, description = '') => request<{ message: string; duplicate?: boolean }>(`/home/stories/${storyId}/reports`, { method: 'POST', body: JSON.stringify({ category, description }) }),
};
