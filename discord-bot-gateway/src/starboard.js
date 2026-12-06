import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidSnowflake, scrubReply } from './safety.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STARBOARD_CHANNEL_ID = '1531181687415771288';
export const DEFAULT_STARBOARD_THRESHOLD = 5;
export const STARBOARD_MARKER = 'APEX_STARBOARD_SOURCE=';

function messageKey(guildId, messageId) {
  return `${guildId}:${messageId}`;
}

function getAttachmentList(message) {
  const attachments = message?.attachments;
  if (!attachments) return [];
  return attachments.values ? [...attachments.values()] : Array.isArray(attachments) ? attachments : [];
}

export function buildStarboardEmbed(message, starCount, sourceChannelName = 'unknown') {
  const content = scrubReply(message?.content || '', 3900);
  const attachments = getAttachmentList(message);
  const image = attachments.find((file) => {
    const type = String(file.contentType || '').toLowerCase();
    const url = String(file.url || '');
    return type.startsWith('image/') || /\.(?:png|jpe?g|gif|webp)(?:\?|$)/i.test(url);
  });
  const fileLinks = attachments
    .filter((file) => file !== image)
    .slice(0, 5)
    .map((file) => `[${scrubReply(file.name || 'Attachment', 80)}](${String(file.url || '').slice(0, 500)})`);

  let description = content || '*Message has no text.*';
  if (fileLinks.length) description += `\n\n${fileLinks.join('\n')}`;
  if (description.length > 4096) description = `${description.slice(0, 4088)}…`;

  const author = message?.author;
  const embed = {
    color: 0xf5c542,
    description,
    author: {
      name: scrubReply(author?.tag || author?.username || 'Unknown member', 256),
      ...(typeof author?.displayAvatarURL === 'function' ? { icon_url: author.displayAvatarURL() } : {}),
    },
    footer: { text: `${STARBOARD_MARKER}${message?.id || ''} · #${scrubReply(sourceChannelName, 80)} · ${starCount} ⭐` },
    timestamp: new Date(message?.createdTimestamp || Date.now()).toISOString(),
  };
  if (message?.url) embed.url = message.url;
  if (image?.url) embed.image = { url: String(image.url).slice(0, 1000) };
  return embed;
}

export class StarboardHandler {
  constructor({
    statePath = path.resolve(process.env.BOT_DATA_DIR || path.join(__dirname, '../data'), 'starboard-state.json'),
    logger = console,
  } = {}) {
    this.statePath = statePath;
    this.logger = logger;
    this.entries = new Map();
    this.inFlight = new Map();
    this.saveInFlight = null;
    this.loaded = false;
  }

  async load() {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.statePath) return;
    try {
      const parsed = JSON.parse(await fs.readFile(this.statePath, 'utf8'));
      for (const entry of Array.isArray(parsed?.entries) ? parsed.entries : []) {
        if (isValidSnowflake(entry?.guildId) && isValidSnowflake(entry?.sourceMessageId) && isValidSnowflake(entry?.starboardMessageId)) {
          this.entries.set(messageKey(entry.guildId, entry.sourceMessageId), entry);
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') this.logger.warn?.(`[APEX Bot] Could not load starboard state: ${error.message}`);
    }
  }

  async save() {
    if (!this.statePath) return;
    const previous = this.saveInFlight || Promise.resolve();
    const write = previous.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(this.statePath), { recursive: true });
      const tempPath = `${this.statePath}.tmp`;
      await fs.writeFile(tempPath, JSON.stringify({ entries: [...this.entries.values()] }), 'utf8');
      await fs.rename(tempPath, this.statePath);
    });
    this.saveInFlight = write;
    try {
      await write;
    } catch (error) {
      this.logger.warn?.(`[APEX Bot] Could not save starboard state: ${error.message}`);
    } finally {
      if (this.saveInFlight === write) this.saveInFlight = null;
    }
  }

  async resolveReaction(reaction) {
    if (reaction?.partial && typeof reaction.fetch === 'function') {
      await reaction.fetch().catch(() => null);
    }
    let message = reaction?.message;
    if (message?.partial && typeof message.fetch === 'function') {
      message = await message.fetch().catch(() => null);
    }
    return message;
  }

  async findPostedMessage(targetChannel, sourceMessageId) {
    const recent = await targetChannel.messages?.fetch?.({ limit: 100 }).catch(() => null);
    const rows = recent?.values ? [...recent.values()] : [];
    return rows.find((candidate) => candidate.embeds?.some((embed) => String(embed.footer?.text || '').includes(`${STARBOARD_MARKER}${sourceMessageId}`))) || null;
  }

  async handleReaction(reaction, user, config, client) {
    const starboard = config?.starboard;
    if (config?.enabled === false || starboard?.enabled === false) return { handled: false, reason: 'disabled' };
    if (user?.bot || user?.system) return { handled: false, reason: 'bot' };
    if (reaction?.emoji?.name !== '⭐') return { handled: false, reason: 'not_star' };

    const message = await this.resolveReaction(reaction);
    if (!message?.guild || !message.id) return { handled: false, reason: 'missing_message' };
    if (message.author?.bot || message.author?.system) return { handled: false, reason: 'bot_message' };
    if (config?.guildId && String(message.guild.id) !== String(config.guildId)) return { handled: false, reason: 'wrong_guild' };

    const targetChannelId = isValidSnowflake(starboard?.channelId) ? String(starboard.channelId) : DEFAULT_STARBOARD_CHANNEL_ID;
    if (String(message.channelId) === targetChannelId) return { handled: false, reason: 'starboard_channel' };

    const key = messageKey(message.guild.id, message.id);
    const pending = this.inFlight.get(key);
    if (pending) {
      await pending.catch(() => {});
      return this.handleReaction(reaction, user, config, client);
    }
    let release;
    const lock = new Promise((resolve) => { release = resolve; });
    this.inFlight.set(key, lock);
    try {
      await this.load();
    const threshold = Math.min(100, Math.max(2, Number(starboard?.threshold) || DEFAULT_STARBOARD_THRESHOLD));
    const starReaction = message.reactions?.cache?.get?.('⭐') || reaction;
    const count = Math.max(0, Number(starReaction?.count) || 0);
    let entry = this.entries.get(key) || null;

    const targetChannel = await client?.channels?.fetch?.(targetChannelId).catch(() => null);
    if (!targetChannel) return { handled: false, reason: 'missing_starboard_channel' };

    if (!entry) {
      const existing = await this.findPostedMessage(targetChannel, message.id);
      if (existing) {
        entry = {
          guildId: String(message.guild.id),
          sourceChannelId: String(message.channelId),
          sourceMessageId: String(message.id),
          starboardMessageId: String(existing.id),
          count,
        };
        this.entries.set(key, entry);
      }
    }

    if (count < threshold) {
      if (entry) {
        const posted = await targetChannel.messages?.fetch?.(entry.starboardMessageId).catch(() => null);
        if (posted?.delete) await posted.delete().catch(() => {});
        this.entries.delete(key);
        await this.save();
        return { handled: true, removed: true, count };
      }
      return { handled: true, belowThreshold: true, count };
    }

    const embed = buildStarboardEmbed(message, count, message.channel?.name || message.channelId);
    if (entry) {
      const posted = await targetChannel.messages?.fetch?.(entry.starboardMessageId).catch(() => null);
      if (posted?.edit) {
        await posted.edit({ embeds: [embed], allowedMentions: { parse: [] } });
        entry.count = count;
        await this.save();
        return { handled: true, updated: true, count };
      }
      this.entries.delete(key);
    }

    if (typeof targetChannel.send !== 'function') return { handled: false, reason: 'cannot_send' };
    const sent = await targetChannel.send({
      content: `⭐ **${count}** <#${message.channelId}>`,
      embeds: [embed],
      allowedMentions: { parse: [] },
    });
    this.entries.set(key, {
      guildId: String(message.guild.id),
      sourceChannelId: String(message.channelId),
      sourceMessageId: String(message.id),
      starboardMessageId: String(sent.id),
      count,
    });
    await this.save();
    return { handled: true, posted: true, count };
    } finally {
      release();
      if (this.inFlight.get(key) === lock) this.inFlight.delete(key);
    }
  }

  async handleMessageDelete(message, client, config) {
    if (!message?.guild?.id || !message?.id) return false;
    const key = messageKey(message.guild.id, message.id);
    const entry = this.entries.get(key);
    if (!entry) return false;
    const channelId = config?.starboard?.channelId || DEFAULT_STARBOARD_CHANNEL_ID;
    const channel = await client?.channels?.fetch?.(channelId).catch(() => null);
    const posted = await channel?.messages?.fetch?.(entry.starboardMessageId).catch(() => null);
    if (posted?.delete) await posted.delete().catch(() => {});
    this.entries.delete(key);
    await this.save();
    return true;
  }
}
