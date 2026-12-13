/*
 * PARKED: web calling is switched off. Calls happen only in the LUVZY mobile app, and every website call
 * button opens the app handoff dialog (CallButton in App.tsx, links in src/config/appLinks.ts).
 * This call screen is not imported by the website, so it is left out of the build. It is kept, with its tests,
 * in case web calling returns: mount ActiveCallDialog / IncomingCallWatcher again in CallLayer and restore
 * the call dialog in CallButton (see git history before commit f915a6d).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Coins, Maximize2, Mic, MicOff, Minimize2, Phone, PhoneOff, SwitchCamera, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { formatNumber, TextWithLinks, englishText } from '../text';
import { callSession, formatDuration, type CallSessionState } from '../services/callSession';
import type { CallPayload, CallPeer } from '../services/customerApi';
// The call screen's styles load only with the call screen, so the website does not ship them while it is parked.
import './call-screen.css';

/**
 * Full-screen calling UI. Purely presentational: every action goes through `callSession`, and the call state
 * comes from `useCallSessionStore` (read by the caller in App.tsx). The overlay is rendered inside `ModalPortal`.
 */

let scrollLocks = 0;
let savedBodyOverflow = '';

/** Keeps the page behind the call from scrolling while a call screen is mounted. */
function useBodyScrollLock() {
  useEffect(() => {
    if (scrollLocks === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      // Lets the toast styles lift toasts above the call screen without relying on `:has()`.
      document.body.classList.add('nc-callscreen-open');
    }
    scrollLocks += 1;
    return () => {
      scrollLocks -= 1;
      if (scrollLocks === 0) {
        document.body.style.overflow = savedBodyOverflow;
        document.body.classList.remove('nc-callscreen-open');
      }
    };
  }, []);
}

/**
 * Keeps keyboard focus inside the call screen and gives it back to where it was when the screen closes. The pre-call
 * confirmation closes a moment after the call starts and hands focus back to the button behind the overlay; this pulls
 * it back. `first` focuses the first enabled control (never the hang-up button, which is last in the active screen);
 * `root` focuses the screen itself, so a stray Space/Enter can never answer or decline a ringing call. Toasts stay reachable.
 */
function useFocusInside(rootRef: React.RefObject<HTMLElement | null>, initial: 'first' | 'root' = 'first') {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const active = document.activeElement;
    const previous = active instanceof HTMLElement && !root.contains(active) ? active : null;
    const focusStart = () => (initial === 'root' ? root : root.querySelector<HTMLElement>('button:not([disabled])') ?? root).focus({ preventScroll: true });
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof Element && !root.contains(target) && !target.closest('.toast')) focusStart();
    };
    document.addEventListener('focusin', onFocusIn);
    if (!root.contains(document.activeElement)) focusStart();
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [rootRef, initial]);
}

/** The peer's photo, or their initial when there is no photo (or it fails to load). */
function PeerAvatar({ peer, decorative = false }: { peer: CallPeer; decorative?: boolean }) {
  const t = englishText;
  const [failed, setFailed] = useState(false);
  if (!peer.photo || failed) return <span className="nc-callscreen-initial" aria-hidden="true">{peer.name.slice(0, 1).toUpperCase()}</span>;
  return <img src={peer.photo} alt={decorative ? '' : t('calls.screen.photo_alt', { name: peer.name })} onError={() => setFailed(true)} draggable={false} />;
}

/** A blurred, darkened copy of the peer's photo (or a gradient) behind everything else. */
function CallBackdrop({ peer }: { peer: CallPeer }) {
  const [failed, setFailed] = useState(false);
  return <div className="nc-callscreen-backdrop" aria-hidden="true">
    {peer.photo && !failed && <img src={peer.photo} alt="" onError={() => setFailed(true)} draggable={false} />}
  </div>;
}

function nameWithAge(peer: CallPeer) {
  return peer.age ? `${peer.name}, ${peer.age}` : peer.name;
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';
const PIP_EDGE = 8;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * The small floating self-view. Draggable with pointer events (mouse, touch, pen), kept inside the viewport and
 * snapped to the nearest corner on release. The video element handed to `callSession.attachLocalVideo` stays
 * mounted for as long as this component does.
 */
function LocalPreview({ flipped, cameraOff }: { flipped: boolean; cameraOff: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [corner, setCorner] = useState<Corner>('tr');
  const [snapTick, setSnapTick] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; rect: DOMRect } | null>(null);
  const drop = useRef<DOMRect | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const element = wrapRef.current;
    if (!element) return;
    try { element.setPointerCapture(event.pointerId); } catch { /* not supported: moves still reach us while over the element */ }
    // A drag can start while the previous snap is still animating: continue from where the preview currently is.
    const current = getComputedStyle(element).transform;
    const matrix = current && current !== 'none' && typeof DOMMatrixReadOnly === 'function' ? new DOMMatrixReadOnly(current) : null;
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, originX: matrix?.m41 ?? 0, originY: matrix?.m42 ?? 0, rect: element.getBoundingClientRect() };
    element.style.transition = 'none';
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    const element = wrapRef.current;
    if (!active || !element || active.id !== event.pointerId) return;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const dx = clamp(event.clientX - active.startX, PIP_EDGE - active.rect.left, viewportWidth - PIP_EDGE - active.rect.right);
    const dy = clamp(event.clientY - active.startY, PIP_EDGE - active.rect.top, viewportHeight - PIP_EDGE - active.rect.bottom);
    element.style.transform = `englishText3d(${active.originX + dx}px, ${active.originY + dy}px, 0)`;
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    const element = wrapRef.current;
    if (!active || !element || active.id !== event.pointerId) return;
    drag.current = null;
    try { element.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    const rect = element.getBoundingClientRect();
    drop.current = rect;
    const vertical = rect.top + rect.height / 2 < window.innerHeight / 2 ? 't' : 'b';
    const horizontal = rect.left + rect.width / 2 < document.documentElement.clientWidth / 2 ? 'l' : 'r';
    setDragging(false);
    setCorner(`${vertical}${horizontal}`);
    setSnapTick((tick) => tick + 1);
  };

  // Slides the preview from where it was dropped to its corner (FLIP): the corner position comes from CSS, so resizes keep working.
  useLayoutEffect(() => {
    const element = wrapRef.current;
    const dropped = drop.current;
    if (!element || !dropped) return;
    drop.current = null;
    element.style.transition = 'none';
    element.style.transform = 'none';
    const target = element.getBoundingClientRect();
    const dx = dropped.left - target.left;
    const dy = dropped.top - target.top;
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) { element.style.removeProperty('transform'); element.style.removeProperty('transition'); return; }
    element.style.transform = `englishText3d(${dx}px, ${dy}px, 0)`;
    void element.offsetWidth;
    element.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
    element.style.transform = 'englishText3d(0, 0, 0)';
  }, [snapTick]);

  return <div
    ref={wrapRef}
    className={`nc-callscreen-pip is-${corner}`}
    data-dragging={dragging || undefined}
    data-camera-off={cameraOff || undefined}
    role="group"
    aria-label={cameraOff ? "Your camera preview, camera off" : "Your camera preview"}
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={onPointerEnd}
    onPointerCancel={onPointerEnd}
  >
    <div ref={callSession.attachLocalVideo} className="nc-callscreen-pip-video" aria-hidden="true" style={flipped ? { transform: 'scaleX(-1)' } : undefined} />
    {cameraOff && <div className="nc-callscreen-pip-off" aria-hidden="true"><VideoOff size={22} /></div>}
  </div>;
}

/** One round control with its label underneath. The label is decorative; `name` is the accessible name. */
function CallControl({ name, label, icon, pressed, disabled, tone, onClick }: {
  name: string; label: string; icon: React.ReactNode; pressed?: boolean; disabled?: boolean; tone?: 'end'; onClick: () => void;
}) {
  return <button type="button" className={`nc-callscreen-ctl${tone === 'end' ? ' is-end' : ''}`} aria-label={name} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <span className="nc-callscreen-ctl-icon" aria-hidden="true">{icon}</span>
    <span className="nc-callscreen-ctl-label" aria-hidden="true">{label}</span>
  </button>;
}

export function ActiveCallScreen({ call, state, walletBalance }: { call: CallPayload; state: CallSessionState; walletBalance: number | null }) {
  const t = englishText;
  useBodyScrollLock();
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusInside(rootRef);
  const peer = call.peer;
  const mode = call.type;
  const ringing = state.phase === 'ringing';
  const outgoing = call.direction === 'outgoing';
  // Agora reports the remote video track before its first frame arrives (seconds on a slow network). Until a frame
  // has actually been decoded, the avatar screen stays up instead of a black full-screen video.
  const remoteBox = useRef<HTMLDivElement | null>(null);
  const [remoteFrames, setRemoteFrames] = useState(false);
  const attachRemote = useCallback((element: HTMLDivElement | null) => {
    remoteBox.current = element;
    callSession.attachRemoteVideo(element);
  }, []);
  const remoteMounted = mode === 'video' && !ringing;
  useEffect(() => {
    const box = remoteBox.current;
    if (!remoteMounted || !state.remoteVideo || !box) { setRemoteFrames(false); return; }
    const hasFrame = () => (box.querySelector('video')?.readyState ?? 0) >= 2;
    const onFrame = () => { if (hasFrame()) setRemoteFrames(true); };
    // Media events do not bubble, so listen in the capture phase on the container Agora plays into.
    box.addEventListener('loadeddata', onFrame, true);
    box.addEventListener('playing', onFrame, true);
    setRemoteFrames(hasFrame());
    return () => {
      box.removeEventListener('loadeddata', onFrame, true);
      box.removeEventListener('playing', onFrame, true);
    };
  }, [remoteMounted, state.remoteVideo]);
  const showRemote = remoteMounted && state.remoteVideo && remoteFrames;

  // Browser fullscreen: only ever requested from a click, only when the browser allows it, never required.
  const [canFullscreen] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenEnabled));
  const [fullscreen, setFullscreen] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenElement));
  const enteredFullscreen = useRef(false);
  useEffect(() => {
    const onChange = () => {
      const active = Boolean(document.fullscreenElement);
      if (!active) enteredFullscreen.current = false;
      setFullscreen(active);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (enteredFullscreen.current && document.fullscreenElement) {
        try { void Promise.resolve(document.exitFullscreen()).catch(() => undefined); } catch { /* nothing to exit */ }
      }
    };
  }, []);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        // Set before awaiting: if the call ends while the request is pending, the unmount still exits fullscreen.
        enteredFullscreen.current = true;
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // The overlay already fills the viewport, so a refused request changes nothing.
      if (!document.fullscreenElement) enteredFullscreen.current = false;
    }
  };

  const statusText = state.reconnecting ? "Reconnecting…" : ringing ? (outgoing ? "Ringing…" : "Connecting…") : "Live";
  const rateLine = outgoing
    ? call.is_billable && call.rate_coins_per_minute > 0
      ? t('calls.screen.rate_billable', { rate: call.rate_coins_per_minute, balance: formatNumber(walletBalance ?? call.billing?.balance ?? 0) })
      : "Standard interaction · no paid rate."
    : call.earnings ? t('calls.screen.rate_earned', { amount: call.earnings.amount }) : call.is_billable ? "Paid call · earnings are credited per minute." : "Standard interaction · no paid rate.";
  // The server flags low_balance; under a minute of funded talk time warns too, whatever the flag says.
  const lowCoins = state.lowBalance || (state.secondsRemaining !== null && state.secondsRemaining < 60);
  const remainingText = state.secondsRemaining === null ? "Your balance may not cover the next minute." : t('calls.screen.remaining_seconds', { count: state.secondsRemaining });
  const caption = state.reconnecting ? "Reconnecting…" : ringing ? (outgoing ? t('calls.screen.caption_waiting', { name: peer.name }) : "Connecting you now.") : t('calls.screen.caption_connected', { name: peer.name });
  const heading = ringing && outgoing ? t('calls.screen.heading_calling', { name: peer.name }) : nameWithAge(peer);
  const wave = mode === 'audio' && !ringing && !state.reconnecting;

  return <div
    ref={rootRef}
    className={`nc-callscreen${showRemote ? ' has-remote' : ''}`}
    role="dialog"
    aria-modal="true"
    aria-labelledby="callDialogTitle"
    tabIndex={-1}
    data-call-phase={state.phase}
    data-call-type={mode}
    onClick={(event) => event.stopPropagation()}
  >
    <CallBackdrop peer={peer} />
    {remoteMounted && <div ref={attachRemote} className="nc-callscreen-remote" aria-hidden="true" style={{ display: state.remoteVideo ? 'block' : 'none', opacity: showRemote ? 1 : 0 }} />}

    <header className="nc-callscreen-top">
      <div className="nc-callscreen-peer">
        <span className="nc-callscreen-mini"><PeerAvatar peer={peer} decorative /></span>
        <div className="nc-callscreen-peer-text">
          <strong>{nameWithAge(peer)}</strong>
          <h2 id="callDialogTitle">{t(mode === 'audio' ? 'calls.screen.title_audio' : 'calls.screen.title_video', { status: ringing ? "Ringing…" : formatDuration(state.elapsedSeconds) })}</h2>
        </div>
      </div>
      <p className="nc-callscreen-rate"><Coins size={14} aria-hidden="true" /><span>{rateLine}</span></p>
      <div className="nc-callscreen-top-actions">
        <span className={`nc-callscreen-chip${state.reconnecting ? ' is-warn' : ringing ? ' is-ringing' : ' is-live'}`}><i aria-hidden="true" />{statusText}</span>
        {canFullscreen && <button type="button" className="nc-callscreen-iconbtn" aria-label={fullscreen ? "Exit full screen" : "Enter full screen"} onClick={() => void toggleFullscreen()}>
          {fullscreen ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
        </button>}
      </div>
    </header>

    <div className="nc-callscreen-stage">
      {!showRemote && <div className="nc-callscreen-hero">
        <div className={`nc-callscreen-avatar${ringing || state.reconnecting ? ' is-ringing' : ' is-live'}`}>
          <div className="nc-callscreen-avatar-img"><PeerAvatar peer={peer} /></div>
        </div>
        <div className="nc-callscreen-name">{heading}</div>
        {mode === 'audio' && !ringing && <div className="nc-callscreen-time" aria-hidden="true">{formatDuration(state.elapsedSeconds)}</div>}
        {wave && <div className="nc-callscreen-wave" aria-hidden="true"><i /><i /><i /><i /><i /></div>}
      </div>}
      <p className="nc-callscreen-caption" role="status">{caption}</p>
    </div>

    {mode === 'video' && state.localVideo && <LocalPreview flipped={state.flipped} cameraOff={state.cameraOff} />}

    <div className="nc-callscreen-bottom">
      {lowCoins && outgoing && <div className="nc-call-balance-note is-low nc-callscreen-balance" role="alert"><AlertTriangle size={24} aria-hidden="true" /><div><strong>{"Low balance"}</strong><p>{remainingText}</p><a href="/wallet" target="_blank" rel="noopener noreferrer">{"Buy coins (opens in a new tab, your call stays connected)"}</a></div></div>}
      <div className="nc-callscreen-controls" role="group" aria-label={"Call controls"}>
        <CallControl name={state.muted ? "Unmute" : "Mute"} label={state.muted ? "Unmute" : "Mute"} icon={state.muted ? <MicOff size={22} /> : <Mic size={22} />} pressed={state.muted} disabled={!state.mediaReady} onClick={() => void callSession.toggleMute()} />
        {mode === 'video' && <>
          <CallControl name={state.cameraOff ? "Camera on" : "Camera off"} label={"Camera"} icon={state.cameraOff ? <VideoOff size={22} /> : <Video size={22} />} pressed={state.cameraOff} disabled={!state.localVideo} onClick={() => void callSession.toggleCamera()} />
          <CallControl name={"Flip camera"} label={"Switch"} icon={<SwitchCamera size={22} />} pressed={state.flipped} disabled={!state.localVideo} onClick={() => void callSession.flipCamera()} />
        </>}
        <CallControl name={state.speakerOff ? "Speaker on" : "Speaker off"} label={"Speaker"} icon={state.speakerOff ? <VolumeX size={22} /> : <Volume2 size={22} />} pressed={state.speakerOff} onClick={callSession.toggleSpeaker} />
        <CallControl name={ringing && outgoing ? "Cancel call" : "End call"} label={ringing && outgoing ? "Cancel" : "End"} icon={<PhoneOff size={26} />} tone="end" onClick={() => void callSession.end()} />
      </div>
    </div>
  </div>;
}

export function IncomingCallScreen({ call, acting, onAccept, onDecline }: { call: CallPayload; acting: boolean; onAccept: () => void; onDecline: () => void }) {
  const t = englishText;
  useBodyScrollLock();
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusInside(rootRef, 'root');
  const peer = call.peer;
  const MediaIcon = call.type === 'audio' ? Phone : Video;
  return <div
    ref={rootRef}
    className="nc-callscreen nc-callscreen-incoming"
    role="dialog"
    aria-modal="true"
    aria-labelledby="incomingCallTitle"
    tabIndex={-1}
    data-call-type={call.type}
    onClick={(event) => event.stopPropagation()}
  >
    <CallBackdrop peer={peer} />
    <div className="nc-callscreen-stage">
      <div className="nc-callscreen-hero">
        <div className="nc-callscreen-avatar is-ringing">
          <div className="nc-callscreen-avatar-img"><PeerAvatar peer={peer} /></div>
        </div>
        <h2 id="incomingCallTitle" className="nc-callscreen-incoming-title"><TextWithLinks k={call.type === 'audio' ? 'calls.screen.incoming_audio' : 'calls.screen.incoming_video'} params={{ name: <em>{peer.name}</em> }} /></h2>
        {peer.age ? <div className="nc-callscreen-time nc-callscreen-age">{t('calls.screen.caller_age', { age: peer.age })}</div> : null}
        <p className="nc-callscreen-caption" role="status">{t('calls.screen.incoming_caption', { name: peer.name })}</p>
      </div>
    </div>
    <div className="nc-callscreen-bottom">
      <div className="nc-callscreen-controls nc-callscreen-incoming-actions">
        <button type="button" className="nc-callscreen-ctl is-end" disabled={acting} onClick={onDecline}>
          <span className="nc-callscreen-ctl-icon" aria-hidden="true"><PhoneOff size={28} /></span>
          <span className="nc-callscreen-ctl-label">{"Decline"}</span>
        </button>
        <button type="button" className="nc-callscreen-ctl is-accept" disabled={acting} onClick={onAccept}>
          <span className="nc-callscreen-ctl-icon" aria-hidden="true"><MediaIcon size={28} fill={call.type === 'audio' ? 'none' : 'currentColor'} /></span>
          <span className="nc-callscreen-ctl-label">{"Accept"}</span>
        </button>
      </div>
    </div>
  </div>;
}
