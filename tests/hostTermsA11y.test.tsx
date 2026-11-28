import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, type Customer, type HostTermsPayload } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

const VERSION = '2026-11-24';
const required: HostTermsPayload = { status: 'required', current_version: VERSION, accepted_version: null, accepted_at: null };
const girl: Customer = {
  id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true,
  verification_status: 'pending', host_terms: required,
};

function setup() {
  signInWithStubs({ role: 'girl' });
  useDemoStore.getState().signIn({
    id: 7, name: 'Meera Nair', role: 'girl', verificationPending: true,
    hostTerms: { status: 'required', currentVersion: VERSION, acceptedVersion: null, acceptedAt: null },
  });
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: girl });
  vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  return vi.spyOn(customerApi, 'acceptHostTerms').mockResolvedValue({ host_terms: { ...required, status: 'accepted', accepted_version: VERSION, accepted_at: '2026-11-24T10:00:00+00:00' } });
}

describe('Host Terms consent: link and label behaviour', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); resetAppState(); });

  it('clicking the Host Terms link inside the label never submits and keeps the page', async () => {
    const accept = setup();
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/verification-pending']}><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Your profile is being verified' });
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();

    await user.click(screen.getByRole('link', { name: 'Host Terms & Conditions' }));

    // jsdom (unlike browsers) lets a click on a link inside a <label> toggle the control, so the checked state is not asserted here.
    expect(screen.getByRole('heading', { name: 'Your profile is being verified' })).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
  });

  it('there is exactly one required consent checkbox and it is described by the privacy notice', async () => {
    setup();
    render(<MemoryRouter initialEntries={['/verification-pending']}><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Your profile is being verified' });
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toBeRequired();
    const notice = document.getElementById('nc-verify-terms-notice');
    expect(notice).not.toBeNull();
    expect(boxes[0].getAttribute('aria-describedby')).toContain('nc-verify-terms-notice');
    expect(notice!.querySelector('a[href="/privacy-policy"]')).not.toBeNull();
  });
});
