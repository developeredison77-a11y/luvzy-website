import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Sparkles, UsersRound } from 'lucide-react';
import { formatNumber, englishText, englishLocale } from '../text';
import { customerApi, type HomeProfile, type SpotlightAvailability, type SpotlightBooking, type SpotlightQuote, type SpotlightSettings } from '../services/customerApi';
import { useWalletStore } from '../stores/walletStore';
import { useRealtimeRefresh } from '../services/realtime';

function dateInTimezone(value: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** A calendar date (YYYY-MM-DD) shown in the member's language: Latin digits, en-IN for English, UTC so the day never shifts. */
function formatCalendarDate(date: string, locale: string, options: Intl.DateTimeFormatOptions) {
  const value = new Date(`${date}T00:00:00Z`);
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-IN' : [`${locale}-u-nu-latn`, 'en-IN'], { ...options, timeZone: 'UTC' }).format(value);
  } catch {
    return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(value);
  }
}

function addCalendarDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export default function FeaturedSpotlightPage() {
  const t = englishText;
  const { locale } = englishLocale();
  const [settings, setSettings] = useState<SpotlightSettings | null>(null);
  const [profile, setProfile] = useState<HomeProfile | null>(null);
  const [bookings, setBookings] = useState<SpotlightBooking[]>([]);
  const [availability, setAvailability] = useState<SpotlightAvailability['data']>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [quote, setQuote] = useState<SpotlightQuote | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const requestGeneration = useRef(0);
  const bookingRequest = useRef<{ dates: string; key: string } | null>(null);
  const today = dateInTimezone(new Date(), settings?.timezone ?? 'UTC');
  const lastDate = addCalendarDays(today, settings?.advance_days ?? 90);
  const datesForWeek = Array.from({ length: 7 }, (_, index) => {
    const value = new Date(`${today}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() + weekOffset * 7 + index);
    return value.toISOString().slice(0, 10);
  });
  const availabilityMap = new Map(availability.map((item) => [item.date, item.status]));

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const config = await customerApi.spotlightSettings();
      const from = dateInTimezone(new Date(), config.timezone);
      const to = addCalendarDays(from, config.advance_days);
      const [home, history, slots] = await Promise.all([customerApi.home(), customerApi.spotlightBookings(), customerApi.spotlightAvailability(from, to)]);
      setSettings(config);
      setProfile(home.profile);
      setWalletBalance(home.wallet_coins);
      setBookings(history.data);
      setAvailability(slots.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Featured Spotlight.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadPage(); }, [loadPage]);
  useRealtimeRefresh(['spotlight', 'wallet', 'profile'], () => { void loadPage(); });
  useEffect(() => {
    if (!selectedDates.length) { setQuote(null); return; }
    const generation = ++requestGeneration.current;
    const timer = window.setTimeout(() => {
      void customerApi.spotlightQuote(selectedDates).then((result) => {
        if (generation === requestGeneration.current) { setQuote(result); setError(''); }
      }).catch((cause: unknown) => {
        if (generation === requestGeneration.current) {
          setQuote(null);
          setError(cause instanceof Error ? cause.message : "Unable to calculate your Spotlight price.");
        }
      });
    }, 180);
    return () => { window.clearTimeout(timer); requestGeneration.current += 1; };
  }, [selectedDates]);

  const toggleDate = (date: string) => {
    if (availabilityMap.get(date) !== 'available') return;
    setError('');
    setSelectedDates((current) => {
      const next = current.includes(date) ? current.filter((item) => item !== date) : [...current, date].sort();
      if (settings && next.length > settings.maximum_days) return current;
      return next;
    });
  };
  const jumpToDate = (value: string) => {
    if (!value || value < today || value > lastDate) return;
    setWeekOffset(Math.max(0, Math.floor((Date.parse(`${value}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000 / 7)));
    toggleDate(value);
  };
  const buy = async () => {
    if (!quote || !selectedDates.length || submitting || quote.missing_coins > 0 || !settings?.enabled || !settings.visible) return;
    if (!window.confirm(t('spotlight.confirm_activate', { dates: selectedDates.join(', '), coins: quote.coins }))) return;
    setSubmitting(true);
    setError('');
    try {
      const dateSignature = selectedDates.join(',');
      if (bookingRequest.current?.dates !== dateSignature) bookingRequest.current = { dates: dateSignature, key: crypto.randomUUID() };
      const result = await customerApi.spotlightBook(selectedDates, bookingRequest.current.key);
      setBookings((items) => [result.data, ...items]);
      setWalletBalance(result.wallet_balance);
      useWalletStore.getState().setBalance(result.wallet_balance);
      setSelectedDates([]);
      setQuote(null);
      bookingRequest.current = null;
      const slots = await customerApi.spotlightAvailability(today, lastDate);
      setAvailability(slots.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your booking could not be completed.");
    } finally { setSubmitting(false); }
  };
  const bookingState = (booking: SpotlightBooking) => booking.status === 'cancelled' ? "Cancelled" : booking.dates.some((date) => date === today) ? "Active today" : booking.dates.some((date) => date > today) ? "Scheduled" : "Completed";

  return <section className="page spotlight-page">
    <header className="spotlight-heading"><span className="spotlight-mark"><Sparkles size={25} /></span><span className="eyebrow">{"LUVZY SPOTLIGHT"}</span><h1>{"Featured Spotlight"}</h1><p>{"Stand out. Get noticed. Make more connections."}</p></header>
    <div className="spotlight-benefits"><span>{"Increased profile visibility"}</span><span>{"Exclusive featured placement"}</span><span>{"Choose your promotion dates"}</span><span>{"Featured profile badge"}</span><span>{"Pay with Luvzy Coins"}</span></div>
    {loading ? <div className="spotlight-loading" role="status">{"Loading your profile and available dates…"}</div> : error && !settings ? <div className="spotlight-error" role="alert"><p>{error}</p><button type="button" className="btn outline" onClick={() => void loadPage()}>{"Retry"}</button></div> : <>
      {profile && <article className="spotlight-preview"><span className="eyebrow">{"YOUR PROFILE PREVIEW"}</span><div className="spotlight-preview-card">{profile.photo ? <img src={profile.photo} alt={t('spotlight.photo_alt', { name: profile.name })} /> : <div className="spotlight-no-photo" aria-label={"No profile photo uploaded"}><UsersRound size={30} /></div>}<div><span className="spotlight-preview-badge"><Sparkles size={14} /> {"Featured Spotlight"}</span><h2>{profile.name}{profile.age ? `, ${profile.age}` : ''}</h2><p>{profile.city || "Location not set"}</p><p className="spotlight-preview-bio">{profile.bio || "Your profile introduction will appear here."}</p></div></div></article>}
      {settings?.visible ? <div className="spotlight-content-grid"><section className="spotlight-calendar-panel"><div className="spotlight-section-heading"><div><span className="eyebrow">{"BOOK YOUR DATES"}</span><h2>{"Choose your Spotlight days"}</h2></div><div className="spotlight-week-actions"><button type="button" className="btn outline" disabled={weekOffset === 0} onClick={() => setWeekOffset((week) => Math.max(0, week - 1))}>{"Previous"}</button><button type="button" className="btn outline" onClick={() => setWeekOffset((week) => week + 1)} disabled={datesForWeek[6] >= lastDate}>{"Next"}</button></div></div>
        <label className="spotlight-date-search">{"Jump to a date"}<input type="date" min={today} max={lastDate} onChange={(event) => jumpToDate(event.target.value)} /></label>
        <div className="spotlight-date-grid">{datesForWeek.map((date) => {
          const status = availabilityMap.get(date) ?? 'available';
          const disabled = !settings?.enabled || !settings.visible || status !== 'available';
          const chosen = selectedDates.includes(date);
          return <button key={date} type="button" aria-pressed={chosen} disabled={disabled} onClick={() => toggleDate(date)} className={`spotlight-date${chosen ? ' selected' : ''}${disabled ? ' unavailable' : ''}`}><small>{formatCalendarDate(date, locale, { weekday: 'short' })}</small><strong>{formatCalendarDate(date, locale, { day: 'numeric', month: 'short' })}</strong><span>{chosen ? "Selected" : status === 'past' ? "Past" : status === 'blocked' ? "Blocked" : status === 'reserved' ? "Booked" : "Available"}</span></button>;
        })}</div>
        <p className="spotlight-calendar-hint">{"Select separate dates or consecutive days. Boys’ and girls’ availability is reserved independently."}</p>
      </section>
      <aside className="spotlight-summary"><span className="eyebrow">{"BOOKING SUMMARY"}</span><h2>{"Your Spotlight"}</h2>{selectedDates.length ? <ul>{selectedDates.map((date) => <li key={date}><CalendarDays size={15} />{formatCalendarDate(date, locale, { dateStyle: 'medium' })}</li>)}</ul> : <p className="spotlight-summary-empty">{"Select one or more available dates to see your total."}</p>}
        <div className="spotlight-summary-line"><span>{"Duration"}</span><strong>{t('spotlight.duration_days', { count: selectedDates.length, days: quote?.day_count ?? selectedDates.length })}</strong></div><div className="spotlight-summary-line"><span>{"Package"}</span><strong>{quote?.package?.replace('_', ' ') ?? '—'}</strong></div><div className="spotlight-summary-line"><span>{"Daily rate"}</span><strong>{quote ? t('spotlight.rate_per_day', { rate: formatNumber(quote.daily_rate) }) : '—'}</strong></div>{quote && quote.discount_coins > 0 && <div className="spotlight-summary-line"><span>{"Package discount"}</span><strong>{t('spotlight.discount_amount', { coins: formatNumber(quote.discount_coins) })}</strong></div>}<div className="spotlight-summary-line"><span>{"Coin balance"}</span><strong>{walletBalance === null ? '—' : formatNumber(walletBalance)}</strong></div><div className="spotlight-summary-total"><span>{"Total"}</span><strong>{quote ? t('spotlight.coins_amount', { coins: formatNumber(quote.coins) }) : '—'}</strong></div><div className="spotlight-summary-line"><span>{"Remaining after purchase"}</span><strong>{quote ? formatNumber(quote.remaining_balance) : '—'}</strong></div>
        {quote && quote.missing_coins > 0 && <div role="alert" className="spotlight-insufficient"><strong>{"Not enough coins to activate your Spotlight."}</strong><p>{t('spotlight.insufficient_detail', { required: formatNumber(quote.coins), current: formatNumber(quote.balance), missing: formatNumber(quote.missing_coins) })}</p><p>{"Coin top-up is not available in this account yet."}</p></div>}
        {error && settings && <p role="alert" className="spotlight-error-text">{error}</p>}
        {!settings?.enabled && <p className="spotlight-error-text">{"New Spotlight bookings are temporarily disabled."}</p>}
        <button type="button" className="btn primary spotlight-buy" disabled={!quote || submitting || !settings?.enabled || !settings.visible || quote.missing_coins > 0 || selectedDates.length < (settings?.minimum_days ?? 1)} onClick={() => void buy()}>{submitting ? "Activating…" : "Activate Spotlight"}</button>
        <p className="spotlight-summary-policy">{settings?.cancellation_policy}</p>
      </aside></div> : <p className="spotlight-summary-empty">{"Spotlight bookings are currently hidden. Your existing bookings remain available below."}</p>}
      <section className="spotlight-history"><span className="eyebrow">{"YOUR BOOKINGS"}</span><h2>{"Spotlight history"}</h2>{bookings.length === 0 ? <p>{"You have no Spotlight bookings yet."}</p> : <div className="spotlight-history-list">{bookings.map((booking) => <article key={booking.reference}><div><strong>{booking.reference}</strong><span>{booking.dates.join(', ')}</span></div><div><b>{bookingState(booking)}</b><span>{t('spotlight.history_charge', { coins: formatNumber(booking.coins_charged), status: booking.payment_status })}</span></div></article>)}</div>}</section>
    </>}
  </section>;
}


