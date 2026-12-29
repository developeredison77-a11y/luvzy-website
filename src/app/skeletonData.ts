import type { FaqItem } from './useLegalDocument';
import type { HomeProfile, SpotlightSettings } from '../services/customerApi';
import type { HostRating, HostRatingsSummary, SupportRequestSummary } from '../services/customerApi';
import type { ActiveProfile, BlockedProfile, CallPayload, ChatConversation, ChatMessageRecord, HomeProfileDetail, CoinPackage, HostEarningsChart, InboxNotification, HostPlan, HostWithdrawalRecord, WalletOrder, WalletTransaction, HomeStory, ReceivedLikeProfile } from '../services/customerApi';
import type { Person, Role } from '../types/models';

/** A 1x1 transparent image: placeholder photos load nothing from the network and the skeleton CSS paints the bone on the image box. */
export const SKELETON_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const NAMES = ['Aanya Sharma', 'Meera Nair', 'Priya Menon', 'Kavya Iyer', 'Isha Verma', 'Riya Kapoor', 'Anjali Das', 'Sneha Pillai'];

/** Static placeholder members for skeleton cards: realistic name lengths, no photo, nothing that triggers a request. */
export function skeletonPeople(count: number, role: Role): Person[] {
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index,
    name: NAMES[index % NAMES.length],
    age: 24,
    city: 'Kochi',
    bio: '',
    work: 'Designer',
    interests: [],
    photo: SKELETON_IMAGE,
    role,
    distance: '',
    availableActions: role === 'girl' ? ['video', 'audio', 'chat'] : ['chat'],
    coinsPerMinute: 10,
    audioCoinsPerMinute: 6,
    verified: true,
    online: true,
  }));
}

/** Placeholder "liked you" members; `received_at` is null so the card shows a stable relative time. */
export function skeletonLikes(count: number): ReceivedLikeProfile[] {
  return skeletonPeople(count, 'girl').map((person) => ({
    id: person.id, name: person.name, age: person.age, city: person.city, bio: '', work: person.work, interests: [],
    photo: SKELETON_IMAGE, role: 'girl', online: true, verified: true,
    liked_you: true, interested_in_you: false, received_at: null, liked_back: false,
  }));
}

/** Placeholder active members for the Home carousel: every contact option the viewer's target role can have. */
export function skeletonActiveProfiles(count: number): ActiveProfile[] {
  return skeletonPeople(count, 'girl').map((person, index) => ({
    id: person.id, handle: `skeleton-${index}`, profile_key: `skeleton-${index}`, name: person.name, age: person.age, photo: SKELETON_IMAGE,
    online: true, verified: true, liked: false, interested: false, is_paid_host: true, chat_message_limit: 20, chat_coins_per_package: 10,
    video_call_enabled: true, audio_call_enabled: true, chat_enabled: true, coins_per_minute_video: 10, coins_per_minute_audio: 6,
  }));
}

/** Placeholder story groups for the Home stories row: one approved, already seen image story (a calm grey ring) per member. */
export function skeletonStoryGroups(count: number): Array<{ user: HomeStory['author']; stories: HomeStory[] }> {
  return skeletonPeople(count, 'girl').map((person) => {
    const user: HomeStory['author'] = { id: person.id, name: person.name.split(' ')[0], age: person.age, city: person.city, bio: '', work: '', interests: [], photo: SKELETON_IMAGE, role: 'girl', online: false, verified: true };
    const story: HomeStory = {
      id: person.id, user_id: person.id, author: user, caption: null, media_type: 'image', media_url: SKELETON_IMAGE, status: 'approved',
      created_at: null, published_at: null, expires_at: null, is_mine: false, is_following: false, viewed: true, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0,
    };
    return { user, stories: [story] };
  });
}

/** A placeholder member profile page: a typical host (about three lines of bio, a handful of interests, every contact option). */
export function skeletonMemberDetail(role: Role): HomeProfileDetail {
  return {
    data: {
      id: -1, name: 'Aanya Sharma', age: 24, city: 'Kochi', work: 'Graphic designer', role, online: true, verified: true, photo: SKELETON_IMAGE,
      bio: 'Coffee lover, weekend traveller and a big fan of long conversations. Here for good conversations.',
      interests: ['Travel', 'Music', 'Movies', 'Cooking', 'Photography'],
      available_actions: role === 'girl' ? ['video', 'audio', 'chat'] : ['chat'], video_coins_per_minute: 10, audio_coins_per_minute: 6,
    },
    liked: false, interest_sent: false,
  };
}

const LAST_MESSAGES = ['Hey, how was your day?', 'That sounds lovely, tell me more about it', 'Good morning! Are you free to talk later today?'];

/** Placeholder chat conversations for the list and the opened thread; a boy-to-girl chat with no allowance banner. */
export function skeletonConversations(count: number, role: Role): ChatConversation[] {
  return skeletonPeople(count, role).map((person, index) => ({
    id: person.id,
    participant: {
      id: person.id, name: person.name, role, age: person.age, photo: SKELETON_IMAGE, online: true,
      audio_call_enabled: role === 'girl', video_call_enabled: role === 'girl', audio_coins_per_minute: 6, video_coins_per_minute: 10,
    },
    latest_message: { id: person.id, sender_id: person.id, body: LAST_MESSAGES[index % LAST_MESSAGES.length], mine: index % 2 === 1, read_at: null, delivered_at: null, created_at: '2026-01-01T10:00:00Z' },
    unread_count: index === 0 ? 2 : 0, updated_at: null, read_through_id: null, read_through_at: null,
    // A boy chatting with a host has a message allowance line; a host (girl) messages for free.
    messaging: { unlimited: role === 'boy', remaining: role === 'girl' ? 19 : null, limit_reached: false, warning_threshold: 5, extension: null, package: role === 'girl' ? { messages: 20, coins: 10 } : null, wallet_balance: 0, can_send: true, blocked: null, chat_off: null },
  }));
}

export function skeletonConversation(role: Role): ChatConversation {
  return skeletonConversations(1, role)[0];
}

/** Placeholder messages for a thread that is still loading: a mix of short and long bubbles from both sides. */
export function skeletonChatMessages(participantId: number): ChatMessageRecord[] {
  const bodies: Array<[string, boolean]> = [['Hi there, nice to meet you!', false], ['Hello! Nice to meet you too, how are you?', true], ['I am great, just finished work. What are you up to this evening?', false], ['Planning to relax and watch a movie', true]];
  return bodies.map(([body, mine], index) => ({ id: -1 - index, sender_id: mine ? 0 : participantId, body, mine, read_at: null, delivered_at: null, created_at: '2026-01-01T10:00:00Z' }));
}

/** Placeholder call history rows: connected video and audio calls, newest first, all inside the default 7-day range. */
export function skeletonCalls(count: number, role: Role): CallPayload[] {
  return skeletonPeople(count, role).map((person, index) => ({
    id: person.id, type: index % 2 ? 'audio' : 'video', mode: 'direct', status: 'ended', direction: 'outgoing',
    peer: { id: person.id, name: person.name, age: person.age, photo: SKELETON_IMAGE, role, call_options: role === 'girl' ? { audio: true, video: true } : null },
    rate_coins_per_minute: 10, is_billable: true, billed_minutes: 3, coins_charged: 30,
    created_at: new Date(Date.now() - (index + 1) * 3_600_000).toISOString(), ring_expires_at: null, answered_at: '2026-01-01T10:00:00Z', ended_at: '2026-01-01T10:03:00Z',
    duration_seconds: 180, end_reason: 'hangup',
  }));
}

/** Placeholder earnings: a week of bars of different heights, three withdrawals and three eligibility checks. */
export const SKELETON_EARNINGS_AMOUNT = '₹12,345.00';
export const SKELETON_EARNINGS_CHART: HostEarningsChart = {
  period: '7d', currency: 'INR', granularity: 'day', earnings_data_available: true, total_earnings: '12345.00',
  points: [40, 65, 30, 80, 55, 95, 70].map((value, index) => ({ date: `2026-01-0${index + 1}`, label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index], earnings_amount: String(value * 10) })),
};
export const SKELETON_ELIGIBILITY_CHECKS = ['Profile verified', 'Payout account verified', 'Minimum balance reached'].map((label, index) => ({ key: `skeleton-${index}`, label, passed: true }));
export function skeletonWithdrawals(count: number): HostWithdrawalRecord[] {
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index, reference: `skeleton-${index}`, amount: '2500.00', currency: 'INR', status: 'completed',
    gross_amount: '2500.00', service_fee_percent: '0.00', service_fee_amount: '0.00', handling_charge_amount: '0.00', net_amount: '2500.00', fee_applied: false,
    requested_at: '2026-01-01T10:00:00Z', processed_at: null, completed_at: null, settlement_reference: null, payout_method: null, rejection_reason: null,
  }));
}

/** Placeholder host plans (three cards with a description and all three rates). */
export function skeletonHostPlans(count: number): HostPlan[] {
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index, name: ['Starter', 'Standard', 'Premium'][index % 3], slug: `skeleton-${index}`, description: 'Balanced rates for chat and calls.',
    chat_message_limit: 20, chat_coins_per_package: 10, audio_coins_per_minute: 6, video_coins_per_minute: 10,
    earnings_paise: { chat_package: 500, audio_minute: 300, video_minute: 500 },
  }));
}

/** Placeholder coin packs, wallet transactions and payment orders. */
export function skeletonCoinPacks(count: number): CoinPackage[] {
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index, code: `skeleton-${index}`, name: 'Coins', coins: 500, bonus_coins: 50, total_coins: 550, price_minor: 49900, price: '499', currency: 'INR', label: null, image_url: SKELETON_IMAGE,
  }));
}
export function skeletonTransactions(count: number): WalletTransaction[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `skeleton-${index}`, direction: index % 2 ? 'debit' : 'credit', coins: 100, balance_after: 450, type: 'other', description: 'Coins added to your wallet', created_at: '2026-01-01T10:00:00Z',
  }));
}
export function skeletonOrders(count: number): WalletOrder[] {
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index, status: 'paid', package_name: 'Starter pack', coins: 550, amount_minor: 49900, price: '499', currency: 'INR', created_at: '2026-01-01T10:00:00Z', paid_at: '2026-01-01T10:00:00Z', failure_reason: null,
  }));
}

const NOTIFICATION_COPY: Array<[string, string]> = [['Someone new liked your profile', 'Open their profile to like them back and say hello.'], ['You have a new message', 'Hey, how was your day? I wanted to ask you something.'], ['You missed a call', 'A member tried to reach you a little while ago.'], ['Coins were added to your wallet', 'Your purchase went through and the coins are ready.']];

/** Placeholder notifications: a mix of like, chat, call and wallet items. */
export function skeletonNotifications(count: number): InboxNotification[] {
  const types = ['profile.like', 'chat.message', 'call.missed', 'wallet.credited'];
  return Array.from({ length: count }, (_, index) => ({
    id: -1 - index, title: NOTIFICATION_COPY[index % 4][0], message: NOTIFICATION_COPY[index % 4][1], type: types[index % 4], read_at: '2026-01-01T10:00:00Z', created_at: '2026-01-01T10:00:00Z',
  }));
}

/** Placeholder blocked members and report-picker rows. */
export function skeletonBlocked(count: number): BlockedProfile[] {
  return skeletonPeople(count, 'girl').map((person) => ({ id: person.id, name: person.name, age: person.age, photo: null, blocked_at: '2026-01-01T10:00:00Z', scope: 'all' as const }));
}
export function skeletonPickRows(count: number): Array<{ id: number; name: string; age: number | null; photo: string | null; detail: string; context: string }> {
  return skeletonPeople(count, 'girl').map((person) => ({ id: person.id, name: person.name, age: person.age, photo: null, detail: 'Video call · 1 January 2026', context: '' }));
}

/** Placeholder host ratings summary and reviews. */
export const SKELETON_RATINGS_SUMMARY: HostRatingsSummary = { average: 4.6, total: 48, distribution: { '5': 30, '4': 12, '3': 4, '2': 1, '1': 1 } };
export function skeletonRatings(count: number): HostRating[] {
  return Array.from({ length: count }, (_, index) => ({
    call_id: -1 - index, stars: 5 - (index % 2), comment: 'Lovely conversation, very friendly and easy to talk to.', created_at: '2026-01-01T10:00:00Z',
    call_type: index % 2 ? 'audio' as const : 'video' as const, duration_seconds: 245, rater: { name: 'Rahul', photo: null },
  }));
}

/** Placeholder support requests for the Contact us list. */
export function skeletonSupportRequests(count: number): SupportRequestSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    reference: `SR-SKELETON${index}`, subject: 'Question about my coins', topic: 'coins' as const, status: 'open' as const, unread_count: 0, replied: true,
    last_message: 'Thanks for writing to us. We are checking this for you.', last_message_at: '2026-01-01T10:00:00Z', created_at: '2026-01-01T10:00:00Z',
  }));
}

/** Placeholder Spotlight booking page data: the viewer's profile preview and the booking settings. */
export const SKELETON_SPOTLIGHT_SETTINGS: SpotlightSettings = {
  enabled: true, visible: true, pricing: { one_day: 100, three_day: 270, seven_day: 600, custom_per_day: 100 }, minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC',
  cancellation_policy: 'Bookings can be cancelled before the first day starts and the coins are refunded to your wallet.',
};
export const SKELETON_SPOTLIGHT_PROFILE: HomeProfile = { id: -1, name: 'Aarav Menon', age: 26, city: 'Kochi', bio: '', work: 'Engineer', interests: [], photo: SKELETON_IMAGE, role: 'boy', online: true, verified: true };

const LEGAL_PARAGRAPH = 'This section explains how the service works, what we ask of every member and what you can expect from us, in plain language, so you always know where you stand.';
const LEGAL_BULLETS = ['A short point that explains one rule or choice in a single sentence.', 'Another point with a little more detail about what this means for you.', 'A final point that links this section to the rest of the document.'];

/** Placeholder sections for the Privacy Policy and Terms of Service while the document loads. */
export const SKELETON_LEGAL_SECTIONS = Array.from({ length: 4 }, (_, index) => ({
  id: `skeleton-${index}`, title: 'A section of this document', paragraphs: [LEGAL_PARAGRAPH, LEGAL_PARAGRAPH], bullets: LEGAL_BULLETS,
}));

/** Placeholder sections for the Community Guidelines. */
export const SKELETON_GUIDELINE_SECTIONS = Array.from({ length: 4 }, (_, index) => ({
  id: `skeleton-${index}`, tag: 'RULE', title: 'A guideline for everyone', intro: LEGAL_PARAGRAPH, bullets: LEGAL_BULLETS, callout: undefined as string | undefined,
}));

/** Placeholder help topics and answers while the FAQ document loads. */
export const SKELETON_FAQ_CATEGORIES = ['Account', 'Coins and payments', 'Safety'].map((label, index) => ({ id: `skeleton-${index}`, label, description: 'Short description of this help topic.', icon: 'book-open' }));
export const SKELETON_FAQS: FaqItem[] = SKELETON_FAQ_CATEGORIES.flatMap((category) => [0, 1].map((index) => ({
  id: `${category.id}-${index}`, category: category.id, question: 'A common question that members ask about this topic?', answer: LEGAL_PARAGRAPH,
})));
