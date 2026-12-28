import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TextWithLinks, englishLocale, englishText } from '../text';
import { LegalDocumentNotices } from './LegalDocumentParts';
import { MaybeSkeleton } from './SkeletonScope';
import { SKELETON_LEGAL_SECTIONS } from './skeletonData';
import { useLegalDocument, type TermsDocument } from './useLegalDocument';
import './terms-of-service.css';

export default function TermsOfServicePage() {
  const t = englishText;
  const doc = useLegalDocument<TermsDocument>('terms-of-service');
  const content = doc.data;
  // While the document loads, the same cards render placeholder sections inside a skeleton scope.
  const loadingDoc = doc.status === 'loading';
  const realSections = content?.sections;
  const sections = realSections ?? (loadingDoc ? SKELETON_LEGAL_SECTIONS as NonNullable<typeof realSections> : undefined);
  const { locale, direction } = englishLocale();
  const [selectedId, setActiveId] = useState('');
  const activeId = selectedId || sections?.[0]?.id || '';

  useEffect(() => {
    if (!sections || typeof IntersectionObserver === 'undefined') return;
    const cards = [...document.querySelectorAll<HTMLElement>('.luvzy-terms .terms-card[id]')];
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActiveId(entry.target.id);
      }
    }, { rootMargin: '-18% 0px -70% 0px' });
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [sections]);

  return <div className="luvzy-terms">
    <a className="terms-skip-link" href="#terms-main">{"Skip to terms"}</a>
    <div className="terms-draft-bar">{content?.lastUpdated && <><strong>{t('help.legal_page.updated', { date: content.lastUpdated })}</strong> </>}{"The Host Terms and Referral Policy set out hosting, earnings, withdrawal and referral rules."}</div>

    <main id="terms-main">
      <div className="terms-container">
        <section className="terms-hero" id="top" aria-labelledby="terms-title">
          <div className="terms-hero-copy">
            <div className="terms-eyebrow"><span aria-hidden="true">✦</span> {"The rules behind respectful conversations"}</div>
            <h1 id="terms-title"><TextWithLinks k="help.legal_page.terms_title" params={{ br: <br />, accent: <span>{"Connections always."}</span> }} /></h1>
            <p className="terms-lead"><TextWithLinks k="help.legal_page.terms_lead" params={{ br: <br className="terms-mobile-break" /> }} /></p>
            <div className="terms-meta"><span>{"Terms of service"}</span><i aria-hidden="true" /><MaybeSkeleton skeleton={!content} label=""><span>{t('help.legal_page.updated', { date: content?.lastUpdated ?? '1 January 2026' })}</span></MaybeSkeleton><i aria-hidden="true" /><span>{"Adults 18+ only"}</span></div>
          </div>
          <div className="terms-hero-mark" aria-hidden="true">
            <svg viewBox="0 0 80 80" fill="none"><path d="M24 12h23l13 13v39H24V12Z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><path d="M47 13v14h13M32 39h20M32 48h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /><circle cx="54" cy="56" r="11" fill="#9143d8" stroke="#d9a0ff" strokeWidth="2" /><path d="m49 56 3.5 3.5 6.5-7" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
        </section>

        <section className="terms-principles" aria-label={"LUVZY principles"}>
          <article className="terms-principle"><span aria-hidden="true">♡</span><div><h2>{"Be kind & genuine"}</h2><p>{"Respect boundaries, consent, and the privacy of people you talk to."}</p></div></article>
          <article className="terms-principle"><span aria-hidden="true">✧</span><div><h2>{"Know what costs"}</h2><p>{"Understand coins, call charges, purchases, and any earnings rules."}</p></div></article>
          <article className="terms-principle"><span aria-hidden="true">♧</span><div><h2>{"Stay in control"}</h2><p>{"Learn your choices for reports, blocking, account settings and deletion."}</p></div></article>
        </section>

        <LegalDocumentNotices doc={doc} />

        <div className="terms-layout">
          <aside className="terms-toc" aria-label={"On this page"}>
            <p>{"On this page"}</p>
            <nav aria-label={"Terms sections"} {...doc.attrs}>
              <MaybeSkeleton skeleton={loadingDoc && !realSections} label="">{sections?.map((section) => <a key={section.id} href={`#${section.id}`} className={activeId === section.id ? 'active' : undefined} aria-current={activeId === section.id ? 'location' : undefined}>{section.title}</a>)}</MaybeSkeleton>
              <a href="#questions" lang={locale} dir={direction}>{"Questions about these terms?"}</a>
            </nav>
          </aside>

          <div className="terms-content" aria-busy={doc.status === 'loading'} {...doc.attrs}>
            <MaybeSkeleton skeleton={loadingDoc && !realSections}>{sections?.map((section, index) => <section className="terms-card" id={section.id} key={section.id} aria-labelledby={`terms-${section.id}`}>
              <span className="terms-section-label">{t('help.legal_page.section_label', { number: String(index + 1).padStart(2, '0') })}</span>
              <h2 id={`terms-${section.id}`}>{section.title}</h2>
              {section.paragraphs?.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
              {section.bullets && <ul className="terms-bullets">{section.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{bullet}</li>)}</ul>}
              {section.table && <div className="terms-table-wrap" role="region" aria-label={t('help.legal_page.table_aria', { title: section.title })} tabIndex={0}>
                <table>
                  <thead><tr>{section.table.headers.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
                  <tbody>{section.table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>}
              {section.subsections?.map((subsection) => <section className="terms-subsection" id={subsection.id} key={subsection.id} aria-labelledby={`terms-${subsection.id}`}>
                <h3 id={`terms-${subsection.id}`}>{subsection.title}</h3>
                {subsection.paragraphs?.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
                {subsection.bullets && <ul className="terms-bullets">{subsection.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{bullet}</li>)}</ul>}
                {subsection.table && <div className="terms-table-wrap" role="region" aria-label={t('help.legal_page.table_aria', { title: subsection.title })} tabIndex={0}>
                  <table>
                    <thead><tr>{subsection.table.headers.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
                    <tbody>{subsection.table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
                  </table>
                </div>}
              </section>)}
              {section.note && <aside className="terms-note"><span aria-hidden="true">✦</span>{section.note}</aside>}
            </section>)}</MaybeSkeleton>

            <section className="terms-questions" id="questions" lang={locale} dir={direction} aria-labelledby="terms-questions-title">
              <div><p className="terms-section-label">{"Need a hand?"}</p><h2 id="terms-questions-title">{"Questions about these terms?"}</h2><p>{"Find answers and support options in our Help Center."}</p></div>
              <Link to="/help">{"View help"} <span aria-hidden="true">↗</span></Link>
            </section>
          </div>
        </div>
      </div>
    </main>

  </div>;
}
