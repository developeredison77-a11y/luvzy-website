import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { TextWithLinks } from '../text';
import { ApiRequestError, SESSION_ENDED_EVENT, customerApi, setAccountClosing, takeHeldSessionEnd } from '../services/customerApi';
import { SkeletonScope } from './SkeletonScope';
import { useDemoStore } from '../stores/demoStore';
import { useWalletStore } from '../stores/walletStore';
import './delete-account.css';

/**
 * Standalone public account-deletion page.
 * Signed-in members close their account through POST /account/deletion; the recovery form for members who can't
 * sign in has no backend yet, so it only validates and never sends or stores anything.
 */
type Feedback = { type: 'error' | 'info'; message: string };

export default function DeleteAccountPage() {
  const signedIn = useDemoStore((state) => state.signedIn);
  const authStatus = useDemoStore((state) => state.authStatus);
  const uid = useId().replaceAll(':', '');
  const [method, setMethod] = useState<'signed' | 'recovery'>('signed');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [details, setDetails] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeFeedback, setCloseFeedback] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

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
      await customerApi.deleteAccount(confirmation, reason);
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

  function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const normalizedPhone = phone.replace(/[\s().-]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setFeedback({ type: 'error', message: "Enter the phone number linked to your LUVZY account, including its country code." });
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFeedback({ type: 'error', message: "Please enter a valid contact email address or leave the optional field blank." });
      return;
    }
    if (!acknowledged) {
      setFeedback({ type: 'error', message: "Please confirm that you understand the deletion request before continuing." });
      return;
    }
    setPhone('');
    setEmail('');
    setDetails('');
    setAcknowledged(false);
    setFeedback({ type: 'info', message: "Recovery requests can’t be submitted online yet. Nothing was sent or stored. Visit Help & FAQ for general account information." });
  }

  const faqItems = [
    { q: "Is deleting my account the same as deactivating it?", a: "No. Hiding a profile is temporary, while closing your account here stops you from signing in and removes your profile from other members’ view. Some records are kept where needed for legal, safety, payment or dispute purposes; see the Privacy Policy for details." },
    { q: "Can I delete my account if I can't sign in?", a: "This page is public, but deletion requests can only be submitted while you are signed in, which is how your ownership is verified. Requests for accounts you can't sign in to can't be submitted online yet." },
    { q: "Will my unused coins or pending withdrawals be refunded?", a: "You can’t close your account while a withdrawal request is pending or in progress. Unused coins are not refunded automatically. Please review the Terms of Service and your balances before requesting deletion." },
    { q: "What about messages I sent to other people?", a: "LUVZY must handle data within its systems according to its deletion and retention policies. Content already received, saved or copied by another person may not be fully retractable." },
    { q: "Can I get my account back after it's deleted?", a: "A closed account can’t be reopened from the website. If you change your mind, contact support; an administrator may be able to restore it." },
  ];


  return (
    <div className="luvzy-delete">
      <div className="review-bar"><strong>{"Account deletion needs you to be signed in."}</strong> {"Requests for accounts you can’t sign in to can’t be submitted online yet."}</div>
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
          <div className="strip-item"><div className="strip-icon">♢</div><div><h3>{"Identity protected"}</h3><p>{"Requests come from your signed-in session, so ownership is already verified."}</p></div></div>
          <div className="strip-item"><div className="strip-icon">✧</div><div><h3>{"Know what to expect"}</h3><p>{"Review possible effects on conversations, coins and records."}</p></div></div>
        </section>
        <section className="steps-section" id="how-it-works"><span className="section-kicker">{"A SIMPLE, TRANSPARENT PROCESS"}</span><h2 className="section-title">{"How account deletion works"}</h2><p className="section-lead">{"The steps below describe what happens when you close your account."}</p>
          <div className="steps"><article className="step"><span className="step-index">01</span><h3>{"Review your options"}</h3><p>{"Sign in, then confirm the request below by typing DELETE."}</p></article><article className="step"><span className="step-index">02</span><h3>{"Verify it's you"}</h3><p>{"Your signed-in session confirms it’s you. Never share your OTP with support."}</p></article><article className="step"><span className="step-index">03</span><h3>{"Process deletion"}</h3><p>{"Your account is closed and you are signed out everywhere. Some records are kept where needed for legal, safety, payment or dispute purposes."}</p></article></div>
        </section>
        <section className="form-section" id="request-form" aria-label={"Account deletion request"}>
          <div className="form-shell"><div className="form-head"><span className="section-kicker">{"ACCOUNT DELETION"}</span><h2>{"Request account deletion"}</h2><p>{"Choose how to make your request. Closing your account takes effect immediately. We will never need your password, OTP or payment information."}</p></div>
            <div className="form-body">
              <div className="choice-tabs" role="tablist" aria-label={"Choose how to request deletion"}>
                <button type="button" className="choice-tab" id={`${uid}-tab-signed`} role="tab" aria-selected={method === 'signed'} aria-controls={`${uid}-panel-signed`} tabIndex={method === 'signed' ? 0 : -1} onClick={() => chooseMethod('signed')} onKeyDown={navigateTabs}>{"I can sign in"}</button>
                <button type="button" className="choice-tab" id={`${uid}-tab-recovery`} role="tab" aria-selected={method === 'recovery'} aria-controls={`${uid}-panel-recovery`} tabIndex={method === 'recovery' ? 0 : -1} onClick={() => chooseMethod('recovery')} onKeyDown={navigateTabs}>{"I can't sign in"}</button>
              </div>
              <div className="panel signin-panel" role="tabpanel" id={`${uid}-panel-signed`} aria-labelledby={`${uid}-tab-signed`} hidden={method !== 'signed'}>
                {closed ? <><h3>{"Your account has been closed"}</h3><p>{"You have been signed out and can no longer sign in with this account. If this was a mistake, contact support from Help & FAQ."}</p><a className="button-main" href="/">{"Back to home"} <span aria-hidden="true">↗</span></a></>
                  : authStatus === 'checking' ? <SkeletonScope label="Loading…"><h3>{"Close your account"}</h3><p>{"This signs you out everywhere and stops you from signing in. You can’t close your account during a call or while a withdrawal is pending."}</p><label className="field"><span className="field-label">{"Type DELETE to confirm *"}</span><input type="text" readOnly /></label><button type="button" className="btn primary">{"Close my account"}</button></SkeletonScope>
                    : signedIn ? <form onSubmit={(event) => void closeAccount(event)} noValidate>
                      <h3>{"Close your account"}</h3>
                      <p>{"This signs you out everywhere and stops you from signing in. You can’t close your account during a call or while a withdrawal is pending."}</p>
                      <label className="field"><span className="field-label">{"Type DELETE to confirm *"}</span><input type="text" name="confirmation" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10} required value={confirmation} onChange={event => setConfirmation(event.target.value)} placeholder="DELETE"/><span className="field-hint">{"Capital letters, exactly as shown."}</span></label>
                      <label className="field"><span className="field-label">{"Reason (optional)"}</span><textarea name="reason" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder={"e.g. I no longer use LUVZY."}/><span className="field-hint">{"Do not include passwords, OTPs or sensitive chat content."}</span></label>
                      <label className="checkbox-row"><input type="checkbox" required checked={understood} onChange={event => setUnderstood(event.target.checked)} /><span><TextWithLinks k="settings.delete_account.understood_label" params={{ privacy: <a href="/privacy-policy">{"Privacy Policy"}</a>, terms: <a href="/terms">{"Terms of Service"}</a> }} /></span></label>
                      <div className="submit-row"><button className="button-main" type="submit" disabled={closing}>{closing ? "Closing account…" : "Delete my account"} <span aria-hidden="true">↗</span></button><span className="sub-note">{"Takes effect immediately."}</span></div>
                      {closeFeedback && <div className="feedback error" role="alert">{closeFeedback}</div>}
                    </form>
                      : <><h3>{"Sign in to continue"}</h3><p>{"Account deletion is available from your signed-in account. Sign in first, then return to this page to close your account."}</p><a className="button-main" href="/login">{"Sign in"} <span aria-hidden="true">↗</span></a><div className="text-help"><span aria-hidden="true">ⓘ</span><span>{"Signing in confirms that the account is yours."}</span></div></>}
              </div>
              <div className="panel" role="tabpanel" id={`${uid}-panel-recovery`} aria-labelledby={`${uid}-tab-recovery`} hidden={method !== 'recovery'}>
                <form onSubmit={submitRequest} noValidate>
                  <label className="field"><span className="field-label">{"Mobile number linked to LUVZY *"}</span><input type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={25} required value={phone} onChange={event => setPhone(event.target.value)} placeholder={"e.g. +91 98765 43210"}/><span className="field-hint">{"Use your country code. If you no longer have access to this number, explain that below."}</span></label>
                  <label className="field"><span className="field-label">{"Contact email (optional)"}</span><input type="email" name="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com"/><span className="field-hint">{"Only for request updates or a verified recovery process."}</span></label>
                  <label className="field"><span className="field-label">{"Additional details (optional)"}</span><textarea name="details" maxLength={500} value={details} onChange={event => setDetails(event.target.value)} placeholder={"e.g. I no longer have access to my registered phone number."}/><span className="field-hint">{"Do not include passwords, OTPs, identity documents or sensitive chat content."}</span></label>
                  <label className="checkbox-row"><input type="checkbox" required checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /><span><TextWithLinks k="settings.delete_account.ack_label" params={{ privacy: <a href="/privacy-policy">{"Privacy Policy"}</a>, terms: <a href="/terms">{"Terms of Service"}</a> }} /></span></label>
                  <div className="submit-row"><button className="button-main" type="submit">{`${"Preview request"} ↗`}</button><span className="sub-note">{"Not available online yet · Nothing is submitted."}</span></div>
                  {feedback && <div className={`feedback ${feedback.type}`} role="status" aria-live="polite">{feedback.message}</div>}
                </form>
              </div>
            </div>
          </div>
          <aside className="form-sidebar"><div className="side-card notice"><div className="notice-icon">!</div><h3>{"Before you continue"}</h3><p>{"Deletion can affect your access to LUVZY, your profile, chats, connections, stories, and available services."}</p><p>{"You can’t close your account while a withdrawal request is pending. Unspent coins stay on the closed account and are not refunded automatically."}</p></div><div className="side-card"><h3>{"Need another option?"}</h3><p>{"The recovery form is not connected yet. Visit Help & FAQ for general account information; do not include passwords or OTPs."}</p><p><a href="/help">{`${"Visit Help & FAQ"} ↗`}</a></p><p>{"We will never ask for your login password or OTP through email or chat."}</p></div></aside>
        </section>
        <section className="data-section" id="your-data"><span className="section-kicker">{"ABOUT YOUR INFORMATION"}</span><h2 className="section-title">{"What happens to your data?"}</h2><p className="section-lead">{"Deleting an account is different from signing out or temporarily hiding your profile. Here is what happens when you close yours."}</p><div className="data-grid"><article className="data-card"><div className="data-icon">♙</div><h3>{"Account and profile"}</h3><p>{"Your account is closed, you can no longer sign in, and your profile stops appearing to other members. Stored profile details are retained rather than erased immediately."}</p></article><article className="data-card"><div className="data-icon">♡</div><h3>{"Chats, calls and stories"}</h3><p>{"Messages, story media and call records are kept on our systems rather than erased. Copies already held by other users may have different handling."}</p></article><article className="data-card"><div className="data-icon">♧</div><h3>{"Payments and records"}</h3><p>{"Transaction, withdrawal and report records are retained for legal, fraud-prevention and dispute purposes. Unused coins are not refunded automatically."}</p></article></div><p className="data-caveat">{"No fixed retention period is promised here. See the Privacy Policy for how records are handled."}</p></section>
        <section className="faq-section" id="faq"><div className="faq-grid"><div className="faq-intro"><span className="section-kicker">{"GOOD TO KNOW"}</span><h2 className="section-title">{"A few more answers."}</h2><p>{"We want you to make an informed decision. For any question not covered here, our Help Centre is the right starting point."}</p><a href="/help">{`${"Explore Help & FAQ"} ↗`}</a></div><div className="faq-list">{faqItems.map((faq, index) => <details className="faq-item" key={index}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div></div></section>
        <section className="help-cta"><div><span className="section-kicker">{"A PLACE TO START"}</span><h2>{"Have a question before you go?"}</h2><p>{"Visit Help & FAQ for general information about your account, data, and balances."}</p></div><a className="help-button" href="/help">{`${"Visit Help & FAQ"} ↗`}</a></section>
      </div></main>
    </div>
  );
}
