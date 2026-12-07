import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { fetchActiveAnnouncements, fetchWorkerInfo, fetchWorkerVersion } from '../../utils/apexClient';
import { EXPECTED_WORKER_VERSION } from '../../config/workerVersion';
import ThemeCutout from '../ThemeCutout';
import KineticText from '../KineticText';
import AdminGuide from './AdminGuide';
import AdminTeamPanel from './AdminTeamPanel';
import CollapsiblePanel from './CollapsiblePanel';
import { BUILD_STAMP } from '../../generated/buildStamp.js';
import { quotaState } from '../../utils/kvQuota';
import { listPublishes } from '../../utils/publishOutbox';

const EDIT_ICONS = { values: '💰', wiki: '📖', map: '🗺️', crate: '📦', material: '🧪', skin: '🎨', system: '⚙️' };

export default function AdminDashboard({
  stats, wikiCount, shinyCount, edits24h, role,
  wikiAllowed, valueAllowed, maintenance, onToggleMaintenance,
  recentEdits, onNavigate,
}) {
  const canManage = role === 'owner' || role === 'admin';
  // Cloudflare free plan: 1,000 KV writes/day. Every publish costs ~4 of them
  // (a full bundle publish costs more), so this meter is what stops an editor
  // from discovering the limit by getting a failed save.
  const budget = quotaState();
  const queued = listPublishes().length;
  const [announcementCount, setAnnouncementCount] = useState(null);
  const [worker, setWorker] = useState({ version: null, loading: true });
  const [batchLive, setBatchLive] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchWorkerVersion()
      .then((v) => { if (alive) setWorker({ version: v, loading: false }); })
      .catch(() => { if (alive) setWorker({ version: null, loading: false }); });
    return () => { alive = false; };
  }, []);

  // Is the deployed worker new enough to accept ONE commit for many rows? A
  // stale worker silently falls back to one publish per row, which is the exact
  // thing that burns the 1,000/day allowance — so say it out loud.
  useEffect(() => {
    let alive = true;
    fetchWorkerInfo()
      .then((info) => { if (alive) setBatchLive(info.capabilities.includes('batch-commit')); })
      .catch(() => { if (alive) setBatchLive(null); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    fetchActiveAnnouncements()
      .then((list) => { if (alive) setAnnouncementCount(Array.isArray(list) ? list.length : 0); })
      .catch(() => {});
    const onUpdated = () =>
      fetchActiveAnnouncements()
        .then((list) => { if (alive) setAnnouncementCount(Array.isArray(list) ? list.length : 0); })
        .catch(() => {});
    window.addEventListener('apex-announcements-updated', onUpdated);
    return () => {
      alive = false;
      window.removeEventListener('apex-announcements-updated', onUpdated);
    };
  }, []);

  return (
    <div className="admin-dashboard-shell">
      {/* Plain-language welcome. The old "Mission Control" banner used jargon
          a first-time editor could not act on; the guide below does the teaching. */}
      <motion.section
        className="admin-hero-banner card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      >
        <ThemeCutout variant="overlord" floating className="admin-hero-cutout" />
        <div className="admin-hero-copy">
          <span className="admin-kicker">WELCOME TO THE EDITOR</span>
          <KineticText as="h2" text="Edit what visitors see" />
          <p className="admin-muted">
            Changes you save here appear on both the Test Realm and the live site within about a minute. Pick a section below, find a unit, edit it, and press Save.
          </p>
        </div>
        <div className="admin-quick-actions">
          {valueAllowed && (
            <button type="button" className="admin-quick-btn primary" onClick={() => onNavigate('values')} title="Change trade values, demand and scarcity">
              💰 Edit values
            </button>
          )}
          {wikiAllowed && (
            <button type="button" className="admin-quick-btn" onClick={() => onNavigate('wiki')} title="Change unit stats, descriptions and images">
              📖 Edit WIKI
            </button>
          )}
          {wikiAllowed && (
            <button type="button" className="admin-quick-btn" onClick={() => onNavigate('create')} title="Add a brand-new unit, map, crate or material">
              ✨ Add new
            </button>
          )}
          <button type="button" className="admin-quick-btn" onClick={() => onNavigate('logs')} title="See who changed what, and restore older values">
            🕒 Change history
          </button>
          {canManage && (
            <button type="button" className="admin-quick-btn" onClick={() => onNavigate('announcements')} title="Show a banner message on the site">
              📢 Site banner
            </button>
          )}
          {canManage && (
            <button type="button" className="admin-quick-btn" onClick={() => onNavigate('bot')} title="Configure the 24/7 Discord Gateway bot, honeypot and FAQ rules">
              🤖 Bot Dashboard
            </button>
          )}
        </div>
      </motion.section>

      <AdminGuide role={role} valueAllowed={valueAllowed} wikiAllowed={wikiAllowed} />
      <CollapsiblePanel
        title="Team & access"
        icon="👥"
        subtitle="Invite, rename, re-role or remove accounts — and edit Shiny O/C ranks"
        defaultOpen
      >
        <AdminTeamPanel role={role} />
      </CollapsiblePanel>

      {/* Telemetry Stat Grid */}
      <motion.div
        className="admin-dashboard"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06, duration: 0.26 }}
      >
        <div className="admin-stat-card admin-stat-featured">
          <div className="admin-stat-icon">🕒</div>
          <div className="admin-stat-value">{edits24h ?? '—'}</div>
          <div className="admin-stat-label" title="Counted from the latest 200 shared changes; older entries may not be included.">Recent shared changes (24h)</div>
          <p className="admin-stat-note">Live pulse of the last 200 shared edits across values and WIKI.</p>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-icon">⚔️</div>
          <div className="admin-stat-value">{stats.units}</div>
          <div className="admin-stat-label">Total Units</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-icon">💰</div>
          <div className="admin-stat-value">{stats.values}</div>
          <div className="admin-stat-label">Value Overrides</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-icon">📖</div>
          <div className="admin-stat-value">{wikiCount}</div>
          <div className="admin-stat-label">WIKI Overrides</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-icon">🌟</div>
          <div className="admin-stat-value">{shinyCount}</div>
          <div className="admin-stat-label">Shiny Units</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-icon">📢</div>
          <div className="admin-stat-value">{announcementCount === null ? '—' : `${announcementCount}/5`}</div>
          <div className="admin-stat-label">Announcements Live</div>
        </div>
      </motion.div>

      <div className="admin-dashboard-columns">
        {/* System controls */}
        <section className="card admin-panel-card">
          <div className="admin-section-head">
            <div>
              <h2>🛠️ Site status</h2>
              <p className="admin-muted admin-section-sub">Whether the site is open, which server version is running, and who can get in.</p>
            </div>
          </div>
          <div className="admin-status-row">
            <div>
              <strong>Maintenance Mode</strong>
              <p className="admin-muted admin-status-copy">
                {maintenance?.on
                  ? 'ON — visitors see the maintenance page. Team keeps access.'
                  : 'OFF — the site is open to everyone.'}
              </p>
            </div>
            {canManage ? (
              <button
                type="button"
                className={maintenance?.on ? 'filled admin-btn-danger-fill' : 'ghost'}
                onClick={onToggleMaintenance}
                disabled={maintenance?.loading}
              >
                {maintenance?.loading ? '…' : maintenance?.on ? 'Turn OFF' : 'Turn ON'}
              </button>
            ) : (
              <span className="admin-count-badge">{maintenance?.on ? 'ON' : 'OFF'}</span>
            )}
          </div>
          <div className="admin-status-row" data-admin-build-row="">
            <div>
              <strong>🧱 Front-end build (this page)</strong>
              <p className="admin-muted admin-status-copy">
                {BUILD_STAMP.label} · built{' '}
                {new Date(BUILD_STAMP.builtAt).toLocaleString()} · id <code>{BUILD_STAMP.id}</code>
                <br />
                Nothing here updates the live site: GitHub Pages only changes after the ZIP is
                pushed. After a deploy, open <code>/build.json</code> on the site — if its id
                matches this one, the deploy really landed.
              </p>
            </div>
            <span className="admin-count-badge admin-status-pill is-info" data-admin-build-id={BUILD_STAMP.id}>
              {BUILD_STAMP.hash}
            </span>
          </div>
          <div className="admin-status-row" data-admin-quota-row="" data-quota-level={budget.level}>
            <div>
              <strong>✍️ Cloudflare write budget (free plan)</strong>
              <p className="admin-muted admin-status-copy">
                ~{budget.used.toLocaleString()} / {budget.limit.toLocaleString()} KV writes used today
                (estimate from this browser) · resets in {budget.resetIn} (00:00 UTC).
                {queued > 0 ? ` ${queued} edit${queued === 1 ? '' : 's'} queued locally — they publish on the next retry.` : ''}
                {' '}Bulk saves go out as ONE commit, so a 40-row spreadsheet save costs ~4 writes instead of ~160.
                {batchLive === true && (
                  <span data-admin-batch-capability="live" className="admin-status-note is-ok">
                    ✓ Batch commits are live on the deployed worker.
                  </span>
                )}
                {batchLive === false && (
                  <span data-admin-batch-capability="missing" className="admin-status-note is-warn">
                    ⚠ The deployed worker predates batch commits (needs 2026-11-03.1) — saves fall back to one
                    publish per row, ~4 writes each. Deploy the worker before bulk editing.
                  </span>
                )}
              </p>
            </div>
            <span
              className={`admin-count-badge admin-status-pill ${
                budget.level === 'exhausted' ? 'is-danger' : budget.level === 'warning' ? 'is-warn' : 'is-ok'
              }`}
            >
              {budget.level === 'exhausted' ? '⚠ Limit reached' : `${budget.remaining.toLocaleString()} left`}
            </span>
          </div>
          <div className="admin-status-row">
            <div>
              <strong>☁️ Worker (database server)</strong>
              <p className="admin-muted admin-status-copy">
                {worker.loading
                  ? 'Checking deploy status…'
                  : worker.version === null
                    ? 'Could not reach the worker — edits stay local until it is back.'
                    : worker.version === EXPECTED_WORKER_VERSION
                      ? `Up to date (${worker.version}) — server-side features live. This only describes the worker, NOT the front-end build below.`
                      : `Outdated (${worker.version || 'old'}) — deploy pending (${EXPECTED_WORKER_VERSION}). Some features wait on wrangler deploy.`}
              </p>
            </div>
            {!worker.loading && (
              <span
                className={`admin-count-badge admin-status-pill ${
                  worker.version === EXPECTED_WORKER_VERSION ? 'is-ok' : 'is-warn'
                }`}
              >
                {worker.loading ? '…' : worker.version === EXPECTED_WORKER_VERSION ? '✓ Current' : '⚠ Deploy due'}
              </span>
            )}
          </div>
          <div className="admin-status-row">
            <div>
              <strong>🔒 Test Realm Gate</strong>
              <p className="admin-muted admin-status-copy">
                Active — the Test Realm asks for an admin account before letting anyone in.
              </p>
            </div>
            <span className="admin-count-badge admin-status-pill is-ok">ON</span>
          </div>
        </section>

        {/* Recent activity */}
        <section className="card admin-panel-card">
          <div className="admin-section-head">
            <div>
              <h2>🕒 Units you edited lately</h2>
              <p className="admin-muted admin-section-sub">Click one to jump back to that editor.</p>
            </div>
          </div>
          {recentEdits && recentEdits.length ? (
            <div className="admin-recent-list">
              {recentEdits.slice(0, 8).map((e) => (
                <button
                  key={`${e.slug}-${e.kind}`}
                  type="button"
                  className="admin-recent-item"
                  onClick={() => onNavigate(e.kind === 'values' ? 'values' : 'wiki')}
                >
                  <span className="admin-recent-icon">{EDIT_ICONS[e.kind] || '•'}</span>
                  <span className="admin-recent-name">{e.name || e.slug}</span>
                  <span className="admin-recent-kind">{e.kind}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="admin-muted">
              No recent edits yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
