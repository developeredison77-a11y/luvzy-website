import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_ENDED_EVENT } from '../src/services/customerApi';
import { handleSessionEnded } from '../src/services/realtime';

describe('member.session.ended push', () => {
  afterEach(() => vi.restoreAllMocks());

  it('raises the same session-ended event a 401 does, with the server code and text', () => {
    const seen: Array<{ message: string; code: string }> = [];
    const listener = (event: Event) => seen.push((event as CustomEvent<{ message: string; code: string }>).detail);
    window.addEventListener(SESSION_ENDED_EVENT, listener);

    handleSessionEnded({ code: 'verification_removed', message: 'Your account is no longer verified. Please sign in again.' });
    handleSessionEnded({});

    window.removeEventListener(SESSION_ENDED_EVENT, listener);
    expect(seen).toEqual([
      { code: 'verification_removed', message: 'Your account is no longer verified. Please sign in again.' },
      { code: '', message: '' },
    ]);
  });
});
