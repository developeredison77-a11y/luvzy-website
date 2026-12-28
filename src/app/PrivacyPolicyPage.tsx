import { useEffect, useState } from 'react';
import { TextWithLinks, englishLocale, englishText } from '../text';
import { LegalDocumentNotices } from './LegalDocumentParts';
import { MaybeSkeleton } from './SkeletonScope';
import { SKELETON_LEGAL_SECTIONS } from './skeletonData';
import { useLegalDocument, type PrivacyDocument } from './useLegalDocument';
import './privacy-policy.css';

export default function PrivacyPolicyPage() {
  const t = englishText;
  const doc = useLegalDocument<PrivacyDocument>('privacy-policy');
  const content = doc.data;
  // While the document loads, the same cards render placeholder sections inside a skeleton scope.
  const loadingDoc = doc.status === 'loading';
  const policySections = content?.sections;
  const shownSections = policySections ?? (loadingDoc ? SKELETON_LEGAL_SECTIONS as NonNullable<typeof policySections> : undefined);
  const { locale, direction } = englishLocale();
  const [selectedId, setActiveId] = useState('');
  const activeId = selectedId || policySections?.[0]?.id || '';

  useEffect(() => {
    if (!policySections || typeof IntersectionObserver === 'undefined') return;
    const cards = [...document.querySelectorAll<HTMLElement>('.luvzy-policy .policy-card[id]')];
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActiveId(entry.target.id);
      }
    }, { rootMargin: '-18% 0px -70% 0px' });
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [policySections]);

  return <div className="luvzy-policy">
    <div className="draft-bar">{content?.meta.lastUpdated && <><strong>{t('help.legal_page.privacy_last_updated', { date: content.meta.lastUpdated })}</strong> </>}{"Retention periods, account closing and the service providers we use are described in this policy."}</div>

    <main id="main">
    <div id="top" className="hero">
      <div className="container hero-inner">
        <div>
          <span className="eyebrow"><span className="star">✦</span> {"YOUR SPACE. YOUR PRIVACY."}</span>
          <h1><TextWithLinks k="help.legal_page.privacy_title" params={{ br: <br />, accent: <span className="gradient">{"Always personal."}</span> }} /></h1>
          <p className="lead">{"Your connections matter. So does your information. Here’s how LUVZY handles the details you share, the conversations you have, and the choices you make."}</p>
          <div className="hero-meta">
            <span>{"Privacy policy"}</span><span className="meta-dot" aria-hidden="true" />
            <MaybeSkeleton skeleton={!content} label=""><span>{t('help.legal_page.privacy_last_updated', { date: content?.meta.lastUpdated ?? '1 January 2026' })}</span></MaybeSkeleton><span className="meta-dot" aria-hidden="true" />
            <span>{"18+ only"}</span>
          </div>
        </div>
        <div className="hero-mark" aria-hidden="true">
          <svg viewBox="0 0 120 120" fill="none">
            <path d="M60 7 97 22v31c0 25-14 43-37 57C37 96 23 78 23 53V22L60 7Z" stroke="#D998FA" strokeWidth="3.5" />
            <path d="M60 80S38 66 38 49c0-15 17-19 22-7 7-12 23-8 23 7 0 17-23 31-23 31Z" fill="url(#privacy-gradient)" />
            <defs><linearGradient id="privacy-gradient" x1="34" y1="44" x2="88" y2="87"><stop stopColor="#AE75FF" /><stop offset="1" stopColor="#F077C9" /></linearGradient></defs>
          </svg>
        </div>
      </div>
    </div>

    <div className="container">
      <LegalDocumentNotices doc={doc} draft={content?.meta.draft === true} />
      <section className="glance" aria-label={"Privacy principles"}>
        <article className="glance-card"><div className="glance-icon" aria-hidden="true">♧</div><h3>{"Know what you share"}</h3><p>{"Understand profile visibility and the information different features use."}</p></article>
        <article className="glance-card"><div className="glance-icon" aria-hidden="true">♡</div><h3>{"Connect with confidence"}</h3><p>{"See how chats, stories, video introductions and safety reports are handled."}</p></article>
        <article className="glance-card"><div className="glance-icon" aria-hidden="true">⚙</div><h3>{"Make your own choices"}</h3><p>{"Learn about permissions, data requests, account deletion and privacy controls."}</p></article>
      </section>

      <div className="policy-layout">
        <aside className="toc" aria-label={"Privacy policy contents"}>
          <h2>{"ON THIS PAGE"}</h2>
          <nav className="toc-links" aria-label={"Policy sections"} {...doc.attrs}>
            <MaybeSkeleton skeleton={loadingDoc && !policySections} label="">{shownSections?.map((section) => <a href={`#${section.id}`} key={section.id} className={activeId === section.id ? 'active' : undefined} aria-current={activeId === section.id ? 'location' : undefined}>{section.title}</a>)}</MaybeSkeleton>
          </nav>
        </aside>

        <div className="policy-content" aria-busy={doc.status === 'loading'} {...doc.attrs}>
          <MaybeSkeleton skeleton={loadingDoc && !policySections}>{shownSections?.map((section, index) => <section key={section.id} className="policy-card" id={section.id} aria-labelledby={`policy-title-${section.id}`}>
            <span className="section-label">{t('help.legal_page.section_label', { number: String(index + 1).padStart(2, '0') })}</span>
            <h2 id={`policy-title-${section.id}`}>{section.title}</h2>
            {section.paragraphs?.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
            {section.bullets && section.bullets.length > 0 && <ul>{section.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{bullet}</li>)}</ul>}
            {section.table && <div className="table-wrap" role="region" aria-label={t('help.legal_page.table_aria', { title: section.title })} tabIndex={0}>
              <table className="data-table">
                <thead><tr>{section.table.headers.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
                <tbody>{section.table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>}
            {section.note && <aside className="policy-note"><strong>{"Important:"}</strong> {section.note}</aside>}
            {section.reviewNote && <aside className="policy-note policy-review-note"><strong>{"Last updated:"}</strong> {section.reviewNote}</aside>}
          </section>)}</MaybeSkeleton>

          <section className="contact-panel" id="privacy-contact-panel" lang={locale} dir={direction}>
            <div><h2>{"Need help with your privacy?"}</h2><p>{"Get in touch with the LUVZY privacy contact listed in the Privacy Policy."}</p></div>
            <a className="primary-cta contact-cta" href="#contact">{`${"View contact details"} ↗`}</a>
          </section>
        </div>
      </div>
    </div>

    </main>
  </div>;
}
