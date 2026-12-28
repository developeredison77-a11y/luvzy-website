import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ApiRequestError, MEMBER_TERMS_REQUIRED_EVENT, customerApi, type MemberTermsPayload } from '../services/customerApi';
import { useDemoStore } from '../stores/demoStore';
import { ModalPortal } from './dialog';
import { useDialogAccessibility } from './useDialogAccessibility';

const isMemberTerms = (value: unknown): value is MemberTermsPayload => {
  const terms = value as Partial<MemberTermsPayload> | null | undefined;
  return !!terms && typeof terms === 'object' && (terms.status === 'accepted' || terms.status === 'required')
    && typeof terms.terms_of_service?.current_version === 'string' && typeof terms.community_guidelines?.current_version === 'string';
};

const storeMemberTerms = (memberTerms: MemberTermsPayload) => {
  const state = useDemoStore.getState();
  if (state.signedIn) state.updateProfile({ ...state.profile, memberTerms });
};

/**
 * Asks a signed-in member to accept the current Terms of Service and Community Guidelines. Nothing is accepted without the
 * button. "Later" closes it until the next sign-in or page load, or until the server refuses an action
 * (403 `terms_acceptance_required`). `hidden`: a legal page or a call is on screen and must not be covered.
 */
export function AcceptTermsPrompt({ hidden }: { hidden: boolean }) {
  const signedIn = useDemoStore((state) => state.signedIn);
  const profileId = useDemoStore((state) => state.profile.id);
  const terms = useDemoStore((state) => state.profile.memberTerms);
  const [dismissed, setDismissed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => { setDismissed(false); setMessage(''); }, [profileId, signedIn]);
  useEffect(() => {
    const onRequired = (event: Event) => {
      setDismissed(false);
      const payload = (event as CustomEvent<unknown>).detail;
      if (isMemberTerms(payload)) storeMemberTerms(payload);
      else window.dispatchEvent(new Event('luvzy:account-check'));
    };
    window.addEventListener(MEMBER_TERMS_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(MEMBER_TERMS_REQUIRED_EVENT, onRequired);
  }, []);

  const open = signedIn && !hidden && !dismissed && terms?.status === 'required';
  const later = () => { setDismissed(true); setMessage(''); };
  useDialogAccessibility(open, later);

  const accept = async () => {
    if (!terms || submitting) return;
    setSubmitting(true);
    setMessage('');
    try {
      const result = await customerApi.acceptMemberTerms({ terms_of_service_version: terms.terms_of_service.current_version, community_guidelines_version: terms.community_guidelines.current_version });
      if (isMemberTerms(result.member_terms)) storeMemberTerms(result.member_terms);
    } catch (cause) {
      const fresh = cause instanceof ApiRequestError ? (cause.payload as { member_terms?: unknown } | undefined)?.member_terms : undefined;
      if (cause instanceof ApiRequestError && cause.code === 'terms_outdated') {
        if (isMemberTerms(fresh)) storeMemberTerms(fresh);
        else window.dispatchEvent(new Event('luvzy:account-check'));
        setMessage("These documents were just updated. Please review them again, then accept.");
      } else setMessage("We could not record your agreement. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;
  return <ModalPortal onClick={later}><section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="accept-terms-title" onClick={(event) => event.stopPropagation()}>
    <button type="button" className="modal-close" aria-label={"Close"} onClick={later}><X /></button>
    <h2 id="accept-terms-title">{"Please accept our terms"}</h2>
    <p>{"To post stories and comments, chat, call or edit your profile, please read and accept the current documents."}</p>
    <p><a className="link" href="/terms" target="_blank" rel="noopener noreferrer">{"Terms of Service"}</a> <a className="link" href="/community-guidelines" target="_blank" rel="noopener noreferrer">{"Community Guidelines"}</a></p>
    {message && <p className="form-error" role="alert">{message}</p>}
    <button type="button" className="btn primary" disabled={submitting} onClick={() => void accept()}>{submitting ? "Saving…" : "Accept"}</button>
    <button type="button" className="btn outline" disabled={submitting} onClick={later}>{"Later"}</button>
  </section></ModalPortal>;
}
