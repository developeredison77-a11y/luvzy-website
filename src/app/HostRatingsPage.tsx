import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate, formatNumber } from '../text';
import { customerApi, type HostRating, type HostRatingsSummary } from '../services/customerApi';
import './host-ratings.css';
import { reveal } from '../utils/reveal';
import { SkeletonScope } from './SkeletonScope';
import { SKELETON_RATINGS_SUMMARY, skeletonRatings } from './skeletonData';

const STAR_LEVELS = [5, 4, 3, 2, 1];

function Stars({ value }: { value: number }) {
  return <span className="hr-stars" role="img" aria-label={`${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} aria-hidden="true" className={n <= value ? 'is-on' : ''} fill={n <= value ? 'currentColor' : 'none'} />)}
  </span>;
}

function duration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** A host's own call ratings: average, how many of each star, and the newest reviews (anonymous raters show no name). */
export function HostRatingsPage() {
  const [summary, setSummary] = useState<HostRatingsSummary | null>(null);
  const [ratings, setRatings] = useState<HostRating[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (target: number, signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await customerApi.hostRatings(target, signal);
      if (signal?.aborted) return;
      setSummary(response.summary);
      setRatings((current) => (target === 1 ? response.data : [...current, ...response.data]));
      setPage(response.meta.current_page);
      setLastPage(response.meta.last_page);
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error && reason.message ? reason.message : 'Your ratings could not be loaded. Try again.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(1, controller.signal);
    return () => controller.abort();
  }, [load]);

  // While the first page loads, this same page renders placeholder ratings inside a skeleton scope.
  const skeleton = loading && !summary && !ratings.length && !error;
  const shownSummary = skeleton ? SKELETON_RATINGS_SUMMARY : summary;
  const shownRatings = skeleton ? skeletonRatings(4) : ratings;
  const total = shownSummary?.total ?? 0;
  const content = <section className="page hr-page">
    <Link className="link hr-back" to="/earnings"><ArrowLeft size={16} aria-hidden="true" /> Back to earnings</Link>
    <header className="hr-heading"><h1>Your ratings</h1><p>What members said after your calls.</p></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {shownSummary && <div className="hr-summary">
      <div className="hr-average"><strong>{shownSummary.average === null ? '–' : formatNumber(shownSummary.average, { maximumFractionDigits: 1 })}</strong><Stars value={Math.round(shownSummary.average ?? 0)} /><span>{total === 1 ? '1 rating' : `${formatNumber(total)} ratings`}</span></div>
      <ul className="hr-bars" aria-label="Ratings by stars">
        {STAR_LEVELS.map((level) => {
          const count = shownSummary.distribution?.[String(level)] ?? 0;
          return <li key={level}><span>{level}</span><i aria-hidden="true"><b style={{ width: total ? `${Math.round((count / total) * 100)}%` : '0%' }} /></i><em>{formatNumber(count)}</em></li>;
        })}
      </ul>
    </div>}
    {!loading && !error && shownRatings.length === 0 && <p className="hr-empty" role="status">No ratings yet. Members can rate you after a completed call.</p>}
    <ul className="hr-list">
      {shownRatings.map((rating) => <li ref={reveal} key={rating.call_id} className="hr-item">
        <div className="hr-item-top"><Stars value={rating.stars} /><span>{rating.rater?.name ?? 'A member'}</span></div>
        {rating.comment && <p>{rating.comment}</p>}
        <small>{formatDate(rating.created_at)} · {rating.call_type === 'video' ? 'Video' : 'Audio'} call · {duration(rating.duration_seconds)}</small>
      </li>)}
    </ul>
    {loading && !skeleton && ratings.length > 0 && <SkeletonScope label="Loading more ratings"><ul className="hr-list">{skeletonRatings(2).map((rating) => <li key={rating.call_id} className="hr-item"><div className="hr-item-top"><Stars value={rating.stars} /><span>{rating.rater?.name}</span></div><p>{rating.comment}</p><small>{formatDate(rating.created_at)}</small></li>)}</ul></SkeletonScope>}
    {!loading && page < lastPage && <button type="button" className="btn outline" onClick={() => void load(page + 1)}>Show more</button>}
  </section>;
  return skeleton ? <SkeletonScope label="Loading ratings">{content}</SkeletonScope> : content;
}
