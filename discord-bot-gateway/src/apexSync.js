import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidSnowflake } from './safety.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_PATH = path.resolve(__dirname, '../data/fallback-overrides.json');

export function stripLargeDataUris(value) {
  if (typeof value === 'string') return value.startsWith('data:') ? undefined : value;
  if (Array.isArray(value)) return value.map(stripLargeDataUris).filter((item) => item !== undefined);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      const cleaned = stripLargeDataUris(val);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return value;
}

export function normalizeSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/['’"]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeCompact(text) {
  return normalizeSlug(text).replace(/-/g, '');
}

export function formatCompactNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return 'N/A';
  const upper = String(raw).trim().toUpperCase();
  if (upper === 'O/C' || upper === 'OC' || upper === 'N/A') return upper === 'OC' ? 'O/C' : upper;
  const num = Number(raw);
  if (!Number.isFinite(num)) return String(raw);
  if (num === 0) return '0';
  const abs = Math.abs(num);
  const tiers = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [div, suffix] of tiers) {
    if (abs >= div) {
      const val = (num / div).toFixed(2).replace(/\.?0+$/, '');
      return `${val}${suffix}`;
    }
  }
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

export const PRODUCTION_SITE_BASE_URL = 'https://apexballvalueswiki.github.io';
export const TEST_REALM_SITE_BASE_URL = 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI';

export function defaultBotConfig() {
  return {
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
}

export function mergeBotConfig(incoming = {}) {
  const defaults = defaultBotConfig();
  const source = incoming && typeof incoming === 'object' ? incoming : {};
  return {
    ...defaults,
    ...source,
    guildId: isValidSnowflake(source.guildId) ? String(source.guildId) : defaults.guildId,
    loggingChannelId: source.loggingChannelId ?? defaults.loggingChannelId,
    memberCountChannelId: source.memberCountChannelId ?? defaults.memberCountChannelId,
    honeypot: { ...defaults.honeypot, ...(source.honeypot || {}) },
    moderation: { ...defaults.moderation, ...(source.moderation || {}) },
    autoAnswer: { ...defaults.autoAnswer, ...(source.autoAnswer || {}) },
    autoReact: { ...defaults.autoReact, ...(source.autoReact || {}) },
    starboard: { ...defaults.starboard, ...(source.starboard || {}) },
    leveling: { ...defaults.leveling, ...(source.leveling || {}) },
    autoEmbeds: {
      ...defaults.autoEmbeds,
      ...(source.autoEmbeds || {}),
      targets: Array.isArray(source.autoEmbeds?.targets) ? source.autoEmbeds.targets : defaults.autoEmbeds.targets,
    },
  };
}

export function buildCatalogFromBundle(bundle = {}) {
  const clean = stripLargeDataUris(bundle) || {};
  const deletedSet = new Set(Array.isArray(clean.deletedUnits) ? clean.deletedUnits.map(normalizeSlug) : []);
  const values = clean.valueOverrides && typeof clean.valueOverrides === 'object' ? clean.valueOverrides : {};
  const wikis = clean.wikiOverrides && typeof clean.wikiOverrides === 'object' ? clean.wikiOverrides : {};
  const maps = clean.mapOverrides && typeof clean.mapOverrides === 'object' ? clean.mapOverrides : {};
  const crates = clean.crateOverrides && typeof clean.crateOverrides === 'object' ? clean.crateOverrides : {};
  const materials = clean.materialOverrides && typeof clean.materialOverrides === 'object' ? clean.materialOverrides : {};
  const items = clean.itemOverrides && typeof clean.itemOverrides === 'object' ? clean.itemOverrides : {};
  const unitsLookup = clean.unitsLookup && typeof clean.unitsLookup === 'object' ? clean.unitsLookup : {};

  const entriesBySlug = new Map();

  function upsert(slugRaw, kind, patch) {
    const slug = normalizeSlug(slugRaw);
    if (!slug || deletedSet.has(slug)) return;
    const prev = entriesBySlug.get(slug) || {
      slug,
      kind,
      name: patch.name || unitsLookup[slug]?.name || slug,
      rarity: patch.rarity || unitsLookup[slug]?.rarity || '',
      type: patch.type || unitsLookup[slug]?.type || '',
      value: null,
      wiki: null,
      extra: null,
    };
    entriesBySlug.set(slug, {
      ...prev,
      kind: prev.kind || kind,
      name: patch.name || prev.name,
      rarity: patch.rarity || prev.rarity,
      type: patch.type || prev.type,
      value: patch.value !== undefined ? patch.value : prev.value,
      wiki: patch.wiki !== undefined ? patch.wiki : prev.wiki,
      extra: patch.extra !== undefined ? patch.extra : prev.extra,
    });
  }

  for (const [slug, meta] of Object.entries(unitsLookup)) {
    upsert(slug, 'unit', { name: meta?.name, rarity: meta?.rarity, type: meta?.type });
  }
  for (const [slug, row] of Object.entries(wikis)) {
    upsert(slug, 'unit', { name: row?.name, rarity: row?.rarity, type: row?.type, wiki: row });
  }
  for (const [slug, row] of Object.entries(values)) {
    upsert(slug, 'unit', { name: row?.name, rarity: row?.rarity, value: row });
  }
  for (const [slug, row] of Object.entries(maps)) {
    upsert(slug, 'map', { name: row?.name || slug, extra: row });
  }
  for (const [slug, row] of Object.entries(crates)) {
    upsert(slug, 'crate', { name: row?.name || slug, extra: row });
  }
  for (const [slug, row] of Object.entries(materials)) {
    upsert(slug, 'material', { name: row?.name || slug, extra: row });
  }
  for (const [slug, row] of Object.entries(items)) {
    upsert(slug, 'item', { name: row?.name || slug, extra: row });
  }

  const allEntries = [...entriesBySlug.values()];
  const aliasIndex = new Map();

  const registerAlias = (alias, entry) => {
    const compact = normalizeCompact(alias);
    if (!compact || compact.length < 2) return;
    if (!aliasIndex.has(compact)) aliasIndex.set(compact, entry);
  };

  for (const entry of allEntries) {
    registerAlias(entry.slug, entry);
    registerAlias(entry.name, entry);
    const nameNoParens = String(entry.name || '').replace(/\([^)]*\)/g, '').trim();
    if (nameNoParens && nameNoParens !== entry.name) registerAlias(nameNoParens, entry);
    const parenMatch = String(entry.name || '').match(/\(([^)]+)\)/);
    if (parenMatch && parenMatch[1].trim().length >= 3) {
      registerAlias(parenMatch[1], entry);
    }
  }

  return {
    version: Number(clean.__v) || 0,
    syncedAt: new Date().toISOString(),
    entriesBySlug,
    allEntries,
    aliasIndex,
    deletedSet,
  };
}

export function findCatalogEntry(catalog, rawQuery) {
  if (!catalog || !rawQuery) return null;
  const slug = normalizeSlug(rawQuery);
  const compact = normalizeCompact(rawQuery);
  if (!compact || compact.length < 2) return null;

  if (catalog.entriesBySlug.has(slug)) return catalog.entriesBySlug.get(slug);
  if (catalog.aliasIndex.has(compact)) return catalog.aliasIndex.get(compact);

  // Prefix / contained token scoring (deterministic, avoids noisy 1-letter false hits)
  let best = null;
  let bestScore = 0;
  const queryTokens = slug.split('-').filter((t) => t.length >= 2);
  if (!queryTokens.length) return null;

  for (const entry of catalog.allEntries) {
    const entryCompact = normalizeCompact(entry.name);
    const entrySlug = entry.slug;
    if (!entryCompact) continue;

    if (entryCompact.startsWith(compact) && compact.length >= 4) {
      const score = 90 - Math.min(30, entryCompact.length - compact.length);
      if (score > bestScore) {
        best = entry;
        bestScore = score;
      }
      continue;
    }

    const entryWords = entrySlug.split('-');
    const matchedTokens = queryTokens.filter((tok) => entryWords.includes(tok));
    if (matchedTokens.length === queryTokens.length) {
      const coverage = matchedTokens.length / Math.max(1, entryWords.length);
      const score = Math.round(60 + coverage * 25);
      if (score > bestScore) {
        best = entry;
        bestScore = score;
      }
    }
  }

  return bestScore >= 65 ? best : null;
}

export function searchCatalogEntries(catalog, rawQuery, limit = 8) {
  if (!catalog || !rawQuery) return [];
  const compact = normalizeCompact(rawQuery);
  const lower = String(rawQuery).toLowerCase().trim();
  if (!compact) return [];
  const scored = [];
  for (const entry of catalog.allEntries) {
    const eCompact = normalizeCompact(entry.name);
    const eRarity = String(entry.rarity || '').toLowerCase();
    const eType = String(entry.type || '').toLowerCase();
    let score = 0;
    if (entry.slug === normalizeSlug(rawQuery) || eCompact === compact) score = 100;
    else if (eCompact.includes(compact)) score = 80;
    else if (eRarity.includes(lower) || eType.includes(lower)) score = 50;
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((row) => row.entry);
}

export class ApexBotSync {
  constructor({ apexDbUrl, botSecret, siteBaseUrl = PRODUCTION_SITE_BASE_URL, fetchImpl = globalThis.fetch } = {}) {
    this.apexDbUrl = String(apexDbUrl || '').replace(/\/+$/, '');
    this.botSecret = String(botSecret || '');
    this.siteBaseUrl = String(siteBaseUrl || PRODUCTION_SITE_BASE_URL).replace(/\/+$/, '');
    this.fetch = fetchImpl;
    this.config = defaultBotConfig();
    this.configStatus = { synced: false, lastSyncAt: null, error: 'not_synced' };
    this.catalog = buildCatalogFromBundle({});
    this.pendingLogs = [];
    this.lastBundleVersion = -1;
    this.startedAt = Date.now();
    this.stats = {
      answersSent: 0,
      honeypotTriggers: 0,
      modActions: 0,
      reactionsAdded: 0,
      levelXpAwarded: 0,
      levelUps: 0,
      starboardPosts: 0,
      dbSyncedAt: '',
      dbEntryCount: 0,
    };
  }

  loadFallbackSnapshot(snapshotPath = FALLBACK_PATH) {
    try {
      if (fs.existsSync(snapshotPath)) {
        const parsed = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
        this.catalog = buildCatalogFromBundle(parsed);
        this.lastBundleVersion = this.catalog.version;
        this.stats.dbEntryCount = this.catalog.allEntries.length;
        this.stats.dbSyncedAt = this.catalog.syncedAt;
        return true;
      }
    } catch (err) {
      console.warn('[apexSync] Could not load fallback snapshot:', err.message);
    }
    return false;
  }

  async syncOnce() {
    if (!this.apexDbUrl || typeof this.fetch !== 'function') return { ok: false, reason: 'missing_fetch' };
    const results = { dbUpdated: false, configUpdated: false };

    try {
      const verRes = await this.fetch(`${this.apexDbUrl}/overrides/version`, { headers: { Accept: 'application/json' } });
      let shouldFetchBundle = this.catalog.allEntries.length === 0;
      if (verRes.ok) {
        const verJson = await verRes.json().catch(() => null);
        const liveV = Number(verJson?.v) || 0;
        if (liveV !== this.lastBundleVersion) shouldFetchBundle = true;
      } else {
        shouldFetchBundle = true;
      }

      if (shouldFetchBundle) {
        const res = await this.fetch(`${this.apexDbUrl}/overrides`, { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const bundle = await res.json();
          this.catalog = buildCatalogFromBundle(bundle);
          this.lastBundleVersion = this.catalog.version;
          this.stats.dbEntryCount = this.catalog.allEntries.length;
          this.stats.dbSyncedAt = this.catalog.syncedAt;
          results.dbUpdated = true;
        }
      }
    } catch (err) {
      console.warn('[apexSync] Live DB sync error:', err.message);
    }

    if (!this.botSecret) {
      this.configStatus = { synced: false, lastSyncAt: new Date().toISOString(), error: 'missing_bot_secret' };
    } else {
      try {
        const cfgRes = await this.fetch(`${this.apexDbUrl}/discord-bot/config`, {
          headers: { Accept: 'application/json', 'X-Bot-Secret': this.botSecret },
        });
        if (!cfgRes.ok) {
          this.configStatus = { synced: false, lastSyncAt: new Date().toISOString(), error: `http_${cfgRes.status}` };
          console.warn(`[apexSync] Config sync failed: HTTP ${cfgRes.status}`);
        } else {
          const body = await cfgRes.json();
          if (body?.config && typeof body.config === 'object') {
            this.config = mergeBotConfig(body.config);
            this.configStatus = { synced: true, lastSyncAt: new Date().toISOString(), error: '' };
            results.configUpdated = true;
          } else {
            this.configStatus = { synced: false, lastSyncAt: new Date().toISOString(), error: 'missing_config' };
            console.warn('[apexSync] Config sync returned no config object.');
          }
        }
      } catch (err) {
        this.configStatus = { synced: false, lastSyncAt: new Date().toISOString(), error: 'request_failed' };
        console.warn('[apexSync] Config sync error:', err.message);
      }
    }

    await this.flushLogs();
    return { ok: true, ...results };
  }

  async loadLevelState(guildId) {
    if (!this.apexDbUrl || !this.botSecret || !isValidSnowflake(guildId) || typeof this.fetch !== 'function') return null;
    try {
      const res = await this.fetch(`${this.apexDbUrl}/discord-bot/levels?guildId=${encodeURIComponent(guildId)}`, {
        headers: { Accept: 'application/json', 'X-Bot-Secret': this.botSecret },
      });
      if (!res.ok) return null;
      const body = await res.json();
      return body?.users && typeof body.users === 'object' ? body : null;
    } catch {
      return null;
    }
  }

  async saveLevelState(guildId, users) {
    if (!this.apexDbUrl || !this.botSecret || !isValidSnowflake(guildId) || typeof this.fetch !== 'function') return false;
    try {
      const res = await this.fetch(`${this.apexDbUrl}/discord-bot/levels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bot-Secret': this.botSecret,
        },
        body: JSON.stringify({ guildId, users }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  queueLog(entry) {
    this.pendingLogs.unshift({
      id: entry.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: entry.at || new Date().toISOString(),
      ...entry,
    });
    if (this.pendingLogs.length > 200) this.pendingLogs.length = 200;
  }

  async flushLogs() {
    if (!this.apexDbUrl || !this.botSecret || !this.pendingLogs.length || typeof this.fetch !== 'function') return false;
    const batch = this.pendingLogs.splice(0, 40);
    try {
      const res = await this.fetch(`${this.apexDbUrl}/discord-bot/logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bot-Secret': this.botSecret,
        },
        body: JSON.stringify({ entries: batch }),
      });
      if (!res.ok) {
        this.pendingLogs.unshift(...batch.slice(0, 40));
        return false;
      }
      return true;
    } catch {
      this.pendingLogs.unshift(...batch.slice(0, 40));
      return false;
    }
  }

  async sendHeartbeat(guildMetadata = {}) {
    if (!this.apexDbUrl || !this.botSecret || typeof this.fetch !== 'function') return false;
    const payload = {
      ...guildMetadata,
      version: '1.0.0',
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      stats: { ...this.stats },
    };
    try {
      const res = await this.fetch(`${this.apexDbUrl}/discord-bot/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bot-Secret': this.botSecret,
        },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
