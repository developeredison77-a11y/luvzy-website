/**
 * Viewport entrance animation for list items and cards.
 *
 * Usage: `<article ref={reveal}>`. The element gets `data-reveal="pending"` (hidden, nudged down) and, the first time
 * it scrolls into view, `data-reveal="shown"` (one-shot CSS animation, see overrides.css). It is then unobserved and
 * never hidden again. A data attribute is used on purpose: React never manages it, so re-renders that change the
 * element's className or style cannot reset a revealed item. Only opacity/transform animate, so nothing shifts layout.
 *
 * Without IntersectionObserver (jsdom, old browsers) or with prefers-reduced-motion the element is left untouched.
 * This only observes the item itself: it never touches pagination sentinels, requests or state.
 */
const MAX_STAGGER = 5;

let observer: IntersectionObserver | null = null;
let observerCtor: unknown = null;

function reducedMotion(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function getObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof window.IntersectionObserver !== 'function') return null;
  // Re-create if the constructor was swapped (tests stub it).
  if (!observer || observerCtor !== window.IntersectionObserver) {
    observerCtor = window.IntersectionObserver;
    observer = new window.IntersectionObserver((entries, self) => {
      let index = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const element = entry.target as HTMLElement;
        element.style.setProperty('--reveal-index', String(Math.min(index, MAX_STAGGER)));
        element.setAttribute('data-reveal', 'shown');
        self.unobserve(element);
        index += 1;
      }
    }, { threshold: 0.1, rootMargin: '0px 0px 6% 0px' });
  }
  return observer;
}

/** Ref callback. Stable identity, so React only calls it on mount and unmount. */
export function reveal(element: HTMLElement | null): (() => void) | void {
  if (!element) return;
  if (element.getAttribute('data-reveal') === 'shown') return;
  // Skeleton placeholders (SkeletonScope) are always visible: they never wait for the scroll animation.
  if (element.closest('.sk-scope')) return;
  const io = reducedMotion() ? null : getObserver();
  if (!io) return;
  element.setAttribute('data-reveal', 'pending');
  io.observe(element);
  return () => io.unobserve(element);
}

/** Test helper: drop the shared observer. */
export function resetRevealObserver() {
  observer?.disconnect();
  observer = null;
  observerCtor = null;
}
