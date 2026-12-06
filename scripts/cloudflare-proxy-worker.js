// APEX — Cloudflare KV worker: the live Values & WIKI database.
// Deploy: Dashboard -> Workers & Pages -> create/paste this code, then
// Settings -> KV Namespace Bindings -> bind "APEX_OVERRIDES" -> Deploy.

// Build marker for this worker — bump on every deploy so the admin panel
// can tell the team when a deploy is still pending.
const WORKER_VERSION = '2026-11-16.8';
// Features this worker build actually implements. The admin panel reads this so
// a stale deploy cannot silently fall back to one-publish-per-row and burn the
// free daily KV write allowance without anyone noticing.
const WORKER_CAPABILITIES = [
  'batch-commit',
  'kv-write-budget',
  'backup-throttle',
  'exact-put-counting',
  'image-store',
  'instant-announcements',
  'lean-writes',
  'd1-storage',
  'edge-cache',
  'tiered-cache',
  'kv-throttled-mirror',
  'discord-webhooks',
  'update-logs',
  'discord-bot-dashboard',
  'discord-bot-leveling',
  'discord-bot-wfl-reactions',
  'exist-counts',
];

// Browser origins permitted to call state-changing endpoints. Public GETs are
// open, but no credentials are ever accepted from an unlisted origin and no
// wildcard + credentials combination is emitted. Add localhost here only when
// running a local development copy of the worker.
const ALLOWED_ORIGINS = new Set([
  'https://apexballvalueswiki.github.io',
  'https://zenithvalues.github.io',
  // Preview / local development hosts. Without these a dev server or a preview
  // deployment is CORS-blocked, the bundle fetch fails and the app silently
  // falls back to the baked snapshot — which looked like "the databases are
  // disconnected" (operator, 2026-11-12). Any *.github.io page of this project
  // and localhost on any port are allowed; nothing else is.
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
]);
const ADMIN_HEADERS = 'Content-Type, X-Admin-Email, X-Admin-Passcode, X-Admin-Session, If-None-Match';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function isWriteMethod(method) { return method === 'POST' || method === 'DELETE' || method === 'PUT'; }
function requestOrigin(request) { return request.headers.get('Origin') || ''; }
function isAllowedOrigin(origin) {
  if (!origin) return true; // non-browser client: not a CSRF vector
  if (ALLOWED_ORIGINS.has(origin)) return true;
  // Any localhost / 127.0.0.1 port (vite dev + preview) and any *.github.io
  // origin, so a preview deploy can never be CORS-blocked.
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    || /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin);
}

function originAllowed(request) {
  return isAllowedOrigin(requestOrigin(request));
}

async function hmacHex(secret, payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- Admin credential backend ----------------------------------------------
// No shared / guessable default passcode is ever created. Every credential is
// generated with crypto.getRandomValues and handed out exactly once (through a
// one-time invite link or an owner-triggered reset). KV is operator-only, so
// the map is kept readable by the existing per-endpoint guards, but invite
// tokens themselves are stored ONLY as SHA-256 digests.
const PASSCODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
const WEAK_PASSCODES = new Set(['apex2026', 'password', 'admin', '12345678', 'apex']);

function strongPasscode(length = 24) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => PASSCODE_ALPHABET[b % PASSCODE_ALPHABET.length]).join('');
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

// Actionable auth failures. The old backend returned the same "Unauthorized"
// for a wrong password, an unprovisioned editor and an email not on the roster,
// which is why a new editor could never tell what to do next.
function authFailure(code, status = 401) {
  const messages = {
    not_on_roster: 'This email is not on the APEX team roster. Ask the owner to add you first.',
    account_not_provisioned: 'This account has no passcode yet. Ask an owner or admin for an invite link.',
    invalid_passcode: 'Wrong email or passcode. Check the passcode you were given, or request a reset.',
    legacy_default: 'The old default passcode is disabled. Ask an owner for a secure invite link.',
    locked: 'Too many failed attempts. Try again in a few minutes.',
    forbidden: 'This action is for owners and admins only.',
    unauthorized: 'Please sign in to the admin panel first.',
  };
  return jsonResponse({ error: messages[code] || 'Unauthorized', code }, status);
}

function normalizeTeamEmail(value) {
  return String(value || '').trim().toLowerCase();
}

// Remove staff identifiers from all public data, including nested history rows.
const PRIVATE_PUBLIC_KEYS = new Set(['updated_by', 'updatedBy', 'created_by', 'createdBy', 'changed_by', 'changedBy', 'editor_email', 'editorEmail', 'author_email', 'authorEmail', 'email', 'sentBy', 'by']);
/** Standard reply headers for public, cross-origin reads (the site and the
 *  worker are different origins, and images are loaded with <img>). */
function corsFor(request) {
  const origin = request?.headers?.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : '*',
    Vary: 'Origin',
  };
}

function publicData(value) {
  if (Array.isArray(value)) return value.map(publicData);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !PRIVATE_PUBLIC_KEYS.has(key))
    .map(([key, item]) => [key, publicData(item)]));
}

// Simple in-memory fallback for initial tests/cold starts in case KV is not bound
let IN_MEMORY_DB_FALLBACK = null;
let IN_MEMORY_PASSWORDS_FALLBACK = null;
let IN_MEMORY_BUG_REPORTS = null;
let IN_MEMORY_ANNOUNCEMENTS_FALLBACK = null;
let IN_MEMORY_MAINTENANCE_FALLBACK = null;
let IN_MEMORY_FANART_FALLBACK = null;
let IN_MEMORY_EXIST_FALLBACK = null;
const IN_MEMORY_UNIT_IMAGES_FALLBACK = new Map();

function syncImageAliases(incoming) {
  if (!incoming || typeof incoming !== 'object') return incoming;
  const hasSnake = Object.prototype.hasOwnProperty.call(incoming, 'image_url');
  const hasCamel = Object.prototype.hasOwnProperty.call(incoming, 'imageUrl');
  if (hasSnake && !hasCamel) incoming.imageUrl = incoming.image_url;
  else if (hasCamel && !hasSnake) incoming.image_url = incoming.imageUrl;
  return incoming;
}

async function findInlineImageFallback(env, slug) {
  if (!slug) return null;
  try {
    const bundle = await readOverridesBundle(env);
    for (const sectionKey of Object.values(BUNDLE_SECTIONS)) {
      const row = bundle?.[sectionKey]?.[slug];
      if (!row || typeof row !== 'object') continue;
      for (const candidate of [row.image_url, row.imageUrl]) {
        if (typeof candidate === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(candidate)) {
          return candidate;
        }
      }
    }
  } catch { /* ignore fallback errors */ }
  return null;
}

// ---- LIVE EXIST COUNTS ------------------------------------------------------
// Roblox does NOT publish in-game "X exist" numbers through any public API.
// This worker accepts them from one of three AUTOMATIC publishers and
// republishes them through the SINGLE existing 60s /status poll:
//   1. push  — game-side HttpService / a bot POSTs /exist-counts/publish (HMAC)
//   2. feed  — a public JSON/CSV URL polled by a free Cloudflare cron
//   3. cloud — Roblox Open Cloud DataStore read with an owner-granted API key
// With no source configured the worker publishes NO numbers. Nothing is
// estimated, scraped from the in-game UI, or baked into the static site.
const EXIST_KV_KEY = 'existCounts';
const EXIST_META_KEY = 'existCountsMeta';
const EXIST_MAX_ENTRIES = 1000;
const EXIST_MAX_COUNT = 1_000_000_000_000;
const EXIST_MAX_DROP = 0.5;               // refuse a >50% one-shot drop
const EXIST_PUBLISH_SKEW_MS = 5 * 60 * 1000;
const EXIST_META_CACHE = { at: 0, value: null };
const EXIST_META_TTL_MS = 3000;

export function normalizeExistSlug(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 80);
}

function existNumeric(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return NaN;
  const cleaned = value.trim().replace(/[,_\s]/g, '');
  return /^\d+$/.test(cleaned) ? Number(cleaned) : NaN;
}

function existNumberFromRow(row) {
  for (const key of ['count', 'exist', 'exists', 'existCount', 'exist_count', 'total', 'quantity', 'supply']) {
    const n = existNumeric(row?.[key]);
    if (Number.isFinite(n)) return n;
  }
  return NaN;
}

function collectExistPlain(obj, out) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  for (const [key, value] of Object.entries(obj)) {
    // Keep the raw label until validateExistCounts can reject unsafe input
    // (normalizing here would silently turn paths/markup into valid slugs).
    const slug = String(key || '').trim();
    if (!slug) continue;
    const n = (value && typeof value === 'object') ? existNumberFromRow(value) : existNumeric(value);
    if (Number.isFinite(n)) out[slug] = Math.trunc(n);
  }
}

function collectExistArray(arr, out) {
  for (const row of arr) {
    if (!row || typeof row !== 'object') continue;
    const slug = String(row.slug || row.key || row.id || row.unit || row.name || row.item || '').trim();
    const n = existNumberFromRow(row);
    if (slug && Number.isFinite(n)) out[slug] = Math.trunc(n);
  }
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i += 1; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function collectExistCsv(text, out) {
  const lines = String(text).split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return;
  const cells = splitCsvLine;
  const head = cells(lines[0]).map((h) => h.toLowerCase());
  const slugIdx = head.findIndex((h) => ['slug', 'unit', 'name', 'item', 'id', 'key'].includes(h));
  const countIdx = head.findIndex((h) => ['count', 'exists', 'exist', 'existcount', 'exist_count', 'total', 'supply', 'quantity'].includes(h));
  const start = slugIdx >= 0 && countIdx >= 0 ? 1 : 0;
  const si = slugIdx >= 0 ? slugIdx : 0;
  const ci = countIdx >= 0 ? countIdx : 1;
  for (let i = start; i < lines.length; i += 1) {
    const row = cells(lines[i]);
    const slug = String(row[si] || '').trim();
    const n = existNumeric(row[ci]);
    if (slug && Number.isFinite(n)) out[slug] = Math.trunc(n);
  }
}

/** Accept a plain map, {counts:{...}}, an array of rows, or CSV. */
export function parseExistPayload(text) {
  const result = { counts: {}, source: 'feed', at: null };
  if (typeof text !== 'string' || !text.trim()) return { ...result, error: 'empty payload' };
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed;
    try { parsed = JSON.parse(trimmed); } catch { return { ...result, error: 'invalid JSON' }; }
    if (Array.isArray(parsed)) collectExistArray(parsed, result.counts);
    else if (parsed && typeof parsed === 'object') {
      if (parsed.counts && typeof parsed.counts === 'object') collectExistPlain(parsed.counts, result.counts);
      else if (Array.isArray(parsed.data)) collectExistArray(parsed.data, result.counts);
      else if (parsed.data && typeof parsed.data === 'object') collectExistPlain(parsed.data, result.counts);
      else collectExistPlain(parsed, result.counts);
      if (typeof parsed.source === 'string') result.source = parsed.source.slice(0, 40);
      if (typeof parsed.at === 'string') result.at = parsed.at.slice(0, 40);
    } else return { ...result, error: 'unsupported JSON shape' };
  } else {
    collectExistCsv(trimmed, result.counts);
  }
  return result;
}

/** Integer-only, bounded, and guarded against a corrupted feed wiping data. */
export function validateExistCounts(next, previous = {}, { allowReset = false } = {}) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) return { ok: false, error: 'counts must be an object' };
  const entries = Object.entries(next);
  if (!entries.length) return { ok: false, error: 'no counts supplied' };
  if (entries.length > EXIST_MAX_ENTRIES) return { ok: false, error: 'too many entries' };
  const clean = {};
  for (const [rawSlug, rawCount] of entries) {
    // Names may arrive as "ShowMan Ball"; spaces/case/hyphens are normalised,
    // but anything else (quotes, slashes, HTML) is a malformed feed.
    if (!/^[A-Za-z0-9 _-]{1,80}$/.test(String(rawSlug))) return { ok: false, error: `bad slug: ${rawSlug}` };
    const slug = normalizeExistSlug(rawSlug);
    if (!slug || !/^[a-z0-9_-]{1,80}$/.test(slug)) return { ok: false, error: `bad slug: ${rawSlug}` };
    const n = existNumeric(rawCount);
    if (!Number.isInteger(n) || n < 0 || n > EXIST_MAX_COUNT) return { ok: false, error: `bad count for ${slug}` };
    const prev = previous?.[slug];
    if (!allowReset && Number.isInteger(prev) && prev > 100 && n < prev * (1 - EXIST_MAX_DROP)) {
      return { ok: false, error: `${slug} dropped ${prev} to ${n}; refusing a broken feed` };
    }
    clean[slug] = n;
  }
  return { ok: true, counts: clean };
}

function sameExistCounts(a, b) {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

async function readExistState(env) {
  const empty = { v: 0, at: null, source: 'none', counts: {} };
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get(EXIST_KV_KEY) : IN_MEMORY_EXIST_FALLBACK;
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.counts || typeof parsed.counts !== 'object') return empty;
    return {
      v: Number(parsed.v) || 0,
      at: parsed.at || null,
      source: parsed.source || 'unknown',
      counts: parsed.counts,
    };
  } catch { return empty; }
}

/** Tiny metadata so /status never has to read the full counts object. */
async function readExistMeta(env) {
  if (EXIST_META_CACHE.value && Date.now() - EXIST_META_CACHE.at < EXIST_META_TTL_MS) return EXIST_META_CACHE.value;
  let meta = { v: 0, at: null, source: 'none', units: 0 };
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get(EXIST_META_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      meta = { v: Number(parsed.v) || 0, at: parsed.at || null, source: parsed.source || 'none', units: Number(parsed.units) || 0 };
    } else {
      const state = await readExistState(env);
      meta = { v: state.v, at: state.at, source: state.source, units: Object.keys(state.counts).length };
    }
  } catch { /* neutral: clients simply show no numbers */ }
  EXIST_META_CACHE.value = meta;
  EXIST_META_CACHE.at = Date.now();
  return meta;
}

/** Bumps the version ONLY when a count actually changed. */
async function writeExistState(env, counts, source) {
  const previous = await readExistState(env);
  if (sameExistCounts(previous.counts, counts)) return { ...previous, unchanged: true };
  const next = {
    v: previous.v + 1,
    at: new Date().toISOString(),
    source: String(source || 'unknown').slice(0, 40),
    counts,
  };
  const meta = { v: next.v, at: next.at, source: next.source, units: Object.keys(counts).length };
  const serialized = JSON.stringify(next);
  if (env.APEX_OVERRIDES) {
    await env.APEX_OVERRIDES.put(EXIST_KV_KEY, serialized);
    await env.APEX_OVERRIDES.put(EXIST_META_KEY, JSON.stringify(meta));
  } else {
    IN_MEMORY_EXIST_FALLBACK = serialized;
  }
  EXIST_META_CACHE.value = meta;
  EXIST_META_CACHE.at = Date.now();
  return next;
}

function existSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Two publisher forms, both timestamp-bounded against replay:
//   * X-Exist-Key  — plain shared key, for Luau/Roblox HttpService which has
//                    no built-in HMAC. Server-only Script: not replicated.
//   * X-Exist-Signature — HMAC-SHA256(timestamp + '.' + raw body), for bots.
async function verifyExistPublish(request, env, rawBody) {
  const secret = env.EXIST_PUBLISH_SECRET;
  if (!secret) return false;
  const ts = Number(request.headers.get('X-Exist-Timestamp'));
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > EXIST_PUBLISH_SKEW_MS) return false;
  const key = request.headers.get('X-Exist-Key') || '';
  if (existSafeEqual(key, secret)) return true;
  const sig = request.headers.get('X-Exist-Signature') || '';
  const expected = await hmacHex(secret, `${ts}.${rawBody}`);
  return existSafeEqual(sig, expected);
}

/** Called by the free Cloudflare cron. One small fetch, one conditional write. */
export async function ingestExistFeed(env, fetchImpl = fetch) {
  let text = null;
  let source = 'cron';
  try {
    if (env.EXIST_FEED_URL) {
      const res = await fetchImpl(env.EXIST_FEED_URL, { headers: { 'User-Agent': 'apex-exist-counts/1.0' } });
      if (!res.ok) return { ok: false, reason: `feed_http_${res.status}` };
      text = await res.text();
      source = 'feed';
    } else if (env.ROBLOX_API_KEY && env.ROBLOX_UNIVERSE_ID && env.EXIST_DATASTORE_NAME) {
      const base = `https://apis.roblox.com/datastores/v1/universes/${encodeURIComponent(env.ROBLOX_UNIVERSE_ID)}/standard-datastores/datastore/entries/entry`;
      const query = new URLSearchParams({
        datastoreName: env.EXIST_DATASTORE_NAME,
        scope: env.EXIST_DATASTORE_SCOPE || 'global',
        key: env.EXIST_DATASTORE_KEY || 'ExistCounts',
      });
      const res = await fetchImpl(`${base}?${query}`, { headers: { 'x-api-key': env.ROBLOX_API_KEY } });
      if (!res.ok) return { ok: false, reason: `opencloud_http_${res.status}` };
      text = await res.text();
      source = 'opencloud';
    } else {
      // Push-only installations do not need a cron at all.
      return { ok: false, reason: 'no_source_configured' };
    }
  } catch { return { ok: false, reason: 'fetch_failed' }; }
  const parsed = parseExistPayload(text);
  if (parsed.error) return { ok: false, reason: parsed.error };
  const check = validateExistCounts(parsed.counts, (await readExistState(env)).counts);
  if (!check.ok) return { ok: false, reason: check.error };
  const state = await writeExistState(env, check.counts, parsed.source || source);
  return { ok: true, v: state.v, units: Object.keys(check.counts).length, unchanged: !!state.unchanged };
}

// ---- Per-isolate hot-path caches -------------------------------------------
// An isolate serves many requests. KV is still the single source of truth;
// these caches only remove redundant 7.5 MB parses, repeated metadata reads
// and repeated credential lookups. Every write invalidates the data caches.
const PUBLIC_BODY_CACHE = new Map();      // __v -> sanitized JSON string
const META_CACHE = { at: 0, value: null };
const CREDENTIAL_CACHE = { at: 0, value: null };
const RAW_BUNDLE_CACHE = { key: '', value: null };

// ---- KV WRITE BUDGET (Cloudflare free plan: 1,000 puts/day) ----------------
// Every KV put() counts against the daily free allowance, so a bulk edit that
// writes one row at a time can burn a whole day's budget in minutes. These
// three rules keep the worker inside the free tier:
//   1. the rollback copy (`backup:previous`) is written at most every 15 min;
//   2. a batch of rows is committed with ONE bundle write + ONE change-log
//      write, instead of one full publish per row;
//   3. per-unit history is capped per batch (the change log keeps the rest).
const KV_DAILY_WRITE_LIMIT = 1000;
const BACKUP_MIN_INTERVAL_MS = 15 * 60 * 1000;
const BATCH_HISTORY_BUDGET = 12;
let LAST_BACKUP_AT = 0;
let WRITES_IN_REQUEST = 0;

/** Count one KV put (used to report the real cost back to the admin client). */
function countWrite() { WRITES_IN_REQUEST += 1; }

/** put() + accounting, so `writes` in a response is the truth. */
async function putCounted(env, key, value) {
  await env.APEX_OVERRIDES.put(key, value);
  countWrite();
}

/** Turn a Cloudflare quota failure into a typed, actionable 429. */
function quotaResetIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

function kvWriteFailure(error) {
  const message = String(error?.message || error || 'KV write failed');
  const quota = /limit exceeded|quota|too many writes|429/i.test(message);
  if (!quota) {
    return new Response(JSON.stringify({ error: `KV Write Failed: ${message}` }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response(JSON.stringify({
    error: 'Cloudflare KV daily write limit reached (1,000 puts/day on the free plan). Nothing was published.',
    code: 'kv_put_quota',
    resetAt: quotaResetIso(),
    limit: { writes: KV_DAILY_WRITE_LIMIT, window: 'day (UTC)' },
    hint: 'Your edit is safe on your device. Retry after the reset, or publish fewer rows at once.',
  }), { status: 429, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

// ---- STORAGE BACKEND: D1 (preferred) with KV as the fallback ----------------
// Why this exists: KV gives the whole account 1,000 writes and 100,000 reads per
// day, and every visitor costs a 7-14 MB bundle read — that read cap is what
// took the site down on 2026-11-15 (it looked exactly like data loss: 503s,
// provisionedAccounts:0, /image 404s). D1 gives 100,000 row writes and
// 5,000,000 row reads per day, so the database now carries the traffic while KV
// stays bound as the rollback path.
//
// The switch is deliberately invisible to the rest of this file: `APEX_OVERRIDES`
// is replaced by a small object with the same get()/put() API, so all ~40 call
// sites keep working untouched. Keys that only exist in KV yet (adminPasswords,
// changeLog, images ...) are read through once and copied into D1 on first use,
// so no separate migration step can be forgotten.
//
// Rollback: remove the APEX_D1 binding in the dashboard. The worker then runs
// KV-only exactly as before, and KV has been kept in sync by the dual write.
const D1_CHUNK_CHARS = 750_000;     // stay safely below Cloudflare D1's 1 MB SQLite parameter/row cap
const D1_MAX_STATEMENTS = 18;       // free plan allows 50 queries per invocation
const D1_STORE = { reads: 0, writes: 0, backfills: 0, errors: 0, kvMirrorsSkipped: 0, schemaBootstraps: 0, chunkLimitChars: D1_CHUNK_CHARS };
const KV_MIRROR_COOLDOWN_MS = 15 * 60 * 1000;
const KV_MIRROR_LAST_AT = new Map();
const IMMEDIATE_MIRROR_KEYS = new Set([
  'adminPasswords',
  'adminInvites',
  'teamRoster',
  'maintenance',
  'announcements',
  'ocRanks',
  'bugReports',
  'discordWebhooks',
  'updateLogs',
  'discordBotConfig',
  'discordBotState',
  'discordBotLogs',
]);

function shouldMirrorToKv(key, options) {
  if (options?.mirror === false) return false;
  if (options?.mirror === 'force' || IMMEDIATE_MIRROR_KEYS.has(key)) return true;
  const now = Date.now();
  const prev = KV_MIRROR_LAST_AT.get(key) || 0;
  if (now - prev < KV_MIRROR_COOLDOWN_MS) {
    D1_STORE.kvMirrorsSkipped += 1;
    return false;
  }
  KV_MIRROR_LAST_AT.set(key, now);
  return true;
}

async function ensureD1Tables(d1) {
  await d1.batch([
    d1.prepare('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT \'\', chunks INTEGER NOT NULL DEFAULT 1)'),
    d1.prepare('CREATE TABLE IF NOT EXISTS kv_chunk (key TEXT NOT NULL, idx INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, idx))'),
  ]);
  D1_STORE.schemaBootstraps += 1;
}

function isMissingD1Table(error) {
  return /no such table/i.test(String(error?.message || error || ''));
}

function makeD1Kv(d1, kvMirror) {
  const selectRow = () => d1.prepare('SELECT value, chunks FROM kv WHERE key = ?1');
  const selectChunks = () => d1.prepare('SELECT value FROM kv_chunk WHERE key = ?1 ORDER BY idx ASC');

  function chunkText(text) {
    const parts = [];
    for (let i = 0; i < text.length; i += D1_CHUNK_CHARS) parts.push(text.slice(i, i + D1_CHUNK_CHARS));
    return parts.length ? parts : [''];
  }

  function buildPutStatements(key, text, parts) {
    const statements = [d1.prepare('DELETE FROM kv_chunk WHERE key = ?1').bind(key)];
    if (parts.length === 1) {
      statements.push(d1.prepare('INSERT INTO kv (key, value, chunks) VALUES (?1, ?2, 1) '
        + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value, chunks = 1').bind(key, text));
    } else {
      for (let idx = 0; idx < parts.length; idx += 1) {
        statements.push(d1.prepare('INSERT INTO kv_chunk (key, idx, value) VALUES (?1, ?2, ?3)').bind(key, idx, parts[idx]));
      }
      // The kv row is the commit marker: it is written last, with the chunk
      // count, and a batch is atomic, so a reader never sees half a bundle.
      statements.push(d1.prepare('INSERT INTO kv (key, value, chunks) VALUES (?1, ?2, ?3) '
        + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value, chunks = excluded.chunks').bind(key, '', parts.length));
    }
    return statements;
  }

  async function execPutBatches(key, text, parts) {
    const statements = buildPutStatements(key, text, parts);
    for (let i = 0; i < statements.length; i += D1_MAX_STATEMENTS) {
      await d1.batch(statements.slice(i, i + D1_MAX_STATEMENTS));
    }
  }

  async function put(key, value, options) {
    const text = typeof value === 'string' ? value : String(value);
    const parts = chunkText(text);
    try {
      await execPutBatches(key, text, parts);
    } catch (e) {
      if (!isMissingD1Table(e)) throw e;
      await ensureD1Tables(d1);
      await execPutBatches(key, text, parts);
    }
    D1_STORE.writes += 1;
    // Keep KV warm as a periodic snapshot without burning free KV puts on
    // high-frequency edits; auth/roster/maintenance/announcement keys sync immediately.
    if (kvMirror && shouldMirrorToKv(key, options)) {
      try { await kvMirror.put(key, text); } catch (e) { console.error('KV mirror write failed (D1 committed):', key, e?.message || e); }
    }
  }

  async function get(key) {
    let row = null;
    try {
      row = await selectRow().bind(key).first();
      D1_STORE.reads += 1;
    } catch (e) {
      if (isMissingD1Table(e)) {
        try {
          await ensureD1Tables(d1);
          row = await selectRow().bind(key).first();
          D1_STORE.reads += 1;
        } catch (retryErr) {
          D1_STORE.errors += 1;
          console.error('D1 read failed after table init, falling back to KV:', key, retryErr?.message || retryErr);
          row = null;
        }
      } else {
        D1_STORE.errors += 1;
        console.error('D1 read failed, falling back to KV:', key, e?.message || e);
        row = null;
      }
    }
    if (row && typeof row === 'object') {
      const chunks = Number(row.chunks) || 1;
      if (chunks <= 1) return row.value ?? '';
      try {
        const { results } = await selectChunks().bind(key).all();
        const parts = (results || []).map((entry) => entry.value ?? '');
        if (parts.length !== chunks) throw new Error(`chunk count mismatch (${parts.length}/${chunks})`);
        D1_STORE.reads += parts.length;
        return parts.join('');
      } catch (e) {
        D1_STORE.errors += 1;
        console.error('D1 chunk read failed, falling back to KV:', key, e?.message || e);
      }
    }
    if (!kvMirror) return null;
    let raw = null;
    try { raw = await kvMirror.get(key); } catch { raw = null; }
    if (raw === null || raw === undefined) return null;
    // First request after the switch (or after a D1 hiccup): copy the key into
    // D1 so the next read costs nothing but one small query.
    try { await put(key, raw, { mirror: false }); D1_STORE.backfills += 1; } catch { /* self-heal later */ }
    return raw;
  }

  async function remove(key) {
    try {
      await d1.batch([
        d1.prepare('DELETE FROM kv WHERE key = ?1').bind(key),
        d1.prepare('DELETE FROM kv_chunk WHERE key = ?1').bind(key),
      ]);
    } catch (e) { console.error('D1 delete failed:', key, e?.message || e); }
    if (kvMirror?.delete) { try { await kvMirror.delete(key); } catch { /* ignore */ } }
  }

  return { __d1: true, provider: 'd1', get, put, delete: remove, putMirrored: (key, value) => put(key, value), stats: D1_STORE };
}

/** Swap the KV binding for the D1-backed store when the APEX_D1 binding exists. */
function withD1Storage(env) {
  if (!env || !env.APEX_D1) return env;
  if (env.APEX_OVERRIDES?.__d1) return env;
  const shim = makeD1Kv(env.APEX_D1, env.APEX_OVERRIDES || null);
  const next = { ...env, APEX_OVERRIDES: shim };
  return next;
}

const META_TTL_MS = 3000;
const CREDENTIAL_TTL_MS = 30000;

// ---- DISCORD WEBHOOKS (4 Channels: Bug Reports, Update Logs, Values, WIKI) --
const DISCORD_WEBHOOK_CHANNELS = ['bugReports', 'updates', 'values', 'wiki'];
const DISCORD_WEBHOOK_ENV_KEYS = {
  bugReports: 'DISCORD_WEBHOOK_BUG_REPORTS',
  updates: 'DISCORD_WEBHOOK_UPDATES',
  values: 'DISCORD_WEBHOOK_VALUES',
  wiki: 'DISCORD_WEBHOOK_WIKI',
};
const DISCORD_HOOK_RE = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,22}\/[A-Za-z0-9_-]{40,}$/;
let IN_MEMORY_WEBHOOKS_FALLBACK = null;
let IN_MEMORY_UPDATELOGS_FALLBACK = null;

function validateDiscordWebhookUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return { ok: false, empty: true };
  if (!DISCORD_HOOK_RE.test(clean)) return { ok: false, reason: 'Invalid Discord webhook URL format.' };
  return { ok: true, url: clean };
}

function scrubDiscordText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/@(everyone|here)/gi, '@ $1')
    .replace(/<@[!&]?\d+>/g, '[mention]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[^\s)\]]+/gi, '[redacted-webhook]')
    .trim();
}

async function readDiscordWebhooksMap(env) {
  let raw = null;
  try {
    raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('discordWebhooks') : IN_MEMORY_WEBHOOKS_FALLBACK;
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

async function resolveDiscordWebhook(env, channel) {
  if (!DISCORD_WEBHOOK_CHANNELS.includes(channel)) return null;
  const kvMap = await readDiscordWebhooksMap(env);
  const fromKv = kvMap[channel];
  if (fromKv && DISCORD_HOOK_RE.test(String(fromKv).trim())) return { url: String(fromKv).trim(), source: 'kv' };
  const fromEnv = env?.[DISCORD_WEBHOOK_ENV_KEYS[channel]];
  if (fromEnv && DISCORD_HOOK_RE.test(String(fromEnv).trim())) return { url: String(fromEnv).trim(), source: 'secret' };
  return null;
}

async function summarizeDiscordWebhooks(env) {
  const kvMap = await readDiscordWebhooksMap(env);
  const out = {};
  for (const channel of DISCORD_WEBHOOK_CHANNELS) {
    const kvUrl = String(kvMap[channel] || '').trim();
    const envUrl = String(env?.[DISCORD_WEBHOOK_ENV_KEYS[channel]] || '').trim();
    const active = DISCORD_HOOK_RE.test(kvUrl) ? { url: kvUrl, source: 'kv' }
      : (DISCORD_HOOK_RE.test(envUrl) ? { url: envUrl, source: 'secret' } : null);
    out[channel] = {
      configured: Boolean(active),
      source: active ? active.source : 'none',
      masked: active ? `…${active.url.slice(-6)}` : '',
    };
  }
  return out;
}

async function dispatchDiscordWebhook(env, channel, body, ctx = null) {
  const resolved = await resolveDiscordWebhook(env, channel).catch(() => null);
  if (!resolved?.url || typeof fetch !== 'function') return false;
  const payload = {
    username: 'Apex WIKI & Values',
    allowed_mentions: { parse: [] },
    ...body,
  };
  const task = fetch(resolved.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => null);
  if (ctx?.waitUntil) {
    ctx.waitUntil(task);
    return true;
  }
  const res = await task;
  return Boolean(res && res.ok);
}

function formatDiscordCompact(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n ?? 'N/A');
  if (num === 0) return '0';
  const abs = Math.abs(num);
  const units = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [div, suf] of units) {
    if (abs >= div) {
      const scaled = (num / div).toFixed(2).replace(/\.?0+$/, '');
      return `${scaled}${suf}`;
    }
  }
  return String(Math.round(num * 100) / 100);
}

function formatDiscordMarketField(row, baseKey, maxKey, specialKey) {
  if (!row || typeof row !== 'object') return '—';
  const special = row[specialKey] || (['O/C', 'N/A', 'OC', 'NA'].includes(String(row[baseKey] || '').trim().toUpperCase()) ? String(row[baseKey]).trim().toUpperCase() : null);
  if (special === 'OC') return 'O/C';
  if (special === 'NA') return 'N/A';
  if (special) return special;
  const raw = row[baseKey];
  if (raw === null || raw === undefined || raw === '') return '—';
  const num = Number(raw);
  if (!Number.isFinite(num)) return scrubDiscordText(raw);
  const maxNum = Number(row[maxKey]);
  if (Number.isFinite(maxNum) && maxNum > num) {
    return `${formatDiscordCompact(num)}–${formatDiscordCompact(maxNum)}`;
  }
  return formatDiscordCompact(num);
}

function buildBugReportDiscordEmbed(row, { merged = false } = {}) {
  const sevColors = { Blocking: 0xef4444, High: 0xf97316, Normal: 0xfacc15, Low: 0x38bdf8 };
  const color = sevColors[row.severity] || 0xfacc15;
  const title = merged
    ? `🔁 Recurring Bug (×${row.count || 2}): ${scrubDiscordText(row.title)}`
    : `🐛 Bug Report: ${scrubDiscordText(row.title)}`;
  const fields = [
    { name: 'Category', value: scrubDiscordText(row.category || 'Other'), inline: true },
    { name: 'Area', value: scrubDiscordText(row.area || 'Other'), inline: true },
    { name: 'Severity', value: scrubDiscordText(row.severity || 'Normal'), inline: true },
    { name: 'Frequency', value: scrubDiscordText(row.frequency || 'Sometimes'), inline: true },
  ];
  if (row.device) fields.push({ name: 'Device', value: scrubDiscordText(row.device), inline: true });
  if (row.detail) fields.push({ name: 'Scope', value: scrubDiscordText(row.detail), inline: true });
  if (row.explanation) {
    fields.push({ name: 'Player Details', value: scrubDiscordText(row.explanation).slice(0, 900), inline: false });
  }
  return {
    embeds: [{
      author: { name: 'Apex WIKI & Values · Bug Inbox' },
      title: title.slice(0, 256),
      color,
      fields: fields.slice(0, 10),
      footer: { text: `Report #${row.id || 'live'} · Auto-redacted` },
      timestamp: new Date().toISOString(),
    }],
  };
}

function buildUpdateLogDiscordEmbed(entry) {
  const tagColors = {
    theme: 0xc04dff,
    values: 0xffd24d,
    wiki: 0x4d9dff,
    minigames: 0x42d392,
    qol: 0x00e5ff,
    site: 0xff7ad9,
    fix: 0xff5c5c,
  };
  const tagLabels = {
    theme: 'Theme Studio',
    values: 'Values & Calculator',
    wiki: 'WIKI',
    minigames: 'Minigames',
    qol: 'Quality of Life',
    site: 'Site Update',
    fix: 'Bug Fixes',
  };
  const lines = [];
  if (entry.summary) lines.push(scrubDiscordText(entry.summary));
  if (Array.isArray(entry.items) && entry.items.length) {
    if (lines.length) lines.push('');
    for (const item of entry.items) lines.push(`• ${scrubDiscordText(item)}`);
  }
  return {
    embeds: [{
      author: { name: `Apex WIKI & Values · ${tagLabels[entry.tag] || 'Update Log'}` },
      title: `✨ ${scrubDiscordText(entry.title)}`.slice(0, 256),
      description: lines.join('\n').slice(0, 3900) || 'New site improvements are now live.',
      color: tagColors[entry.tag] || 0x38bdf8,
      footer: { text: `Posted by ${scrubDiscordText(entry.authorName || 'APEX Team')}` },
      timestamp: entry.createdAt || new Date().toISOString(),
    }],
  };
}

function summarizeValueRecordChange(record) {
  const before = record.before || {};
  const after = record.after || {};
  const name = scrubDiscordText(after.name || before.name || record.slug);
  if (record.kind === 'delete') {
    return { name, changed: true, line: `**${name}** — Removed from Values overrides` };
  }
  const diffs = [];
  const valB = formatDiscordMarketField(before, 'baseValue', 'baseValueMax', 'specialValue');
  const valA = formatDiscordMarketField(after, 'baseValue', 'baseValueMax', 'specialValue');
  if (valB !== valA) diffs.push(`Value: ${valB} → **${valA}**`);
  const gemsB = formatDiscordMarketField(before, 'gems', 'gemsMax', 'specialGems');
  const gemsA = formatDiscordMarketField(after, 'gems', 'gemsMax', 'specialGems');
  if (gemsB !== gemsA) diffs.push(`Gems: ${gemsB} → **${gemsA}**`);
  const coinsB = formatDiscordMarketField(before, 'coins', 'coinsMax', 'specialCoins');
  const coinsA = formatDiscordMarketField(after, 'coins', 'coinsMax', 'specialCoins');
  if (coinsB !== coinsA) diffs.push(`Coins: ${coinsB} → **${coinsA}**`);
  if ((before.demand || null) !== (after.demand || null)) {
    diffs.push(`Demand: ${scrubDiscordText(before.demand || '—')} → **${scrubDiscordText(after.demand || '—')}**`);
  }
  if ((before.scarcity || null) !== (after.scarcity || null)) {
    diffs.push(`Scarcity: ${scrubDiscordText(before.scarcity || '—')} → **${scrubDiscordText(after.scarcity || '—')}**`);
  }
  if ((before.trend || null) !== (after.trend || null)) {
    diffs.push(`Trend: ${scrubDiscordText(before.trend || 'stable')} → **${scrubDiscordText(after.trend || 'stable')}**`);
  }
  if ((before.notes || '') !== (after.notes || '') && after.notes) {
    diffs.push(`Note updated`);
  }
  if (!diffs.length) return { name, changed: false, line: '' };
  return {
    name,
    changed: true,
    diffs,
    rarity: after.rarity || before.rarity || null,
    imageUrl: after.imageUrl || after.image_url || before.imageUrl || null,
    line: `**${name}**: ${diffs.join(' · ')}`,
  };
}

function buildValuesDiscordPayload(records, actorName) {
  const changed = records.map(summarizeValueRecordChange).filter((r) => r.changed);
  if (!changed.length) return null;
  if (changed.length === 1) {
    const item = changed[0];
    const embed = {
      author: { name: 'Apex WIKI & Values · Market Update' },
      title: `💎 Values Update: ${item.name}`.slice(0, 256),
      description: (item.diffs?.join('\n') || item.line).slice(0, 2000),
      color: 0x38bdf8,
      fields: [
        ...(item.rarity ? [{ name: 'Rarity', value: scrubDiscordText(item.rarity), inline: true }] : []),
        { name: 'Updated by', value: scrubDiscordText(actorName || 'Editor'), inline: true },
      ],
      footer: { text: 'Apex WIKI & Values' },
      timestamp: new Date().toISOString(),
    };
    if (typeof item.imageUrl === 'string' && /^https:\/\//i.test(item.imageUrl)) {
      embed.thumbnail = { url: item.imageUrl };
    }
    return { embeds: [embed] };
  }
  const lines = changed.slice(0, 20).map((c) => `• ${c.line}`);
  if (changed.length > 20) lines.push(`…and **${changed.length - 20}** more entries.`);
  return {
    embeds: [{
      author: { name: 'Apex WIKI & Values · Batch Market Update' },
      title: `💎 ${changed.length} Values Updated`.slice(0, 256),
      description: lines.join('\n').slice(0, 3900),
      color: 0x38bdf8,
      footer: { text: `Updated by ${scrubDiscordText(actorName || 'Editor')}` },
      timestamp: new Date().toISOString(),
    }],
  };
}

function buildWikiDiscordPayload(records, actorName) {
  const items = records.filter(Boolean);
  if (!items.length) return null;
  const labelMap = { wiki: 'WIKI Unit', map: 'Map', crate: 'Crate', materials: 'Material', item: 'Item' };
  const summarize = (rec) => {
    const before = rec.before || {};
    const after = rec.after || {};
    const name = scrubDiscordText(after.name || before.name || rec.slug);
    const kindLabel = labelMap[rec.section] || 'WIKI';
    if (rec.kind === 'delete') return `**${name}** (${kindLabel}) — Removed`;
    if (rec.kind === 'restore') return `**${name}** (${kindLabel}) — Restored site-wide`;
    if (!rec.before) return `**${name}** (${kindLabel}) — Added`;
    const changedFields = [];
    for (const [field, label] of [
      ['name', 'Name'], ['rarity', 'Rarity'], ['type', 'Type'], ['category', 'Category'],
      ['description', 'Description'], ['passive', 'Passive'], ['ability', 'Ability'],
      ['synergy', 'Synergy'], ['upgrades', 'Upgrades'], ['image_url', 'Image'],
    ]) {
      if (JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null)) {
        changedFields.push(label);
      }
    }
    const detail = changedFields.length ? `Updated ${changedFields.slice(0, 5).join(', ')}` : 'Updated entry details';
    return `**${name}** (${kindLabel}) — ${detail}`;
  };

  if (items.length === 1) {
    const rec = items[0];
    const line = summarize(rec);
    const after = rec.after || rec.before || {};
    const embed = {
      author: { name: 'Apex WIKI & Values · Database Update' },
      title: `📖 ${scrubDiscordText(after.name || rec.slug)}`.slice(0, 256),
      description: line.slice(0, 2000),
      color: rec.kind === 'delete' ? 0xef4444 : 0x59d1ff,
      fields: [{ name: 'Updated by', value: scrubDiscordText(actorName || 'Editor'), inline: true }],
      footer: { text: 'Apex WIKI & Values' },
      timestamp: new Date().toISOString(),
    };
    const img = after.image_url || after.imageUrl;
    if (typeof img === 'string' && /^https:\/\//i.test(img)) embed.thumbnail = { url: img };
    return { embeds: [embed] };
  }
  const lines = items.slice(0, 20).map((rec) => `• ${summarize(rec)}`);
  if (items.length > 20) lines.push(`…and **${items.length - 20}** more entries.`);
  return {
    embeds: [{
      author: { name: 'Apex WIKI & Values · Batch WIKI Update' },
      title: `📖 ${items.length} WIKI Entries Updated`.slice(0, 256),
      description: lines.join('\n').slice(0, 3900),
      color: 0x59d1ff,
      footer: { text: `Updated by ${scrubDiscordText(actorName || 'Editor')}` },
      timestamp: new Date().toISOString(),
    }],
  };
}

function diffBundleForWebhooks(previousBundle, nextBundle) {
  const valueRecords = [];
  const wikiRecords = [];
  const compareSection = (section, sectionKey, targetList) => {
    const prevMap = previousBundle?.[sectionKey] && typeof previousBundle[sectionKey] === 'object' ? previousBundle[sectionKey] : {};
    const nextMap = nextBundle?.[sectionKey] && typeof nextBundle[sectionKey] === 'object' ? nextBundle[sectionKey] : {};
    const slugs = new Set([...Object.keys(prevMap), ...Object.keys(nextMap)]);
    for (const slug of slugs) {
      const before = prevMap[slug] || null;
      const after = nextMap[slug] || null;
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      targetList.push({
        section,
        slug,
        kind: !after ? 'delete' : 'edit',
        before,
        after,
      });
    }
  };
  compareSection('value', 'valueOverrides', valueRecords);
  for (const [sec, key] of [['wiki', 'wikiOverrides'], ['map', 'mapOverrides'], ['crate', 'crateOverrides'], ['materials', 'materialOverrides'], ['item', 'itemOverrides']]) {
    compareSection(sec, key, wikiRecords);
  }
  return { valueRecords, wikiRecords };
}

// ---- DISCORD GATEWAY BOT SYNC & CONFIG -------------------------------------
let IN_MEMORY_BOT_CONFIG_FALLBACK = null;
let IN_MEMORY_BOT_STATE_FALLBACK = null;
let IN_MEMORY_BOT_LOGS_FALLBACK = null;
const IN_MEMORY_BOT_LEVELS_FALLBACK = new Map();

const SNOWFLAKE_RE = /^\d{17,22}$/;
const BOT_HONEYPOT_MODES = new Set(['kick_dm', 'ban_dm', 'timeout_dm', 'log_only']);
const BOT_FAQ_MATCH_MODES = new Set(['any', 'all', 'exact']);
const SITE_REL_PATH_RE = /^\/[A-Za-z0-9\-_/?=&#%]*$/;
const CUSTOM_EMOJI_RE = /^<a?:[A-Za-z0-9_]{2,32}:\d{17,22}>$/;

function defaultDiscordBotConfig() {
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

function sanitizeSnowflake(value) {
  const clean = String(value ?? '').trim();
  return SNOWFLAKE_RE.test(clean) ? clean : '';
}

function sanitizeSnowflakeList(input, limit = 30) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const item of input) {
    const id = sanitizeSnowflake(item);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeBotText(value, maxLen = 400) {
  return scrubDiscordText(String(value ?? '')).slice(0, maxLen);
}

function defangUrlsForLogs(value, maxLen = 280) {
  return sanitizeBotText(value, maxLen).replace(/https?:\/\//gi, (m) => (m.toLowerCase().startsWith('https') ? 'hxxps://' : 'hxxp://'));
}

function sanitizeEmojiToken(raw) {
  const clean = String(raw ?? '').trim().slice(0, 64);
  if (!clean || /\s/.test(clean)) return '';
  if (CUSTOM_EMOJI_RE.test(clean) || SNOWFLAKE_RE.test(clean)) return clean;
  if (/^[A-Za-z0-9_<>@/\\]+$/.test(clean)) return '';
  return clean.slice(0, 16);
}

function sanitizeDiscordBotConfig(input) {
  const base = defaultDiscordBotConfig();
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const hpSrc = src.honeypot && typeof src.honeypot === 'object' ? src.honeypot : {};
  const modSrc = src.moderation && typeof src.moderation === 'object' ? src.moderation : {};
  const qaSrc = src.autoAnswer && typeof src.autoAnswer === 'object' ? src.autoAnswer : {};
  const reactSrc = src.autoReact && typeof src.autoReact === 'object' ? src.autoReact : {};
  const starSrc = src.starboard && typeof src.starboard === 'object' ? src.starboard : {};
  const levelSrc = src.leveling && typeof src.leveling === 'object' ? src.leveling : {};
  const embedSrc = src.autoEmbeds && typeof src.autoEmbeds === 'object' ? src.autoEmbeds : {};

  const hpChannel = sanitizeSnowflake(hpSrc.channelId);
  if (hpSrc.enabled === true && !hpChannel) {
    return { error: 'Select a valid Honeypot Trap Channel before enabling the automatic honeypot.' };
  }

  const faqRules = Array.isArray(qaSrc.faqRules)
    ? qaSrc.faqRules.slice(0, 60).map((rule, idx) => {
        const keywords = Array.isArray(rule?.triggerKeywords)
          ? rule.triggerKeywords.map((kw) => sanitizeBotText(kw, 60).toLowerCase()).filter(Boolean).slice(0, 15)
          : String(rule?.triggerKeywords || '')
              .split(',')
              .map((kw) => sanitizeBotText(kw, 60).toLowerCase())
              .filter(Boolean)
              .slice(0, 15);
        const answer = sanitizeBotText(rule?.answer || '', 1500);
        const linkPathRaw = String(rule?.linkPath || '').trim().slice(0, 140);
        const linkPath = linkPathRaw && SITE_REL_PATH_RE.test(linkPathRaw) ? linkPathRaw : '';
        return {
          id: sanitizeBotText(rule?.id || `faq-${idx + 1}`, 48).replace(/[^A-Za-z0-9_-]/g, '') || `faq-${idx + 1}`,
          title: sanitizeBotText(rule?.title || 'FAQ Rule', 80) || 'FAQ Rule',
          triggerKeywords: keywords,
          matchMode: BOT_FAQ_MATCH_MODES.has(rule?.matchMode) ? rule.matchMode : 'any',
          answer,
          linkPath,
          enabled: rule?.enabled !== false,
        };
      }).filter((rule) => rule.triggerKeywords.length > 0 && rule.answer.length > 0)
    : [];

  const reactRules = Array.isArray(reactSrc.rules)
    ? reactSrc.rules.slice(0, 40).map((rule, idx) => {
        const channelId = sanitizeSnowflake(rule?.channelId);
        const rawEmojis = Array.isArray(rule?.emojis)
          ? rule.emojis
          : String(rule?.emojis || '').split(/[,\s]+/);
        const emojis = [...new Set(rawEmojis.map(sanitizeEmojiToken).filter(Boolean))].slice(0, 8);
        return {
          id: sanitizeBotText(rule?.id || `react-${idx + 1}`, 48).replace(/[^A-Za-z0-9_-]/g, '') || `react-${idx + 1}`,
          channelId,
          emojis,
          keywordFilter: sanitizeBotText(rule?.keywordFilter || '', 80).toLowerCase(),
          createThread: Boolean(rule?.createThread),
          threadNamePrefix: sanitizeBotText(rule?.threadNamePrefix || '', 60),
          enabled: rule?.enabled !== false,
        };
      }).filter((rule) => rule.channelId && rule.emojis.length > 0)
    : [];

  const rawWflEmojis = Array.isArray(reactSrc.wflEmojis)
    ? reactSrc.wflEmojis
    : String(reactSrc.wflEmojis || '').split(/[,\s]+/);
  const configuredWflEmojis = [...new Set(rawWflEmojis.map(sanitizeEmojiToken).filter(Boolean))].slice(0, 3);
  // Older saved dashboard configs may contain an empty emoji list. Use the
  // requested flag-letter defaults until an admin chooses custom W/F/L emojis.
  const wflEmojis = configuredWflEmojis.length > 0 ? configuredWflEmojis : base.autoReact.wflEmojis;

  const autoEmbedTargets = Array.isArray(embedSrc.targets)
    ? embedSrc.targets.slice(0, 20).map((target, idx) => ({
        id: sanitizeBotText(target?.id || `embed-${idx + 1}`, 48).replace(/[^A-Za-z0-9_-]/g, '') || `embed-${idx + 1}`,
        channelId: sanitizeSnowflake(target?.channelId),
        messageId: sanitizeSnowflake(target?.messageId),
        enabled: target?.enabled !== false,
      })).filter((target) => target.channelId && target.messageId)
    : base.autoEmbeds.targets;

  const blockedWords = Array.isArray(modSrc.blockedWords)
    ? [...new Set(modSrc.blockedWords.map((w) => sanitizeBotText(w, 60).toLowerCase()).filter((w) => w.length >= 2))].slice(0, 500)
    : [];

  return {
    config: {
      enabled: src.enabled !== false,
      guildId: sanitizeSnowflake(src.guildId) || base.guildId,
      loggingChannelId: sanitizeSnowflake(src.loggingChannelId) || base.loggingChannelId,
      memberCountChannelId: src.memberCountChannelId === undefined
        ? base.memberCountChannelId
        : sanitizeSnowflake(src.memberCountChannelId),
      modLogChannelId: sanitizeSnowflake(src.modLogChannelId),
      honeypot: {
        enabled: Boolean(hpSrc.enabled && hpChannel),
        channelId: hpChannel,
        mode: BOT_HONEYPOT_MODES.has(hpSrc.mode) ? hpSrc.mode : base.honeypot.mode,
        deleteMessages: hpSrc.deleteMessages !== false,
        purgeSeconds: clampInt(hpSrc.purgeSeconds, 0, 86400, base.honeypot.purgeSeconds),
        exemptRoleIds: sanitizeSnowflakeList(hpSrc.exemptRoleIds, 30),
        dmTitle: sanitizeBotText(hpSrc.dmTitle || base.honeypot.dmTitle, 120) || base.honeypot.dmTitle,
        dmAdvice: sanitizeBotText(hpSrc.dmAdvice || base.honeypot.dmAdvice, 1400) || base.honeypot.dmAdvice,
      },
      moderation: {
        enabled: modSrc.enabled !== false,
        exemptRoleIds: sanitizeSnowflakeList(modSrc.exemptRoleIds, 30),
        exemptChannelIds: sanitizeSnowflakeList(modSrc.exemptChannelIds, 40),
        blockScamLinks: modSrc.blockScamLinks !== false,
        blockDiscordInvites: modSrc.blockDiscordInvites !== false,
        blockInternetSlop: modSrc.blockInternetSlop !== false,
        blockedWords,
        maxMentions: clampInt(modSrc.maxMentions, 2, 30, base.moderation.maxMentions),
        antiSpamEnabled: modSrc.antiSpamEnabled !== false,
        spamMaxMessages: clampInt(modSrc.spamMaxMessages, 3, 20, base.moderation.spamMaxMessages),
        spamWindowSeconds: clampInt(modSrc.spamWindowSeconds, 3, 60, base.moderation.spamWindowSeconds),
        timeoutMinutes: clampInt(modSrc.timeoutMinutes, 1, 40320, base.moderation.timeoutMinutes),
      },
      autoAnswer: {
        enabled: qaSrc.enabled !== false,
        allowedChannelIds: sanitizeSnowflakeList(qaSrc.allowedChannelIds, 40),
        ignoredChannelIds: sanitizeSnowflakeList(qaSrc.ignoredChannelIds, 40),
        cooldownSeconds: clampInt(qaSrc.cooldownSeconds, 3, 300, base.autoAnswer.cooldownSeconds),
        replyOnQuestionOnly: qaSrc.replyOnQuestionOnly !== false,
        allowValueQueries: qaSrc.allowValueQueries !== false,
        allowWikiQueries: qaSrc.allowWikiQueries !== false,
        faqRules,
      },
      autoReact: {
        enabled: reactSrc.enabled !== false,
        wflEnabled: reactSrc.wflEnabled !== false,
        wflEmojis,
        rules: reactRules,
      },
      starboard: {
        enabled: starSrc.enabled !== false,
        channelId: sanitizeSnowflake(starSrc.channelId) || base.starboard.channelId,
        threshold: clampInt(starSrc.threshold, 2, 100, base.starboard.threshold),
      },
      leveling: {
        enabled: levelSrc.enabled !== false,
        xpMin: clampInt(levelSrc.xpMin, 1, 1000, base.leveling.xpMin),
        xpMax: clampInt(levelSrc.xpMax, 1, 1000, base.leveling.xpMax),
        xpCooldownSeconds: clampInt(levelSrc.xpCooldownSeconds, 0, 3600, base.leveling.xpCooldownSeconds),
        levelUpChannelId: sanitizeSnowflake(levelSrc.levelUpChannelId),
        allowedChannelIds: sanitizeSnowflakeList(levelSrc.allowedChannelIds, 100),
        ignoredChannelIds: sanitizeSnowflakeList(levelSrc.ignoredChannelIds, 100),
      },
      autoEmbeds: {
        enabled: embedSrc.enabled !== false,
        refreshSeconds: clampInt(embedSrc.refreshSeconds, 30, 3600, base.autoEmbeds.refreshSeconds),
        targets: autoEmbedTargets,
      },
    },
  };
}

function botTimingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length < 16 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isAuthorizedBot(request, env) {
  const secret = String(env?.DISCORD_BOT_SECRET || '');
  const supplied = String(request.headers.get('X-Bot-Secret') || '');
  return Boolean(secret && supplied && botTimingSafeEqual(supplied, secret));
}

async function readDiscordBotRecord(env, key, fallbackVal) {
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get(key) : fallbackVal;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function writeDiscordBotRecord(env, key, value, setFallback) {
  const serialized = JSON.stringify(value);
  if (env.APEX_OVERRIDES) { await env.APEX_OVERRIDES.put(key, serialized); countWrite(); }
  else setFallback(serialized);
}

function sanitizeBotLevelState(raw, guildId) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const incomingUsers = source.users && typeof source.users === 'object' && !Array.isArray(source.users) ? source.users : {};
  const users = {};
  for (const [userId, value] of Object.entries(incomingUsers).slice(0, 100_000)) {
    const id = sanitizeSnowflake(userId);
    if (!id || !value || typeof value !== 'object') continue;
    users[id] = {
      xp: clampInt(value.xp, 0, Number.MAX_SAFE_INTEGER, 0),
      messages: clampInt(value.messages, 0, Number.MAX_SAFE_INTEGER, 0),
      lastAwardAt: clampInt(value.lastAwardAt, 0, Number.MAX_SAFE_INTEGER, 0),
    };
  }
  return { guildId, updatedAt: new Date().toISOString(), users };
}

function sanitizeBotStatePayload(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const channels = Array.isArray(src.channels)
    ? src.channels.slice(0, 250).map((ch) => ({
        id: sanitizeSnowflake(ch?.id),
        name: sanitizeBotText(ch?.name || '', 80),
        type: clampInt(ch?.type, 0, 30, 0),
        parentName: sanitizeBotText(ch?.parentName || '', 60),
      })).filter((ch) => ch.id && ch.name)
    : [];
  const roles = Array.isArray(src.roles)
    ? src.roles.slice(0, 250).map((r) => ({
        id: sanitizeSnowflake(r?.id),
        name: sanitizeBotText(r?.name || '', 80),
        position: clampInt(r?.position, 0, 500, 0),
        managed: Boolean(r?.managed),
      })).filter((r) => r.id && r.name)
    : [];
  const stats = src.stats && typeof src.stats === 'object' ? src.stats : {};
  return {
    botTag: sanitizeBotText(src.botTag || '', 80),
    botUserId: sanitizeSnowflake(src.botUserId),
    guildId: sanitizeSnowflake(src.guildId),
    guildName: sanitizeBotText(src.guildName || '', 100),
    memberCount: clampInt(src.memberCount, 0, 5_000_000, 0),
    uptimeSeconds: clampInt(src.uptimeSeconds, 0, 100_000_000, 0),
    version: sanitizeBotText(src.version || '', 32),
    lastHeartbeatAt: new Date().toISOString(),
    channels,
    roles,
    stats: {
      answersSent: clampInt(stats.answersSent, 0, 10_000_000, 0),
      honeypotTriggers: clampInt(stats.honeypotTriggers, 0, 10_000_000, 0),
      modActions: clampInt(stats.modActions, 0, 10_000_000, 0),
      reactionsAdded: clampInt(stats.reactionsAdded, 0, 10_000_000, 0),
      levelXpAwarded: clampInt(stats.levelXpAwarded, 0, Number.MAX_SAFE_INTEGER, 0),
      levelUps: clampInt(stats.levelUps, 0, 10_000_000, 0),
      starboardPosts: clampInt(stats.starboardPosts, 0, 10_000_000, 0),
      dbSyncedAt: typeof stats.dbSyncedAt === 'string' ? stats.dbSyncedAt.slice(0, 40) : '',
      dbEntryCount: clampInt(stats.dbEntryCount, 0, 100_000, 0),
    },
  };
}

function sanitizeBotLogEntry(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const allowedLevels = new Set(['info', 'warn', 'honeypot', 'mod', 'answer', 'error']);
  return {
    id: sanitizeBotText(src.id || crypto.randomUUID(), 64),
    at: typeof src.at === 'string' && !Number.isNaN(Date.parse(src.at)) ? src.at : new Date().toISOString(),
    level: allowedLevels.has(src.level) ? src.level : 'info',
    category: sanitizeBotText(src.category || 'system', 32).toLowerCase(),
    userId: sanitizeSnowflake(src.userId),
    userTag: sanitizeBotText(src.userTag || '', 64),
    channelId: sanitizeSnowflake(src.channelId),
    channelName: sanitizeBotText(src.channelName || '', 64),
    action: sanitizeBotText(src.action || '', 80),
    detail: defangUrlsForLogs(src.detail || '', 280),
    dmSent: typeof src.dmSent === 'boolean' ? src.dmSent : undefined,
  };
}


function invalidateDataCaches() {
  PUBLIC_BODY_CACHE.clear();
  META_CACHE.at = 0; META_CACHE.value = null;
  EXIST_META_CACHE.at = 0; EXIST_META_CACHE.value = null;
}
function invalidateCredentialCache() {
  CREDENTIAL_CACHE.at = 0; CREDENTIAL_CACHE.value = null;
}
function rememberRawBundle(raw) {
  if (typeof raw === 'string') {
    RAW_BUNDLE_CACHE.key = 'staticOverrides';
    RAW_BUNDLE_CACHE.value = raw;
  }
}
let IN_MEMORY_CHANGELOG_FALLBACK = null;

// LOGIN RATE LIMITING (brute-force protection)
// Per-isolate sliding window: 5 failed logins per IP within 5 minutes ->
// 10 minute lockout. Success resets the counter.
const LOGIN_ATTEMPTS = new Map();
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;
const LOGIN_BLOCK_MS = 10 * 60 * 1000;

function clientIp(request) {
  return request.headers.get('cf-connecting-ip') || 'unknown';
}

function loginBlocked(ip) {
  const rec = LOGIN_ATTEMPTS.get(ip);
  if (!rec) return false;
  if (rec.blockedUntil && rec.blockedUntil > Date.now()) return true;
  if (rec.blockedUntil && rec.blockedUntil <= Date.now()) { LOGIN_ATTEMPTS.delete(ip); return false; }
  return false;
}

function recordLoginFail(ip) {
  const now = Date.now();
  const rec = LOGIN_ATTEMPTS.get(ip) || { fails: 0, firstAt: now, blockedUntil: 0 };
  if (now - rec.firstAt > LOGIN_WINDOW_MS) { rec.fails = 0; rec.firstAt = now; }
  rec.fails += 1;
  if (rec.fails >= LOGIN_MAX_FAILS) {
    rec.blockedUntil = now + LOGIN_BLOCK_MS;
    rec.fails = 0;
    rec.firstAt = now;
  }
  LOGIN_ATTEMPTS.set(ip, rec);
}

// GENERIC RATE LIMITING for public/semi-public POST routes (bug reports,
// login attempts, password changes). Per-isolate sliding window — best-effort
// abuse deterrence without any storage cost (KV writes cost quota).
const RATE_BUCKETS = new Map();

function rateLimited(key, max, windowMs) {
  const now = Date.now();
  let hits = (RATE_BUCKETS.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    RATE_BUCKETS.set(key, hits);
    return Math.ceil((windowMs - (now - hits[0])) / 1000); // seconds until the oldest hit expires
  }
  hits.push(now);
  RATE_BUCKETS.set(key, hits);
  if (RATE_BUCKETS.size > 4000) {
    for (const [k, v] of RATE_BUCKETS) {
      if (!v.some((t) => now - t < 24 * 3600 * 1000)) RATE_BUCKETS.delete(k);
    }
  }
  return 0;
}

function tooManyResponse(retryAfterSec) {
  return new Response(JSON.stringify({ error: `Too many requests. Try again in about ${Math.max(1, retryAfterSec)} seconds.` }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(Math.max(1, retryAfterSec)) },
  });
}


// BUNDLE VERSIONING + CHANGE HISTORY
// The live bundle carries __v (bumped on every write). Full-bundle POSTs can
// pass __baseVersion — a stale version is rejected with 409 so concurrent
// admins can no longer silently overwrite each other (last-writer-wins).
// Every per-slug write/delete appends to:
//   changeLog            — shared recent-changes feed (cap 1000)
//   history:<sec>:<slug> — per-unit edit history (cap 50) for trends/rollback
const BUNDLE_SECTIONS = {
  value: 'valueOverrides',
  wiki: 'wikiOverrides',
  map: 'mapOverrides',
  crate: 'crateOverrides',
  materials: 'materialOverrides',
  item: 'itemOverrides',
};

async function readOverridesBundle(env) {
  let data = null;
  try { data = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('staticOverrides') : IN_MEMORY_DB_FALLBACK; }
  catch (e) { console.error('Failed to read overrides from KV:', e); throw new Error('Database temporarily unavailable; no changes were written.'); }
  rememberRawBundle(data);
  if (!data && env.APEX_OVERRIDES) throw new Error('Database record is missing; no changes were written.');
  let bundle = null;
  try { bundle = data ? JSON.parse(data) : null; } catch { throw new Error('Database data is malformed; no changes were written.'); }
  if (data && (!bundle || typeof bundle !== 'object' || Array.isArray(bundle))) throw new Error('Database data is malformed; no changes were written.');
  if (!bundle) {
    bundle = { valueOverrides: {}, wikiOverrides: {}, mapOverrides: {}, crateOverrides: {}, materialOverrides: {}, timestamp: new Date().toISOString() };
  }
  if (typeof bundle.__v !== 'number') bundle.__v = 0;
  if (!Array.isArray(bundle.deletedUnits)) bundle.deletedUnits = [];
  if (!bundle.materialOverrides || typeof bundle.materialOverrides !== 'object') bundle.materialOverrides = {};
  if (!bundle.itemOverrides || typeof bundle.itemOverrides !== 'object') bundle.itemOverrides = {};
  // MATERIALS ARE NOT UNITS — they live in their OWN section. One-time
  // self-heal: any legacy material rows stored in the wiki section (the old
  // shared system) migrate over automatically. There are NO shiny materials:
  // any 'shiny-'-prefixed material junk is dropped outright.
  let materialsMigrated = false;
  for (const slug of Object.keys(bundle.wikiOverrides || {})) {
    const row = bundle.wikiOverrides[slug];
    if (row && typeof row === 'object' && row.kind === 'material') {
      if (!slug.startsWith('shiny-')) bundle.materialOverrides[slug] = row;
      delete bundle.wikiOverrides[slug];
      materialsMigrated = true;
    }
  }
  if (materialsMigrated) await writeOverridesBundle(env, bundle);
  return bundle;
}

async function readLastBackupAt(env) {
  if (LAST_BACKUP_AT) return LAST_BACKUP_AT;
  if (META_CACHE.value?.backupAt) return Date.parse(META_CACHE.value.backupAt) || 0;
  try {
    const raw = await env.APEX_OVERRIDES.get('bundleMeta');
    const meta = raw ? JSON.parse(raw) : null;
    LAST_BACKUP_AT = Date.parse(meta?.backupAt || '') || 0;
  } catch { LAST_BACKUP_AT = 0; }
  return LAST_BACKUP_AT;
}

async function writeOverridesBundle(env, bundle, { backup = 'auto' } = {}) {
  // readOverridesBundle() already fetched the raw value. Reuse it instead of
  // performing a second multi-megabyte KV read purely for the backup.
  const previous = env.APEX_OVERRIDES
    ? (RAW_BUNDLE_CACHE.key === 'staticOverrides'
        ? RAW_BUNDLE_CACHE.value
        : await env.APEX_OVERRIDES.get('staticOverrides').catch(() => null))
    : IN_MEMORY_DB_FALLBACK;
  bundle.__v = (bundle.__v || 0) + 1;
  bundle.timestamp = new Date().toISOString();
  const serialized = JSON.stringify(bundle);
  try {
    if (env.APEX_OVERRIDES) {
      // The main record must land first: it is the source of truth.
      await env.APEX_OVERRIDES.put('staticOverrides', serialized);
      countWrite();
      rememberRawBundle(serialized);
      // The rollback copy is 7+ MB and used to be rewritten on EVERY save,
      // which cost an extra put per publish for no benefit. It is now written
      // at most every 15 minutes; the metadata tells the next isolate when.
      let backupWritten = false;
      // A FULL bundle publish (`backup: 'always'`) is exactly when a rollback
      // matters — a bulk restore or a whole-database overwrite — so it always
      // refreshes the copy. Incremental row/batch saves use the 15-minute
      // throttle, which is where the daily budget actually gets burnt.
      const lastBackupAt = previous && previous !== serialized ? await readLastBackupAt(env) : Date.now();
      if (previous && previous !== serialized
        && (backup === 'always' || Date.now() - lastBackupAt >= BACKUP_MIN_INTERVAL_MS)) {
        backupWritten = true;
        LAST_BACKUP_AT = Date.now();
      }
      const existingMeta = META_CACHE.value || await readBundleMeta(env).catch(() => null);
      const savedAnnounceV = Number(existingMeta?.announceV) || 0;
      const meta = {
        v: bundle.__v,
        at: bundle.timestamp,
        backupAt: new Date(backupWritten ? LAST_BACKUP_AT : lastBackupAt || Date.now()).toISOString(),
        // Kept so a bundle publish never resets the announcement revision the
        // long-poll compares against, even on cold isolates.
        ...(savedAnnounceV ? { announceV: savedAnnounceV } : {}),
      };
      // Metadata + rollback are non-critical: run them together, tolerate
      // individual failures, and never fail an already-committed edit.
      await Promise.allSettled([
        env.APEX_OVERRIDES.put('bundleMeta', JSON.stringify(meta)).then(countWrite),
        backupWritten
          ? env.APEX_OVERRIDES.put('backup:previous', previous).then(countWrite)
          : Promise.resolve(null),
      ]);
      META_CACHE.value = meta;
      META_CACHE.at = Date.now();
    } else {
      IN_MEMORY_DB_FALLBACK = serialized;
      rememberRawBundle(serialized);
    }
    invalidateDataCaches();
    await writeLiveVersionMarker(bundle.__v, Number(META_CACHE.value?.announceV) || 0);
  } catch (e) {
    return kvWriteFailure(e);
  }
  return null; // success
}

/** Cheap bundle version. Cached for a few seconds so a fleet of polling
 *  visitors costs one KV read per edge isolate instead of one per request. */
async function readBundleMeta(env) {
  if (META_CACHE.value && Date.now() - META_CACHE.at < META_TTL_MS) return META_CACHE.value;
  let meta = { v: 0, at: null };
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('bundleMeta') : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      meta = {
        v: typeof parsed.v === 'number' ? parsed.v : 0,
        at: parsed.at || null,
        ...(parsed.backupAt ? { backupAt: parsed.backupAt } : {}),
        ...(typeof parsed.announceV === 'number' ? { announceV: parsed.announceV } : {}),
      };
    } else {
      const bundle = await readOverridesBundle(env);
      meta = { v: typeof bundle.__v === 'number' ? bundle.__v : 0, at: bundle.timestamp || null };
    }
  } catch { /* neutral version: clients simply fetch the bundle */ }
  META_CACHE.value = meta; META_CACHE.at = Date.now();
  return meta;
}

// History storage is best effort, but a failed/malformed read must never be
// replaced with an empty array. Returning a status lets clients be truthful
// when a database write succeeded but its audit record could not be stored.
function archivedChangeKey(entry) {
  const ms = Date.parse(entry?.at || '');
  // Reverse timestamp means KV's lexical order is newest archived entry first.
  const inverse = Number.isFinite(ms) ? String(9999999999999 - ms).padStart(13, '0') : '9999999999999';
  return `auditArchive:change:${inverse}:${encodeURIComponent(String(entry?.id ?? crypto.randomUUID()))}`;
}
function archivedHistoryKey(section, slug, id) {
  return `auditArchive:history:${section}:${encodeURIComponent(slug)}:${encodeURIComponent(String(id))}`;
}

// Hot-feed length kept in KV before older entries move to the archive.
const CHANGE_LOG_CAP = 1000;

/** Append MANY audit entries with a single read + a single write. */
async function commitChangeLog(env, entries) {
  const list = (Array.isArray(entries) ? entries : [entries])
    .filter(Boolean)
    .map((entry) => (entry.by && !entry.byName ? { ...entry, byName: publicName(entry.by) } : entry));
  if (!list.length) return true;
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('changeLog') : IN_MEMORY_CHANGELOG_FALLBACK;
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return false;
    arr.unshift(...list.slice().reverse());
    if (arr.length > CHANGE_LOG_CAP && env.APEX_OVERRIDES) {
      for (const old of arr.slice(CHANGE_LOG_CAP)) await putCounted(env, archivedChangeKey(old), JSON.stringify(old));
      arr.length = CHANGE_LOG_CAP;
    }
    const serialized = JSON.stringify(arr);
    if (env.APEX_OVERRIDES) await putCounted(env, 'changeLog', serialized);
    else IN_MEMORY_CHANGELOG_FALLBACK = serialized;
    return true;
  } catch { return false; }
}

async function appendChangeLog(env, entry) {
  // Public bylines use a pseudonym, never a staff email.
  if (entry?.by && !entry.byName) entry = { ...entry, byName: publicName(entry.by) };
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('changeLog') : IN_MEMORY_CHANGELOG_FALLBACK;
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return false;
    arr.unshift(entry);
    // The hot feed used to stop at 200 entries, which hid older edits from the
    // Logs page (operator, 2026-11-12). It now keeps 1000 and archives the rest.
    if (arr.length > CHANGE_LOG_CAP && env.APEX_OVERRIDES) {
      // Preserve evicted entries before shortening the hot feed. If archiving
      // fails, do not overwrite the existing feed; report an audit failure.
      for (const old of arr.slice(CHANGE_LOG_CAP)) await env.APEX_OVERRIDES.put(archivedChangeKey(old), JSON.stringify(old));
      arr.length = CHANGE_LOG_CAP;
    }
    const serialized = JSON.stringify(arr);
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('changeLog', serialized);
    else IN_MEMORY_CHANGELOG_FALLBACK = serialized;
    return true;
  } catch { return false; }
}

async function readChangeLog(env) {
  const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('changeLog') : IN_MEMORY_CHANGELOG_FALLBACK;
  const arr = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(arr)) throw new Error('Change log is malformed');
  return arr;
}

async function appendUnitHistory(env, section, slug, record) {
  if (!env.APEX_OVERRIDES) return false;
  const key = `history:${section}:${slug}`;
  try {
    const raw = await env.APEX_OVERRIDES.get(key);
    let arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return false;
    arr.push(record);
    if (arr.length > 50) {
      for (const old of arr.slice(0, -50)) {
        await putCounted(env, archivedHistoryKey(section, slug, old.id ?? crypto.randomUUID()), JSON.stringify(old));
      }
      arr = arr.slice(-50);
    }
    await putCounted(env, key, JSON.stringify(arr));
    return true;
  } catch { return false; }
}

async function readUnitHistory(env, section, slug) {
  if (!env.APEX_OVERRIDES) return [];
  const raw = await env.APEX_OVERRIDES.get(`history:${section}:${slug}`);
  const arr = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(arr)) throw new Error('Unit history is malformed');
  return arr;
}

// Single source of truth for the team: one map, everything else derives from
// it. New entries do not receive an automatic password; provision them securely.
// The operator can now CREATE, REMOVE, RENAME and RE-ROLE accounts from
// /admin without a code change: overrides live in the `teamRoster` KV key and
// are merged over this bootstrap roster on every request.
const BASE_TEAM_ROLES = {
  'gustavo.rb1410@gmail.com': 'owner',
  'bananatempest25@gmail.com': 'admin',
  'johnmustard129@gmail.com': 'admin',
  'isaacconnan@gmail.com': 'admin',
  'bigbig4780@gmail.com': 'editor',
  'mnlghtapexhelper@gmail.com': 'editor',
  'knwasdo@gmail.com': 'editor',
  'destroyha3@gmail.com': 'editor',
};

// Public pseudonyms. Emails are NEVER exposed to visitors; the worker writes
// `byName` / `updated_by_name` into change records and value rows instead.
export const TEAM_PUBLIC_NAMES = {
  'gustavo.rb1410@gmail.com': 'Gustavo',
  'bananatempest25@gmail.com': 'Nemuiito',
  'johnmustard129@gmail.com': 'Silly Goober',
  'isaacconnan@gmail.com': 'Izak',
  'bigbig4780@gmail.com': 'Horren Balls',
  'mnlghtapexhelper@gmail.com': 'Moonlight',
  'knwasdo@gmail.com': 'Knwasdo',
  'destroyha3@gmail.com': 'Nose',
};

// Only these two accounts may edit the Shiny O/C ranking.
const OC_RANK_EDITORS = new Set(['gustavo.rb1410@gmail.com']);

let TEAM_ROLES = { ...BASE_TEAM_ROLES };
let TEAM_EMAILS = Object.keys(TEAM_ROLES);
let TEAM_DETAILS = {};
let ROSTER_CACHE = { at: 0, raw: null, loaded: false };
let ROSTER_READ_FAILED = false;
let IN_MEMORY_ROSTER_FALLBACK = null;
let TEAM_PRESENCE = {};
let PRESENCE_LAST_WRITE = 0;

function publicName(email) {
  const clean = String(email || '').trim().toLowerCase();
  return TEAM_PUBLIC_NAMES[clean] || TEAM_DETAILS[clean]?.name || clean.split('@')[0] || 'Editor';
}

function applyRoster(store) {
  TEAM_ROLES = { ...BASE_TEAM_ROLES };
  TEAM_DETAILS = {};
  for (const [email, role] of Object.entries(BASE_TEAM_ROLES)) {
    TEAM_DETAILS[email] = {
      name: TEAM_PUBLIC_NAMES[email] || email.split('@')[0],
      role, joinedAt: '2026-11-01T00:00:00.000Z',
    };
  }
  const accounts = store?.accounts && typeof store.accounts === 'object' ? store.accounts : {};
  for (const [rawEmail, row] of Object.entries(accounts)) {
    const email = String(rawEmail).trim().toLowerCase();
    if (!email || !row || row.removed) { delete TEAM_ROLES[email]; delete TEAM_DETAILS[email]; continue; }
    const role = ['owner', 'admin', 'editor'].includes(row.role) ? row.role : 'editor';
    TEAM_ROLES[email] = role;
    TEAM_DETAILS[email] = {
      name: String(row.name || TEAM_PUBLIC_NAMES[email] || email.split('@')[0]).slice(0, 40),
      role,
      joinedAt: row.joinedAt || new Date().toISOString(),
    };
  }
  TEAM_EMAILS = Object.keys(TEAM_ROLES);
}

async function ensureRoster(env, force = false) {
  const now = Date.now();
  if (!force && ROSTER_CACHE.loaded && !ROSTER_READ_FAILED && now - ROSTER_CACHE.at < 30000) return true;
  let raw = null;
  let failed = false;
  try {
    const serialized = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('teamRoster') : IN_MEMORY_ROSTER_FALLBACK;
    raw = serialized ? JSON.parse(serialized) : null;
  } catch {
    raw = ROSTER_CACHE.raw;
    failed = true;
  }
  ROSTER_READ_FAILED = failed;
  ROSTER_CACHE = { at: now, raw, loaded: !failed };
  applyRoster(raw);
  return !failed;
}

async function saveRoster(env, store) {
  const serialized = JSON.stringify(store);
  if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('teamRoster', serialized);
  else IN_MEMORY_ROSTER_FALLBACK = serialized;
  ROSTER_READ_FAILED = false;
  ROSTER_CACHE = { at: Date.now(), raw: store, loaded: true };
  applyRoster(store);
  invalidateCredentialCache();
}

async function touchPresence(email, env) {
  const now = Date.now();
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return;
  if (now - (TEAM_PRESENCE[clean] || 0) < 60000) return;
  TEAM_PRESENCE[clean] = now;
  if (PRESENCE_LAST_WRITE && now - PRESENCE_LAST_WRITE < 60000) return;
  PRESENCE_LAST_WRITE = now;
  try {
    const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('teamPresence') : null;
    const map = raw ? JSON.parse(raw) : {};
    Object.assign(map, TEAM_PRESENCE);
    TEAM_PRESENCE = map;
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('teamPresence', JSON.stringify(map));
  } catch { /* presence is best effort */ }
}

async function readPresence(env) {
  try { if (env.APEX_OVERRIDES) return JSON.parse((await env.APEX_OVERRIDES.get('teamPresence')) || '{}'); }
  catch { /* ignore */ }
  return { ...TEAM_PRESENCE };
}

// Rarities that always require owner approval
const HIGH_VALUE_RARITIES = ['Shiny Transcendents', 'Shiny Omegas'];

// Max change amount before requiring approval (for non-high-value units)
const AUTO_APPROVE_LIMIT = 5_000_000;

export default {
  async scheduled(event, env, ctx) {
    env = withD1Storage(env);
    try {
      const job = ingestExistFeed(env);
      if (ctx?.waitUntil) ctx.waitUntil(job);
      else await job;
    } catch { /* a failed cron must never affect request handling */ }
  },

  async fetch(request, env, ctx) {
    env = withD1Storage(env);
    try {
      const response = await handleRequest(request, env, ctx);
      return addCorsHeaders(request, response);
    } catch (e) {
      return addCorsHeaders(
        request,
        new Response(JSON.stringify({ error: e.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    }
  }
};


// Canonical Cache API key for the public /overrides bundle. Every read, write
// and purge MUST use the same key or editors publish changes that public
// visitors never see (and a "refresh" can serve an older, smaller bundle).
function overridesCacheKey(request) {
  return new Request(new URL('/overrides', request.url).toString(), { method: 'GET' });
}

function statusCacheKey(request) {
  return new Request(new URL('/status', request.url).toString(), { method: 'GET' });
}

function versionCacheKey(request) {
  return new Request(new URL('/overrides/version', request.url).toString(), { method: 'GET' });
}

async function purgeOverridesCache(request, ctx) {
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return;
    const jobs = Promise.allSettled([
      cache.delete(overridesCacheKey(request)),
      cache.delete(statusCacheKey(request)),
      cache.delete(versionCacheKey(request)),
    ]).catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(jobs);
    await jobs;
  } catch { /* cache API unavailable in some runtimes */ }
}


// ---- INSTANT LIVE UPDATES ---------------------------------------------------
// A publish wakes every open tab without a page refresh. The version marker is
// held in the edge-local Cache API (no KV read per poll) plus an in-isolate
// value, so a write is visible to long-pollers in ~400ms on the same edge.
// The client reconnects every 20s; each reconnect also reads bundleMeta once
// so a write that landed on another edge is picked up on the next round.
let MODULE_LIVE_VERSION = { v: 0, at: 0 };
const LIVE_VERSION_URL = 'https://apex-db.apexballtd-admin.workers.dev/__apex_live_version__';

async function writeLiveVersionMarker(v, a = null) {
  const announceV = a == null ? (MODULE_LIVE_VERSION.a || 0) : a;
  MODULE_LIVE_VERSION = { v, a: announceV, at: Date.now() };
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return;
    await cache.put(
      new Request(LIVE_VERSION_URL, { method: 'GET' }),
      new Response(JSON.stringify({ v, a: announceV, at: Date.now() }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=31536000' },
      })
    );
  } catch { /* in-isolate marker still works */ }
}

/**
 * Announcements change without touching the overrides bundle, so a publish used
 * to wait for the next 60s poll. Bumping a tiny counter inside `bundleMeta`
 * (same KV record, no extra put) wakes every open tab through the SAME
 * long-poll the values use — without making anyone re-download the bundle.
 */
async function bumpAnnounceVersion(env) {
  const meta = await readBundleMeta(env).catch(() => ({ v: 0, at: null }));
  const next = {
    v: Number(meta?.v) || 0,
    at: meta?.at || null,
    backupAt: meta?.backupAt || null,
    announceV: (Number(meta?.announceV) || 0) + 1,
  };
  try {
    if (env.APEX_OVERRIDES) {
      await env.APEX_OVERRIDES.put('bundleMeta', JSON.stringify(next));
      countWrite();
    }
    META_CACHE.value = next;
    META_CACHE.at = Date.now();
  } catch { /* the announcement itself is already stored */ }
  await writeLiveVersionMarker(next.v, next.announceV);
  return next.announceV;
}

async function readLiveVersionMarker() {
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return null;
    const hit = await cache.match(new Request(LIVE_VERSION_URL, { method: 'GET' }));
    return hit ? await hit.json() : null;
  } catch { return null; }
}

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const hasAuthHeaders = Boolean(
    request.headers.get('x-admin-email')
    || request.headers.get('x-admin-passcode')
    || request.headers.get('x-admin-session')
  );
  const forceRoster = hasAuthHeaders
    || path === '/login'
    || path === '/session'
    || path === '/roles'
    || path === '/changes'
    || path === '/change-password'
    || path === '/logout-all'
    || path.startsWith('/admin/');
  await ensureRoster(env, forceRoster);

  // CSRF: browsers always send Origin on cross-origin writes. Only the two
  // official realms may mutate the shared database.
  if (isWriteMethod(request.method) && !originAllowed(request)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // WORKER VERSION — bump on every deploy. The admin dashboard compares
  // this against the version the site expects and shows a chip when the
  // worker is outdated (features that need a deploy stay visible).
  if (path === '/version' && request.method === 'GET') {
    return new Response(
      JSON.stringify({ version: WORKER_VERSION, capabilities: WORKER_CAPABILITIES }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
    );
  }

  // Deployment health check. Verify the KV binding is actually attached and
  // that the session secret is configured before trusting this worker with
  // editor writes. Read-only; safe to call from anywhere.
  if (path === '/health' && request.method === 'GET') {
    let provisioned = 0;
    let pendingInvites = 0;
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('adminPasswords') : IN_MEMORY_PASSWORDS_FALLBACK;
      const map = raw ? JSON.parse(raw) : {};
      provisioned = Object.keys(map).filter((email) => TEAM_ROLES[email]).length;
    } catch { /* never fail /health over a credential read */ }
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('adminInvites') : null;
      const invites = raw ? JSON.parse(raw) : {};
      pendingInvites = Object.values(invites).filter((i) => i && i.expiresAt > Date.now()).length;
    } catch { /* ignore */ }
    const existMeta = await readExistMeta(env);
    return jsonResponse({
      ok: true,
      version: WORKER_VERSION,
      kvBound: Boolean(env.APEX_OVERRIDES),
      // Which store is actually serving this request. 'd1' = database first,
      // KV mirror for rollback; 'kv' = APEX_D1 binding absent.
      storage: env.APEX_OVERRIDES?.__d1 ? 'd1' : (env.APEX_OVERRIDES ? 'kv' : 'memory'),
      d1Bound: Boolean(env.APEX_D1),
      d1Stats: env.APEX_OVERRIDES?.__d1 ? { ...D1_STORE } : null,
      sessions: Boolean(env.APEX_SESSION_SECRET),
      allowedOrigins: [...ALLOWED_ORIGINS],
      statusEndpoint: true,
      cache: 'hot-path',
      authBackend: 'invites-v3',
      provisionedAccounts: provisioned,
      rosterSize: Object.keys(TEAM_ROLES).length,
      pendingInvites,
      existCounts: {
        mode: env.EXIST_FEED_URL ? 'feed' : (env.ROBLOX_API_KEY ? 'opencloud' : (env.EXIST_PUBLISH_SECRET ? 'push' : 'none')),
        v: existMeta.v,
        units: existMeta.units,
      },
      webhooks: Object.fromEntries(
        Object.entries(await summarizeDiscordWebhooks(env)).map(([k, info]) => [k, info.configured])
      ),
      discordBot: {
        secretConfigured: Boolean(env.DISCORD_BOT_SECRET && String(env.DISCORD_BOT_SECRET).length >= 16),
      },
    });
  }

  // Same-origin UTC clock. Replaces third-party time APIs so public visitors
  // do not leak their IP address to unrelated services.
  if (path === '/time' && request.method === 'GET') {
    return new Response(JSON.stringify({ ms: Date.now(), utc: new Date().toISOString() }), {
      status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Lightweight bundle version (~80 bytes). ETag lets a polling browser pay
  // only the 304 cost when nothing changed.
  if (path === '/overrides/version' && request.method === 'GET') {
    const cache = globalThis.caches?.default;
    const vKey = versionCacheKey(request);
    const bypassCache = url.searchParams.has('_') || url.searchParams.has('cacheBust') || url.searchParams.has('fresh');
    if (!bypassCache) {
      try {
        const hit = await cache?.match(vKey);
        if (hit) {
          const hitEtag = hit.headers.get('ETag');
          if (hitEtag && request.headers.get('If-None-Match') === hitEtag) {
            return new Response(null, { status: 304, headers: { 'ETag': hitEtag, 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=30', 'Vary': 'Origin' } });
          }
          return hit;
        }
      } catch { /* cache miss is fine */ }
    }
    const meta = await readBundleMeta(env);
    const etag = `W/"v${meta.v}"`;
    if (request.headers.get('If-None-Match') === etag) {
      return new Response(null, { status: 304, headers: { 'ETag': etag, 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=30', 'Vary': 'Origin' } });
    }
    const vRes = new Response(JSON.stringify({ version: meta.v, updatedAt: meta.at }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'ETag': etag, 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=30', 'Vary': 'Origin' },
    });
    if (cache && !bypassCache && ctx?.waitUntil) ctx.waitUntil(cache.put(vKey, vRes.clone()).catch(() => {}));
    return vRes;
  }

  // LIVE EXIST COUNTS — public read (small JSON, ETag/304). The site only
  // fetches the full map when /status reports a new existV.
  if (path === '/exist-counts' && request.method === 'GET') {
    const state = await readExistState(env);
    const etag = `W/"e${state.v}"`;
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'ETag': etag, 'Vary': 'Origin' };
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
    return new Response(JSON.stringify(state), { status: 200, headers });
  }

  // LIVE EXIST COUNTS — machine publisher. HMAC over timestamp + RAW body,
  // or a timestamp-bounded shared key for Roblox HttpService.
  if (path === '/exist-counts/publish' && request.method === 'POST') {
    let raw = '';
    try { raw = await request.text(); } catch { return jsonResponse({ error: 'Unreadable body' }, 400); }
    if (!await verifyExistPublish(request, env, raw)) return jsonResponse({ error: 'Invalid publisher signature' }, 401);
    const parsed = parseExistPayload(raw);
    if (parsed.error) return jsonResponse({ error: parsed.error }, 422);
    const previous = await readExistState(env);
    const check = validateExistCounts(parsed.counts, previous.counts, {
      allowReset: url.searchParams.get('allowReset') === '1',
    });
    if (!check.ok) return jsonResponse({ error: check.error }, 422);
    const state = await writeExistState(env, check.counts, parsed.source || 'push');
    // A new version should be visible to the next site poll, not held behind
    // the short edge cache used by /status.
    try {
      const cache = globalThis.caches?.default;
      const deleteJob = cache?.delete(statusCacheKey(request));
      if (deleteJob && ctx?.waitUntil) ctx.waitUntil(deleteJob.catch(() => {}));
      else if (deleteJob) await deleteJob;
    } catch { /* edge cache is optional */ }
    return jsonResponse({
      ok: true,
      v: state.v,
      at: state.at,
      units: Object.keys(check.counts).length,
      unchanged: !!state.unchanged,
    });
  }

  // ONE consolidated status request replaces three independent 30-60s polls
  // (bundle version, maintenance, announcements). A single tab is elected
  // leader via BroadcastChannel and shares the result with the others.
  if (path === '/status' && request.method === 'GET') {
    const cache = globalThis.caches?.default;
    const sKey = statusCacheKey(request);
    try {
      const edgeHit = await cache?.match(sKey);
      if (edgeHit) {
        const hitEtag = edgeHit.headers.get('ETag');
        if (hitEtag && request.headers.get('If-None-Match') === hitEtag) {
          return new Response(null, { status: 304, headers: { 'ETag': hitEtag, 'Cache-Control': 'public, max-age=10, s-maxage=20, stale-while-revalidate=20', 'Vary': 'Origin' } });
        }
        return edgeHit;
      }
    } catch { /* edge cache unavailable */ }

    const meta = await readBundleMeta(env);
    let maintenance = { on: false, message: '', confirmed: true };
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('maintenance') : IN_MEMORY_MAINTENANCE_FALLBACK;
      if (raw) {
        const parsed = JSON.parse(raw);
        maintenance = { on: !!parsed.on, message: parsed.message || '', confirmed: true };
      }
    } catch { /* default: open and confirmed */ }
    let announcements = [];
    try { announcements = publicData(await readAnnouncements(env)); } catch { /* empty list */ }
    const announceV = Number(meta.announceV) || 0;
    const existMeta = await readExistMeta(env);
    const etag = `W/"s${meta.v}:${maintenance.on ? 1 : 0}:${announceV}:${announcements.length}:${existMeta.v}"`;
    if (request.headers.get('If-None-Match') === etag) {
      return new Response(null, { status: 304, headers: { 'ETag': etag, 'Cache-Control': 'public, max-age=10, s-maxage=20, stale-while-revalidate=20', 'Vary': 'Origin' } });
    }
    const statusRes = new Response(JSON.stringify({
      v: meta.v,
      at: meta.at,
      time: Date.now(),
      workerVersion: WORKER_VERSION,
      maintenance,
      announcements,
      announceV,
      existV: existMeta.v,
      existAt: existMeta.at,
      existSource: existMeta.source,
      existUnits: existMeta.units,
    }), { status: 200, headers: { 'Content-Type': 'application/json', 'ETag': etag, 'Cache-Control': 'public, max-age=10, s-maxage=20, stale-while-revalidate=20', 'Vary': 'Origin' } });
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(sKey, statusRes.clone()).catch(() => {}));
    return statusRes;
  }

  // Short-lived, HMAC-signed session token. Editors keep the token in
  // sessionStorage instead of a plaintext passcode in localStorage. When the
  // secret is not configured the endpoint reports legacy mode and clients
  // fall back to passcode headers (backwards compatible with the old worker).
  if (path === '/session' && request.method === 'POST') {
    if (!env.APEX_SESSION_SECRET) {
      return new Response(JSON.stringify({ legacy: true }), { status: 501, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    const rl = rateLimited(`session:${clientIp(request)}`, 10, 10 * 60 * 1000);
    if (rl) return tooManyResponse(rl);
    // This handler runs BEFORE authHeaders is built, so read the raw headers.
    const email = String(request.headers.get('x-admin-email') || '').trim().toLowerCase();
    const passcode = request.headers.get('x-admin-passcode') || '';
    const passwords = await getPasswordsMap(true);
    if (!Object.prototype.hasOwnProperty.call(TEAM_ROLES, email)) {
      recordLoginFail(clientIp(request));
      return authFailure('not_on_roster');
    }
    if (!passwords[email]) {
      recordLoginFail(clientIp(request));
      return authFailure('account_not_provisioned', 403);
    }
    if (WEAK_PASSCODES.has(passcode)) {
      recordLoginFail(clientIp(request));
      return authFailure('legacy_default', 403);
    }
    if (passcode !== passwords[email]) {
      recordLoginFail(clientIp(request));
      return authFailure('invalid_passcode');
    }
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const emailB64 = btoa(email);
    // Binding the token to the current passcode means "log out everywhere"
    // (which rotates the passcode) instantly invalidates every other session.
    const passHash = await sha256Hex(passwords[email]);
    const payload = `${emailB64}.${expiresAt}.${passHash}`;
    const signature = await hmacHex(env.APEX_SESSION_SECRET, payload);
    return new Response(JSON.stringify({ token: `${payload}.${signature}`, expiresAt, email, role: TEAM_ROLES[email], name: publicName(email) }), {
      status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Handle CORS preflight check immediately with standard 204 No Content
  if (request.method === 'OPTIONS') {
    const origin = requestOrigin(request);
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin || '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': ADMIN_HEADERS,
        'Access-Control-Max-Age': '600',
        'Vary': 'Origin',
      },
    });
  }

  // Helper: Retrieve all individual admin passwords map (KV or fallback or defaults)
  async function getPasswordsMap(force = false) {
    if (!force && CREDENTIAL_CACHE.value && Date.now() - CREDENTIAL_CACHE.at < CREDENTIAL_TTL_MS) return CREDENTIAL_CACHE.value;
    let passwordsText = null;
    try {
      if (env.APEX_OVERRIDES) {
        passwordsText = await env.APEX_OVERRIDES.get('adminPasswords');
      } else {
        passwordsText = IN_MEMORY_PASSWORDS_FALLBACK;
      }
    } catch (e) {
      console.error('Failed to read passwords from KV:', e);
    }

    let map = {};
    if (passwordsText) {
      try {
        map = JSON.parse(passwordsText);
      } catch (e) {
        console.error('Failed to parse passwords map:', e);
      }
    }

    // Do not create shared, publicly known default passwords. The operator
    // must provision unique credentials in KV for new roster members.
    let updated = false;

    // Roster changes must actually revoke access: /login, /overrides and the
    // delete routes all authorise against this map rather than TEAM_ROLES, so
    // anyone still listed here keeps a working passcode after leaving the team.
    // Re-read the dynamic KV roster right before pruning so an older isolate
    // cache can never erase a newly added teammate's passcode.
    const mapKeys = Object.keys(map);
    const preliminary = new Set(TEAM_EMAILS.map((e) => e.toLowerCase().trim()));
    if (mapKeys.some((stored) => !preliminary.has(stored.toLowerCase().trim()))) {
      await ensureRoster(env, true);
    }
    if (!ROSTER_READ_FAILED) {
      const roster = new Set(TEAM_EMAILS.map((e) => e.toLowerCase().trim()));
      for (const stored of mapKeys) {
        if (!roster.has(stored.toLowerCase().trim())) {
          delete map[stored];
          updated = true;
        }
      }
    }

    // Cache back to KV if updated
    if (updated) {
      try {
        const serialized = JSON.stringify(map);
        if (env.APEX_OVERRIDES) {
          await env.APEX_OVERRIDES.put('adminPasswords', serialized);
        } else {
          IN_MEMORY_PASSWORDS_FALLBACK = serialized;
        }
      } catch (e) {
        console.error('Failed to write initialized passwords to KV:', e);
      }
    }

    CREDENTIAL_CACHE.value = map; CREDENTIAL_CACHE.at = Date.now();
    return map;
  }

  // Persist credential changes in one place. Every write invalidates the
  // in-isolate cache so the very next request sees the new passcode.
  async function writePasswordsMap(map) {
    const serialized = JSON.stringify(map);
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('adminPasswords', serialized);
    else IN_MEMORY_PASSWORDS_FALLBACK = serialized;
    invalidateCredentialCache();
  }

  async function readInvites() {
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('adminInvites') : null;
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }
  async function writeInvites(map) {
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('adminInvites', JSON.stringify(map));
  }
  async function auditAuth(action, actor, target, detail = '') {
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('adminAudit') : null;
      const list = raw ? JSON.parse(raw) : [];
      const entries = Array.isArray(list) ? list : [];
      entries.unshift({ at: new Date().toISOString(), action, actor, target, detail });
      if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('adminAudit', JSON.stringify(entries.slice(0, 50)));
    } catch { /* audit must never break a credential operation */ }
  }

  // A claimed email alone is never sufficient for private data or cache bypass.
  // Normalize admin auth ONCE. A validated signed session hydrates the legacy
  // email/passcode headers so every existing per-endpoint guard keeps working,
  // while the browser never retains a long-lived plaintext passcode. Tokens
  // are bound to the current passcode hash: rotating a passcode (logout-all or
  // change-password) revokes all outstanding sessions immediately.
  const authHeaders = new Headers(request.headers);
  const sessionToken = request.headers.get('x-admin-session') || '';
  const sessionSecret = env.APEX_SESSION_SECRET;
  if (sessionToken && sessionSecret) {
    const parts = sessionToken.split('.');
    if (parts.length === 4) {
      const [emailB64, expText, passHash, signature] = parts;
      const payload = `${emailB64}.${expText}.${passHash}`;
      const expected = await hmacHex(sessionSecret, payload);
      const expiresAt = Number(expText);
      if (expected === signature && Number.isFinite(expiresAt) && expiresAt > Date.now()) {
        let candidate = '';
        try { candidate = atob(emailB64).trim().toLowerCase(); } catch { /* invalid */ }
        if (candidate && Object.prototype.hasOwnProperty.call(TEAM_ROLES, candidate)) {
          let passwords = await getPasswordsMap();
          let currentHash = await sha256Hex(passwords[candidate] || '');
          if (currentHash !== passHash) {
            passwords = await getPasswordsMap(true);
            currentHash = await sha256Hex(passwords[candidate] || '');
          }
          if (currentHash === passHash) {
            authHeaders.set('x-admin-email', candidate);
            authHeaders.set('x-admin-passcode', passwords[candidate] || '');
          }
        }
      }
    }
  }

  async function computeAuthenticatedAdmin() {
    const email = String(authHeaders.get('x-admin-email') || '').trim().toLowerCase();
    const passcode = authHeaders.get('x-admin-passcode') || '';
    if (!email && !passcode) return null;
    const ip = clientIp(request);
    if (loginBlocked(ip)) return null;
    if (!email || !passcode || WEAK_PASSCODES.has(passcode) || !Object.prototype.hasOwnProperty.call(TEAM_ROLES, email)) {
      recordLoginFail(ip);
      return null;
    }
    let passwords = await getPasswordsMap();
    if (!passwords[email] || passwords[email] !== passcode) {
      passwords = await getPasswordsMap(true);
    }
    if (passwords[email] && passwords[email] === passcode) {
      LOGIN_ATTEMPTS.delete(ip);
      await touchPresence(email, env);
      return email;
    }
    recordLoginFail(ip);
    return null;
  }

  // The global guard and the per-endpoint guard both ask this question.
  // Resolve it once per request so a single bad login cannot burn several
  // rate-limit slots, and a valid session triggers only one KV lookup.
  let adminAuthPromise = null;
  function authenticatedAdmin() {
    if (!adminAuthPromise) adminAuthPromise = computeAuthenticatedAdmin();
    return adminAuthPromise;
  }

  // One authorization primitive for the whole admin panel. Previously a dozen
  // handlers each re-read headers and re-compared a plaintext passcode; this
  // centralizes role checks so a change to the credential store applies once.
  async function requireAdminRole(roles = null) {
    const email = await authenticatedAdmin();
    if (!email) return null;
    const role = TEAM_ROLES[email];
    if (roles && !roles.includes(role)) return null;
    return { email, role };
  }
  function denyAdmin(code = 'unauthorized', status = 401) {
    return authFailure(code, status);
  }

  // ---- Admin account onboarding / recovery (invites-v3) -------------------
  // Owner or admin creates a single-use invite; the new editor opens a link and
  // receives a freshly generated strong passcode exactly once. No KV console
  // access, no shared default password, no password sent over chat.
  if (path === '/admin/accounts' && request.method === 'GET') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const passwords = await getPasswordsMap(true);
    const presence = await readPresence(env);
    const now = Date.now();
    return jsonResponse({
      version: WORKER_VERSION,
      sessions: Boolean(env.APEX_SESSION_SECRET),
      canEditRanks: OC_RANK_EDITORS.has(String(admin.email || '').toLowerCase()),
      accounts: Object.entries(TEAM_ROLES).map(([email, role]) => {
        const seen = Number(presence[email]) || 0;
        return {
          email, role,
          name: TEAM_DETAILS[email]?.name || publicName(email),
          joinedAt: TEAM_DETAILS[email]?.joinedAt || null,
          lastSeenAt: seen ? new Date(seen).toISOString() : null,
          online: Boolean(seen && now - seen < 5 * 60 * 1000),
          provisioned: Boolean(passwords[email]),
        };
      }),
    });
  }

  // SELF-SERVICE ACCOUNT SYSTEM — owner only. No code deploy needed to add,
  // remove, rename or re-role a teammate anymore.
  if (path === '/admin/roster' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    const action = String(payload?.action || '').toLowerCase();
    const email = String(payload?.email || '').trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return jsonResponse({ error: 'Enter a valid email address.' }, 400);
    await ensureRoster(env, true);
    const store = ROSTER_CACHE.raw && typeof ROSTER_CACHE.raw === 'object'
      ? { ...ROSTER_CACHE.raw, accounts: { ...(ROSTER_CACHE.raw.accounts || {}) } }
      : { accounts: {} };
    const existing = store.accounts[email] || {};

    if (action === 'create') {
      if (TEAM_ROLES[email] && !existing.removed) return jsonResponse({ error: 'That account already exists.' }, 409);
      const role = ['admin', 'editor'].includes(payload?.role) ? payload.role : 'editor';
      store.accounts[email] = {
        role,
        name: String(payload?.name || email.split('@')[0]).slice(0, 40),
        joinedAt: new Date().toISOString(),
      };
    } else if (action === 'remove') {
      if (TEAM_ROLES[email] === 'owner') return jsonResponse({ error: 'The owner account cannot be removed.' }, 400);
      store.accounts[email] = { removed: true, role: 'editor', joinedAt: existing.joinedAt || null };
      try {
        const passwords = await getPasswordsMap(true);
        delete passwords[email];
        await writePasswordsMap(passwords);
        // One-click removal also kills outstanding single-use invite links.
        const rawInvites = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('adminInvites') : null;
        const invites = rawInvites ? JSON.parse(rawInvites) : {};
        let changed = false;
        for (const [hash, invite] of Object.entries(invites)) {
          if (String(invite?.email || '').toLowerCase() === email) { delete invites[hash]; changed = true; }
        }
        if (changed && env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('adminInvites', JSON.stringify(invites));
      } catch { /* best effort */ }
    } else if (action === 'role') {
      if (!['owner', 'admin', 'editor'].includes(payload?.role)) return jsonResponse({ error: 'Invalid role.' }, 400);
      if (!TEAM_ROLES[email]) return jsonResponse({ error: 'Account not found.' }, 404);
      store.accounts[email] = { ...existing, role: payload.role, name: existing.name || publicName(email), joinedAt: existing.joinedAt || new Date().toISOString() };
    } else if (action === 'name') {
      if (!TEAM_ROLES[email]) return jsonResponse({ error: 'Account not found.' }, 404);
      store.accounts[email] = { ...existing, role: TEAM_ROLES[email], name: String(payload?.name || '').trim().slice(0, 40), joinedAt: existing.joinedAt || new Date().toISOString() };
    } else {
      return jsonResponse({ error: 'Unknown action.' }, 400);
    }

    await saveRoster(env, store);
    await appendChangeLog(env, {
      id: crypto.randomUUID(), at: new Date().toISOString(), by: admin.email,
      byName: publicName(admin.email), section: 'team', slug: email,
      kind: action, detail: `Account ${action}: ${email}`,
    });
    return jsonResponse({ ok: true, email, action });
  }

  // Shiny O/C ranking — public read, Owner + Hellfire write only.
  if (path === '/oc-ranks' && request.method === 'GET') {
    let ranks = [];
    try { if (env.APEX_OVERRIDES) ranks = JSON.parse((await env.APEX_OVERRIDES.get('ocRanks')) || '[]'); } catch { ranks = []; }
    return jsonResponse({ ranks: Array.isArray(ranks) ? ranks : [] });
  }
  if (path === '/admin/oc-ranks' && request.method === 'POST') {
    const admin = await authenticatedAdmin();
    if (!admin || !OC_RANK_EDITORS.has(String(admin).toLowerCase())) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    // A rank may be a single name or an array of names tied at one position.
    const ranks = Array.isArray(payload?.ranks)
      ? payload.ranks.map((entry) => (Array.isArray(entry)
        ? entry.map((name) => String(name).trim().slice(0, 80)).filter(Boolean).slice(0, 8)
        : String(entry).trim().slice(0, 80))).filter((entry) => Array.isArray(entry) ? entry.length : entry).slice(0, 60)
      : null;
    if (!ranks) return jsonResponse({ error: 'ranks must be an array of unit names.' }, 400);
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('ocRanks', JSON.stringify(ranks));
    await appendChangeLog(env, {
      id: crypto.randomUUID(), at: new Date().toISOString(), by: admin,
      byName: publicName(admin), section: 'team', slug: 'oc-ranks',
      kind: 'edit', detail: 'Updated the Shiny O/C ranking',
    });
    return jsonResponse({ ok: true, ranks });
  }

  // Discord Webhook Configuration (4 dedicated channels, Owner only; secrets
  // never leave the worker — GET only reports configured/masked status).
  if (path === '/admin/webhooks' && request.method === 'GET') {
    const admin = await requireAdminRole(['owner']);
    if (!admin) return denyAdmin('forbidden', 403);
    const channels = await summarizeDiscordWebhooks(env);
    return jsonResponse({ channels });
  }
  if (path === '/admin/webhooks' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== 'object') return jsonResponse({ error: 'Invalid JSON payload' }, 400);
    const currentMap = await readDiscordWebhooksMap(env);
    const nextMap = { ...currentMap };
    const updates = payload.channels && typeof payload.channels === 'object' ? payload.channels : payload;
    for (const channel of DISCORD_WEBHOOK_CHANNELS) {
      if (!Object.prototype.hasOwnProperty.call(updates, channel)) continue;
      const rawVal = updates[channel];
      if (rawVal === null || rawVal === '') {
        delete nextMap[channel];
        continue;
      }
      const check = validateDiscordWebhookUrl(rawVal);
      if (!check.ok) {
        return jsonResponse({ error: `${channel}: ${check.reason || 'Invalid Discord webhook URL.'}` }, 400);
      }
      nextMap[channel] = check.url;
    }
    const serialized = JSON.stringify(nextMap);
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('discordWebhooks', serialized);
    else IN_MEMORY_WEBHOOKS_FALLBACK = serialized;
    await auditAuth('webhooks.updated', admin.email, 'discordWebhooks');
    return jsonResponse({ ok: true, channels: await summarizeDiscordWebhooks(env) });
  }
  if (path === '/admin/webhooks/test' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    const channel = String(payload?.channel || '').trim();
    if (!DISCORD_WEBHOOK_CHANNELS.includes(channel)) {
      return jsonResponse({ error: 'Unknown webhook channel.' }, 400);
    }
    const resolved = await resolveDiscordWebhook(env, channel);
    if (!resolved) {
      return jsonResponse({ error: `No webhook configured for ${channel}. Save a Discord webhook URL or secret first.` }, 400);
    }
    const ok = await dispatchDiscordWebhook(env, channel, {
      embeds: [{
        author: { name: 'Apex WIKI & Values · Webhook Test' },
        title: `✅ Connected: ${channel}`,
        description: `Verified live connection from ${publicName(admin.email)}.`,
        color: 0x34d399,
        timestamp: new Date().toISOString(),
      }],
    });
    if (!ok) return jsonResponse({ error: 'Discord rejected or could not reach that webhook URL.' }, 502);
    return jsonResponse({ ok: true, channel });
  }

  // Non-technical Player Update Logs — GET is public (/changelog), POST & DELETE
  // require Owner/Admin and automatically post to the Update Logs Discord channel.
  async function readUpdateLogs() {
    let raw = null;
    try { raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('updateLogs') : IN_MEMORY_UPDATELOGS_FALLBACK; } catch { raw = null; }
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  async function writeUpdateLogs(list) {
    const serialized = JSON.stringify(list.slice(0, 60));
    if (env.APEX_OVERRIDES) { await env.APEX_OVERRIDES.put('updateLogs', serialized); countWrite(); }
    else IN_MEMORY_UPDATELOGS_FALLBACK = serialized;
  }

  if (path === '/update-logs' && request.method === 'GET') {
    const entries = await readUpdateLogs();
    return new Response(JSON.stringify({ entries: publicData(entries) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  if (path === '/update-logs' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    const allowedTags = new Set(['theme', 'values', 'wiki', 'minigames', 'qol', 'site', 'fix']);
    const title = scrubDiscordText(String(payload?.title || '').trim()).slice(0, 120);
    const tag = allowedTags.has(payload?.tag) ? payload.tag : 'site';
    const summary = scrubDiscordText(String(payload?.summary || '').trim()).slice(0, 400);
    const items = Array.isArray(payload?.items)
      ? payload.items.map((it) => scrubDiscordText(String(it || '').trim()).slice(0, 200)).filter(Boolean).slice(0, 12)
      : String(payload?.itemsText || '')
          .split(/\r?\n/)
          .map((line) => line.replace(/^[-*•]\s*/, '').trim())
          .map((it) => scrubDiscordText(it).slice(0, 200))
          .filter(Boolean)
          .slice(0, 12);
    if (!title || (!summary && items.length === 0)) {
      return jsonResponse({ error: 'Provide a clear title and at least one player-facing note.' }, 400);
    }
    const now = new Date().toISOString();
    const date = typeof payload?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
      ? payload.date
      : now.slice(0, 10);
    const entry = {
      id: Date.now(),
      date,
      tag,
      title,
      version: scrubDiscordText(String(payload?.version || '').trim()).slice(0, 32) || undefined,
      summary,
      items,
      authorName: publicName(admin.email),
      createdAt: now,
    };
    const entries = await readUpdateLogs();
    entries.unshift(entry);
    await writeUpdateLogs(entries);
    await appendChangeLog(env, {
      id: crypto.randomUUID(),
      at: now,
      by: admin.email,
      byName: publicName(admin.email),
      section: 'updates',
      slug: String(entry.id),
      kind: 'edit',
      detail: `Published update log: ${title}`,
    });
    await dispatchDiscordWebhook(env, 'updates', buildUpdateLogDiscordEmbed(entry), ctx);
    return jsonResponse({ ok: true, entry, entries: publicData(entries) });
  }
  const logSeg = path.split('/').filter(Boolean);
  if (logSeg[0] === 'update-logs' && logSeg.length === 2 && request.method === 'DELETE') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const entries = await readUpdateLogs();
    const next = entries.filter((item) => String(item?.id) !== String(logSeg[1]));
    await writeUpdateLogs(next);
    return jsonResponse({ ok: true, entries: publicData(next) });
  }

  // ---- Discord 24/7 Gateway Bot Config, State & Logs ----------------------
  if (path === '/discord-bot/config' && request.method === 'GET') {
    const botOk = isAuthorizedBot(request, env);
    const admin = botOk ? null : await requireAdminRole(['owner', 'admin']);
    if (!botOk && !admin) return denyAdmin('forbidden', 403);
    const stored = await readDiscordBotRecord(env, 'discordBotConfig', IN_MEMORY_BOT_CONFIG_FALLBACK);
    const parsed = sanitizeDiscordBotConfig(stored?.config || stored || {});
    return jsonResponse({
      config: parsed.config || defaultDiscordBotConfig(),
      updatedAt: stored?.updatedAt || null,
      updatedByName: stored?.updatedByName || null,
      botSecretConfigured: Boolean(env.DISCORD_BOT_SECRET && String(env.DISCORD_BOT_SECRET).length >= 16),
    });
  }
  if (path === '/discord-bot/config' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const rawText = await request.text();
    if (rawText.length > 180_000) return jsonResponse({ error: 'Bot config payload too large.' }, 413);
    let payload = null;
    try { payload = JSON.parse(rawText); } catch { payload = null; }
    if (!payload || typeof payload !== 'object') return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
    const result = sanitizeDiscordBotConfig(payload.config && typeof payload.config === 'object' ? payload.config : payload);
    if (result.error) return jsonResponse({ error: result.error }, 400);
    const record = {
      config: result.config,
      updatedAt: new Date().toISOString(),
      updatedByName: publicName(admin.email),
    };
    await writeDiscordBotRecord(env, 'discordBotConfig', record, (s) => { IN_MEMORY_BOT_CONFIG_FALLBACK = s; });
    await auditAuth('discordBot.config', admin.email, 'discordBotConfig');
    return jsonResponse({ ok: true, ...record });
  }
  if (path === '/discord-bot/state' && request.method === 'GET') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const state = await readDiscordBotRecord(env, 'discordBotState', IN_MEMORY_BOT_STATE_FALLBACK);
    const logs = await readDiscordBotRecord(env, 'discordBotLogs', IN_MEMORY_BOT_LOGS_FALLBACK);
    const lastHeartbeatAt = state?.lastHeartbeatAt || null;
    const online = Boolean(lastHeartbeatAt && (Date.now() - Date.parse(lastHeartbeatAt) < 180_000));
    return jsonResponse({
      online,
      state: state || null,
      logs: Array.isArray(logs) ? logs : [],
      botSecretConfigured: Boolean(env.DISCORD_BOT_SECRET && String(env.DISCORD_BOT_SECRET).length >= 16),
    });
  }
  if (path === '/discord-bot/levels' && request.method === 'GET') {
    if (!env.DISCORD_BOT_SECRET || String(env.DISCORD_BOT_SECRET).length < 16) {
      return jsonResponse({ error: 'DISCORD_BOT_SECRET is not configured on this worker.' }, 503);
    }
    if (!isAuthorizedBot(request, env)) return authFailure('unauthorized', 401);
    const guildId = sanitizeSnowflake(url.searchParams.get('guildId'));
    if (!guildId) return jsonResponse({ error: 'A valid guildId is required.' }, 400);
    const key = `discordBotLevels:${guildId}`;
    const stored = await readDiscordBotRecord(env, key, IN_MEMORY_BOT_LEVELS_FALLBACK.get(key) || null);
    return jsonResponse({ guildId, updatedAt: stored?.updatedAt || null, users: stored?.users || {} });
  }
  if (path === '/discord-bot/levels' && request.method === 'POST') {
    if (!env.DISCORD_BOT_SECRET || String(env.DISCORD_BOT_SECRET).length < 16) {
      return jsonResponse({ error: 'DISCORD_BOT_SECRET is not configured on this worker.' }, 503);
    }
    if (!isAuthorizedBot(request, env)) return authFailure('unauthorized', 401);
    const rawText = await request.text();
    if (rawText.length > 4_000_000) return jsonResponse({ error: 'Level data payload too large.' }, 413);
    let payload = null;
    try { payload = JSON.parse(rawText); } catch { payload = null; }
    if (!payload || typeof payload !== 'object') return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
    const guildId = sanitizeSnowflake(payload.guildId);
    if (!guildId) return jsonResponse({ error: 'A valid guildId is required.' }, 400);
    const state = sanitizeBotLevelState(payload, guildId);
    const key = `discordBotLevels:${guildId}`;
    await writeDiscordBotRecord(env, key, state, (serialized) => IN_MEMORY_BOT_LEVELS_FALLBACK.set(key, serialized));
    return jsonResponse({ ok: true, guildId, users: Object.keys(state.users).length, updatedAt: state.updatedAt });
  }
  if (path === '/discord-bot/heartbeat' && request.method === 'POST') {
    if (!env.DISCORD_BOT_SECRET || String(env.DISCORD_BOT_SECRET).length < 16) {
      return jsonResponse({ error: 'DISCORD_BOT_SECRET is not configured on this worker.' }, 503);
    }
    if (!isAuthorizedBot(request, env)) return authFailure('unauthorized', 401);
    const rawText = await request.text();
    if (rawText.length > 180_000) return jsonResponse({ error: 'Heartbeat payload too large.' }, 413);
    let payload = null;
    try { payload = JSON.parse(rawText); } catch { payload = null; }
    if (!payload || typeof payload !== 'object') return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
    const state = sanitizeBotStatePayload(payload);
    await writeDiscordBotRecord(env, 'discordBotState', state, (s) => { IN_MEMORY_BOT_STATE_FALLBACK = s; });
    const storedConfig = await readDiscordBotRecord(env, 'discordBotConfig', IN_MEMORY_BOT_CONFIG_FALLBACK);
    return jsonResponse({
      ok: true,
      lastHeartbeatAt: state.lastHeartbeatAt,
      configUpdatedAt: storedConfig?.updatedAt || null,
    });
  }
  if (path === '/discord-bot/logs' && request.method === 'POST') {
    if (!env.DISCORD_BOT_SECRET || String(env.DISCORD_BOT_SECRET).length < 16) {
      return jsonResponse({ error: 'DISCORD_BOT_SECRET is not configured on this worker.' }, 503);
    }
    if (!isAuthorizedBot(request, env)) return authFailure('unauthorized', 401);
    const rawText = await request.text();
    if (rawText.length > 180_000) return jsonResponse({ error: 'Log payload too large.' }, 413);
    let payload = null;
    try { payload = JSON.parse(rawText); } catch { payload = null; }
    const incoming = Array.isArray(payload?.entries) ? payload.entries : (payload ? [payload] : []);
    if (!incoming.length) return jsonResponse({ error: 'No log entries supplied.' }, 400);
    const existing = await readDiscordBotRecord(env, 'discordBotLogs', IN_MEMORY_BOT_LOGS_FALLBACK);
    const list = Array.isArray(existing) ? existing : [];
    const sanitized = incoming.slice(0, 40).map(sanitizeBotLogEntry);
    const next = [...sanitized, ...list].slice(0, 200);
    await writeDiscordBotRecord(env, 'discordBotLogs', next, (s) => { IN_MEMORY_BOT_LOGS_FALLBACK = s; });
    return jsonResponse({ ok: true, count: next.length });
  }
  if (path === '/discord-bot/logs' && request.method === 'DELETE') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    await writeDiscordBotRecord(env, 'discordBotLogs', [], (s) => { IN_MEMORY_BOT_LOGS_FALLBACK = s; });
    await auditAuth('discordBot.logsCleared', admin.email, 'discordBotLogs');
    return jsonResponse({ ok: true });
  }

  if (path === '/admin/invite' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    const email = normalizeTeamEmail(payload?.email);
    if (!Object.prototype.hasOwnProperty.call(TEAM_ROLES, email)) {
      return jsonResponse({ error: 'That email is not on the team roster.', code: 'not_on_roster' }, 400);
    }
    // Editors cannot mint owner/admin invites; an admin may not elevate anyone.
    if (admin.role !== 'owner' && TEAM_ROLES[email] !== 'editor') {
      return jsonResponse({ error: 'Only the owner can invite owners or admins.', code: 'forbidden' }, 403);
    }
    const rl = rateLimited(`invite:${clientIp(request)}`, 12, 10 * 60 * 1000);
    if (rl) return tooManyResponse(rl);
    const ttlMinutes = Math.min(Math.max(Number(payload?.ttlMinutes) || 60, 5), 60 * 24 * 7);
    const expiresAt = Date.now() + ttlMinutes * 60000;
    const token = strongPasscode(32);
    const tokenHash = await sha256Hex(token);
    const invites = await readInvites();
    // Expire stale invites on every mint so the record cannot grow unbounded.
    for (const [hash, invite] of Object.entries(invites)) {
      if (!invite || invite.expiresAt <= Date.now()) delete invites[hash];
    }
    invites[tokenHash] = { email, role: TEAM_ROLES[email], expiresAt, issuedBy: admin.email, createdAt: Date.now() };
    await writeInvites(invites);
    await auditAuth('invite.created', admin.email, email, `expires in ${ttlMinutes} min`);
    return jsonResponse({
      email, role: TEAM_ROLES[email], token, expiresAt,
      claimPath: `/invite?token=${encodeURIComponent(token)}`,
      note: 'Share this link once. The passcode is generated when it is opened.',
    });
  }

  if (path === '/admin/claim' && request.method === 'POST') {
    const rl = rateLimited(`claim:${clientIp(request)}`, 10, 10 * 60 * 1000);
    if (rl) return tooManyResponse(rl);
    const payload = await request.json().catch(() => null);
    const token = String(payload?.token || '').trim();
    if (token.length < 20) return authFailure('invalid_passcode', 400);
    const tokenHash = await sha256Hex(token);
    const invites = await readInvites();
    const invite = invites[tokenHash];
    if (!invite || invite.expiresAt <= Date.now()) {
      delete invites[tokenHash];
      await writeInvites(invites);
      return jsonResponse({ error: 'This invite link has expired or was already used. Ask an owner for a new one.', code: 'invite_expired' }, 410);
    }
    const email = normalizeTeamEmail(invite.email);
    if (!Object.prototype.hasOwnProperty.call(TEAM_ROLES, email)) {
      delete invites[tokenHash];
      await writeInvites(invites);
      return authFailure('not_on_roster', 403);
    }
    const passcode = strongPasscode(24);
    const passwords = await getPasswordsMap(true);
    const replacing = Boolean(passwords[email]);
    passwords[email] = passcode;
    await writePasswordsMap(passwords);
    delete invites[tokenHash];
    await writeInvites(invites);
    await auditAuth(replacing ? 'passcode.reset_by_invite' : 'account.provisioned', invite.issuedBy || 'system', email);
    // Returned ONCE. The client must show it immediately and never log it.
    return jsonResponse({
      email, role: TEAM_ROLES[email], passcode,
      message: 'Save this passcode now — it will not be shown again.',
    });
  }

  if (path === '/admin/reset-passcode' && request.method === 'POST') {
    const admin = await requireAdminRole(['owner', 'admin']);
    if (!admin) return denyAdmin('forbidden', 403);
    const payload = await request.json().catch(() => null);
    const email = normalizeTeamEmail(payload?.email);
    if (!Object.prototype.hasOwnProperty.call(TEAM_ROLES, email)) {
      return jsonResponse({ error: 'That email is not on the team roster.', code: 'not_on_roster' }, 400);
    }
    if (admin.role !== 'owner' && TEAM_ROLES[email] !== 'editor' && email !== admin.email) {
      return jsonResponse({ error: 'Only the owner may reset another admin.', code: 'forbidden' }, 403);
    }
    const rl = rateLimited(`reset:${clientIp(request)}`, 12, 10 * 60 * 1000);
    if (rl) return tooManyResponse(rl);
    const passcode = strongPasscode(24);
    const passwords = await getPasswordsMap(true);
    passwords[email] = passcode;
    await writePasswordsMap(passwords);
    // Rotation also revokes every HMAC session bound to the old passcode.
    await auditAuth('passcode.reset', admin.email, email);
    return jsonResponse({
      email, passcode,
      message: 'Old passcode and every active session were revoked. Share this new passcode once, privately.',
    });
  }

  // First-deploy escape hatch: only when NO roster account is provisioned and
  // the operator supplied APEX_BOOTSTRAP_SECRET as a Worker secret. Without
  // both conditions this endpoint is a no-op, so it cannot be abused.
  if (path === '/admin/bootstrap' && request.method === 'POST') {
    const secret = env.APEX_BOOTSTRAP_SECRET;
    if (!secret) return jsonResponse({ error: 'Bootstrap is not configured.', code: 'bootstrap_disabled' }, 404);
    const rl = rateLimited(`bootstrap:${clientIp(request)}`, 5, 10 * 60 * 1000);
    if (rl) return tooManyResponse(rl);
    const payload = await request.json().catch(() => null);
    if (String(payload?.secret || '') !== secret) return authFailure('invalid_passcode', 401);
    const passwords = await getPasswordsMap();
    const owner = Object.keys(TEAM_ROLES).find((email) => TEAM_ROLES[email] === 'owner');
    if (Object.keys(passwords).some((email) => TEAM_ROLES[email])) {
      return jsonResponse({ error: 'Accounts already exist. Use an invite or reset instead.', code: 'already_bootstrapped' }, 409);
    }
    const passcode = strongPasscode(24);
    passwords[owner] = passcode;
    await writePasswordsMap(passwords);
    await auditAuth('account.bootstrap', 'system', owner);
    return jsonResponse({ email: owner, passcode, message: 'Save this passcode now — it will not be shown again.' });
  }

  // A supplied admin header must pass the same checks for every endpoint;
  // this also applies the in-isolate login lockout to write endpoints. This is
  // defense in depth, not a substitute for Access/MFA or distributed rate limits.
  const hasAdminHeaders = Boolean(authHeaders.get('x-admin-email') || authHeaders.get('x-admin-passcode') || sessionToken);
  if (hasAdminHeaders && path !== '/session' && !await authenticatedAdmin()) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  // 1. GET /bug-reports - Team only; existing records may contain PII.
  if (path === '/bug-reports' && request.method === 'GET') {
    if (!await authenticatedAdmin()) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    let data = null;
    try {
      if (env.APEX_OVERRIDES) {
        data = await env.APEX_OVERRIDES.get('bugReports');
      } else {
        data = IN_MEMORY_BUG_REPORTS;
      }
    } catch (e) {
      console.error('Failed to read bug reports from KV:', e);
    }
    if (!data) data = '[]';
    return new Response(data, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

function sanitizeBugExplanation(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email removed]')
    .replace(/@[A-Za-z0-9_.-]{2,32}/g, '[handle removed]')
    .replace(/\b[A-Za-z0-9_.-]{2,24}#\d{4}\b/g, '[tag removed]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[number removed]')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > 420) text = text.slice(0, 420).trim();
  return text;
}

  // 2. POST /bug-reports - Submit a bug report into D1/KV
  if (path === '/bug-reports' && request.method === 'POST') {
    // Rate limit: 5 reports per IP per hour — stops spam floods cold.
    const rl = rateLimited(`bug-report:${clientIp(request)}`, 5, 60 * 60 * 1000);
    if (rl) return tooManyResponse(rl);

    const payloadText = await request.text();
    if (payloadText.length > 4096) return new Response(JSON.stringify({ error: 'Report payload too large.' }), { status: 413, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    let newReport = null;
    try {
      newReport = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload format' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // The public form accepts structured selections + an auto-redacted bug
    // explanation. Never persist raw legacy description, URLs, browser
    // strings, or contact information.
    const categories = ['Wrong Data', 'Broken Link', 'UI/Display Issue', 'Missing Information', 'Performance', 'Crash/Error', 'Other'];
    const areas = ['Home', 'Wiki', 'Values', 'Trade Calculator', 'Compare', 'Theme Studio', 'Minigames', 'Other'];
    const severities = ['Low', 'Normal', 'High', 'Blocking'];
    const frequencies = ['Once', 'Sometimes', 'Every time'];
    const devices = ['Desktop', 'Tablet', 'Mobile'];
    if (newReport?.type !== 'structured-v1' || !categories.includes(newReport.category) || !areas.includes(newReport.area)) {
      return new Response(JSON.stringify({ error: 'Please update the site and choose an issue type and site area.' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    const { category, area } = newReport;
    const severity = severities.includes(newReport.severity) ? newReport.severity : 'Normal';
    const frequency = frequencies.includes(newReport.frequency) ? newReport.frequency : 'Sometimes';
    const device = devices.includes(newReport.device) ? newReport.device : null;
    const rawDetail = String(newReport.detail || '').trim();
    const detailPreset = /^[A-Za-z0-9 _/|.:()-]{1,64}$/.test(rawDetail) ? rawDetail : null;
    const explanation = sanitizeBugExplanation(newReport.explanation || '');
    const summaryParts = [
      `Issue: ${category}`,
      `area: ${area}`,
      `severity: ${severity}`,
      `frequency: ${frequency}`,
      device ? `device: ${device}` : null,
      detailPreset ? `scope: ${detailPreset}` : null,
    ].filter(Boolean);
    const combinedDescription = explanation
      ? `${summaryParts.join('; ')}. Details: ${explanation}`
      : `${summaryParts.join('; ')}.`;
    newReport = {
      title: `${category} | ${area}${detailPreset ? ` (${detailPreset})` : ''}`,
      category,
      area,
      severity,
      frequency,
      device,
      detail: detailPreset,
      explanation: explanation || null,
      description: combinedDescription,
      page_url: '',
      contact: null,
      browser: null,
    };

    let reports = [];
    try {
      let raw = null;
      if (env.APEX_OVERRIDES) {
        raw = await env.APEX_OVERRIDES.get('bugReports');
      } else {
        raw = IN_MEMORY_BUG_REPORTS;
      }
      if (raw) reports = JSON.parse(raw);
    } catch {}

    // DEDUPE: an identical OPEN report (same normalized title + explanation prefix)
    // folds into the existing row and bumps its count instead of spamming.
    const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const dupKey = `${norm(newReport.title)}|${norm((newReport.explanation || '').slice(0, 64))}`;
    const dup = reports.find((r) => !r.resolved && (r.dup_key || `${norm(r.title)}|${norm((r.explanation || '').slice(0, 64))}`) === dupKey);
    if (dup) {
      dup.count = (dup.count || 1) + 1;
      dup.last_duplicate_at = new Date().toISOString();
      try {
        const serialized = JSON.stringify(reports);
        if (env.APEX_OVERRIDES) {
          await env.APEX_OVERRIDES.put('bugReports', serialized);
        } else {
          IN_MEMORY_BUG_REPORTS = serialized;
        }
      } catch (e) {
        return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (dup.count === 3 || dup.count === 5 || dup.count % 10 === 0) {
        await dispatchDiscordWebhook(env, 'bugReports', buildBugReportDiscordEmbed(dup, { merged: true }), ctx);
      }
      return new Response(JSON.stringify({ success: true, merged: true, message: 'Thanks! We already had this one — your report was counted.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const reportId = Date.now() + Math.floor(Math.random() * 1000);
    const reportRow = {
      id: reportId,
      title: newReport.title || 'Untitled Report',
      category: newReport.category || 'Other',
      area: newReport.area || 'Other',
      severity: newReport.severity || 'Normal',
      frequency: newReport.frequency || 'Sometimes',
      device: newReport.device || null,
      detail: newReport.detail || null,
      explanation: newReport.explanation || null,
      description: newReport.description || '',
      page_url: newReport.page_url || '',
      contact: newReport.contact || null,
      browser: newReport.browser || null,
      count: 1,
      dup_key: dupKey,
      resolved: false,
      created_at: new Date().toISOString()
    };

    reports.push(reportRow);

    // Storage cap: keep at most 500 rows — oldest resolved ones go first.
    if (reports.length > 500) {
      const resolvedOld = reports.filter((r) => r.resolved)
        .sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
      let overflow = reports.length - 500;
      for (const r of resolvedOld) {
        if (overflow <= 0) break;
        reports = reports.filter((x) => x.id !== r.id);
        overflow -= 1;
      }
      if (reports.length > 500) reports = reports.slice(-500);
    }

    try {
      const serialized = JSON.stringify(reports);
      if (env.APEX_OVERRIDES) {
        await env.APEX_OVERRIDES.put('bugReports', serialized);
      } else {
        IN_MEMORY_BUG_REPORTS = serialized;
      }
    } catch (e) {
      return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await dispatchDiscordWebhook(env, 'bugReports', buildBugReportDiscordEmbed(reportRow), ctx);

    return new Response(JSON.stringify({ success: true, message: 'Bug report submitted successfully!' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 3. POST /bug-reports/resolve - Mark bug report resolved in KV (Admin-only)
  if (path === '/bug-reports/resolve' && request.method === 'POST') {
    let passcode = null;
    let emailHeader = null;
    authHeaders.forEach((val, key) => {
      const k = key.toLowerCase();
      if (k === 'x-admin-passcode') passcode = val;
      if (k === 'x-admin-email') emailHeader = val;
    });

    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();

    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Email not found on the APEX team roster.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const expectedPass = passwordsMap[cleanEmail];
    if (!passcode || passcode !== expectedPass) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payloadText = await request.text();
    let payload = null;
    try {
      payload = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const reportId = Number(payload.id);
    let reports = [];
    try {
      let raw = null;
      if (env.APEX_OVERRIDES) {
        raw = await env.APEX_OVERRIDES.get('bugReports');
      } else {
        raw = IN_MEMORY_BUG_REPORTS;
      }
      if (raw) reports = JSON.parse(raw);
    } catch {}

    reports = reports.map(r => r.id === reportId ? { ...r, resolved: true } : r);

    try {
      const serialized = JSON.stringify(reports);
      if (env.APEX_OVERRIDES) {
        await env.APEX_OVERRIDES.put('bugReports', serialized);
      } else {
        IN_MEMORY_BUG_REPORTS = serialized;
      }
    } catch (e) {
      return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, message: 'Resolved successfully!' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 4. POST /bug-reports/delete - Delete a bug report from KV (Admin-only)
  if (path === '/bug-reports/delete' && request.method === 'POST') {
    let passcode = null;
    let emailHeader = null;
    authHeaders.forEach((val, key) => {
      const k = key.toLowerCase();
      if (k === 'x-admin-passcode') passcode = val;
      if (k === 'x-admin-email') emailHeader = val;
    });

    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();

    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Email not found on the APEX team roster.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const expectedPass = passwordsMap[cleanEmail];
    if (!passcode || passcode !== expectedPass) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payloadText = await request.text();
    let payload = null;
    try {
      payload = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const reportId = Number(payload.id);
    let reports = [];
    try {
      let raw = null;
      if (env.APEX_OVERRIDES) {
        raw = await env.APEX_OVERRIDES.get('bugReports');
      } else {
        raw = IN_MEMORY_BUG_REPORTS;
      }
      if (raw) reports = JSON.parse(raw);
    } catch {}

    reports = reports.filter(r => r.id !== reportId);

    try {
      const serialized = JSON.stringify(reports);
      if (env.APEX_OVERRIDES) {
        await env.APEX_OVERRIDES.put('bugReports', serialized);
      } else {
        IN_MEMORY_BUG_REPORTS = serialized;
      }
    } catch (e) {
      return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, message: 'Deleted successfully!' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // UNDO A BAD PUBLISH — every write already stores backup:previous. This
  // makes an accidental unit deletion recoverable instead of permanent.
  if (path === '/overrides/restore-backup' && request.method === 'POST') {
    if (!await authenticatedAdmin()) return jsonResponse({ error: 'Unauthorized' }, 401);
    const backup = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('backup:previous').catch(() => null) : null;
    if (!backup) return jsonResponse({ error: 'No previous publish is available yet.' }, 404);
    let parsed;
    try { parsed = JSON.parse(backup); } catch { return jsonResponse({ error: 'Backup is unreadable.' }, 500); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return jsonResponse({ error: 'Backup is unreadable.' }, 500);
    const writeError = await writeOverridesBundle(env, parsed);
    if (writeError) return writeError;
    await purgeOverridesCache(request, ctx);
    return jsonResponse({ ok: true, v: (parsed.__v || 0) + 1, restoredAt: parsed.timestamp || null });
  }

  // INSTANT LIVE UPDATES: long-poll for the next published version. One
  // request per ~20s per tab (4,320/day), instead of a 60s blind poll. The
  // response is tiny and never cached. No auth needed (public version only).
  if (path === '/overrides/wait' && request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    const since = Math.max(0, Number(params.get('since')) || 0);
    const sinceA = Math.max(0, Number(params.get('sinceA')) || 0);
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const reply = (v, a, changed, changedA, at) => new Response(
      JSON.stringify({ v, a, changed, changedA, at: at || null }),
      { status: 200, headers },
    );
    let seed = null;
    try { seed = env.APEX_OVERRIDES ? JSON.parse((await env.APEX_OVERRIDES.get('bundleMeta')) || 'null') : null; }
    catch { /* no metadata yet */ }
    let best = Math.max(Number(seed?.v) || 0, Number(MODULE_LIVE_VERSION?.v) || 0);
    let bestA = Math.max(Number(seed?.announceV) || 0, Number(MODULE_LIVE_VERSION?.a) || 0);
    if (!MODULE_LIVE_VERSION.v && best) MODULE_LIVE_VERSION = { v: best, a: bestA, at: Date.now() };
    const marker = await readLiveVersionMarker();
    best = Math.max(best, Number(marker?.v) || 0);
    bestA = Math.max(bestA, Number(marker?.a) || 0);
    if (best > since || bestA > sinceA) {
      return reply(best, bestA, best > since, bestA > sinceA, marker?.at || seed?.at);
    }
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const current = await readLiveVersionMarker();
      const version = Math.max(Number(current?.v) || 0, Number(MODULE_LIVE_VERSION?.v) || 0);
      const announce = Math.max(Number(current?.a) || 0, Number(MODULE_LIVE_VERSION?.a) || 0);
      if (version > since || announce > sinceA) {
        return reply(version, announce, version > since, announce > sinceA, current?.at || MODULE_LIVE_VERSION.at);
      }
    }
    return reply(since, sinceA, false, false, null);
  }

  // ---- UNIT ARTWORK, STORED OUTSIDE THE BUNDLE -----------------------------
  // Images used to be inlined as base64 inside the overrides bundle, which made
  // the shared database ~7.7 MB (6.2 MB of it artwork). Every visitor then had
  // to re-download all of it after any edit, every image save rewrote the whole
  // record, and a browser that cached the data URLs in localStorage filled up
  // and silently lost the draft — which is why changing a unit image looked
  // like it "only saved locally".
  // One KV key per image: 1 write per image, a short URL in the row, and the
  // browser caches the bytes like any other picture.
  const imageSeg = path.split('/').filter(Boolean);
  if (imageSeg[0] === 'image' && imageSeg.length === 2) {
    const imageSlug = decodeURIComponent(imageSeg[1]);
    const imageKey = `unitImage:${imageSlug}`;
    if (request.method === 'GET' || request.method === 'HEAD') {
      let stored = null;
      try {
        stored = env.APEX_OVERRIDES
          ? await env.APEX_OVERRIDES.get(imageKey)
          : (IN_MEMORY_UNIT_IMAGES_FALLBACK.get(imageKey) || null);
      } catch { /* treat as missing */ }
      if (!stored) stored = await findInlineImageFallback(env, imageSlug);
      if (!stored) {
        return new Response(JSON.stringify({ error: 'No image stored for this unit.' }), {
          status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsFor(request) },
        });
      }
      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/is.exec(stored);
      if (!match) {
        // An http(s) URL was stored: redirect the <img> straight at it.
        return new Response(null, { status: 302, headers: { Location: stored, 'Cache-Control': 'no-store', ...corsFor(request) } });
      }
      const [, mime, rawBase64] = match;
      let bytes;
      try {
        const cleanBase64 = rawBase64.replace(/\s+/g, '');
        bytes = Uint8Array.from(atob(cleanBase64), (c) => c.charCodeAt(0));
      } catch {
        return new Response(JSON.stringify({ error: 'Stored image payload is corrupt.' }), {
          status: 422, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsFor(request) },
        });
      }
      const etag = `W/"img-${imageSlug}-${bytes.length}-${rawBase64.length}"`;
      if (request.headers.get('If-None-Match') === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'public, max-age=60', ...corsFor(request) } });
      }
      return new Response(request.method === 'HEAD' ? null : bytes, {
        status: 200,
        headers: {
          'Content-Type': mime,
          ETag: etag,
          // 60s: an edited image shows up for a visitor within a minute even if
          // their tab never re-reads the row; the admin panel busts it with ?v=.
          'Cache-Control': 'public, max-age=60',
          'X-Content-Type-Options': 'nosniff',
          ...corsFor(request),
        },
      });
    }
    if (request.method === 'PUT' || request.method === 'POST') {
      let emailHeader = null;
      authHeaders.forEach((val, key) => { if (key.toLowerCase() === 'x-admin-email') emailHeader = val; });
      if (!await authenticatedAdmin()) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      const payload = await request.json().catch(() => null);
      const image = typeof payload?.image === 'string' ? payload.image : null;
      if (!image || !/^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(image)) {
        return new Response(JSON.stringify({ error: 'Send { image: "data:image/...;base64,..." }.' }), {
          status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      // ~4 MB of base64 is already a huge 512px render; anything bigger is a
      // mistake and would only slow the site down.
      if (image.length > 4 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'Image is too large (max ~3 MB after compression).' }), {
          status: 413, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      WRITES_IN_REQUEST = 0;
      try {
        if (env.APEX_OVERRIDES) {
          await env.APEX_OVERRIDES.put(imageKey, image);
          countWrite();
        } else {
          IN_MEMORY_UNIT_IMAGES_FALLBACK.set(imageKey, image);
        }
      } catch (e) {
        return kvWriteFailure(e);
      }
      return new Response(JSON.stringify({
        success: true,
        slug: imageSlug,
        bytes: image.length,
        // Short URL for the row: safe in KV, tiny in the bundle, cache-busted
        // per upload so an <img> never keeps serving the previous render.
        url: `/image/${encodeURIComponent(imageSlug)}?v=${Date.now()}`,
        writes: WRITES_IN_REQUEST,
        by: publicName(String(emailHeader || '').trim().toLowerCase()),
      }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
  }

  // 5. GET /overrides - Read the live staticOverrides JSON database
  if (path === '/overrides' && request.method === 'GET') {
    // Edge cache: the 60s live-update poll from every visitor otherwise burns
    // one full-bundle KV read per poll (free tier: 100k reads/day). With the
    // cache, KV is read at most ~once a minute per edge location. Authenticated
    // admin requests skip the cache so editors always see fresh data.
    const isAdminFetch = Boolean(await authenticatedAdmin());
    const bypassEdgeCache = url.searchParams.has('_') || url.searchParams.has('cacheBust') || url.searchParams.has('fresh');
    const cache = globalThis.caches?.default;
    // One canonical key for read, write AND purge. A mismatched purge was
    // letting public visitors keep a stale bundle after an editor published.
    const cacheKey = overridesCacheKey(request);
    let cached = null;
    if (!isAdminFetch && !bypassEdgeCache) {
      try { cached = await cache?.match(cacheKey); } catch { /* cache miss is fine */ }
      if (cached) {
        const hitEtag = cached.headers.get('ETag');
        if (hitEtag && request.headers.get('If-None-Match') === hitEtag) {
          return new Response(null, {
            status: 304,
            headers: { 'ETag': hitEtag, 'Cache-Control': 'public, max-age=30, stale-while-revalidate=30', 'Vary': 'Origin' },
          });
        }
        // Responses written by this worker are already redacted (marker).
        // Legacy entries are sanitized once, then re-cached below.
        if (cached.headers.get('X-Apex-Sanitized') === '1') return cached;
        try { return new Response(JSON.stringify(publicData(await cached.json())), { status: cached.status, headers: cached.headers }); } catch { /* read fresh */ }
      }
    }

    let data = null;
    let kvFailed = false;
    try {
      if (env.APEX_OVERRIDES) {
        data = await env.APEX_OVERRIDES.get('staticOverrides');
      } else {
        data = IN_MEMORY_DB_FALLBACK;
      }
    } catch (e) {
      // KV read failed (daily quota / transient). NEVER fall through to the
      // GitHub bootstrap below — that would overwrite the live database with
      // the static baseline and wipe every editor's overrides.
      console.error('KV read failed (NOT bootstrapping — live data must survive):', e);
      kvFailed = true;
    }

    if (kvFailed) {
      return new Response(JSON.stringify({ error: 'KV temporarily unavailable — try again shortly.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    // Fallback: ONLY when KV is genuinely empty (fresh deployment), fetch the
    // latest baked database from the GitHub Pages live site.
    if (!data) {
      try {
        const fbResponse = await fetch('https://apexballvalueswiki.github.io/overrides/staticOverrides.json');
        if (fbResponse.ok) {
          data = await fbResponse.text();
          // Automatically bootstrap/cache it into KV so we don't have to fetch GitHub again!
          if (env.APEX_OVERRIDES) {
            await env.APEX_OVERRIDES.put('staticOverrides', data);
          } else {
            IN_MEMORY_DB_FALLBACK = data;
          }
        }
      } catch (err) {
        console.error('Failed to fetch static bootstrap from GitHub:', err);
      }
    }

    // Default fallback structure if KV database and GitHub fetch both failed
    if (!data) {
      data = JSON.stringify({
        timestamp: new Date().toISOString(),
        valueOverrides: {},
        wikiOverrides: {},
        mapOverrides: {},
        crateOverrides: {}
      });
    }

    // Admins receive the complete bundle; public requests never expose staff
    // identifiers. Fail closed if a malformed bundle cannot be redacted.
    let etag = 'W/"0"';
    let version = 0;
    try {
      // Reading __v from the raw string avoids a 7.5 MB JSON.parse on the
      // overwhelming majority of requests: after one build, every poll for
      // the same version is served from PUBLIC_BODY_CACHE or a browser 304.
      const found = typeof data === 'string' ? data.match(/"__v"\s*:\s*(\d+)/) : null;
      version = found ? Number(found[1]) : ((JSON.parse(data).__v || 0));
      etag = `W/"${version}"`;
      const hit = isAdminFetch ? null : PUBLIC_BODY_CACHE.get(version);
      if (hit) {
        data = hit;
      } else {
        const bundle = JSON.parse(data);
        if (typeof bundle.__v !== 'number') bundle.__v = version;
        data = JSON.stringify(isAdminFetch ? bundle : publicData(bundle));
        if (!isAdminFetch) {
          PUBLIC_BODY_CACHE.set(version, data);
          if (PUBLIC_BODY_CACHE.size > 3) PUBLIC_BODY_CACHE.delete(PUBLIC_BODY_CACHE.keys().next().value);
        }
      }
    } catch {
      return new Response(JSON.stringify({ error: 'Database data is temporarily unavailable.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    if (!isAdminFetch && request.headers.get('If-None-Match') === etag) {
      return new Response(null, {
        status: 304,
        headers: { 'ETag': etag, 'Cache-Control': 'public, max-age=30, stale-while-revalidate=30', 'Vary': 'Origin' },
      });
    }

    const response = new Response(data, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'ETag': etag,
        'Vary': 'Origin',
        ...(isAdminFetch
          ? { 'Cache-Control': 'no-store' }
          : { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=30', 'X-Apex-Sanitized': '1' }),
      },
    });
    // Previously the worker only READ the edge cache and never filled it, so
    // every cold request still hit KV. Populate it out-of-band on the public
    // path; admin responses are never cached.
    if (!isAdminFetch && !request.headers.get('If-None-Match') && ctx?.waitUntil) {
      try {
        const cache = globalThis.caches?.default;
        if (cache) ctx.waitUntil(cache.put(overridesCacheKey(request), response.clone()).catch(() => {}));
      } catch { /* cache API unavailable in some runtimes */ }
    }
    return response;
  }

  // 6. POST /overrides - Write the live staticOverrides JSON database
  if (path === '/overrides' && request.method === 'POST') {
    // Validate headers (support case-insensitive headers by scanning all keys)
    let passcode = null;
    let emailHeader = null;
    authHeaders.forEach((val, key) => {
      const k = key.toLowerCase();
      if (k === 'x-admin-passcode') passcode = val;
      if (k === 'x-admin-email') emailHeader = val;
    });

    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();

    // HARD REJECT unknown editors
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Email not found on the APEX team roster.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const expectedPass = passwordsMap[cleanEmail];

    if (!passcode || passcode !== expectedPass) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payloadText = await request.text();
    let payload = null;
    try {
      payload = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload format' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return new Response(JSON.stringify({ error: 'Expected a database bundle.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    // Require a current version for ordinary full-bundle publishes. Old or
    // offline clients must not overwrite the shared database with a partial
    // fallback; intentional force-restores remain an explicit admin action.
    const current = await readOverridesBundle(env);
    if (!payload.__forceRestore && typeof payload.__baseVersion !== 'number') {
      return new Response(JSON.stringify({ error: 'A current database version is required. Refresh and retry.', currentVersion: current.__v }), { status: 409, headers: { 'Content-Type': 'application/json' } });
    }
    if (!payload.__forceRestore && payload.__baseVersion !== current.__v) {
      return new Response(JSON.stringify({
        error: 'Out of date: the database changed while you were editing. Refetched and re-merged — please save again.',
        currentVersion: current.__v,
      }), { status: 409, headers: { 'Content-Type': 'application/json' } });
    }

    const nextBundle = payload.__forceRestore ? { ...payload } : { ...current, ...payload };
    // Older clients may have built their bundle from a public, redacted read.
    // Preserve private per-row metadata they did not send rather than silently
    // erasing it. An explicitly provided value (including null) still wins.
    if (!payload.__forceRestore) {
      for (const sectionKey of Object.values(BUNDLE_SECTIONS)) {
        const incoming = nextBundle[sectionKey];
        const previous = current[sectionKey];
        if (!incoming || !previous || typeof incoming !== 'object' || typeof previous !== 'object') continue;
        for (const [slug, row] of Object.entries(incoming)) {
          const old = previous[slug];
          if (!row || typeof row !== 'object' || Array.isArray(row) || !old || typeof old !== 'object') continue;
          for (const key of PRIVATE_PUBLIC_KEYS) {
            if (!(key in row) && Object.prototype.hasOwnProperty.call(old, key)) row[key] = old[key];
          }
        }
      }
    }
    // The version must remain monotonic even when restoring an older backup.
    nextBundle.__v = current.__v;
    delete nextBundle.__baseVersion;
    delete nextBundle.__forceRestore;

    const writeError = await writeOverridesBundle(env, nextBundle, { backup: 'always' });
    if (writeError) return writeError;
    await purgeOverridesCache(request, ctx);

    const actorName = publicName(cleanEmail);
    const { valueRecords, wikiRecords } = diffBundleForWebhooks(current, nextBundle);
    if (valueRecords.length) {
      const valuePayload = buildValuesDiscordPayload(valueRecords, actorName);
      if (valuePayload) await dispatchDiscordWebhook(env, 'values', valuePayload, ctx);
    }
    if (wikiRecords.length) {
      const wikiPayload = buildWikiDiscordPayload(wikiRecords, actorName);
      if (wikiPayload) await dispatchDiscordWebhook(env, 'wiki', wikiPayload, ctx);
    }

    const auditStored = await appendChangeLog(env, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      by: cleanEmail,
      section: 'bundle',
      kind: 'bundle',
      detail: payload.__forceRestore ? 'Full database restore' : 'Full database publish',
    });

    return new Response(JSON.stringify({ success: true, version: nextBundle.__v, audit: { changeLog: auditStored }, message: auditStored ? 'Saved to the database.' : 'Saved to the database, but the change log could not be recorded.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 7. POST /change-password - Update an individual editor's secure password in KV
  if (path === '/change-password' && request.method === 'POST') {
    const payloadText = await request.text();
    let payload = null;
    try {
      payload = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload format' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { email: rawEmail, currentPassword, newPassword } = payload;
    if (!rawEmail || !currentPassword || !newPassword) {
      return new Response(JSON.stringify({ error: 'Missing email, currentPassword or newPassword' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = rawEmail.trim().toLowerCase();
    const cleanNewPassword = String(newPassword).trim();

    // The public legacy default cannot authenticate a reset. The operator must
    // provision a unique replacement out-of-band before access is restored.
    if (currentPassword === 'apex2026') {
      return new Response(JSON.stringify({ error: 'Legacy default disabled. Ask the operator to reset this account securely.' }), { status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    if (cleanNewPassword.length < 12 || cleanNewPassword.length > 200 || WEAK_PASSCODES.has(cleanNewPassword)) {
      return new Response(JSON.stringify({ error: 'Choose a unique passcode of 12 to 200 characters. A generated reset passcode is stronger.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const cpIp = clientIp(request);
    if (loginBlocked(cpIp)) {
      return new Response(JSON.stringify({ error: 'Too many failed attempts. Try again in a few minutes.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
    }

    const passwordsMap = await getPasswordsMap(true);

    if (!Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Email not found on the APEX team roster.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const livePass = passwordsMap[cleanEmail];

    if (currentPassword !== livePass) {
      recordLoginFail(cpIp);
      return new Response(JSON.stringify({ error: 'Incorrect current password' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    passwordsMap[cleanEmail] = cleanNewPassword;

    try {
      await writePasswordsMap(passwordsMap);
      await auditAuth('passcode.changed', cleanEmail, cleanEmail);
    } catch (e) {
      return new Response(JSON.stringify({ error: `KV Password Write Failed: ${e.message}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, message: 'Password updated successfully!' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 8. POST /login - Verify individual editor credentials
  if (path === '/login' && request.method === 'POST') {
    // Rate limit: 30 attempts per IP per hour (on top of the fail-lockout).
    const loginRl = rateLimited(`login:${clientIp(request)}`, 30, 60 * 60 * 1000);
    if (loginRl) return tooManyResponse(loginRl);

    const ip = clientIp(request);
    if (loginBlocked(ip)) {
      return new Response(JSON.stringify({ error: 'Too many failed attempts. Try again in a few minutes.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
    }
    const payloadText = await request.text();
    let payload = null;
    try {
      payload = JSON.parse(payloadText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload format' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { email: rawEmail, password } = payload;
    if (!rawEmail || !password) {
      return new Response(JSON.stringify({ error: 'Missing email or password' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = normalizeTeamEmail(rawEmail);
    const passwordsMap = await getPasswordsMap(true);

    if (!Object.prototype.hasOwnProperty.call(TEAM_ROLES, cleanEmail)) {
      recordLoginFail(ip);
      return authFailure('not_on_roster', 404);
    }
    if (!passwordsMap[cleanEmail]) {
      return authFailure('account_not_provisioned', 404);
    }
    if (WEAK_PASSCODES.has(password)) {
      recordLoginFail(ip);
      return authFailure('legacy_default', 403);
    }
    if (password !== passwordsMap[cleanEmail]) {
      recordLoginFail(ip);
      return authFailure('invalid_passcode');
    }

    LOGIN_ATTEMPTS.delete(ip);
    return new Response(JSON.stringify({
      success: true,
      email: cleanEmail,
      role: TEAM_ROLES[cleanEmail],
      name: publicName(cleanEmail),
      message: 'Authenticated successfully!',
      mustChangePassword: false,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // ANNOUNCEMENTS — a LIST of active announcements (multiple can be live at
  // once, each with its own type and expiry; max 5). Stored in KV as a JSON
  // array under 'announcements'; a legacy single-object value is migrated
  // automatically. Expired entries are dropped on every read/write.
  async function readAnnouncements(env) {
    let raw = null;
    try { raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('announcements') : IN_MEMORY_ANNOUNCEMENTS_FALLBACK; } catch {}
    let list = [];
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed)) list = parsed;
      else if (parsed && parsed.message) list = [parsed]; // legacy single object
    } catch {}
    const now = Date.now();
    return list.filter((a) => a && a.message && (!a.expiresAt || new Date(a.expiresAt).getTime() > now));
  }
  async function writeAnnouncements(env, list) {
    const s = JSON.stringify(list.slice(0, 5));
    if (env.APEX_OVERRIDES) { await env.APEX_OVERRIDES.put('announcements', s); countWrite(); }
    else IN_MEMORY_ANNOUNCEMENTS_FALLBACK = s;
    // Wakes every open tab through the existing long-poll (no bundle refetch).
    await bumpAnnounceVersion(env).catch(() => {});
  }

  if (path === '/announcements' && request.method === 'GET') {
    try {
      const list = await readAnnouncements(env);
      return new Response(JSON.stringify({ announcements: publicData(list) }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch (e) {
      return new Response(JSON.stringify({ announcements: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
  }

  if (path === '/announcements' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    const role = TEAM_ROLES[cleanEmail];
    if (role !== 'owner' && role !== 'admin') return new Response(JSON.stringify({ error: 'Owner or admin only' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    if (passcode !== passwordsMap[cleanEmail]) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    const payload = await request.json().catch(() => null);
    const message = String(payload?.message || '').trim();
    if (!message) return new Response(JSON.stringify({ error: 'Missing message' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    if (message.length > 200) return new Response(JSON.stringify({ error: 'Message too long (max 200 chars)' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    const list = await readAnnouncements(env);
    if (list.length >= 5) return new Response(JSON.stringify({ error: 'Announcement limit reached (5 active). Clear one first.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    const announcement = { id: Date.now(), title: String(payload?.title || '').trim().slice(0, 60), message, type: payload.type || 'info', sentAt: new Date().toISOString(), expiresAt: new Date(Date.now() + (payload.durationMinutes || 60) * 60000).toISOString(), sentBy: cleanEmail };
    list.push(announcement);
    try { await writeAnnouncements(env, list); } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    await purgeOverridesCache(request, ctx);
    await appendChangeLog(env, { id: announcement.id, at: new Date().toISOString(), by: cleanEmail, section: 'announcements', kind: 'edit', detail: `Published announcement: ${message.slice(0, 60)}` });
    return new Response(JSON.stringify({ success: true, announcements: list }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  const annSeg = path.split('/').filter(Boolean);
  if (annSeg[0] === 'announcements' && annSeg.length === 2 && request.method === 'DELETE') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    const role = TEAM_ROLES[cleanEmail];
    if (role !== 'owner' && role !== 'admin') return new Response(JSON.stringify({ error: 'Owner or admin only' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    if (passcode !== passwordsMap[cleanEmail]) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    const list = await readAnnouncements(env);
    const next = list.filter((a) => String(a.id) !== String(annSeg[1]));
    try { await writeAnnouncements(env, next); } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    await purgeOverridesCache(request, ctx);
    await appendChangeLog(env, { id: Date.now(), at: new Date().toISOString(), by: cleanEmail, section: 'announcements', kind: 'delete', detail: 'Removed an announcement' });
    return new Response(JSON.stringify({ success: true, announcements: next }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  if (path === '/announcements/clear' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    const role = TEAM_ROLES[cleanEmail];
    if (role !== 'owner' && role !== 'admin') return new Response(JSON.stringify({ error: 'Owner or admin only' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    if (passcode !== passwordsMap[cleanEmail]) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    try { if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.delete('announcements'); else IN_MEMORY_ANNOUNCEMENTS_FALLBACK = null; } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    await bumpAnnounceVersion(env).catch(() => {});
    await purgeOverridesCache(request, ctx);
    await appendChangeLog(env, { id: Date.now(), at: new Date().toISOString(), by: cleanEmail, section: 'announcements', kind: 'delete', detail: 'Cleared all announcements' });
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // MAINTENANCE MODE — owner/admin can close the site for everyone except
  // the team. GET is public; POST is owner/admin-only.
  if (path === '/maintenance' && request.method === 'GET') {
    let state = { on: false };
    try {
      const raw = env.APEX_OVERRIDES ? await env.APEX_OVERRIDES.get('maintenance') : IN_MEMORY_MAINTENANCE_FALLBACK;
      if (raw) state = JSON.parse(raw);
    } catch {}
    return new Response(JSON.stringify({ on: !!state.on, message: state.message || '', at: state.at || null }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  if (path === '/maintenance' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    const role = TEAM_ROLES[cleanEmail];
    if (role !== 'owner' && role !== 'admin') return new Response(JSON.stringify({ error: 'Owner or admin only' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    if (passcode !== passwordsMap[cleanEmail]) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    const payload = await request.json().catch(() => null);
    const state = { on: !!payload?.on, message: String(payload?.message || '').slice(0, 200), at: new Date().toISOString(), by: cleanEmail };
    try {
      const s = JSON.stringify(state);
      if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('maintenance', s);
      else IN_MEMORY_MAINTENANCE_FALLBACK = s;
    } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    await purgeOverridesCache(request, ctx);
    await appendChangeLog(env, { id: Date.now(), at: new Date().toISOString(), by: cleanEmail, section: 'maintenance', kind: state.on ? 'edit' : 'delete', detail: state.on ? `Maintenance mode ON${state.message ? `: ${state.message}` : ''}` : 'Maintenance mode OFF' });
    return new Response(JSON.stringify({ success: true, ...state }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // Public visitors see only approved art without staff metadata. Team
  // moderation tools may request the full list using verified credentials.
  if (path === '/fanart' && request.method === 'GET') {
    let data = null;
    try { if (env.APEX_OVERRIDES) data = await env.APEX_OVERRIDES.get('fanartEntries'); else data = IN_MEMORY_FANART_FALLBACK; } catch (e) { console.error('Failed to read fanart from KV:', e); }
    let entries = [];
    try { const parsed = data ? JSON.parse(data) : []; entries = Array.isArray(parsed) ? parsed : []; } catch { /* fail closed */ }
    const isAdmin = Boolean(await authenticatedAdmin());
    const visible = isAdmin ? entries : publicData(entries.filter((entry) => entry && entry.approved === true));
    return new Response(JSON.stringify(visible), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  // 11b. POST /fanart - Create or update a FanArt entry (Admin-only)
  if (path === '/fanart' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Email not found on the APEX team roster.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (!passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const payload = await request.json().catch(() => null);
    if (!payload || !payload.title || !payload.artist_name || !payload.image_url) {
      return new Response(JSON.stringify({ error: 'Missing required fields: title, artist_name, image_url' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    let entries = [];
    try {
      let raw = null;
      if (env.APEX_OVERRIDES) raw = await env.APEX_OVERRIDES.get('fanartEntries');
      else raw = IN_MEMORY_FANART_FALLBACK;
      if (raw) entries = JSON.parse(raw);
      if (!Array.isArray(entries)) entries = [];
    } catch {}
    const entryId = payload.id != null ? Number(payload.id) : Date.now() + Math.floor(Math.random() * 1000);
    const entryRow = {
      id: entryId,
      title: String(payload.title),
      artist_name: String(payload.artist_name),
      image_url: String(payload.image_url),
      description: payload.description || null,
      approved: payload.approved !== false,
      updated_by: cleanEmail,
      updated_by_name: publicName(cleanEmail),
      created_at: payload.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const existingIndex = entries.findIndex((entry) => entry && entry.id === entryId);
    if (existingIndex >= 0) entries[existingIndex] = { ...entries[existingIndex], ...entryRow };
    else entries.unshift(entryRow);
    try {
      const serialized = JSON.stringify(entries);
      if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('fanartEntries', serialized);
      else IN_MEMORY_FANART_FALLBACK = serialized;
    } catch (e) { return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    return new Response(JSON.stringify({ success: true, entry: entryRow }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // 11c. POST /fanart/delete - Delete a FanArt entry (Admin-only)
  if (path === '/fanart/delete' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Email not found on the APEX team roster.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (!passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const payload = await request.json().catch(() => null);
    const entryId = Number(payload?.id);
    if (!entryId) return new Response(JSON.stringify({ error: 'Missing entry id' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    let entries = [];
    try {
      let raw = null;
      if (env.APEX_OVERRIDES) raw = await env.APEX_OVERRIDES.get('fanartEntries');
      else raw = IN_MEMORY_FANART_FALLBACK;
      if (raw) entries = JSON.parse(raw);
      if (!Array.isArray(entries)) entries = [];
    } catch {}
    const next = entries.filter((entry) => entry && entry.id !== entryId);
    try {
      const serialized = JSON.stringify(next);
      if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('fanartEntries', serialized);
      else IN_MEMORY_FANART_FALLBACK = serialized;
    } catch (e) { return new Response(JSON.stringify({ error: `KV Write Failed: ${e.message}` }), { status: 500, headers: { 'Content-Type': 'application/json' } }); }
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // 12-pre. POST /logout-all (admin-only) - "Log out everywhere": rotates
  //      the caller's passcode to a fresh random one and returns it. The
  //      calling browser saves the new passcode; every OTHER device's saved
  //      login instantly fails auth. No session tables needed.
  if (path === '/logout-all' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail) || !passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const randomPasscode = strongPasscode(24);
    passwordsMap[cleanEmail] = randomPasscode;
    await auditAuth('passcode.rotated', cleanEmail, cleanEmail, 'logout-all');
    // BUGFIX: the old code wrote through `env.KV`, which is never bound —
    // logout-all reported success but never persisted the rotation.
    const serializedPasswords = JSON.stringify(passwordsMap);
    if (env.APEX_OVERRIDES) await env.APEX_OVERRIDES.put('adminPasswords', serializedPasswords);
    else IN_MEMORY_PASSWORDS_FALLBACK = serializedPasswords;
    invalidateCredentialCache();
    console.log(`[auth] Passcode rotated for ${cleanEmail} via logout-all`);
    return new Response(JSON.stringify({ success: true, passcode: randomPasscode, message: 'All other sessions logged out.' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // 12-pre2. POST/DELETE /deletedunits/:slug - Site-wide unit deletion
  //      registry (admin-only). Any unit (built-in or created) can be
  //      hidden from the entire site; DELETE restores it. The registry is
  //      part of the overrides bundle (bundle.deletedUnits).
  const dseg = path.split('/').filter(Boolean);
  if (dseg[0] === 'deletedunits' && dseg.length === 2 && (request.method === 'POST' || request.method === 'DELETE')) {
    const slug = decodeURIComponent(dseg[1]);
    if (!slug) return new Response(JSON.stringify({ error: 'Missing slug' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail) || !passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const bundle = await readOverridesBundle(env);
    let message;
    if (request.method === 'POST') {
      if (!bundle.deletedUnits.includes(slug)) bundle.deletedUnits.push(slug);
      message = 'Unit deleted site-wide.';
    } else {
      bundle.deletedUnits = bundle.deletedUnits.filter((s) => s !== slug);
      message = 'Unit restored site-wide.';
    }
    const writeError = await writeOverridesBundle(env, bundle);
    if (writeError) return writeError;
    await purgeOverridesCache(request, ctx);
    const wikiPayload = buildWikiDiscordPayload([{
      section: 'wiki',
      slug,
      kind: request.method === 'POST' ? 'delete' : 'restore',
      before: bundle.wikiOverrides?.[slug] || null,
      after: bundle.wikiOverrides?.[slug] || null,
    }], publicName(cleanEmail));
    if (wikiPayload) await dispatchDiscordWebhook(env, 'wiki', wikiPayload, ctx);
    await appendChangeLog(env, { id: crypto.randomUUID(), at: new Date().toISOString(), by: cleanEmail, byName: publicName(cleanEmail), section: 'wiki', slug, kind: request.method === 'POST' ? 'delete' : 'restore', detail: `${request.method === 'POST' ? 'Deleted' : 'Restored'} unit ${slug} site-wide` });
    return new Response(JSON.stringify({ success: true, version: bundle.__v, message }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // 12a. POST/DELETE /overrides/:section/:slug - Write or remove ONE entry
  //      (admin-only). section: value | wiki | map | crate. Records history
  //      and the shared change feed, and bumps the bundle version.
  const seg = path.split('/').filter(Boolean);
  // 11c. POST /overrides/batch — MANY rows, ONE commit.
  // Free-plan KV counts every put(): saving 40 spreadsheet rows one by one used
  // to cost ~200 puts. This endpoint applies the whole batch with one bundle
  // write, one change-log write and (at most BATCH_HISTORY_BUDGET) history
  // writes, and reports exactly how many puts it cost.
  if (seg[0] === 'overrides' && seg[1] === 'batch' && request.method === 'POST') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail) || !passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const payload = await request.json().catch(() => null);
    const entries = Array.isArray(payload?.entries) ? payload.entries : null;
    if (!entries || !entries.length) {
      return new Response(JSON.stringify({ error: 'Send { entries: [{ section, slug, row }] }.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    if (entries.length > 500) {
      return new Response(JSON.stringify({ error: 'A batch is capped at 500 rows.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    const normalized = [];
    for (const item of entries) {
      const section = String(item?.section || item?.type || '');
      const slug = String(item?.slug || '');
      const sectionKey = BUNDLE_SECTIONS[section];
      if (!sectionKey || !slug) {
        return new Response(JSON.stringify({ error: `Invalid batch row for section "${section}"` }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      normalized.push({ section, sectionKey, slug, row: item.row ?? item.entry ?? null, remove: item.delete === true });
    }

    WRITES_IN_REQUEST = 0;
    const bundle = await readOverridesBundle(env);
    const records = [];
    for (const item of normalized) {
      if (!bundle[item.sectionKey] || typeof bundle[item.sectionKey] !== 'object') bundle[item.sectionKey] = {};
      const before = bundle[item.sectionKey][item.slug] || null;
      if (item.remove) {
        if (!before) continue;
        delete bundle[item.sectionKey][item.slug];
      } else {
        if (!item.row || typeof item.row !== 'object' || Array.isArray(item.row)) {
          return new Response(JSON.stringify({ error: `Invalid row payload for ${item.slug}` }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const incoming = syncImageAliases(Object.fromEntries(Object.entries(item.row).filter(([, v]) => v !== undefined)));
        if (item.section === 'value' || item.section === 'item') incoming.updated_by_name = publicName(cleanEmail);
        const existing = bundle[item.sectionKey][item.slug];
        bundle[item.sectionKey][item.slug] = existing && typeof existing === 'object' && !Array.isArray(existing)
          ? { ...existing, ...incoming }
          : { ...incoming };
      }
      records.push({
        section: item.section,
        slug: item.slug,
        kind: item.remove ? 'delete' : 'edit',
        before,
        after: item.remove ? null : bundle[item.sectionKey][item.slug],
      });
    }

    if (!records.length) {
      return new Response(JSON.stringify({ success: true, version: bundle.__v, writes: 0, message: 'Nothing to change.' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    const writeError = await writeOverridesBundle(env, bundle);
    if (writeError) return writeError;
    await purgeOverridesCache(request, ctx);

    const actorName = publicName(cleanEmail);
    const valueBatch = records.filter((r) => r.section === 'value');
    const wikiBatch = records.filter((r) => r.section !== 'value');
    if (valueBatch.length) {
      const valuePayload = buildValuesDiscordPayload(valueBatch, actorName);
      if (valuePayload) await dispatchDiscordWebhook(env, 'values', valuePayload, ctx);
    }
    if (wikiBatch.length) {
      const wikiPayload = buildWikiDiscordPayload(wikiBatch, actorName);
      if (wikiPayload) await dispatchDiscordWebhook(env, 'wiki', wikiPayload, ctx);
    }

    // One change-log write for the whole batch.
    const at = new Date().toISOString();
    const changeLog = await commitChangeLog(env, records.map((record) => ({
      id: crypto.randomUUID(),
      at,
      by: cleanEmail,
      byName: publicName(cleanEmail),
      section: record.section,
      slug: record.slug,
      kind: record.kind,
      detail: record.kind === 'delete' ? `Deleted ${record.section} override` : `Updated ${record.section} override (batch of ${records.length})`,
    })));

    // Per-unit history is what the trend charts read, so the first N rows of a
    // batch keep it; the rest are still in the change log above.
    let historyWritten = 0;
    for (const record of records.slice(0, BATCH_HISTORY_BUDGET)) {
      const stored = await appendUnitHistory(env, record.section, record.slug, {
        id: crypto.randomUUID(), at, by: cleanEmail, byName: publicName(cleanEmail),
        section: record.section, slug: record.slug, kind: record.kind,
        before: record.before, after: record.after,
      });
      if (stored) historyWritten += 1;
    }

    return new Response(JSON.stringify({
      success: true,
      version: bundle.__v,
      rows: records.length,
      writes: WRITES_IN_REQUEST,
      limit: { writes: KV_DAILY_WRITE_LIMIT, window: 'day (UTC)' },
      audit: { changeLog, unitHistory: historyWritten, unitHistorySkipped: Math.max(0, records.length - historyWritten) },
      perRowCost: normalized.length ? Number((WRITES_IN_REQUEST / normalized.length).toFixed(2)) : 0,
    }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  if (seg[0] === 'overrides' && seg.length === 3 && (request.method === 'POST' || request.method === 'DELETE')) {
    const section = seg[1];
    const slug = decodeURIComponent(seg[2]);
    const sectionKey = BUNDLE_SECTIONS[section];
    if (!sectionKey) {
      return new Response(JSON.stringify({ error: 'Unknown section. Use value, wiki, map, crate, materials or item.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail) || !passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid Admin Passcode or Session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const bundle = await readOverridesBundle(env);
    if (!bundle[sectionKey] || typeof bundle[sectionKey] !== 'object') bundle[sectionKey] = {};
    const before = bundle[sectionKey][slug] || null;
    if (request.method === 'DELETE') {
      if (!before) {
        return new Response(JSON.stringify({ success: true, version: bundle.__v, message: 'Nothing to delete.' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      delete bundle[sectionKey][slug];
    } else {
      const entry = await request.json().catch(() => null);
      if (!entry || typeof entry !== 'object') {
        return new Response(JSON.stringify({ error: 'Invalid JSON entry' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      // MERGE, never replace: a client payload that omits a field (e.g. a
      // wiki save that doesn't include rarity) must not erase the stored
      // value — replacing rows is how units lost their rarity and vanished.
      const existing = bundle[sectionKey][slug];
      const incoming = syncImageAliases(Object.fromEntries(
        Object.entries(entry).filter(([, v]) => v !== undefined)
      ));
      // Server-side byline: never trust a client-supplied display name.
      if (section === 'value' || section === 'item') incoming.updated_by_name = publicName(cleanEmail);
      bundle[sectionKey][slug] = existing && typeof existing === 'object' && !Array.isArray(existing)
        ? { ...existing, ...incoming }
        : { ...incoming };
    }
    const writeError = await writeOverridesBundle(env, bundle);
    if (writeError) return writeError;
    await purgeOverridesCache(request, ctx);
    const record = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      by: cleanEmail,
      byName: publicName(cleanEmail),
      section, slug,
      kind: request.method === 'DELETE' ? 'delete' : 'edit',
      before,
      after: request.method === 'DELETE' ? null : bundle[sectionKey][slug],
    };
    // WRITE BUDGET (rev 9): a per-unit history put is only worth a free-plan
    // write for VALUES — that is the only section whose trend chart reads it.
    // Wiki / map / crate / material / item saves now cost one put fewer, which is
    // roughly a third more edits per day on the 1,000-put free allowance. The
    // shared change log still records every edit, so nothing becomes invisible.
    const wantsHistory = section === 'value';
    const unitHistory = wantsHistory ? await appendUnitHistory(env, section, slug, record) : false;
    const changeLog = await appendChangeLog(env, { id: record.id, at: record.at, by: cleanEmail, byName: publicName(cleanEmail), section, slug, kind: record.kind, detail: record.kind === 'delete' ? `Deleted ${section} override` : `Updated ${section} override` });
    const actorName = publicName(cleanEmail);
    if (section === 'value') {
      const valuePayload = buildValuesDiscordPayload([record], actorName);
      if (valuePayload) await dispatchDiscordWebhook(env, 'values', valuePayload, ctx);
    } else {
      const wikiPayload = buildWikiDiscordPayload([record], actorName);
      if (wikiPayload) await dispatchDiscordWebhook(env, 'wiki', wikiPayload, ctx);
    }
    return new Response(JSON.stringify({ success: true, version: bundle.__v, writes: WRITES_IN_REQUEST, audit: { unitHistory, changeLog } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // 12b. GET /changes - Shared recent-changes feed (admin-only)
  if (path === '/changes' && request.method === 'GET') {
    let passcode = null; let emailHeader = null;
    authHeaders.forEach((val, key) => { const k = key.toLowerCase(); if (k === 'x-admin-passcode') passcode = val; if (k === 'x-admin-email') emailHeader = val; });
    const passwordsMap = await getPasswordsMap();
    const cleanEmail = String(emailHeader || '').trim().toLowerCase();
    if (!cleanEmail || !Object.prototype.hasOwnProperty.call(passwordsMap, cleanEmail) || !passcode || passcode !== passwordsMap[cleanEmail]) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    try {
      const changes = await readChangeLog(env);
      return new Response(JSON.stringify(changes), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch {
      return new Response(JSON.stringify({ error: 'The change log is unavailable.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
  }

  // Archived shared feed is available only to authenticated team members.
  if (path === '/changes/archive' && request.method === 'GET') {
    if (!await authenticatedAdmin()) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (!env.APEX_OVERRIDES?.list) return new Response(JSON.stringify({ error: 'Audit archive is unavailable.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    try {
      const cursor = url.searchParams.get('cursor') || undefined;
      const page = await env.APEX_OVERRIDES.list({ prefix: 'auditArchive:change:', limit: 100, ...(cursor ? { cursor } : {}) });
      const raw = await Promise.all(page.keys.map((key) => env.APEX_OVERRIDES.get(key.name)));
      const entries = raw.filter(Boolean).map((value) => JSON.parse(value));
      return new Response(JSON.stringify({ entries, cursor: page.cursor || null, complete: page.list_complete === true }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch {
      return new Response(JSON.stringify({ error: 'Audit archive could not be read.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
  }

  // 12c. GET /history/:section/:slug - Public per-unit edit history
  //      (editor emails stripped — public trends don't need them)
  if (seg[0] === 'history' && seg.length === 3 && request.method === 'GET') {
    const section = seg[1];
    const slug = decodeURIComponent(seg[2]);
    if (!BUNDLE_SECTIONS[section]) {
      return new Response(JSON.stringify({ error: 'Unknown section' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    try {
      const history = await readUnitHistory(env, section, slug);
      const requestedId = url.searchParams.get('id');
      if (requestedId && !history.some((row) => String(row?.id) === requestedId) && env.APEX_OVERRIDES) {
        const raw = await env.APEX_OVERRIDES.get(archivedHistoryKey(section, slug, requestedId));
        if (raw) history.push(JSON.parse(raw));
      }
      const privateView = url.searchParams.get('private') === '1';
      if (privateView && !await authenticatedAdmin()) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      return new Response(JSON.stringify(privateView ? history : publicData(history)), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch {
      return new Response(JSON.stringify({ error: 'Unit history is unavailable.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
  }

  // Team email addresses are not a public API.
  if (path === '/roles' && request.method === 'GET') {
    if (!await authenticatedAdmin()) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    return new Response(JSON.stringify(TEAM_ROLES), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  return new Response(
    JSON.stringify({
      status: '✅ APEX Serverless Cloudflare KV Engine is Live!',
      endpoints: {
        'GET /bug-reports': 'Read bug reports from KV',
        'POST /bug-reports': 'Submit bug reports directly to KV',
        'POST /bug-reports/resolve': 'Mark reports resolved securely via KV',
        'POST /bug-reports/delete': 'Delete bug reports securely via KV',
        'GET /health': 'Deployment status: KV binding, session secret, version',
        'GET /status': 'Consolidated version + maintenance + announcements + existV (one poll)',
        'GET /exist-counts': 'Automatic per-unit exist counts (game feed / Open Cloud / publisher)',
        'POST /exist-counts/publish': 'Timestamp-authenticated machine publisher for automatic exist counts',
        'GET /time': 'Same-origin UTC clock (no third-party time services)',
        'POST /session': 'Exchange editor credentials for a short-lived signed session',
        'GET /overrides/version': 'Tiny bundle version for conditional sync',
        'GET /overrides': 'Read the live values and WIKI overrides database',
        'POST /overrides': 'Update and publish the live database',
        'POST /overrides/restore-backup': 'Restore the previous publish (admin only, undo a bad save)',
        'GET /overrides/wait?since=N': 'Long-poll for the next published version (instant live updates)',
        'POST /change-password': 'Change an individual editor password dynamically in KV',
        'POST /login': 'Authenticate an individual editor dynamically in KV',
        'GET /announcements': 'Get active announcements',
        'POST /announcements': 'Send a global announcement (owner only)',
        'POST /announcements/clear': 'Clear active announcement',
        'GET /fanart': 'Read all FanArt gallery entries from KV',
        'POST /fanart': 'Create or update a FanArt entry (admin only)',
        'POST /fanart/delete': 'Delete a FanArt entry (admin only)',
        'POST /overrides/:section/:slug': 'Write ONE entry (value|wiki|map|crate|materials) - concurrent-safe',
        'POST /logout-all': 'Log out everywhere (rotates your passcode, invalidates other devices)',
        'POST /deletedunits/:slug': 'Hide ANY unit from the entire site (admin only)',
        'DELETE /deletedunits/:slug': 'Restore a deleted unit site-wide (admin only)',
        'DELETE /overrides/:section/:slug': 'Remove ONE entry (value|wiki|map|crate|materials, admin only)',
        'GET /changes': 'Shared recent-changes feed (admin only)',
        'GET /history/:section/:slug': 'Per-unit edit history (powers public trends)',
        'GET /oc-ranks': 'Public Shiny O/C ranking (Owner + Hellfire can edit)',
        'POST /admin/roster': 'Create / remove / rename / re-role team accounts (owner only)',
        'POST /admin/oc-ranks': 'Update the Shiny O/C ranking (Owner + Hellfire only)',
        'GET /discord-bot/config': 'Read Gateway bot config (Admin/Owner or X-Bot-Secret)',
        'POST /discord-bot/config': 'Save Gateway bot config (Admin/Owner)',
        'GET /discord-bot/state': 'Read Gateway bot live status, guild channels/roles & logs (Admin/Owner)',
        'POST /discord-bot/heartbeat': 'Push Gateway bot heartbeat & guild metadata (X-Bot-Secret)',
        'GET /discord-bot/levels': 'Read persistent Gateway bot leveling data (X-Bot-Secret)',
        'POST /discord-bot/levels': 'Save persistent Gateway bot leveling data (X-Bot-Secret)',
        'POST /discord-bot/logs': 'Append sanitized bot moderation/honeypot/FAQ logs (X-Bot-Secret)',
        'DELETE /discord-bot/logs': 'Clear stored bot activity logs (Admin/Owner)',
        'GET /roles': 'Get team roles'
      },
    }, null, 2),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

function addCorsHeaders(request, response) {
  // Preflight responses already carry their complete CORS headers.
  if (request.method === 'OPTIONS') return response;

  const newResponse = new Response(response.body, response);
  const origin = requestOrigin(request);
  // No wildcard + credentials. Unlisted browser origins get an opaque origin,
  // which browsers treat as a CORS failure for credentialed/admin requests.
  newResponse.headers.set('Access-Control-Allow-Origin', origin ? (isAllowedOrigin(origin) ? origin : 'null') : '*');
  newResponse.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  newResponse.headers.set('Access-Control-Allow-Headers', ADMIN_HEADERS);
  newResponse.headers.set('Access-Control-Max-Age', '600');
  newResponse.headers.set('Vary', 'Origin');
  newResponse.headers.set('X-Content-Type-Options', 'nosniff');
  newResponse.headers.set('Referrer-Policy', 'no-referrer');
  return newResponse;
}
