import { SkeletonScope } from './SkeletonScope';
import { useRestoringSession } from './sessionHint';

/** A neutral page-shaped skeleton (title, paragraphs, a card) for a page whose own layout is not known yet. */
export function PageLoadingFallback() {
  return <SkeletonScope label="Loading…"><section className="page lazy-page-loading">
    <h1>{"Loading this page"}</h1>
    <p>{"The page you opened is on its way. It will appear here in a moment."}</p>
    <div className="lazy-page-card"><h2>{"A section of the page"}</h2><p>{"A few lines of text that explain what this section is about and what you can do here."}</p><p>{"Another short line of supporting text for the section."}</p></div>
  </section></SkeletonScope>;
}

/** Shown while the session is being checked, before any protected page may render. A returning member sees the page-shaped skeleton. */
export function SessionChecking() {
  return useRestoringSession()
    ? <PageLoadingFallback />
    : <p className="nc-auth-notice" role="status">{"Checking your session…"}</p>;
}
