import { englishLocale, englishText } from '../text';
import { GuidelinesLayout } from './GuidelinesLayout';
import { LegalDocumentNotices } from './LegalDocumentParts';
import { MaybeSkeleton } from './SkeletonScope';
import { useLegalDocument, type GuidelinesDocument } from './useLegalDocument';
import './community-guidelines.css';

/** Public Child Safety Standards (`/child-safety-standards`); the text comes from the backend document. */
export default function ChildSafetyStandardsPage() {
  const t = englishText;
  const doc = useLegalDocument<GuidelinesDocument>('child-safety-standards');
  const content = doc.data;
  const { locale, direction } = englishLocale();

  return <div className="luvzy-guidelines">
    <main id="top">
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <span className="eyebrow"><span className="star">✦</span> {"CHILD SAFETY"}</span>
            <h1>{content?.title ?? "Child Safety Standards"}</h1>
            <p className="lead">{"LUVZY is strictly for adults aged 18 and above. These standards explain how we act against child sexual abuse and exploitation."}</p>
            <div className="hero-meta"><MaybeSkeleton skeleton={!content} label=""><span>{t('help.legal_page.updated', { date: content?.lastUpdated ?? '1 January 2026' })}</span></MaybeSkeleton><span className="meta-dot"/><span>{"Adults 18+ only"}</span></div>
          </div>
        </div>
      </section>
      <div className="container">
        <LegalDocumentNotices doc={doc} draft={(content as { draft?: boolean } | null)?.draft === true} />
        <GuidelinesLayout doc={doc} tocLabel="Child Safety Standards contents" tocHeading="ON THIS PAGE" navLabel="Standards sections">
          <section className="contact-panel" lang={locale} dir={direction}>
            <div><h2>{"Need to report something?"}</h2><p>{"Use Report in LUVZY, or contact support through the official Help Centre. In an emergency, contact your local emergency services."}</p>
              <div className="extra-actions"><a href="/help#contact-support">{`${"Get help"} ↗`}</a><a href="/community-guidelines">{"Community Guidelines"}</a></div>
            </div>
          </section>
        </GuidelinesLayout>
      </div>
    </main>
  </div>;
}
