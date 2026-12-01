import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { beforeEach, vi } from 'vitest';

configure({ asyncUtilTimeout: 5_000 });

Object.defineProperty(window, 'scrollTo', { writable: true, value: vi.fn() });

if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }),
  });
}

beforeEach(() => {
  localStorage.clear();
  // No test may reach a real API (a dev backend can answer 401 and would sign the test session out); tests stub
  // customerApi methods, or override fetch themselves, for the calls they care about.
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Network access is disabled in tests.'))));
});
