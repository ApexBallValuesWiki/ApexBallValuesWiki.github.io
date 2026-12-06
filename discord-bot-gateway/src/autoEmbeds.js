import { isValidSnowflake, scrubReply } from './safety.js';

export const DEFAULT_AUTO_EMBED_TARGETS = Object.freeze([
  { id: 'embed-1', channelId: '1530347147885674589', messageId: '1530511326005166263', enabled: true },
  { id: 'embed-2', channelId: '1530347093045149917', messageId: '1530515936581517443', enabled: true },
  { id: 'embed-3', channelId: '1530347545547636796', messageId: '1530384554425192569', enabled: true },
  { id: 'embed-4', channelId: '1530351986879238154', messageId: '1530382920433406064', enabled: true },
]);

const TOKEN_RE = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;
const WARNED_AUTO_EMBED_TARGETS = new Set();

export function formatBotUptime(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(value / 86400);
  const hours = Math.floor((value % 86400) / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function interpolateEmbedText(value, context = {}) {
  if (typeof value !== 'string') return value;
  return value.replace(TOKEN_RE, (match, key) => {
    const replacement = context[key];
    return replacement === undefined || replacement === null ? match : String(replacement);
  });
}

function mapEmbedStrings(value, context) {
  if (typeof value === 'string') return interpolateEmbedText(value, context);
  if (Array.isArray(value)) return value.map((item) => mapEmbedStrings(item, context));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapEmbedStrings(item, context)]));
  }
  return value;
}

function messageHasTokens(message) {
  if (TOKEN_RE.test(String(message?.content || ''))) {
    TOKEN_RE.lastIndex = 0;
    return true;
  }
  TOKEN_RE.lastIndex = 0;
  return (message?.embeds || []).some((embed) => TOKEN_RE.test(JSON.stringify(embed.toJSON?.() || embed)));
}

export function buildEmbedContext({ guild, memberCount, sync, leveling, botReady = true, now = Date.now() } = {}) {
  const leaders = leveling?.getLeaderboard?.(guild?.id, 5) || [];
  const levelStats = leveling?.getGuildStats?.(guild?.id) || { levels: 0, messages: 0, xp: 0 };
  const leaderText = leaders.length
    ? leaders.map((entry, index) => `${index + 1}. <@${entry.userId}> · Lv. ${entry.level}`).join('\n')
    : 'No levels yet';
  return {
    serverName: scrubReply(guild?.name || 'APEX Server', 100),
    humanMembers: Number.isFinite(Number(memberCount)) ? String(memberCount) : 'Loading',
    memberCount: Number.isFinite(Number(memberCount)) ? String(memberCount) : 'Loading',
    botStatus: botReady ? 'Online' : 'Reconnecting',
    botUptime: formatBotUptime(process.uptime()),
    autoModStatus: sync?.config?.enabled === false || sync?.config?.moderation?.enabled === false ? 'Off' : 'Active',
    starboardChannel: `<#${sync?.config?.starboard?.channelId || '1531181687415771288'}>`,
    totalLevels: String(levelStats.levels || 0),
    totalMessages: String(levelStats.messages || 0),
    topLevelMembers: leaderText,
    updatedAt: `<t:${Math.floor(now / 1000)}:R>`,
    updatedAtIso: new Date(now).toISOString(),
  };
}

function warnTargetOnce(logger, key, message) {
  if (WARNED_AUTO_EMBED_TARGETS.has(key)) return;
  WARNED_AUTO_EMBED_TARGETS.add(key);
  logger.warn?.(message);
}

export async function updateAutoEmbeds(client, config, context, logger = console) {
  const settings = config?.autoEmbeds;
  if (config?.enabled === false || settings?.enabled === false) return { updated: 0, skipped: 0 };
  const targets = Array.isArray(settings?.targets) ? settings.targets : DEFAULT_AUTO_EMBED_TARGETS;
  let updated = 0;
  let skipped = 0;

  for (const target of targets) {
    const targetKey = String(target?.id || target?.messageId || 'unknown');
    if (!target || target.enabled === false || !isValidSnowflake(target.channelId) || !isValidSnowflake(target.messageId)) {
      skipped += 1;
      continue;
    }
    try {
      const channel = await client?.channels?.fetch?.(target.channelId).catch(() => null);
      const message = await channel?.messages?.fetch?.(target.messageId).catch(() => null);
      if (!message) {
        warnTargetOnce(logger, targetKey, `[APEX Bot] Auto-embed target ${target.messageId} could not be fetched.`);
        skipped += 1;
        continue;
      }
      if (message.author?.id !== client?.user?.id) {
        warnTargetOnce(logger, targetKey, `[APEX Bot] Auto-embed target ${target.messageId} is not authored by this bot; Discord will not allow it to be edited.`);
        skipped += 1;
        continue;
      }
      if (!messageHasTokens(message)) {
        skipped += 1;
        continue;
      }

      const content = interpolateEmbedText(message.content || '', context);
      const embeds = (message.embeds || []).map((embed) => mapEmbedStrings(embed.toJSON?.() || embed, context));
      await message.edit({ content, embeds, allowedMentions: { parse: [] } });
      WARNED_AUTO_EMBED_TARGETS.delete(targetKey);
      updated += 1;
    } catch (error) {
      warnTargetOnce(logger, targetKey, `[APEX Bot] Auto-embed target ${target.messageId} update failed: ${error.message}`);
      skipped += 1;
    }
  }

  return { updated, skipped };
}
