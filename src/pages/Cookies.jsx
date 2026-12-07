import { Link } from 'react-router-dom';
import { openPrivacyChoices } from '../utils/privacyChoices';
import { OPERATOR, LAST_UPDATED } from '../data/operator';
import './Legal.css';
import KineticText from '../components/KineticText';

export default function Cookies() {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <p className="legal-kicker">APEX WIKI &amp; VALUES</p>
        <KineticText as="h1" text="Cookie & storage notice" />
        <p className="legal-lead">A plain-language list of what is stored on your device and how to control it.</p>
        <p className="legal-updated">Last updated {LAST_UPDATED}</p>
      </header>

      <section className="legal-section">
        <h2>1. Advertising and third-party storage</h2>
        <p>AdsTerra scripts or frames may load automatically on allow-listed content routes on the public site and Test Realm. The provider may receive request/device information or use storage under its own policies. Privacy choices controls optional on-device statistics only, not ads. APEX does not operate analytics or visitor profiles, and does not load third-party fonts, images or time services; public browsing needs no account.</p>
      </section>

      <section className="legal-section">
        <h2>2. What is stored (essential)</h2>
        <p>Browser <code>localStorage</code> / <code>sessionStorage</code> and a service-worker cache are used for: your theme and accessibility settings, offline assets, game and achievement progress, and (for editors only) a short-lived, tab-scoped session. These are strictly necessary to run the site as you configured it and do not require consent.</p>
        <p>We use <code>sessionStorage</code> for editor credentials so they are never persisted beyond the browser tab and expire automatically. Editor secrets are not placed in <code>localStorage</code>.</p>
      </section>

      <section className="legal-section">
        <h2>3. Optional storage (consent required)</h2>
        <p>Optional on-device visit and search statistics are <strong>off by default</strong> and are written only after you opt in. Privacy choices applies only to those statistics. AdsTerra scripts or frames may load automatically on eligible routes.</p>
        <div className="legal-actions"><button type="button" onClick={openPrivacyChoices}>Change privacy choices</button></div>
      </section>

      <section className="legal-section">
        <h2>4. Withdrawing consent and deleting data</h2>
        <p>Use “Privacy choices” in the footer to change optional local statistics. Rejecting statistics removes optional usage and recent-search history but keeps game progress. It does not control AdsTerra requests. Your browser’s site-data controls may offer controls for cookies or storage set by a third party. The <Link to="/privacy">Privacy policy</Link> includes a “Clear this app’s local data” action and explains its limits.</p>
      </section>

      <section id="third" className="legal-section">
        <h2>5. Third parties</h2>
        <p>GitHub Pages and Cloudflare receive ordinary network information needed to deliver the site. AdsTerra scripts or frames may load automatically on allow-listed content routes on both the public site and Test Realm, and the provider may receive request/device information under its own policies. The native format loads a provider script in the page; banner formats use sandboxed frames. Privacy choices does not disable ads. See the <Link to="/privacy">Privacy policy</Link> for details.</p>
      </section>

      <section className="legal-section">
        <h2>6. Contact</h2>
        <p>Questions about cookies or storage: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>. We answer within {OPERATOR.sla}. See also the <Link to="/terms">Terms of use</Link>.</p>
      </section>
    </main>
  );
}
