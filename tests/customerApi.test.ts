import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, VERIFICATION_PENDING_EVENT } from '../src/services/customerApi';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const calledUrls = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([url]) => String(url));

describe('customerApi requests', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } })));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('omits the search parameter when the chat search is empty or blank, and sends it trimmed otherwise', async () => {
    await customerApi.chatConversations('', 1);
    await customerApi.chatConversations('   ', 2);
    await customerApi.chatConversations('  ann ', 1);
    const [empty, blank, term] = calledUrls(fetchMock);
    expect(empty).toMatch(/\/chat\/conversations\?page=1$/);
    expect(empty).not.toContain('search');
    expect(blank).toMatch(/\/chat\/conversations\?page=2$/);
    expect(term).toMatch(/\/chat\/conversations\?search=ann&page=1$/);
  });

  it('loads the referral summary page and sends referral_code only when given at registration', async () => {
    await customerApi.referrals(3);
    expect(calledUrls(fetchMock).at(-1)).toMatch(/\/api\/v1\/referrals\?page=3$/);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ user: { id: 1 } })));
    const base = { phone: '+919876543210', challenge_id: 'c', registration_token: 't', name: 'A', account_type: 'boy' as const, notifications_enabled: false, adult_consent: true, date_of_birth: '1995-01-01' };
    await customerApi.register({ ...base, referral_code: 'ABCD2345' });
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)![1].body));
    expect(body.referral_code).toBe('ABCD2345');
  });

  it('shares one request between identical GETs that are in flight together', async () => {
    const [first, second, mine, mineAgain] = await Promise.all([
      customerApi.homeStorySettings(), customerApi.homeStorySettings(), customerApi.myHomeStories(), customerApi.myHomeStories(),
    ]);
    expect(first).toBe(second);
    expect(mine).toBe(mineAgain);
    expect(calledUrls(fetchMock).filter((url) => url.endsWith('/home/stories/settings'))).toHaveLength(1);
    expect(calledUrls(fetchMock).filter((url) => url.endsWith('/home/stories/mine'))).toHaveLength(1);
    // The heavy home snapshot is shared too.
    const [home, homeAgain] = await Promise.all([customerApi.home(), customerApi.home()]);
    expect(home).toBe(homeAgain);
    expect(calledUrls(fetchMock).filter((url) => url.endsWith('/home'))).toHaveLength(1);
    // Different parameters are different requests; a settled request is fetched again next time.
    await Promise.all([customerApi.homeStories('all'), customerApi.homeStories('following'), customerApi.homeStories('all')]);
    expect(calledUrls(fetchMock).filter((url) => url.includes('/home/stories?filter='))).toHaveLength(2);
    await customerApi.homeStorySettings();
    expect(calledUrls(fetchMock).filter((url) => url.endsWith('/home/stories/settings'))).toHaveLength(2);
  });

  it('does not share calls that carry their own AbortSignal', async () => {
    await Promise.all([customerApi.chatConversations('', 1, new AbortController().signal), customerApi.chatConversations('', 1, new AbortController().signal)]);
    expect(calledUrls(fetchMock).filter((url) => url.includes('/chat/conversations'))).toHaveLength(2);
  });

  it('lets every sharer see a failure and then retries from scratch', async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(jsonResponse({ message: 'Server error.' }, 500)));
    const results = await Promise.allSettled([customerApi.favorites(), customerApi.favorites()]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(calledUrls(fetchMock)).toHaveLength(1);
    await expect(customerApi.favorites()).resolves.toBeDefined();
    expect(calledUrls(fetchMock)).toHaveLength(2);
  });

  it('never answers a read started after a write with a read that began before it', async () => {
    let releaseRead!: () => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { releaseRead = () => resolve(jsonResponse({ data: [] })); }));
    const early = customerApi.favorites();
    fetchMock.mockImplementation((url: string) => Promise.resolve(jsonResponse(String(url).includes('/interactions/') ? { active: true } : { data: [] })));
    await customerApi.setHomeInteraction(5, 'interest', true);
    const late = customerApi.favorites();
    expect(late).not.toBe(early);
    releaseRead();
    await Promise.all([early, late]);
  });

  it('clearCallHistory POSTs the highest loaded call id to /calls/history/clear', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ data: { cleared_through_id: 12, cleared: true } })));
    const result = await customerApi.clearCallHistory(12);
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(String(url)).toMatch(/\/calls\/history\/clear$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ up_to_id: 12 });
    expect(result.data).toEqual({ cleared_through_id: 12, cleared: true });
  });
});

describe('customerApi 403 verification_pending', () => {
  const toasts: unknown[] = [];
  const onToast = (event: Event) => toasts.push((event as CustomEvent).detail);
  let pendingEvents = 0;
  const onPending = () => { pendingEvents += 1; };
  beforeEach(() => {
    toasts.length = 0; pendingEvents = 0;
    window.addEventListener('luvzy:toast', onToast);
    window.addEventListener(VERIFICATION_PENDING_EVENT, onPending);
  });
  afterEach(() => {
    window.removeEventListener('luvzy:toast', onToast);
    window.removeEventListener(VERIFICATION_PENDING_EVENT, onPending);
    vi.unstubAllGlobals();
  });

  it('dispatches VERIFICATION_PENDING_EVENT, skips the server toast and still rejects with the 403', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Waiting.', code: 'verification_pending', toast: { type: 'warning', title: 'Blocked', message: 'Nope' } }, 403))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 403, message: 'Waiting.' });
    expect(pendingEvents).toBe(1);
    expect(toasts).toEqual([]);
  });

  it.each(['host_terms_required', 'account_deactivated', 'account_unverified'])('403 %s also dispatches the event, shows no toast and rejects', async (code) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Blocked.', code, toast: { type: 'warning', title: 'Blocked', message: 'Nope' } }, 403))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 403, message: 'Blocked.' });
    expect(pendingEvents).toBe(1);
    expect(toasts).toEqual([]);
  });

  it('account_deactivated and account_unverified on a non-403 status do not fire the event', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Oops.', code: 'account_deactivated' }, 401))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 401 });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Oops.', code: 'account_unverified' }, 422))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 422 });
    expect(pendingEvents).toBe(0);
  });

  it('a plain 403 without the code still shows its toast and does not fire the event', async () => {
    const toast = { type: 'warning', title: 'Not allowed', message: 'You cannot do that.' };
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Forbidden.', toast }, 403))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 403 });
    expect(pendingEvents).toBe(0);
    expect(toasts).toEqual([toast]);
  });

  it('the code on a non-403 status does not fire the event', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Oops.', code: 'verification_pending' }, 422))));
    await expect(customerApi.favorites()).rejects.toMatchObject({ status: 422 });
    expect(pendingEvents).toBe(0);
  });
});

describe('customerApi city', () => {
  const csrfOr = (body: () => Response) => (url: RequestInfo | URL) => Promise.resolve(String(url).includes('csrf-cookie') ? new Response(null, { status: 204 }) : body());
  afterEach(() => { vi.unstubAllGlobals(); });

  it('register sends the city in the request body', async () => {
    const fetchMock = vi.fn(csrfOr(() => jsonResponse({ user: { id: 1 } })));
    vi.stubGlobal('fetch', fetchMock);
    await customerApi.register({ phone: '+919876543210', challenge_id: 'c', registration_token: 't', name: 'A B', account_type: 'boy', notifications_enabled: true, adult_consent: true, city: 'Chennai' });
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/website/auth/register'))!;
    expect(JSON.parse(String((call[1] as RequestInit).body)).city).toBe('Chennai');
  });
});
