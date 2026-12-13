import { useEffect, useRef } from 'react';
import { SESSION_ENDED_EVENT } from './customerApi';
import { apiBase, realtimeTls } from '../config/env';

type PageUpdate = { resources?: string[] };
type SessionEndedPayload = { code?: string; message?: string };
type EchoChannel = { listen: <T>(event: string, callback: (payload: T) => void) => EchoChannel };
type EchoConnection = {
  private: (channel: string) => EchoChannel;
  disconnect: () => void;
  connector: { pusher: { connection: { bind: (event: string, callback: (states: { current?: string }) => void) => void } } };
};

let echo: EchoConnection | null = null;
let connectedUserId: number | null = null;
let connectedAudience = true;
let generation = 0;
let realtimeConnected = false;

export function isRealtimeConfigured() {
  return Boolean(import.meta.env.VITE_REVERB_APP_KEY && import.meta.env.VITE_REVERB_HOST);
}

export function isRealtimeConnected() {
  return realtimeConnected;
}

export function useRealtimeRefresh(resources: string[], refresh: () => void) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const resourceKey = resources.join(',');

  useEffect(() => {
    const subscribed = new Set(resourceKey.split(','));
    const handleUpdate = (event: Event) => {
      const updated = (event as CustomEvent<PageUpdate>).detail?.resources ?? [];
      if (updated.includes('*') || updated.some((resource) => subscribed.has(resource))) refreshRef.current();
    };
    window.addEventListener('luvzy:realtime', handleUpdate);
    return () => window.removeEventListener('luvzy:realtime', handleUpdate);
  }, [resourceKey]);
}

/** The server ended this member's session (an admin suspended the account or removed its verification): same signal a 401 raises. */
export function handleSessionEnded(payload: SessionEndedPayload) {
  window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { message: typeof payload?.message === 'string' ? payload.message : '', code: typeof payload?.code === 'string' ? payload.code : '' } }));
}

function emitPageUpdate(payload: PageUpdate) {
  window.dispatchEvent(new CustomEvent<PageUpdate>('luvzy:realtime', { detail: payload }));
}

function emitConnection(connected: boolean) {
  realtimeConnected = connected;
  window.dispatchEvent(new CustomEvent('luvzy:realtime-status', { detail: { connected } }));
}

function csrfToken() {
  const entry = document.cookie.split('; ').find((item) => item.startsWith('XSRF-TOKEN='));
  return entry ? decodeURIComponent(entry.slice('XSRF-TOKEN='.length)) : undefined;
}

async function ensureCsrfCookie() {
  if (csrfToken()) return;
  await fetch(`${apiBase}/sanctum/csrf-cookie`, { credentials: 'include' });
}

/** `audience: false` (a girl waiting for verification): only her own channel, which tells her when she is verified. */
export async function connectRealtime(userId: number, profileType: 'boy' | 'girl', { audience = true }: { audience?: boolean } = {}): Promise<() => void> {
  const requestGeneration = ++generation;
  if (!isRealtimeConfigured() || !Number.isSafeInteger(userId) || userId < 1) return () => undefined;

  if (echo && connectedUserId === userId && connectedAudience === audience) return () => disconnectRealtime(requestGeneration);
  echo?.disconnect();
  echo = null;
  connectedUserId = null;

  try {
    const [{ default: Echo }, { default: Pusher }] = await Promise.all([import('laravel-echo'), import('pusher-js')]);
    if (requestGeneration !== generation) return () => undefined;

    await ensureCsrfCookie();
    if (requestGeneration !== generation) return () => undefined;

    (window as Window & { Pusher?: typeof Pusher }).Pusher = Pusher;
    Pusher.ready();
    const socket = new Echo({
      broadcaster: 'reverb',
      key: import.meta.env.VITE_REVERB_APP_KEY,
      wsHost: import.meta.env.VITE_REVERB_HOST,
      wsPort: Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
      wssPort: Number(import.meta.env.VITE_REVERB_PORT ?? 443),
      forceTLS: realtimeTls,
      enabledTransports: ['ws', 'wss'],
      channelAuthorization: {
        endpoint: `${apiBase}/api/broadcasting/auth`,
        transport: 'ajax',
        customHandler: async (
          { socketId, channelName }: { socketId: string; channelName: string },
          callback: (error: Error | null, data: { auth: string } | null) => void,
        ) => {
          try {
            const response = await fetch(`${apiBase}/api/broadcasting/auth`, {
              method: 'POST',
              credentials: 'include',
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded',
                ...(csrfToken() ? { 'X-XSRF-TOKEN': csrfToken()! } : {}),
              },
              body: new URLSearchParams({ socket_id: socketId, channel_name: channelName }),
            });
            if (!response.ok) throw new Error(`Channel authorization failed (${response.status}).`);
            callback(null, await response.json());
          } catch (error) {
            callback(error instanceof Error ? error : new Error('Channel authorization failed.'), null);
          }
        },
      },
    }) as EchoConnection;

    if (requestGeneration !== generation) {
      socket.disconnect();
      return () => undefined;
    }

    echo = socket;
    connectedUserId = userId;
    connectedAudience = audience;
    const userChannel = socket.private(`App.Models.User.${userId}`);
    userChannel.listen('.member.page.updated', emitPageUpdate);
    userChannel.listen('.member.session.ended', handleSessionEnded);
    if (audience) socket.private(`App.Members.${profileType}`).listen('.member.page.updated', emitPageUpdate);
    socket.connector.pusher.connection.bind('connected', () => {
      emitConnection(true);
      emitPageUpdate({ resources: ['*'] });
    });
    // Any state other than "connected" (including "connecting" while it retries after the server stops) means
    // signals cannot arrive, so pages fall back to checking for themselves.
    socket.connector.pusher.connection.bind('state_change', (states: { current?: string }) => {
      if (states?.current !== 'connected' && realtimeConnected) emitConnection(false);
    });
    socket.connector.pusher.connection.bind('disconnected', () => emitConnection(false));
    socket.connector.pusher.connection.bind('unavailable', () => emitConnection(false));

    return () => disconnectRealtime(requestGeneration);
  } catch {
    if (requestGeneration === generation) emitConnection(false);
    return () => disconnectRealtime(requestGeneration);
  }
}

function disconnectRealtime(requestGeneration: number) {
  if (requestGeneration !== generation) return;
  generation += 1;
  echo?.disconnect();
  echo = null;
  connectedUserId = null;
  emitConnection(false);
}
