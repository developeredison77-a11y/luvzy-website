import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { vi } from 'vitest';
import type { LegalDocumentName, LegalDocumentResponse } from '../src/services/customerApi';
import type { FaqDocument } from '../src/app/useLegalDocument';

type Reply = Response | LegalDocumentResponse<unknown> | Error;
export type LegalHandler = (locale: string) => Reply | Promise<Reply>;

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The body of GET /documents/{document}. */
export const legalBody = <T,>(document: LegalDocumentName, data: T, meta: Partial<LegalDocumentResponse<T>['meta']> = {}): LegalDocumentResponse<T> => ({
  data,
  meta: { document, locale: 'en', ...meta },
});

/** A stand-in for the document endpoint; every other request fails like in the default test setup. */
export function stubLegalApi(handlers: Partial<Record<LegalDocumentName, LegalHandler>>) {
  const calls: { document: string; locale: string }[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const match = /\/documents\/([^/]+)$/.exec(url.pathname);
    if (!match) throw new TypeError('Network access is disabled in tests.');
    const locale = 'en';
    calls.push({ document: match[1], locale });
    const handler = handlers[match[1] as LegalDocumentName];
    if (!handler) return jsonResponse({ message: 'Not found.' }, 404);
    const reply = await handler(locale);
    if (reply instanceof Error) throw reply;
    return reply instanceof Response ? reply : jsonResponse(reply);
  });
  vi.stubGlobal('fetch', impl);
  return { calls, fetch: impl };
}

/** The English documents as they were before the move to the API (kept in the backend repo); null when that repo is not checked out. */
export function legalFixture<T>(name: LegalDocumentName): T | null {
  const path = resolve(__dirname, `../../luvzy-backend/tests/Fixtures/legal/${name}.original.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as T : null;
}

/** A small FAQ with the topics the Safety center links to. */
export const miniFaq: FaqDocument = {
  categories: [
    { id: 'account', label: 'Account & profile', description: 'Sign in and manage your profile.', icon: 'user-round' },
    { id: 'video', label: 'Video calls', description: 'Calls, coins and consent.', icon: 'video' },
  ],
  faqs: [
    { id: 'faq-01', category: 'account', question: 'How do I change my profile?', answer: 'Open Edit profile.' },
    { id: 'faq-02', category: 'account', question: 'Who sees my data?', answer: 'Read how we handle data.', links: ['privacy-policy'] },
    { id: 'faq-03', category: 'video', question: 'What does a call cost?', answer: 'Coins per minute.', links: ['terms-of-service'] },
  ],
};
