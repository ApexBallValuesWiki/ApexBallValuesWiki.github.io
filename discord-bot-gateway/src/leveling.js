import { isValidSnowflake, scrubReply } from './safety.js';

export const DEFAULT_LEVELING_CONFIG = Object.freeze({
  enabled: true,
  xpMin: 15,
  xpMax: 25,
  xpCooldownSeconds: 60,
  levelUpChannelId: '',
  allowedChannelIds: [],
  ignoredChannelIds: [],
});

export function xpForNextLevel(level) {
  return 100 + Math.max(0, Math.floor(Number(level) || 0)) * 50;
}

function totalXpForLevel(level) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  return 25 * safeLevel * safeLevel + 75 * safeLevel;
}

export function getLevelProgress(totalXp) {
  const numericXp = Number(totalXp);
  const xp = Number.isFinite(numericXp) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(numericXp))) : 0;
  // Invert the quadratic XP curve instead of looping once per level. This keeps
  // the uncapped system cheap even for very large, valid XP totals.
  let level = Math.max(0, Math.floor((Math.sqrt(5625 + 100 * xp) - 75) / 50));
  while (level > 0 && totalXpForLevel(level) > xp) level -= 1;
  while (totalXpForLevel(level + 1) <= xp) level += 1;
  const currentXp = xp - totalXpForLevel(level);
  const neededXp = xpForNextLevel(level);
  return { level, currentXp, neededXp, progress: neededXp ? currentXp / neededXp : 0 };
}

export function normalizeLevelRecord(raw = {}) {
  const xp = Number(raw.xp);
  const messages = Number(raw.messages);
  const lastAwardAt = Number(raw.lastAwardAt);
  return {
    xp: Number.isSafeInteger(xp) && xp > 0 ? xp : 0,
    messages: Number.isSafeInteger(messages) && messages > 0 ? messages : 0,
    lastAwardAt: Number.isFinite(lastAwardAt) && lastAwardAt > 0 ? lastAwardAt : 0,
  };
}

export class LevelingHandler {
  constructor({ sync, random = Math.random, logger = console } = {}) {
    this.sync = sync;
    this.random = random;
    this.logger = logger;
    this.guildId = '';
    this.scores = {};
    this.loaded = false;
    this.dirty = false;
    this.loadInFlight = null;
    this.loadingGuildId = '';
    this.loadRetryAt = 0;
    this.saveInFlight = null;
  }

  async load(guildId) {
    const cleanGuildId = String(guildId || '');
    if (!isValidSnowflake(cleanGuildId)) return false;
    if (this.loaded) return this.guildId === cleanGuildId;
    if (this.loadInFlight) return this.loadingGuildId === cleanGuildId ? this.loadInFlight : false;
    if (this.loadRetryAt > Date.now()) return false;

    this.guildId = cleanGuildId;
    this.loadingGuildId = cleanGuildId;
    const hasRemoteReader = typeof this.sync?.loadLevelState === 'function';
    this.loadInFlight = (async () => {
      try {
        const remote = hasRemoteReader ? await this.sync.loadLevelState(cleanGuildId) : { users: {} };
        if (!remote || !remote.users || typeof remote.users !== 'object' || Array.isArray(remote.users)) {
          this.loadRetryAt = Date.now() + 30_000;
          this.logger.warn?.('[APEX Bot] Level storage is unavailable; XP awards are paused until the saved state can be loaded.');
          return false;
        }
        this.scores = Object.fromEntries(
          Object.entries(remote.users)
            .filter(([userId]) => isValidSnowflake(userId))
            .map(([userId, record]) => [userId, normalizeLevelRecord(record)])
        );
        this.loaded = true;
        this.loadRetryAt = 0;
        this.logger.info?.(`[APEX Bot] Loaded levels for ${Object.keys(this.scores).length} members in ${cleanGuildId}.`);
        return true;
      } catch (error) {
        this.loadRetryAt = Date.now() + 30_000;
        this.logger.warn?.(`[APEX Bot] Could not load level data: ${error.message}`);
        return false;
      }
    })();
    try {
      return await this.loadInFlight;
    } finally {
      this.loadInFlight = null;
      this.loadingGuildId = '';
    }
  }

  getRecord(guildId, userId) {
    if (String(guildId || '') !== this.guildId || !isValidSnowflake(userId)) return normalizeLevelRecord();
    return this.scores[String(userId)] || normalizeLevelRecord();
  }

  getLeaderboard(guildId, limit = 10) {
    if (String(guildId || '') !== this.guildId) return [];
    const max = Math.min(25, Math.max(1, Number(limit) || 10));
    return Object.entries(this.scores)
      .map(([userId, record]) => ({ userId, ...normalizeLevelRecord(record), ...getLevelProgress(record.xp) }))
      .sort((a, b) => b.xp - a.xp || a.userId.localeCompare(b.userId))
      .slice(0, max);
  }

  getRank(guildId, userId) {
    if (String(guildId || '') !== this.guildId) return null;
    const entries = Object.entries(this.scores).sort((a, b) => b[1].xp - a[1].xp || a[0].localeCompare(b[0]));
    const index = entries.findIndex(([id]) => id === String(userId));
    const record = this.getRecord(guildId, userId);
    return { rank: index < 0 ? entries.length + 1 : index + 1, ...record, ...getLevelProgress(record.xp) };
  }

  getGuildStats(guildId) {
    if (String(guildId || '') !== this.guildId) return { levels: 0, messages: 0, xp: 0 };
    const records = Object.values(this.scores);
    return records.reduce((total, record) => {
      total.levels += getLevelProgress(record.xp).level;
      total.messages += record.messages;
      total.xp += record.xp;
      return total;
    }, { levels: 0, messages: 0, xp: 0 });
  }

  async handleMessage(message, config, client) {
    const settings = config?.leveling || DEFAULT_LEVELING_CONFIG;
    if (config?.enabled === false || settings.enabled === false) return { awarded: false, reason: 'disabled' };
    if (!message?.guild?.id || !message?.author?.id || message.author.bot || message.author.system) return { awarded: false, reason: 'not_member_message' };
    if (config.guildId && String(message.guild.id) !== String(config.guildId)) return { awarded: false, reason: 'wrong_guild' };

    const channelId = String(message.channelId || '');
    if (Array.isArray(settings.ignoredChannelIds) && settings.ignoredChannelIds.includes(channelId)) return { awarded: false, reason: 'ignored_channel' };
    if (Array.isArray(settings.allowedChannelIds) && settings.allowedChannelIds.length && !settings.allowedChannelIds.includes(channelId)) {
      return { awarded: false, reason: 'not_allowed_channel' };
    }
    if (!String(message.content || '').trim() && !(message.attachments?.size || message.attachments?.length)) {
      return { awarded: false, reason: 'empty_message' };
    }

    if (!this.loaded && !(await this.load(message.guild.id))) {
      return { awarded: false, reason: 'storage_unavailable' };
    }
    if (this.guildId !== String(message.guild.id)) return { awarded: false, reason: 'levels_not_loaded' };

    const userId = String(message.author.id);
    const now = Date.now();
    const previous = normalizeLevelRecord(this.scores[userId]);
    const cooldownMs = Math.min(3600, Math.max(0, Number(settings.xpCooldownSeconds) || 0)) * 1000;
    if (cooldownMs && now - previous.lastAwardAt < cooldownMs) {
      this.scores[userId] = { ...previous, messages: previous.messages + 1 };
      this.dirty = true;
      return { awarded: false, reason: 'cooldown' };
    }

    const min = Math.min(1000, Math.max(1, Number(settings.xpMin) || DEFAULT_LEVELING_CONFIG.xpMin));
    const max = Math.min(1000, Math.max(min, Number(settings.xpMax) || DEFAULT_LEVELING_CONFIG.xpMax));
    const xpEarned = min + Math.floor(this.random() * (max - min + 1));
    const oldLevel = getLevelProgress(previous.xp).level;
    const next = {
      xp: Math.min(Number.MAX_SAFE_INTEGER, previous.xp + xpEarned),
      messages: previous.messages + 1,
      lastAwardAt: now,
    };
    this.scores[userId] = next;
    this.dirty = true;
    const level = getLevelProgress(next.xp).level;
    if (this.sync?.stats) {
      this.sync.stats.levelXpAwarded = (Number(this.sync.stats.levelXpAwarded) || 0) + xpEarned;
      if (level > oldLevel) this.sync.stats.levelUps = (Number(this.sync.stats.levelUps) || 0) + 1;
    }

    if (level > oldLevel) {
      const destinationId = isValidSnowflake(settings.levelUpChannelId) ? settings.levelUpChannelId : '';
      const channel = destinationId
        ? await client?.channels?.fetch?.(destinationId).catch(() => null)
        : message.channel;
      if (channel?.send) {
        await channel.send({
          content: `🎉 <@${userId}> reached **Level ${level}**!`,
          allowedMentions: { users: [userId] },
        }).catch(() => {});
      }
      this.sync?.queueLog?.({
        level: 'info',
        category: 'level_up',
        userId,
        channelId,
        action: `Reached level ${level}`,
        detail: `Earned ${xpEarned} XP. Total: ${next.xp} XP.`,
      });
    }

    return { awarded: true, xpEarned, totalXp: next.xp, level, leveledUp: level > oldLevel };
  }

  async save() {
    if (!this.dirty || !isValidSnowflake(this.guildId) || typeof this.sync?.saveLevelState !== 'function') return false;
    if (this.saveInFlight) return this.saveInFlight;
    const snapshot = JSON.parse(JSON.stringify(this.scores));
    this.saveInFlight = this.sync.saveLevelState(this.guildId, snapshot)
      .then((ok) => {
        if (ok && JSON.stringify(snapshot) === JSON.stringify(this.scores)) this.dirty = false;
        return ok;
      })
      .catch((error) => {
        this.logger.warn?.(`[APEX Bot] Could not save level data: ${error.message}`);
        return false;
      })
      .finally(() => { this.saveInFlight = null; });
    return this.saveInFlight;
  }

  async rankReply(interaction, userId) {
    if (!this.loaded || String(interaction.guildId || '') !== this.guildId) {
      await interaction.reply({ content: 'Level data is still loading for this server.', ephemeral: true });
      return;
    }
    const rank = this.getRank(interaction.guildId, userId);
    if (!rank) {
      await interaction.reply({ content: 'Level data is still loading for this server.', ephemeral: true });
      return;
    }
    const progressBarSize = 12;
    const filled = Math.round(rank.progress * progressBarSize);
    const bar = `${'█'.repeat(filled)}${'░'.repeat(progressBarSize - filled)}`;
    const member = await interaction.guild?.members?.fetch?.(userId).catch(() => null);
    const displayName = scrubReply(member?.displayName || member?.user?.username || userId, 80);
    await interaction.reply({
      embeds: [{
        title: `${displayName} · Level ${rank.level}`,
        description: `${bar}\n**${rank.currentXp} / ${rank.neededXp} XP** to next level`,
        color: 0x8b5cf6,
        fields: [
          { name: 'Server Rank', value: `#${rank.rank}`, inline: true },
          { name: 'Total XP', value: rank.xp.toLocaleString(), inline: true },
          { name: 'Messages', value: rank.messages.toLocaleString(), inline: true },
        ],
      }],
    });
  }
}
