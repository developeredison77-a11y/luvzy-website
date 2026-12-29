import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLegalDocumentCache } from '../src/app/useLegalDocument';
import { ApiRequestError, MEMBER_TERMS_REQUIRED_EVENT, customerApi, type ChatConversation, type ChatMessageRecord, type MemberTermsPayload } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';
import { legalBody, stubLegalApi } from './legalDocs';

const terms = (status: 'accepted' | 'required', current = '2026-12-28'): MemberTermsPayload => ({
  status,
  terms_of_service: { current_version: current, accepted_version: status === 'accepted' ? current : null },
  community_guidelines: { current_version: current, accepted_version: status === 'accepted' ? current : null },
});
const memberWithTerms = (memberTerms: MemberTermsPayload) => {
  signInWithStubs();
  const state = useDemoStore.getState();
  state.updateProfile({ ...state.profile, id: 7, memberTerms });
  vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unavailable.', {}));
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
};
const dialog = () => screen.queryByRole('dialog', { name: 'Please accept our terms' });

beforeEach(() => { resetAppState(); clearLegalDocumentCache(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('child safety standards page', () => {
  it('renders the public document and is linked in the footer', async () => {
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    const api = stubLegalApi({ 'child-safety-standards': () => legalBody('child-safety-standards', { title: 'Child Safety Standards', lastUpdated: '28 December 2026', sections: [{ id: 'ban', title: 'Zero tolerance', tag: 'CSAE', intro: 'Prohibited.', bullets: ['Accounts are banned.'] }] }) });
    renderApp('/child-safety-standards');
    expect(await screen.findByRole('heading', { level: 2, name: 'Zero tolerance' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Child Safety Standards');
    expect(screen.getByText(/28 December 2026/)).toBeInTheDocument();
    expect(api.calls.map((call) => call.document)).toContain('child-safety-standards');
    expect(screen.getByRole('link', { name: 'Child Safety Standards' })).toHaveAttribute('href', '/child-safety-standards');
    expect(document.title).toBe('Child Safety Standards · LUVZY');
  });
});

describe('public legal page addresses', () => {
  const privacyBody = () => legalBody('privacy-policy', { meta: { lastUpdated: '24 November 2026' }, sections: [{ id: 'collect', title: 'What we collect', paragraphs: ['Your profile.'] }] });

  it.each(['/privacy', '/privacy/', '/privacy-policy/'])('shows the privacy policy to a signed-out visitor at %s', async (path) => {
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    stubLegalApi({ 'privacy-policy': privacyBody });
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 2, name: 'What we collect' })).toBeInTheDocument();
    expect(document.title).toBe('Privacy Policy · LUVZY');
  });

  it('keeps sending an unknown address to the landing page', async () => {
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    const api = stubLegalApi({ 'privacy-policy': privacyBody });
    renderApp('/no-such-page');
    await waitFor(() => expect(document.title).not.toBe('Privacy Policy · LUVZY'));
    expect(api.calls.map((call) => call.document)).not.toContain('privacy-policy');
  });
});

describe('terms of service page', () => {
  it('takes the last updated date from the document', async () => {
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', { title: 'Terms of Service', lastUpdated: '5 March 2027', sections: [] }) });
    renderApp('/terms');
    await waitFor(() => expect(document.querySelector('.terms-draft-bar')).toHaveTextContent('5 March 2027'));
    expect(screen.queryByText(/23 December 2026/)).not.toBeInTheDocument();
  });
});

describe('deactivated account page', () => {
  it('does not promise to restore a deleted account', async () => {
    signInWithStubs();
    useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', accountLock: 'deactivated' });
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unavailable.', {}));
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderApp('/account-deactivated');
    expect(await screen.findByText(/deleted accounts cannot be restored/i)).toBeInTheDocument();
    expect(screen.queryByText(/want it back/i)).not.toBeInTheDocument();
  });
});

describe('accepting the member terms', () => {
  it('asks without accepting by itself, and hides after Accept', async () => {
    memberWithTerms(terms('required'));
    const accept = vi.spyOn(customerApi, 'acceptMemberTerms').mockResolvedValue({ member_terms: terms('accepted') });
    const user = userEvent.setup();
    renderApp('/settings');
    const box = await screen.findByRole('dialog', { name: 'Please accept our terms' });
    expect(within(box).getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('target', '_blank');
    expect(within(box).getByRole('link', { name: 'Community Guidelines' })).toHaveAttribute('href', '/community-guidelines');
    expect(accept).not.toHaveBeenCalled();
    await user.click(within(box).getByRole('button', { name: 'Accept' }));
    expect(accept).toHaveBeenCalledWith({ terms_of_service_version: '2026-12-28', community_guidelines_version: '2026-12-28' });
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
  });

  it('closes on Later and comes back when the server refuses an action', async () => {
    memberWithTerms(terms('required'));
    const accept = vi.spyOn(customerApi, 'acceptMemberTerms');
    const user = userEvent.setup();
    renderApp('/settings');
    await user.click(await screen.findByRole('button', { name: 'Later' }));
    expect(dialog()).not.toBeInTheDocument();
    act(() => { window.dispatchEvent(new CustomEvent(MEMBER_TERMS_REQUIRED_EVENT, { detail: terms('required') })); });
    expect(dialog()).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
  });

  it('takes the new versions after terms_outdated and does not accept them itself', async () => {
    memberWithTerms(terms('required'));
    const accept = vi.spyOn(customerApi, 'acceptMemberTerms')
      .mockRejectedValueOnce(new ApiRequestError('Outdated.', {}, 422, { code: 'terms_outdated', member_terms: terms('required', '2027-01-01') }))
      .mockResolvedValue({ member_terms: terms('accepted', '2027-01-01') });
    const user = userEvent.setup();
    renderApp('/settings');
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(await screen.findByText(/just updated/i)).toBeInTheDocument();
    expect(accept).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(accept).toHaveBeenLastCalledWith({ terms_of_service_version: '2027-01-01', community_guidelines_version: '2027-01-01' });
  });

  it('turns a 403 terms_acceptance_required into the event with its member_terms', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => String(url).includes('csrf-cookie') ? new Response(null, { status: 204 })
      : new Response(JSON.stringify({ code: 'terms_acceptance_required', message: 'Accept the terms.', member_terms: terms('required') }), { status: 403 })));
    const seen: unknown[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(MEMBER_TERMS_REQUIRED_EVENT, listener);
    await expect(customerApi.createHomeStoryComment(1, 'Hello', 'key')).rejects.toMatchObject({ status: 403 });
    window.removeEventListener(MEMBER_TERMS_REQUIRED_EVENT, listener);
    expect(seen).toEqual([terms('required')]);
  });

  it.each([
    ['verification pending', { verificationPending: true }],
    ['host terms required', { hostTerms: { status: 'required' as const, currentVersion: 'v2', acceptedVersion: null, acceptedAt: null } }],
  ])('stays hidden while the account is gated: %s', async (_, gate) => {
    signInWithStubs({ role: 'girl' });
    useDemoStore.getState().updateProfile({ ...useDemoStore.getState().profile, id: 7, memberTerms: terms('required'), ...gate });
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unavailable.', {}));
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderApp('/settings');
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(dialog()).not.toBeInTheDocument();
    // The gate is lifted: the prompt appears, so it was the gate that hid it.
    act(() => { useDemoStore.getState().updateProfile({ ...useDemoStore.getState().profile, verificationPending: false, hostTerms: null }); });
    await waitFor(() => expect(dialog()).toBeInTheDocument());
  });

  it('treats an older API without member_terms as accepted', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    renderApp('/settings');
    expect(dialog()).not.toBeInTheDocument();
  });
});

describe('registration', () => {
  it('needs the terms checkbox and sends terms_accepted', async () => {
    vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}));
    vi.spyOn(customerApi, 'requestWebsiteLoginOtp').mockResolvedValue({ challenge_id: 'c1', message: 'Sent' });
    vi.spyOn(customerApi, 'verifyWebsiteLoginOtp').mockResolvedValue({ registration_required: true, challenge_id: 'c1', registration_token: '1234567890abcdefghijklmnop', message: 'Verified' });
    const register = vi.spyOn(customerApi, 'register').mockRejectedValue(new ApiRequestError('Stop here.', {}));
    const user = userEvent.setup();
    renderApp('/register');
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.type(screen.getByLabelText(/verification code digit 1/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify phone number/i }));
    await user.type(await screen.findByLabelText(/full name/i), 'New Member');
    await user.click(screen.getByRole('checkbox', { name: /18 or older/i }));
    expect(screen.getByRole('button', { name: /create account/i })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service and Community Guidelines/i }));
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ terms_accepted: true, adult_consent: true }));
  });
});

describe('deleted members and removed messages', () => {
  it('shows "Message removed", a member without a profile link, and no composer', async () => {
    signInWithStubs({ role: 'boy' });
    const base = chatConversation();
    const message: ChatMessageRecord = { id: 1, sender_id: 3, body: '', removed: true, mine: false, read_at: null, created_at: new Date().toISOString() };
    const conversation: ChatConversation = { ...base, latest_message: message, participant: { ...base.participant, name: 'Deleted member', deleted: true } };
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
    vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
    vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [message], has_more: false, next_before_id: null, next_after_id: null });
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    vi.spyOn(customerApi, 'markChatRead').mockResolvedValue({ read_count: 0 });
    renderApp('/chats/3');
    await waitFor(() => expect(screen.getAllByText('Message removed')).toHaveLength(2));
    expect(screen.getByText(/this member deleted their account/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Type a message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /view deleted member/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Contact info for Deleted member' })).toBeDisabled();
  });
});

describe('report categories', () => {
  it('offers the safety and child safety reasons and sends the chosen one', async () => {
    signInWithStubs();
    vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
    vi.spyOn(customerApi, 'homeProfile').mockResolvedValue({ data: { id: 3, name: 'Meera', age: 25, city: 'Kochi', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true }, liked: false, interest_sent: false });
    const report = vi.spyOn(customerApi, 'reportMember').mockResolvedValue({ data: { id: 1, status: 'open', created_at: '' }, duplicate: false, blocked: false });
    const user = userEvent.setup();
    renderApp('/u/3');
    await user.click(await screen.findByRole('button', { name: 'Report' }));
    const box = screen.getByRole('dialog');
    for (const name of ['Minor involved', 'Suspected child exploitation', 'Child sexual abuse material', 'Grooming or solicitation', 'Other serious safety concern', 'Offline meeting or payment request']) {
      expect(within(box).getByRole('option', { name })).toBeInTheDocument();
    }
    expect(within(box).getByRole('group', { name: 'Child safety' })).toBeInTheDocument();
    await user.selectOptions(within(box).getByRole('combobox'), 'csam');
    await user.click(within(box).getByRole('button', { name: 'Submit report' }));
    expect(report).toHaveBeenCalledWith({ user_id: 3, category: 'csam' });
  });
});
