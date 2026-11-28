import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { customerApi, type LegalDocumentName, type LegalDocumentResponse } from '../services/customerApi';

/* The JSON shapes of the four documents, as the backend serves them. */
export type DocumentTable = { headers: string[]; rows: string[][] };

export type TermsSubsection = { id: string; title: string; paragraphs?: string[]; bullets?: string[]; table?: DocumentTable };
export type TermsSection = TermsSubsection & { note?: string; subsections?: TermsSubsection[] };
export type TermsDocument = { lastUpdated: string; hostTermsVersion?: string; hostTermsSha256?: string; sections: TermsSection[] };

export type PrivacySection = { id: string; title: string; paragraphs?: string[]; bullets?: string[]; table?: DocumentTable; note?: string; reviewNote?: string };
export type PrivacyDocument = { meta: { app?: string; lastUpdated: string; operator?: string; privacyEmail?: string; address?: string; draft?: boolean }; sections: PrivacySection[] };

export type GuidelinesSection = { id: string; title: string; tag: string; intro: string; bullets: string[]; callout?: string };
export type GuidelinesDocument = { title?: string; lastUpdated: string; status?: string; sections: GuidelinesSection[] };

export type FaqLink = 'privacy-policy' | 'terms-of-service';
export type FaqCategory = { id: string; label: string; description: string; icon: string };
export type FaqItem = { id: string; category: string; question: string; answer: string; links?: FaqLink[] };
export type FaqDocument = { categories: FaqCategory[]; faqs: FaqItem[] };

export type LegalDocumentStatus = 'loading' | 'error' | 'ready';

export type LegalDocumentState<T> = {
  /** `loading` before the first copy arrives, `error` when there is no copy and the request failed. */
  status: LegalDocumentStatus;
  data: T | null;
  meta: LegalDocumentResponse<T>['meta'] | null;
  /** The last check for a newer copy failed. With `status === 'ready'` the copy on screen is the saved one. */
  refreshFailed: boolean;
  /** Fetches the document again. */
  retry: () => void;
  /** `lang` and `dir` of the English document text. */
  attrs: { lang?: string; dir?: 'ltr' | 'rtl' };
};

const STORAGE_PREFIX = 'luvzy.documents.en.v1.';
const memory = new Map<string, LegalDocumentResponse<unknown>>();

const memoryKey = (document: LegalDocumentName) => document;
const isDocumentResponse = <T,>(value: unknown): value is LegalDocumentResponse<T> => {
  const candidate = value as Partial<LegalDocumentResponse<T>> | null;
  return !!candidate && typeof candidate === 'object' && !!candidate.data && typeof candidate.data === 'object' && !!candidate.meta && typeof candidate.meta.locale === 'string';
};

function readCached<T>(document: LegalDocumentName): LegalDocumentResponse<T> | null {
  const key = memoryKey(document);
  const hit = memory.get(key);
  if (hit) return hit as LegalDocumentResponse<T>;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isDocumentResponse<T>(parsed)) { memory.set(key, parsed); return parsed; }
  } catch { /* storage is unavailable or the saved copy is damaged: behave as if nothing was saved */ }
  return null;
}

function writeCached(document: LegalDocumentName, response: LegalDocumentResponse<unknown>) {
  const key = memoryKey(document);
  memory.set(key, response);
  try { localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(response)); } catch { /* full or blocked storage: the in-memory copy still works */ }
}

/** Forgets the in-memory copies (tests; the saved copies in localStorage are cleared by the caller). */
export function clearLegalDocumentCache() { memory.clear(); }

type Fetched<T> = { key: string; response: LegalDocumentResponse<T> | null; failed: boolean };

/**
 * One English legal or FAQ document. A saved copy (memory, then localStorage) is shown at once and
 * checked again in the background, so a reload or being offline still shows the last good text. Once a document is
 * on screen the `#anchor` of the address is scrolled to, because the app only scrolls when the route changes.
 */
export function useLegalDocument<T>(document: LegalDocumentName): LegalDocumentState<T> {
  const { hash } = useLocation();
  const key = memoryKey(document);
  const [attempt, setAttempt] = useState(0);
  const [fetched, setFetched] = useState<Fetched<T>>({ key: '', response: null, failed: false });

  const saved = useMemo(() => readCached<T>(document), [document]);
  const current = fetched.key === key ? fetched : null;
  const response = current?.response ?? saved;
  const failed = current?.failed ?? false;

  useEffect(() => {
    const controller = new AbortController();
    customerApi.getLegalDocument<T>(document, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!isDocumentResponse<T>(result)) throw new Error('Unexpected document response.');
      writeCached(document, result);
      setFetched({ key, response: result, failed: false });
    }).catch(() => {
      if (controller.signal.aborted) return;
      setFetched((previous) => ({ key, response: previous.key === key ? previous.response : null, failed: true }));
    });
    return () => controller.abort();
  }, [document, key, attempt]);

  const retry = useCallback(() => {
    setFetched((previous) => (previous.key === key ? { ...previous, failed: false } : previous));
    setAttempt((count) => count + 1);
  }, [key]);

  const scrolledTo = useRef('');
  const hasResponse = response !== null;
  useEffect(() => {
    if (!hasResponse || !hash) return;
    const target = `${key}${hash}`;
    if (scrolledTo.current === target) return;
    scrolledTo.current = target;
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep the raw value */ }
    window.document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  }, [hasResponse, hash, key]);

  const meta = response?.meta ?? null;
  const renderedLocale = meta?.locale ?? null;

  return {
    status: response ? 'ready' : failed ? 'error' : 'loading',
    data: response?.data ?? null,
    meta,
    refreshFailed: failed && response !== null,
    retry,
    attrs: renderedLocale ? { lang: renderedLocale, dir: 'ltr' } : {},
  };
}
