import { useEffect, useState } from 'react';
import {
  APEX_KV_URL,
  fetchActiveAnnouncements,
  deleteAnnouncement,
  getAdminHeaders,
  fetchUpdateLogs,
  publishUpdateLog,
  deleteUpdateLog,
  fetchDiscordWebhooksStatus,
  saveDiscordWebhooks,
  testDiscordWebhook,
} from '../../utils/apexClient';
import './AnnouncementStudio.css';

// ANNOUNCEMENT STUDIO — broadcast live site banners, publish plain-English
// Player Update Logs (/changelog + Discord), and configure the 4 server-side
// Discord webhooks (Owner only).
const ANN_TYPES = [
  { value: 'info', label: 'Info', color: 'var(--c-info)', icon: 'ℹ️' },
  { value: 'warning', label: 'Warning', color: 'var(--c-warning)', icon: '⚠️' },
  { value: 'success', label: 'Success', color: 'var(--c-success)', icon: '✅' },
  { value: 'error', label: 'Urgent', color: 'var(--c-danger)', icon: '🚨' },
];

const ANN_DURATIONS = [
  { mins: 15, label: '15 min' },
  { mins: 60, label: '1 hour' },
  { mins: 360, label: '6 hours' },
  { mins: 1440, label: '24 hours' },
];

const LOG_TAGS = [
  { value: 'site', label: 'Site' },
  { value: 'values', label: 'Values' },
  { value: 'wiki', label: 'WIKI' },
  { value: 'theme', label: 'Theme' },
  { value: 'minigames', label: 'Minigames' },
  { value: 'qol', label: 'QoL' },
  { value: 'fix', label: 'Fix' },
];

const WEBHOOK_CHANNELS = [
  { key: 'bugReports', label: 'Bug Reports', hint: 'Sends auto-redacted embeds when players submit bug reports.' },
  { key: 'updates', label: 'Update Logs', hint: 'Posts plain-English changelog notes whenever an update log is published.' },
  { key: 'values', label: 'Values Updates', hint: 'Broadcasts readable unit value, gem, coin, demand & scarcity changes.' },
  { key: 'wiki', label: 'WIKI Updates', hint: 'Broadcasts new units, edits, maps, crates, materials & removals.' },
];

function AnnouncementStudio({ role, onStatus }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [type, setType] = useState('info');
  const [duration, setDuration] = useState(60);
  const [customDuration, setCustomDuration] = useState(false);
  const [sending, setSending] = useState(false);
  const [current, setCurrent] = useState([]);
  const [loadingCurrent, setLoadingCurrent] = useState(true);

  // Player-facing Update Logs (/changelog + Update Logs Discord webhook)
  const [logTitle, setLogTitle] = useState('');
  const [logTag, setLogTag] = useState('site');
  const [logSummary, setLogSummary] = useState('');
  const [logItemsText, setLogItemsText] = useState('');
  const [updateLogs, setUpdateLogs] = useState([]);
  const [publishingLog, setPublishingLog] = useState(false);

  // Owner-only 4 Discord Webhook channel config
  const [webhookStatus, setWebhookStatus] = useState(null);
  const [webhookInputs, setWebhookInputs] = useState({ bugReports: '', updates: '', values: '', wiki: '' });
  const [savingHooks, setSavingHooks] = useState(false);
  const [testingChannel, setTestingChannel] = useState(null);

  const activeType = ANN_TYPES.find((t) => t.value === type) || ANN_TYPES[0];
  const isOwner = role === 'owner';

  async function fetchCurrent() {
    setLoadingCurrent(true);
    try {
      const list = await fetchActiveAnnouncements();
      setCurrent(Array.isArray(list) ? list : []);
    } catch {
      setCurrent([]);
    }
    setLoadingCurrent(false);
  }

  async function loadUpdateLogs() {
    const rows = await fetchUpdateLogs();
    setUpdateLogs(Array.isArray(rows) ? rows : []);
  }

  async function loadWebhooks() {
    if (!isOwner) return;
    const res = await fetchDiscordWebhooksStatus();
    if (res.ok && res.channels) setWebhookStatus(res.channels);
  }

  useEffect(() => {
    fetchCurrent();
    loadUpdateLogs();
    loadWebhooks();
    const onUpdated = () => fetchCurrent();
    window.addEventListener('apex-announcements-updated', onUpdated);
    return () => window.removeEventListener('apex-announcements-updated', onUpdated);
  }, [isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    const message = text.trim();
    if (!message) {
      onStatus('⚠️ Type an announcement message first.');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`${APEX_KV_URL}/announcements`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ title: title.trim(), message, type, durationMinutes: duration }),
      }).catch(() => null);
      if (res && res.ok) {
        window.dispatchEvent(new CustomEvent('apex-announcements-updated'));
        onStatus('📢 Announcement broadcast live to every visitor!');
        setTitle('');
        setText('');
        await fetchCurrent();
      } else {
        const err = res ? await res.json().catch(() => ({})) : {};
        onStatus(`⚠️ Broadcast failed: ${err.error || 'could not reach the database'}`);
      }
    } finally {
      setSending(false);
    }
  }

  async function removeOne(id) {
    setSending(true);
    try {
      const ok = await deleteAnnouncement(id);
      if (ok) {
        window.dispatchEvent(new CustomEvent('apex-announcements-updated'));
        onStatus('📢 Announcement removed for everyone.');
        await fetchCurrent();
      } else {
        onStatus('⚠️ Remove failed — could not reach the database.');
      }
    } finally {
      setSending(false);
    }
  }

  async function clear() {
    setSending(true);
    try {
      const res = await fetch(`${APEX_KV_URL}/announcements/clear`, {
        method: 'POST',
        headers: getAdminHeaders(),
      }).catch(() => null);
      if (res && res.ok) {
        window.dispatchEvent(new CustomEvent('apex-announcements-updated'));
        onStatus('📢 All announcements cleared for everyone.');
        await fetchCurrent();
      } else {
        onStatus('⚠️ Clear failed — could not reach the database.');
      }
    } finally {
      setSending(false);
    }
  }

  async function handlePublishLog() {
    if (!logTitle.trim() || (!logSummary.trim() && !logItemsText.trim())) {
      onStatus('⚠️ Enter an update title and at least one player-friendly summary or bullet.');
      return;
    }
    setPublishingLog(true);
    try {
      const res = await publishUpdateLog({
        title: logTitle.trim(),
        tag: logTag,
        summary: logSummary.trim(),
        itemsText: logItemsText.trim(),
      });
      if (res.ok) {
        onStatus('📝 Update Log published to /changelog and Discord!');
        setLogTitle('');
        setLogSummary('');
        setLogItemsText('');
        if (Array.isArray(res.entries)) setUpdateLogs(res.entries);
        else await loadUpdateLogs();
      } else {
        onStatus(`⚠️ Could not publish update log: ${res.error || 'worker unavailable'}`);
      }
    } finally {
      setPublishingLog(false);
    }
  }

  async function handleDeleteLog(id) {
    setPublishingLog(true);
    try {
      const res = await deleteUpdateLog(id);
      if (res.ok) {
        onStatus('🗑️ Removed update log entry.');
        if (Array.isArray(res.entries)) setUpdateLogs(res.entries);
        else await loadUpdateLogs();
      } else {
        onStatus(`⚠️ Could not remove entry: ${res.error || 'failed'}`);
      }
    } finally {
      setPublishingLog(false);
    }
  }

  async function handleSaveWebhooks() {
    const payload = {};
    for (const { key } of WEBHOOK_CHANNELS) {
      const val = webhookInputs[key].trim();
      if (val) payload[key] = val;
    }
    if (Object.keys(payload).length === 0) {
      onStatus('⚠️ Paste at least one Discord webhook URL to save.');
      return;
    }
    setSavingHooks(true);
    try {
      const res = await saveDiscordWebhooks(payload);
      if (res.ok) {
        setWebhookStatus(res.channels);
        setWebhookInputs({ bugReports: '', updates: '', values: '', wiki: '' });
        onStatus('🔗 Discord webhooks updated securely in the worker.');
      } else {
        onStatus(`⚠️ Webhook save failed: ${res.error || 'check URL format'}`);
      }
    } finally {
      setSavingHooks(false);
    }
  }

  async function handleClearWebhook(channel) {
    setSavingHooks(true);
    try {
      const res = await saveDiscordWebhooks({ [channel]: null });
      if (res.ok) {
        setWebhookStatus(res.channels);
        onStatus(`🧹 Cleared saved ${channel} webhook.`);
      } else {
        onStatus(`⚠️ Failed to clear ${channel} webhook: ${res.error || 'error'}`);
      }
    } finally {
      setSavingHooks(false);
    }
  }

  async function handleTestWebhook(channel) {
    setTestingChannel(channel);
    try {
      const res = await testDiscordWebhook(channel);
      if (res.ok) {
        onStatus(`✅ Test message delivered to ${channel} Discord channel!`);
      } else {
        onStatus(`⚠️ Webhook test failed: ${res.error || 'check URL'}`);
      }
    } finally {
      setTestingChannel(null);
    }
  }

  const expiresIn = (a) => Math.max(0, Math.round((new Date(a.expiresAt).getTime() - Date.now()) / 60000));

  return (
    <div className="admin-logs-stack">
      <section className="ann-studio">
        <div className="admin-section-head">
          <h2>📢 Announcement Studio</h2>
          <span className="admin-count-badge">{current.length}/5 live</span>
        </div>
        <p className="admin-muted">Broadcasts appear as banners at the top of the site for <strong>every visitor</strong> — no deploy needed. Up to 5 can be live at once.</p>

        <div className="ann-grid">
          <div className="ann-composer">
            <label className="admin-field">
              <span>Title (optional, {title.length}/60)</span>
              <input
                className="admin-text-input"
                value={title}
                maxLength={60}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Example: Values Update"
              />
            </label>
            <label className="admin-field">
              <span>Message ({text.length}/200)</span>
              <textarea
                className="admin-textarea"
                value={text}
                maxLength={200}
                onChange={(e) => setText(e.target.value)}
                placeholder="Example: New units added to the Values list — check the WIKI!"
                rows={3}
              />
            </label>

            <div className="ann-row">
              <span className="ann-row-label">Type</span>
              <div className="ann-chips">
                {ANN_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    className={type === t.value ? 'ann-chip active' : 'ann-chip'}
                    style={type === t.value ? { borderColor: t.color, color: t.color, background: `color-mix(in srgb, ${t.color} 12%, transparent)` } : undefined}
                    onClick={() => setType(t.value)}
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ann-row">
              <span className="ann-row-label">Duration</span>
              <div className="ann-chips">
                {ANN_DURATIONS.map((d) => (
                  <button
                    key={d.mins}
                    type="button"
                    className={!customDuration && duration === d.mins ? 'ann-chip active' : 'ann-chip'}
                    onClick={() => { setCustomDuration(false); setDuration(d.mins); }}
                  >
                    {d.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={customDuration ? 'ann-chip active' : 'ann-chip'}
                  onClick={() => setCustomDuration(true)}
                >
                  Custom
                </button>
                {customDuration && (
                  <input
                    className="admin-text-input ann-custom-mins"
                    type="number"
                    min={1}
                    max={10080}
                    value={duration}
                    onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 1))}
                  />
                )}
              </div>
            </div>

            <div className="admin-actions">
              <button type="button" className="filled" onClick={send} disabled={sending || !text.trim()}>
                {sending ? 'Broadcasting…' : '🚀 Broadcast Now'}
              </button>
              <button type="button" onClick={clear} disabled={sending || !current.length}>🧹 Clear All</button>
            </div>
          </div>

          <div className="ann-side">
            <span className="ann-side-title">Live preview</span>
            <div className="ann-preview" style={{ borderColor: `color-mix(in srgb, ${activeType.color} 45%, transparent)` }}>
              <span className="ann-preview-tag" style={{ color: activeType.color }}>⚡ BROADCAST</span>
              <span className="ann-preview-text">{(title.trim() ? `${title.trim()}: ` : '') + (text.trim() || 'Your announcement will look like this…')}</span>
            </div>

            <span className="ann-side-title">Currently live ({current.length})</span>
            {loadingCurrent ? (
              <p className="admin-muted">Checking…</p>
            ) : current.length ? (
              <div className="ann-live-list">
                {current.map((a) => (
                  <div key={a.id} className="ann-current">
                    <p className="ann-current-msg">
                      {ANN_TYPES.find((t) => t.value === a.type)?.icon || 'ℹ️'} {a.title ? <strong>{a.title}: </strong> : null}“{a.message}”
                    </p>
                    <button type="button" className="ann-trash" onClick={() => removeOne(a.id)} disabled={sending} title="Delete this announcement for everyone" aria-label="Delete live announcement">🗑️</button>
                    <span className="ann-current-meta">
                      {a.type || 'info'} · sent {a.sentAt ? new Date(a.sentAt).toLocaleString() : 'recently'} · expires in {expiresIn(a)} min{a.sentBy ? ` · by ${a.sentBy}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="admin-muted">No announcements are live right now.</p>
            )}
          </div>
        </div>
      </section>

      <section className="ann-studio">
        <div className="admin-section-head">
          <h2>📝 Player Update Logs (/changelog &amp; Discord)</h2>
          <span className="admin-count-badge">{updateLogs.length} entries</span>
        </div>
        <p className="admin-muted">
          Write plain-English release notes for players (no code jargon). Publishing updates <strong>/changelog</strong> on the site and posts to the <strong>Update Logs</strong> Discord channel.
        </p>

        <div className="ann-grid">
          <div className="ann-composer">
            <label className="admin-field">
              <span>Update Title</span>
              <input
                className="admin-text-input"
                value={logTitle}
                maxLength={120}
                onChange={(e) => setLogTitle(e.target.value)}
                placeholder="Example: Better O/C unit support & new Brain Ball guide"
              />
            </label>
            <div className="ann-row">
              <span className="ann-row-label">Category</span>
              <div className="ann-chips">
                {LOG_TAGS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    className={logTag === t.value ? 'ann-chip active' : 'ann-chip'}
                    onClick={() => setLogTag(t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="admin-field">
              <span>Short Summary (optional)</span>
              <input
                className="admin-text-input"
                value={logSummary}
                maxLength={320}
                onChange={(e) => setLogSummary(e.target.value)}
                placeholder="One friendly sentence about what players will notice."
              />
            </label>
            <label className="admin-field">
              <span>Player-Friendly Highlights (one bullet per line)</span>
              <textarea
                className="admin-textarea"
                value={logItemsText}
                onChange={(e) => setLogItemsText(e.target.value)}
                placeholder={'Fixed O/C and N/A units showing correctly across Afford & Trade Calculator\nAdded Brain Ball interactive onboarding tour\nLet Golden Completionist match any reward color'}
                rows={4}
              />
            </label>
            <div className="admin-actions">
              <button type="button" className="filled" onClick={handlePublishLog} disabled={publishingLog}>
                {publishingLog ? 'Publishing…' : '✨ Publish Update Log'}
              </button>
            </div>
          </div>

          <div className="ann-side">
            <span className="ann-side-title">Published update logs ({updateLogs.length})</span>
            {updateLogs.length === 0 ? (
              <p className="admin-muted">No update logs posted yet.</p>
            ) : (
              <div className="ann-live-list">
                {updateLogs.slice(0, 6).map((item) => (
                  <div key={item.id} className="ann-current">
                    <p className="ann-current-msg">
                      <strong>{item.title}</strong>
                    </p>
                    <button
                      type="button"
                      className="ann-trash"
                      onClick={() => handleDeleteLog(item.id)}
                      disabled={publishingLog}
                      title="Remove update log"
                      aria-label="Remove update log"
                    >
                      🗑️
                    </button>
                    <span className="ann-current-meta">
                      {item.tag || 'site'} · {item.date} · {(item.items || []).length} notes
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {isOwner && (
        <section className="ann-studio">
          <div className="admin-section-head">
            <h2>🔗 Discord Webhooks (4 Channels)</h2>
            <span className="admin-count-badge">Owner only</span>
          </div>
          <p className="admin-muted">
            Paste Discord channel webhook URLs below. Stored securely on the worker (never shown back in full to browsers). Worker secrets also work as fallback.
          </p>
          <div className="ann-composer" style={{ gap: 12 }}>
            {WEBHOOK_CHANNELS.map((ch) => {
              const status = webhookStatus?.[ch.key];
              return (
                <div key={ch.key} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    <strong>{ch.label}</strong>
                    <span className="admin-count-badge">
                      {status?.configured
                        ? `Configured${status.source ? ` (${status.source}${status.masked ? ` ${status.masked}` : ''})` : ''}`
                        : 'Not set'}
                    </span>
                  </div>
                  <p className="admin-muted" style={{ margin: '0 0 8px', fontSize: '0.82rem' }}>{ch.hint}</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="password"
                      className="admin-text-input"
                      style={{ flex: '1 1 260px' }}
                      value={webhookInputs[ch.key]}
                      onChange={(e) => setWebhookInputs((prev) => ({ ...prev, [ch.key]: e.target.value }))}
                      placeholder={status?.configured ? 'Paste new URL to replace…' : 'https://discord.com/api/webhooks/...'}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => handleTestWebhook(ch.key)}
                      disabled={testingChannel === ch.key || !status?.configured}
                    >
                      {testingChannel === ch.key ? 'Testing…' : 'Test'}
                    </button>
                    {status?.source === 'kv' && (
                      <button type="button" onClick={() => handleClearWebhook(ch.key)} disabled={savingHooks}>
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="admin-actions">
              <button type="button" className="filled" onClick={handleSaveWebhooks} disabled={savingHooks}>
                {savingHooks ? 'Saving…' : '💾 Save Webhook URLs'}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default AnnouncementStudio;
