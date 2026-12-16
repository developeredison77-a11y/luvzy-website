import {
  ArrowLeft, ArrowRight, BookOpen, CalendarDays, ChartNoAxesColumn, Check, CheckCheck, CircleHelp, Coins, FileText, Headphones, Info, Layers3,
  LockKeyhole, LogIn, Mail, Send, Shield, Star, UserRound, UsersRound, Wrench, X, Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { formatDate, TextWithLinks, englishText, type MessageKey } from '../text';
import { ENGLISH_LOCALE } from '../text';
import { ApiRequestError, customerApi, type SupportRequestSummary, type SupportThread, type SupportTopic } from '../services/customerApi';
import { isRealtimeConnected, useRealtimeRefresh } from '../services/realtime';
import { useDemoStore } from '../stores/demoStore';
import { ModalPortal } from './dialog';
import { useDialogAccessibility } from './useDialogAccessibility';
import './contact-us.css';
import { reveal } from '../utils/reveal';
import { CONTACT_REFERENCE } from './contactReference';
import { MaybeSkeleton, SkeletonScope } from './SkeletonScope';
import { skeletonSupportRequests } from './skeletonData';

export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 120;
export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;
/** Fallback while realtime is down; one request per tick, so the member's API rate limit is not used up. */
const POLL_MS = 5_000;

const TOPICS: Array<{ value: SupportTopic; label: MessageKey; icon: typeof Mail }> = [
  { value: 'account', label: 'help.contact.topic_account', icon: UserRound },
  { value: 'coins', label: 'help.contact.topic_coins', icon: Coins },
  { value: 'earnings', label: 'help.contact.topic_earnings', icon: ChartNoAxesColumn },
  { value: 'host_plan', label: 'help.contact.topic_host_plan', icon: Star },
  { value: 'safety', label: 'help.contact.topic_safety', icon: Shield },
  { value: 'technical', label: 'help.contact.topic_technical', icon: Wrench },
];
const DEFAULT_TOPIC: SupportTopic = 'account';
type RequestFilter = 'all' | 'open' | 'resolved';

/**
 * Router state another page passes when it sends a member here, e.g. Host Plans when her plan-change wait is running.
 * Only these known values fill the form; opening /contact-us directly shows empty fields.
 */
export type ContactPrefill = { topic: 'host-plan'; currentPlan?: string | null; requestedPlan?: string | null; nextChangeAt?: string | null } | { topic: 'account-deactivated' } | { topic: 'account-unverified' };

const longDate = (value: string) => formatDate(value, 'dateTime');
// Same language rules as formatDate (language first, Latin digits, en-IN as the English and the fallback); formatDate has no style without the year.
const SHORT_TIME_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
function shortTime(value: string | null) {
  if (!value) return '';
  const locale = ENGLISH_LOCALE;
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-IN' : [`${locale}-u-nu-latn`, 'en-IN'], SHORT_TIME_OPTIONS).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat('en-IN', SHORT_TIME_OPTIONS).format(new Date(value));
  }
}

function prefillFrom(state: unknown): { topic: SupportTopic; subject: string; message: string } {
  const prefill = state && typeof state === 'object' && 'contact' in state ? (state as { contact?: ContactPrefill }).contact : undefined;
  // A locked member (Deactivated / Unverified page) arrives with the subject filled in; she writes the message herself.
  if (prefill?.topic === 'account-deactivated') return { topic: 'account', subject: "Please reactivate my account", message: '' };
  if (prefill?.topic === 'account-unverified') return { topic: 'account', subject: "Question about my account verification", message: '' };
  if (prefill?.topic !== 'host-plan') return { topic: DEFAULT_TOPIC, subject: '', message: '' };
  const name = (value: unknown) => typeof value === 'string' ? value.slice(0, 60) : '';
  const current = name(prefill.currentPlan);
  const requested = name(prefill.requestedPlan);
  const next = typeof prefill.nextChangeAt === 'string' && !Number.isNaN(Date.parse(prefill.nextChangeAt)) ? longDate(prefill.nextChangeAt) : '';
  const params = { current: current || { t: 'help.contact.prefill_current_plan' }, requested, date: next };
  const message = requested
    ? next ? englishText('help.contact.prefill_message_change_date', params) : englishText('help.contact.prefill_message_change', params)
    : next ? englishText('help.contact.prefill_message_date', params) : "Hi LUVZY team, I would like to change my host plan before my next change date. Please help me with this.";
  return { topic: 'host_plan', subject: "Request to change my host plan", message };
}

type Errors = { subject?: string; message?: string };

/** Characters as the server counts them (code points, so an emoji is one). */
const length = (value: string) => [...value].length;

/**
 * Same rules as the server (CreateSupportRequestRequest + SupportChatService): both fields required; the subject is one
 * line with spaces collapsed; lengths count after trimming.
 */
export function validateContact(subject: string, message: string): Errors {
  const errors: Errors = {};
  const s = subject.replace(/\s+/g, ' ').trim();
  const m = message.trim();
  if (!s) errors.subject = "Enter a subject.";
  else if (length(s) < SUBJECT_MIN) errors.subject = englishText('help.contact.subject_min', { min: SUBJECT_MIN });
  else if (length(s) > SUBJECT_MAX) errors.subject = englishText('help.contact.subject_max', { max: SUBJECT_MAX });
  if (!m) errors.message = "Enter your message.";
  else if (length(m) < MESSAGE_MIN) errors.message = englishText('help.contact.message_min', { min: MESSAGE_MIN });
  else if (length(m) > MESSAGE_MAX) errors.message = englishText('help.contact.message_max', { max: MESSAGE_MAX });
  return errors;
}

/** Open = waiting for the team; In progress = the team replied and it is still open; Resolved = closed by the team. */
function statusLabel(request: Pick<SupportRequestSummary, 'status' | 'replied'>) {
  if (request.status === 'resolved') return ["Resolved", 'is-resolved'] as const;
  return request.replied ? ["In progress", 'is-progress'] as const : ["Open", 'is-open'] as const;
}
const topicLabel = (topic: SupportTopic | null) => {
  const label = TOPICS.find((item) => item.value === topic)?.label;
  return label ? englishText(label) : null;
};

/**
 * /contact-us and /contact-us/SR-XXXXXXXX: a member picks a topic and sends a subject and message. Each request becomes a
 * chat answered from the admin "Contact Requests" module; replies arrive here instantly (realtime, or every 5 s while
 * realtime is down). The address names the open request by its reference, never by a database id.
 */
export default function ContactUsPage() {
  const t = englishText;
  const { signedIn, authStatus } = useDemoStore();
  const location = useLocation();
  const navigate = useNavigate();
  const { reference: routeReference } = useParams();
  const selected = routeReference ?? null;
  const validSelected = selected !== null && CONTACT_REFERENCE.test(selected) ? selected : null;
  const [initial] = useState(() => prefillFrom(location.state));
  const [topic, setTopic] = useState<SupportTopic>(initial.topic);
  const [subject, setSubject] = useState(initial.subject);
  const [message, setMessage] = useState(initial.message);
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<{ subject?: boolean; message?: boolean }>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [requests, setRequests] = useState<SupportRequestSummary[] | null>(null);
  const [listError, setListError] = useState('');
  const [filter, setFilter] = useState<RequestFilter>('all');
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [threadError, setThreadError] = useState('');
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sending, setSending] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const selectedRef = useRef(validSelected);
  selectedRef.current = validSelected;
  // The request on screen, so the address changing to a request already shown (one just created) does not reload it.
  const threadRef = useRef<SupportThread | null>(null);
  // A reference the server said does not exist (or is not yours): not polled again.
  const missingRef = useRef<string | null>(null);

  const loadRequests = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await customerApi.supportRequests(signal);
      if (signal?.aborted) return;
      setRequests(response.data);
      setListError('');
    } catch (cause) {
      if (signal?.aborted) return;
      setListError(cause instanceof Error && cause.message ? cause.message : "Your requests could not be loaded.");
    }
  }, []);
  const loadThread = useCallback(async (reference: string, signal?: AbortSignal) => {
    try {
      const response = await customerApi.supportRequest(reference, signal);
      if (signal?.aborted || selectedRef.current !== reference) return;
      setThread(response.data);
      setThreadError('');
    } catch (cause) {
      if (signal?.aborted || selectedRef.current !== reference) return;
      if (cause instanceof ApiRequestError && cause.status === 404) missingRef.current = reference;
      setThreadError(cause instanceof ApiRequestError && cause.status === 404 ? "This request was not found." : cause instanceof Error && cause.message ? cause.message : "This request could not be loaded.");
    }
  }, []);

  useEffect(() => {
    if (!signedIn) { setRequests(null); return; }
    const controller = new AbortController();
    void loadRequests(controller.signal);
    return () => controller.abort();
  }, [signedIn, loadRequests]);
  useEffect(() => {
    if (validSelected !== null && threadRef.current?.reference === validSelected) return;
    setThread(null);
    setThreadError('');
    setReply('');
    setReplyError('');
    if (!signedIn || selected === null) return;
    // A malformed address is never sent to the server.
    if (validSelected === null) { setThreadError("This request was not found."); return; }
    const controller = new AbortController();
    void loadThread(validSelected, controller.signal);
    return () => controller.abort();
  }, [signedIn, selected, validSelected, loadThread]);

  const refresh = useCallback(() => {
    if (!signedIn) return;
    void loadRequests();
    if (selectedRef.current !== null && missingRef.current !== selectedRef.current) void loadThread(selectedRef.current);
  }, [signedIn, loadRequests, loadThread]);
  useRealtimeRefresh(['support'], refresh);
  // Without the realtime server, check for replies while the page is visible: the open request, or else the list.
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setInterval(() => {
      if (document.hidden || isRealtimeConnected()) return;
      if (selectedRef.current !== null && missingRef.current !== selectedRef.current) void loadThread(selectedRef.current);
      else void loadRequests();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [signedIn, loadRequests, loadThread]);

  // Reading a request marks the team's replies as read, only while the page is visible (no false "Seen").
  const unread = thread?.unread_count ?? 0;
  const threadReference = thread?.reference ?? null;
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    if (threadReference === null || unread === 0 || !visible) return;
    setThread((current) => current ? { ...current, unread_count: 0 } : current);
    setRequests((current) => current?.map((item) => item.reference === threadReference ? { ...item, unread_count: 0 } : item) ?? current);
    void customerApi.markSupportRead(threadReference).catch(() => undefined);
  }, [threadReference, unread, visible]);

  threadRef.current = thread;
  const lastId = thread?.messages.at(-1)?.id;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  const validateField = (field: 'subject' | 'message', nextSubject = subject, nextMessage = message) => {
    const next = validateContact(nextSubject, nextMessage);
    setErrors((current) => ({ ...current, [field]: next[field] }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setNotice('');
    const found = validateContact(subject, message);
    setErrors(found);
    setTouched({ subject: true, message: true });
    if (found.subject) { subjectRef.current?.focus(); return; }
    if (found.message) { messageRef.current?.focus(); return; }
    setSubmitting(true);
    try {
      const response = await customerApi.createSupportRequest(topic, subject.trim(), message.trim());
      setTopic(DEFAULT_TOPIC);
      setSubject('');
      setMessage('');
      setErrors({});
      setTouched({});
      setNotice("Thanks! Your request was sent. Our team will reply here, usually within 24 hours.");
      setFilter('all');
      setReply('');
      setReplyError('');
      // Point at the new request first, so a late load of the previous one is ignored.
      selectedRef.current = response.data.reference;
      threadRef.current = response.data;
      setThread(response.data);
      setThreadError('');
      void loadRequests();
      // Drop any prefill so going back or reloading shows empty fields.
      navigate(`/contact-us/${response.data.reference}`, { replace: true, state: null });
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 422) {
        const fieldErrors = { subject: cause.fieldErrors.subject?.[0], message: cause.fieldErrors.message?.[0] };
        setErrors(fieldErrors);
        const topicError = cause.fieldErrors.topic?.[0];
        if (!fieldErrors.subject && !fieldErrors.message) setFormError(topicError || cause.message || "Please check the form and try again.");
      } else {
        setFormError(cause instanceof Error && cause.message ? cause.message : "Your request could not be sent. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!thread || sending) return;
    const body = reply.trim();
    if (!body) { setReplyError("Type a message first."); replyRef.current?.focus(); return; }
    setSending(true);
    setReplyError('');
    try {
      const response = await customerApi.sendSupportMessage(thread.reference, body);
      setThread((current) => current && current.reference === thread.reference ? { ...current, status: 'open', messages: [...current.messages.filter((item) => item.id !== response.data.id), response.data] } : current);
      setReply('');
      void loadRequests();
    } catch (cause) {
      setReplyError(cause instanceof Error && cause.message ? cause.message : "Your message could not be sent. Please try again.");
    } finally {
      setSending(false);
      replyRef.current?.focus();
    }
  };
  const onReplyKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void sendReply(); }
  };
  const openRequest = (reference: string | null) => navigate(reference ? `/contact-us/${reference}` : '/contact-us', { state: location.state });

  const heading = <header className="nc-contact-hero">
    <div className="nc-contact-hero-copy">
      <span className="eyebrow">{"SUPPORT & HELP"}</span>
      <h1>{"Contact us"}</h1>
      <p>{"Get help with your account, coins, earnings, host plan, safety, or technical issues."}</p>
    </div>
    <ContactHeroArt />
  </header>;
  const extras = <>
    <section className="nc-contact-card nc-contact-quick" aria-labelledby="nc-contact-quick-title">
      <div className="nc-contact-quick-intro"><CircleHelp size={32} aria-hidden="true" /><div><h2 id="nc-contact-quick-title">{"Need quick help?"}</h2><p>{"Find answers, safety tips, and policy information."}</p></div></div>
      <nav className="nc-contact-quick-links" aria-label={"Help resources"}>
        <Link to="/help"><BookOpen size={24} aria-hidden="true" /><span><strong>{"Help & FAQ"}</strong><small>{"Get answers to common questions"}</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
        <Link to="/community-guidelines"><UsersRound size={24} aria-hidden="true" /><span><strong>{"Community Guidelines"}</strong><small>{"Our rules for a safe community"}</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
        <Link to="/safety"><Shield size={24} aria-hidden="true" /><span><strong>{"Safety Center"}</strong><small>{"Stay safe and in control"}</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
        <button type="button" onClick={() => setPolicyOpen(true)}><FileText size={24} aria-hidden="true" /><span><strong>{"Support Policy"}</strong><small>{"How we handle your requests"}</small></span><ArrowRight size={17} aria-hidden="true" /></button>
      </nav>
    </section>
    <ul className="nc-contact-card nc-contact-facts" aria-label={"About support"}>
      <li><Zap size={26} aria-hidden="true" /><span><strong>{"Typical response time"}</strong><small>{"We usually reply within 24 hours."}</small></span></li>
      <li><span className="nc-contact-fact-icon"><LockKeyhole size={22} aria-hidden="true" /></span><span><strong>{"Your privacy matters"}</strong><small>{"Your message is confidential and only visible to our support team."}</small></span></li>
      <li><Layers3 size={26} aria-hidden="true" /><span><strong>{"Common topics"}</strong><small>{"Account access, coins & payments, earnings, host plan, and more."}</small></span></li>
    </ul>
    {policyOpen && <SupportPolicyDialog onClose={() => setPolicyOpen(false)} />}
  </>;

  if (authStatus === 'checking') return <section className="page nc-contact-page">{heading}</section>;
  if (!signedIn) return <section className="page nc-contact-page">{heading}
    <div className="nc-contact-card nc-contact-signin"><Headphones size={28} aria-hidden="true" /><h2>{"Sign in to contact us"}</h2><p><TextWithLinks k="help.contact.signin_body" params={{ link: <Link to="/help">{"Help & FAQ"}</Link> }} /></p><Link className="nc-contact-primary" to="/login"><LogIn size={17} aria-hidden="true" /> {"Sign in"}</Link></div>
    {extras}
  </section>;

  const subjectInvalid = Boolean(errors.subject && touched.subject);
  const messageInvalid = Boolean(errors.message && touched.message);
  const counts = { all: requests?.length ?? 0, open: requests?.filter((item) => item.status === 'open').length ?? 0, resolved: requests?.filter((item) => item.status === 'resolved').length ?? 0 };
  // While the list loads, it renders placeholder requests inside a skeleton scope.
  const listLoading = requests === null && !listError;
  const shown = listLoading ? skeletonSupportRequests(4) : requests?.filter((item) => filter === 'all' || item.status === filter) ?? [];
  const threadStatus = thread ? statusLabel({ status: thread.status, replied: thread.messages.at(-1)?.mine === false }) : null;
  const threadTopic = thread ? topicLabel(thread.topic) : null;

  return <section className="page nc-contact-page">
    {heading}
    <div className="nc-contact-layout">
      <form className="nc-contact-card nc-contact-form" noValidate onSubmit={(event) => void submit(event)} aria-labelledby="nc-contact-form-title">
        <div className="nc-contact-card-head"><Mail size={28} aria-hidden="true" /><div><h2 id="nc-contact-form-title">{"Send us a message"}</h2><p>{"Tell us what you need help with and our support team will get back to you soon."}</p></div></div>
        <fieldset className="nc-contact-topics">
          <legend className="sr-only">{"Topic"}</legend>
          {TOPICS.map(({ value, label, icon: Icon }) => <label key={value} className={`nc-contact-topic${topic === value ? ' is-selected' : ''}`}>
            <input type="radio" name="topic" value={value} checked={topic === value} onChange={() => setTopic(value)} />
            <Icon size={15} aria-hidden="true" /> {t(label)}
          </label>)}
        </fieldset>
        <p className="nc-contact-note"><Info size={18} aria-hidden="true" /> {"For your safety, never share your OTP, password, or full card details."}</p>
        <label className={`field nc-field${subjectInvalid ? ' is-invalid' : ''}`} htmlFor="nc-contact-subject">
          <span>{"Subject"}<i> *</i></span>
          <input id="nc-contact-subject" ref={subjectRef} name="subject" value={subject} maxLength={SUBJECT_MAX} autoComplete="off" required aria-required="true"
            aria-invalid={subjectInvalid} aria-describedby={subjectInvalid ? 'nc-contact-subject-error' : undefined} placeholder={"What is it about?"}
            onChange={(event) => { setSubject(event.target.value); if (touched.subject) validateField('subject', event.target.value); }}
            onBlur={() => { setTouched((current) => ({ ...current, subject: true })); validateField('subject'); }} />
          {subjectInvalid && <small id="nc-contact-subject-error" className="nc-field-error" role="alert">{errors.subject}</small>}
        </label>
        <label className={`field nc-field${messageInvalid ? ' is-invalid' : ''}`} htmlFor="nc-contact-message">
          <span>{"Message"}<i> *</i></span>
          <textarea id="nc-contact-message" ref={messageRef} name="message" value={message} rows={5} maxLength={MESSAGE_MAX} required aria-required="true"
            aria-invalid={messageInvalid} aria-describedby={`nc-contact-message-count${messageInvalid ? ' nc-contact-message-error' : ''}`} placeholder={"Tell us what happened and how we can help."}
            onChange={(event) => { setMessage(event.target.value); if (touched.message) validateField('message', subject, event.target.value); }}
            onBlur={() => { setTouched((current) => ({ ...current, message: true })); validateField('message'); }} />
          <small id="nc-contact-message-count" className="nc-contact-count">{length(message.trim())}/{MESSAGE_MAX}</small>
          {messageInvalid && <small id="nc-contact-message-error" className="nc-field-error" role="alert">{errors.message}</small>}
        </label>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        {notice && <p className="nc-contact-success" role="status"><Check size={17} aria-hidden="true" /> {notice}</p>}
        <button type="submit" className="nc-contact-primary" disabled={submitting} aria-busy={submitting}>{submitting ? "Sending…" : "Send request"} <Send size={17} aria-hidden="true" /></button>
      </form>

      <section className="nc-contact-card nc-contact-requests" aria-labelledby="nc-contact-requests-title">
        {selected === null ? <>
          <div className="nc-contact-requests-head">
            <div className="nc-contact-card-head"><FileText size={28} aria-hidden="true" /><div><h2 id="nc-contact-requests-title">{"Your requests"}</h2><p>{"Track and manage your support requests here."}</p></div></div>
            {requests && requests.length > 0 && <div className="nc-contact-filters" role="group" aria-label={"Show requests"}>
              {(['all', 'open', 'resolved'] as const).map((value) => <button key={value} type="button" className={filter === value ? 'is-active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{t('help.contact.filter_count', { label: value === 'all' ? "All" : value === 'open' ? "Open" : "Resolved", count: counts[value] })}</button>)}
            </div>}
          </div>
          {listError && <p className="form-error" role="alert">{listError} <button type="button" className="nc-contact-link" onClick={() => void loadRequests()}>{"Try again"}</button></p>}
          {requests?.length === 0 && <div className="nc-contact-empty"><Headphones size={30} aria-hidden="true" /><strong>{"No requests yet"}</strong><p>{"When you send us a message, it shows up here with our replies."}</p></div>}
          {requests && requests.length > 0 && !shown.length && <p className="nc-contact-muted">{filter === 'resolved' ? "No resolved requests." : "No open requests."}</p>}
          {shown.length > 0 && <MaybeSkeleton skeleton={listLoading} label="Loading your requests"><ul className="nc-contact-request-list">{shown.map((item) => {
            const [label, tone] = statusLabel(item);
            const topicName = topicLabel(item.topic);
            return <li ref={reveal} key={item.reference}><button type="button" className={item.unread_count > 0 ? 'has-unread' : ''} onClick={() => openRequest(item.reference)} aria-label={item.unread_count ? t('help.contact.item_aria_unread', { subject: item.subject, status: label, count: item.unread_count }) : t('help.contact.item_aria', { subject: item.subject, status: label })}>
              <span className="nc-contact-request-icon" aria-hidden="true"><Headphones size={22} /></span>
              <span className="nc-contact-request-body">
                <span className="nc-contact-request-top"><strong>{item.subject}</strong><span className={`nc-contact-status ${tone}`}>{label}</span></span>
                {item.last_message && <span className="nc-contact-request-last">{item.last_message}</span>}
                <span className="nc-contact-request-meta">
                  <span><CalendarDays size={14} aria-hidden="true" /> {(item.last_message_at ?? item.created_at) ? longDate((item.last_message_at ?? item.created_at)!) : ''}</span>
                  {topicName && <span className="nc-contact-topic-tag">{topicName}</span>}
                  {item.unread_count > 0 && <span className="nc-contact-unread">{t('help.contact.unread_badge', { count: item.unread_count })}</span>}
                  <span className="nc-contact-view">{"View conversation"} <ArrowRight size={16} aria-hidden="true" /></span>
                </span>
              </span>
            </button></li>;
          })}</ul></MaybeSkeleton>}
        </> : <>
          <button type="button" className="nc-contact-back" onClick={() => openRequest(null)}><ArrowLeft size={16} aria-hidden="true" /> {"All requests"}</button>
          {threadError && <p className="form-error" role="alert">{threadError}</p>}
          {!thread && !threadError && <SkeletonScope label="Loading the request"><div className="nc-contact-thread-head"><h2 className="nc-contact-thread-title">{"Question about my coins"}</h2><span className="nc-contact-status">{"Open"}</span><p className="nc-contact-thread-meta">{"SR-ABCD1234 · Coins · 1 Jan, 10:00"}</p></div><ol className="nc-contact-messages">{[['Hi, my coins were not added after the payment.', true], ['Thanks for writing to us. We are checking this for you.', false], ['Please share your payment reference.', false]].map(([body, mine], index) => <li key={index} className={`nc-contact-message ${mine ? 'is-mine' : 'is-team'}`}>{!mine && <strong>{"LUVZY Support"}</strong>}<p>{body as string}</p><small>{"10:00"}</small></li>)}</ol></SkeletonScope>}
          {thread && threadStatus && <>
            <div className="nc-contact-thread-head">
              <h2 id="nc-contact-requests-title" className="nc-contact-thread-title">{thread.subject}</h2>
              <span className={`nc-contact-status ${threadStatus[1]}`}>{threadStatus[0]}</span>
              <p className="nc-contact-thread-meta">{thread.reference}{threadTopic && <> · {threadTopic}</>}{thread.created_at && <> · {shortTime(thread.created_at)}</>}</p>
            </div>
            <ol className="nc-contact-messages" ref={listRef} aria-label={t('help.contact.messages_aria', { subject: thread.subject })} aria-live="polite">
              {thread.messages.map((item) => <li key={item.id} className={`nc-contact-message ${item.mine ? 'is-mine' : 'is-team'}`}>
                {!item.mine && <strong>{item.sender}</strong>}
                <p>{item.body}</p>
                <small>{shortTime(item.created_at)}{item.mine && (item.read_at
                  ? <span className="nc-contact-tick is-read" role="img" aria-label={"Seen"}><CheckCheck size={14} aria-hidden="true" /></span>
                  : <span className="nc-contact-tick" role="img" aria-label={"Sent"}><Check size={14} aria-hidden="true" /></span>)}</small>
              </li>)}
            </ol>
            {thread.status === 'resolved' && <p className="nc-contact-muted">{"This request was marked as resolved. Reply if you still need help."}</p>}
            <form className="nc-contact-reply" noValidate onSubmit={(event) => void sendReply(event)}>
              <label htmlFor="nc-contact-reply" className="sr-only">{"Reply to LUVZY Support"}</label>
              <textarea id="nc-contact-reply" ref={replyRef} rows={2} maxLength={MESSAGE_MAX} value={reply} onChange={(event) => { setReply(event.target.value); setReplyError(''); }} onKeyDown={onReplyKeyDown} placeholder={"Write a reply…"} aria-invalid={Boolean(replyError)} aria-describedby={replyError ? 'nc-contact-reply-error' : undefined} />
              <button type="submit" className="nc-contact-primary" disabled={sending} aria-busy={sending}>{sending ? "Sending…" : "Send"} <Send size={15} aria-hidden="true" /></button>
            </form>
            {replyError && <p id="nc-contact-reply-error" className="form-error" role="alert">{replyError}</p>}
          </>}
        </>}
      </section>
    </div>
    {extras}
  </section>;
}

/** The glowing envelope in the page header (decorative). */
function ContactHeroArt() {
  return <div className="nc-contact-hero-art" aria-hidden="true">
    <span className="nc-contact-orbit" />
    <svg className="nc-contact-envelope" viewBox="0 0 150 110" role="presentation">
      <defs>
        <linearGradient id="nc-contact-env-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f1c8ff" /><stop offset=".5" stopColor="#b765f0" /><stop offset="1" stopColor="#6d2bb8" /></linearGradient>
      </defs>
      <rect x="8" y="14" width="134" height="88" rx="14" fill="url(#nc-contact-env-fill)" stroke="#ffe3ff" strokeWidth="2.5" />
      <path d="M12 26 75 68l63-42" fill="none" stroke="#fff3ff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M12 98 58 58M138 98 92 58" stroke="#f9d9ff" strokeOpacity=".55" strokeWidth="2" />
      <path d="M75 52 65 42a6.5 6.5 0 0 1 9.2-9.2l.8.8.8-.8A6.5 6.5 0 0 1 85 42Z" fill="#ff7fe8" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  </div>;
}

function SupportPolicyDialog({ onClose }: { onClose: () => void }) {
  useDialogAccessibility(true, onClose);
  return <ModalPortal onClick={onClose}><section className="dialog-card nc-contact-dialog" role="dialog" aria-modal="true" aria-labelledby="nc-support-policy-title" onClick={(event) => event.stopPropagation()}>
    <button className="modal-close" aria-label={"Close support policy"} onClick={onClose}><X /></button>
    <h2 id="nc-support-policy-title">{"How we handle your requests"}</h2>
    <ul className="nc-contact-policy">
      <li><strong>{"Replies come here."}</strong> {"Our team answers in your request on this page, and you get a notification when we reply."}</li>
      <li><strong>{"Response time."}</strong> {"We usually reply within 24 hours. Complex cases, such as payments or account reviews, can take longer."}</li>
      <li><strong>{"Open requests."}</strong> {"You can have up to 5 open requests at a time. Add more details to an existing request instead of opening a new one."}</li>
      <li><strong>{"Resolved requests."}</strong> {"When we mark a request as resolved, you can still reply to it if you need more help."}</li>
      <li><strong>{"Privacy."}</strong> {"Your messages are only visible to the LUVZY support team."}</li>
      <li><strong>{"Stay safe."}</strong> {"We will never ask for your OTP, password, or full card details."}</li>
    </ul>
    <button type="button" className="nc-contact-primary nc-contact-dialog-done" onClick={onClose}>{"Got it"}</button>
  </section></ModalPortal>;
}
