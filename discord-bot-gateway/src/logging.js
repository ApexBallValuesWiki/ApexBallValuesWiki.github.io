import { isValidSnowflake } from './safety.js';

export const DEFAULT_LOGGING_CHANNEL_ID = '1530396596183765103';

export async function sendBotLog(client, config, payload) {
  if (!client?.channels?.fetch) return false;
  const channelIds = [...new Set([config?.loggingChannelId, DEFAULT_LOGGING_CHANNEL_ID].filter(isValidSnowflake))];
  for (const channelId of channelIds) {
    try {
      const channel = await client.channels.fetch(channelId).catch(() => null);
      if (!channel || typeof channel.send !== 'function') continue;
      await channel.send({
        ...payload,
        allowedMentions: { parse: [] },
      });
      return true;
    } catch {
      // Try the fixed requested channel if a custom dashboard channel is invalid.
    }
  }
  return false;
}
