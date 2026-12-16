import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { renderApp, resetAppState } from './helpers';

describe('Restoring a remembered session', () => {
  beforeEach(() => {
    resetAppState();
    // `reset()` marks the visitor anonymous; a fresh page load starts in 'checking'.
    useDemoStore.setState({ authStatus: 'checking', signedIn: false });
    vi.spyOn(customerApi, 'me').mockReturnValue(new Promise(() => undefined));
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the signed-in header and a page skeleton, not the signed-out header, while /auth/me answers', () => {
    localStorage.setItem('luvzy:member-session', JSON.stringify({ role: 'boy' }));
    renderApp('/calls');
    const header = document.getElementById('header') as HTMLElement;
    expect(within(header).queryByText('Join now')).not.toBeInTheDocument();
    expect(header.querySelector('.sk-scope .top-nav')).toBeInTheDocument();
    expect(header.querySelector('.top-right .sk-scope .nc-header-wallet')).toBeInTheDocument();
    expect(document.querySelector('.bottom-nav .sk-scope')).toBeInTheDocument();
    expect(document.querySelector('.lazy-page-loading')?.closest('.sk-scope')).toBeInTheDocument();
    expect(screen.getByText('Loading…', { selector: '.sr-only' })).toHaveAttribute('role', 'status');
    expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument();
  });

  it('keeps today\'s behaviour when no session is remembered', () => {
    renderApp('/calls');
    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
    expect(document.querySelector('.sk-scope')).not.toBeInTheDocument();
    expect(within(document.getElementById('header') as HTMLElement).getByText('Join now')).toBeInTheDocument();
  });
});
