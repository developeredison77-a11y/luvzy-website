import { Link } from 'react-router-dom';
import { Wrench } from 'lucide-react';
import { useAppStatusStore } from '../services/appStatus';
import './app-status.css';

const DEFAULT_TITLE = "We'll be right back";
const DEFAULT_DESCRIPTION = 'LUVZY is down for maintenance. We are making things better and will be back shortly.';
const DEFAULT_RESTORE = 'This page updates by itself as soon as LUVZY is back.';

/** Full-screen page shown instead of the whole website while an admin has switched website maintenance on. */
export default function MaintenancePage({ signedIn, signingOut, onSignOut }: { signedIn: boolean; signingOut: boolean; onSignOut: () => void }) {
  const { title, description, restoreMessage } = useAppStatusStore((state) => state.maintenance);
  return <main id="main" className="luvzy-maintenance" tabIndex={-1} aria-labelledby="luvzy-maintenance-title">
    <section className="luvzy-maintenance-card">
      <img className="luvzy-maintenance-logo" src="/images/luvzy_logo.webp" width={606} height={169} alt="LUVZY · Meet, Talk, Connect" />
      <span className="luvzy-maintenance-icon" aria-hidden="true"><Wrench size={30} /></span>
      <h1 id="luvzy-maintenance-title">{title ?? DEFAULT_TITLE}</h1>
      <p className="luvzy-maintenance-text">{description ?? DEFAULT_DESCRIPTION}</p>
      <p className="luvzy-maintenance-restore" role="status">{restoreMessage ?? DEFAULT_RESTORE}</p>
      {signedIn && <button type="button" className="btn outline luvzy-maintenance-logout" onClick={onSignOut} disabled={signingOut}>{signingOut ? 'Logging out...' : 'Log out'}</button>}
      <nav className="luvzy-maintenance-links" aria-label="Legal and account">
        <Link to="/terms">Terms</Link><Link to="/privacy-policy">Privacy</Link><Link to="/delete-account">Delete account</Link>
      </nav>
    </section>
  </main>;
}
