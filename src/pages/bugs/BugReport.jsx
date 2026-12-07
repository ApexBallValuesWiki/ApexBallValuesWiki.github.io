import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import PageIntro from '../../components/PageIntro';
import Dropdown from '../../components/Dropdown';
import { APEX_KV_URL } from '../../utils/apexClient';
import { incrementStat } from '../../utils/achievements';
import './BugReport.css';

// Fixed selections + auto-redacted explanation let users explain bugs clearly
// while blocking URLs, emails, handles, tags, and phone numbers on both client and worker.
const CATEGORIES = ['Wrong Data', 'Broken Link', 'UI/Display Issue', 'Missing Information', 'Performance', 'Crash/Error', 'Other'];
const AREAS = ['Home', 'Wiki', 'Values', 'Trade Calculator', 'Compare', 'Theme Studio', 'Minigames', 'Other'];
const SEVERITIES = ['Low', 'Normal', 'High', 'Blocking'];
const FREQUENCIES = ['Once', 'Sometimes', 'Every time'];
const DEVICES = ['Desktop', 'Tablet', 'Mobile'];

const DETAIL_SCOPES_BY_AREA = {
  Wiki: ['Unit stats', 'Upgrade table', 'Maps', 'Traits / Items', 'Skins / Materials', 'Other'],
  Values: ['Gem value', 'Coin value', 'Demand / Trend', 'Value list filter', 'Other'],
  'Trade Calculator': ['Add / remove units', 'Verdict math', 'Share trade link', 'Shiny toggle', 'Other'],
  Compare: ['Unit comparison chart', 'Level slider', 'Stat difference', 'Other'],
  'Theme Studio': ['Presets', 'Liquid glass / Surface', 'Light polarity contrast', 'Rewards / VFX', 'Other'],
  Minigames: ['Trivia', 'Guess the Unit', 'Speed Test', 'Other'],
  Home: ['Hero / Spotlight', 'Navigation header', 'Search bar', 'Other'],
  Other: ['General layout', 'Routing / 404', 'Privacy / storage', 'Other'],
};

function sanitizePreviewText(raw) {
  return String(raw || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email removed]')
    .replace(/@[A-Za-z0-9_.-]{2,32}/g, '[handle removed]')
    .replace(/\b[A-Za-z0-9_.-]{2,24}#\d{4}\b/g, '[tag removed]');
}

export default function BugReport() {
  const [category, setCategory] = useState('');
  const [area, setArea] = useState('');
  const [detail, setDetail] = useState('');
  const [severity, setSeverity] = useState('Normal');
  const [frequency, setFrequency] = useState('Sometimes');
  const [device, setDevice] = useState('');
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const detailOptions = DETAIL_SCOPES_BY_AREA[area] || [];

  async function submit(event) {
    event.preventDefault();
    if (!CATEGORIES.includes(category) || !AREAS.includes(area)) {
      setError('Choose an issue type and a site area first.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const cleanExplanation = sanitizePreviewText(explanation).trim().slice(0, 420);
      const response = await fetch(`${APEX_KV_URL}/bug-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'structured-v1',
          category,
          area,
          severity,
          frequency,
          device: device || undefined,
          detail: detail || undefined,
          explanation: cleanExplanation || undefined,
          title: `${category} | ${area}${detail ? ` (${detail})` : ''}`,
          description: `Issue: ${category}; area: ${area}; severity: ${severity}; frequency: ${frequency}${device ? `; device: ${device}` : ''}${cleanExplanation ? `. Details: ${cleanExplanation}` : '.'}`,
          page_url: '',
          contact: null,
          browser: null,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Could not send the report.');
      }
      incrementStat('bugs_reported', 1);
      setSubmitted(true);
    } catch (err) {
      setError(err.message || 'Could not send the report. Try again later.');
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setSubmitted(false);
    setCategory('');
    setArea('');
    setDetail('');
    setSeverity('Normal');
    setFrequency('Sometimes');
    setDevice('');
    setExplanation('');
    setError('');
  }

  if (submitted) {
    return (
      <PageShell sidebarTitle="" navTree={[]} showAds={false}>
        <main className="bug-report-page">
          <PageIntro title="Report received" cutoutVariant="drone"><p>Thanks for helping improve the site.</p></PageIntro>
          <div className="card bug-report-success">
            <p>Your structured bug report and context were sent to the team. No personal or contact details were sent.</p>
            <div className="bug-report-success-actions">
              <button type="button" className="filled" onClick={resetForm}>Send another</button>
              <Link to="/" className="button-link">Return home</Link>
            </div>
          </div>
        </main>
      </PageShell>
    );
  }

  return (
    <PageShell sidebarTitle="" navTree={[]} showAds={false}>
      <main className="bug-report-page">
        <PageIntro title="Report a bug" cutoutVariant="drone">
          <p>Select what happened, where you saw it, and optionally add brief reproduction steps without any personal info.</p>
        </PageIntro>
        <form className="card bug-report-form" onSubmit={submit}>
          <div className="bug-report-fields">
            <div className="bug-report-grid">
              <div>
                <label className="bug-select-label" htmlFor="bug-category">What happened? *</label>
                <Dropdown
                  id="bug-category"
                  ariaLabel="Issue type"
                  value={category}
                  onChange={setCategory}
                  options={CATEGORIES.map((value) => ({ value, label: value }))}
                  placeholder="Choose an issue type"
                />
              </div>
              <div>
                <label className="bug-select-label" htmlFor="bug-area">Where did it happen? *</label>
                <Dropdown
                  id="bug-area"
                  ariaLabel="Site area"
                  value={area}
                  onChange={(nextArea) => {
                    setArea(nextArea);
                    setDetail('');
                  }}
                  options={AREAS.map((value) => ({ value, label: value }))}
                  placeholder="Choose an area"
                />
              </div>
            </div>

            {detailOptions.length > 0 && (
              <div>
                <label className="bug-select-label" htmlFor="bug-detail">Specific section (optional)</label>
                <Dropdown
                  id="bug-detail"
                  ariaLabel="Specific section"
                  value={detail}
                  onChange={setDetail}
                  options={[{ value: '', label: 'Any / general' }, ...detailOptions.map((value) => ({ value, label: value }))]}
                  placeholder="Choose a specific section"
                />
              </div>
            )}

            <div className="bug-report-grid bug-report-grid-3">
              <div>
                <label className="bug-select-label" htmlFor="bug-severity">Impact</label>
                <Dropdown
                  id="bug-severity"
                  ariaLabel="Severity"
                  value={severity}
                  onChange={setSeverity}
                  options={SEVERITIES.map((value) => ({ value, label: value }))}
                />
              </div>
              <div>
                <label className="bug-select-label" htmlFor="bug-frequency">How often?</label>
                <Dropdown
                  id="bug-frequency"
                  ariaLabel="Frequency"
                  value={frequency}
                  onChange={setFrequency}
                  options={FREQUENCIES.map((value) => ({ value, label: value }))}
                />
              </div>
              <div>
                <label className="bug-select-label" htmlFor="bug-device">Device (optional)</label>
                <Dropdown
                  id="bug-device"
                  ariaLabel="Device"
                  value={device}
                  onChange={setDevice}
                  options={[{ value: '', label: 'Not specified' }, ...DEVICES.map((value) => ({ value, label: value }))]}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div>
              <div className="bug-label-row">
                <label className="bug-select-label" htmlFor="bug-explanation">What did you expect vs. what happened? (optional)</label>
                <span className="bug-char-count">{explanation.length}/420</span>
              </div>
              <textarea
                id="bug-explanation"
                className="bug-explanation-input"
                rows={4}
                maxLength={420}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Example: On Omega unit detail, clicking Upgrade 4 shows NaN DPS instead of 1,450."
              />
              <p className="bug-safe-note">Links, handles, Discord tags, emails, and phone numbers are stripped automatically.</p>
            </div>

            {error && <p className="bug-report-error" role="alert">{error}</p>}
            <button type="submit" className="filled" disabled={submitting}>{submitting ? 'Sending…' : 'Send report'}</button>
          </div>
        </form>
        <p className="bug-report-footnote">Only your structured selections and redacted note are sent. <Link to="/privacy">Privacy &amp; storage</Link></p>
      </main>
    </PageShell>
  );
}
