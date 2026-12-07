import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  getPrivacyChoice,
  savePrivacyChoice,
  PRIVACY_OPEN_EVENT,
} from '../utils/privacyChoices';
import './PrivacyChoices.css';

// This control applies only to optional on-device statistics. AdsTerra is
// disclosed separately and is not controlled by these statistics settings.
export default function PrivacyChoices() {
  const [open, setOpen] = useState(() => getPrivacyChoice()?.version !== 3);
  const [customize, setCustomize] = useState(false);
  const [localStats, setLocalStats] = useState(() => getPrivacyChoice()?.localStats ?? false);

  useEffect(() => {
    const root = document.documentElement;
    if (open) root.dataset.privacyBanner = 'open';
    else delete root.dataset.privacyBanner;
    return () => { delete root.dataset.privacyBanner; };
  }, [open]);

  useEffect(() => {
    const show = () => {
      setLocalStats(getPrivacyChoice()?.localStats ?? false);
      setCustomize(true);
      setOpen(true);
    };
    window.addEventListener(PRIVACY_OPEN_EVENT, show);
    return () => window.removeEventListener(PRIVACY_OPEN_EVENT, show);
  }, []);

  if (!open || typeof document === 'undefined') return null;

  function choose(nextLocalStats) {
    savePrivacyChoice({ localStats: nextLocalStats });
    setLocalStats(Boolean(nextLocalStats));
    setCustomize(false);
    setOpen(false);
  }

  return createPortal(
    <section className="privacy-choice" aria-labelledby="privacy-choice-title" aria-describedby="privacy-choice-description" role="dialog" aria-modal="false">
      <div className="privacy-choice-copy">
        <h2 id="privacy-choice-title">Your privacy choices</h2>
        <p id="privacy-choice-description">
          Optional on-device visit statistics are off by default. This choice controls statistics only. AdsTerra ads may load automatically on eligible content routes on both realms; this panel does not turn advertising off. See the Privacy and Cookie notices for details.
        </p>
        {customize && (
          <div className="privacy-choice-options" style={{ display: 'grid', gap: 8, margin: '10px 0' }}>
            <label style={{ fontSize: '0.8rem', display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={localStats} onChange={(event) => setLocalStats(event.target.checked)} />
              Optional on-device visit statistics
            </label>
          </div>
        )}
        <Link to="/privacy" onClick={() => setOpen(false)}>Privacy notice</Link>
        {' · '}
        <Link to="/cookies" onClick={() => setOpen(false)}>Cookie notice</Link>
        {' · '}
        <Link to="/terms" onClick={() => setOpen(false)}>Terms</Link>
        {' · '}
        <Link to="/about" onClick={() => setOpen(false)}>About</Link>
        {' · '}
        <Link to="/contact" onClick={() => setOpen(false)}>Contact</Link>
      </div>
      <div className="privacy-choice-actions">
        <button type="button" onClick={() => choose(false)}>Reject statistics</button>
        {customize ? (
          <button type="button" onClick={() => choose(localStats)}>Save statistics choice</button>
        ) : (
          <button type="button" onClick={() => setCustomize(true)}>Customize</button>
        )}
        <button type="button" onClick={() => choose(true)}>Enable statistics</button>
      </div>
    </section>,
    document.body,
  );
}
