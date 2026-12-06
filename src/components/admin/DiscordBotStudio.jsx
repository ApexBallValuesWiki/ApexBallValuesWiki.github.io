import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearDiscordBotLogs,
  fetchDiscordBotConfig,
  fetchDiscordBotState,
  saveDiscordBotConfig,
} from '../../utils/apexClient';
import './DiscordBotStudio.css';

const SNOWFLAKE_RE = /^\d{17,22}$/;

const DEFAULT_CONFIG = {
  enabled: true,
  guildId: '1530341352905379910',
  loggingChannelId: '1530396596183765103',
  memberCountChannelId: '1530530387095326820',
  modLogChannelId: '',
  honeypot: {
    enabled: false,
    channelId: '',
    mode: 'kick_dm',
    deleteMessages: true,
    purgeSeconds: 3600,
    exemptRoleIds: [],
    dmTitle: 'Security Notice: Automated Honeypot Triggered',
    dmAdvice: [
      'You posted in an automated anti-compromise honeypot channel and were removed from the server to protect members from hijacked-account spam.',
      'If your account was compromised: 1) Change your Discord password immediately. 2) Enable or verify Two-Factor Authentication (2FA). 3) Remove suspicious Authorized Apps and sign out unknown Devices in Discord Settings. 4) Scan your device for malware before rejoining.',
    ].join('\n\n'),
  },
  moderation: {
    enabled: true,
    exemptRoleIds: [],
    exemptChannelIds: [],
    blockScamLinks: true,
    blockDiscordInvites: true,
    blockInternetSlop: true,
    blockedWords: [],
    maxMentions: 5,
    antiSpamEnabled: true,
    spamMaxMessages: 6,
    spamWindowSeconds: 8,
    timeoutMinutes: 10,
  },
  autoAnswer: {
    enabled: true,
    allowedChannelIds: [],
    ignoredChannelIds: [],
    cooldownSeconds: 10,
    replyOnQuestionOnly: true,
    allowValueQueries: true,
    allowWikiQueries: true,
    faqRules: [],
  },
  autoReact: {
    enabled: true,
    wflEnabled: true,
    wflEmojis: ['🇼', '🇫', '🇱'],
    rules: [],
  },
  starboard: {
    enabled: true,
    channelId: '1531181687415771288',
    threshold: 5,
  },
  leveling: {
    enabled: true,
    xpMin: 15,
    xpMax: 25,
    xpCooldownSeconds: 60,
    levelUpChannelId: '',
    allowedChannelIds: [],
    ignoredChannelIds: [],
  },
  autoEmbeds: {
    enabled: true,
    refreshSeconds: 60,
    targets: [
      { id: 'embed-1', channelId: '1530347147885674589', messageId: '1530511326005166263', enabled: true },
      { id: 'embed-2', channelId: '1530347093045149917', messageId: '1530515936581517443', enabled: true },
      { id: 'embed-3', channelId: '1530347545547636796', messageId: '1530384554425192569', enabled: true },
      { id: 'embed-4', channelId: '1530351986879238154', messageId: '1530382920433406064', enabled: true },
    ],
  },
};

function mergeConfig(incoming) {
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  return {
    ...DEFAULT_CONFIG,
    ...src,
    guildId: SNOWFLAKE_RE.test(String(src.guildId || '')) ? String(src.guildId) : DEFAULT_CONFIG.guildId,
    honeypot: { ...DEFAULT_CONFIG.honeypot, ...(src.honeypot || {}) },
    moderation: { ...DEFAULT_CONFIG.moderation, ...(src.moderation || {}) },
    autoAnswer: { ...DEFAULT_CONFIG.autoAnswer, ...(src.autoAnswer || {}) },
    autoReact: { ...DEFAULT_CONFIG.autoReact, ...(src.autoReact || {}) },
    starboard: { ...DEFAULT_CONFIG.starboard, ...(src.starboard || {}) },
    leveling: { ...DEFAULT_CONFIG.leveling, ...(src.leveling || {}) },
    autoEmbeds: {
      ...DEFAULT_CONFIG.autoEmbeds,
      ...(src.autoEmbeds || {}),
      targets: Array.isArray(src.autoEmbeds?.targets) ? src.autoEmbeds.targets : DEFAULT_CONFIG.autoEmbeds.targets,
    },
  };
}

function formatUptime(seconds) {
  const s = Number(seconds) || 0;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  return d > 0 ? `${d}d ${h % 24}h` : `${h}h ${m % 60}m`;
}

function ChannelPicker({ label, value, onChange, channels = [], placeholder = 'Discord Channel ID (17–22 digits)' }) {
  return (
    <div className="bot-field">
      <label>{label}</label>
      {channels.length > 0 && (
        <select value={channels.some((c) => c.id === value) ? value : ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Select synced channel or paste ID below —</option>
          {channels.map((ch) => (
            <option key={ch.id} value={ch.id}>
              #{ch.name}{ch.parentName ? ` (${ch.parentName})` : ''}
            </option>
          ))}
        </select>
      )}
      <input
        type="text"
        value={value || ''}
        onChange={(e) => onChange(e.target.value.trim())}
        placeholder={placeholder}
      />
    </div>
  );
}

function SnowflakeChipsField({ label, ids = [], onChange, items = [], itemPrefix = '', placeholder = 'Paste Discord ID and press Add' }) {
  const [draft, setDraft] = useState('');
  const [picked, setPicked] = useState('');
  const nameMap = useMemo(() => new Map(items.map((item) => [item.id, item.name])), [items]);

  const addId = (raw) => {
    const clean = String(raw || '').trim();
    if (!SNOWFLAKE_RE.test(clean)) return;
    if (!ids.includes(clean)) onChange([...ids, clean]);
    setDraft('');
    setPicked('');
  };

  return (
    <div className="bot-field">
      <span>{label}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {items.length > 0 && (
          <select
            value={picked}
            onChange={(e) => {
              const val = e.target.value;
              setPicked(val);
              if (val) addId(val);
            }}
            style={{ flex: '1 1 200px' }}
          >
            <option value="">+ Add from synced server list…</option>
            {items.filter((i) => !ids.includes(i.id)).map((item) => (
              <option key={item.id} value={item.id}>
                {itemPrefix}{item.name}
              </option>
            ))}
          </select>
        )}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          style={{ flex: '1 1 200px' }}
        />
        <button type="button" onClick={() => addId(draft)} disabled={!SNOWFLAKE_RE.test(draft.trim())}>
          Add ID
        </button>
      </div>
      {ids.length > 0 && (
        <div className="bot-chips">
          {ids.map((id) => (
            <span key={id} className="bot-chip">
              {itemPrefix}{nameMap.get(id) || id}
              <button type="button" aria-label={`Remove ${id}`} onClick={() => onChange(ids.filter((x) => x !== id))}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DiscordBotStudio({ onStatus }) {
  const [tab, setTab] = useState('honeypot');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedConfig, setSavedConfig] = useState(() => mergeConfig({}));
  const [form, setForm] = useState(() => mergeConfig({}));
  const [botState, setBotState] = useState({ online: false, state: null, logs: [], botSecretConfigured: false });
  const [updatedMeta, setUpdatedMeta] = useState({ updatedAt: null, updatedByName: null });
  const [showSetup, setShowSetup] = useState(false);
  const [wordDraft, setWordDraft] = useState('');
  const [logFilter, setLogFilter] = useState('all');

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(savedConfig), [form, savedConfig]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cfgRes, stateRes] = await Promise.all([fetchDiscordBotConfig(), fetchDiscordBotState()]);
      if (!cfgRes.ok) {
        setError(cfgRes.error || 'Could not load Discord bot configuration from apex-db.');
      } else {
        const merged = mergeConfig(cfgRes.config);
        setSavedConfig(merged);
        setForm(merged);
        setUpdatedMeta({ updatedAt: cfgRes.updatedAt, updatedByName: cfgRes.updatedByName });
      }
      if (stateRes.ok) {
        setBotState({
          online: stateRes.online,
          state: stateRes.state,
          logs: stateRes.logs,
          botSecretConfigured: stateRes.botSecretConfigured,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const channels = botState.state?.channels || [];
  const roles = botState.state?.roles || [];

  async function handleSave() {
    setSaving(true);
    setError('');
    const res = await saveDiscordBotConfig(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Failed to save bot configuration.');
      return;
    }
    const merged = mergeConfig(res.config);
    setSavedConfig(merged);
    setForm(merged);
    setUpdatedMeta((prev) => ({ ...prev, updatedAt: res.updatedAt || new Date().toISOString() }));
    if (onStatus) onStatus('🤖 Saved Discord Bot settings — the 24/7 Gateway bot syncs them within 60 seconds.');
  }

  async function handleClearLogs() {
    const res = await clearDiscordBotLogs();
    if (!res.ok) {
      setError(res.error || 'Failed to clear bot logs.');
      return;
    }
    setBotState((prev) => ({ ...prev, logs: [] }));
    if (onStatus) onStatus('🧹 Cleared stored Discord Bot activity logs.');
  }

  const updateSection = (section, patch) => {
    setForm((prev) => ({ ...prev, [section]: { ...prev[section], ...patch } }));
  };

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return botState.logs;
    return botState.logs.filter((row) => row.level === logFilter || row.category === logFilter);
  }, [botState.logs, logFilter]);

  return (
    <section className="bot-studio" aria-label="Discord Bot Dashboard">
      <div className="card bot-status-card">
        <div className="bot-status-left">
          <div className="bot-status-pills">
            <span className={`bot-pill ${botState.online ? 'online' : 'offline'}`}>
              <span className="bot-dot" aria-hidden="true" />
              {botState.online ? 'Gateway Bot Online' : 'Gateway Bot Offline / Waiting'}
            </span>
            <span className={`bot-pill ${botState.botSecretConfigured ? 'online' : 'danger'}`}>
              {botState.botSecretConfigured ? 'Worker Secret Set' : 'Missing DISCORD_BOT_SECRET'}
            </span>
            {botState.state?.guildName && (
              <span className="bot-pill">
                🏠 {botState.state.guildName} · {botState.state.memberCount || 0} members
              </span>
            )}
            {botState.state?.stats?.dbEntryCount > 0 && (
              <span className="bot-pill">
                🗄️ {botState.state.stats.dbEntryCount} live apex-db entries
              </span>
            )}
            {botState.state?.uptimeSeconds > 0 && (
              <span className="bot-pill">⏱️ Uptime {formatUptime(botState.state.uptimeSeconds)}</span>
            )}
          </div>
          <small className="admin-muted">
            {botState.state?.botTag ? `Connected as ${botState.state.botTag} · ` : ''}
            {updatedMeta.updatedAt
              ? `Last config save: ${new Date(updatedMeta.updatedAt).toLocaleString()}${updatedMeta.updatedByName ? ` by ${updatedMeta.updatedByName}` : ''}`
              : 'No saved config override yet — using safe defaults'}
          </small>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowSetup((v) => !v)}>
            {showSetup ? 'Hide Setup Guide' : '⚙️ Setup Guide'}
          </button>
          <button type="button" onClick={loadAll} disabled={loading}>
            {loading ? 'Refreshing…' : '🔄 Refresh Status'}
          </button>
        </div>
      </div>

      {(showSetup || !botState.botSecretConfigured) && (
        <div className="card bot-panel">
          <h3>24/7 Gateway Bot Connection Checklist</h3>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, fontSize: '0.88rem', lineHeight: 1.5 }}>
            <li>Generate a shared secret and add it to Cloudflare Workers: <code>npx wrangler secret put DISCORD_BOT_SECRET</code></li>
            <li>In Discord Developer Portal → Bot, enable <strong>Server Members Intent</strong> and <strong>Message Content Intent</strong>.</li>
            <li>Host the <code>discord-bot-gateway/</code> folder on Render, Koyeb, Railway, Fly.io, or a VPS with <code>DISCORD_TOKEN</code>, <code>DISCORD_CLIENT_ID</code>, <code>APEX_DB_URL</code>, and <code>DISCORD_BOT_SECRET</code>.</li>
            <li>Once the bot connects, your Discord channels and roles automatically populate in the dropdowns below.</li>
          </ol>
        </div>
      )}

      {error && (
        <div className="admin-message" role="alert">
          ⚠️ {error}
        </div>
      )}

      <div className="card bot-panel">
        <div className="bot-toggle-row">
          <div className="bot-toggle-copy">
            <strong>Master Bot Active Switch</strong>
            <small>Turn off to pause all automated chat actions (honeypot, automod, auto-answer, auto-react) without taking the bot offline.</small>
          </div>
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
            aria-label="Master Bot Active Switch"
          />
        </div>

        <div className="bot-grid-2">
          <div className="bot-field">
            <label>Target Guild (Server) ID</label>
            <input
              type="text"
              value={form.guildId}
              onChange={(e) => setForm((prev) => ({ ...prev, guildId: e.target.value.trim() }))}
              placeholder={botState.state?.guildId || 'Auto-detect primary guild'}
            />
          </div>
          <ChannelPicker
            label="Bot Logging Channel"
            value={form.loggingChannelId}
            onChange={(val) => setForm((prev) => ({ ...prev, loggingChannelId: val }))}
            channels={channels}
            placeholder="1530396596183765103"
          />
          <ChannelPicker
            label="Human Member Count Channel"
            value={form.memberCountChannelId}
            onChange={(val) => setForm((prev) => ({ ...prev, memberCountChannelId: val }))}
            channels={channels}
            placeholder="1530530387095326820"
          />
        </div>
      </div>

      <div className="bot-subtabs" role="tablist" aria-label="Discord bot feature modules">
        {[
          { id: 'honeypot', label: '🍯 Honeypot' },
          { id: 'moderation', label: '🛡️ Automod' },
          { id: 'autoAnswer', label: '💬 Auto-Answer & FAQ' },
          { id: 'autoReact', label: '⚡ Auto-Reactions' },
          { id: 'systems', label: '⭐ Server Systems' },
          { id: 'logs', label: `📜 Activity Logs (${botState.logs.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`bot-subtab ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'honeypot' && (
        <div className="card bot-panel">
          <div className="bot-safety-note">
            <strong>Built-In Safety Guarantees:</strong> Bots, webhooks, the Server Owner, Administrators, staff with moderation permissions (<code>ManageMessages</code>, <code>ModerateMembers</code>, <code>KickMembers</code>, <code>BanMembers</code>), and any role listed in <strong>Exempt Roles</strong> are <strong>strictly immune</strong> and will never be kicked or deleted by the honeypot.
          </div>

          <div className="bot-toggle-row">
            <div className="bot-toggle-copy">
              <strong>Enable Automatic Anti-Compromise Honeypot</strong>
              <small>Any non-exempt account posting inside the trap channel has their message deleted, receives a security DM BEFORE removal, and is removed automatically.</small>
            </div>
            <input
              type="checkbox"
              checked={form.honeypot.enabled}
              onChange={(e) => updateSection('honeypot', { enabled: e.target.checked })}
              aria-label="Enable Automatic Honeypot"
            />
          </div>

          <div className="bot-grid-2">
            <ChannelPicker
              label="Honeypot Trap Channel"
              value={form.honeypot.channelId}
              onChange={(val) => updateSection('honeypot', { channelId: val })}
              channels={channels}
              placeholder="Dedicated trap channel ID"
            />
            <div className="bot-field">
              <label>Enforcement Mode</label>
              <select value={form.honeypot.mode} onChange={(e) => updateSection('honeypot', { mode: e.target.value })}>
                <option value="kick_dm">Delete + Send Security DM → Kick Account (Recommended Default)</option>
                <option value="timeout_dm">Delete + Send Security DM → 1-Hour Timeout</option>
                <option value="ban_dm">Delete + Send Security DM → Soft/Hard Ban</option>
                <option value="log_only">Log Only (no kick/ban/timeout; deletion follows the checkbox)</option>
              </select>
            </div>
          </div>

          <label className="bot-toggle-row">
            <span className="bot-toggle-copy">
              <strong>Delete the triggering message</strong>
              <small>Turn this off during a safe log-only test if you want the test message to remain visible.</small>
            </span>
            <input
              type="checkbox"
              checked={form.honeypot.deleteMessages !== false}
              onChange={(e) => updateSection('honeypot', { deleteMessages: e.target.checked })}
              aria-label="Delete the triggering honeypot message"
            />
          </label>

          <SnowflakeChipsField
            label="Exempt Role IDs (never targeted by Honeypot)"
            ids={form.honeypot.exemptRoleIds}
            onChange={(next) => updateSection('honeypot', { exemptRoleIds: next })}
            items={roles}
            itemPrefix="@"
            placeholder="Paste Role ID"
          />

          <div className="bot-field">
            <label>Security DM Title (sent BEFORE kick)</label>
            <input
              type="text"
              value={form.honeypot.dmTitle}
              onChange={(e) => updateSection('honeypot', { dmTitle: e.target.value })}
            />
          </div>

          <div className="bot-field">
            <label>Security DM Message & Recovery Steps</label>
            <textarea
              rows={4}
              value={form.honeypot.dmAdvice}
              onChange={(e) => updateSection('honeypot', { dmAdvice: e.target.value })}
            />
          </div>
        </div>
      )}

      {tab === 'moderation' && (
        <div className="card bot-panel">
          <div className="bot-toggle-row">
            <div className="bot-toggle-copy">
              <strong>Enable Automod Guard</strong>
              <small>Protects public channels against scam links, spam floods, mass pings, and a built-in profanity/explicit-content filter (staff and exempt roles/channels are bypassed).</small>
            </div>
            <input
              type="checkbox"
              checked={form.moderation.enabled}
              onChange={(e) => updateSection('moderation', { enabled: e.target.checked })}
              aria-label="Enable Automod Guard"
            />
          </div>

          <div className="bot-safety-note">
            <strong>Built-in word filter:</strong> The bot loads a 20,330-entry multilingual profanity list, then checks leetspeak, Unicode lookalikes, punctuation, repeated letters, and spaced-letter bypasses. A separate phrase filter covers current meme spam. Exact-word matching avoids blocking ordinary words just because they contain a shorter term.
          </div>

          <div className="bot-grid-2">
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Block Scam / Phishing Links</strong>
                <small>Blocks lookalike Discord/Steam/Roblox gift lures.</small>
              </span>
              <input
                type="checkbox"
                checked={form.moderation.blockScamLinks}
                onChange={(e) => updateSection('moderation', { blockScamLinks: e.target.checked })}
              />
            </label>
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Block Discord Invites</strong>
                <small>Deletes unauthorized <code>discord.gg</code> links.</small>
              </span>
              <input
                type="checkbox"
                checked={form.moderation.blockDiscordInvites}
                onChange={(e) => updateSection('moderation', { blockDiscordInvites: e.target.checked })}
              />
            </label>
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Block Current Meme Spam Phrases</strong>
                <small>Filters a short list of current brainrot phrases without blocking common words like “rizz” by themselves.</small>
              </span>
              <input
                type="checkbox"
                checked={form.moderation.blockInternetSlop !== false}
                onChange={(e) => updateSection('moderation', { blockInternetSlop: e.target.checked })}
              />
            </label>
          </div>

          <div className="bot-grid-2">
            <div className="bot-field">
              <label>Max Mentions per Message</label>
              <input
                type="number"
                min={2}
                max={30}
                value={form.moderation.maxMentions}
                onChange={(e) => updateSection('moderation', { maxMentions: Number(e.target.value) || 5 })}
              />
            </div>
            <div className="bot-field">
              <label>Violation Timeout (minutes)</label>
              <input
                type="number"
                min={1}
                max={40320}
                value={form.moderation.timeoutMinutes}
                onChange={(e) => updateSection('moderation', { timeoutMinutes: Number(e.target.value) || 10 })}
              />
            </div>
            <div className="bot-field">
              <label>Anti-Spam Max Messages</label>
              <input
                type="number"
                min={3}
                max={20}
                value={form.moderation.spamMaxMessages}
                onChange={(e) => updateSection('moderation', { spamMaxMessages: Number(e.target.value) || 6 })}
              />
            </div>
            <div className="bot-field">
              <label>Anti-Spam Window (seconds)</label>
              <input
                type="number"
                min={3}
                max={60}
                value={form.moderation.spamWindowSeconds}
                onChange={(e) => updateSection('moderation', { spamWindowSeconds: Number(e.target.value) || 8 })}
              />
            </div>
          </div>

          <div className="bot-field">
            <span>Blocked Words / Phrases</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={wordDraft}
                onChange={(e) => setWordDraft(e.target.value)}
                placeholder="Add blocked word or domain…"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = wordDraft.trim().toLowerCase();
                  if (clean.length < 2) return;
                  if (!form.moderation.blockedWords.includes(clean)) {
                    updateSection('moderation', { blockedWords: [...form.moderation.blockedWords, clean] });
                  }
                  setWordDraft('');
                }}
              >
                Add
              </button>
            </div>
            {form.moderation.blockedWords.length > 0 && (
              <div className="bot-chips">
                {form.moderation.blockedWords.map((word) => (
                  <span key={word} className="bot-chip">
                    {word}
                    <button
                      type="button"
                      onClick={() => updateSection('moderation', { blockedWords: form.moderation.blockedWords.filter((w) => w !== word) })}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <SnowflakeChipsField
            label="Automod Exempt Roles"
            ids={form.moderation.exemptRoleIds}
            onChange={(next) => updateSection('moderation', { exemptRoleIds: next })}
            items={roles}
            itemPrefix="@"
          />
          <SnowflakeChipsField
            label="Automod Exempt Channels"
            ids={form.moderation.exemptChannelIds}
            onChange={(next) => updateSection('moderation', { exemptChannelIds: next })}
            items={channels}
            itemPrefix="#"
          />
        </div>
      )}

      {tab === 'autoAnswer' && (
        <div className="card bot-panel">
          <div className="bot-safety-note">
            <strong>Live, deterministic replies:</strong> Unit/item lookups read your <code>apex-db</code> database first; built-in shortcuts link every public site page and rarity list, and custom verified FAQ rules are checked afterward. No external AI API is used.
          </div>

          <div className="bot-grid-2">
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Enable Auto-Answer</strong>
                <small>Reply automatically to matching questions.</small>
              </span>
              <input
                type="checkbox"
                checked={form.autoAnswer.enabled}
                onChange={(e) => updateSection('autoAnswer', { enabled: e.target.checked })}
              />
            </label>
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Question Cues Required</strong>
                <small>Wait for <code>?</code>, "worth", "value", "stats", or @mention.</small>
              </span>
              <input
                type="checkbox"
                checked={form.autoAnswer.replyOnQuestionOnly}
                onChange={(e) => updateSection('autoAnswer', { replyOnQuestionOnly: e.target.checked })}
              />
            </label>
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Live Value Lookups</strong>
                <small>Answer trade value, gems, coins, demand & trend.</small>
              </span>
              <input
                type="checkbox"
                checked={form.autoAnswer.allowValueQueries}
                onChange={(e) => updateSection('autoAnswer', { allowValueQueries: e.target.checked })}
              />
            </label>
            <label className="bot-toggle-row">
              <span className="bot-toggle-copy">
                <strong>Live WIKI Lookups</strong>
                <small>Answer unit passives, abilities, upgrades & obtain info.</small>
              </span>
              <input
                type="checkbox"
                checked={form.autoAnswer.allowWikiQueries}
                onChange={(e) => updateSection('autoAnswer', { allowWikiQueries: e.target.checked })}
              />
            </label>
          </div>

          <div className="bot-grid-2">
            <div className="bot-field">
              <label>Reply Cooldown per User/Channel (seconds)</label>
              <input
                type="number"
                min={3}
                max={300}
                value={form.autoAnswer.cooldownSeconds}
                onChange={(e) => updateSection('autoAnswer', { cooldownSeconds: Number(e.target.value) || 10 })}
              />
            </div>
          </div>

          <SnowflakeChipsField
            label="Allowed Channels (leave empty to allow all non-ignored channels)"
            ids={form.autoAnswer.allowedChannelIds}
            onChange={(next) => updateSection('autoAnswer', { allowedChannelIds: next })}
            items={channels}
            itemPrefix="#"
          />
          <SnowflakeChipsField
            label="Ignored Channels"
            ids={form.autoAnswer.ignoredChannelIds}
            onChange={(next) => updateSection('autoAnswer', { ignoredChannelIds: next })}
            items={channels}
            itemPrefix="#"
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <h3>Verified FAQ Rules ({form.autoAnswer.faqRules.length})</h3>
            <button
              type="button"
              className="filled"
              onClick={() =>
                updateSection('autoAnswer', {
                  faqRules: [
                    ...form.autoAnswer.faqRules,
                    {
                      id: `faq-${Date.now().toString(36)}`,
                      title: 'New FAQ Answer',
                      triggerKeywords: ['example keyword'],
                      matchMode: 'any',
                      answer: '',
                      linkPath: '',
                      enabled: true,
                    },
                  ],
                })
              }
            >
              + Add FAQ Rule
            </button>
          </div>

          {form.autoAnswer.faqRules.map((rule, idx) => (
            <div key={rule.id || idx} className="bot-rule-card">
              <div className="bot-rule-head">
                <strong>{rule.title || `FAQ #${idx + 1}`}</strong>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.82rem' }}>
                    <input
                      type="checkbox"
                      checked={rule.enabled !== false}
                      onChange={(e) => {
                        const next = [...form.autoAnswer.faqRules];
                        next[idx] = { ...rule, enabled: e.target.checked };
                        updateSection('autoAnswer', { faqRules: next });
                      }}
                    />
                    Enabled
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateSection('autoAnswer', {
                        faqRules: form.autoAnswer.faqRules.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="bot-grid-2">
                <div className="bot-field">
                  <label>Rule Title</label>
                  <input
                    type="text"
                    value={rule.title}
                    onChange={(e) => {
                      const next = [...form.autoAnswer.faqRules];
                      next[idx] = { ...rule, title: e.target.value };
                      updateSection('autoAnswer', { faqRules: next });
                    }}
                  />
                </div>
                <div className="bot-field">
                  <label>Match Mode</label>
                  <select
                    value={rule.matchMode || 'any'}
                    onChange={(e) => {
                      const next = [...form.autoAnswer.faqRules];
                      next[idx] = { ...rule, matchMode: e.target.value };
                      updateSection('autoAnswer', { faqRules: next });
                    }}
                  >
                    <option value="any">Match ANY keyword</option>
                    <option value="all">Match ALL keywords</option>
                    <option value="exact">Exact message match</option>
                  </select>
                </div>
                <div className="bot-field">
                  <label>Trigger Keywords (comma-separated)</label>
                  <input
                    type="text"
                    value={Array.isArray(rule.triggerKeywords) ? rule.triggerKeywords.join(', ') : rule.triggerKeywords}
                    onChange={(e) => {
                      const next = [...form.autoAnswer.faqRules];
                      next[idx] = {
                        ...rule,
                        triggerKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      updateSection('autoAnswer', { faqRules: next });
                    }}
                    placeholder="how to trade, trade calculator"
                  />
                </div>
                <div className="bot-field">
                  <label>Site Page Link (optional relative path only, e.g. /values/calculator)</label>
                  <input
                    type="text"
                    value={rule.linkPath || ''}
                    onChange={(e) => {
                      const next = [...form.autoAnswer.faqRules];
                      next[idx] = { ...rule, linkPath: e.target.value.trim() };
                      updateSection('autoAnswer', { faqRules: next });
                    }}
                    placeholder="/values/calculator"
                  />
                </div>
              </div>

              <div className="bot-field">
                <label>Verified Answer Text</label>
                <textarea
                  rows={2}
                  value={rule.answer}
                  onChange={(e) => {
                    const next = [...form.autoAnswer.faqRules];
                    next[idx] = { ...rule, answer: e.target.value };
                    updateSection('autoAnswer', { faqRules: next });
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'autoReact' && (
        <div className="card bot-panel">
          <div className="bot-toggle-row">
            <div className="bot-toggle-copy">
              <strong>Enable Channel Auto-Reactions & Auto-Threads</strong>
              <small>Configured rules can react in selected channels and create public discussion threads. W/F/L detection has its own switch below.</small>
            </div>
            <input
              type="checkbox"
              checked={form.autoReact.enabled}
              onChange={(e) => updateSection('autoReact', { enabled: e.target.checked })}
            />
          </div>

          <label className="bot-toggle-row">
            <span className="bot-toggle-copy">
              <strong>Auto React to W/L Messages</strong>
              <small>Detects W/L, W-L, W L, WL, and punctuation/spacing variants. Defaults to 🇼, 🇫, 🇱, and you can replace them with this server’s custom emojis.</small>
            </span>
            <input
              type="checkbox"
              checked={form.autoReact.wflEnabled !== false}
              onChange={(e) => updateSection('autoReact', { wflEnabled: e.target.checked })}
            />
          </label>

          <div className="bot-field">
            <label>W / F / L Reaction Emojis (comma-separated, in that order)</label>
            <input
              type="text"
              value={(form.autoReact.wflEmojis || []).join(', ')}
              onChange={(e) => updateSection('autoReact', {
                wflEmojis: e.target.value.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 3),
              })}
              placeholder="🇼, 🇫, 🇱"
            />
            <small>Enter W, F, L in order, comma-separated. Custom server emoji may be entered as <code>&lt;:name:emojiId&gt;</code> (or <code>&lt;a:name:emojiId&gt;</code> for animated emoji).</small>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Channel Rules ({form.autoReact.rules.length})</h3>
            <button
              type="button"
              className="filled"
              onClick={() =>
                updateSection('autoReact', {
                  rules: [
                    ...form.autoReact.rules,
                    {
                      id: `react-${Date.now().toString(36)}`,
                      channelId: '',
                      emojis: ['👍', '👎'],
                      keywordFilter: '',
                      createThread: false,
                      threadNamePrefix: 'Discussion',
                      enabled: true,
                    },
                  ],
                })
              }
            >
              + Add Reaction Rule
            </button>
          </div>

          {form.autoReact.rules.map((rule, idx) => (
            <div key={rule.id || idx} className="bot-rule-card">
              <div className="bot-rule-head">
                <strong>Rule #{idx + 1}</strong>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.82rem' }}>
                    <input
                      type="checkbox"
                      checked={rule.enabled !== false}
                      onChange={(e) => {
                        const next = [...form.autoReact.rules];
                        next[idx] = { ...rule, enabled: e.target.checked };
                        updateSection('autoReact', { rules: next });
                      }}
                    />
                    Enabled
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateSection('autoReact', {
                        rules: form.autoReact.rules.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="bot-grid-2">
                <ChannelPicker
                  label="Channel"
                  value={rule.channelId}
                  onChange={(val) => {
                    const next = [...form.autoReact.rules];
                    next[idx] = { ...rule, channelId: val };
                    updateSection('autoReact', { rules: next });
                  }}
                  channels={channels}
                />
                <div className="bot-field">
                  <label>Emojis (comma or space separated, max 8)</label>
                  <input
                    type="text"
                    value={Array.isArray(rule.emojis) ? rule.emojis.join(' ') : rule.emojis}
                    onChange={(e) => {
                      const next = [...form.autoReact.rules];
                      next[idx] = {
                        ...rule,
                        emojis: e.target.value.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean),
                      };
                      updateSection('autoReact', { rules: next });
                    }}
                    placeholder="👍 👎"
                  />
                </div>
                <div className="bot-field">
                  <label>Optional Keyword Filter (leave empty to react to all messages)</label>
                  <input
                    type="text"
                    value={rule.keywordFilter || ''}
                    onChange={(e) => {
                      const next = [...form.autoReact.rules];
                      next[idx] = { ...rule, keywordFilter: e.target.value };
                      updateSection('autoReact', { rules: next });
                    }}
                  />
                </div>
                <div className="bot-field">
                  <label>Auto-Thread Prefix (when thread creation is on)</label>
                  <input
                    type="text"
                    value={rule.threadNamePrefix || ''}
                    onChange={(e) => {
                      const next = [...form.autoReact.rules];
                      next[idx] = { ...rule, threadNamePrefix: e.target.value };
                      updateSection('autoReact', { rules: next });
                    }}
                  />
                </div>
              </div>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.85rem' }}>
                <input
                  type="checkbox"
                  checked={Boolean(rule.createThread)}
                  onChange={(e) => {
                    const next = [...form.autoReact.rules];
                    next[idx] = { ...rule, createThread: e.target.checked };
                    updateSection('autoReact', { rules: next });
                  }}
                />
                Automatically create a public discussion thread on each message
              </label>
            </div>
          ))}
        </div>
      )}

      {tab === 'systems' && (
        <div className="card bot-panel">
          <h3>Server Systems</h3>
          <div className="bot-toggle-row">
            <span className="bot-toggle-copy">
              <strong>Starboard</strong>
              <small>Post a message to the starboard after it receives the set number of ⭐ reactions. The post updates as the count changes.</small>
            </span>
            <input
              type="checkbox"
              checked={form.starboard.enabled !== false}
              onChange={(e) => updateSection('starboard', { enabled: e.target.checked })}
            />
          </div>
          <div className="bot-grid-2">
            <ChannelPicker
              label="Starboard Channel"
              value={form.starboard.channelId}
              onChange={(val) => updateSection('starboard', { channelId: val })}
              channels={channels}
              placeholder="1531181687415771288"
            />
            <div className="bot-field">
              <label>Stars Needed</label>
              <input
                type="number"
                min={2}
                max={100}
                value={form.starboard.threshold}
                onChange={(e) => updateSection('starboard', { threshold: Number(e.target.value) || 5 })}
              />
            </div>
          </div>

          <div className="bot-toggle-row">
            <span className="bot-toggle-copy">
              <strong>Leveling</strong>
              <small>Unlimited levels with saved XP, a 60 second anti-spam cooldown, and no daily XP cap.</small>
            </span>
            <input
              type="checkbox"
              checked={form.leveling.enabled !== false}
              onChange={(e) => updateSection('leveling', { enabled: e.target.checked })}
            />
          </div>
          <div className="bot-grid-2">
            <div className="bot-field">
              <label>XP per Message, Minimum</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={form.leveling.xpMin}
                onChange={(e) => updateSection('leveling', { xpMin: Number(e.target.value) || 15 })}
              />
            </div>
            <div className="bot-field">
              <label>XP per Message, Maximum</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={form.leveling.xpMax}
                onChange={(e) => updateSection('leveling', { xpMax: Number(e.target.value) || 25 })}
              />
            </div>
            <div className="bot-field">
              <label>XP Cooldown in Seconds</label>
              <input
                type="number"
                min={0}
                max={3600}
                value={form.leveling.xpCooldownSeconds}
                onChange={(e) => updateSection('leveling', { xpCooldownSeconds: Number(e.target.value) || 0 })}
              />
            </div>
            <ChannelPicker
              label="Level Up Announcement Channel (optional)"
              value={form.leveling.levelUpChannelId}
              onChange={(val) => updateSection('leveling', { levelUpChannelId: val })}
              channels={channels}
            />
          </div>

          <div className="bot-toggle-row">
            <span className="bot-toggle-copy">
              <strong>Auto Updating Embeds</strong>
              <small>Refreshes these four messages when supported placeholders are present. The messages must be posted by this bot so Discord allows edits.</small>
            </span>
            <input
              type="checkbox"
              checked={form.autoEmbeds.enabled !== false}
              onChange={(e) => updateSection('autoEmbeds', { enabled: e.target.checked })}
            />
          </div>
          <div className="bot-field">
            <label>Refresh Interval in Seconds</label>
            <input
              type="number"
              min={30}
              max={3600}
              value={form.autoEmbeds.refreshSeconds}
              onChange={(e) => updateSection('autoEmbeds', { refreshSeconds: Number(e.target.value) || 60 })}
            />
            <small>Placeholders: <code>{'{{humanMembers}}'}</code>, <code>{'{{serverName}}'}</code>, <code>{'{{botStatus}}'}</code>, <code>{'{{botUptime}}'}</code>, <code>{'{{autoModStatus}}'}</code>, <code>{'{{totalMessages}}'}</code>, <code>{'{{topLevelMembers}}'}</code>, <code>{'{{starboardChannel}}'}</code>, <code>{'{{updatedAt}}'}</code>.</small>
          </div>
          <div className="bot-safety-note">
            <strong>Configured message targets:</strong> 4 messages from the supplied Discord links. If any is authored by another user or bot, Discord will not let this bot edit it. Post the embed from this bot and include the placeholders above to make it live.
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card bot-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'honeypot', label: '🍯 Honeypot' },
                { id: 'mod', label: '🛡️ Automod' },
                { id: 'answer', label: '💬 Auto-Answer' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={logFilter === f.id ? 'filled' : ''}
                  onClick={() => setLogFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={handleClearLogs} disabled={!botState.logs.length}>
              🗑️ Clear Logs
            </button>
          </div>

          {filteredLogs.length === 0 ? (
            <p className="admin-muted">No recorded bot activity logs in this view yet.</p>
          ) : (
            <div className="bot-logs-list">
              {filteredLogs.map((entry, i) => (
                <div key={entry.id || i} className="bot-log-item">
                  <div className="bot-log-meta">
                    <strong>{entry.level?.toUpperCase() || 'INFO'}</strong>
                    <span>{entry.action}</span>
                    {entry.userTag && <span>· User: {entry.userTag}</span>}
                    {entry.channelName && <span>· #{entry.channelName}</span>}
                    {typeof entry.dmSent === 'boolean' && (
                      <span>· {entry.dmSent ? 'DM sent' : 'DM closed'}</span>
                    )}
                    <span>· {entry.at ? new Date(entry.at).toLocaleString() : ''}</span>
                  </div>
                  {entry.detail && <div>{entry.detail}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {dirty && (
        <div className="bot-save-bar" role="region" aria-label="Unsaved bot changes">
          <span>● Unsaved Discord bot settings</span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={() => setForm(savedConfig)} disabled={saving}>
              Discard
            </button>
            <button type="button" className="filled" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : '💾 Save Bot Settings'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
