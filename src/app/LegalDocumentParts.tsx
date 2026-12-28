import type { LegalDocumentState } from './useLegalDocument';
import './legal-document.css';

/**
 * Notices above a legal or FAQ document: loading or refresh failures, and a draft document (one whose owner details
 * still read "To be provided by LUVZY before launch"), so nothing unfinished is presented as final.
 */
export function LegalDocumentNotices({ doc, draft = false }: { doc: Pick<LegalDocumentState<unknown>, 'status' | 'refreshFailed' | 'retry'>; draft?: boolean }) {
  const failed = doc.status === 'error' || doc.refreshFailed;
  if (!failed && !draft) return null;
  return <div className="legal-doc-notices">
    {draft && <div className="legal-doc-notice legal-doc-draft" role="note">
      <p>{"Draft: this document is still being finalised. Details marked “To be provided by LUVZY before launch” are not available yet."}</p>
    </div>}
    {failed && <div className="legal-doc-notice legal-doc-error" role="alert">
      <p>{doc.status === 'error' ? "We couldn't load this page. Check your connection and try again." : "We couldn't check for the latest version, so this is the copy last saved on this device."}</p>
      <button type="button" onClick={doc.retry}>{"Retry"}</button>
    </div>}
  </div>;
}
