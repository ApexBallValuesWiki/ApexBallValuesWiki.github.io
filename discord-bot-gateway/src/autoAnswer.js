import { findCatalogEntry, formatCompactNumber, PRODUCTION_SITE_BASE_URL } from './apexSync.js';
import { BUILT_IN_PAGE_FAQ_RULES } from './pageFaqs.js';
import { SlidingWindowLimiter, scrubReply } from './safety.js';

const QUESTION_CUE_RE = /(\?|\b(how|what|whats|what's|where|when|why|worth|value|val|price|cost|demand|scarcity|trend|passive|ability|synergy|stats|dps|upgrade|upgrades|obtain|get|drop|crate|wiki|link)\b)/i;

const VALUE_INTENT_RE = /\b(value|val|worth|price|cost|gems?|coins?|demand|scarcity|trend|overpay|underpay)\b/i;
const WIKI_INTENT_RE = /\b(stats?|dps|range|cooldown|passive|ability|synergy|upgrade|upgrades|obtain|drop|crate|rarity|description|info|wiki)\b/i;

function extractCandidatePhrase(content) {
  let text = String(content || '').trim();
  // Strip bot mention or common question prefixes cleanly
  text = text
    .replace(/<@!?\d+>/g, ' ')
    .replace(/^[?!.,]+/g, ' ')
    .replace(/\b(?:w\s*\/\s*l|win\s*\/\s*lose)\b/gi, ' ')
    .replace(/[?!.,]+$/g, ' ')
    .replace(/^(?:hey\s+bot|bot|yo|quick\s+question|question)\s*[:,]?\s*/i, '')
    .replace(/^(?:can\s+(?:someone|anyone|you)\s+(?:tell\s+me\s+)?)?(?:what(?:'s|\s+is|\s+are)?\s+(?:the\s+)?)/i, '')
    .replace(/^(?:how\s+much\s+(?:is|does|are)\s+(?:a|an|the)?\s*)/i, '')
    .replace(/^(?:where\s+(?:do\s+i|to|can\s+i)\s+(?:get|find|obtain)\s+(?:a|an|the)?\s*)/i, '')
    .replace(/\b(?:worth|values?|vals?|price|prices|costs?|demand|scarcity|trend|stats?|dps|passive|ability|synergy|upgrades?|rarity|wiki|obtain|info|in\s+apex|please|pls|rn|right\s+now)\b/gi, ' ')
    .replace(/\b(?:is|are|and|or|of|for|from|to|with|about|tell|me|a|an|the|does|do|get)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

export function matchFaqRule(content, faqRules = [], { preferSpecific = false } = {}) {
  const lower = String(content || '').toLowerCase().trim();
  if (!lower || !Array.isArray(faqRules)) return null;

  let bestRule = null;
  let bestSpecificity = -1;
  for (const rule of faqRules) {
    if (!rule || rule.enabled === false) continue;
    const keywords = Array.isArray(rule.triggerKeywords)
      ? rule.triggerKeywords.map((k) => String(k || '').trim().toLowerCase()).filter(Boolean)
      : [];
    if (!keywords.length || !rule.answer) continue;

    const mode = rule.matchMode || 'any';
    const matchedKeywords = keywords.filter((kw) => mode === 'exact' ? lower === kw : lower.includes(kw));
    const matched = mode === 'all'
      ? keywords.length > 0 && keywords.every((kw) => lower.includes(kw))
      : matchedKeywords.length > 0;
    if (!matched) continue;

    // Dashboard rules retain their configured first-match order. Built-in site
    // shortcuts opt into specificity so "unit values" reaches that subpage,
    // rather than being swallowed by the general "values" shortcut.
    if (!preferSpecific) return rule;
    const specificity = mode === 'all'
      ? keywords.reduce((total, keyword) => total + keyword.length, 0)
      : Math.max(...matchedKeywords.map((keyword) => keyword.length));
    if (specificity > bestSpecificity) {
      bestRule = rule;
      bestSpecificity = specificity;
    }
  }
  return bestRule;
}

const DEFAULT_SITE_BASE_URL = PRODUCTION_SITE_BASE_URL;
const DEFAULT_APEX_DB_URL = 'https://apex-db.apexballtd-admin.workers.dev';
const LOCAL_UNIT_IMAGE_FALLBACKS = Object.freeze({
  fireball: '/images/units/bot-fallbacks/fireball.png',
  iceball: '/images/units/bot-fallbacks/iceball.png',
  grimreaper: '/images/units/bot-fallbacks/grimreaper.png',
});

function formatRange(minimum, maximum) {
  const minText = formatCompactNumber(minimum);
  if (maximum === null || maximum === undefined || String(maximum).trim() === '') return minText;
  const maxText = formatCompactNumber(maximum);
  return maxText !== minText && maxText !== 'N/A' ? `${minText} – ${maxText}` : minText;
}

function statusText(value, kind = 'neutral') {
  const clean = scrubReply(value || 'Unknown', 48);
  const normalized = clean.toLowerCase();
  let icon = '⚪';

  if (kind === 'overpay') {
    if (/^(easily|yes|often|always|true)$/.test(normalized)) icon = '🟢';
    else if (/rarely|sometimes/.test(normalized)) icon = '🟡';
    else if (/^(no|never|false)$/.test(normalized)) icon = '🔴';
  } else if (kind === 'underpay') {
    if (/^(often|yes|easily|always|true)$/.test(normalized)) icon = '🔴';
    else if (/rarely|sometimes/.test(normalized)) icon = '🟡';
    else if (/^(no|never|false)$/.test(normalized)) icon = '🟢';
  } else if (kind === 'demand') {
    if (/extremely high|very high|^high$/.test(normalized)) icon = '🟢';
    else if (/decent|medium|moderate/.test(normalized)) icon = '🟡';
    else if (/low|abysmal/.test(normalized)) icon = '🔴';
  } else if (kind === 'scarcity') {
    if (/limited|exclusive|rare|very rare/.test(normalized)) icon = '🟣';
    else if (/flooded|common|abundant/.test(normalized)) icon = '🟡';
  } else if (kind === 'trend') {
    if (/rising/.test(normalized)) icon = '🟢';
    else if (/falling|dropping/.test(normalized)) icon = '🔴';
    else if (/fluctuat/.test(normalized)) icon = '🟡';
    else if (/stable/.test(normalized)) icon = '🔵';
  }

  return `${icon} ${clean}`;
}

function valueEmbedColor(value) {
  const under = String(value.getsUnderpays || '').toLowerCase();
  const over = String(value.getsOverpays || '').toLowerCase();
  const trend = String(value.trend || '').toLowerCase();
  if (/^(often|yes|easily|always|true)$/.test(under)) return 0xef4444;
  if (/^(easily|yes|often|always|true)$/.test(over)) return 0x22c55e;
  if (/falling|dropping/.test(trend)) return 0xef4444;
  if (/rising/.test(trend)) return 0x22c55e;
  return 0x38bdf8;
}

function workerImageUrl(entry, apexDbUrl) {
  const base = String(apexDbUrl || DEFAULT_APEX_DB_URL).replace(/\/+$/, '');
  return `${base}/image/${encodeURIComponent(entry.slug)}`;
}

export function resolveEntryImage(entry, siteBaseUrl = DEFAULT_SITE_BASE_URL, apexDbUrl = DEFAULT_APEX_DB_URL) {
  const w = entry?.wiki || entry?.extra || {};
  const candidates = [w.imageUrl, w.image_url, w.image, entry?.value?.imageUrl, entry?.value?.image_url];
  const directHttps = candidates.find((image) => typeof image === 'string' && /^https:\/\//i.test(image.trim()));
  if (directHttps) return directHttps.trim();

  const relativeImage = candidates.find((image) => typeof image === 'string' && image.trim().startsWith('/'));
  if (relativeImage) {
    const path = relativeImage.trim();
    if (path.startsWith('/image/')) return `${String(apexDbUrl || DEFAULT_APEX_DB_URL).replace(/\/+$/, '')}${path}`;
    return `${String(siteBaseUrl || DEFAULT_SITE_BASE_URL).replace(/\/+$/, '')}${path}`;
  }

  // The Worker serves legacy inline artwork as a normal HTTPS image, without
  // copying large base64 payloads into the Gateway bot's memory.
  if (candidates.some((image) => typeof image === 'string' && /^data:image\//i.test(image.trim()))) {
    return workerImageUrl(entry, apexDbUrl);
  }

  const localPath = LOCAL_UNIT_IMAGE_FALLBACKS[entry?.slug];
  if (localPath) return `${String(siteBaseUrl || DEFAULT_SITE_BASE_URL).replace(/\/+$/, '')}${localPath}`;

  // Most legacy unit portraits are stored as per-slug images in Cloudflare KV.
  if (entry?.kind === 'unit') return workerImageUrl(entry, apexDbUrl);
  return null;
}

function valuePagePath(entry) {
  if (entry.kind === 'unit') {
    const rarity = entry.rarity || entry.wiki?.rarity || (String(entry.slug).startsWith('shiny-') ? 'Shiny Normie' : 'Normie');
    return `/values/units/${encodeURIComponent(rarity)}/${encodeURIComponent(entry.slug)}`;
  }
  if (entry.kind === 'crate') return '/values/crates';
  const group = String(entry.wiki?.group || entry.wiki?.category || entry.extra?.group || '').toLowerCase();
  if (group.includes('gamepass')) return '/values/gamepasses';
  return '/values/artifacts';
}

function wikiPagePath(entry) {
  const w = entry.wiki || entry.extra || {};
  const slug = encodeURIComponent(entry.slug);
  if (entry.kind === 'unit') {
    const rarity = entry.rarity || w.rarity || (String(entry.slug).startsWith('shiny-') ? 'Shiny Normie' : 'Normie');
    return `/wiki/units/${encodeURIComponent(rarity)}/${slug}`;
  }
  if (entry.kind === 'crate') return `/wiki/crates/${slug}`;
  if (entry.kind === 'material') return `/wiki/materials/${slug}`;
  if (entry.kind === 'map') return '/wiki';
  const group = String(w.group || w.category || entry.extra?.group || '').toLowerCase();
  if (group.includes('gamepass')) return `/wiki/gamepasses/${slug}`;
  if (group.includes('material')) return `/wiki/materials/${slug}`;
  if (group.includes('crate')) return `/wiki/crates/${slug}`;
  if (group.includes('artifact') || group.includes('key')) return `/wiki/artifacts/${slug}`;
  return `/wiki/items/${encodeURIComponent(w.group || 'Artifacts')}/${slug}`;
}

export function buildValueEmbed(entry, siteBaseUrl = DEFAULT_SITE_BASE_URL, apexDbUrl = DEFAULT_APEX_DB_URL) {
  const val = entry.value || {};
  const fields = [
    { name: '💰 Trade Value', value: formatRange(val.baseValue ?? val.base_value, val.baseValueMax ?? val.base_value_max), inline: false },
    { name: '💎 Gems', value: formatRange(val.gems, val.gemsMax ?? val.gems_max), inline: false },
    { name: '🪙 Coins', value: formatRange(val.coins, val.coinsMax ?? val.coins_max), inline: false },
    { name: '📈 Demand', value: statusText(val.demand, 'demand'), inline: false },
    { name: '🧊 Scarcity', value: statusText(val.scarcity, 'scarcity'), inline: false },
    { name: '📊 Trend', value: statusText(val.trend || 'stable', 'trend'), inline: false },
    { name: '🟢 Gets Overpays', value: statusText(val.getsOverpays || 'No', 'overpay'), inline: false },
    { name: '⚖️ Gets Underpays', value: statusText(val.getsUnderpays || 'No', 'underpay'), inline: false },
  ];
  const embed = {
    title: `💎 ${scrubReply(entry.name, 100)}${entry.rarity ? ` (${scrubReply(entry.rarity, 40)})` : ''}`,
    url: `${String(siteBaseUrl || DEFAULT_SITE_BASE_URL).replace(/\/+$/, '')}${valuePagePath(entry)}`,
    color: valueEmbedColor(val),
    fields,
    footer: { text: 'Live APEX Value Database · Zero Guesswork' },
  };
  if (val.notes) embed.description = `📝 ${scrubReply(val.notes, 350)}`;
  const image = resolveEntryImage(entry, siteBaseUrl, apexDbUrl);
  if (image) embed.thumbnail = { url: image };
  return embed;
}

export function buildWikiEmbed(entry, siteBaseUrl = DEFAULT_SITE_BASE_URL, apexDbUrl = DEFAULT_APEX_DB_URL) {
  const w = entry.wiki || entry.extra || {};
  const fields = [];
  if (entry.rarity || w.rarity) fields.push({ name: '✨ Rarity', value: scrubReply(entry.rarity || w.rarity, 40), inline: false });
  if (entry.type || w.raw_type) fields.push({ name: '🎯 Role / Type', value: scrubReply(w.raw_type || entry.type, 50), inline: false });
  if (w.placement_limit) fields.push({ name: '📍 Placement Limit', value: scrubReply(w.placement_limit, 24), inline: false });
  if (w.total_cost) fields.push({ name: '💰 Total Cost', value: scrubReply(w.total_cost, 32), inline: false });
  if (Array.isArray(w.obtain) && w.obtain.length) {
    fields.push({ name: '🎁 How to Obtain', value: scrubReply(w.obtain.join(', '), 240), inline: false });
  }
  if (w.passive) fields.push({ name: '🌀 Passive', value: scrubReply(typeof w.passive === 'string' ? w.passive : JSON.stringify(w.passive), 320), inline: false });
  if (w.ability) fields.push({ name: '⚡ Ability', value: scrubReply(typeof w.ability === 'string' ? w.ability : JSON.stringify(w.ability), 320), inline: false });
  if (w.synergy) fields.push({ name: '🤝 Synergy', value: scrubReply(typeof w.synergy === 'string' ? w.synergy : JSON.stringify(w.synergy), 320), inline: false });
  if (w.min_max_stats && typeof w.min_max_stats === 'object') {
    const statLines = Object.entries(w.min_max_stats).slice(0, 6).map(([key, value]) => `**${scrubReply(key, 30)}:** ${scrubReply(value, 50)}`);
    if (statLines.length) fields.push({ name: '📊 Base → Max Stats', value: statLines.join('\n'), inline: false });
  }
  if (Array.isArray(w.upgrades) && w.upgrades.length) {
    const maxUpgrade = w.upgrades[w.upgrades.length - 1];
    const dpsValue = maxUpgrade?.dps && typeof maxUpgrade.dps === 'object' ? Object.values(maxUpgrade.dps).join(', ') : '';
    fields.push({ name: '⬆️ Upgrades', value: `${w.upgrades.length} levels${dpsValue ? `\nMax DPS: ${scrubReply(dpsValue, 60)}` : ''}`, inline: false });
  }

  const embed = {
    title: `📖 ${scrubReply(entry.name, 100)}`,
    url: `${String(siteBaseUrl || DEFAULT_SITE_BASE_URL).replace(/\/+$/, '')}${wikiPagePath(entry)}`,
    color: 0x818cf8,
    fields: fields.slice(0, 10),
    footer: { text: 'Live APEX WIKI Database · Zero Guesswork' },
  };
  if (w.description) embed.description = scrubReply(w.description, 400);
  const image = resolveEntryImage(entry, siteBaseUrl, apexDbUrl);
  if (image) embed.thumbnail = { url: image };
  return embed;
}

export class AutoAnswerHandler {
  constructor() {
    this.cooldowns = new SlidingWindowLimiter(5000);
  }

  findReply(message, config, sync, clientUserId = '', now = Date.now()) {
    const aa = config?.autoAnswer;
    if (config?.enabled === false || !aa?.enabled) return null;
    if (message?.author?.bot || message?.author?.system) return null;

    const channelId = String(message?.channelId || '');
    if (Array.isArray(aa.ignoredChannelIds) && aa.ignoredChannelIds.includes(channelId)) return null;
    if (Array.isArray(aa.allowedChannelIds) && aa.allowedChannelIds.length > 0 && !aa.allowedChannelIds.includes(channelId)) {
      return null;
    }

    const content = String(message?.content || '').trim();
    if (!content || content.length < 3) return null;

    const botMentioned = Boolean(clientUserId && message?.mentions?.users?.has?.(clientUserId));
    const cooldownMs = Math.min(300, Math.max(3, Number(aa.cooldownSeconds) || 10)) * 1000;
    const cooldownKey = `aa:${channelId}:${message.author?.id || 'anon'}`;
    if (!botMentioned && this.cooldowns.isCoolingDown(cooldownKey, cooldownMs, now)) {
      return null;
    }

    const siteBase = String(sync?.siteBaseUrl || DEFAULT_SITE_BASE_URL).replace(/\/+$/, '');
    const apexDbUrl = sync?.apexDbUrl || DEFAULT_APEX_DB_URL;
    const hasQuestionCue = botMentioned || QUESTION_CUE_RE.test(content);

    // Resolve a named unit/item first. This prevents broad FAQ keywords such as
    // “value” or “wiki” from stealing a specific unit lookup.
    if (hasQuestionCue || aa.replyOnQuestionOnly === false) {
      const candidate = extractCandidatePhrase(content);
      const entry = candidate.length >= 2 ? findCatalogEntry(sync?.catalog, candidate) : null;
      if (entry) {
        const wantsWiki = WIKI_INTENT_RE.test(content);
        const wantsValue = VALUE_INTENT_RE.test(content);
        const embeds = [];
        if (wantsWiki && !wantsValue && aa.allowWikiQueries !== false && (entry.wiki || entry.extra)) {
          embeds.push(buildWikiEmbed(entry, siteBase, apexDbUrl));
        } else if (aa.allowValueQueries !== false && entry.value) {
          embeds.push(buildValueEmbed(entry, siteBase, apexDbUrl));
          if (wantsWiki && aa.allowWikiQueries !== false && (entry.wiki || entry.extra)) {
            embeds.push(buildWikiEmbed(entry, siteBase, apexDbUrl));
          }
        } else if (aa.allowWikiQueries !== false && (entry.wiki || entry.extra)) {
          embeds.push(buildWikiEmbed(entry, siteBase, apexDbUrl));
        }

        if (embeds.length) {
          this.cooldowns.setCooldown(cooldownKey, cooldownMs, now);
          return {
            source: 'apex-db',
            entrySlug: entry.slug,
            embeds,
          };
        }
      }
    }

    // Dashboard FAQs take precedence over built-in page shortcuts. Built-ins
    // choose their most-specific matching phrase so parent links like
    // "values" do not steal replies intended for a subpage. Bare page names
    // work too, without a question mark or an @mention.
    const customFaq = matchFaqRule(content, Array.isArray(aa.faqRules) ? aa.faqRules : []);
    const faq = customFaq || matchFaqRule(content, BUILT_IN_PAGE_FAQ_RULES, { preferSpecific: true });
    if (!faq) return null;

    this.cooldowns.setCooldown(cooldownKey, cooldownMs, now);
    const url = faq.linkPath ? `${siteBase}${faq.linkPath}` : undefined;
    return {
      source: 'faq',
      title: scrubReply(faq.title, 80),
      embeds: [{
        title: `💬 ${scrubReply(faq.title, 100)}`,
        description: scrubReply(faq.answer, 1500),
        url,
        color: 0x34d399,
        footer: { text: 'APEX Official FAQ · Verified Page Link' },
      }],
    };
  }

  async handleMessage(message, config, sync, client, now = Date.now()) {
    const match = this.findReply(message, config, sync, client?.user?.id || '', now);
    if (!match) return { answered: false };

    if (typeof message.reply === 'function') {
      await message.reply({
        embeds: match.embeds,
        allowedMentions: { parse: [], repliedUser: true },
      });
    }

    if (sync?.stats) sync.stats.answersSent += 1;
    if (typeof sync?.queueLog === 'function') {
      sync.queueLog({
        level: 'answer',
        category: match.source,
        userId: String(message.author?.id || ''),
        userTag: scrubReply(message.author?.tag || message.author?.username || '', 64),
        channelId: String(message.channelId || ''),
        channelName: scrubReply(message.channel?.name || '', 64),
        action: match.source === 'faq' ? `FAQ: ${match.title}` : `DB: ${match.entrySlug}`,
        detail: scrubReply(message.content || '', 160),
      });
    }

    return { answered: true, source: match.source, entrySlug: match.entrySlug };
  }
}
