import { isStaffOrExempt, isValidSnowflake, scrubReply } from './safety.js';
import { sendBotLog } from './logging.js';

const RECENT_TRIGGER_TTL_MS = 60_000;

export class HoneypotHandler {
  constructor() {
    this.recentUsers = new Map();
  }

  _wasRecentlyTriggered(userId, now = Date.now()) {
    const prev = this.recentUsers.get(userId);
    if (!prev) return false;
    if (now - prev > RECENT_TRIGGER_TTL_MS) {
      this.recentUsers.delete(userId);
      return false;
    }
    return true;
  }

  _markTriggered(userId, now = Date.now()) {
    this.recentUsers.set(userId, now);
    if (this.recentUsers.size > 2000) {
      for (const [k, ts] of this.recentUsers.entries()) {
        if (now - ts > RECENT_TRIGGER_TTL_MS) this.recentUsers.delete(k);
      }
    }
  }

  async handleMessage(message, config, sync, client) {
    const hp = config?.honeypot;
    if (config?.enabled === false || !hp?.enabled) return { triggered: false };
    if (!isValidSnowflake(hp.channelId) || String(message?.channelId) !== String(hp.channelId)) {
      return { triggered: false };
    }

    const member = message.member || (message.author ? { id: message.author.id, user: message.author, guild: message.guild } : null);
    const exemption = isStaffOrExempt(member, hp.exemptRoleIds);
    if (exemption.exempt) {
      return { triggered: false, skippedReason: exemption.reason };
    }

    const user = message.author || member?.user;
    const userId = String(user?.id || member?.id || '');
    if (!userId) return { triggered: false };

    const now = Date.now();
    const deleteMessages = hp.deleteMessages !== false;
    if (this._wasRecentlyTriggered(userId, now)) {
      if (deleteMessages && typeof message.delete === 'function') {
        await message.delete().catch(() => {});
      }
      return { triggered: true, duplicateSuppressed: true };
    }
    this._markTriggered(userId, now);

    // 1. Delete trap message immediately
    let deleted = false;
    if (deleteMessages && typeof message.delete === 'function') {
      try {
        await message.delete();
        deleted = true;
      } catch {
        deleted = false;
      }
    }

    const mode = ['kick_dm', 'ban_dm', 'timeout_dm', 'log_only'].includes(hp.mode) ? hp.mode : 'kick_dm';
    const guildName = scrubReply(message.guild?.name || 'APEX Ball TD Server', 80);
    const actionLabel = mode === 'ban_dm' ? 'Banned (Security)'
      : mode === 'timeout_dm' ? 'Timed Out (Security)'
      : mode === 'log_only' ? 'Logged Only'
      : 'Removed / Kicked (Security)';

    // 2. ALWAYS DM BEFORE kicking/banning so Discord permits delivery while the user shares the guild
    let dmSent = false;
    if (mode !== 'log_only' && typeof user?.send === 'function') {
      const dmTitle = scrubReply(hp.dmTitle || 'Security Notice: Automated Honeypot Triggered', 120);
      const dmAdvice = scrubReply(
        hp.dmAdvice ||
          'You posted in an automated anti-compromise honeypot channel and were removed from the server to protect members.\n\nIf your account was compromised: 1) Change your Discord password. 2) Enable 2FA. 3) Remove unknown Authorized Apps & Devices. 4) Scan your device for malware.',
        1400
      );
      try {
        await user.send({
          embeds: [{
            title: `🛡️ ${dmTitle}`,
            description: dmAdvice,
            color: 0xf59e0b,
            fields: [
              { name: 'Server', value: guildName, inline: true },
              { name: 'Action Taken', value: actionLabel, inline: true },
            ],
            footer: { text: 'APEX Ball TD Automated Protection' },
            timestamp: new Date(now).toISOString(),
          }],
        });
        dmSent = true;
      } catch {
        dmSent = false;
      }
    }

    // 3. Enforce action after DM attempt
    let actionExecuted = 'logged';
    const reason = `Automated honeypot trap triggered in #${scrubReply(message.channel?.name || hp.channelId, 48)}`;
    try {
      if (mode === 'kick_dm') {
        if (member?.kickable !== false && typeof member?.kick === 'function') {
          await member.kick(reason);
          actionExecuted = 'kicked';
        } else {
          actionExecuted = 'kick_skipped_permissions';
        }
      } else if (mode === 'ban_dm') {
        if (member?.bannable !== false && typeof member?.ban === 'function') {
          const purgeSec = Math.min(86400, Math.max(0, Number(hp.purgeSeconds) || 0));
          await member.ban({ deleteMessageSeconds: purgeSec, reason });
          actionExecuted = 'banned';
        } else {
          actionExecuted = 'ban_skipped_permissions';
        }
      } else if (mode === 'timeout_dm') {
        if (member?.moderatable !== false && typeof member?.timeout === 'function') {
          await member.timeout(60 * 60 * 1000, reason);
          actionExecuted = 'timed_out';
        } else {
          actionExecuted = 'timeout_skipped_permissions';
        }
      }
    } catch {
      actionExecuted = `${mode}_failed`;
    }

    const actionExecutedAt = Date.now();
    const actionExecutedIso = new Date(actionExecutedAt).toISOString();

    if (sync?.stats) sync.stats.honeypotTriggers += 1;

    // 4. Report safely to the dedicated bot logging channel + apex-db
    await sendBotLog(client, config, {
      embeds: [{
        title: '🍯 Honeypot Triggered',
        color: 0xef4444,
        fields: [
          { name: 'User ID', value: userId, inline: false },
          { name: 'Action Executed At', value: `<t:${Math.floor(actionExecutedAt / 1000)}:F>`, inline: false },
        ],
      }],
    });

    if (typeof sync?.queueLog === 'function') {
      sync.queueLog({
        at: actionExecutedIso,
        level: 'honeypot',
        category: 'honeypot',
        userId,
        action: actionExecuted,
        dmSent,
      });
      if (typeof sync.flushLogs === 'function') await sync.flushLogs().catch(() => {});
    }

    return {
      triggered: true,
      deleted,
      dmSent,
      actionExecuted,
      mode,
    };
  }
}
