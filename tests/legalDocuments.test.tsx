import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommunityGuidelinesPage from '../src/app/CommunityGuidelinesPage';
import HelpFAQPage from '../src/app/HelpFAQPage';
import PrivacyPolicyPage from '../src/app/PrivacyPolicyPage';
import TermsOfServicePage from '../src/app/TermsOfServicePage';
import { clearLegalDocumentCache, type GuidelinesDocument, type PrivacyDocument, type TermsDocument } from '../src/app/useLegalDocument';
import { legalBody, miniFaq, stubLegalApi } from './legalDocs';

const terms = (lastUpdated = '24 November 2026'): TermsDocument => ({
  lastUpdated,
  sections: [
    { id: 'agreement', title: 'Agreement', paragraphs: ['You agree to these terms.'] },
    { id: 'host-terms', title: 'Host Terms & Conditions', paragraphs: ['Host text.'], subsections: [{ id: 'host-eligibility', title: 'Eligibility', paragraphs: ['Adults only.'] }] },
  ],
});
const privacy = (): PrivacyDocument => ({ meta: { lastUpdated: '24 November 2026' }, sections: [{ id: 'collect', title: 'What we collect', paragraphs: ['Your profile.'] }] });
const guidelines = (): GuidelinesDocument => ({ lastUpdated: '24 November 2026', sections: [{ id: 'child-safety', title: 'Child safety', tag: 'Zero tolerance', intro: 'No minors.', bullets: ['Report at once.'] }] });

const renderTerms = (path = '/terms') => render(<MemoryRouter initialEntries={[path]}><TermsOfServicePage /></MemoryRouter>);
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done; }); return { promise, resolve }; };

beforeEach(() => { clearLegalDocumentCache(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); Reflect.deleteProperty(Element.prototype, 'scrollIntoView'); });

describe('legal document pages render from the document endpoint', () => {
  it('asks for the document in the app language without cookies', async () => {
    const api = stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', terms()) });
    renderTerms();
    await screen.findByRole('heading', { level: 2, name: 'Agreement' });
    expect(api.calls).toEqual([{ document: 'terms-of-service', locale: 'en' }]);
    expect(api.fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit' });
  });

  it('keeps the page chrome while loading, then replaces the placeholders with the text', async () => {
    const reply = deferred<ReturnType<typeof legalBody>>();
    stubLegalApi({ 'terms-of-service': () => reply.promise });
    renderTerms();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Respect first.Connections always.');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    // The real cards render placeholder text inside an inert skeleton scope, and the date is a placeholder bone.
    expect(document.querySelectorAll('.sk-scope .terms-card').length).toBeGreaterThan(0);
    expect(document.querySelector('.terms-meta .sk-scope')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Terms sections' })).toBeInTheDocument();
    await act(async () => { reply.resolve(legalBody('terms-of-service', terms())); });
    expect(await screen.findByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const toc = screen.getByRole('navigation', { name: 'Terms sections' });
    expect(within(toc).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['#agreement', '#host-terms', '#questions']);
    expect(screen.getByText(/24 November 2026/)).toBeInTheDocument();
  });

  it('shows an error with Retry when nothing is saved, and loads the text on Retry', async () => {
    let attempts = 0;
    const api = stubLegalApi({ 'terms-of-service': () => (++attempts === 1 ? new TypeError('offline') : legalBody('terms-of-service', terms())) });
    const user = userEvent.setup();
    renderTerms();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load this page. Check your connection and try again.");
    expect(document.querySelector('.terms-card')).toBeNull();
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.calls).toHaveLength(2);
  });

  it('treats an HTTP error and a malformed body as a failed load', async () => {
    stubLegalApi({ 'terms-of-service': () => new Response(JSON.stringify({ message: 'Server error.' }), { status: 500 }) });
    renderTerms();
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this page");
    cleanup(); clearLegalDocumentCache();
    stubLegalApi({ 'terms-of-service': () => new Response('{}', { status: 200 }) });
    renderTerms();
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this page");
  });

  it('saves the last good copy and shows it, with a notice, when a reload happens offline', async () => {
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', terms()) });
    renderTerms();
    await screen.findByRole('heading', { level: 2, name: 'Agreement' });
    expect(JSON.parse(localStorage.getItem('luvzy.documents.en.v1.terms-of-service')!)).toMatchObject({ meta: { locale: 'en' }, data: { lastUpdated: '24 November 2026' } });
    cleanup(); clearLegalDocumentCache();
    stubLegalApi({ 'terms-of-service': () => new TypeError('offline') });
    renderTerms();
    expect(screen.getByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't check for the latest version, so this is the copy last saved on this device.");
    expect(screen.getByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
  });

  it('updates a saved copy when the refresh succeeds', async () => {
    localStorage.setItem('luvzy.documents.en.v1.terms-of-service', JSON.stringify(legalBody('terms-of-service', terms('1 January 2026'))));
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', terms('24 November 2026')) });
    renderTerms();
    expect(screen.getByText(/1 January 2026/)).toBeInTheDocument();
    expect(await screen.findByText(/24 November 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores damaged or unavailable storage', async () => {
    localStorage.setItem('luvzy.documents.en.v1.terms-of-service', '{not json');
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', terms()) });
    renderTerms();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
  });

  it('scrolls to the #anchor once the text has loaded', async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { scrolled.push(this.id); };
    const reply = deferred<ReturnType<typeof legalBody>>();
    stubLegalApi({ 'terms-of-service': () => reply.promise });
    renderTerms('/terms#host-eligibility');
    expect(scrolled).toEqual([]);
    await act(async () => { reply.resolve(legalBody('terms-of-service', terms())); });
    await waitFor(() => expect(scrolled).toEqual(['host-eligibility']));
  });

  it('scrolls to the #anchor at once when a saved copy is shown', async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { scrolled.push(this.id); };
    localStorage.setItem('luvzy.documents.en.v1.terms-of-service', JSON.stringify(legalBody('terms-of-service', terms())));
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', terms('25 November 2026')) });
    renderTerms('/terms#host-terms');
    await waitFor(() => expect(scrolled).toContain('host-terms'));
    await screen.findByText(/25 November 2026/);
    expect(scrolled).toEqual(['host-terms']);
  });

  it('renders the privacy policy and the community guidelines from their documents', async () => {
    stubLegalApi({ 'privacy-policy': () => legalBody('privacy-policy', privacy()), 'community-guidelines': () => legalBody('community-guidelines', guidelines()) });
    render(<MemoryRouter><PrivacyPolicyPage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 2, name: 'What we collect' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Policy sections' })).toBeInTheDocument();
    cleanup();
    render(<MemoryRouter><CommunityGuidelinesPage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 2, name: 'Child safety' })).toBeInTheDocument();
    expect(screen.getByText('Zero tolerance')).toBeInTheDocument();
  });
});

describe('Help & FAQ renders from the faq document', () => {
  const faqPage = () => render(<MemoryRouter><HelpFAQPage /></MemoryRouter>);
  const links = (id: string) => [...document.querySelectorAll<HTMLAnchorElement>(`#${id} .faq-answer a`)].map((link) => `${link.getAttribute('href')}|${link.textContent?.trim()}`);

  it('shows the topics and questions, with a loading state first', async () => {
    const reply = deferred<ReturnType<typeof legalBody>>();
    stubLegalApi({ faq: () => reply.promise });
    faqPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Here for the little questions.And the big ones.');
    expect(screen.getAllByRole('status').some((node) => node.textContent === 'Loading…')).toBe(true);
    expect(screen.queryByText('No answers')).not.toBeInTheDocument();
    await act(async () => { reply.resolve(legalBody('faq', miniFaq)); });
    expect(await screen.findByText('How do I change my profile?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /video calls/i, pressed: false })).toBeInTheDocument();
    expect(screen.getByText('3+')).toBeInTheDocument();
  });

  it('links an answer from the literal `links` array, not from its text', async () => {
    const faq = { ...miniFaq, faqs: [
      ...miniFaq.faqs,
      { id: 'faq-04', category: 'account', question: 'Both?', answer: 'See both.', links: ['privacy-policy', 'terms-of-service'] as ('privacy-policy' | 'terms-of-service')[] },
      { id: 'faq-05', category: 'account', question: 'Mentions text only?', answer: 'Our Privacy Policy and Terms of Service apply.' },
    ] };
    stubLegalApi({ faq: () => legalBody('faq', faq) });
    faqPage();
    await screen.findByText('How do I change my profile?');
    expect(links('faq-01')).toEqual([]);
    expect(links('faq-02')).toEqual(['/privacy-policy|Read our Privacy Policy']);
    expect(links('faq-03')).toEqual(['/terms|View Terms of Service']);
    expect(links('faq-04')).toEqual(['/privacy-policy|Read our Privacy Policy', '/terms|View Terms of Service']);
    expect(links('faq-05')).toEqual([]);
  });

  it('opens on the topic from ?topic= once the document has loaded', async () => {
    stubLegalApi({ faq: () => legalBody('faq', miniFaq) });
    Element.prototype.scrollIntoView = vi.fn();
    render(<MemoryRouter initialEntries={['/help?topic=video']}><HelpFAQPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /video calls/i, pressed: true })).toBeInTheDocument();
    expect(screen.queryByText('How do I change my profile?')).not.toBeInTheDocument();
  });

  it('shows the error with Retry and no "no results" panel when the document cannot be loaded', async () => {
    stubLegalApi({ faq: () => new TypeError('offline') });
    faqPage();
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this page");
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText(/No answers match/i)).not.toBeInTheDocument();
  });
});
