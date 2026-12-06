import {
  SlidingWindowLimiter,
  containsDiscordInvite,
  countUniqueMentions,
  defangUrl,
  findBlockedWord,
  isStaffOrExempt,
  looksLikeScamOrPhish,
  scrubReply,
} from './safety.js';
import { sendBotLog } from './logging.js';

export class ModerationHandler {
  constructor() {
    this.spamLimiter = new SlidingWindowLimiter(5000);
  }

  evaluateMessage(message, config, now = Date.now()) {
    const mod = config?.moderation;
    if (config?.enabled === false || !mod?.enabled) return null;

    if (Array.isArray(mod.exemptChannelIds) && mod.exemptChannelIds.includes(String(message.channelId))) {
      return null;
    }

    const member = message.member || (message.author ? { id: message.author.id, user: message.author, guild: message.guild } : null);
    const exemption = isStaffOrExempt(member, mod.exemptRoleIds);
    if (exemption.exempt) return null;

    const text = String(message.content || '');
    if (mod.blockScamLinks !== false && looksLikeScamOrPhish(text)) {
      return { rule: 'scam_phish', label: 'Suspicious phishing / scam link' };
    }
    if (mod.blockDiscordInvites !== false && containsDiscordInvite(text)) {
      return { rule: 'discord_invite', label: 'Unauthorized Discord invite link' };
    }
    const matchedWord = findBlockedWord(text, mod.blockedWords, { blockInternetSlop: mod.blockInternetSlop !== false });
    if (matchedWord) {
      return { rule: 'blocked_word', label: 'Blocked term filter' };
    }

    const maxMentions = Math.min(30, Math.max(2, Number(mod.maxMentions) || 5));
    if (countUniqueMentions(message) > maxMentions) {
      return { rule: 'mention_flood', label: `Mention flood (>${maxMentions} mentions)` };
    }

    if (mod.antiSpamEnabled !== false) {
      const userId = String(message.author?.id || member?.id || '');
      const windowMs = Math.min(60, Math.max(3, Number(mod.spamWindowSeconds) || 8)) * 1000;
      const limit = Math.min(20, Math.max(3, Number(mod.spamMaxMessages) || 6));
      if (userId) {
        const count = this.spamLimiter.record(`spam:${userId}:${message.channelId}`, windowMs, now);
        if (count > limit) {
          return { rule: 'anti_spam', label: `Rapid message spam (${count} msgs in ${windowMs / 1000}s)` };
        }
      }
    }

    return null;
  }

  async handleMessage(message, config, sync, client, now = Date.now()) {
    const violation = this.evaluateMessage(message, config, now);
    if (!violation) return { moderated: false };

    let deleted = false;
    if (typeof message.delete === 'function') {
      try {
        await message.delete();
        deleted = true;
      } catch {
        deleted = false;
      }
    }

    const timeoutMinutes = Math.min(40320, Math.max(1, Number(config?.moderation?.timeoutMinutes) || 10));
    const member = message.member;
    let timedOut = false;
    const reason = `APEX Automod: ${violation.label}`;
    if (member?.moderatable !== false && typeof member?.timeout === 'function') {
      try {
        await member.timeout(timeoutMinutes * 60_000, reason);
        timedOut = true;
      } catch {
        timedOut = false;
      }
    }

    const user = message.author || member?.user;
    const userId = String(user?.id || member?.id || '');
    const userTag = scrubReply(user?.tag || user?.username || userId, 64);
    const channelName = scrubReply(message.channel?.name || 'channel', 64);
    const excerpt = defangUrl(message.content || '[empty]', 220);

    if (sync?.stats) sync.stats.modActions += 1;

    await sendBotLog(client, config, {
      embeds: [{
        title: '🛡️ Automod Action',
        color: timedOut ? 0xef4444 : deleted ? 0xf97316 : 0xeab308,
        fields: [
          { name: 'Member', value: `${userTag} (${userId})`, inline: false },
          { name: 'Channel', value: `#${channelName}`, inline: false },
          { name: 'Rule', value: violation.label, inline: false },
          { name: 'Result', value: `${deleted ? '🟢 Deleted' : '🟡 Kept'}${timedOut ? `\n🔴 Timed out ${timeoutMinutes}m` : ''}`, inline: false },
          { name: 'Excerpt (defanged)', value: excerpt || '[empty]', inline: false },
        ],
        timestamp: new Date(now).toISOString(),
      }],
    });

    if (typeof sync?.queueLog === 'function') {
      sync.queueLog({
        level: 'mod',
        category: violation.rule,
        userId,
        userTag,
        channelId: String(message.channelId || ''),
        channelName,
        action: `${deleted ? 'deleted' : 'flagged'}${timedOut ? ` + timeout ${timeoutMinutes}m` : ''}`,
        detail: `${violation.label}: ${excerpt}`,
      });
    }

    return {
      moderated: true,
      violation,
      deleted,
      timedOut,
    };
  }
}
