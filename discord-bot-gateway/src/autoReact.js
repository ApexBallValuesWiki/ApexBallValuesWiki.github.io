import { isValidSnowflake, scrubReply } from './safety.js';

// Treat any short punctuation/symbol sequence as a W/L separator (W/L, W--L,
// W & L, W___L, etc.) while Unicode letter/number boundaries avoid matching
// ordinary words such as “winner” or “wallet”.
const WL_PUNCTUATED_PATTERN = /(?:^|[^\p{L}\p{N}])w[\p{P}\p{S}\s]{1,12}l(?:$|[^\p{L}\p{N}])/iu;
const WL_OR_PATTERN = /(?:^|[^\p{L}\p{N}])w\s+or\s+l(?:$|[^\p{L}\p{N}])/iu;
const WL_SPACED_PATTERN = /(?:^|[^\p{L}\p{N}])w\s+l(?:$|[^\p{L}\p{N}])/iu;
const WL_COMPACT_PATTERN = /(?:^|[^\p{L}\p{N}])wl(?:$|[^\p{L}\p{N}])/iu;

export function isWlMessage(content) {
  const normalized = String(content || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/\p{Cf}/gu, '')
    .replace(/[‐‑‒–—−]/g, '-');
  return WL_PUNCTUATED_PATTERN.test(normalized)
    || WL_OR_PATTERN.test(normalized)
    || WL_SPACED_PATTERN.test(normalized)
    || WL_COMPACT_PATTERN.test(normalized);
}

async function addReaction(message, emoji, sync) {
  if (typeof message?.react !== 'function' || !emoji) return false;
  try {
    await message.react(emoji);
    if (sync?.stats) sync.stats.reactionsAdded += 1;
    return true;
  } catch {
    return false;
  }
}

export async function handleAutoReactions(message, config, sync) {
  if (config?.enabled === false || message?.author?.bot || message?.author?.system) {
    return { reacted: false, totalAdded: 0 };
  }

  const ar = config?.autoReact;
  let totalAdded = 0;
  if (ar?.wflEnabled !== false && isWlMessage(message?.content)) {
    // The exact W/F/L emoji forms are server-specific; only add them after they
    // have been set explicitly in the dashboard instead of guessing defaults.
    const wflEmojis = Array.isArray(ar?.wflEmojis) ? ar.wflEmojis.slice(0, 3) : [];
    const results = await Promise.all(wflEmojis.map((emoji) => addReaction(message, emoji, sync)));
    totalAdded += results.filter(Boolean).length;
  }

  if (!ar?.enabled) return { reacted: totalAdded > 0, totalAdded, threadCreated: false };

  const rules = Array.isArray(ar.rules) ? ar.rules : [];
  const channelId = String(message.channelId || '');
  const contentLower = String(message.content || '').toLowerCase();
  let threadCreated = false;

  for (const rule of rules) {
    if (!rule || rule.enabled === false) continue;
    if (!isValidSnowflake(rule.channelId) || String(rule.channelId) !== channelId) continue;
    if (rule.keywordFilter && !contentLower.includes(String(rule.keywordFilter).toLowerCase())) continue;

    const emojis = Array.isArray(rule.emojis) ? rule.emojis.slice(0, 8) : [];
    for (const emoji of emojis) {
      if (await addReaction(message, emoji, sync)) totalAdded += 1;
    }

    if (rule.createThread && !threadCreated && typeof message.startThread === 'function') {
      const prefix = scrubReply(rule.threadNamePrefix || 'Discussion', 40);
      const snippet = scrubReply(message.content || message.author?.username || 'Thread', 45);
      const threadName = `${prefix}: ${snippet}`.slice(0, 95);
      try {
        await message.startThread({ name: threadName, autoArchiveDuration: 1440 });
        threadCreated = true;
      } catch {
        // Channel might not support threads or bot lacks permission
      }
    }
  }

  return { reacted: totalAdded > 0, totalAdded, threadCreated };
}
