import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CalendarDays, ChevronLeft, ChevronRight, Sparkles, UsersRound, X } from 'lucide-react';
import { formatNumber, englishText, englishLocale } from '../text';
import { customerApi, type HomeProfile, type SpotlightAvailability, type SpotlightBooking, type SpotlightQuote, type SpotlightSettings } from '../services/customerApi';
import { useWalletStore } from '../stores/walletStore';
import { useDemoStore } from '../stores/demoStore';
import { useRealtimeRefresh } from '../services/realtime';
import { ModalPortal } from './dialog';
import { useDialogAccessibility } from './useDialogAccessibility';
import './featured-spotlight.css';
import { MaybeSkeleton } from './SkeletonScope';
import { SKELETON_SPOTLIGHT_PROFILE, SKELETON_SPOTLIGHT_SETTINGS } from './skeletonData';
import { reveal } from '../utils/reveal';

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

/** Human label for a quote package code; the raw code is never shown. */
function packageLabel(code: string | undefined) {
  if (!code) return '—';
  if (code === 'one_day') return "1 day";
  if (code === 'three_day') return "3 days";
  if (code === 'seven_day') return "7 days";
  return "Custom";
}

function titleCase(value: string | null | undefined) {
  if (!value) return '';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ConfirmSpotlightDialog({ dates, coins, onConfirm, onCancel }: { dates: string[]; coins: string; onConfirm: () => void; onCancel: () => void }) {
  useDialogAccessibility(true, onCancel);
  return <ModalPortal onClick={onCancel}><section className="dialog-card spotlight-confirm" role="dialog" aria-modal="true" aria-labelledby="spotlight-confirm-title" aria-describedby="spotlight-confirm-text" onClick={(event) => event.stopPropagation()}>
    <span className="spotlight-confirm-icon" aria-hidden="true"><Sparkles size={26} /></span>
    <h2 id="spotlight-confirm-title">{"Activate Spotlight?"}</h2>
    <p id="spotlight-confirm-text">{`You are about to feature your profile for ${dates.length} ${dates.length === 1 ? 'day' : 'days'}.`}</p>
    <ul className="spotlight-confirm-dates" aria-label={"Selected dates"}>{dates.map((date) => <li key={date}>{date}</li>)}</ul>
    <div className="spotlight-confirm-total"><span>{"Total"}</span><strong>{`${coins} coins`}</strong></div>
    <div className="spotlight-confirm-actions"><button type="button" className="btn outline" onClick={onCancel}>{"Cancel"}</button><button type="button" className="btn primary" onClick={onConfirm}>{"Activate"}</button></div>
  </section></ModalPortal>;
}

export default function FeaturedSpotlightPage() {
  const t = englishText;
  const { locale } = englishLocale();
  const [loadedSettings, setSettings] = useState<SpotlightSettings | null>(null);
  const [loadedProfile, setProfile] = useState<HomeProfile | null>(null);
  const [bookings, setBookings] = useState<SpotlightBooking[]>([]);
  const [availability, setAvailability] = useState<SpotlightAvailability['data']>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [quote, setQuote] = useState<SpotlightQuote | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  // While the page loads, the same layout renders a placeholder profile and settings inside a skeleton scope.
  const settings = loading ? SKELETON_SPOTLIGHT_SETTINGS : loadedSettings;
  const profile = loading ? SKELETON_SPOTLIGHT_PROFILE : loadedProfile;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [limitNote, setLimitNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Girls cannot buy a Spotlight (the LUVZY team picks the featured girls): no calendar, quote or booking calls for them.
  const isGirl = useDemoStore((state) => state.profile.role) === 'girl';
  const paymentsEnabled = useWalletStore((state) => state.payments?.enabled === true);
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
      if (isGirl) {
        const [config, history] = await Promise.all([customerApi.spotlightSettings(), customerApi.spotlightBookings()]);
        setSettings(config);
        setBookings(history.data);
        return;
      }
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
  }, [isGirl]);

  useEffect(() => { void loadPage(); }, [loadPage]);
  useRealtimeRefresh(['spotlight', 'wallet', 'profile'], () => { void loadPage(); });
  useEffect(() => {
    if (isGirl || !selectedDates.length) { setQuote(null); return; }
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
  }, [selectedDates, isGirl]);

  const toggleDate = (date: string) => {
    if (availabilityMap.get(date) !== 'available') return;
    setError('');
    if (settings && !selectedDates.includes(date) && selectedDates.length + 1 > settings.maximum_days) {
      setLimitNote(`You can select up to ${settings.maximum_days} days. Remove a date to pick another.`);
      return;
    }
    setLimitNote('');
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
  const removeDate = (date: string) => { setLimitNote(''); setError(''); setSelectedDates((current) => current.filter((item) => item !== date)); };
  const clearDates = () => { setLimitNote(''); setError(''); setSelectedDates([]); };
  const requestBuy = () => {
    if (!quote || !selectedDates.length || submitting || quote.missing_coins > 0 || !settings?.enabled || !settings.visible) return;
    setConfirmOpen(true);
  };
  const buy = async () => {
    setConfirmOpen(false);
    if (!quote || !selectedDates.length || submitting || quote.missing_coins > 0 || !settings?.enabled || !settings.visible) return;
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
  const statusClass = (label: string) => label === "Active today" ? 'active' : label === "Scheduled" ? 'scheduled' : label === "Cancelled" ? 'cancelled' : 'completed';
  const dayLabel = (status: string, chosen: boolean) => chosen ? "Selected" : status === 'past' ? "Past" : status === 'blocked' ? "Blocked" : status === 'reserved' ? "Booked" : status === 'available' ? "Available" : "Unavailable";
  const minimumDays = settings?.minimum_days ?? 1;
  const short = quote !== null && quote.missing_coins > 0;
  const disabledReason = selectedDates.length < minimumDays ? `Select at least ${minimumDays} ${minimumDays === 1 ? 'day' : 'days'}` : !quote ? "Calculating your price…" : short ? "Not enough coins" : '';
  const weekLabel = `${formatCalendarDate(datesForWeek[0], locale, { day: 'numeric', month: 'short' })} – ${formatCalendarDate(datesForWeek[6], locale, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  const historySection = <section className="spotlight-history"><span className="eyebrow">{"YOUR BOOKINGS"}</span><h2>{"Spotlight history"}</h2>{bookings.length === 0 ? <p>{"You have no Spotlight bookings yet."}</p> : <div className="spotlight-history-list">{bookings.map((booking) => { const state = bookingState(booking); return <article ref={reveal} key={booking.reference}><div><strong>{booking.reference}</strong><span>{booking.dates.map((date) => formatCalendarDate(date, locale, { day: 'numeric', month: 'short', year: 'numeric' })).join(', ')}</span></div><div><b className={`spotlight-status ${statusClass(state)}`}>{state}</b><span>{booking.payment_status === 'complimentary' ? "Chosen by LUVZY · Free" : t('spotlight.history_charge', { coins: formatNumber(booking.coins_charged), status: titleCase(booking.payment_status) })}</span></div></article>; })}</div>}</section>;

  if (isGirl) return <section className="page spotlight-page">
    <header className="spotlight-heading"><span className="spotlight-mark"><Sparkles size={25} /></span><span className="eyebrow">{"LUVZY SPOTLIGHT"}</span><h1>{"Featured Spotlight"}</h1></header>
    <article className="spotlight-girl-info"><p>{"Featured Spotlight for girls is chosen by the LUVZY team. Keep your profile complete and active to be picked."}</p><Link to="/home" className="btn primary">{"Back to Home"}</Link></article>
    {!loading && error && <div className="spotlight-error" role="alert"><p>{error}</p><button type="button" className="btn outline" onClick={() => void loadPage()}>{"Retry"}</button></div>}
    {!loading && bookings.length > 0 && historySection}
  </section>;

  return <section className="page spotlight-page">
    <header className="spotlight-heading"><span className="spotlight-mark"><Sparkles size={25} /></span><span className="eyebrow">{"LUVZY SPOTLIGHT"}</span><h1>{"Featured Spotlight"}</h1><p>{"Stand out. Get noticed. Make more connections."}</p></header>
    <ul className="spotlight-benefits"><li>{"Increased profile visibility"}</li><li>{"Featured placement on each booked day"}</li><li>{"Choose your promotion dates"}</li><li>{"Featured profile badge"}</li><li>{"Pay with Luvzy Coins"}</li></ul>
    {error && !settings ? <div className="spotlight-error" role="alert"><p>{error}</p><button type="button" className="btn outline" onClick={() => void loadPage()}>{"Retry"}</button></div> : <MaybeSkeleton skeleton={loading} label="Loading your profile and available dates"><>
      {profile && <article className="spotlight-preview"><span className="eyebrow">{"YOUR PROFILE PREVIEW"}</span><div className="spotlight-preview-card">{profile.photo ? <img src={profile.photo} alt={t('spotlight.photo_alt', { name: profile.name })} /> : <div className="spotlight-no-photo" aria-label={"No profile photo uploaded"}><UsersRound size={30} /></div>}<div><span className="spotlight-preview-badge"><Sparkles size={14} /> {"Featured Spotlight"}</span><h2>{profile.name}{profile.age ? `, ${profile.age}` : ''}</h2><p>{profile.city || "Location not set"}</p><p className="spotlight-preview-bio">{profile.bio || "Your profile introduction will appear here."}</p></div></div></article>}
      {settings?.visible ? <div className="spotlight-content-grid"><section className="spotlight-calendar-panel"><div className="spotlight-section-heading"><div><span className="eyebrow">{"BOOK YOUR DATES"}</span><h2>{"Choose your Spotlight days"}</h2></div></div>
        <div className="spotlight-pricing" role="group" aria-label={"Pricing"}><span className="spotlight-pricing-title">{"Pricing"}</span><ul>
          <li><span>{"1 day"}</span><strong>{`${formatNumber(settings.pricing.one_day)} coins`}</strong></li>
          <li><span>{"3 days"}</span><strong>{`${formatNumber(settings.pricing.three_day)} coins`}</strong></li>
          <li><span>{"7 days"}</span><strong>{`${formatNumber(settings.pricing.seven_day)} coins`}</strong></li>
          <li><span>{"Custom"}</span><strong>{`${formatNumber(settings.pricing.custom_per_day)} coins/day`}</strong></li></ul>
          <p>{`Book ${settings.minimum_days} to ${settings.maximum_days} days. Pick separate dates or consecutive days.`}</p></div>
        <div className="spotlight-week-bar"><button type="button" className="spotlight-week-btn" disabled={weekOffset === 0} onClick={() => setWeekOffset((week) => Math.max(0, week - 1))}><ChevronLeft size={16} aria-hidden="true" />{"Previous"}</button><span className="spotlight-week-label" aria-live="polite">{weekLabel}</span><button type="button" className="spotlight-week-btn" onClick={() => setWeekOffset((week) => week + 1)} disabled={datesForWeek[6] >= lastDate}>{"Next"}<ChevronRight size={16} aria-hidden="true" /></button></div>
        <div className="spotlight-date-grid">{datesForWeek.map((date) => {
          const status = availabilityMap.get(date) ?? 'available';
          const disabled = !settings?.enabled || !settings.visible || status !== 'available';
          const chosen = selectedDates.includes(date);
          return <button key={date} type="button" aria-pressed={chosen} disabled={disabled} onClick={() => toggleDate(date)} className={`spotlight-date${chosen ? ' selected' : ''}${disabled ? ' unavailable' : ''}${date === today ? ' today' : ''}`}><em className="spotlight-date-today">{date === today ? "Today" : ''}</em><small>{formatCalendarDate(date, locale, { weekday: 'short' })}</small><strong>{formatCalendarDate(date, locale, { day: 'numeric', month: 'short' })}</strong><span>{chosen && <Check size={12} aria-hidden="true" />}{dayLabel(status, chosen)}</span></button>;
        })}</div>
        {limitNote && <p role="status" className="spotlight-limit-note">{limitNote}</p>}
        <label className="spotlight-date-search">{"Jump to a date"}<input type="date" min={today} max={lastDate} onChange={(event) => jumpToDate(event.target.value)} /></label>
        <p className="spotlight-calendar-hint">{"Boys’ and girls’ availability is reserved independently."}</p>
      </section>
      <aside className="spotlight-summary"><span className="eyebrow">{"BOOKING SUMMARY"}</span><h2>{"Your Spotlight"}</h2>{selectedDates.length ? <><div className="spotlight-selected-head"><span>{`${selectedDates.length} ${selectedDates.length === 1 ? 'date' : 'dates'} selected`}</span><button type="button" className="spotlight-clear" onClick={clearDates}>{"Clear all"}</button></div><ul>{selectedDates.map((date) => <li key={date}><CalendarDays size={15} /><span>{formatCalendarDate(date, locale, { dateStyle: 'medium' })}</span><button type="button" aria-label={`Remove ${formatCalendarDate(date, locale, { dateStyle: 'medium' })}`} onClick={() => removeDate(date)}><X size={14} aria-hidden="true" /></button></li>)}</ul></> : <p className="spotlight-summary-empty">{"Select one or more available dates to see your total."}</p>}
        <div className="spotlight-summary-line"><span>{"Duration"}</span><strong>{t('spotlight.duration_days', { count: selectedDates.length, days: quote?.day_count ?? selectedDates.length })}</strong></div><div className="spotlight-summary-line"><span>{"Package"}</span><strong>{packageLabel(quote?.package)}</strong></div><div className="spotlight-summary-line"><span>{"Daily rate"}</span><strong>{quote ? t('spotlight.rate_per_day', { rate: formatNumber(quote.daily_rate) }) : '—'}</strong></div>{quote && quote.discount_coins > 0 && <div className="spotlight-summary-line"><span>{"Package discount"}</span><strong>{t('spotlight.discount_amount', { coins: formatNumber(quote.discount_coins) })}</strong></div>}<div className="spotlight-summary-line"><span>{"Coin balance"}</span><strong>{walletBalance === null ? '—' : formatNumber(walletBalance)}</strong></div><div className="spotlight-summary-total"><span>{"Total"}</span><strong>{quote ? t('spotlight.coins_amount', { coins: formatNumber(quote.coins) }) : '—'}</strong></div><div className="spotlight-summary-line"><span>{"Remaining after purchase"}</span><strong>{quote && !short ? formatNumber(quote.remaining_balance) : '—'}</strong></div>
        {quote && short && <div role="alert" className="spotlight-insufficient"><strong>{"Not enough coins to activate your Spotlight."}</strong><p>{t('spotlight.insufficient_detail', { required: formatNumber(quote.coins), current: formatNumber(quote.balance), missing: formatNumber(quote.missing_coins) })}</p>{paymentsEnabled ? <Link className="spotlight-get-coins" to="/wallet">{"Get coins"}</Link> : <p>{"Coin top-up is not available in this account yet."}</p>}</div>}
        {error && settings && <p role="alert" className="spotlight-error-text">{error}</p>}
        {!settings?.enabled && <p className="spotlight-error-text">{"New Spotlight bookings are temporarily disabled."}</p>}
        <button type="button" className="btn primary spotlight-buy" disabled={!quote || submitting || !settings?.enabled || !settings.visible || quote.missing_coins > 0 || selectedDates.length < minimumDays} onClick={requestBuy}>{submitting ? "Activating…" : "Activate Spotlight"}</button>
        {disabledReason && settings?.enabled && <p className="spotlight-buy-reason">{disabledReason}</p>}
        <p className="spotlight-summary-policy">{settings?.cancellation_policy}</p>
      </aside></div> : <p className="spotlight-summary-empty">{"Spotlight bookings are currently hidden. Your existing bookings remain available below."}</p>}
      {historySection}
    </></MaybeSkeleton>}
    {confirmOpen && quote && <ConfirmSpotlightDialog dates={selectedDates.map((date) => formatCalendarDate(date, locale, { dateStyle: 'medium' }))} coins={formatNumber(quote.coins)} onConfirm={() => void buy()} onCancel={() => setConfirmOpen(false)} />}
  </section>;
}
