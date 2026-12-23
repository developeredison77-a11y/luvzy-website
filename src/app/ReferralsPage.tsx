import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Gift, Link2, Share2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate, formatInr, formatNumber } from '../text';
import { customerApi, type ReferralStatus, type ReferralsSummary } from '../services/customerApi';
import { useRealtimeRefresh } from '../services/realtime';
import './referrals.css';

/** Quiet zone around the code, in modules (the QR standard asks for 4). */
const QR_QUIET_ZONE = 4;

const STATUS_LABELS: Record<ReferralStatus, string> = {
  in_progress: 'In progress',
  reward_earned: 'Reward earned',
  under_review: 'Under review',
  not_eligible: 'Not approved',
  reversed: 'Reversed',
};
const REWARD_STATUS_LABELS: Record<string, string> = {
  credited: 'Credited',
  pending_review: 'Under review',
  voided: 'Not approved',
  reversed: 'Reversed',
};

const rupees = (minor: number) => formatInr(minor / 100, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Copies text with the Clipboard API, falling back to a hidden textarea where it is missing or refused. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand?.('copy') ?? false;
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

/** The share link as a QR code: dark modules ('1') on white, inside a 4-module quiet zone. */
function ReferralQr({ qr, label }: { qr: ReferralsSummary['qr']; label: string }) {
  const size = qr.size + QR_QUIET_ZONE * 2;
  let path = '';
  qr.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '1') path += `M${x + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h1v1h-1z`;
    }
  });
  return <svg className="ref-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff" />
    <path d={path} fill="#000" />
  </svg>;
}

/** Boys only: the member's referral code, link and QR, and how far each invited friend has got. */
export function ReferralsPage() {
  const [summary, setSummary] = useState<ReferralsSummary | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  // The page the member last asked for (set before its request starts), so a realtime refresh reloads that page and
  // never cancels a page change that is still loading.
  const pageRef = useRef(1);
  const requestRef = useRef<AbortController | null>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const load = useCallback(async (target: number, quiet = false) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    if (!quiet) { pageRef.current = target; setLoading(true); setError(''); }
    try {
      const response = await customerApi.referrals(target, controller.signal);
      if (controller.signal.aborted) return;
      setSummary(response);
      pageRef.current = response.referrals.current_page;
      setPage(response.referrals.current_page);
      setError('');
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (!quiet) setError(reason instanceof Error && reason.message ? reason.message : 'Your referrals could not be loaded. Try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
    return () => requestRef.current?.abort();
  }, [load]);
  useRealtimeRefresh(['referrals', 'wallet'], () => { void load(pageRef.current, true); });

  async function copy(text: string, message: string) {
    setFeedback((await copyText(text)) ? message : 'Could not copy. Select the text and copy it instead.');
  }
  async function share() {
    if (!summary) return;
    try {
      await navigator.share({ title: 'Join me on LUVZY', text: `Join LUVZY with my code ${summary.code}.`, url: summary.share_url });
    } catch {
      // Closing the share sheet rejects; nothing to report.
    }
  }

  const friends = summary?.referrals;
  const threshold = summary?.program.threshold_minor ?? 50000;
  return <section className="page ref-page">
    <Link className="link ref-back" to="/profile"><ArrowLeft size={16} aria-hidden="true" /> Back to profile</Link>
    <header className="ref-heading"><h1>Invite friends</h1><p>{summary ? `Share your code or link. A friend signs up as a new member with your code. When your friend has spent ${rupees(threshold)} on coins, you get ${formatNumber(summary.program.reward_coins)} bonus coins after our team approves the reward.` : 'Share your code or link and earn bonus coins when a friend joins.'}</p></header>
    {error && <div className="ref-error" role="alert"><p className="form-error">{error}</p><button type="button" className="btn outline" onClick={() => void load(page)}>Try again</button></div>}
    {loading && !summary && !error && <p className="ref-loading" role="status">Loading your referrals…</p>}
    {summary && <>
      <section className="ref-card" aria-labelledby="ref-code-title">
        <div className="ref-card-main">
          <h2 id="ref-code-title">Your code</h2>
          <strong className="ref-code" data-testid="referral-code">{summary.code}</strong>
          <p className="ref-link">{summary.share_url}</p>
          <div className="ref-actions">
            <button type="button" className="btn primary" onClick={() => void copy(summary.code, 'Code copied')}><Copy size={16} aria-hidden="true" /> Copy code</button>
            <button type="button" className="btn outline" onClick={() => void copy(summary.share_url, 'Link copied')}><Link2 size={16} aria-hidden="true" /> Copy link</button>
            {canShare && <button type="button" className="btn outline" onClick={() => void share()}><Share2 size={16} aria-hidden="true" /> Share</button>}
          </div>
          <p className="ref-feedback" role="status">{feedback}</p>
        </div>
        <ReferralQr qr={summary.qr} label={`QR code for your referral link, code ${summary.code}`} />
      </section>
      <dl className="ref-totals">
        <div><dt>Invited</dt><dd>{formatNumber(summary.totals.invited)}</dd></div>
        <div><dt>Rewards earned</dt><dd>{formatNumber(summary.totals.qualified)}</dd></div>
        <div><dt>Coins earned</dt><dd>{formatNumber(summary.totals.coins_earned)}</dd></div>
      </dl>
      <section className="ref-section" aria-labelledby="ref-friends-title">
        <h2 id="ref-friends-title">Your friends</h2>
        {friends && friends.data.length === 0 && <p className="ref-empty" role="status"><Gift size={18} aria-hidden="true" /> No friends yet. Share your code to get started.</p>}
        {friends && friends.data.length > 0 && <ul className="ref-list">
          {friends.data.map((friend) => <li key={friend.id} className="ref-item">
            <div className="ref-item-top"><strong>{friend.name}</strong><span className={`ref-status is-${friend.status}`}>{STATUS_LABELS[friend.status] ?? friend.status}</span></div>
            <div className="ref-progress" role="progressbar" aria-label={`Progress for ${friend.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={friend.progress_percent}><i style={{ width: `${Math.min(100, Math.max(0, friend.progress_percent))}%` }} /></div>
            <small>{`Spent ${rupees(friend.spent_minor)} of ${rupees(threshold)} · Joined ${formatDate(friend.joined_at)}`}</small>
          </li>)}
        </ul>}
        {friends && friends.last_page > 1 && <nav className="ref-pager" aria-label="Friends pages">
          <button type="button" className="btn outline" disabled={loading || page <= 1} onClick={() => void load(page - 1)}><ChevronLeft size={16} aria-hidden="true" /> Previous</button>
          <span>{`Page ${friends.current_page} of ${friends.last_page}`}</span>
          <button type="button" className="btn outline" disabled={loading || page >= friends.last_page} onClick={() => void load(page + 1)}>Next <ChevronRight size={16} aria-hidden="true" /></button>
        </nav>}
      </section>
      {summary.rewards.length > 0 && <section className="ref-section" aria-labelledby="ref-rewards-title">
        <h2 id="ref-rewards-title">Your rewards</h2>
        <ul className="ref-list">
          {summary.rewards.map((reward) => <li key={reward.id} className="ref-item">
            <div className="ref-item-top"><strong>{`${formatNumber(reward.coins)} coins`}</strong><span className={`ref-status is-reward-${reward.status}`}>{REWARD_STATUS_LABELS[reward.status] ?? reward.status}</span></div>
            <small>{`${reward.name} · ${formatDate(reward.at)}`}</small>
            {/* Rejected by our team: generic, no reason shown. */}
            {reward.status === 'voided' && <small className="ref-note">Contact support if you have questions.</small>}
          </li>)}
        </ul>
      </section>}
    </>}
  </section>;
}
