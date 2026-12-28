import { useEffect, useRef, useState } from 'react';
import { englishText } from '../text';
import { MaybeSkeleton } from './SkeletonScope';
import { SKELETON_GUIDELINE_SECTIONS } from './skeletonData';
import type { GuidelinesDocument, LegalDocumentState } from './useLegalDocument';

/** Contents list and policy cards of a document with the guidelines shape; `children` follow the cards. */
export function GuidelinesLayout({ doc, tocLabel, tocHeading, navLabel, showCount = false, children }: {
  doc: LegalDocumentState<GuidelinesDocument>; tocLabel: string; tocHeading: string; navLabel: string; showCount?: boolean; children?: React.ReactNode;
}) {
  const t = englishText;
  const content = doc.data;
  // While the document loads, the same cards render placeholder sections inside a skeleton scope.
  const loadingDoc = doc.status === 'loading';
  const sections = content?.sections ?? (loadingDoc ? SKELETON_GUIDELINE_SECTIONS as GuidelinesDocument['sections'] : undefined);
  const [selectedId, setActiveId] = useState('');
  const activeId = selectedId || content?.sections[0]?.id || '';
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !content || typeof IntersectionObserver === 'undefined') return;
    const sections = root.querySelectorAll('.policy-card[id]');
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActiveId(entry.target.id);
      }
    }, { rootMargin: '-18% 0px -72% 0px' });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [content]);

  return <div className="policy-layout" ref={rootRef}>
    <aside className="toc" aria-label={tocLabel}>
      <h2>{tocHeading}</h2>
      {showCount && content && <p className="section-count">{t('help.legal_page.guidelines_standards_count', { count: content.sections.length })}</p>}
      <nav className="toc-links" aria-label={navLabel} {...doc.attrs}>
        <MaybeSkeleton skeleton={loadingDoc && !content} label="">{sections?.map(s => <a key={s.id} href={`#${s.id}`} className={activeId===s.id?'active':undefined} aria-current={activeId===s.id?'location':undefined}>{s.title}</a>)}</MaybeSkeleton>
      </nav>
    </aside>
    <div className="policy-content" aria-busy={doc.status === 'loading'} {...doc.attrs}>
      <MaybeSkeleton skeleton={loadingDoc && !content}>{sections?.map((s,i) => <section key={s.id} className="policy-card" id={s.id} aria-labelledby={`heading-${s.id}`}>
        <span className="section-label">{t('help.legal_page.section_label', { number: String(i+1).padStart(2,'0') })} <span className="section-tag">{s.tag}</span></span>
        <h2 id={`heading-${s.id}`}>{s.title}</h2>
        <p>{s.intro}</p>
        <ul>{s.bullets?.map((item,j) => <li key={j}>{item}</li>)}</ul>
        {s.callout && <aside className={`policy-note ${s.id==='child-safety'?'danger-note':''}`}><strong>{"Note:"}</strong> {s.callout}</aside>}
      </section>)}</MaybeSkeleton>
      {children}
    </div>
  </div>;
}
