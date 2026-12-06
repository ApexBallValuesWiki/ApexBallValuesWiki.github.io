import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import initBadWords, { ProfanityFilter } from 'badwords-wasm';

const require = createRequire(import.meta.url);
const BADWORDS_LANGUAGE_CODES = Object.freeze([
  'cs', 'da', 'de', 'el', 'en', 'es', 'es_419', 'fi', 'fr', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'no',
  'pl', 'pt', 'pt_br', 'ro', 'ru', 'sv', 'th', 'tr', 'uk',
]);
let WIDE_WORD_FILTER = null;
let WIDE_WORD_COUNT = 0;
try {
  const wasmBytes = await readFile(require.resolve('badwords-wasm/badwords_wasm_bg.wasm'));
  await initBadWords({ module_or_path: wasmBytes });
  WIDE_WORD_FILTER = new ProfanityFilter();
  const dictionaries = BADWORDS_LANGUAGE_CODES.map((code) => require(`@badwords/languages/${code}`));
  for (const words of dictionaries) {
    WIDE_WORD_FILTER.addWords(words);
    WIDE_WORD_COUNT += words.length;
  }
} catch (error) {
  console.error('[APEX Automod] Could not load the multilingual wordlist; using the built-in fallback list:', error.message);
}

export const AUTOMOD_DATABASE_SIZE = WIDE_WORD_COUNT;

const SNOWFLAKE_RE = /^\d{17,22}$/;

// Discord PermissionFlagsBits integer values (avoid importing full discord.js here so unit tests remain fast & dependency-free)
export const STAFF_PERMISSION_NAMES = [
  'Administrator',
  'ManageGuild',
  'KickMembers',
  'BanMembers',
  'ModerateMembers',
  'ManageMessages',
];

export const STAFF_PERMISSION_BITS = [
  1n << 3n,  // Administrator
  1n << 5n,  // ManageGuild
  1n << 1n,  // KickMembers
  1n << 2n,  // BanMembers
  1n << 40n, // ModerateMembers
  1n << 13n, // ManageMessages
];

export function isValidSnowflake(value) {
  return SNOWFLAKE_RE.test(String(value ?? '').trim());
}

export function scrubReply(value, maxLen = 1900) {
  let clean = '';
  for (const ch of String(value ?? '')) {
    const code = ch.charCodeAt(0);
    if (code === 10 || code === 13 || (code >= 32 && code !== 127)) clean += ch;
    else clean += ' ';
  }
  return clean
    .replace(/@(everyone|here)/gi, '@\u200b$1')
    .replace(/<@&\d+>/g, '[role]')
    .trim()
    .slice(0, maxLen);
}

export function defangUrl(value, maxLen = 280) {
  return scrubReply(value, maxLen).replace(/https?:\/\//gi, (m) => (m.toLowerCase().startsWith('https') ? 'hxxps://' : 'hxxp://'));
}

export function extractUserRoleIds(member) {
  const roles = member?.roles;
  if (!roles) return [];
  if (Array.isArray(roles)) return roles.map((r) => String(typeof r === 'string' ? r : r?.id || '')).filter(Boolean);
  if (roles.cache && typeof roles.cache.keys === 'function') return [...roles.cache.keys()].map(String);
  if (typeof roles.keys === 'function') return [...roles.keys()].map(String);
  return [];
}

export function hasStaffPermission(member) {
  const perms = member?.permissions;
  if (!perms) return false;
  if (typeof perms.has === 'function') {
    for (let i = 0; i < STAFF_PERMISSION_NAMES.length; i += 1) {
      try {
        if (perms.has(STAFF_PERMISSION_NAMES[i], true)) return true;
      } catch {
        // Fallback to bitfield if custom mock expects bigint
      }
      try {
        if (perms.has(STAFF_PERMISSION_BITS[i])) return true;
      } catch {
        // ignore
      }
    }
  }
  if (typeof perms === 'bigint' || typeof perms === 'number') {
    const bitfield = BigInt(perms);
    return STAFF_PERMISSION_BITS.some((bit) => (bitfield & bit) === bit);
  }
  return false;
}

export function isStaffOrExempt(member, extraExemptRoleIds = []) {
  if (!member) return { exempt: true, reason: 'missing_member' };
  if (member.user?.bot || member.user?.system || member.bot) {
    return { exempt: true, reason: 'bot_or_system' };
  }
  const ownerId = member.guild?.ownerId;
  const memberId = member.id || member.user?.id;
  if (ownerId && memberId && String(ownerId) === String(memberId)) {
    return { exempt: true, reason: 'guild_owner' };
  }
  if (hasStaffPermission(member)) {
    return { exempt: true, reason: 'staff_permission' };
  }
  const exemptSet = new Set(Array.isArray(extraExemptRoleIds) ? extraExemptRoleIds.map(String) : []);
  if (exemptSet.size > 0) {
    const memberRoleIds = extractUserRoleIds(member);
    if (memberRoleIds.some((roleId) => exemptSet.has(roleId))) {
      return { exempt: true, reason: 'exempt_role' };
    }
  }
  return { exempt: false, reason: null };
}

const INVITE_RE = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[A-Za-z0-9-]+/i;
const URL_RE = /https?:\/\/[^\s<>()]+/gi;

// Common lookalike / hijacked-account scam domains and lures
const SCAM_DOMAIN_PATTERNS = [
  /discor[cd]l/i,
  /dlscord/i,
  /disc0rd/i,
  /discord-?(?:gift|nitro|airdrop|app-?gift)/i,
  /steamcommunit[iy]|steancommunity|steamcornmunity/i,
  /robl[o0]x-(?:gift|robux|trade|verify)/i,
  /rbx\.?(?:gift|free|claim)/i,
];

const SCAM_TEXT_RE = /\b(free\s*nitro|steam\s*gift|claim\s*(?:your|free)\s*(?:nitro|robux|gift|airdrop)|crypto\s*airdrop|@everyone.*https?:\/\/)\b/i;

export function containsDiscordInvite(content) {
  return INVITE_RE.test(String(content ?? ''));
}

export function looksLikeScamOrPhish(content) {
  const text = String(content ?? '');
  if (!text) return false;
  const urls = text.match(URL_RE) || [];
  for (const url of urls) {
    for (const pat of SCAM_DOMAIN_PATTERNS) {
      if (pat.test(url)) return true;
    }
  }
  if (urls.length > 0 && SCAM_TEXT_RE.test(text)) return true;
  if (/@(?:everyone|here)/i.test(text) && urls.length >= 2) return true;
  return false;
}

export function escapeRegex(literal) {
  return String(literal).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Baseline profanity / explicit-content filter. Evasion spellings are handled
// by canonicalization (leet digits, punctuation, repeated letters, and spaced
// single-letter spellings), so moderators do not need to maintain every variant.
export const DEFAULT_AUTOMOD_BLOCKLIST = Object.freeze([
  'fuck', 'fucked', 'fucker', 'fuckers', 'fucking', 'fucks', 'fuckface', 'fuckhead', 'fuckwit',
  'fuckup', 'fuckups', 'fuckoff', 'motherfucker', 'motherfuckers', 'motherfucking', 'mfer', 'fck',
  'fcked', 'fcking', 'fcks', 'fuk', 'fuked', 'fuker', 'fuking', 'fuq', 'fucc', 'fucck', 'fuc',
  'fack', 'phuck', 'phuk', 'fking', 'fkin', 'sht', 'shit', 'shits', 'shitty', 'shite', 'shiting',
  'shitting', 'shithead', 'shitheads', 'shitface', 'shitshow', 'shitpost', 'shitposting', 'bullshit',
  'horseshit', 'batshit', 'dipshit', 'dumbshit', 'jackshit', 'crap', 'crappy', 'bitch', 'bitches',
  'bitchy', 'bitching', 'bitchslap', 'biatch', 'beeotch', 'btch', 'b1tch', 'ass', 'asshole', 'assholes',
  'arse', 'arsehole', 'jackass', 'dumbass', 'smartass', 'asswipe', 'asshat', 'assclown', 'assface',
  'cunt', 'cunts', 'cuntface', 'twat', 'prick', 'wanker', 'tosser', 'bollocks', 'bugger', 'bastard',
  'bastards', 'son of a bitch', 'dick', 'dicks', 'dickhead', 'dickheads', 'dickwad', 'dickweed',
  'cock', 'cocks', 'cockhead', 'cocksucker', 'cocksucking', 'pussy', 'pussies', 'piss', 'pissed',
  'pissing', 'pisshead', 'piss off', 'damn', 'goddamn', 'goddammit', 'hell', 'whore', 'whores',
  'slut', 'sluts', 'skank', 'hoe', 'hoes', 'sex', 'sexual', 'sexualized', 'sexting', 'sexchat',
  'cybersex', 'porn', 'porno', 'pornography', 'pornographic', 'hentai', 'nsfw', 'nude', 'nudes',
  'naked', 'horny', 'erotic', 'blowjob', 'blow job', 'handjob', 'hand job', 'rimjob', 'rim job',
  'cum', 'cums', 'cumming', 'cumshot', 'jizz', 'semen', 'ejaculate', 'ejaculation', 'masturbate',
  'masturbating', 'masturbation', 'orgasm', 'penis', 'vagina', 'vulva', 'clitoris', 'tits', 'titties',
  'boobs', 'nipple', 'nipples', 'anal', 'deepthroat', 'incest', 'bestiality', 'rape', 'rapist', 'raping',
]);

// Current, distinctive meme spam phrases. Common terms such as “rizz” or
// “sigma” are intentionally not blocked by themselves to reduce false positives.
export const DEFAULT_INTERNET_SLOP_TERMS = Object.freeze([
  'skibidi', 'skibidi toilet', 'what the sigma', 'sigma male', 'fanum tax', 'aura farming',
  'italian brainrot', 'brainrot', 'six seven', 'lowkenuinely', 'the big 26', 'rizzler',
  'gyatt', 'mewing', 'clanker', 'rage bait', 'only in ohio', 'tralalero tralala',
  'tung tung tung sahur', 'bombardiro crocodilo', 'brr brr patapim', 'chimpanzini bananini',
]);

const LEET_TRANSLATIONS = Object.freeze({
  '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', '$': 's', '!': 'i', '+': 't',
});

const CONFUSABLE_TRANSLATIONS = Object.freeze({
  'а': 'a', 'ɑ': 'a', 'α': 'a', 'в': 'b', 'Ь': 'b', 'ь': 'b', 'с': 'c', 'ϲ': 'c', 'ԁ': 'd',
  'ԛ': 'q', 'е': 'e', 'ε': 'e', 'ҽ': 'e', 'ғ': 'f', 'ɡ': 'g', 'һ': 'h', 'н': 'h', 'і': 'i',
  'ι': 'i', 'ј': 'j', 'κ': 'k', 'к': 'k', 'ӏ': 'l', 'м': 'm', 'ո': 'n', 'п': 'n', 'о': 'o',
  'ο': 'o', 'р': 'p', 'ρ': 'p', 'զ': 'q', 'г': 'r', 'ѕ': 's', 'т': 't', 'τ': 't', 'υ': 'u',
  'ս': 'u', 'ν': 'v', 'х': 'x', 'χ': 'x', 'у': 'y', 'ү': 'y', 'ᴢ': 'z',
});

function normalizeModerationText(value, compact = false) {
  const folded = String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/\p{Cf}/gu, '');
  let translated = '';
  for (const char of folded) translated += LEET_TRANSLATIONS[char] || CONFUSABLE_TRANSLATIONS[char] || char;
  return compact
    ? translated.replace(/[^a-z0-9]/g, '')
    : translated.replace(/[^a-z0-9]+/g, ' ').trim();
}

function getModerationCandidates(content) {
  const spaced = normalizeModerationText(content);
  const tokens = spaced.split(/\s+/).filter(Boolean);
  const candidates = new Set(tokens);

  // Join separators inside one whitespace-delimited chunk: f'uc-, f.u.c.k,
  // and f*ck all become comparable to their normal spelling.
  for (const chunk of String(content ?? '').split(/\s+/)) {
    const compact = normalizeModerationText(chunk, true);
    if (compact) candidates.add(compact);
  }

  // Also catch deliberately spaced lettering such as “s h i t” or “s 3 x”,
  // while leaving ordinary multi-letter words and sentences intact.
  for (let start = 0; start < tokens.length; start += 1) {
    if (tokens[start].length !== 1) continue;
    let joined = '';
    for (let end = start; end < tokens.length && end < start + 12 && tokens[end].length === 1; end += 1) {
      joined += tokens[end];
      if (joined.length >= 3) candidates.add(joined);
    }
  }

  return { spaced, candidates };
}

export function findBlockedWord(content, blockedWords = [], { blockInternetSlop = true } = {}) {
  if (!String(content ?? '').trim()) return null;
  const { spaced, candidates } = getModerationCandidates(content);
  const words = [
    ...DEFAULT_AUTOMOD_BLOCKLIST,
    ...(blockInternetSlop ? DEFAULT_INTERNET_SLOP_TERMS : []),
    ...(Array.isArray(blockedWords) ? blockedWords.slice(0, 500) : []),
  ];

  for (const rawWord of words) {
    const word = normalizeModerationText(rawWord).slice(0, 60);
    if (word.length < 2) continue;
    if (word.includes(' ')) {
      if (` ${spaced} `.includes(` ${word} `)) return word;
    } else {
      // Allow repeated letters (“shiiit”, “fuuuck”) without matching a word
      // merely because it contains a short fragment like “ass” or “sex”.
      const repeatedLetterPattern = new RegExp(`^${[...word].map((char) => `${char}+`).join('')}$`, 'i');
      if ([...candidates].some((candidate) => repeatedLetterPattern.test(candidate))) return word;
    }
  }

  if (WIDE_WORD_FILTER) {
    try {
      const match = WIDE_WORD_FILTER.find(String(content), {
        splitOnPunctuation: true,
        collapseRepeats: true,
        leetspeak: true,
        phrases: true,
        substring: false,
        maxMatches: 1,
      })[0];
      if (match?.word) return normalizeModerationText(match.word).slice(0, 60) || String(match.word).slice(0, 60);
    } catch {
      // The local baseline above remains active if the optional wordlist engine fails.
    }
  }
  return null;
}

export function countUniqueMentions(message) {
  const users = message?.mentions?.users?.size ?? (Array.isArray(message?.mentions?.users) ? message.mentions.users.length : 0);
  const roles = message?.mentions?.roles?.size ?? (Array.isArray(message?.mentions?.roles) ? message.mentions.roles.length : 0);
  const everyone = message?.mentions?.everyone ? 1 : 0;
  return Number(users) + Number(roles) + Number(everyone);
}

export class SlidingWindowLimiter {
  constructor(maxCacheSize = 5000) {
    this.buckets = new Map();
    this.maxCacheSize = maxCacheSize;
  }

  record(key, windowMs, now = Date.now()) {
    const prev = this.buckets.get(key) || [];
    const fresh = prev.filter((ts) => now - ts <= windowMs);
    fresh.push(now);
    this.buckets.set(key, fresh);
    if (this.buckets.size > this.maxCacheSize) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) this.buckets.delete(oldestKey);
    }
    return fresh.length;
  }

  isCoolingDown(key, cooldownMs, now = Date.now()) {
    const until = this.buckets.get(key) || 0;
    return typeof until === 'number' && until > now;
  }

  setCooldown(key, cooldownMs, now = Date.now()) {
    this.buckets.set(key, now + cooldownMs);
    if (this.buckets.size > this.maxCacheSize) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) this.buckets.delete(oldestKey);
    }
  }
}
