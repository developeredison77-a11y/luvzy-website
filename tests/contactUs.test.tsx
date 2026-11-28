import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { validateContact } from '../src/app/ContactUsPage';
import { ApiRequestError, customerApi, type InboxNotification, type SupportMessage, type SupportRequestSummary, type SupportThread } from '../src/services/customerApi';
import { resetAppState, signInWithStubs } from './helpers';

const VALID_SUBJECT = 'Coins missing';
const VALID_MESSAGE = 'My coins are missing since yesterday.';

/** A request reference as the server issues it: SR- plus 8 characters from the unambiguous alphabet. */
const ref = (n: number) => `SR-${'ABCDEFGH'.slice(0, 7)}${'23456789'[n % 8]}`;
const summary = (n: number, subject: string, overrides: Partial<SupportRequestSummary> = {}): SupportRequestSummary => ({
  reference: ref(n), topic: 'account', subject, status: 'open', unread_count: 0, replied: false, last_message: 'Hello there', last_message_at: '2026-11-22T10:00:00Z', created_at: '2026-11-22T09:00:00Z', ...overrides,
});
const msg = (id: number, mine: boolean, body: string, overrides: Partial<SupportMessage> = {}): SupportMessage => ({
  id, mine, sender: mine ? 'you' : 'LUVZY Support', body, created_at: '2026-11-22T10:00:00Z', read_at: null, ...overrides,
});
const thread = (n: number, subject: string, messages: SupportMessage[], overrides: Partial<SupportThread> = {}): SupportThread => ({
  reference: ref(n), topic: 'account', subject, status: 'open', unread_count: 0, created_at: '2026-11-22T09:00:00Z', messages, ...overrides,
});

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
}
function renderAt(entry: string | { pathname: string; state?: unknown }) {
  return render(<MemoryRouter initialEntries={[entry]}><App /><Address /></MemoryRouter>);
}
const subjectField = () => screen.getByLabelText(/Subject/) as HTMLInputElement;
const messageField = () => screen.getByRole('textbox', { name: /^Message \*/ }) as HTMLTextAreaElement;
const topicRadio = (label: string) => screen.getByRole('radio', { name: label });
const sendButton = () => screen.getByRole('button', { name: /send request/i });

function stubList(items: SupportRequestSummary[] = []) {
  return vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: items });
}

describe('Contact us page', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  describe('validateContact (mirrors the server rules)', () => {
    it('requires both fields and enforces lengths after trimming', () => {
      expect(validateContact('', '')).toEqual({ subject: 'Enter a subject.', message: 'Enter your message.' });
      expect(validateContact('   ', '          ')).toEqual({ subject: 'Enter a subject.', message: 'Enter your message.' });
      expect(validateContact('ab', 'too short').subject).toBe('The subject must be at least 3 characters.');
      expect(validateContact('abc', 'too short').message).toBe('Your message must be at least 10 characters.');
      expect(validateContact('  abc  ', '  0123456789  ')).toEqual({});
      expect(validateContact('s'.repeat(120), 'm'.repeat(2000))).toEqual({});
      expect(validateContact('s'.repeat(121), VALID_MESSAGE).subject).toBe('The subject can be up to 120 characters.');
      expect(validateContact(VALID_SUBJECT, 'm'.repeat(2001)).message).toBe('Your message can be up to 2000 characters.');
    });
  });

  it('asks signed-out visitors to sign in and does not call the API', async () => {
    const list = stubList();
    renderAt('/contact-us');

    expect(await screen.findByRole('heading', { name: 'Contact us', level: 1 })).toBeInTheDocument();
    const prompt = (await screen.findByRole('heading', { name: 'Sign in to contact us' })).closest('div') as HTMLElement;
    expect(within(prompt).getByRole('link', { name: /^Sign in$/ })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText(/Subject/)).not.toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('shows blank fields on a direct visit, even when the router state is unknown', async () => {
    signInWithStubs({ role: 'girl' });
    stubList();
    renderAt('/contact-us');

    expect(await screen.findByLabelText(/Subject/)).toHaveValue('');
    expect(messageField()).toHaveValue('');
    expect(await screen.findByText('No requests yet')).toBeInTheDocument();
    cleanup();

    // State that is not the known host-plan topic leaves the form empty (also when the shape is wrong).
    for (const state of [{ contact: { currentPlan: 'Friendly', requestedPlan: 'Premium' } }, { contact: { topic: 'something-else' } }, { contact: null }, { other: true }, 'text']) {
      renderAt({ pathname: '/contact-us', state });
      expect(await screen.findByLabelText(/Subject/)).toHaveValue('');
      expect(messageField()).toHaveValue('');
      cleanup();
    }
  });

  it('prefills only from the known host-plan state', async () => {
    signInWithStubs({ role: 'girl' });
    stubList();
    renderAt({ pathname: '/contact-us', state: { contact: { topic: 'host-plan', currentPlan: 'Premium', requestedPlan: 'Friendly', nextChangeAt: '2099-11-28T10:00:00Z' } } });

    expect(await screen.findByLabelText(/Subject/)).toHaveValue('Request to change my host plan');
    expect(messageField().value).toMatch(/from Premium to Friendly before my next change date \(28 Nov 2099/);
  });

  it('shows required errors on submit, focuses the first invalid field and makes no API call', async () => {
    signInWithStubs();
    stubList();
    const create = vi.spyOn(customerApi, 'createSupportRequest');
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.click(sendButton());

    expect(await screen.findByText('Enter a subject.')).toBeInTheDocument();
    expect(screen.getByText('Enter your message.')).toBeInTheDocument();
    expect(subjectField()).toHaveAttribute('aria-invalid', 'true');
    expect(messageField()).toHaveAttribute('aria-invalid', 'true');
    expect(subjectField()).toHaveFocus();
    expect(create).not.toHaveBeenCalled();

    // Only the message is wrong: focus goes to it.
    await user.type(subjectField(), VALID_SUBJECT);
    await user.click(sendButton());
    expect(messageField()).toHaveFocus();
    expect(create).not.toHaveBeenCalled();
  });

  it('treats whitespace-only values as empty', async () => {
    signInWithStubs();
    stubList();
    const create = vi.spyOn(customerApi, 'createSupportRequest');
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.type(subjectField(), '     ');
    await user.type(messageField(), '            ');
    await user.click(sendButton());

    expect(await screen.findByText('Enter a subject.')).toBeInTheDocument();
    expect(screen.getByText('Enter your message.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('shows length errors on blur and clears them as the user fixes the fields', async () => {
    signInWithStubs();
    stubList();
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.type(subjectField(), 'ab');
    await user.tab();
    expect(await screen.findByText('The subject must be at least 3 characters.')).toBeInTheDocument();
    expect(subjectField()).toHaveAttribute('aria-invalid', 'true');
    expect(subjectField()).toHaveAccessibleDescription('The subject must be at least 3 characters.');

    await user.type(messageField(), 'too short');
    await user.tab();
    expect(await screen.findByText('Your message must be at least 10 characters.')).toBeInTheDocument();

    // Fixing the field clears its error while typing (no need to blur again).
    await user.type(subjectField(), 'c');
    await waitFor(() => expect(screen.queryByText('The subject must be at least 3 characters.')).not.toBeInTheDocument());
    expect(subjectField()).toHaveAttribute('aria-invalid', 'false');
    await user.type(messageField(), ' enough now');
    await waitFor(() => expect(screen.queryByText('Your message must be at least 10 characters.')).not.toBeInTheDocument());
    expect(messageField()).toHaveAttribute('aria-invalid', 'false');
  });

  it('does not nag about an untouched field until the user leaves it or submits', async () => {
    signInWithStubs();
    stubList();
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.type(subjectField(), 'a');
    expect(screen.queryByText(/The subject must be at least/)).not.toBeInTheDocument();
    expect(screen.queryByText('Enter your message.')).not.toBeInTheDocument();
  });

  it('shows the counter and caps typing at the limits', async () => {
    signInWithStubs();
    stubList();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    expect(subjectField()).toHaveAttribute('maxlength', '120');
    expect(messageField()).toHaveAttribute('maxlength', '2000');
    expect(screen.getByText('0/2000')).toBeInTheDocument();
  });

  it('shows the server field errors (422) next to the fields and keeps what was typed', async () => {
    signInWithStubs();
    stubList();
    vi.spyOn(customerApi, 'createSupportRequest').mockRejectedValue(new ApiRequestError('The given data was invalid.', {
      subject: ['You already have 5 open requests. Please wait for our reply, or add to one of them.'], message: ['Your message can be up to 2000 characters.'],
    }, 422));
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.type(subjectField(), VALID_SUBJECT);
    await user.type(messageField(), VALID_MESSAGE);
    await user.click(sendButton());

    expect(await screen.findByText(/You already have 5 open requests/)).toBeInTheDocument();
    expect(screen.getByText('Your message can be up to 2000 characters.')).toBeInTheDocument();
    expect(subjectField()).toHaveValue(VALID_SUBJECT);
    expect(messageField()).toHaveValue(VALID_MESSAGE);
    expect(subjectField()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Your request was sent/)).not.toBeInTheDocument();
  });

  it('shows a general error when the request fails for another reason', async () => {
    signInWithStubs();
    stubList();
    vi.spyOn(customerApi, 'createSupportRequest').mockRejectedValue(new ApiRequestError('Too many attempts. Try again later.', {}, 429));
    const user = userEvent.setup();
    renderAt('/contact-us');
    await screen.findByLabelText(/Subject/);

    await user.type(subjectField(), VALID_SUBJECT);
    await user.type(messageField(), VALID_MESSAGE);
    await user.click(sendButton());

    expect(await screen.findByText('Too many attempts. Try again later.')).toBeInTheDocument();
    expect(subjectField()).toHaveValue(VALID_SUBJECT);
  });

  it('sends the trimmed request, clears the fields, shows the notice and opens the new request', async () => {
    signInWithStubs();
    const list = stubList();
    const created = thread(31, VALID_SUBJECT, [msg(901, true, VALID_MESSAGE)]);
    const create = vi.spyOn(customerApi, 'createSupportRequest').mockResolvedValue({ data: created });
    const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: created });
    const user = userEvent.setup();
    renderAt({ pathname: '/contact-us', state: { contact: { topic: 'host-plan', currentPlan: 'A', requestedPlan: 'B' } } });
    await screen.findByLabelText(/Subject/);
    expect(topicRadio('Host Plan')).toBeChecked();

    await user.clear(subjectField());
    await user.clear(messageField());
    await user.type(subjectField(), `  ${VALID_SUBJECT}  `);
    await user.type(messageField(), `  ${VALID_MESSAGE}  `);
    await user.click(sendButton());

    await waitFor(() => expect(create).toHaveBeenCalledWith('host_plan', VALID_SUBJECT, VALID_MESSAGE));
    expect(await screen.findByText(/Thanks! Your request was sent/)).toBeInTheDocument();
    expect(subjectField()).toHaveValue('');
    expect(messageField()).toHaveValue('');
    // The new request's thread is open, and the URL no longer carries the prefill state.
    expect(await screen.findByRole('heading', { name: new RegExp(VALID_SUBJECT) })).toBeInTheDocument();
    expect(screen.getByText(VALID_MESSAGE)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(`/contact-us/${ref(31)}`));
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(2); // reloaded after sending
    expect(show).not.toHaveBeenCalled(); // the new thread is shown at once, without an extra fetch
    expect(topicRadio('Account')).toBeChecked(); // the topic resets after sending
  });

  it('lists the requests with their status and an unread badge, and opens one', async () => {
    signInWithStubs();
    stubList([
      summary(3, 'Plan question', { replied: true, unread_count: 2, last_message: 'We replied here' }),
      summary(2, 'Coins missing', { replied: false }),
      summary(1, 'Old topic', { status: 'resolved', replied: true }),
    ]);
    vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(3, 'Plan question', [msg(1, true, 'Hello team'), msg(2, false, 'We replied here')]) });
    vi.spyOn(customerApi, 'markSupportRead').mockResolvedValue({ read_count: 1 });
    const user = userEvent.setup();
    renderAt('/contact-us');

    const replied = await screen.findByRole('button', { name: 'Plan question, In progress, 2 new replies. View conversation' });
    expect(within(replied).getByText('2 new')).toBeInTheDocument();
    expect(within(replied).getByText('We replied here')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coins missing, Open. View conversation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Old topic, Resolved. View conversation' })).toBeInTheDocument();
    expect(screen.queryByText('0 new')).not.toBeInTheDocument();

    await user.click(replied);
    expect(await screen.findByRole('list', { name: 'Messages about Plan question' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(`/contact-us/${ref(3)}`));
    await user.click(screen.getByRole('button', { name: /all requests/i }));
    expect(await screen.findByRole('heading', { name: 'Your requests' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/contact-us'));
  });

  it('opens /contact-us/SR-… as a thread, shows the support replies as "LUVZY Support" and marks them read', async () => {
    signInWithStubs();
    stubList([summary(7, 'Plan question', { replied: true, unread_count: 1 })]);
    const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({
      data: thread(7, 'Plan question', [msg(1, true, 'Hello team'), msg(2, false, 'We moved you to Premium')], { unread_count: 1 }),
    });
    const read = vi.spyOn(customerApi, 'markSupportRead').mockResolvedValue({ read_count: 1 });
    renderAt(`/contact-us/${ref(7)}`);

    expect(await screen.findByText('We moved you to Premium')).toBeInTheDocument();
    expect(show).toHaveBeenCalledWith(ref(7), expect.anything());
    expect(screen.getByText('LUVZY Support')).toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledWith(ref(7)));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not mark anything read when the thread has no unread replies', async () => {
    signInWithStubs();
    stubList([summary(8, 'Quiet')]);
    vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(8, 'Quiet', [msg(1, true, 'Hello team')]) });
    const read = vi.spyOn(customerApi, 'markSupportRead').mockResolvedValue({ read_count: 0 });
    renderAt(`/contact-us/${ref(8)}`);

    expect(await screen.findByText('Hello team')).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });

  it('says so when the requested thread is not found (another member, or deleted)', async () => {
    signInWithStubs();
    stubList();
    vi.spyOn(customerApi, 'supportRequest').mockRejectedValue(new ApiRequestError('Not found.', {}, 404));
    renderAt(`/contact-us/${ref(999)}`);

    expect(await screen.findByText('This request was not found.')).toBeInTheDocument();
  });

  it('stops asking for a request the server says is missing and polls the list instead', async () => {
    signInWithStubs();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const list = stubList();
      const one = vi.spyOn(customerApi, 'supportRequest').mockRejectedValue(new ApiRequestError('Not found.', {}, 404));
      renderAt(`/contact-us/${ref(999)}`);
      expect(await screen.findByText('This request was not found.')).toBeInTheDocument();
      const threadCalls = one.mock.calls.length;
      const listCalls = list.mock.calls.length;

      await act(async () => { await vi.advanceTimersByTimeAsync(10_200); });
      expect(one.mock.calls.length).toBe(threadCalls);
      expect(list.mock.calls.length).toBeGreaterThan(listCalls);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens a request sent from a conversation without the old reply draft or a late reload of the old request', async () => {
    signInWithStubs();
    stubList([summary(7, 'Plan question')]);
    let finishOld: (value: { data: SupportThread }) => void = () => undefined;
    const old = thread(7, 'Plan question', [msg(1, true, 'Hello team')]);
    const one = vi.spyOn(customerApi, 'supportRequest')
      .mockResolvedValueOnce({ data: old })
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    const created = thread(8, 'New topic here', [msg(5, true, 'A brand new request message')], { topic: 'coins' });
    vi.spyOn(customerApi, 'createSupportRequest').mockResolvedValue({ data: created });
    const user = userEvent.setup();
    renderAt(`/contact-us/${ref(7)}`);

    expect(await screen.findByText('Hello team')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reply to LUVZY Support'), 'draft for the old request');
    // A refresh of the old request is still in flight when the new one is created.
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['support'] } })); });
    await user.click(topicRadio('Coins'));
    await user.type(subjectField(), 'New topic here');
    await user.type(messageField(), 'A brand new request message');
    await user.click(sendButton());

    expect(await screen.findByText('A brand new request message')).toBeInTheDocument();
    // react-router navigates in a transition, so the address can follow the new thread a moment later.
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(`/contact-us/${ref(8)}`));
    expect(screen.getByLabelText('Reply to LUVZY Support')).toHaveValue('');
    await act(async () => { finishOld({ data: old }); });
    expect(screen.getByText('A brand new request message')).toBeInTheDocument();
    expect(screen.queryByText('Hello team')).not.toBeInTheDocument();
    expect(one.mock.calls.every(([reference]) => reference === ref(7))).toBe(true);
  });

  it('sends a reply into the open thread', async () => {
    signInWithStubs();
    stubList([summary(7, 'Plan question', { replied: true })]);
    vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello team'), msg(2, false, 'Anything else?')], { status: 'resolved' }) });
    const send = vi.spyOn(customerApi, 'sendSupportMessage').mockResolvedValue({ data: msg(3, true, 'Yes, one more thing') });
    const user = userEvent.setup();
    renderAt(`/contact-us/${ref(7)}`);

    expect(await screen.findByText(/marked as resolved/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reply to LUVZY Support'), '  Yes, one more thing  ');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => expect(send).toHaveBeenCalledWith(ref(7), 'Yes, one more thing'));
    expect(await screen.findByText('Yes, one more thing')).toBeInTheDocument();
    expect(screen.getByLabelText('Reply to LUVZY Support')).toHaveValue('');
    // Replying reopens the request, so the "resolved" note goes away.
    expect(screen.queryByText(/marked as resolved/)).not.toBeInTheDocument();
  });

  it('refuses an empty reply without an API call and shows the server reason when a reply fails', async () => {
    signInWithStubs();
    stubList([summary(7, 'Plan question')]);
    vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello team')]) });
    const send = vi.spyOn(customerApi, 'sendSupportMessage').mockRejectedValue(new ApiRequestError('Our team has your messages. Please wait for a reply before sending more.', { body: ['x'] }, 422));
    const user = userEvent.setup();
    renderAt(`/contact-us/${ref(7)}`);
    await screen.findByText('Hello team');

    await user.click(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByText('Type a message first.')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Reply to LUVZY Support'), 'Another message');
    await user.click(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByText(/Please wait for a reply before sending more/)).toBeInTheDocument();
    expect(screen.getByLabelText('Reply to LUVZY Support')).toHaveValue('Another message');
  });

  it('sends a reply with Enter and keeps Shift+Enter for a new line', async () => {
    signInWithStubs();
    stubList([summary(7, 'Plan question')]);
    vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello team')]) });
    const send = vi.spyOn(customerApi, 'sendSupportMessage').mockResolvedValue({ data: msg(2, true, 'line one\nline two') });
    const user = userEvent.setup();
    renderAt(`/contact-us/${ref(7)}`);
    await screen.findByText('Hello team');

    await user.type(screen.getByLabelText('Reply to LUVZY Support'), 'line one{Shift>}{Enter}{/Shift}line two');
    expect(send).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(send).toHaveBeenCalledWith(ref(7), 'line one\nline two'));
  });

  it('reloads the list and the open thread on a realtime "support" event, and ignores unrelated events', async () => {
    signInWithStubs();
    const list = vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [summary(7, 'Plan question')] });
    const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello team')]) });
    vi.spyOn(customerApi, 'markSupportRead').mockResolvedValue({ read_count: 1 });
    renderAt(`/contact-us/${ref(7)}`);
    await screen.findByText('Hello team');
    const listCalls = list.mock.calls.length;
    const showCalls = show.mock.calls.length;

    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['chat'] } })); });
    expect(list.mock.calls.length).toBe(listCalls);
    expect(show.mock.calls.length).toBe(showCalls);

    list.mockResolvedValue({ data: [summary(7, 'Plan question', { replied: true, unread_count: 1 })] });
    show.mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello team'), msg(2, false, 'Reply that just arrived')], { unread_count: 1 }) });
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['support'] } })); });

    expect(await screen.findByText('Reply that just arrived')).toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThan(listCalls);
  });

  it('shows a new request in the list after a realtime "support" event', async () => {
    signInWithStubs();
    const list = vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [summary(1, 'First topic')] });
    renderAt('/contact-us');
    expect(await screen.findByRole('button', { name: 'First topic, Open. View conversation' })).toBeInTheDocument();

    list.mockResolvedValue({ data: [summary(2, 'Answered topic', { replied: true, unread_count: 1 }), summary(1, 'First topic')] });
    await act(async () => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['support'] } })); });

    expect(await screen.findByRole('button', { name: 'Answered topic, In progress, 1 new reply. View conversation' })).toBeInTheDocument();
  });

  it('polls every few seconds while realtime is not connected', async () => {
    signInWithStubs();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const list = vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [] });
      renderAt('/contact-us');
      await screen.findByText('No requests yet');
      const calls = list.mock.calls.length;

      await act(async () => { await vi.advanceTimersByTimeAsync(5_100); });
      expect(list.mock.calls.length).toBeGreaterThan(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a list error with a retry', async () => {
    signInWithStubs();
    const list = vi.spyOn(customerApi, 'supportRequests').mockRejectedValueOnce(new Error('Network down')).mockResolvedValue({ data: [summary(1, 'Recovered')] });
    const user = userEvent.setup();
    renderAt('/contact-us');

    expect(await screen.findByText(/Network down/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Recovered, Open. View conversation' })).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  describe('topics', () => {
    it('offers the six topic chips with Account selected by default', async () => {
      signInWithStubs();
      stubList();
      renderAt('/contact-us');
      await screen.findByLabelText(/Subject/);

      const radios = screen.getAllByRole('radio');
      expect(radios.map((radio) => (radio as HTMLInputElement).name)).toEqual(Array(6).fill('topic'));
      expect(radios.map((radio) => radio.closest('label')?.textContent?.trim())).toEqual(['Account', 'Coins', 'Earnings', 'Host Plan', 'Safety', 'Technical Issue']);
      expect(topicRadio('Account')).toBeChecked();
      for (const label of ['Coins', 'Earnings', 'Host Plan', 'Safety', 'Technical Issue']) expect(topicRadio(label)).not.toBeChecked();
    });

    it('sends the chosen topic, and puts the topic back to Account after sending', async () => {
      signInWithStubs();
      stubList();
      const created = thread(40, VALID_SUBJECT, [msg(1, true, VALID_MESSAGE)], { topic: 'technical' });
      const create = vi.spyOn(customerApi, 'createSupportRequest').mockResolvedValue({ data: created });
      const user = userEvent.setup();
      renderAt('/contact-us');
      await screen.findByLabelText(/Subject/);

      await user.click(topicRadio('Technical Issue'));
      expect(topicRadio('Technical Issue')).toBeChecked();
      expect(topicRadio('Account')).not.toBeChecked();
      await user.type(subjectField(), VALID_SUBJECT);
      await user.type(messageField(), VALID_MESSAGE);
      await user.click(sendButton());

      await waitFor(() => expect(create).toHaveBeenCalledWith('technical', VALID_SUBJECT, VALID_MESSAGE));
      expect(await screen.findByText(/Thanks! Your request was sent. Our team will reply here, usually within 24 hours./)).toBeInTheDocument();
      expect(topicRadio('Account')).toBeChecked();
      expect(topicRadio('Technical Issue')).not.toBeChecked();
    });

    it('sends Account when the member never picks a topic', async () => {
      signInWithStubs();
      stubList();
      const create = vi.spyOn(customerApi, 'createSupportRequest').mockResolvedValue({ data: thread(41, VALID_SUBJECT, [msg(1, true, VALID_MESSAGE)]) });
      const user = userEvent.setup();
      renderAt('/contact-us');
      await screen.findByLabelText(/Subject/);
      await user.type(subjectField(), VALID_SUBJECT);
      await user.type(messageField(), VALID_MESSAGE);
      await user.click(sendButton());
      await waitFor(() => expect(create).toHaveBeenCalledWith('account', VALID_SUBJECT, VALID_MESSAGE));
    });

    it('selects Host Plan from the Host Plans prefill, and keeps Account for unknown state', async () => {
      signInWithStubs({ role: 'girl' });
      stubList();
      renderAt({ pathname: '/contact-us', state: { contact: { topic: 'host-plan', currentPlan: 'Premium', requestedPlan: 'Friendly' } } });
      await screen.findByLabelText(/Subject/);
      expect(topicRadio('Host Plan')).toBeChecked();
      expect(subjectField()).toHaveValue('Request to change my host plan');
      cleanup();

      renderAt({ pathname: '/contact-us', state: { contact: { topic: 'something-else' } } });
      await screen.findByLabelText(/Subject/);
      expect(topicRadio('Account')).toBeChecked();
    });

    it('shows a topic-only 422 as a form error and keeps the form', async () => {
      signInWithStubs();
      stubList();
      vi.spyOn(customerApi, 'createSupportRequest').mockRejectedValue(new ApiRequestError('The given data was invalid.', { topic: ['The selected topic is invalid.'] }, 422));
      const user = userEvent.setup();
      renderAt('/contact-us');
      await screen.findByLabelText(/Subject/);

      await user.type(subjectField(), VALID_SUBJECT);
      await user.type(messageField(), VALID_MESSAGE);
      await user.click(sendButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('The selected topic is invalid.');
      expect(subjectField()).toHaveValue(VALID_SUBJECT);
      expect(messageField()).toHaveValue(VALID_MESSAGE);
      expect(screen.queryByText(/Your request was sent/)).not.toBeInTheDocument();
    });
  });

  describe('request list', () => {
    const mixed = () => [
      summary(1, 'Waiting one', { status: 'open', replied: false }),
      summary(2, 'Answered one', { status: 'open', replied: true }),
      summary(3, 'Closed one', { status: 'resolved', replied: true }),
    ];

    it('filters with All / Open / Resolved tabs; Open counts in-progress requests too', async () => {
      signInWithStubs();
      stubList(mixed());
      const user = userEvent.setup();
      renderAt('/contact-us');

      const all = await screen.findByRole('button', { name: 'All (3)' });
      const open = screen.getByRole('button', { name: 'Open (2)' });
      const resolved = screen.getByRole('button', { name: 'Resolved (1)' });
      expect(all).toHaveAttribute('aria-pressed', 'true');
      expect(open).toHaveAttribute('aria-pressed', 'false');

      await user.click(open);
      expect(open).toHaveAttribute('aria-pressed', 'true');
      expect(all).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: /^Waiting one,/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Answered one,/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Closed one,/ })).not.toBeInTheDocument();

      await user.click(resolved);
      expect(screen.getByRole('button', { name: /^Closed one,/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Waiting one,/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Answered one,/ })).not.toBeInTheDocument();

      await user.click(all);
      expect(screen.getAllByRole('button', { name: /View conversation$/ })).toHaveLength(3);
    });

    it('says when a filter has no requests', async () => {
      signInWithStubs();
      stubList([summary(1, 'Waiting one')]);
      const user = userEvent.setup();
      renderAt('/contact-us');
      await user.click(await screen.findByRole('button', { name: 'Resolved (0)' }));
      expect(screen.getByText('No resolved requests.')).toBeInTheDocument();
    });

    it('labels Open, In progress and Resolved, with the topic shown in the row', async () => {
      signInWithStubs();
      stubList([
        summary(1, 'Waiting one', { topic: 'coins' }),
        summary(2, 'Answered one', { replied: true, topic: 'host_plan' }),
        summary(3, 'Closed one', { status: 'resolved', replied: true, topic: null }),
      ]);
      renderAt('/contact-us');

      const open = await screen.findByRole('button', { name: 'Waiting one, Open. View conversation' });
      const progress = screen.getByRole('button', { name: 'Answered one, In progress. View conversation' });
      const done = screen.getByRole('button', { name: 'Closed one, Resolved. View conversation' });
      expect(within(open).getByText('Open')).toBeInTheDocument();
      expect(within(progress).getByText('In progress')).toBeInTheDocument();
      expect(within(done).getByText('Resolved')).toBeInTheDocument();
      expect(within(open).getByText('Coins')).toBeInTheDocument();
      expect(within(progress).getByText('Host Plan')).toBeInTheDocument();
      expect(screen.queryByText('Replied')).not.toBeInTheDocument();
    });

    it('uses the singular for one new reply', async () => {
      signInWithStubs();
      stubList([summary(1, 'One reply', { replied: true, unread_count: 1 })]);
      renderAt('/contact-us');
      expect(await screen.findByRole('button', { name: 'One reply, In progress, 1 new reply. View conversation' })).toBeInTheDocument();
    });
  });

  describe('thread by reference', () => {
    it('loads the thread named in the path by its reference and shows reference, topic and status', async () => {
      signInWithStubs();
      stubList([]);
      const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({
        data: thread(5, 'Withdrawal question', [msg(1, true, 'Hello'), msg(2, false, 'Looking into it')], { topic: 'earnings' }),
      });
      renderAt(`/contact-us/${ref(5)}`);

      expect(await screen.findByRole('heading', { name: 'Withdrawal question' })).toBeInTheDocument();
      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(ref(5), expect.anything());
      const head = screen.getByRole('heading', { name: 'Withdrawal question' }).parentElement as HTMLElement;
      expect(within(head).getByText('In progress')).toBeInTheDocument();
      expect(head).toHaveTextContent(ref(5));
      expect(head).toHaveTextContent('Earnings');
      expect(screen.getByRole('button', { name: /all requests/i })).toBeInTheDocument();
    });

    it('shows Open when the member wrote last, and Resolved for a resolved thread', async () => {
      signInWithStubs();
      stubList([]);
      const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(5, 'Mine last', [msg(1, false, 'Hi'), msg(2, true, 'Thanks')]) });
      renderAt(`/contact-us/${ref(5)}`);
      const head = (await screen.findByRole('heading', { name: 'Mine last' })).parentElement as HTMLElement;
      expect(within(head).getByText('Open')).toBeInTheDocument();
      cleanup();

      show.mockResolvedValue({ data: thread(5, 'Done thread', [msg(1, false, 'Fixed')], { status: 'resolved' }) });
      renderAt(`/contact-us/${ref(5)}`);
      const done = (await screen.findByRole('heading', { name: 'Done thread' })).parentElement as HTMLElement;
      expect(within(done).getByText('Resolved')).toBeInTheDocument();
    });

    it.each(['/contact-us/7', '/contact-us/sr-ABCDEFG2', '/contact-us/SR-ABCDEFG', '/contact-us/SR-ABCDEFGHJ', '/contact-us/SR-ABCDEFG0', '/contact-us/SR-ABCDEFGI', '/contact-us/not-a-reference'])('shows "not found" without any thread API call for %s', async (path) => {
      signInWithStubs();
      stubList();
      const show = vi.spyOn(customerApi, 'supportRequest');
      const read = vi.spyOn(customerApi, 'markSupportRead');
      renderAt(path);

      expect(await screen.findByText('This request was not found.')).toBeInTheDocument();
      expect(show).not.toHaveBeenCalled();
      expect(read).not.toHaveBeenCalled();
    });

    it('ignores the old ?request=ID query', async () => {
      signInWithStubs();
      const list = stubList([summary(1, 'Waiting one')]);
      const show = vi.spyOn(customerApi, 'supportRequest');
      renderAt('/contact-us?request=7');

      expect(await screen.findByRole('heading', { name: 'Your requests' })).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Waiting one, Open. View conversation' })).toBeInTheDocument();
      expect(show).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalled();
    });

    it('goes back to /contact-us with "All requests" and shows the list again', async () => {
      signInWithStubs();
      stubList([summary(5, 'Plan question')]);
      vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(5, 'Plan question', [msg(1, true, 'Hello')]) });
      const user = userEvent.setup();
      renderAt(`/contact-us/${ref(5)}`);
      await screen.findByText('Hello');
      expect(screen.getByTestId('address').textContent).toBe(`/contact-us/${ref(5)}`);

      await user.click(screen.getByRole('button', { name: /all requests/i }));

      await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/contact-us'));
      expect(await screen.findByRole('button', { name: 'Plan question, Open. View conversation' })).toBeInTheDocument();
      expect(screen.queryByText('Hello')).not.toBeInTheDocument();
    });

    it('does not mark replies read while the page is hidden, and does once it is visible', async () => {
      signInWithStubs();
      stubList([summary(7, 'Plan question', { replied: true, unread_count: 1 })]);
      vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, false, 'We replied')], { unread_count: 1 }) });
      const read = vi.spyOn(customerApi, 'markSupportRead').mockResolvedValue({ read_count: 1 });
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      renderAt(`/contact-us/${ref(7)}`);

      expect(await screen.findByText('We replied')).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(read).not.toHaveBeenCalled();

      hidden.mockReturnValue(false);
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
      await waitFor(() => expect(read).toHaveBeenCalledWith(ref(7)));
    });

    it('polls only the open thread (not the list) while realtime is down', async () => {
      signInWithStubs();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const list = stubList([summary(7, 'Plan question')]);
        const show = vi.spyOn(customerApi, 'supportRequest').mockResolvedValue({ data: thread(7, 'Plan question', [msg(1, true, 'Hello')]) });
        renderAt(`/contact-us/${ref(7)}`);
        await screen.findByText('Hello');
        const listCalls = list.mock.calls.length;
        const showCalls = show.mock.calls.length;

        await act(async () => { await vi.advanceTimersByTimeAsync(5_100); });
        expect(show.mock.calls.length).toBeGreaterThan(showCalls);
        expect(list.mock.calls.length).toBe(listCalls);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('help sections', () => {
    it('shows the quick help links, the facts and the Support Policy dialog (closes with Escape, the close button and Got it)', async () => {
      signInWithStubs();
      stubList();
      const user = userEvent.setup();
      renderAt('/contact-us');
      await screen.findByLabelText(/Subject/);

      const quick = screen.getByRole('navigation', { name: 'Help resources' });
      expect(within(quick).getByRole('link', { name: /Help & FAQ/ })).toHaveAttribute('href', '/help');
      expect(within(quick).getByRole('link', { name: /Community Guidelines/ })).toHaveAttribute('href', '/community-guidelines');
      expect(within(quick).getByRole('link', { name: /Safety Center/ })).toHaveAttribute('href', '/safety');
      expect(screen.getByRole('heading', { name: 'Need quick help?' })).toBeInTheDocument();
      for (const text of ['Typical response time', 'Your privacy matters', 'Common topics']) expect(screen.getByText(text)).toBeInTheDocument();

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const policy = within(quick).getByRole('button', { name: /Support Policy/ });
      await user.click(policy);
      expect(await screen.findByRole('dialog', { name: 'How we handle your requests' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      await user.click(policy);
      await user.click(await screen.findByRole('button', { name: 'Close support policy' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      await user.click(policy);
      await user.click(await screen.findByRole('button', { name: 'Got it' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('also shows the quick help, facts and policy dialog to signed-out visitors', async () => {
      stubList();
      const user = userEvent.setup();
      renderAt('/contact-us');

      const quick = await screen.findByRole('navigation', { name: 'Help resources' });
      expect(within(quick).getByRole('link', { name: /Safety Center/ })).toHaveAttribute('href', '/safety');
      expect(screen.getByText('Typical response time')).toBeInTheDocument();
      await user.click(within(quick).getByRole('button', { name: /Support Policy/ }));
      expect(await screen.findByRole('dialog', { name: 'How we handle your requests' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });

  describe('support.reply notification link', () => {
    const reply = (id: number, data: Record<string, unknown> | undefined): InboxNotification => ({
      id, title: `Support replied ${id}`, message: 'Our team replied to your request.', type: 'support.reply', category: 'system', data: data as InboxNotification['data'], person: null, read_at: null, created_at: new Date().toISOString(),
    });

    it('links View reply to /contact-us/<reference>, and falls back to /contact-us when it is missing, invalid or only the old id', async () => {
      signInWithStubs();
      const items = [
        reply(1, { request_reference: 'SR-7K3Q9M2A' }),
        reply(2, {}),
        reply(3, { request_reference: 'not-valid' }),
        reply(4, { request_id: 12 }),
        reply(5, undefined),
        reply(6, { request_reference: 'SR-7K3Q9M20', request_id: 5 }),
      ];
      const page = { data: items, meta: { unread_count: 0, current_page: 1, last_page: 1, counts: { all: items.length, matches: 0, chats: 0, calls: 0, system: items.length } } };
      vi.spyOn(customerApi, 'inbox').mockResolvedValue(page);
      vi.spyOn(customerApi, 'notificationsPage').mockResolvedValue(page);
      vi.spyOn(customerApi, 'readAll').mockResolvedValue({});
      renderAt('/notifications');

      const hrefFor = async (title: string) => within((await screen.findByText(title)).closest('article') as HTMLElement).getByRole('link', { name: /View reply/ }).getAttribute('href');
      expect(await hrefFor('Support replied 1')).toBe('/contact-us/SR-7K3Q9M2A');
      expect(await hrefFor('Support replied 2')).toBe('/contact-us');
      expect(await hrefFor('Support replied 3')).toBe('/contact-us');
      expect(await hrefFor('Support replied 4')).toBe('/contact-us');
      expect(await hrefFor('Support replied 5')).toBe('/contact-us');
      expect(await hrefFor('Support replied 6')).toBe('/contact-us');
    });
  });
});
