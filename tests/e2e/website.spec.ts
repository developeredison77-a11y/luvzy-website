import { expect, test, type Page, type Route } from '@playwright/test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const account = {
  id: 701,
  name: 'Browser Member',
  email: null,
  profile_type: 'girl' as const,
  date_of_birth: null,
  city: 'Mysuru',
  notifications_enabled: false,
};

type WalletMockOrder = { id: number; status: 'created' | 'processing' | 'paid'; package_name: string; coins: number; amount_minor: number; price: string; currency: string; created_at: string; paid_at: string | null; failure_reason: string | null };

const razorpayCheckoutStub = `
  window.Razorpay = function (options) { this.options = options; this.handlers = {}; };
  window.Razorpay.prototype.on = function (event, handler) { this.handlers[event] = handler; };
  window.Razorpay.prototype.close = function () {};
  window.Razorpay.prototype.open = function () {
    var options = this.options;
    setTimeout(function () { options.handler({ razorpay_order_id: options.order_id, razorpay_payment_id: 'pay_e2e', razorpay_signature: 'sig_e2e' }); }, 50);
  };`;

// Replaces the Agora Web SDK that Vite pre-bundles so no media device or Agora network is needed.
const agoraSdkStub = `
  const track = () => ({ setMuted: async () => {}, setEnabled: async () => {}, setDevice: async () => {}, play() {}, stop() {}, close() {}, getTrackLabel: () => 'fake camera' });
  const client = { on() {}, join: async () => 1, publish: async () => {}, subscribe: async () => {}, leave: async () => {}, renewToken: async () => {}, removeAllListeners() {} };
  export default { createClient: () => client, createMicrophoneAudioTrack: async () => track(), createCameraVideoTrack: async () => track(), getCameras: async () => [] };`;

async function mockWebsiteApi(page: Page, options: { newAccount?: boolean; rejectOtp?: boolean; profileType?: 'boy' | 'girl'; exploreResults?: number; allFavorites?: boolean; missingPayoutAccount?: boolean; seedWithdrawals?: boolean; walletBalance?: number; paymentsEnabled?: boolean; incomingCall?: boolean; deletionBlocked?: boolean; callDeleteRefused?: boolean; randomHostGone?: boolean; homeData?: { delayMs?: number; activeCount?: number; photoUrls?: boolean; uploadError?: 'too-large-html' | 'daily-limit' | 'hang' } } = {}) {
  const requests: string[] = [];
  let walletBalance = options.walletBalance ?? 250;
  const walletTransactions: { id: string; direction: 'credit' | 'debit'; coins: number; balance_after: number; type: string; description: string; created_at: string }[] = [];
  let incomingRinging = options.incomingCall === true;
  const randomStartBodies: Record<string, unknown>[] = [];
  const homeData = options.homeData;
  const storyAuthor = (id: number, name: string) => ({ id, name, age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl', online: true, verified: true });
  const storyRecord = (id: number, userId: number, name: string) => ({
    id, user_id: userId, author: storyAuthor(userId, name), caption: null, media_type: 'image', media_url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', status: 'approved',
    created_at: new Date().toISOString(), published_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86_400_000).toISOString(), is_mine: userId === 701,
    is_following: false, viewed: false, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0,
  });
  const feedStories = [storyRecord(101, 910, 'Story Girl One'), storyRecord(102, 911, 'Story Girl Two')];
  const myStories: ReturnType<typeof storyRecord>[] = [];
  const storyUploads: string[] = [];
  let blockedMembers = [
    { id: 42, name: 'Asha', age: 27, photo: null, blocked_at: '2026-11-19T06:30:00.000000Z' },
    { id: 43, name: 'Mira', age: null, photo: null, blocked_at: '2026-11-19T06:20:00.000000Z' },
  ];
  const callerPeer = { id: 9, name: 'Caller Boy', age: 28, photo: null, role: 'boy' };
  const callPayload = (status: 'ringing' | 'ongoing' | 'ended') => ({
    id: 5, type: 'video', mode: 'direct', status, direction: 'incoming', peer: callerPeer, rate_coins_per_minute: 24, is_billable: true, billed_minutes: status === 'ringing' ? 0 : 1, coins_charged: 0,
    created_at: new Date().toISOString(), ring_expires_at: null, answered_at: status === 'ringing' ? null : new Date().toISOString(), ended_at: null, duration_seconds: 0, end_reason: status === 'ended' ? 'hangup' : null, billing: null, earnings: null,
  });
  const historyPeer = (id: number, name: string) => ({ id, name, age: 26, photo: null, role: 'girl' });
  const historyCall = (id: number, name: string, status: 'ended' | 'missed', peerId: number) => ({
    id, type: 'video', mode: 'direct', status, direction: 'outgoing', peer: historyPeer(peerId, name), rate_coins_per_minute: 24, is_billable: true, billed_minutes: status === 'ended' ? 2 : 0, coins_charged: status === 'ended' ? 48 : 0,
    created_at: new Date(Date.now() - id * 60_000).toISOString(), ring_expires_at: null, answered_at: null, ended_at: new Date().toISOString(), duration_seconds: status === 'ended' ? 100 : 0, end_reason: status === 'ended' ? 'hangup' : 'timeout', billing: null, earnings: null,
  });
  let historyCalls = [historyCall(31, 'Priya Hist', 'ended', 61), historyCall(32, 'Kavya Hist', 'ended', 62), historyCall(33, 'Meera Hist', 'missed', 63)];
  const randomHosts = [
    { profile_key: 'rk_aaa', name: 'Naina', age: 24, photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
    { profile_key: 'rk_bbb', name: 'Ishita', age: 27, photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
  ];
  await page.route('https://checkout.razorpay.com/v1/checkout.js', (route) => route.fulfill({ contentType: 'application/javascript', body: razorpayCheckoutStub }));
  await page.route(/agora-rtc-sdk-ng[^/]*\.js/, (route) => route.fulfill({ contentType: 'application/javascript', body: agoraSdkStub }));
  let authenticated = false;
  const user = { ...account, profile_type: options.profileType ?? account.profile_type };
  let payoutAccount: { id: number; bank_name: string; account_holder_name: string; masked_account_number: string; ifsc_code: string; verification_status: 'pending' | 'verified'; verified_at: string | null } | null = options.missingPayoutAccount ? null : {
    id: 17, bank_name: 'Example Bank', account_holder_name: 'Browser Member', masked_account_number: '••••9012', ifsc_code: 'ABCD0123456', verification_status: 'verified', verified_at: '2026-11-17T10:00:00Z',
  };
  const withdrawalRows: { id: number; reference: string; amount: string; currency: string; status: string; requested_at: string; processed_at: string | null; completed_at: string | null; settlement_reference: string | null; payout_method: { bank_name: string; masked_account_number: string } | null; rejection_reason: string | null }[] = Array.from({ length: options.seedWithdrawals ? 21 : 0 }, (_, index) => ({
    id: index + 1, reference: `history-${index + 1}`, amount: '500.00', currency: 'INR', status: index === 0 ? 'rejected' : 'pending', requested_at: new Date(Date.UTC(2026, 10, 17 - index)).toISOString(), processed_at: null, completed_at: null, settlement_reference: null, payout_method: { bank_name: 'Example Bank', masked_account_number: '••••9012' }, rejection_reason: null,
  }));
  const originFor = (route: Route) => route.request().headers().origin ?? 'http://127.0.0.1:4173';
  const json = (route: Route, status: number, body: unknown) => route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': originFor(route),
      'access-control-allow-credentials': 'true',
    },
    body: JSON.stringify(body),
  });

  await page.route(/\/(?:api\/v1\/|sanctum\/)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'OPTIONS' && url.pathname.startsWith('/api/v1/')) requests.push(`${request.method()} ${url.pathname}`);
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': originFor(route),
          'access-control-allow-credentials': 'true',
          'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
          'access-control-allow-headers': 'Accept, Content-Type, X-XSRF-TOKEN',
        },
      });
      return;
    }
    if (homeData?.delayMs && request.method() === 'GET' && /^\/api\/v1\/(home\/|spotlight|chat\/)/.test(url.pathname)) {
      await new Promise((resolve) => setTimeout(resolve, homeData.delayMs));
    }
    if (url.pathname === '/sanctum/csrf-cookie') {
      await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': originFor(route), 'access-control-allow-credentials': 'true' } });
      return;
    }
    if (url.pathname === '/api/v1/auth/me') {
      await json(route, authenticated ? 200 : 401, authenticated ? { user } : { message: 'Unauthenticated.' });
      return;
    }
    if (url.pathname === '/api/v1/website/auth/otp/request') {
      await json(route, 202, { challenge_id: 'browser-challenge', message: 'Demo mode: use 123456 as your verification code.' });
      return;
    }
    if (url.pathname === '/api/v1/website/auth/otp/verify') {
      if (options.rejectOtp) {
        await json(route, 422, { message: 'The verification code is invalid or expired.', errors: { otp: ['The verification code is invalid or expired.'] } });
      } else if (options.newAccount) {
        await json(route, 202, { registration_required: true, challenge_id: 'browser-challenge', registration_token: '1234567890abcdefghijklmnop', message: 'Mobile number verified.' });
      } else {
        authenticated = true;
        await json(route, 200, { user });
      }
      return;
    }
    if (url.pathname === '/api/v1/website/auth/register') {
      authenticated = true;
      await json(route, 201, { user: { ...account, name: 'Registered Member', profile_type: 'boy' } });
      return;
    }
    if (url.pathname === '/api/v1/auth/logout' && request.method() === 'POST') {
      authenticated = false;
      await json(route, 200, { message: 'Signed out.' });
      return;
    }
    if (url.pathname === '/api/v1/safety/blocked' && request.method() === 'GET') {
      await json(route, 200, { data: blockedMembers, meta: { current_page: 1, last_page: 1, per_page: 20, total: blockedMembers.length } });
      return;
    }
    const unblockMatch = url.pathname.match(/^\/api\/v1\/safety\/blocked\/(\d+)$/);
    if (unblockMatch && request.method() === 'DELETE') {
      blockedMembers = blockedMembers.filter((member) => member.id !== Number(unblockMatch[1]));
      await json(route, 200, { active: false });
      return;
    }
    if (url.pathname === '/api/v1/account/deletion' && request.method() === 'POST') {
      const body = request.postDataJSON() as { confirmation?: string };
      if (body.confirmation !== 'DELETE') {
        await json(route, 422, { message: 'The confirmation must be DELETE.', errors: { confirmation: ['The confirmation must be DELETE.'] } });
      } else if (options.deletionBlocked) {
        await json(route, 422, { message: 'Your account cannot be closed yet.', errors: { account: ['You cannot close your account while a withdrawal request is in progress.'] } });
      } else {
        authenticated = false;
        await json(route, 200, { message: 'Your account has been closed.', data: { closed_at: new Date().toISOString() } });
      }
      return;
    }
    if (url.pathname === '/api/v1/home/explore' && request.method() === 'GET') {
      const role = user.profile_type === 'girl' ? 'boy' : 'girl';
      const profiles = Array.from({ length: options.exploreResults ?? 10 }, (_, index) => ({
        id: 810 + index,
        name: index < 9 ? `${role === 'boy' ? 'Boy' : 'Girl'} Explorer ${index + 1}` : index === 9 ? 'Other City Member' : `${role === 'boy' ? 'Boy' : 'Girl'} Explorer ${index + 1}`,
        age: index < 9 ? 21 + (index % 4) : 32,
        city: index < 9 ? 'Pune' : 'Delhi',
        bio: 'A verified member.',
        work: index < 9 ? `Composer ${index + 1}` : 'Teacher',
        interests: index < 9 ? ['Music'] : ['Reading'],
        photo: null,
        role,
        online: index % 2 === 0,
        verified: true,
        available_actions: index < 9 ? ['video', 'audio', 'chat'] : ['video'],
        video_coins_per_minute: 0,
        audio_coins_per_minute: 0,
        host_call_plan: null,
      }));
      const params = url.searchParams;
      const query = (params.get('q') ?? '').toLowerCase();
      const city = params.get('city');
      const interest = params.get('interest');
      const ageRange = params.get('age_range') ?? 'any';
      const actions = params.getAll('actions[]');
      // Matches ('mutual_only') and You liked ('favorites_only') both list the saved profiles in this mock.
      const favoritesOnly = params.get('favorites_only') === '1' || params.get('mutual_only') === '1';
      const pageSize = Number(params.get('per_page') ?? '8');
      const eligibleProfiles = favoritesOnly && !options.allFavorites ? profiles.filter((profile) => [810, 812, 819].includes(profile.id)) : profiles;
      const filtered = eligibleProfiles.filter((profile) => {
        const ageMatches = ageRange === 'any' || (ageRange === '18-24' && profile.age >= 18 && profile.age <= 24) || (ageRange === '25-29' && profile.age >= 25 && profile.age <= 29) || (ageRange === '30+' && profile.age >= 30);
        const text = `${profile.name} ${profile.city} ${profile.work} ${profile.interests.join(' ')}`.toLowerCase();
        return (!query || text.includes(query)) && (!city || profile.city === city) && (!interest || profile.interests.includes(interest)) && ageMatches && (!actions.length || actions.some((action) => profile.available_actions.includes(action)));
      });
      const pageNumber = Number(params.get('page') ?? '1');
      const start = (pageNumber - 1) * pageSize;
      await json(route, 200, {
        data: filtered.slice(start, start + pageSize),
        meta: { current_page: pageNumber, last_page: Math.max(1, Math.ceil(filtered.length / pageSize)), total: filtered.length },
        filters: { cities: ['Delhi', 'Pune'], interests: ['Music', 'Reading'] },
      });
      return;
    }
    if (url.pathname === '/api/v1/home/likes-received' && request.method() === 'GET') {
      // Members who liked me or showed interest in me, newest first, shaped like the backend's ReceivedLikesResponse.
      const role = user.profile_type === 'girl' ? 'boy' : 'girl';
      const total = options.allFavorites ? options.exploreResults ?? 10 : 3;
      const people = Array.from({ length: total }, (_, index) => ({
        id: 810 + index,
        name: index === 9 && options.allFavorites ? 'Other City Member' : `${role === 'boy' ? 'Boy' : 'Girl'} Explorer ${index + 1}`,
        age: index === 9 && options.allFavorites ? 32 : 21 + (index % 4),
        city: index === 9 && options.allFavorites ? 'Delhi' : 'Pune',
        bio: 'A verified member.', work: 'Composer', interests: ['Music'], photo: null, role, online: index % 2 === 0, verified: true,
        liked_you: index !== 1, interested_in_you: index === 1,
        received_at: new Date(Date.now() - (index + 1) * 3_600_000).toISOString(), liked_back: false,
      }));
      const query = (url.searchParams.get('q') ?? '').toLowerCase();
      const pageSize = Number(url.searchParams.get('per_page') ?? '24');
      const pageNumber = Number(url.searchParams.get('page') ?? '1');
      const filtered = people.filter((person) => !query || `${person.name} ${person.city}`.toLowerCase().includes(query));
      await json(route, 200, {
        data: filtered.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
        meta: { current_page: pageNumber, last_page: Math.max(1, Math.ceil(filtered.length / pageSize)), total: filtered.length },
      });
      return;
    }
    const detailMatch = url.pathname.match(/^\/api\/v1\/home\/profiles\/(\d+)$/);
    if (detailMatch && request.method() === 'GET') {
      const id = Number(detailMatch[1]);
      const role = user.profile_type === 'girl' ? 'boy' : 'girl';
      await json(route, 200, { data: { id, name: `${role === 'boy' ? 'Boy' : 'Girl'} Explorer ${id - 809}`, age: 21, city: 'Pune', bio: 'A verified member.', work: 'Composer', interests: ['Music'], photo: null, role, online: true, verified: true }, liked: false, interest_sent: false });
      return;
    }
    if (url.pathname === '/api/v1/home' && request.method() === 'GET') {
      const profile = { id: 701, name: 'Browser Member', age: 31, city: 'Mysuru', bio: 'A member from the Home API.', work: 'Designer', interests: [], photo: null, role: 'boy', online: true, verified: false };
      const person = { id: 702, name: 'API Active Member', age: 26, city: 'Pune', bio: 'A discoverable member.', work: 'Engineer', interests: [], photo: null, role: 'girl', online: true, verified: true };
      await json(route, 200, {
        profile, profile_complete: true, people: [person], liked_ids: [], interests_sent: [], interested_people: [], following_ids: [], stories: [], posts: [],
        wallet_coins: 250, people_count: 1, online_count: 1, interest_count: 0,
      });
      return;
    }
    if (url.pathname === '/api/v1/host/earnings/overview' && request.method() === 'GET') {
      await json(route, 200, { data: { currency: 'INR', withdrawable_balance: '1250.75', available_balance: '1250.75', pending_earnings: null, reserved_withdrawals: '100.00', lifetime_earnings: null, total_withdrawn: '250.00', earnings_data_available: false, coin_display: null, withdrawal: { minimum_amount: '500.00', currency: 'INR', is_eligible: !options.missingPayoutAccount } } });
      return;
    }
    if (url.pathname === '/api/v1/host/earnings/statistics' && request.method() === 'GET') {
      const unavailable = { amount: null, previous_period_amount: null, growth_percentage: null, status: 'unavailable' };
      await json(route, 200, { data: { currency: 'INR', basis: 'finalized host interaction earnings', earnings_data_available: false, today: unavailable, this_week: unavailable, this_month: unavailable } });
      return;
    }
    if (url.pathname === '/api/v1/host/earnings/chart' && request.method() === 'GET') {
      const period = url.searchParams.get('period') ?? '7d';
      const count = period === 'month' ? 17 : period === '30d' ? 30 : 7;
      const points = Array.from({ length: count }, (_, index) => {
        const date = new Date(Date.UTC(2026, 10, 17 - count + index + 1));
        return { date: date.toISOString().slice(0, 10), label: `${date.getUTCDate()} Nov`, earnings_amount: null };
      });
      await json(route, 200, { data: { period, currency: 'INR', granularity: 'day', earnings_data_available: false, total_earnings: null, points } });
      return;
    }
    if (url.pathname === '/api/v1/host/withdrawals/eligibility' && request.method() === 'GET') {
      const checks = [
        ['host_account', 'Active verified host account', true],
        ['minimum_balance', 'Minimum balance', !options.missingPayoutAccount],
        ['payout_account', 'Valid payout account added', !options.missingPayoutAccount],
        ['account_verification', 'Payout account verified', !options.missingPayoutAccount],
        ['earnings_wallet', 'INR earnings balance available', true],
      ].map(([key, label, passed]) => ({ key, label, passed }));
      await json(route, 200, { data: { is_eligible: !options.missingPayoutAccount, minimum_withdrawal: '500.00', withdrawable_balance: '1250.75', maximum_withdrawal: '1250.75', currency: 'INR', checks, blocking_reasons: options.missingPayoutAccount ? ['Valid payout account added'] : [] } });
      return;
    }
    if (url.pathname === '/api/v1/host/payout-account' && request.method() === 'GET') {
      await json(route, 200, { data: { payout_account: payoutAccount } });
      return;
    }
    if (url.pathname === '/api/v1/host/payout-account' && request.method() === 'POST') {
      payoutAccount = { id: 17, bank_name: 'New Bank', account_holder_name: 'Browser Member', masked_account_number: '••••5678', ifsc_code: 'WXYZ0123456', verification_status: 'pending', verified_at: null };
      await json(route, 201, { data: { payout_account: payoutAccount } });
      return;
    }
    if (url.pathname === '/api/v1/host/withdrawals' && request.method() === 'GET') {
      const perPage = Number(url.searchParams.get('per_page') ?? '20');
      const pageNumber = Number(url.searchParams.get('page') ?? '1');
      const offset = (pageNumber - 1) * perPage;
      await json(route, 200, { data: { data: withdrawalRows.slice(offset, offset + perPage), current_page: pageNumber, last_page: Math.max(1, Math.ceil(withdrawalRows.length / perPage)), per_page: perPage, total: withdrawalRows.length } });
      return;
    }
    if (url.pathname === '/api/v1/host/withdrawals' && request.method() === 'POST') {
      const body = request.postDataJSON() as { amount: string };
      const withdrawal = { id: 201, reference: 'browser-withdrawal-reference', amount: body.amount, currency: 'INR', status: 'pending', requested_at: new Date().toISOString(), processed_at: null, completed_at: null, settlement_reference: null, payout_method: payoutAccount ? { bank_name: payoutAccount.bank_name, masked_account_number: payoutAccount.masked_account_number } : null, rejection_reason: null };
      withdrawalRows.unshift(withdrawal);
      await json(route, 201, { data: withdrawal });
      return;
    }
    if (url.pathname === '/api/v1/spotlight' && request.method() === 'GET') {
      await json(route, 200, { enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 150 }, minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: 'Admin cancellation refunds the original coin charge once.' });
      return;
    }
    if (url.pathname === '/api/v1/spotlight/current') {
      await json(route, 200, { data: null });
      return;
    }
    if (url.pathname === '/api/v1/spotlight/bookings' && request.method() === 'GET') {
      await json(route, 200, { data: [], meta: { current_page: 1, last_page: 1 } });
      return;
    }
    if (url.pathname === '/api/v1/wallet' && request.method() === 'GET') {
      await json(route, 200, { data: { balance: walletBalance, unit: 'COIN', payments: { enabled: options.paymentsEnabled ?? true, provider: 'razorpay', mode: 'test' } } });
      return;
    }
    if (url.pathname === '/api/v1/wallet/packages') {
      await json(route, 200, { data: [
        { id: 1, code: 'STARTER', name: 'Starter', coins: 100, bonus_coins: 10, total_coins: 110, price_minor: 2000, price: '20.00', currency: 'INR', label: 'Starter' },
        { id: 2, code: 'POPULAR', name: 'Popular', coins: 300, bonus_coins: 0, total_coins: 300, price_minor: 5000, price: '50.00', currency: 'INR', label: 'Most popular' },
      ] });
      return;
    }
    if (url.pathname === '/api/v1/wallet/transactions') {
      await json(route, 200, { data: walletTransactions, meta: { current_page: 1, last_page: 1, per_page: 20, total: walletTransactions.length } });
      return;
    }
    if (url.pathname === '/api/v1/wallet/orders' && request.method() === 'POST') {
      const purchase: WalletMockOrder = { id: 12, status: 'created', package_name: 'Starter', coins: 110, amount_minor: 2000, price: '20.00', currency: 'INR', created_at: new Date().toISOString(), paid_at: null, failure_reason: null };
      await json(route, 201, { data: { order: purchase, checkout: { key: 'rzp_test_e2e', order_id: 'order_E2E', amount: 2000, currency: 'INR', name: 'Luvzy', description: 'Starter · 110 coins', prefill: { name: 'Browser Member', contact: '+919999999999' }, notes: { purchase_id: '12' } } } });
      return;
    }
    if (url.pathname === '/api/v1/wallet/orders/12/verify' && request.method() === 'POST') {
      walletBalance += 110;
      walletTransactions.unshift({ id: '55', direction: 'credit', coins: 110, balance_after: walletBalance, type: 'purchase', description: 'Coin purchase · Starter', created_at: new Date().toISOString() });
      await json(route, 200, { data: { order: { id: 12, status: 'paid', package_name: 'Starter', coins: 110, amount_minor: 2000, price: '20.00', currency: 'INR', created_at: new Date().toISOString(), paid_at: new Date().toISOString(), failure_reason: null }, wallet: { balance: walletBalance } } });
      return;
    }
    if (url.pathname === '/api/v1/home/random-call-profiles' && request.method() === 'GET') {
      const mode = url.searchParams.get('mode') === 'audio' ? 'audio' : 'video';
      await json(route, 200, { data: randomHosts, mode, minimum_coins_per_minute: 20, minimum_coins_per_minute_video: 20, minimum_coins_per_minute_audio: 10 });
      return;
    }
    if (url.pathname === '/api/v1/calls' && request.method() === 'GET') {
      await json(route, 200, { data: historyCalls, meta: { current_page: 1, last_page: 1, per_page: 20, total: historyCalls.length } });
      return;
    }
    if (url.pathname === '/api/v1/calls' && request.method() === 'POST') {
      const body = request.postDataJSON() as { random?: boolean; profile_key?: string };
      randomStartBodies.push(body);
      if (options.randomHostGone) {
        await json(route, 409, { message: 'This member is no longer available. Shuffle again to find someone else.' });
        return;
      }
      await json(route, 201, { data: { call: { ...callPayload('ringing'), direction: 'outgoing', mode: 'random', id: 77 }, rtc: { app_id: 'agora-e2e', channel: 'lvz_77_e2e', uid: 701, token: 'token-e2e', expires_at: new Date(Date.now() + 3_600_000).toISOString() } } });
      return;
    }
    const hideMatch = url.pathname.match(/^\/api\/v1\/calls\/(\d+)$/);
    if (hideMatch && request.method() === 'DELETE') {
      if (options.callDeleteRefused) {
        await json(route, 409, { message: 'Only finished calls can be removed from history.' });
        return;
      }
      historyCalls = historyCalls.filter((call) => call.id !== Number(hideMatch[1]));
      await json(route, 200, { data: { id: Number(hideMatch[1]), hidden: true } });
      return;
    }
    if (url.pathname === '/api/v1/calls/77/end' && request.method() === 'POST') {
      await json(route, 200, { data: { call: { ...callPayload('ended'), id: 77, direction: 'outgoing' } } });
      return;
    }
    if (url.pathname === '/api/v1/calls/77/heartbeat' && request.method() === 'POST') {
      await json(route, 200, { data: { call: { ...callPayload('ongoing'), id: 77, direction: 'outgoing' } } });
      return;
    }
    if (url.pathname === '/api/v1/calls/config') {
      await json(route, 200, { data: { enabled: true, app_id: 'agora-e2e', ring_timeout_seconds: 45, heartbeat_interval_seconds: 15 } });
      return;
    }
    if (url.pathname === '/api/v1/calls/incoming') {
      await json(route, 200, { data: incomingRinging ? callPayload('ringing') : null });
      return;
    }
    if (url.pathname === '/api/v1/calls/5/accept' && request.method() === 'POST') {
      incomingRinging = false;
      await json(route, 200, { data: { call: callPayload('ongoing'), rtc: { app_id: 'agora-e2e', channel: 'lvz_5_e2e', uid: 701, token: 'token-e2e', expires_at: new Date(Date.now() + 3_600_000).toISOString() } } });
      return;
    }
    if (url.pathname === '/api/v1/calls/5/heartbeat' && request.method() === 'POST') {
      await json(route, 200, { data: { call: callPayload('ongoing') } });
      return;
    }
    if (url.pathname === '/api/v1/calls/5/end' && request.method() === 'POST') {
      await json(route, 200, { data: { call: callPayload('ended') } });
      return;
    }
    if (homeData) {
      const girlPhoto = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
      if (url.pathname === '/api/v1/home/active-profiles') {
        const online = Array.from({ length: homeData.activeCount ?? 3 }, (_, index) => index).map((index) => ({ profile_key: `active-${index}`, name: `Active Girl ${index + 1}`, age: 24 + index, photo: homeData.photoUrls ? `${new URL(request.url()).origin}/api/v1/home/active-profiles/active-${index}/photo` : girlPhoto, online: true, verified: true, liked: false, interested: false, is_paid_host: false, video_call_enabled: true, audio_call_enabled: true, chat_enabled: true, coins_per_minute_video: 0, coins_per_minute_audio: 0 }));
        await json(route, 200, { data: online, online_count: online.length });
        return;
      }
      if (/^\/api\/v1\/home\/active-profiles\/[^/]+\/photo$/.test(url.pathname)) {
        await route.fulfill({ status: 200, contentType: 'image/gif', headers: { 'access-control-allow-origin': originFor(route), 'cache-control': 'private, no-store' }, body: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') });
        return;
      }
      if (url.pathname === '/api/v1/home/favorites') {
        await json(route, 200, { data: [810, 811, 812].map((id) => ({ id, profile_key: `fav-${id}`, name: `Girl Explorer ${id - 809}`, age: 21, city: 'Pune', photo: girlPhoto, online: id === 810, verified: true, role: 'girl' })) });
        return;
      }
      if (url.pathname === '/api/v1/chat/conversations') {
        await json(route, 200, { data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
        return;
      }
      if (url.pathname === '/api/v1/home/stories/settings') {
        await json(route, 200, { enabled: true, comments_enabled: true, reactions_enabled: true, max_image_bytes: 2 * 1024 * 1024, max_video_bytes: 20 * 1024 * 1024, max_video_seconds: 30 });
        return;
      }
      if (url.pathname === '/api/v1/home/stories/mine') {
        await json(route, 200, { data: myStories });
        return;
      }
      const storyAction = url.pathname.match(/^\/api\/v1\/home\/stories\/(\d+)\/(view|reaction)$/);
      if (storyAction) {
        if (storyAction[2] === 'view') await json(route, 200, { viewed: true });
        else await json(route, 200, { active: true, reaction: (request.postDataJSON() as { reaction: string | null }).reaction, reaction_count: 1 });
        return;
      }
      if (url.pathname === '/api/v1/home/stories' && request.method() === 'GET') {
        await json(route, 200, { data: [...feedStories, ...myStories], next_cursor: null });
        return;
      }
      if (url.pathname === '/api/v1/home/stories' && request.method() === 'POST') {
        storyUploads.push(request.headers()['content-type'] ?? '');
        if (homeData.uploadError === 'too-large-html') {
          await route.fulfill({ status: 413, contentType: 'text/html', headers: { 'access-control-allow-origin': originFor(route), 'access-control-allow-credentials': 'true' }, body: '<html><body><h1>413 Request Entity Too Large</h1></body></html>' });
          return;
        }
        if (homeData.uploadError === 'daily-limit') {
          await json(route, 422, { message: 'Daily submission limit reached.' });
          return;
        }
        if (homeData.uploadError === 'hang') {
          // Keeps the upload in progress so the test can cancel it; the browser aborting it ends the route.
          await new Promise((resolve) => setTimeout(resolve, 6_000));
          await route.abort().catch(() => undefined);
          return;
        }
        const created = storyRecord(300 + storyUploads.length, 701, 'Browser Member');
        myStories.unshift(created);
        await json(route, 201, { data: created, moderation_status: 'approved', video_duration_seconds: null });
        return;
      }
    }
    if (url.pathname === '/api/v1/notifications') {
      await json(route, 200, { data: [], meta: { unread_count: 0, current_page: 1, last_page: 1 } });
      return;
    }
    await json(route, 404, { message: 'Not found.' });
  });
  return { requests, randomStartBodies, storyUploads };
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel(/mobile number/i).fill('9876543210');
  await page.getByRole('button', { name: /send verification code/i }).click();
  await expect(page.getByText(/demo mode: use 123456/i)).toBeVisible();
  await page.getByLabel(/verification code digit 1/i).fill('123456');
  await page.getByRole('button', { name: /verify and sign in/i }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test('database session is required to open a protected route', async ({ page }) => {
  await mockWebsiteApi(page);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: /sign in to luvzy/i })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luvzy-react-demo-v1') ?? '{}').state?.signedIn)).toBeUndefined();
});

test('Home shows its eligible profiles and Spotlight promotion responsively', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page);
  await signIn(page);

  await expect(page.getByRole('heading', { name: /good to see you, browser/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Active Boys' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Random Video Calls' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Stories', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your Moment in the Spotlight' })).toBeVisible();
  await expect(page.getByRole('link', { name: /get featured/i })).toHaveAttribute('href', '/featured-spotlight');
  await expect(page.getByRole('heading', { name: 'Liked you', exact: true })).toBeVisible();
  const sectionPositions = await page.evaluate(() => {
    const selectors = ['#home-welcome-title', '#home-connect-title', '#home-stories-title', '.nc-spotlight-promotion', '#home-liked-you-title'];
    return selectors.map((selector) => document.querySelector(selector)?.getBoundingClientRect().top ?? -1);
  });
  expect(sectionPositions.every((position) => position >= 0)).toBe(true);
  expect(sectionPositions.every((position, index) => index === 0 || sectionPositions[index - 1] < position)).toBe(true);

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

const tinyPng = { name: 'moment.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };

test('Home shows skeletons that mirror each section while data loads, then swaps them for real content', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: { delayMs: 6000 } });
  await signIn(page);

  await expect(page.locator('.nc-home-hero-skeleton')).toBeVisible();
  await expect(page.getByText('Loading Home overview', { exact: true })).toBeAttached();
  await expect(page.getByRole('heading', { name: /good to see you, browser/i })).toHaveCount(0);
  await expect(page.locator('.nc-home-active-skeleton')).toBeVisible();
  const loadingSnapshot = await page.evaluate(() => {
    const bounds = (selector: string) => {
      const element = document.querySelector(selector);
      const rect = element?.getBoundingClientRect();
      return rect ? { width: rect.width, height: rect.height } : null;
    };
    return {
      activityBusy: document.querySelector('.nc-today-activity')?.getAttribute('aria-busy'),
      activeCount: document.querySelectorAll('.nc-active-skeleton-card').length,
      storyCount: document.querySelectorAll('.nc-home-story-skeleton').length,
      favoritesCount: document.querySelectorAll('.nc-home-favorites-skeleton .nc-interest-card').length,
      activeNameRows: document.querySelectorAll('.nc-active-skeleton-info > *').length,
      extraActiveText: document.querySelectorAll('.nc-active-skeleton-info .ncs-active-city, .nc-active-skeleton-info .nc-active-skeleton-detail').length,
      hasSpotlight: Boolean(document.querySelector('.nc-spotlight-skeleton')),
      heroBounds: bounds('.nc-home-hero'),
      bounds: [bounds('.nc-active-skeleton-card'), bounds('.nc-home-story-skeleton'), bounds('.nc-home-favorites-skeleton .nc-interest-card')],
    };
  });
  expect(loadingSnapshot).toMatchObject({ activityBusy: 'true', activeCount: 3, storyCount: 3, favoritesCount: 3, activeNameRows: 3, extraActiveText: 0, hasSpotlight: true });
  const skeletonBounds = loadingSnapshot.bounds;
  expect(skeletonBounds.every(Boolean)).toBe(true);
  // The skeletons are hidden from assistive technology; one status per section announces the loading.
  await expect(page.locator('.nc-home-active-skeleton [aria-hidden="true"]').first()).toBeAttached();
  await expect(page.getByText('Loading featured spotlight', { exact: true })).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));

  await expect(page.getByRole('heading', { name: 'Your Moment in the Spotlight' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.nc-home-hero-skeleton')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /good to see you, browser/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /^View Girl Explorer 1's profile/ })).toBeVisible();
  await expect(page.getByText('Active Girl 1, 24')).toBeVisible();
  await expect(page.locator('.nc-home-story-skeleton')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.nc-home-active-skeleton, .nc-home-story-skeleton, .nc-spotlight-skeleton, .nc-home-favorites-skeleton')).toHaveCount(0);
  const loadedHeroBounds = await page.locator('.nc-home-hero').boundingBox();
  expect(loadedHeroBounds).not.toBeNull();
  expect(loadedHeroBounds!.width).toBeCloseTo(loadingSnapshot.heroBounds!.width, 0);
  expect(loadedHeroBounds!.height).toBeCloseTo(loadingSnapshot.heroBounds!.height, 0);
  await expect(page.locator('.nc-dashboard-person')).toHaveCount(3);
  await expect(page.locator('.nc-home-story-person')).toHaveCount(3);
  await expect(page.locator('.nc-interest-card')).toHaveCount(3);
  const loadedBounds = await Promise.all([
    page.locator('.nc-dashboard-person').first().boundingBox(),
    page.locator('.nc-home-story-person').first().boundingBox(),
    page.locator('.nc-interest-card').first().boundingBox(),
  ]);
  expect(loadedBounds.every(Boolean)).toBe(true);
  for (const [skeleton, loaded] of skeletonBounds.map((bounds, index) => [bounds!, loadedBounds[index]!] as const)) {
    expect(loaded.width).toBeCloseTo(skeleton.width, 0);
    expect(loaded.height).toBeCloseTo(skeleton.height, 0);
  }
  await expect(page.locator('.nc-today-activity')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByRole('link', { name: /3 liked you/i })).toBeVisible();
});

test('a story uploaded from Home is published instantly and the member can add another', async ({ page }) => {
  test.setTimeout(60_000);
  const api = await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  await signIn(page);

  await expect(page.getByRole('button', { name: 'Create a story' })).toBeVisible();
  await page.getByRole('button', { name: 'Create a story' }).click();
  const dialog = page.getByRole('dialog', { name: /create a story/i });
  await expect(dialog.getByText(/goes live as soon as it uploads/i)).toBeVisible();
  await expect(dialog.getByText(/admin approval|pending review/i)).toHaveCount(0);
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByText('Choose one image or video').click(),
  ]);
  await fileChooser.setFiles(tinyPng);
  await dialog.getByRole('button', { name: 'Publish story' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Watch your stories' })).toBeVisible();
  await expect(page.getByText(/pending review|waiting for review/i)).toHaveCount(0);
  expect(api.storyUploads).toHaveLength(1);
  expect(api.storyUploads[0]).toMatch(/multipart\/form-data/);

  // With an active story the avatar opens the viewer and the "+" badge adds another one.
  await page.getByRole('button', { name: 'Add another story' }).click();
  await expect(page.getByRole('dialog', { name: /create a story/i })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /create a story/i })).toHaveCount(0);
});

test('an oversize story is rejected client-side and a non-JSON 413 from the server ends with a clear error', async ({ page }) => {
  test.setTimeout(60_000);
  const api = await mockWebsiteApi(page, { profileType: 'boy', homeData: { uploadError: 'too-large-html' } });
  await signIn(page);

  await page.getByRole('button', { name: 'Create a story' }).click();
  const dialog = page.getByRole('dialog', { name: /create a story/i });
  await dialog.getByLabel('Story image or video').setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(3 * 1024 * 1024) });
  await expect(dialog.getByRole('alert')).toContainText('This image is too large. Maximum size is 2 MB.');
  expect(api.storyUploads).toHaveLength(0);

  await dialog.getByLabel('Story image or video').setInputFiles(tinyPng);
  await dialog.getByRole('button', { name: 'Publish story' }).click();
  await expect(dialog.getByRole('alert')).toContainText('This file is too large to upload. Maximum size is 2 MB.');
  await expect(dialog.getByRole('button', { name: 'Publish story' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a Liked you card on Home opens that member profile', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  await signIn(page);

  const card = page.getByRole('link', { name: /^View Girl Explorer 2's profile/ });
  await expect(card).toHaveAttribute('href', '/u/811');
  await card.click();
  await expect(page).toHaveURL(/\/u\/811$/);
  await expect(page.getByRole('heading', { name: 'Girl Explorer 2, 21' })).toBeVisible();
});

for (const width of [320, 375, 768, 1280]) {
  test(`Home has no horizontal overflow at ${width}px with live sections`, async ({ page }) => {
    test.setTimeout(60_000);
    await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await expect(page.getByRole('link', { name: /^View Girl Explorer 1's profile/ })).toBeVisible();
    await expect(page.getByText('Active Girl 1, 24')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create a story' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // The create dialog must stay fully reachable (it used to sit under the mobile bottom navigation).
    await page.getByRole('button', { name: 'Create a story' }).click();
    const dialog = page.getByRole('dialog', { name: /create a story/i });
    const publish = dialog.getByRole('button', { name: 'Publish story' });
    await expect(publish).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`coin purchase opens Razorpay Checkout, verifies the payment and updates the server balance at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'boy', walletBalance: 250 });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/wallet');

    await expect(page.getByRole('heading', { name: /110 coins/ })).toBeVisible();
    await expect(page.locator('.wallet-balance strong')).toContainText('250');
    await expect(page.getByText(/demo only|sample coins/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Buy coins' }).first().click();
    await expect(page.getByText('110 coins were added to your wallet.')).toBeVisible();
    await expect(page.locator('.wallet-balance strong')).toContainText('360');
    await expect(page.locator('.nc-header-wallet')).toContainText('360');
    await expect(page.locator('.earnings-recent-list')).toContainText('Coin purchase · Starter');
    expect(api.requests).toEqual(expect.arrayContaining(['POST /api/v1/wallet/orders', 'POST /api/v1/wallet/orders/12/verify']));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });

  test(`an incoming call can be accepted into the active call view and ended at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'girl', incomingCall: true });
    await page.setViewportSize(viewport);
    await signIn(page);

    const popup = page.getByRole('dialog', { name: /incoming video call from caller boy/i });
    await expect(popup).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await popup.getByRole('button', { name: 'Accept' }).click();

    const active = page.getByRole('dialog', { name: /video call/i });
    await expect(active.getByText('Connected with Caller Boy.')).toBeVisible({ timeout: 15_000 });
    await expect(active.getByRole('button', { name: 'Mute' })).toBeEnabled({ timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await expect.poll(() => api.requests).toContain('POST /api/v1/calls/5/accept');
    await active.getByRole('button', { name: 'End call' }).click();
    await expect(active).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => api.requests).toContain('POST /api/v1/calls/5/end');
  });
}

test('new verified phone completes database registration through the API', async ({ page }) => {
  await mockWebsiteApi(page, { newAccount: true });
  await page.goto('/register');
  await page.getByLabel(/mobile number/i).fill('9876543210');
  await page.getByRole('button', { name: /send verification code/i }).click();
  await page.getByLabel(/verification code digit 1/i).fill('123456');
  await page.getByRole('button', { name: /verify phone number/i }).click();
  await expect(page.getByText(/mobile number verified: \+91 9876543210/i)).toBeVisible();
  await page.getByLabel(/full name/i).fill('Registered Member');
  await page.getByRole('button', { name: 'Boy' }).click();
  await page.getByRole('checkbox', { name: /18 or older/i }).check();
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page.getByRole('navigation', { name: /main navigation/i })).toBeVisible();
});

test('server OTP rejection leaves the visitor signed out', async ({ page }) => {
  await mockWebsiteApi(page, { rejectOtp: true });
  await page.goto('/login');
  await page.getByLabel(/mobile number/i).fill('9876543210');
  await page.getByRole('button', { name: /send verification code/i }).click();
  await page.getByLabel(/verification code digit 1/i).fill('000000');
  await page.getByRole('button', { name: /verify and sign in/i }).click();
  await expect(page.getByRole('alert')).toContainText(/invalid or expired/i);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luvzy-react-demo-v1') ?? '{}').state?.signedIn)).toBeUndefined();
});

test('mobile navigation stays inside the viewport after session login', async ({ page }) => {
  await mockWebsiteApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const nav = page.getByRole('navigation', { name: /mobile app navigation/i });
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: /explore/i }).click();
  await expect(page).toHaveURL(/\/explore$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Explore shows every verified opposite-role profile on initial load and keeps search, age, and availability filters', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'girl' });
  await signIn(page);
  await page.goto('/explore');

  await expect(page.getByRole('heading', { name: 'Explore', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Boy Explorer 1, 21/ })).toBeVisible();
  await expect(page.locator('.nc-explore-person')).toHaveCount(10);
  await expect(page.getByRole('heading', { name: 'Other City Member, 32' })).toBeVisible();
  await expect(page.getByLabel('Filter by city')).toHaveCount(0);
  await expect(page.getByLabel('Filter by interest')).toHaveCount(0);
  await page.getByLabel('Search people').fill('Composer');
  await page.getByRole('button', { name: /more filters/i }).click();
  await page.getByLabel('Age range').selectOption('18-24');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(page.locator('.nc-explore-person')).toHaveCount(9);
  await expect(page.getByRole('heading', { name: /Boy Explorer 9, 21/ })).toBeVisible();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: 'Other City Member, 32' })).toBeVisible();
  await expect(page.locator('.nc-explore-person')).toHaveCount(10);
  await page.getByRole('button', { name: 'View Boy Explorer 1, 21' }).click();
  await expect(page).toHaveURL(/\/u\/810$/);
  await expect(page.getByRole('heading', { name: 'Boy Explorer 1, 21', exact: true })).toBeVisible();
});

test('boy Explore results contain girls only', async ({ page }) => {
  await mockWebsiteApi(page, { profileType: 'boy' });
  await signIn(page);
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: /Girl Explorer 1, 21/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Boy Explorer/ })).toHaveCount(0);
});

test('Explore fetches the next profile batch as the member scrolls', async ({ page }) => {
  await mockWebsiteApi(page, { profileType: 'girl', exploreResults: 101 });
  await signIn(page);
  await page.goto('/explore');
  const cards = page.locator('.nc-explore-person');
  await expect(cards).toHaveCount(24);
  await expect(page.getByRole('button', { name: /load more profiles/i })).toHaveCount(0);
  for (const count of [48, 72, 96, 101]) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(cards).toHaveCount(count);
  }
  await expect(cards.last()).toContainText('Boy Explorer 101, 32');
});

test('Likes and Matches load saved verified profiles from the API and keep search', async ({ page }) => {
  await mockWebsiteApi(page, { profileType: 'girl' });
  await signIn(page);
  await page.goto('/likes');
  await expect(page.getByRole('heading', { name: 'Liked you', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^View Boy Explorer 1, 21\. Liked you/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^View Boy Explorer 2, 22\. Interested in you/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^View Boy Explorer 3, 23\. Liked you/ })).toBeVisible();
  await page.getByRole('button', { name: /^View Boy Explorer 1, 21/ }).click();
  await expect(page).toHaveURL(/\/u\/810$/);
  await page.goto('/matches');
  await expect(page.getByRole('heading', { name: 'Matches', exact: true })).toBeVisible();
  await expect(page.locator('.nc-explore-grid > .nc-explore-person')).toHaveCount(3);
  await expect(page.getByLabel('Filter by city')).toHaveCount(0);
  await expect(page.getByLabel('Filter by interest')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /more filters/i })).toHaveCount(0);
  await page.getByLabel('Search matches by name, city, or interests').fill('Explorer 3');
  await expect(page.getByRole('heading', { name: 'Boy Explorer 3, 23' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Boy Explorer 1, 21' })).toHaveCount(0);
  await page.getByLabel('Search matches by name, city, or interests').fill('');
  await expect(page.locator('.nc-explore-grid > .nc-explore-person')).toHaveCount(3);
});

test('Likes and Matches search and scroll-load saved profiles in 24-item batches', async ({ page }) => {
  await mockWebsiteApi(page, { profileType: 'girl', exploreResults: 49, allFavorites: true });
  await signIn(page);

  await page.goto('/likes');
  const likedCards = page.locator('.profile-grid > *');
  await expect(likedCards).toHaveCount(24);
  await expect(page.getByLabel('Search people who liked you')).toBeVisible();
  await expect(page.getByLabel('Filter by city')).toHaveCount(0);
  await expect(page.getByLabel('Filter by interest')).toHaveCount(0);
  for (const count of [48, 49]) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(likedCards).toHaveCount(count);
  }
  await expect(page.getByRole('button', { name: /load more/i })).toHaveCount(0);
  await page.getByLabel('Search people who liked you').fill('Explorer 3');
  await expect(likedCards).toHaveCount(11);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.goto('/matches');
  const matchCards = page.locator('.nc-explore-grid > .nc-explore-person');
  await expect(matchCards).toHaveCount(24);
  await expect(page.getByLabel('Filter by city')).toHaveCount(0);
  await expect(page.getByLabel('Filter by interest')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /more filters/i })).toHaveCount(0);
  for (const count of [48, 49]) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(matchCards).toHaveCount(count);
  }
  await page.getByLabel('Search matches by name, city, or interests').fill('Explorer 3');
  await expect(matchCards).toHaveCount(11);
});

test('boy accounts cannot see or open the Earnings page', async ({ page }) => {
  const api = await mockWebsiteApi(page, { profileType: 'boy' });
  await signIn(page);

  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Earnings' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('navigation', { name: 'All website sections' }).getByRole('link', { name: 'Earnings' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Mobile app navigation' }).getByText('Earnings')).toHaveCount(0);

  await page.goto('/earnings');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: 'Earnings', exact: true })).toHaveCount(0);
  expect(api.requests.some((request) => request.includes('/host/earnings/'))).toBe(false);
});

test('Earnings uses server balances, analytics, paginated history, and withdrawal requests', async ({ page }) => {
  await mockWebsiteApi(page, { seedWithdrawals: true });
  await signIn(page);
  await page.goto('/earnings');

  await expect(page.getByRole('heading', { name: 'Earnings', exact: true })).toBeVisible();
  await expect(page.locator('.earnings-balance')).toHaveText('₹1,250.75');
  await expect(page.getByText('Finalized interaction earnings are not available yet. No sample values are shown.')).toBeVisible();
  await expect(page.getByText('1.24K')).toHaveCount(0);
  await page.getByRole('button', { name: 'Last 30 Days' }).click();
  await expect(page.getByRole('button', { name: 'Last 30 Days' })).toHaveClass(/active/);

  const withdrawalList = page.locator('.earnings-recent-list article');
  await expect(withdrawalList).toHaveCount(3);
  await page.getByRole('link', { name: 'View All' }).click();
  await expect(withdrawalList).toHaveCount(20);
  await page.getByRole('button', { name: 'Load More Withdrawals' }).click();
  await expect(withdrawalList).toHaveCount(21);

  await page.locator('.earnings-quick-card').getByRole('button', { name: /request withdrawal/i }).click();
  await page.getByLabel('Amount in rupees').fill('500.00');
  await page.getByLabel(/i confirm this withdrawal request/i).check();
  await page.getByRole('button', { name: 'Submit Withdrawal Request' }).click();
  await expect(page.locator('.nc-earnings-page > p[role="status"]')).toContainText(/submitted for manual review/i);
  await expect(page.locator('.earnings-recent-list')).toContainText('₹500.00');
  await expect(page.locator('.earnings-recent-list')).toContainText('Pending');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Earnings lets an eligible host register payout details for manual verification', async ({ page }) => {
  await mockWebsiteApi(page, { missingPayoutAccount: true });
  await signIn(page);
  await page.goto('/earnings');

  await page.locator('.earnings-quick-card').getByRole('button', { name: 'Add Payout Account' }).click();
  await page.getByLabel('Account holder name').fill('Browser Member');
  await page.getByLabel('Bank name').fill('New Bank');
  await page.getByLabel('Account number').fill('123456789012');
  await page.getByLabel('IFSC code').fill('WXYZ0123456');
  await page.getByRole('button', { name: 'Save Payout Account' }).click();
  await expect(page.locator('.nc-earnings-page > p[role="status"]')).toContainText(/manual verification is required/i);
  await expect(page.locator('.earnings-quick-card')).toContainText('Pending');
  await expect(page.locator('.earnings-quick-card').getByRole('button', { name: 'Manage Payout Account' })).toBeVisible();
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Safety center lists blocked members from the API and unblocking is saved on the server at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'boy' });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/safety');

    await expect(page.getByRole('heading', { name: 'Safety center' })).toBeVisible();
    await expect(page.getByText(/blocked demo profiles|local report history|prototype/i)).toHaveCount(0);
    const rows = page.locator('.blocked-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Asha');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

    await page.getByRole('button', { name: 'Unblock Asha' }).click();
    await expect(page.getByText('Asha is no longer blocked.')).toBeVisible();
    await expect(rows).toHaveCount(1);
    expect(api.requests).toContain('DELETE /api/v1/safety/blocked/42');

    await page.reload();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Mira');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });

  test(`Account deletion closes the account through the API, signs out and shows the confirmation at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'boy' });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/delete-account');

    await expect(page.getByText(/design preview/i)).toHaveCount(0);
    await page.getByLabel(/type delete to confirm/i).fill('DELETE');
    await page.getByLabel(/reason \(optional\)/i).fill('No longer needed');
    await page.getByRole('checkbox', { name: /i understand my account will be closed/i }).check();
    await page.getByRole('button', { name: /delete my account/i }).click();

    await expect(page.getByRole('heading', { name: 'Your account has been closed' })).toBeVisible();
    expect(api.requests).toContain('POST /api/v1/account/deletion');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: /sign in to luvzy/i })).toBeVisible();
  });

  test(`Account deletion shows the server reason and keeps the member signed in at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await mockWebsiteApi(page, { profileType: 'boy', deletionBlocked: true });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/delete-account');

    await page.getByLabel(/type delete to confirm/i).fill('DELETE');
    await page.getByRole('checkbox', { name: /i understand my account will be closed/i }).check();
    await page.getByRole('button', { name: /delete my account/i }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'withdrawal request is in progress' })).toBeVisible();
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: /good to see you, browser/i })).toBeVisible();
  });
}

test('a signed-out visitor is sent to sign in from the account deletion page', async ({ page }) => {
  const api = await mockWebsiteApi(page);
  await page.goto('/delete-account');
  await expect(page.getByRole('heading', { name: 'Sign in to continue' })).toBeVisible();
  await expect(page.getByLabel(/type delete to confirm/i)).toHaveCount(0);
  expect(api.requests).not.toContain('POST /api/v1/account/deletion');
});

const randomMatchClasses = ['.nc-random-match-stage', '.nc-random-match-card', '.nc-random-match-badge', '.nc-random-match-rate', '.nc-random-match-actions'];

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`a boy shuffles a random video call, reaches the match step and starts it with the shown profile at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'boy', walletBalance: 250 });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.getByRole('button', { name: 'Find Random Call' }).click();

    const dialog = page.getByRole('dialog', { name: /how would you like to connect/i });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /video call/i }).click();
    await dialog.getByRole('button', { name: /shuffle profiles/i }).click();
    await expect(page.locator('.nc-random-shuffle-stage')).toBeVisible();
    await expect(page.locator('.nc-random-flow-dialog').getByRole('heading', { name: 'It’s a match!' })).toBeVisible({ timeout: 15_000 });
    for (const selector of randomMatchClasses) await expect(page.locator(selector)).toBeVisible();
    await expect(page.locator('.nc-random-recharge-warning')).toHaveCount(0);
    await expect(page.locator('.nc-random-match-rate')).toContainText('20');
    await expect(page.getByRole('button', { name: 'Shuffle again' })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    const box = await page.locator('.nc-random-flow-dialog').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    await page.screenshot({ path: `/tmp/luvzy-shots/random-match-${viewport.width}.png` });

    const shownName = (await page.locator('.nc-random-match-card h3').innerText()).split(',')[0];
    await page.getByRole('button', { name: 'Shuffle again' }).click();
    await expect(page.locator('.nc-random-match-card h3')).not.toContainText(shownName, { timeout: 15_000 });
    const secondName = (await page.locator('.nc-random-match-card h3').innerText()).split(',')[0];
    expect(api.requests.filter((entry) => entry === 'GET /api/v1/home/random-call-profiles')).toHaveLength(1);

    await page.getByRole('button', { name: 'Start video call' }).click();
    await expect.poll(() => api.randomStartBodies.length).toBe(1);
    expect(api.randomStartBodies[0]).toMatchObject({ type: 'video', random: true, profile_key: secondName === 'Naina' ? 'rk_aaa' : 'rk_bbb' });
    expect(api.randomStartBodies[0]).not.toHaveProperty('callee_id');
  });
}

test('random call match step shows the server message and returns to the type step when the host is gone', async ({ page }) => {
  test.setTimeout(60_000);
  const api = await mockWebsiteApi(page, { profileType: 'boy', randomHostGone: true });
  await signIn(page);
  await page.getByRole('button', { name: 'Find Random Call' }).click();
  const dialog = page.getByRole('dialog', { name: /how would you like to connect/i });
  await dialog.getByRole('button', { name: /audio call/i }).click();
  await dialog.getByRole('button', { name: /shuffle profiles/i }).click();
  await page.getByRole('button', { name: 'Start audio call' }).click({ timeout: 15_000 });
  await expect(page.getByRole('alert').filter({ hasText: 'This member is no longer available. Shuffle again to find someone else.' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: /how would you like to connect/i })).toBeVisible();
  expect(api.randomStartBodies[0]).toMatchObject({ type: 'audio', random: true });
});

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`Calls history deletes a row and removes from the details dialog through the API at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const api = await mockWebsiteApi(page, { profileType: 'boy' });
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/calls');
    const list = page.getByRole('list', { name: 'Call history' }).or(page.locator('.nc-call-activity-list'));
    await expect(list.getByText('Priya Hist')).toBeVisible();
    await expect(page.locator('button.nc-call-delete-action')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `/tmp/luvzy-shots/calls-${viewport.width}.png` });

    await page.getByRole('button', { name: 'Delete call with Priya Hist' }).click();
    await expect(list.getByText('Priya Hist')).toHaveCount(0);
    expect(api.requests).toContain('DELETE /api/v1/calls/31');
    await expect(page.locator('button.nc-call-delete-action')).toHaveCount(2);

    await page.getByRole('button', { name: 'View video call with Kavya Hist' }).click();
    const dialog = page.getByRole('dialog', { name: /call with kavya hist/i });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: `/tmp/luvzy-shots/calls-dialog-${viewport.width}.png` });
    await dialog.getByRole('button', { name: 'Remove from history' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(list.getByText('Kavya Hist')).toHaveCount(0);
    expect(api.requests).toContain('DELETE /api/v1/calls/32');
    await expect(list.getByText('Meera Hist')).toBeVisible();
  });
}

test('Calls history restores the row and shows the server message when deletion is refused', async ({ page }) => {
  const api = await mockWebsiteApi(page, { profileType: 'boy', callDeleteRefused: true });
  await signIn(page);
  await page.goto('/calls');
  await page.getByRole('button', { name: 'Delete call with Priya Hist' }).click();
  await expect.poll(() => api.requests).toContain('DELETE /api/v1/calls/31');
  await expect(page.getByRole('alert').filter({ hasText: 'Only finished calls can be removed from history.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete call with Priya Hist' })).toBeVisible();
});


const countRequests = (requests: string[]) => requests.reduce<Record<string, number>>((counts, entry) => ({ ...counts, [entry]: (counts[entry] ?? 0) + 1 }), {});

test('Home asks for each resource once per load (also under StrictMode), posts one story view and does not refetch stories when the viewer closes', async ({ page }) => {
  test.setTimeout(60_000);
  const api = await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  await signIn(page);
  await page.goto('about:blank');
  api.requests.length = 0;
  await page.goto('/home');
  await expect(page.getByRole('link', { name: /3 liked you/i })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const load = countRequests(api.requests.filter((entry) => !entry.includes('/calls/incoming')));
  // Before this round the same load issued ~22 GETs (every Home section twice, because of StrictMode's double effects).
  for (const [entry, count] of Object.entries(load)) expect(`${entry} x${count}`).toBe(`${entry} x1`);
  expect(Object.keys(load)).toEqual(expect.arrayContaining(['GET /api/v1/home/stories', 'GET /api/v1/home/stories/mine', 'GET /api/v1/home/stories/settings', 'GET /api/v1/home/likes-received', 'GET /api/v1/home/active-profiles']));
  expect(Object.values(load).reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(12);

  api.requests.length = 0;
  await page.getByRole('button', { name: "Watch Story Girl One's stories" }).click();
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toBeVisible();
  await page.waitForTimeout(800);
  expect(api.requests.filter((entry) => entry.includes('/view'))).toEqual(['POST /api/v1/home/stories/101/view']);
  // A reaction updates the label at once and the viewer keeps showing the same story (no restart, no second view).
  await page.getByRole('button', { name: /^Like; 0 reactions\./ }).click();
  await expect(page.getByRole('button', { name: /^Unlike; 1 reaction\./ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(api.requests.filter((entry) => entry.includes('/home/stories') && entry.startsWith('GET'))).toEqual([]);
  expect(api.requests.filter((entry) => entry.includes('/view'))).toHaveLength(1);
  // Reopening the same story does not post another view.
  await page.getByRole('button', { name: "Watch Story Girl One's stories" }).click();
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toBeVisible();
  await page.waitForTimeout(500);
  expect(api.requests.filter((entry) => entry.includes('/view'))).toHaveLength(1);
});

test('an in-progress story upload is cancelled from the dialog without an error', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: { uploadError: 'hang' } });
  const aborted: string[] = [];
  page.on('requestfailed', (request) => { if (request.method() === 'POST' && request.url().endsWith('/home/stories')) aborted.push(request.failure()?.errorText ?? ''); });
  await signIn(page);

  for (const close of ['Cancel', 'Close', 'Escape']) {
    await page.getByRole('button', { name: 'Create a story' }).click();
    const dialog = page.getByRole('dialog', { name: /create a story/i });
    await dialog.getByLabel('Story image or video').setInputFiles(tinyPng);
    await dialog.getByRole('button', { name: 'Publish story' }).click();
    await expect(dialog.getByRole('button', { name: 'Uploading…' })).toBeDisabled();
    if (close === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: close, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await expect.poll(() => aborted.length).toBe(3);
  expect(aborted.every((reason) => /ABORTED/i.test(reason))).toBe(true);
  // The next dialog starts clean.
  await page.getByRole('button', { name: 'Create a story' }).click();
  const dialog = page.getByRole('dialog', { name: /create a story/i });
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Publish story' })).toBeDisabled();
});

test('once the story body is sent the dialog shows Processing, cannot be closed, and then closes when the server answers', async ({ page }) => {
  test.setTimeout(60_000);
  const api = await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  // Playwright's own interception only releases the request once it is answered, so a real local server plays the part
  // of one that has read the whole body and is still processing it.
  const received: string[] = [];
  let publishedStory: unknown = null;
  const slowServer = createServer((request, response) => {
    const headers = { 'access-control-allow-origin': request.headers.origin ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Accept, Content-Type, X-XSRF-TOKEN', 'content-type': 'application/json' };
    if (request.method === 'OPTIONS') { response.writeHead(204, headers).end(); return; }
    request.on('data', () => undefined);
    request.on('end', () => {
      received.push('body');
      setTimeout(() => {
        const now = new Date().toISOString();
        const created = { id: 390, user_id: 701, author: { id: 701, name: 'Browser Member', age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'boy', online: true, verified: true }, caption: null, media_type: 'image', media_url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', status: 'approved', created_at: now, published_at: now, expires_at: new Date(Date.now() + 86_400_000).toISOString(), is_mine: true, is_following: false, viewed: false, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0 };
        publishedStory = created;
        response.writeHead(201, headers).end(JSON.stringify({ data: created, moderation_status: 'approved', video_duration_seconds: null }));
      }, 2_500);
    });
  });
  await new Promise<void>((resolve) => slowServer.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = slowServer.address() as AddressInfo;
    await page.route(/\/api\/v1\/home\/stories$/, async (route) => {
      if (route.request().method() !== 'POST') { await route.fallback(); return; }
      await route.continue({ url: `http://127.0.0.1:${port}/api/v1/home/stories` });
    });
    // After publishing, the member's own list (read again after the upload) contains the story.
    await page.route(/\/api\/v1\/home\/stories\/mine$/, async (route) => {
      if (!publishedStory) { await route.fallback(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': route.request().headers().origin ?? 'http://127.0.0.1:4173', 'access-control-allow-credentials': 'true' }, body: JSON.stringify({ data: [publishedStory] }) });
    });
    await signIn(page);
    await page.getByRole('button', { name: 'Create a story' }).click();
    const dialog = page.getByRole('dialog', { name: /create a story/i });
    await dialog.getByLabel('Story image or video').setInputFiles(tinyPng);
    await dialog.getByRole('button', { name: 'Publish story' }).click();
    await expect(dialog.getByRole('button', { name: 'Processing…' })).toBeDisabled();
    await expect(dialog.getByRole('status')).toContainText(/can no longer be cancelled/i);
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    expect(received).toEqual(['body']);
    await expect(dialog).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Watch your stories' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(api.storyUploads).toEqual([]);
  } finally {
    slowServer.close();
  }
});

for (const [width, height] of [[360, 740], [375, 800]]) {
  test(`the story dialog shows a server error as an error and keeps Publish and Cancel in view at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await mockWebsiteApi(page, { profileType: 'boy', homeData: { uploadError: 'daily-limit' } });
    await signIn(page);
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: 'Create a story' }).click();
    const dialog = page.getByRole('dialog', { name: /create a story/i });
    await dialog.getByLabel('Story image or video').setInputFiles(tinyPng);
    await expect(dialog.getByRole('button', { name: 'Publish story' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: 'Publish story' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole('button', { name: 'Publish story' }).click();
    const alert = dialog.getByRole('alert');
    await expect(alert).toContainText('Daily submission limit reached.');
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Publish story' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
    // Same styling as the app's other form errors, not the muted dialog paragraph.
    await expect(alert).toHaveClass(/form-error/);
    expect(await alert.evaluate((node) => getComputedStyle(node).color)).toBe('rgb(255, 176, 195)');
    expect(await alert.evaluate((node) => getComputedStyle(node).borderTopWidth)).toBe('1px');
  });
}

test('story viewer shows previous on the left and next on the right, and the small controls have 44px hit areas', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  await signIn(page);
  // A story of my own makes the "Add another story" badge appear.
  await page.getByRole('button', { name: 'Create a story' }).click();
  const create = page.getByRole('dialog', { name: /create a story/i });
  await create.getByLabel('Story image or video').setInputFiles(tinyPng);
  await create.getByRole('button', { name: 'Publish story' }).click();
  await expect(create).toHaveCount(0);

  const hitAreaIsAtLeast44 = (selector: string) => page.evaluate((target) => {
    const element = document.querySelector<HTMLElement>(target)!;
    const box = element.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    // Walk outwards from the centre: the element must still be the hit target 21px away in every direction.
    return [[21, 0], [-21, 0], [0, 21], [0, -21]].every(([dx, dy]) => { const hit = document.elementFromPoint(cx + dx, cy + dy); return hit === element || element.contains(hit); });
  }, selector);
  await page.getByRole('button', { name: 'Add another story' }).scrollIntoViewIfNeeded();
  expect(await hitAreaIsAtLeast44('.nc-home-story-add-button')).toBe(true);

  await page.getByRole('button', { name: 'Watch Story Girl One\'s stories' }).click();
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toBeVisible();
  for (const width of [1280, 1000, 760]) {
    await page.setViewportSize({ width, height: 800 });
    const [previous, next] = await Promise.all([page.locator('.nc-story-floating-nav.prev').boundingBox(), page.locator('.nc-story-floating-nav.next').boundingBox()]);
    expect(previous!.x + previous!.width).toBeLessThan(next!.x);
    await expect(page.locator('.nc-story-floating-nav.prev svg')).toHaveClass(/lucide-arrow-left/);
    await expect(page.locator('.nc-story-floating-nav.next svg')).toHaveClass(/lucide-arrow-right/);
  }
  expect(await hitAreaIsAtLeast44('.nc-story-pause-control')).toBe(true);
  await page.keyboard.press('Escape');

  await page.goto('/home/profile/811');
  await expect(page.getByRole('heading', { name: 'Girl Explorer 2, 21' })).toBeVisible();
  const back = await page.locator('.profile-back-link').boundingBox();
  expect(back!.height).toBeLessThan(32);
  expect(await page.evaluate(() => {
    const element = document.querySelector<HTMLElement>('.profile-back-link')!;
    const box = element.getBoundingClientRect();
    return [-21, 21].every((dy) => document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2 + dy) === element);
  })).toBe(true);
  // The info card keeps its padding at every width so the text is never flush with the card edge.
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const padding = await page.locator('.profile-detail-info').evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft));
    expect(padding).toBeGreaterThanOrEqual(18);
  }
});

test('at 375px the liked-you skeleton includes the "View all likes" placeholder in the same place as the loaded button', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: { delayMs: 2500 } });
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page);
  const skeleton = page.locator('.nc-interested-all-skeleton');
  await expect(skeleton).toBeVisible();
  const before = await skeleton.boundingBox();
  const sectionTopBefore = await page.locator('#home-liked-you').evaluate((node) => node.getBoundingClientRect().top);
  await expect(page.getByRole('link', { name: /view all likes/i })).toBeVisible({ timeout: 15_000 });
  const after = await page.getByRole('link', { name: /view all likes/i }).boundingBox();
  const sectionTopAfter = await page.locator('#home-liked-you').evaluate((node) => node.getBoundingClientRect().top);
  expect(Math.abs(sectionTopAfter - sectionTopBefore)).toBeLessThan(2);
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);
  expect(Math.abs(after!.height - before!.height)).toBeLessThan(2);
  expect(Math.abs(after!.width - before!.width)).toBeLessThan(8);
});

for (const role of ['boy', 'girl'] as const) {
  test(`a cold /home load as a ${role} makes one API call per resource and polls calls/incoming once up front`, async ({ page }) => {
    test.setTimeout(60_000);
    // Twelve online members whose photos are real URLs, like the API's /home/active-profiles/{key}/photo.
    const api = await mockWebsiteApi(page, { profileType: role, homeData: { activeCount: 12, photoUrls: true } });
    await signIn(page);
    await page.goto('about:blank');
    api.requests.length = 0;
    const incomingAt: number[] = [];
    const started = Date.now();
    page.on('request', (request) => { if (request.url().includes('/api/v1/calls/incoming')) incomingAt.push(Date.now() - started); });
    await page.goto('/home');
    await expect(page.getByRole('link', { name: /3 liked you/i })).toBeVisible();
    await page.waitForLoadState('networkidle');

    const photos = api.requests.filter((entry) => /\/home\/active-profiles\/[^/]+\/photo$/.test(entry));
    const calls = countRequests(api.requests.filter((entry) => !photos.includes(entry) && !entry.includes('/calls/incoming')));
    // There is no per-card detail request: the list already carries what a card shows, and each card only loads its own photo (once).
    expect(Object.keys(calls).filter((entry) => /\/home\/active-profiles\/[^/]+$/.test(entry))).toEqual([]);
    expect(new Set(photos).size).toBe(photos.length);
    for (const [entry, count] of Object.entries(calls)) expect(`${entry} x${count}`).toBe(`${entry} x1`);
    // The first ring poll happens once; the next one is the regular 3 s tick, never a burst at load.
    expect(incomingAt.length).toBeGreaterThanOrEqual(1);
    for (let index = 1; index < incomingAt.length; index += 1) expect(incomingAt[index] - incomingAt[index - 1]).toBeGreaterThan(2500);
    // 12 (boy) or 13 (girl, which also loads /home) data calls + the first calls/incoming = 13 or 14 API calls in total.
    const total = Object.keys(calls).length + 1;
    expect(total).toBe(role === 'boy' ? 13 : 14);
  });
}

test('story viewer tap zones: right half goes to the next story and left half goes back at 375px', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  await page.setViewportSize({ width: 375, height: 667 });
  await signIn(page);

  await page.getByRole('button', { name: "Watch Story Girl One's stories" }).click();
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toBeVisible();
  const [previous, next] = await Promise.all([page.locator('.nc-story-tap.prev').boundingBox(), page.locator('.nc-story-tap.next').boundingBox()]);
  // Two different halves that never overlap, each starting where the other ends, below the header and above the footer.
  expect(previous!.x).toBeCloseTo(0, 0);
  expect(previous!.x + previous!.width).toBeCloseTo(next!.x, 0);
  expect(next!.x + next!.width).toBeCloseTo(375, 0);
  expect(previous!.y).toBeGreaterThan(100);
  expect(previous!.y + previous!.height).toBeLessThan(667 - 100);
  const middle = previous!.y + previous!.height / 2;

  await page.mouse.click(300, middle);
  await expect(page.getByRole('dialog', { name: /story girl two/i })).toBeVisible();
  await page.mouse.click(75, middle);
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toBeVisible();
  // Left of the first story has nothing before it, so the viewer closes instead of jumping forward.
  await page.mouse.click(75, middle);
  await expect(page.getByRole('dialog', { name: /story girl one/i })).toHaveCount(0);
});

for (const width of [375, 768]) {
  test(`the page footer sits fully above the fixed bottom nav at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
    await page.setViewportSize({ width, height: 700 });
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Stories', exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const nav = await page.locator('.bottom-nav').boundingBox();
    const logo = await page.locator('.auth-footer-logo').boundingBox();
    const copyright = await page.locator('.auth-footer-inner p').boundingBox();
    expect(logo!.y + logo!.height).toBeLessThanOrEqual(nav!.y);
    expect(copyright!.y + copyright!.height).toBeLessThanOrEqual(nav!.y);
    // Nothing from the nav is on top of the footer content.
    expect(await page.evaluate(() => {
      const target = document.querySelector('.auth-footer-logo')!.getBoundingClientRect();
      const hit = document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2);
      return Boolean(hit?.closest('.auth-footer'));
    })).toBe(true);
  });
}

test('the video badge on a story avatar does not cover the member name at 768px', async ({ page }) => {
  test.setTimeout(60_000);
  await mockWebsiteApi(page, { profileType: 'boy', homeData: {} });
  const video = {
    id: 150, user_id: 920, author: { id: 920, name: 'Video Story Member With A Long Name', age: 25, city: 'Pune', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true },
    caption: null, media_type: 'video', media_url: 'data:video/mp4;base64,AAAA', status: 'approved', created_at: new Date().toISOString(), published_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86_400_000).toISOString(), is_mine: false, is_following: false, viewed: false, view_count: 0, reaction: null, reaction_count: 0, comment_count: 0,
  };
  // Registered after the shared mock, so it answers the Stories feed first.
  await page.route(/\/api\/v1\/home\/stories(\?|$)/, (route) => route.request().method() === 'GET' ? route.fulfill({
    status: 200, contentType: 'application/json',
    headers: { 'access-control-allow-origin': route.request().headers().origin ?? 'http://127.0.0.1:4173', 'access-control-allow-credentials': 'true' },
    body: JSON.stringify({ data: [video], next_cursor: null }),
  }) : route.fallback());
  await page.setViewportSize({ width: 768, height: 900 });
  await signIn(page);

  const person = page.getByRole('button', { name: /Watch Video Story Member With A Long Name/ });
  await expect(person.locator('.nc-home-story-video')).toBeVisible();
  const [badge, name] = await Promise.all([person.locator('.nc-home-story-video').boundingBox(), person.locator('strong').boundingBox()]);
  expect(badge!.y + badge!.height).toBeLessThanOrEqual(name!.y);
});
