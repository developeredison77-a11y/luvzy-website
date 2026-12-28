import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { TextWithLinks } from '../text';
import { ApiRequestError, SESSION_ENDED_EVENT, customerApi, setAccountClosing, takeHeldSessionEnd } from '../services/customerApi';
import { SkeletonScope } from './SkeletonScope';
import { useDemoStore } from '../stores/demoStore';
import { useAppStatusStore } from '../services/appStatus';
import { useWalletStore } from '../stores/walletStore';
import './delete-account.css';

/**
 * Standalone public account-deletion page.
 * Signed-in members close their account through POST /account/deletion. Members who can't sign in prove ownership of
 * their phone number with an SMS code (POST /website/account/deletion/otp, then /confirm).
 */
const ERASURE_SCHEDULED = "The permanent erasure of your personal data is scheduled and starts right away.";

type Feedback = { type: 'error' | 'info'; message: string };
type RecoveryStep = 'phone' | 'confirm' | 'done';

/** Accepts a 10-digit mobile number, optionally typed with +91 / 91 / spaces; returns +91XXXXXXXXXX or null. */
function normalizeIndianPhone(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

export default function DeleteAccountPage() {
  const signedIn = useDemoStore((state) => state.signedIn);
  const authStatus = useDemoStore((state) => state.authStatus);
  // During website maintenance the session check is refused, so the signed-in state stays unknown.
  const maintenance = useAppStatusStore((state) => state.maintenance.enabled);
  const uid = useId().replaceAll(':', '');
  const [method, setMethod] = useState<'signed' | 'recovery'>('signed');
  const [phone, setPhone] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [step, setStep] = useState<RecoveryStep>('phone');
  const [challengeId, setChallengeId] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [otp, setOtp] = useState('');
  const [recoveryConfirmation, setRecoveryConfirmation] = useState('');
  const [recoveryReason, setRecoveryReason] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<{ alreadyClosed: boolean; message: string } | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeFeedback, setCloseFeedback] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  // The server queued the permanent erasure (`erasure: "scheduled"`; an older API omits it).
  const [erasing, setErasing] = useState(false);

  async function closeAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (closing) return;
    setCloseFeedback(null);
    if (confirmation !== 'DELETE') {
      setCloseFeedback("Type DELETE in capital letters to confirm.");
      return;
    }
    if (!understood) {
      setCloseFeedback("Please confirm that you understand the request before continuing.");
      return;
    }
    setClosing(true);
    setAccountClosing(true);
    try {
      const result = await customerApi.deleteAccount(confirmation, reason);
      setErasing(result?.data?.erasure === 'scheduled');
      // The server has already ended this session; drop the local one too and keep this page on a confirmation. Its own
      // pushed session end (held meanwhile) is dropped.
      takeHeldSessionEnd();
      useDemoStore.getState().signOut();
      useWalletStore.getState().reset();
      setClosed(true);
    } catch (cause) {
      setAccountClosing(false);
      // A 401, or a session end pushed while the request ran (for example an admin suspension), means the session is
      // gone: let the app drop it, as it would have without the closing guard.
      const held = takeHeldSessionEnd();
      if (held || (cause instanceof ApiRequestError && cause.status === 401)) {
        window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { message: '', code: '' } }));
        return;
      }
      const reasons = cause instanceof ApiRequestError ? Object.values(cause.fieldErrors).flat() : [];
      setCloseFeedback(reasons[0] ?? (cause instanceof Error && cause.message ? cause.message : "Your account could not be closed. Try again."));
    } finally {
      // After a success the store is signed out, so a late push is a no-op; after a failure it must sign out again.
      setAccountClosing(false);
      setClosing(false);
    }
  }

  function chooseMethod(value: 'signed' | 'recovery') {
    setMethod(value);
    setFeedback(null);
  }

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []);
    const currentIndex = tabs.indexOf(event.currentTarget);
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[nextIndex]?.focus();
    tabs[nextIndex]?.click();
  }

  const tooManyAttempts = "Too many attempts. Please try again later.";

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (sending) return;
    setFeedback(null);
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      setFeedback({ type: 'error', message: "Enter the 10-digit mobile number linked to your LUVZY account." });
      return;
    }
    setSending(true);
    try {
      const result = await customerApi.requestDeletionOtp(normalizedPhone);
      setChallengeId(result.challenge_id);
      setSentTo(normalizedPhone);
      setOtp('');
      setStep('confirm');
      setFeedback({ type: 'info', message: "If this number has an account, we sent a code." });
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 429) setFeedback({ type: 'error', message: tooManyAttempts });
      else if (cause instanceof ApiRequestError && cause.fieldErrors.phone?.[0]) setFeedback({ type: 'error', message: cause.fieldErrors.phone[0] });
      else setFeedback({ type: 'error', message: cause instanceof Error && cause.message ? cause.message : "We couldn’t send a code. Try again." });
    } finally {
      setSending(false);
    }
  }

  async function confirmRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFeedback(null);
    if (!/^\d{6}$/.test(otp)) {
      setFeedback({ type: 'error', message: "Enter the 6-digit code we sent." });
      return;
    }
    if (recoveryConfirmation !== 'DELETE') {
      setFeedback({ type: 'error', message: "Type DELETE in capital letters to confirm." });
      return;
    }
    if (!acknowledged) {
      setFeedback({ type: 'error', message: "Please confirm that you understand the deletion request before continuing." });
      return;
    }
    setSubmitting(true);
    try {
      const result = await customerApi.confirmDeletion({ phone: sentTo, challenge_id: challengeId, otp, confirmation: recoveryConfirmation, reason: recoveryReason });
      setErasing((result.data?.erasure ?? result.erasure) === 'scheduled');
      setOutcome({ alreadyClosed: result.already_closed === true, message: result.message });
      setStep('done');
      setOtp('');
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 429) {
        setFeedback({ type: 'error', message: tooManyAttempts });
      } else if (cause instanceof ApiRequestError) {
        const reasons = Object.values(cause.fieldErrors).flat();
        setFeedback({ type: 'error', message: reasons[0] ?? (cause.message || "Your account could not be closed. Try again.") });
      } else {
        setFeedback({ type: 'error', message: cause instanceof Error && cause.message ? cause.message : "Your account could not be closed. Try again." });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function changeNumber() {
    setStep('phone');
    setChallengeId('');
    setOtp('');
    setFeedback(null);
  }

  const faqItems = [
    { q: "Is deleting my account the same as deactivating it?", a: "No. Hiding a profile is temporary. Deleting your account erases your personal data and cannot be undone. Some records are kept where needed for legal, safety, payment or dispute purposes; see the Privacy Policy for details." },
    { q: "How do I delete my account in the app?", a: "Open Profile and tap Delete account (also found under Safety center), then type DELETE to confirm. You can also use this page." },
    { q: "Can I delete my account if I can't sign in?", a: "Yes. Choose “I can't sign in”, enter the mobile number linked to your account and the 6-digit code we send by SMS. Once the code is confirmed, your account is deleted exactly as it would be from inside the app. You need access to that number to receive the code." },
    { q: "Will my unused coins or pending withdrawals be refunded?", a: "No. Unused coins and unpaid earnings are forfeited when your account is deleted. You can’t delete your account during a call or while a withdrawal request is pending or in progress, so review your balances first." },
    { q: "What about messages I sent to other people?", a: "The text of your messages is erased. The other person keeps the thread, which shows “Message removed” from a “Deleted member”. Copies they already saved outside LUVZY cannot be taken back." },
    { q: "Can I get my account back after it's deleted?", a: "No. Deletion is permanent: nobody, including LUVZY support, can restore a deleted account." },
  ];


  return (
    <div className="luvzy-delete">
      <div className="review-bar"><strong>{"Close your account here, signed in or not."}</strong> {"If you can’t sign in, we verify your mobile number with an SMS code. Deletion takes effect immediately and cannot be undone."}</div>
      <main><div className="container">
        <div className="breadcrumb"><a href="/">{"Home"}</a><span>›</span><a href="/help">{"Support"}</a><span>›</span><strong>{"Delete account"}</strong></div>
        <section className="hero" aria-labelledby={`${uid}-title`}>
          <div><span className="eyebrow">✦ &nbsp; {"YOUR ACCOUNT. YOUR CHOICE."}</span><h1 id={`${uid}-title`}><TextWithLinks k="settings.delete_account.hero_title" params={{ br: <br />, accent: <span className="grad">{"every step."}</span> }} /></h1>
            <p className="hero-lead">{"Thinking about leaving LUVZY? We’re here to make the process clear. Learn what account deletion means, what happens to your information, and how to request it securely."}</p>
            <div className="hero-tags"><span className="hero-tag"><span>✓</span> {"Your privacy matters"}</span><span className="hero-tag"><span>✓</span> {"Verified by your sign-in"}</span><span className="hero-tag"><span>✓</span> {"Clear next steps"}</span></div>
          </div>
          <div className="hero-art" aria-hidden="true"><div className="art-ring"><svg viewBox="0 0 160 160" fill="none"><rect x="32" y="24" width="96" height="111" rx="23" fill="#995BC8" fillOpacity=".12" stroke="#E0B0FF" strokeWidth="4"/><path d="M57 61H102M57 83H90" stroke="#E1BCFA" strokeWidth="5" strokeLinecap="round"/><path d="M80 111L89 120L108 100" stroke="#F4BDE7" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/></svg></div><div className="mini-label one"><span className="dot"/> {"Privacy first"}</div><div className="mini-label two"><span className="dot"/> {"You're in control"}</div></div>
        </section>
        <section className="intro-strip" aria-label={"Our approach"}>
          <div className="strip-item"><div className="strip-icon">♡</div><div><h3>{"Your decision"}</h3><p>{"You can close your account from here—not just hide your profile."}</p></div></div>
          <div className="strip-item"><div className="strip-icon">♢</div><div><h3>{"Identity protected"}</h3><p>{"Ownership is verified by your signed-in session or by an SMS code sent to your number."}</p></div></div>
          <div className="strip-item"><div className="strip-icon">✧</div><div><h3>{"Know what to expect"}</h3><p>{"Review what is erased, what is kept, and what you forfeit."}</p></div></div>
        </section>
        <section className="steps-section" id="how-it-works"><span className="section-kicker">{"A SIMPLE, TRANSPARENT PROCESS"}</span><h2 className="section-title">{"How account deletion works"}</h2><p className="section-lead">{"The steps below describe what happens when you close your account."}</p>
          <div className="steps"><article className="step"><span className="step-index">01</span><h3>{"Review your options"}</h3><p>{"Sign in, or verify your mobile number, then confirm the request below by typing DELETE."}</p></article><article className="step"><span className="step-index">02</span><h3>{"Verify it's you"}</h3><p>{"Your signed-in session, or the SMS code sent to your number, confirms it’s you. Never share your OTP with support."}</p></article><article className="step"><span className="step-index">03</span><h3>{"Process deletion"}</h3><p>{"You are signed out everywhere and the permanent erasure of your personal data starts right away. Some records are kept where needed for legal, safety, payment or dispute purposes."}</p></article></div>
        </section>
        <section className="form-section" id="request-form" aria-label={"Account deletion request"}>
          <div className="form-shell"><div className="form-head"><span className="section-kicker">{"ACCOUNT DELETION"}</span><h2>{"Request account deletion"}</h2><p>{"Choose how to make your request. Closing your account takes effect immediately. We will never need your password, OTP or payment information."}</p></div>
            <div className="form-body">
              <div className="choice-tabs" role="tablist" aria-label={"Choose how to request deletion"}>
                <button type="button" className="choice-tab" id={`${uid}-tab-signed`} role="tab" aria-selected={method === 'signed'} aria-controls={`${uid}-panel-signed`} tabIndex={method === 'signed' ? 0 : -1} onClick={() => chooseMethod('signed')} onKeyDown={navigateTabs}>{"I can sign in"}</button>
                <button type="button" className="choice-tab" id={`${uid}-tab-recovery`} role="tab" aria-selected={method === 'recovery'} aria-controls={`${uid}-panel-recovery`} tabIndex={method === 'recovery' ? 0 : -1} onClick={() => chooseMethod('recovery')} onKeyDown={navigateTabs}>{"I can't sign in"}</button>
              </div>
              <div className="panel signin-panel" role="tabpanel" id={`${uid}-panel-signed`} aria-labelledby={`${uid}-tab-signed`} hidden={method !== 'signed'}>
                {closed ? <><h3>{"Your account has been closed"}</h3><p>{"You have been signed out and can no longer sign in with this account. Deletion cannot be undone."}</p>{erasing && <p role="status">{ERASURE_SCHEDULED}</p>}<a className="button-main" href="/">{"Back to home"} <span aria-hidden="true">↗</span></a></>
                  : authStatus === 'checking' && maintenance ? <><h3>{"We can’t check your sign-in right now"}</h3><p>{"LUVZY is under maintenance, so signed-in account closing is paused. You can still close your account with an SMS code sent to your number."}</p><button type="button" className="button-main" onClick={() => chooseMethod('recovery')}>{"Use an SMS code"} <span aria-hidden="true">↗</span></button></>
                  : authStatus === 'checking' ? <SkeletonScope label="Loading…"><h3>{"Close your account"}</h3><p>{"This signs you out everywhere and permanently erases your personal data. Unused coins and unpaid earnings are forfeited. You can’t close your account during a call or while a withdrawal is pending."}</p><label className="field"><span className="field-label">{"Type DELETE to confirm *"}</span><input type="text" readOnly /></label><button type="button" className="btn primary">{"Close my account"}</button></SkeletonScope>
                    : signedIn ? <form onSubmit={(event) => void closeAccount(event)} noValidate>
                      <h3>{"Close your account"}</h3>
                      <p>{"This signs you out everywhere and permanently erases your personal data. Unused coins and unpaid earnings are forfeited. You can’t close your account during a call or while a withdrawal is pending."}</p>
                      <label className="field"><span className="field-label">{"Type DELETE to confirm *"}</span><input type="text" name="confirmation" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10} required value={confirmation} onChange={event => setConfirmation(event.target.value)} placeholder="DELETE"/><span className="field-hint">{"Capital letters, exactly as shown."}</span></label>
                      <label className="field"><span className="field-label">{"Reason (optional)"}</span><textarea name="reason" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder={"e.g. I no longer use LUVZY."}/><span className="field-hint">{"Do not include passwords, OTPs or sensitive chat content."}</span></label>
                      <label className="checkbox-row"><input type="checkbox" required checked={understood} onChange={event => setUnderstood(event.target.checked)} /><span><TextWithLinks k="settings.delete_account.understood_label" params={{ privacy: <a href="/privacy-policy">{"Privacy Policy"}</a>, terms: <a href="/terms">{"Terms of Service"}</a> }} /></span></label>
                      <div className="submit-row"><button className="button-main" type="submit" disabled={closing}>{closing ? "Closing account…" : "Delete my account"} <span aria-hidden="true">↗</span></button><span className="sub-note">{"Takes effect immediately."}</span></div>
                      {closeFeedback && <div className="feedback error" role="alert">{closeFeedback}</div>}
                    </form>
                      : <><h3>{"Sign in to continue"}</h3><p>{"Account deletion is available from your signed-in account. Sign in first, then return to this page to close your account."}</p><a className="button-main" href="/login">{"Sign in"} <span aria-hidden="true">↗</span></a><div className="text-help"><span aria-hidden="true">ⓘ</span><span>{"Signing in confirms that the account is yours."}</span></div></>}
              </div>
              <div className="panel signin-panel" role="tabpanel" id={`${uid}-panel-recovery`} aria-labelledby={`${uid}-tab-recovery`} hidden={method !== 'recovery'}>
                {step === 'done' && outcome ? <><h3>{outcome.alreadyClosed ? "This account is already closed" : "Your account has been closed"}</h3><p>{outcome.message}</p>{erasing && <p role="status">{ERASURE_SCHEDULED}</p>}<p>{"You can no longer sign in with this account, and deletion cannot be undone. Some records are kept where needed; see the "}<a href="/privacy-policy">{"Privacy Policy"}</a>{"."}</p><a className="button-main" href="/">{"Back to home"} <span aria-hidden="true">↗</span></a></>
                  : step === 'phone' ? <form onSubmit={(event) => void sendCode(event)} noValidate>
                    <h3>{"Verify your mobile number"}</h3>
                    <p>{"Enter the number linked to your LUVZY account. We will send a 6-digit code by SMS."}</p>
                    <label className="field"><span className="field-label">{"Mobile number linked to LUVZY *"}</span><input type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={25} required value={phone} onChange={event => setPhone(event.target.value)} placeholder={"10-digit mobile number"}/><span className="field-hint">{"Indian mobile numbers only (+91)."}</span></label>
                    <div className="submit-row"><button className="button-main" type="submit" disabled={sending}>{sending ? "Sending code…" : "Send code"} <span aria-hidden="true">↗</span></button><span className="sub-note">{"Nothing is closed until you confirm the code."}</span></div>
                    {feedback && <div className={`feedback ${feedback.type}`} role="alert">{feedback.message}</div>}
                  </form>
                  : <form onSubmit={(event) => void confirmRecovery(event)} noValidate>
                    <h3>{"Confirm account deletion"}</h3>
                    <p>{"Enter the code to close the account linked to this number."}</p>
                    <label className="field"><span className="field-label">{"6-digit code *"}</span><input type="text" name="otp" autoComplete="one-time-code" inputMode="numeric" maxLength={6} required value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))} placeholder="123456"/><span className="field-hint">{"Never share this code with anyone, including LUVZY support."}</span></label>
                    <label className="field"><span className="field-label">{"Type DELETE to confirm *"}</span><input type="text" name="recovery-confirmation" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10} required value={recoveryConfirmation} onChange={event => setRecoveryConfirmation(event.target.value)} placeholder="DELETE"/><span className="field-hint">{"Capital letters, exactly as shown."}</span></label>
                    <label className="field"><span className="field-label">{"Reason (optional)"}</span><textarea name="recovery-reason" maxLength={500} value={recoveryReason} onChange={event => setRecoveryReason(event.target.value)} placeholder={"e.g. I no longer use LUVZY."}/><span className="field-hint">{"Do not include passwords, OTPs or sensitive chat content."}</span></label>
                    <label className="checkbox-row"><input type="checkbox" required checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /><span><TextWithLinks k="settings.delete_account.ack_label" params={{ privacy: <a href="/privacy-policy">{"Privacy Policy"}</a>, terms: <a href="/terms">{"Terms of Service"}</a> }} /></span></label>
                    <div className="submit-row"><button className="button-main" type="submit" disabled={submitting}>{submitting ? "Closing account…" : "Delete my account"} <span aria-hidden="true">↗</span></button><span className="sub-note">{"Takes effect immediately."}</span></div>
                    <div className="submit-row"><button className="link" type="button" onClick={() => void sendCode()} disabled={sending}>{sending ? "Sending code…" : "Resend code"}</button><button className="link" type="button" onClick={changeNumber}>{"Change number"}</button></div>
                    {feedback && <div className={`feedback ${feedback.type}`} role="alert">{feedback.message}</div>}
                  </form>}
              </div>
            </div>
          </div>
          <aside className="form-sidebar"><div className="side-card notice"><div className="notice-icon">!</div><h3>{"Before you continue"}</h3><p>{"Deletion can affect your access to LUVZY, your profile, chats, connections, stories, and available services."}</p><p>{"You can’t delete your account during a call or while a withdrawal request is pending. Unused coins and unpaid earnings are forfeited."}</p></div><div className="side-card"><h3>{"Need another option?"}</h3><p>{"Lost access to your mobile number? Visit Help & FAQ or contact support. Do not include passwords or OTPs."}</p><p><a href="/help">{`${"Visit Help & FAQ"} ↗`}</a></p><p>{"We will never ask for your login password or OTP through email or chat."}</p></div></aside>
        </section>
        <section className="data-section" id="your-data"><span className="section-kicker">{"ABOUT YOUR INFORMATION"}</span><h2 className="section-title">{"What happens to your data?"}</h2><p className="section-lead">{"Deleting an account is different from signing out or temporarily hiding your profile. Here is what happens when you delete yours, in the app (Profile, then Delete account) or on this page."}</p><div className="data-grid"><article className="data-card"><div className="data-icon">♙</div><h3>{"Account and profile"}</h3><p>{"Erased right away: your name, photos, bio and other profile details. You can no longer sign in and your profile disappears from LUVZY."}</p></article><article className="data-card"><div className="data-icon">♡</div><h3>{"Chats, calls and stories"}</h3><p>{"Erased right away: your message text, stories and their media. Others see “Message removed” from a “Deleted member”. Copies they saved outside LUVZY cannot be recalled."}</p></article><article className="data-card"><div className="data-icon">♧</div><h3>{"Payments and records"}</h3><p>{"Kept: financial and accounting records with personal details minimised, and consent records. If you were suspended for violations, safety records are kept for a limited period set out in our Privacy Policy. Unused coins and unpaid earnings are forfeited."}</p></article></div><p className="data-caveat">{"Records that must be kept are held for a limited period set out in our Privacy Policy."}</p></section>
        <section className="faq-section" id="faq"><div className="faq-grid"><div className="faq-intro"><span className="section-kicker">{"GOOD TO KNOW"}</span><h2 className="section-title">{"A few more answers."}</h2><p>{"We want you to make an informed decision. For any question not covered here, our Help Centre is the right starting point."}</p><a href="/help">{`${"Explore Help & FAQ"} ↗`}</a></div><div className="faq-list">{faqItems.map((faq, index) => <details className="faq-item" key={index}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div></div></section>
        <section className="help-cta"><div><span className="section-kicker">{"A PLACE TO START"}</span><h2>{"Have a question before you go?"}</h2><p>{"Visit Help & FAQ for general information about your account, data, and balances."}</p></div><a className="help-button" href="/help">{`${"Visit Help & FAQ"} ↗`}</a></section>
      </div></main>
    </div>
  );
}
