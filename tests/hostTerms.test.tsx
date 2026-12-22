import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import TermsOfServicePage from '../src/app/TermsOfServicePage';
import { clearLegalDocumentCache, type TermsDocument } from '../src/app/useLegalDocument';
import { ApiRequestError, customerApi, type Customer, type HostTermsPayload } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';
import { legalBody, legalFixture, stubLegalApi } from './legalDocs';

const VERSION = '2026-12-22';
const OUTDATED = 'The Host Terms were just updated. Please reload the page and review them again. If this keeps happening, try again later.';
const CHECKBOX_LABEL_TEXT = 'I have read and agree to the Host Terms & Conditions.';
// jsdom puts a space around the inline link when it computes the name; browsers do not.
const CHECKBOX_LABEL = /^I have read and agree to the Host Terms & Conditions ?\.$/;

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Address /></MemoryRouter>);
const address = () => screen.getByTestId('address').textContent;
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const terms = (status: 'accepted' | 'required'): HostTermsPayload => status === 'required'
  ? { status, current_version: VERSION, accepted_version: null, accepted_at: null }
  : { status, current_version: VERSION, accepted_version: VERSION, accepted_at: '2026-12-22T10:00:00+00:00' };
const girl = (verification: 'pending' | 'verified', hostTerms: HostTermsPayload | null): Customer => ({
  id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true,
  verification_status: verification, host_terms: hostTerms,
});

/** Signs a girl in (as the first account check would map her) and stubs the member APIs. */
function signInGirl(verification: 'pending' | 'verified', status: 'accepted' | 'required') {
  signInWithStubs({ role: 'girl' });
  const hostTerms = terms(status);
  useDemoStore.getState().signIn({
    id: 7, name: 'Meera Nair', role: 'girl', verificationPending: verification === 'pending',
    hostTerms: { status, currentVersion: hostTerms.current_version, acceptedVersion: hostTerms.accepted_version, acceptedAt: hostTerms.accepted_at },
  });
  const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: girl(verification, hostTerms) });
  vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  const accept = vi.spyOn(customerApi, 'acceptHostTerms').mockResolvedValue({ host_terms: terms('accepted') });
  return { me, accept };
}
const pendingHeading = () => screen.findByRole('heading', { name: 'Your profile is being verified' });
const updatedHeading = () => screen.findByRole('heading', { name: 'Our Host Terms have been updated' });

// The English text and its sha256 live in the backend repo (HostTermsAcceptanceTest, LegalDocumentTest); the website only has
// to render what the endpoint serves, so these tests use the backend's fixture and are skipped when that repo is absent.
const termsContent = legalFixture<TermsDocument>('terms-of-service');

describe.skipIf(!termsContent)('Terms page: Host Terms section', () => {
  beforeEach(() => { clearLegalDocumentCache(); stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', termsContent!, { revision: '1.1', host_terms: { version: termsContent!.hostTermsVersion!, sha256: termsContent!.hostTermsSha256! } }) }); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const hostSection = () => termsContent!.sections.find((section) => section.id === 'host-terms')!;

  it('renders the host-terms section with its 10 subsection headings, the plan table and the note', async () => {
    render(<MemoryRouter><TermsOfServicePage /></MemoryRouter>);
    await screen.findByRole('heading', { level: 2, name: 'Host Terms & Conditions' });
    const section = document.getElementById('host-terms') as HTMLElement;
    const headings = within(section).getAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(10);
    expect(headings.map((heading) => heading.textContent)).toEqual(hostSection().subsections!.map((subsection) => subsection.title));
    for (const subsection of hostSection().subsections!) expect(document.getElementById(subsection.id)).toContainElement(screen.getByRole('heading', { level: 3, name: subsection.title }));
    const planTable = within(section).getByRole('region', { name: '3. Paid chats, calls and Coins table' });
    expect(within(planTable).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(hostSection().subsections![2].table!.headers);
    expect(within(planTable).getAllByRole('row')).toHaveLength(hostSection().subsections![2].table!.rows.length + 1);
    expect(section.querySelectorAll('.terms-bullets')).toHaveLength(1);
    // The published host section has no draft note; render one only when the document carries it.
    const note = hostSection().note;
    if (note) expect(section.querySelector('.terms-note')).toHaveTextContent(note);
    else expect(section.querySelector('.terms-note')).toBeNull();
  });

  it('keeps one table-of-contents entry for the host terms and none for its subsections', async () => {
    render(<MemoryRouter><TermsOfServicePage /></MemoryRouter>);
    await screen.findByRole('heading', { level: 2, name: 'Host Terms & Conditions' });
    const toc = screen.getByRole('navigation', { name: 'Terms sections' });
    expect(within(toc).getAllByRole('link', { name: 'Host Terms & Conditions' })).toHaveLength(1);
    expect(within(toc).getAllByRole('link')).toHaveLength(termsContent!.sections.length + 1);
    expect(within(toc).queryByRole('link', { name: /Eligibility$/ })).not.toBeInTheDocument();
  });

  it('serves the host terms version the app asks members to accept', () => {
    expect(termsContent!.hostTermsVersion).toBe(VERSION);
  });

  it.each(['host-terms', 'host-eligibility'])('/terms#%s lands on the element', async (id) => {
    resetAppState();
    useDemoStore.setState({ authStatus: 'anonymous' });
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { scrolled.push(this.id); };
    try {
      renderAt(`/terms#${id}`);
      await waitFor(() => expect(scrolled).toContain(id));
      expect(document.getElementById(id)).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      vi.restoreAllMocks();
    }
  });
});

describe('customerApi host terms', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('POSTs {version, accepted: true} to /host-terms/acceptance', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ host_terms: terms('accepted') })));
    vi.stubGlobal('fetch', fetchMock);
    const result = await customerApi.acceptHostTerms(VERSION);
    expect(result.host_terms.status).toBe('accepted');
    const [url, init] = fetchMock.mock.calls.find(([target]) => String(target).includes('/host-terms/acceptance'))! as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/\/api\/v1\/host-terms\/acceptance$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ version: VERSION, accepted: true });
  });

  it('exposes the 409 status so the page can ask for a reload', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Outdated.', code: 'host_terms_outdated', current_version: '2026-12-01' }, 409))));
    await expect(customerApi.acceptHostTerms(VERSION)).rejects.toMatchObject({ status: 409 });
  });
});

describe('Host Terms acceptance on /verification-pending', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('pending + required: shows the consent block with an unchecked required checkbox and a disabled "Submit for verification" button', async () => {
    signInGirl('pending', 'required');
    renderAt('/verification-pending');
    await pendingHeading();
    const checkbox = screen.getByRole('checkbox', { name: CHECKBOX_LABEL });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeRequired();
    expect(checkbox.closest('label')).toHaveTextContent(CHECKBOX_LABEL_TEXT);
    expect(screen.getByRole('button', { name: 'Submit for verification' })).toBeDisabled();
    expect(screen.getByText(/We record the version you accept, the time, your IP address and device details as evidence of your agreement\./)).toBeInTheDocument();
    expect(screen.queryByText('Waiting for verification')).not.toBeInTheDocument();
    expect(screen.getByText('Accept Host Terms')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
  });

  it('links the Host Terms and the Privacy Policy to open in a new tab', async () => {
    signInGirl('pending', 'required');
    renderAt('/verification-pending');
    await pendingHeading();
    const termsLink = screen.getByRole('link', { name: 'Host Terms & Conditions' });
    expect(termsLink).toHaveAttribute('href', '/terms#host-terms');
    expect(termsLink).toHaveAttribute('target', '_blank');
    expect(termsLink).toHaveAttribute('rel', 'noopener noreferrer');
    const privacy = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(privacy).toHaveAttribute('href', '/privacy-policy');
    expect(privacy).toHaveAttribute('target', '_blank');
    expect(privacy).toHaveAttribute('rel', 'noopener noreferrer');
    // Both open another tab, so this page (and the checkbox) stays as it is.
    expect(screen.getByRole('checkbox', { name: CHECKBOX_LABEL })).toBeInTheDocument();
  });

  it('enables the button once the box is checked and sends {version: 2026-12-22} once', async () => {
    const { accept } = signInGirl('pending', 'required');
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await pendingHeading();
    const button = screen.getByRole('button', { name: 'Submit for verification' });
    await user.click(screen.getByRole('checkbox', { name: CHECKBOX_LABEL }));
    expect(button).toBeEnabled();
    await user.click(button);
    await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
    expect(accept).toHaveBeenCalledWith(VERSION);
  });

  it('a double click sends one request and keeps the button disabled while it is in flight', async () => {
    const { accept } = signInGirl('pending', 'required');
    let finish: (value: { host_terms: HostTermsPayload }) => void = () => undefined;
    accept.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await pendingHeading();
    await user.click(screen.getByRole('checkbox', { name: CHECKBOX_LABEL }));
    await user.dblClick(screen.getByRole('button', { name: 'Submit for verification' }));
    expect(accept).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Submitting…' })).toBeDisabled();
    await act(async () => { finish({ host_terms: terms('accepted') }); });
  });

  it('success: the checkbox goes away and the normal waiting state shows (pending girl stays on the page)', async () => {
    const { me } = signInGirl('pending', 'required');
    me.mockResolvedValue({ user: girl('pending', terms('accepted')) });
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await pendingHeading();
    await user.click(screen.getByRole('checkbox', { name: CHECKBOX_LABEL }));
    await user.click(screen.getByRole('button', { name: 'Submit for verification' }));
    expect(await screen.findByText('Waiting for verification')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeInTheDocument();
    expect(address()).toBe('/verification-pending');
    expect(useDemoStore.getState().profile.hostTerms?.status).toBe('accepted');
    expect(useDemoStore.getState().profile.verificationPending).toBe(true);
    // The shared account check ran as well.
    await waitFor(() => expect(me).toHaveBeenCalled());
  });

  it('pending + accepted: the page is exactly the waiting page, no checkbox', async () => {
    signInGirl('pending', 'accepted');
    renderAt('/verification-pending');
    await pendingHeading();
    expect(screen.getByText('Waiting for verification')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit for verification|Accept and continue/ })).not.toBeInTheDocument();
    expect(screen.getByText('Profile review')).toBeInTheDocument();
  });

  it('pending with host_terms null (older API) shows no checkbox', async () => {
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', verificationPending: true, hostTerms: null });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: girl('pending', null) });
    renderAt('/verification-pending');
    await pendingHeading();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('verified + required: a protected page sends her to /verification-pending, with the update heading and "Accept and continue"', async () => {
    signInGirl('verified', 'required');
    renderAt('/home');
    expect(await updatedHeading()).toBeInTheDocument();
    expect(address()).toBe('/verification-pending');
    expect(screen.getByText(/we’ve updated the Host Terms & Conditions\. Please read and accept them to continue using LUVZY\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept and continue' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Submit for verification' })).not.toBeInTheDocument();
    expect(screen.queryByText('Waiting for verification')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Mobile app navigation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
  });

  it('verified + required: accepting opens /home', async () => {
    const { me, accept } = signInGirl('verified', 'required');
    me.mockResolvedValue({ user: girl('verified', terms('accepted')) });
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await updatedHeading();
    await user.click(screen.getByRole('checkbox', { name: CHECKBOX_LABEL }));
    await user.click(screen.getByRole('button', { name: 'Accept and continue' }));
    await waitFor(() => expect(address()).toBe('/home'));
    expect(accept).toHaveBeenCalledWith(VERSION);
    expect(useDemoStore.getState().profile.hostTerms?.status).toBe('accepted');
  });

  it('verified + accepted: /verification-pending goes to /home', async () => {
    signInGirl('verified', 'accepted');
    renderAt('/verification-pending');
    await waitFor(() => expect(address()).toBe('/home'));
  });

  it('409 shows the reload message inline, keeps the checkbox checked and the focus on the button', async () => {
    const { accept } = signInGirl('pending', 'required');
    accept.mockRejectedValue(new ApiRequestError('Outdated.', {}, 409, { code: 'host_terms_outdated', current_version: '2026-12-01' }));
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await pendingHeading();
    const checkbox = screen.getByRole('checkbox', { name: CHECKBOX_LABEL });
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Submit for verification' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(OUTDATED);
    expect(checkbox).toBeChecked();
    expect(checkbox.getAttribute('aria-describedby')).toContain(alert.id);
    const button = screen.getByRole('button', { name: 'Submit for verification' });
    expect(button).toBeEnabled();
    await waitFor(() => expect(button).toHaveFocus());
    expect(address()).toBe('/verification-pending');
  });

  it('another failure shows a generic inline error and lets her try again', async () => {
    const { accept } = signInGirl('pending', 'required');
    accept.mockRejectedValueOnce(new ApiRequestError('Server error', {}, 500));
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await pendingHeading();
    await user.click(screen.getByRole('checkbox', { name: CHECKBOX_LABEL }));
    await user.click(screen.getByRole('button', { name: 'Submit for verification' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not record your agreement. Please check your connection and try again.');
    expect(screen.getByRole('checkbox', { name: CHECKBOX_LABEL })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Submit for verification' }));
    await waitFor(() => expect(accept).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe('Host Terms lock: earnings stay available', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const spyHostApis = () => ({
    overview: vi.spyOn(customerApi, 'hostEarningsOverview').mockResolvedValue({ data: { currency: 'INR', withdrawable_balance: '1250.75', reserved_withdrawals: null, earnings_data_available: false } } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsOverview>>),
    statistics: vi.spyOn(customerApi, 'hostEarningsStatistics').mockResolvedValue({ data: {} } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsStatistics>>),
    chart: vi.spyOn(customerApi, 'hostEarningsChart').mockResolvedValue({ data: { period: '7d', currency: 'INR', granularity: 'day', earnings_data_available: false, total_earnings: null, points: [] } } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsChart>>),
    eligibility: vi.spyOn(customerApi, 'hostWithdrawalEligibility').mockResolvedValue({ data: { currency: 'INR', is_eligible: false, checks: [] } } as unknown as Awaited<ReturnType<typeof customerApi.hostWithdrawalEligibility>>),
    withdrawals: vi.spyOn(customerApi, 'hostWithdrawals').mockResolvedValue({ data: { data: [], current_page: 1, last_page: 1, total: 0 } } as unknown as Awaited<ReturnType<typeof customerApi.hostWithdrawals>>),
    payout: vi.spyOn(customerApi, 'hostPayoutAccount').mockResolvedValue({ data: { payout_account: null } } as unknown as Awaited<ReturnType<typeof customerApi.hostPayoutAccount>>),
  });
  const earningsHeading = () => screen.findByRole('heading', { level: 1, name: 'Earnings' });
  const LINK = 'View or withdraw your earnings';

  it('verified + required: opens Earnings, loads it from the host endpoints only, and keeps the gated header and no bottom nav', async () => {
    signInGirl('verified', 'required');
    const apis = spyHostApis();
    const wallet = vi.spyOn(customerApi, 'wallet');
    const inbox = vi.spyOn(customerApi, 'inbox');
    renderAt('/earnings');
    expect(await earningsHeading()).toBeInTheDocument();
    expect(address()).toBe('/earnings');
    await waitFor(() => expect(screen.getByText('₹1,250.75')).toBeInTheDocument());
    for (const spy of Object.values(apis)) expect(spy).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Payout Account' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Request Withdrawal/ })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Mobile app navigation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign out|Log out/ })).toBeInTheDocument();
    expect(wallet).not.toHaveBeenCalled();
    expect(inbox).not.toHaveBeenCalled();
    expect(address()).toBe('/earnings');
  });

  it('verified + required: every other member route still goes to /verification-pending', async () => {
    for (const path of ['/home', '/wallet', '/chats', '/settings', '/host-plans']) {
      cleanup(); vi.restoreAllMocks(); resetAppState();
      signInGirl('verified', 'required');
      spyHostApis();
      renderAt(path);
      expect(await updatedHeading()).toBeInTheDocument();
      expect(address()).toBe('/verification-pending');
    }
  });

  it('pending (even with the terms required) cannot open Earnings and calls no earnings endpoint', async () => {
    signInGirl('pending', 'required');
    const apis = spyHostApis();
    renderAt('/earnings');
    expect(await pendingHeading()).toBeInTheDocument();
    expect(address()).toBe('/verification-pending');
    expect(screen.queryByRole('heading', { level: 1, name: 'Earnings' })).not.toBeInTheDocument();
    expect(apis.overview).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: LINK })).not.toBeInTheDocument();
  });

  it('pending + accepted cannot open Earnings either', async () => {
    signInGirl('pending', 'accepted');
    spyHostApis();
    renderAt('/earnings');
    expect(await pendingHeading()).toBeInTheDocument();
    expect(address()).toBe('/verification-pending');
  });

  it('shows "View or withdraw your earnings" only to a verified girl who must accept, and it opens Earnings', async () => {
    signInGirl('verified', 'required');
    spyHostApis();
    const user = userEvent.setup();
    renderAt('/verification-pending');
    await updatedHeading();
    await user.click(screen.getByRole('link', { name: LINK }));
    expect(await earningsHeading()).toBeInTheDocument();
    expect(address()).toBe('/earnings');
  });

  it('does not show the link to a pending girl (required or accepted)', async () => {
    signInGirl('pending', 'required');
    renderAt('/verification-pending');
    await pendingHeading();
    expect(screen.queryByRole('link', { name: LINK })).not.toBeInTheDocument();
    cleanup(); vi.restoreAllMocks(); resetAppState();
    signInGirl('pending', 'accepted');
    renderAt('/verification-pending');
    await pendingHeading();
    expect(screen.queryByRole('link', { name: LINK })).not.toBeInTheDocument();
  });

  it('a 403 host_terms_required from a non-host endpoint while on Earnings re-checks the account but does not bounce her', async () => {
    const { me } = signInGirl('verified', 'required');
    spyHostApis();
    renderAt('/earnings');
    await earningsHeading();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Accept the Host Terms.', code: 'host_terms_required' }, 403))));
    me.mockClear();
    await act(async () => { await expect(customerApi.favorites()).rejects.toBeInstanceOf(ApiRequestError); });
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(address()).toBe('/earnings');
    expect(screen.getByRole('heading', { level: 1, name: 'Earnings' })).toBeInTheDocument();
  });

  it('accepting the terms elsewhere keeps Earnings open for her; a verified + accepted girl opens it as before', async () => {
    signInGirl('verified', 'accepted');
    spyHostApis();
    renderAt('/earnings');
    expect(await earningsHeading()).toBeInTheDocument();
    expect(address()).toBe('/earnings');
  });
});

describe('Host Terms lock: notifications and safety stay available', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const spyApis = () => ({
    notifications: vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue({ data: [], meta: { unread_count: 0, current_page: 1, last_page: 1, counts: {} } } as unknown as Awaited<ReturnType<typeof customerApi.notificationsPage>>),
    blocked: vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } }),
  });

  it('verified + required: opens /notifications and /safety and loads only their own endpoints', async () => {
    signInGirl('verified', 'required');
    const apis = spyApis();
    renderAt('/notifications');
    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    expect(address()).toBe('/notifications');
    expect(apis.notifications).toHaveBeenCalled();
    cleanup();
    renderAt('/safety');
    expect(await screen.findByRole('heading', { level: 1, name: 'Safety center' })).toBeInTheDocument();
    expect(address()).toBe('/safety');
    await waitFor(() => expect(apis.blocked).toHaveBeenCalled());
  });

  it('pending (even with the terms required) cannot open /notifications or /safety', async () => {
    for (const path of ['/notifications', '/safety']) {
      cleanup(); vi.restoreAllMocks(); resetAppState();
      signInGirl('pending', 'required');
      const apis = spyApis();
      renderAt(path);
      expect(await pendingHeading()).toBeInTheDocument();
      expect(address()).toBe('/verification-pending');
      expect(apis.notifications).not.toHaveBeenCalled();
      expect(apis.blocked).not.toHaveBeenCalled();
    }
  });
});

describe('routing for hosts who must accept the Host Terms', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('maps host_terms from the first session check: a verified girl who must accept lands on /verification-pending', async () => {
    useDemoStore.setState({ authStatus: 'checking' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: girl('verified', terms('required')) });
    renderAt('/matches');
    expect(await updatedHeading()).toBeInTheDocument();
    expect(address()).toBe('/verification-pending');
    expect(useDemoStore.getState().profile.hostTerms).toEqual({ status: 'required', currentVersion: VERSION, acceptedVersion: null, acceptedAt: null });
  });

  it('a 403 host_terms_required from any API re-checks the account and sends her to the Host Terms page without a toast', async () => {
    const { me } = signInGirl('verified', 'accepted');
    const toasts: string[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent<{ title: string }>).detail.title);
    window.addEventListener('luvzy:toast', onToast);
    try {
      vi.spyOn(customerApi, 'home').mockRestore();
      renderAt('/home');
      await waitFor(() => expect(address()).toBe('/home'));
      me.mockResolvedValue({ user: girl('verified', terms('required')) });
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Accept the Host Terms.', code: 'host_terms_required', toast: { type: 'warning', title: 'Blocked', message: 'Nope' } }, 403))));
      await act(async () => { await expect(customerApi.favorites()).rejects.toBeInstanceOf(ApiRequestError); });
      await waitFor(() => expect(address()).toBe('/verification-pending'));
      expect(await updatedHeading()).toBeInTheDocument();
      expect(toasts).not.toContain('Blocked');
      expect(screen.queryByRole('status', { name: /Nope/ })).not.toBeInTheDocument();
    } finally {
      window.removeEventListener('luvzy:toast', onToast);
    }
  });

  it('a realtime account event re-reads host_terms and opens the page for an existing verified girl', async () => {
    const { me } = signInGirl('verified', 'accepted');
    renderAt('/matches');
    await waitFor(() => expect(address()).toBe('/matches'));
    me.mockResolvedValue({ user: girl('verified', terms('required')) });
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['account'] } })); });
    await waitFor(() => expect(address()).toBe('/verification-pending'));
    expect(await updatedHeading()).toBeInTheDocument();
  });

  it('boys are never redirected (host_terms null)', async () => {
    signInWithStubs({ role: 'boy' });
    useDemoStore.getState().signIn({ id: 9, name: 'Wallet Member', role: 'boy', hostTerms: null });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 9, name: 'Wallet Member', email: null, profile_type: 'boy', date_of_birth: null, city: null, notifications_enabled: true, verification_status: 'verified', host_terms: null } });
    vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderAt('/home');
    await waitFor(() => expect(address()).toBe('/home'));
    act(() => { window.dispatchEvent(new Event('luvzy:account-check')); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(address()).toBe('/home');
    expect(screen.queryByRole('checkbox', { name: CHECKBOX_LABEL })).not.toBeInTheDocument();
  });

  it('a boy whose first session check has host_terms null lands on his page', async () => {
    useDemoStore.setState({ authStatus: 'checking' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 9, name: 'Arun', email: null, profile_type: 'boy', date_of_birth: null, city: null, notifications_enabled: true, host_terms: null } });
    vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
    renderAt('/matches');
    await waitFor(() => expect(useDemoStore.getState().authStatus).toBe('authenticated'));
    expect(address()).toBe('/matches');
  });
});
