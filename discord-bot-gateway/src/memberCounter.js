import { isValidSnowflake } from './safety.js';

export const DEFAULT_MEMBER_COUNT_CHANNEL_ID = '1530530387095326820';
const RENAME_DEBOUNCE_MS = 12_000;

function countHumans(members) {
  const values = members?.values ? [...members.values()] : Array.isArray(members) ? members : [];
  return values.reduce((count, member) => count + (member?.user && !member.user.bot ? 1 : 0), 0);
}

export class MemberCounter {
  constructor({ client, channelId = DEFAULT_MEMBER_COUNT_CHANNEL_ID, debounceMs = RENAME_DEBOUNCE_MS, logger = console } = {}) {
    this.client = client;
    this.channelId = channelId;
    this.debounceMs = debounceMs;
    this.logger = logger;
    this.humanCounts = new Map();
    this.pendingCounts = new Map();
    this.renameTimers = new Map();
  }

  getCount(guildId) {
    return this.humanCounts.get(String(guildId)) ?? null;
  }

  async refreshGuild(guild, channelId = this.channelId) {
    if (!guild?.id) return null;
    try {
      const fetched = await guild.members.fetch();
      const count = countHumans(fetched);
      this.humanCounts.set(String(guild.id), count);
      this.scheduleRename(guild, count, channelId);
      return count;
    } catch (error) {
      this.logger.warn?.(`[APEX Bot] Could not fetch all members for human count in ${guild.id}: ${error.message}`);
      const cached = countHumans(guild.members?.cache);
      if (cached > 0 || this.humanCounts.has(String(guild.id))) {
        this.humanCounts.set(String(guild.id), cached);
        this.scheduleRename(guild, cached, channelId);
        return cached;
      }
      return null;
    }
  }

  onMemberAdd(member, channelId = this.channelId) {
    return this.refreshFromCache(member?.guild, channelId);
  }

  onMemberRemove(member, channelId = this.channelId) {
    return this.refreshFromCache(member?.guild, channelId);
  }

  refreshFromCache(guild, channelId = this.channelId) {
    if (!guild?.id) return null;
    const count = countHumans(guild.members?.cache);
    this.humanCounts.set(String(guild.id), count);
    this.scheduleRename(guild, count, channelId);
    return count;
  }

  scheduleRename(guild, count, channelId = this.channelId) {
    if (!isValidSnowflake(channelId) || !guild?.id) return;
    const guildId = String(guild.id);
    this.pendingCounts.set(guildId, { guild, count, channelId });
    const oldTimer = this.renameTimers.get(guildId);
    if (oldTimer) clearTimeout(oldTimer);
    const timer = setTimeout(() => {
      this.renameTimers.delete(guildId);
      this.flushRename(guildId).catch((error) => {
        this.logger.warn?.(`[APEX Bot] Member counter update failed: ${error.message}`);
      });
    }, this.debounceMs);
    timer.unref?.();
    this.renameTimers.set(guildId, timer);
  }

  async flushRename(guildId) {
    const pending = this.pendingCounts.get(String(guildId));
    if (!pending || !this.client?.channels?.fetch) return false;
    this.pendingCounts.delete(String(guildId));

    const channel = await this.client.channels.fetch(pending.channelId).catch(() => null);
    if (!channel || typeof channel.setName !== 'function') {
      this.logger.warn?.(`[APEX Bot] Member counter channel ${pending.channelId} is missing or cannot be renamed.`);
      return false;
    }

    const nextName = `members-${pending.count}`;
    if (channel.name === nextName) return true;
    await channel.setName(nextName, 'Update human member count, excluding bots');
    this.logger.info?.(`[APEX Bot] Updated human member count to ${pending.count}.`);
    return true;
  }

  stop() {
    for (const timer of this.renameTimers.values()) clearTimeout(timer);
    this.renameTimers.clear();
    this.pendingCounts.clear();
  }
}

export { countHumans };
