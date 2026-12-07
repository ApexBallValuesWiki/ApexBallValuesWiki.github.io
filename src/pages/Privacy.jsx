import { Link } from 'react-router-dom';
import { useState } from 'react';
import { clearApexLocalData, openPrivacyChoices } from '../utils/privacyChoices';
import { OPERATOR, LAST_UPDATED } from '../data/operator';
import './Legal.css';
import KineticText from '../components/KineticText';

const External = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>;
// Re-export keeps the other legal pages' existing imports working.
export { OPERATOR, LAST_UPDATED } from '../data/operator';

export default function Privacy() {
  const [cleared, setCleared] = useState(false);
  function clearLocal() {
    if (!window.confirm('Clear this site’s saved settings, game progress, local statistics, and editor session on this device? This cannot be undone.')) return;
    clearApexLocalData();
    setCleared(true);
  }

  return (
    <main className="legal-page">
      <header className="legal-header">
        <p className="legal-kicker">APEX WIKI &amp; VALUES</p>
        <KineticText as="h1" text="Privacy policy" />
        <p className="legal-lead">What this site collects, why, who is responsible, and how to exercise your rights.</p>
        <p className="legal-updated">Last updated {LAST_UPDATED}</p>
      </header>
      <nav className="legal-index" aria-label="On this page">
        <a href="#operator">Operator</a><a href="#data">What we collect</a><a href="#services">Services</a><a href="#storage">Cookies &amp; storage</a><a href="#ads">Advertising</a><a href="#children">Children</a><a href="#retention">Retention</a><a href="#transfers">Transfers</a><a href="#rights">Your rights</a>
      </nav>

      <section id="operator" className="legal-section">
        <h2>1. Who is responsible</h2>
        <p>Apex WIKI &amp; Values is an unofficial, independently operated, fan-made companion for the Roblox experience Ball Tower Defense. It is not affiliated with, endorsed by, or sponsored by Roblox Corporation, Cash Grab Studios, or the game’s creators.</p>
        <p><strong>Controller / operator:</strong> {OPERATOR.name} — {OPERATOR.entity}, based in {OPERATOR.jurisdiction}. No physical postal address is published; please use the private contact channel below. Where a legal formality requires a guardian’s involvement it is handled privately and does not change who operates the site.</p>
        <p><strong>Private contact for privacy, parental, copyright and removal requests:</strong> <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>. This mailbox is monitored by the operator. Do not post personal information in public bug reports or community channels.</p>
        <p><strong>Response time:</strong> we acknowledge requests immediately and answer every request within <strong>{OPERATOR.sla}</strong>, free of charge, worldwide. This single deadline is applied to all visitors regardless of where they live.</p>
      </section>

      <section id="data" className="legal-section">
        <h2>2. What we collect</h2>
        <p><strong>APEX does not require public visitors to create accounts or submit personal details.</strong> It does not operate analytics or visitor profiles. Optional on-device visit statistics are off by default and stay in your browser. AdsTerra requests may load automatically on eligible content routes; the provider may receive ordinary network and device/browser information needed to return an ad, under its own policies.</p>
        <p>Site images, fonts, stylesheets and scripts are served from this site’s hosting. Links to Roblox, Discord, YouTube and other sites load only when you choose to open them, and those services have their own policies.</p>
        <p><strong>From editors:</strong> the small team that maintains values uses an email address and a secret passcode held in Cloudflare KV. Editor sessions are short-lived and scoped to the browser tab. Editor identifiers are stripped from all publicly served data.</p>
      </section>

      <section id="services" className="legal-section">
        <h2>3. Hosting and service providers</h2>
        <p>The site is hosted on GitHub Pages. The shared values and WIKI database is served by a Cloudflare Worker with a KV namespace. When your browser loads any page, those providers necessarily receive ordinary network information such as IP address, request time, user agent and the requested resource, and apply their own security and log-retention practices.</p>
        <p>APEX does not operate analytics, profiling or data-broker services. AdsTerra provides display ads that may load automatically on eligible content routes; the provider may process information accompanying an ad request according to its own policies. The site does not use WorldTimeAPI, TimeAPI.io, Google Fonts, or third-party image hosts.</p>
        <p>One shared database serves both the public site and the Test Realm, so a value published by an editor on the Test Realm appears for production visitors. That database contains game values, unit descriptions and structured, non-identifying issue reports — not visitor profiles.</p>
      </section>

      <section id="storage" className="legal-section">
        <h2>4. Cookies, consent and on-device storage</h2>
        <p>Essential browser storage and the service-worker cache support your appearance and accessibility settings, offline assets, and game/achievement progress. Optional visit and search statistics are off until you opt in and stay on your device.</p>
        <p>AdsTerra scripts or frames may load automatically on eligible content routes. This site’s Privacy choices panel controls optional on-device statistics only; it does not turn ads off. The provider may use or process information or storage according to its own policies. Browser settings may offer additional controls, but this site cannot recall a request already sent or erase records held by a third party.</p>
        <p>APEX does not operate visitor analytics or profiling. We do not sell a visitor profile because we do not create one. See the advertising section below for details about the separate ad service.</p>
        <div className="legal-actions">
          <button type="button" onClick={openPrivacyChoices}>Change privacy choices</button>
          <button type="button" onClick={clearLocal}>Clear this app’s local data</button>
        </div>
        {cleared && <p className="legal-feedback" role="status">APEX-prefixed local and session storage was cleared where available. Refresh to apply. This does not erase server records or all browser caches.</p>}
        <p>Use your browser’s site-data controls to remove cookies, service-worker caches or storage. Clearing affects this browser/device only. Read the <Link to="/cookies">Cookie notice</Link> for details.</p>
      </section>

      <section id="ads" className="legal-section">
        <h2>5. Advertising</h2>
        <p><strong>AdsTerra</strong> placements load automatically on allow-listed content routes on the public site (<code>apexballvalueswiki.github.io</code>) and Test Realm (<code>zenithvalues.github.io</code>) when live maintenance status is confirmed clear. The native format loads a provider script in the page; banner formats use sandboxed frames. Ads are excluded from legal, contact, theme-editor, and admin routes. The Privacy choices panel does not control advertising.</p>
        <p>AdsTerra is a third-party provider; review its own privacy terms for details of its processing. APEX does not operate a consent-management platform for advertising. The provider may receive request/device information when an ad loads, under its own policies.</p>
        <p>See <Link to="/about">About this site</Link> and the <Link to="/cookies">Cookie notice</Link> for more detail.</p>
      </section>

      <section id="children" className="legal-section">
        <h2>6. Children and families</h2>
        <p>This site is for a mixed-age audience that includes children and teenagers. Public browsing needs no account or free-text submission. Optional statistics are off by default, but AdsTerra ads may load automatically on eligible routes. The site does not perform age verification; a parent or guardian should review the provider’s own policies and help a child with external links to Roblox, Discord and YouTube.</p>
        <p>AdsTerra is a third-party service, and its handling or targeting practices are governed by its own policies; APEX cannot control what the provider does with a request after it is sent. Parents or guardians may contact us about information they believe was submitted, using the private address above.</p>
        <p>We comply with Brazil’s LGPD (including Article 14 and the ECA Digital rules on the best interests of children and adolescents), the U.S. COPPA Rule, and applicable U.S. state privacy laws. We do not knowingly collect personal information from a child under 13 (U.S.) or a child under 12 (Brazil). If you believe such information was sent to us, contact us and we will delete it.</p>
      </section>

      <section id="retention" className="legal-section">
        <h2>7. Retention</h2>
        <p>On-device settings and progress remain until you clear them or your browser removes them. Structured, non-identifying issue reports and editor records in the shared database are kept only while needed to operate and audit the wiki, then removed or archived. Server and hosting logs are retained according to GitHub’s and Cloudflare’s own policies. A rollback snapshot of the previous database version is kept for recovery and is overwritten on the next change.</p>
      </section>

      <section id="transfers" className="legal-section">
        <h2>8. International transfers</h2>
        <p>GitHub and Cloudflare may process network information in countries other than yours, including the United States, under their own policies and safeguards. AdsTerra may also process information from an ad request under its own terms. APEX does not create visitor profiles or control the providers’ subsequent processing.</p>
      </section>

      <section id="rights" className="legal-section">
        <h2>9. Your rights and how to complain</h2>
        <p>Under the LGPD, the GDPR/UK GDPR, COPPA and applicable U.S. state laws you may have the right to confirm whether data is processed, access it, correct it, delete it, restrict or object to processing, receive a portable copy, withdraw consent, and not be discriminated against for exercising a right. These rights are subject to applicable law and identity verification.</p>
        <p>To exercise any right, email <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> with the subject “Privacy request”. We answer within {OPERATOR.sla}. You may also complain to the Brazilian ANPD, the UK ICO, your EEA supervisory authority, the U.S. FTC, or your state attorney general.</p>
        <p>See also the <Link to="/terms">Terms of use</Link>, the <Link to="/cookies">Cookie notice</Link> and the <Link to="/disclaimer">Fan-content &amp; IP disclaimer</Link>.</p>
      </section>
    </main>
  );
}
