/**
 * Webhook System: verified & sanitized external change notifications with rich
 * Discord changelog embeds.
 * Security guards:
 *  - Rejects non-HTTPS, localhost, private/link-local IPs, and invalid URLs.
 *  - Restricts Discord hooks to official discord.com/discordapp.com webhook paths.
 *  - Strips sensitive fields and neutralizes mass-mention pings before dispatch.
 */

const WEBHOOK_KEY = 'apex-webhooks-v1';
const DISCORD_HOOK_RE = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,22}\/[A-Za-z0-9_-]{40,}$/;
const SENSITIVE_KEY_RE = /(?:passcode|password|token|secret|webhook|email|authorization|cookie|apikey|api_key|credential)/i;

function isPrivateOrLocalHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [, a, b] = ipv4.map(Number);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validateWebhookUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:') return { ok: false, reason: 'HTTPS is required' };
    if (u.username || u.password) return { ok: false, reason: 'Embedded credentials are not allowed' };
    if (isPrivateOrLocalHost(u.hostname)) return { ok: false, reason: 'Private or local hosts are blocked' };
    if (/(?:^|\.)discord(?:app)?\.com$/i.test(u.hostname) && !DISCORD_HOOK_RE.test(u.href)) {
      return { ok: false, reason: 'Invalid Discord webhook format' };
    }
    return { ok: true, url: u.href, isDiscord: DISCORD_HOOK_RE.test(u.href) };
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }
}

export function scrubText(value) {
  return String(value ?? '')
    .replace(/@(everyone|here)/gi, '@ $1')
    .replace(/<@[!&]?\d+>/g, '[mention]')
    .replace(/https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[^\s)\]]+/gi, '[REDACTED-WEBHOOK]');
}

export function sanitizeWebhookPayload(value, depth = 0) {
  if (depth > 5) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeWebhookPayload(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = sanitizeWebhookPayload(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function eventAppearance(event, data = {}) {
  const e = String(event || '').toLowerCase();
  const trend = String(data.trend || data.status || '').toLowerCase();
  if (e === 'value_change') {
    if (trend === 'falling' || trend === 'slowly_dropping' || Number(data.delta) < 0) {
      return { color: 0xf87171, label: 'Value Update', badge: 'Market Drop' };
    }
    if (trend === 'rising' || trend === 'slowly_rising' || Number(data.delta) > 0) {
      return { color: 0x34d399, label: 'Value Update', badge: 'Market Rise' };
    }
    return { color: 0x38bdf8, label: 'Value Update', badge: 'Market Adjustment' };
  }
  if (e === 'wiki_change') return { color: 0x59d1ff, label: 'WIKI Update', badge: 'Database Edit' };
  if (e === 'announcement') return { color: 0xffd76a, label: 'Site Announcement', badge: 'Broadcast' };
  if (e === 'delete' || e === 'unit_deleted') return { color: 0xef4444, label: 'Entry Removed', badge: 'Deletion' };
  return { color: 0x94a3b8, label: scrubText(event || 'Changelog Update'), badge: 'Changelog' };
}

export function buildDiscordChangelogEmbed(event, safeData = {}, timestamp = new Date().toISOString()) {
  const data = safeData && typeof safeData === 'object' ? safeData : {};
  const meta = eventAppearance(event, data);
  const targetName = scrubText(data.name || data.title || data.slug || 'Site Entry');
  const section = scrubText(data.section || (event === 'value_change' ? 'Values' : event === 'wiki_change' ? 'WIKI' : 'Changelog'));
  const fields = [
    { name: 'Entry', value: targetName, inline: true },
    { name: 'Section', value: section, inline: true },
  ];

  if (data.rarity) fields.push({ name: 'Rarity', value: scrubText(data.rarity), inline: true });

  if (data.before !== undefined || data.after !== undefined) {
    const beforeTxt = scrubText(data.before ?? 'N/A');
    const afterTxt = scrubText(data.after ?? 'N/A');
    fields.push({ name: 'Change', value: `${beforeTxt} -> ${afterTxt}`.slice(0, 1024), inline: false });
  } else if (data.summary || data.detail || data.message) {
    fields.push({ name: 'Details', value: scrubText(data.summary || data.detail || data.message).slice(0, 1024), inline: false });
  }

  const metrics = [
    data.value != null ? `Value: ${scrubText(data.value)}` : null,
    data.gems != null ? `Gems: ${scrubText(data.gems)}` : null,
    data.coins != null ? `Coins: ${scrubText(data.coins)}` : null,
    data.demand ? `Demand: ${scrubText(data.demand)}` : null,
    data.scarcity ? `Scarcity: ${scrubText(data.scarcity)}` : null,
    data.trend || data.status ? `Status: ${scrubText(data.trend || data.status)}` : null,
  ].filter(Boolean);

  if (metrics.length > 0) {
    fields.push({ name: 'Snapshot', value: metrics.join(' | ').slice(0, 1024), inline: false });
  }

  const editorName = data.editorName || data.updatedByName || data.byName || null;
  if (editorName) {
    fields.push({ name: 'Updated by', value: scrubText(editorName), inline: true });
  }

  const embed = {
    author: { name: `Apex WIKI & Values | ${meta.badge}` },
    title: `${meta.label}: ${targetName}`.slice(0, 256),
    description: scrubText(data.note || data.notes || `${section} update published live on Apex WIKI & Values.`).slice(0, 2048),
    color: meta.color,
    fields: fields.slice(0, 12),
    footer: { text: 'Apex WIKI & Values Changelog' },
    timestamp,
  };

  if (typeof data.imageUrl === 'string' && /^https:\/\//i.test(data.imageUrl)) {
    embed.thumbnail = { url: data.imageUrl };
  }
  if (typeof data.url === 'string' && /^https:\/\//i.test(data.url)) {
    embed.url = data.url;
  }

  return embed;
}

export function loadWebhooks() {
  try {
    const raw = localStorage.getItem(WEBHOOK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((h) => validateWebhookUrl(h?.url).ok) : [];
  } catch { return []; }
}

export function saveWebhooks(hooks) {
  try {
    const clean = (Array.isArray(hooks) ? hooks : []).filter((h) => validateWebhookUrl(h?.url).ok);
    localStorage.setItem(WEBHOOK_KEY, JSON.stringify(clean));
  } catch { /* ignore */ }
}

export function addWebhook(url, events = ['value_change', 'wiki_change', 'announcement']) {
  const check = validateWebhookUrl(url);
  if (!check.ok) throw new Error(check.reason);
  const hooks = loadWebhooks();
  hooks.push({ url: check.url, events, id: Date.now() });
  saveWebhooks(hooks);
}

export function removeWebhook(id) {
  const hooks = loadWebhooks().filter((h) => h.id !== id);
  saveWebhooks(hooks);
}

export async function triggerWebhooks(event, data) {
  const hooks = loadWebhooks().filter((h) => Array.isArray(h.events) && h.events.includes(event));
  const safeData = sanitizeWebhookPayload(data);
  const timestamp = new Date().toISOString();

  for (const hook of hooks) {
    const check = validateWebhookUrl(hook.url);
    if (!check.ok) continue;
    try {
      const body = check.isDiscord
        ? {
            username: 'Apex WIKI & Values',
            allowed_mentions: { parse: [] },
            embeds: [buildDiscordChangelogEmbed(event, safeData, timestamp)],
          }
        : { event: scrubText(event), data: safeData, timestamp };

      await fetch(check.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      console.warn('Webhook delivery failed (endpoint details redacted).');
    }
  }
}
