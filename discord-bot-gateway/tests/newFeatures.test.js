import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../scripts/cloudflare-proxy-worker.js';
import { ApexBotSync, defaultBotConfig, mergeBotConfig } from '../src/apexSync.js';
import { buildEmbedContext, updateAutoEmbeds } from '../src/autoEmbeds.js';
import { handleAutoReactions, isWlMessage } from '../src/autoReact.js';
import { MemberCounter, countHumans, DEFAULT_MEMBER_COUNT_CHANNEL_ID } from '../src/memberCounter.js';
import { StarboardHandler, DEFAULT_STARBOARD_CHANNEL_ID, DEFAULT_STARBOARD_THRESHOLD } from '../src/starboard.js';
import { AUTOMOD_DATABASE_SIZE, findBlockedWord } from '../src/safety.js';
import { getLevelProgress, LevelingHandler } from '../src/leveling.js';

const GUILD_ID = '1530341352905379910';
const USER_ID = '222222222222222222';
const CHANNEL_ID = '333333333333333333';

 test('W/L variants are detected without matching ordinary words, and configured W/F/L emojis react in order', async () => {
  for (const text of ['W/L', 'w-l', 'W / L', 'w - l', 'wl', 'W L', 'w or l', 'W\\L', 'This was a W—L', 'w & l', 'W___L', 'W .. L', 'w+++l', 'w\u200b/\u200bL']) {
    assert.equal(isWlMessage(text), true, text);
  }
  for (const text of ['winner', 'wallet', 'well played']) assert.equal(isWlMessage(text), false, text);

  const added = [];
  const sync = { stats: { reactionsAdded: 0 } };
  const message = {
    channelId: CHANNEL_ID,
    content: 'W/L',
    author: { bot: false },
    async react(emoji) { added.push(emoji); },
  };
  const result = await handleAutoReactions(message, {
    enabled: true,
    autoReact: { enabled: false, wflEnabled: true, wflEmojis: ['🟩', '🟨', '🟥'], rules: [] },
  }, sync);
  assert.deepEqual(added, ['🟩', '🟨', '🟥']);
  assert.equal(result.totalAdded, 3);
  assert.equal(sync.stats.reactionsAdded, 3);

  const noChoice = await handleAutoReactions({ ...message, async react() { throw new Error('No emoji should be guessed'); } }, {
    enabled: true,
    autoReact: { enabled: false, wflEnabled: true, wflEmojis: [], rules: [] },
  }, { stats: { reactionsAdded: 0 } });
  assert.equal(noChoice.totalAdded, 0);
});

test('human member counter excludes bots and renames the configured channel', async () => {
  const members = new Map([
    ['1', { user: { bot: false } }],
    ['2', { user: { bot: true } }],
    ['3', { user: { bot: false } }],
  ]);
  const renamed = [];
  const channel = {
    name: 'members-1',
    async setName(name, reason) { renamed.push({ name, reason }); this.name = name; },
  };
  const guild = {
    id: GUILD_ID,
    members: {
      cache: members,
      async fetch() { return members; },
    },
  };
  const counter = new MemberCounter({
    client: { channels: { async fetch(id) { assert.equal(id, DEFAULT_MEMBER_COUNT_CHANNEL_ID); return channel; } } },
    debounceMs: 60_000,
    logger: { info() {}, warn() {} },
  });
  assert.equal(countHumans(members), 2);
  assert.equal(await counter.refreshGuild(guild), 2);
  assert.equal(counter.getCount(GUILD_ID), 2);
  assert.equal(await counter.flushRename(GUILD_ID), true);
  assert.equal(renamed[0].name, 'members-2');
  counter.stop();
});

test('starboard posts on the fifth star, updates the post, and removes it below threshold', async () => {
  assert.equal(DEFAULT_STARBOARD_CHANNEL_ID, '1531181687415771288');
  assert.equal(DEFAULT_STARBOARD_THRESHOLD, 5);
  const postedMessages = new Map();
  const sends = [];
  const edits = [];
  const deletes = [];
  const targetChannel = {
    messages: {
      async fetch(input) {
        if (typeof input === 'object') return new Map(postedMessages);
        return postedMessages.get(String(input)) || null;
      },
    },
    async send(payload) {
      const sent = {
        id: '444444444444444444',
        payload,
        async edit(next) { edits.push(next); this.payload = next; },
        async delete() { deletes.push(this.id); postedMessages.delete(this.id); },
      };
      postedMessages.set(sent.id, sent);
      sends.push(payload);
      return sent;
    },
  };
  const message = {
    id: '555555555555555555',
    channelId: CHANNEL_ID,
    guild: { id: GUILD_ID },
    channel: { name: 'general' },
    author: { id: USER_ID, username: 'Player', bot: false },
    content: 'A helpful message',
    createdTimestamp: 1_700_000_000_000,
    reactions: { cache: new Map() },
  };
  let starCount = 4;
  message.reactions.cache.set('⭐', { get count() { return starCount; } });
  const reaction = { emoji: { name: '⭐' }, message };
  const client = { channels: { async fetch(id) { assert.equal(id, DEFAULT_STARBOARD_CHANNEL_ID); return targetChannel; } } };
  const config = {
    enabled: true,
    guildId: GUILD_ID,
    starboard: { enabled: true, channelId: DEFAULT_STARBOARD_CHANNEL_ID, threshold: 5 },
  };
  const handler = new StarboardHandler({ statePath: null, logger: { info() {}, warn() {} } });

  const below = await handler.handleReaction(reaction, { bot: false }, config, client);
  assert.equal(below.belowThreshold, true);
  assert.equal(sends.length, 0);

  starCount = 5;
  const [created, concurrent] = await Promise.all([
    handler.handleReaction(reaction, { bot: false }, config, client),
    handler.handleReaction(reaction, { bot: false }, config, client),
  ]);
  assert.ok(created.posted || concurrent.posted);
  assert.equal(sends.length, 1);
  assert.equal(edits.length, 1);
  assert.equal(sends[0].embeds[0].description, 'A helpful message');

  starCount = 6;
  const updated = await handler.handleReaction(reaction, { bot: false }, config, client);
  assert.equal(updated.updated, true);
  assert.equal(edits.length, 2);
  assert.match(edits[1].embeds[0].footer.text, /6 ⭐/);

  starCount = 4;
  const removed = await handler.handleReaction(reaction, { bot: false }, config, client);
  assert.equal(removed.removed, true);
  assert.deepEqual(deletes, ['444444444444444444']);
});

test('auto-embed placeholders update bot-authored targets and keep mentions disabled', async () => {
  let edited = null;
  const target = {
    author: { id: '999999999999999999' },
    content: 'Members: {{humanMembers}} · {{customLine}}',
    embeds: [{ toJSON: () => ({ title: '{{serverName}}', description: 'Updated {{updatedAt}}' }) }],
    async edit(payload) { edited = payload; },
  };
  const channel = { messages: { async fetch(id) { assert.equal(id, '888888888888888888'); return target; } } };
  const client = {
    user: { id: '999999999999999999' },
    channels: { async fetch(id) { assert.equal(id, '777777777777777777'); return channel; } },
  };
  const result = await updateAutoEmbeds(client, {
    enabled: true,
    autoEmbeds: { enabled: true, targets: [{ id: 'target', channelId: '777777777777777777', messageId: '888888888888888888', enabled: true }] },
  }, { humanMembers: '42', serverName: 'APEX', updatedAt: 'just now' }, { warn() {} });
  assert.equal(result.updated, 1);
  assert.equal(edited.content, 'Members: 42 · {{customLine}}');
  assert.equal(edited.embeds[0].title, 'APEX');
  assert.equal(edited.embeds[0].description, 'Updated just now');
  assert.deepEqual(edited.allowedMentions, { parse: [] });
});

test('level XP progression has no level cap and persists safely through the sync API', async () => {
  assert.deepEqual(getLevelProgress(0), { level: 0, currentXp: 0, neededXp: 100, progress: 0 });
  assert.equal(getLevelProgress(100).level, 1);
  assert.equal(getLevelProgress(250).level, 2);
  const huge = getLevelProgress(Number.MAX_SAFE_INTEGER);
  assert.ok(huge.level > 1_000_000);
  assert.ok(huge.currentXp >= 0 && huge.currentXp < huge.neededXp);

  const saved = [];
  const sync = {
    stats: {},
    async loadLevelState(id) { assert.equal(id, GUILD_ID); return { users: {} }; },
    async saveLevelState(id, users) { saved.push({ id, users }); return true; },
    queueLog() {},
  };
  const levels = new LevelingHandler({ sync, random: () => 0, logger: { info() {}, warn() {} } });
  const announcements = [];
  const config = {
    ...defaultBotConfig(),
    guildId: GUILD_ID,
    leveling: { enabled: true, xpMin: 100, xpMax: 100, xpCooldownSeconds: 0 },
  };
  const message = {
    guild: { id: GUILD_ID },
    channelId: CHANNEL_ID,
    channel: { async send(payload) { announcements.push(payload); } },
    author: { id: USER_ID, username: 'Player', bot: false },
    content: 'hello',
  };
  const result = await levels.handleMessage(message, config, { channels: { fetch: async () => null } });
  assert.equal(result.awarded, true);
  assert.equal(result.xpEarned, 100);
  assert.equal(result.level, 1);
  assert.equal(result.leveledUp, true);
  assert.equal(sync.stats.levelXpAwarded, 100);
  assert.equal(sync.stats.levelUps, 1);
  assert.equal(announcements.length, 1);
  assert.equal(await levels.save(), true);
  assert.equal(saved[0].id, GUILD_ID);
  assert.equal(saved[0].users[USER_ID].xp, 100);
  assert.equal(levels.getRank(GUILD_ID, USER_ID).rank, 1);
});

test('leveling pauses rather than replacing saved data when the Worker is unavailable', async () => {
  const levels = new LevelingHandler({
    sync: { async loadLevelState() { return null; } },
    logger: { info() {}, warn() {} },
  });
  const result = await levels.handleMessage({
    guild: { id: GUILD_ID },
    channelId: CHANNEL_ID,
    author: { id: USER_ID, bot: false },
    content: 'hello',
  }, { enabled: true, guildId: GUILD_ID, leveling: { enabled: true } }, null);
  assert.equal(result.awarded, false);
  assert.equal(result.reason, 'storage_unavailable');
  assert.equal(levels.loaded, false);
});

test('multilingual automod database loads 20k+ words and recognizes slang evasion variants', () => {
  assert.ok(AUTOMOD_DATABASE_SIZE >= 20_000);
  assert.equal(findBlockedWord('ѕһ1t'), 'shit');
  assert.equal(findBlockedWord('sk1bidi-toilet'), 'skibidi');
  assert.equal(findBlockedWord('ordinary clean words'), null);
  assert.equal(findBlockedWord('skibidi toilet', [], { blockInternetSlop: false }), null);
});

test('Worker stores and returns sanitized persistent level data behind the bot secret', async () => {
  const secret = '0123456789abcdef0123456789abcdef';
  const env = { DISCORD_BOT_SECRET: secret };
  const url = 'https://worker.example/discord-bot/levels';
  const denied = await worker.fetch(new Request(`${url}?guildId=${GUILD_ID}`, { headers: { 'X-Bot-Secret': 'wrong-secret-0000' } }), env, {});
  assert.equal(denied.status, 401);

  const posted = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Bot-Secret': secret },
    body: JSON.stringify({
      guildId: GUILD_ID,
      users: {
        [USER_ID]: { xp: 1234, messages: 45, lastAwardAt: 1_700_000_000_000 },
        invalid: { xp: 99, messages: 2, lastAwardAt: 1 },
      },
    }),
  }), env, {});
  assert.equal(posted.status, 200);
  assert.equal((await posted.json()).users, 1);

  const fetched = await worker.fetch(new Request(`${url}?guildId=${GUILD_ID}`, { headers: { 'X-Bot-Secret': secret } }), env, {});
  assert.equal(fetched.status, 200);
  const body = await fetched.json();
  assert.equal(body.users[USER_ID].xp, 1234);
  assert.equal(body.users.invalid, undefined);
});

 test('new defaults preserve the requested Discord destinations', () => {
  const config = mergeBotConfig({});
  assert.equal(config.guildId, GUILD_ID);
  assert.equal(config.loggingChannelId, '1530396596183765103');
  assert.equal(config.memberCountChannelId, '1530530387095326820');
  assert.equal(config.starboard.channelId, DEFAULT_STARBOARD_CHANNEL_ID);
  assert.equal(config.starboard.threshold, 5);
  assert.deepEqual(config.autoReact.wflEmojis, ['🇼', '🇫', '🇱']);
  assert.deepEqual(config.autoEmbeds.targets.map(({ channelId, messageId }) => [channelId, messageId]), [
    ['1530347147885674589', '1530511326005166263'],
    ['1530347093045149917', '1530515936581517443'],
    ['1530347545547636796', '1530384554425192569'],
    ['1530351986879238154', '1530382920433406064'],
  ]);
});

test('ApexBotSync reads and writes level state through its authenticated Worker API', async () => {
  const calls = [];
  const sync = new ApexBotSync({
    apexDbUrl: 'https://worker.example/',
    botSecret: 'secret-secret-secret-123',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return new Response(JSON.stringify({ users: { [USER_ID]: { xp: 88, messages: 6, lastAwardAt: 1 } } }), { status: 200 });
    },
  });
  const state = await sync.loadLevelState(GUILD_ID);
  assert.equal(state.users[USER_ID].xp, 88);
  assert.equal(calls[0].url, `https://worker.example/discord-bot/levels?guildId=${GUILD_ID}`);
  assert.equal(calls[0].options.headers['X-Bot-Secret'], 'secret-secret-secret-123');

  assert.equal(await sync.saveLevelState(GUILD_ID, { [USER_ID]: { xp: 99 } }), true);
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(JSON.parse(calls[1].options.body).guildId, GUILD_ID);
});
