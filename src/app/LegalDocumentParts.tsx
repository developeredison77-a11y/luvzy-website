import type { LegalDocumentState } from './useLegalDocument';
import './legal-document.css';

/** Notices above a legal or FAQ document when loading or refresh fails. */
export function LegalDocumentNotices({ doc }: { doc: Pick<LegalDocumentState<unknown>, 'status' | 'refreshFailed' | 'retry'> }) {
  const failed = doc.status === 'error' || doc.refreshFailed;
  if (!failed) return null;
  return <div className="legal-doc-notices">
    {failed && <div className="legal-doc-notice legal-doc-error" role="alert">
      <p>{doc.status === 'error' ? "We couldn't load this page. Check your connection and try again." : "We couldn't check for the latest version, so this is the copy last saved on this device."}</p>
      <button type="button" onClick={doc.retry}>{"Retry"}</button>
    </div>}
  </div>;
}
