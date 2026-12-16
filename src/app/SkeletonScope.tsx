import { useLayoutEffect, useRef } from 'react';

/**
 * Loading state that IS the page: the real components rendered with placeholder data inside this scope.
 *
 * The scope is inert (no focus, clicks or screen-reader noise), announces a single "Loading" status, and the CSS in
 * overrides.css (`.sk-scope`) paints every piece of text, image, icon, button and field as a shimmering bone. Text is
 * wrapped in `<sk-t>` elements so each bone is exactly as wide as its text, which keeps wrapping and heights identical
 * to the loaded page. Placeholder data must be static (no timers, no fetches) because the DOM is decorated once.
 */
export function SkeletonScope({ label = 'Loading…', tag = 'div', children }: { label?: string; tag?: 'div' | 'span'; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const Tag = tag as 'div';
  useLayoutEffect(() => { if (root.current) boneText(root.current); });
  return <>
    {label && <span className="sr-only" role="status">{label}</span>}
    <Tag ref={root as React.RefObject<HTMLDivElement>} className="sk-scope" aria-hidden="true" aria-busy="true" inert>{children}</Tag>
  </>;
}

/** Status chips, badges and pills that are painted by their own CSS: the whole chip becomes one bone. */
const BONE_SELECTOR = ['.avatar-top', '.nc-member-profile-status i', '.chip', '.nc-call-activity-status', '.earnings-bar', '.nc-dashboard-online', '.nc-connect-count', '.nc-interested-count', '.nc-interest-online', '.nc-interest-like'].join(',');

/** Renders its children as they are, or inside a skeleton scope while `skeleton` is true. */
export function MaybeSkeleton({ skeleton, label, children }: { skeleton: boolean; label?: string; children: React.ReactNode }) {
  return skeleton ? <SkeletonScope label={label}>{children}</SkeletonScope> : <>{children}</>;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'SVG', 'TEXTAREA', 'SELECT', 'OPTION', 'TITLE']);

function boneText(container: HTMLElement) {
  container.querySelectorAll(BONE_SELECTOR).forEach((element) => element.classList.add('sk-bone'));
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName.toUpperCase()) || parent.classList.contains('sk-t')) return NodeFilter.FILTER_REJECT;
      return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  for (const text of nodes) {
    // A custom tag, not a <span>: the page's own `x span` CSS rules must not restyle the wrapper.
    const span = document.createElement('sk-t');
    span.className = 'sk-t';
    text.replaceWith(span);
    span.appendChild(text);
  }
}
