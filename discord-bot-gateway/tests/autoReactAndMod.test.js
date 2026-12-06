import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBotConfig } from '../src/apexSync.js';
import { handleAutoReactions } from '../src/autoReact.js';
import { ModerationHandler } from '../src/moderation.js';

test('moderates scam links and rapid spam while strictly exempting staff', async () => {
  const mod = new ModerationHandler();
  const base = defaultBotConfig();
  const cfg = {
    ...base,
    modLogChannelId: '222222222222222222',
    moderation: {
      ...base.moderation,
      enabled: true,
      blockScamLinks: true,
      blockDiscordInvites: true,
      blockedWords: ['badscam'],
      maxMentions: 3,
      spamMaxMessages: 3,
      spamWindowSeconds: 5,
    },
  };

  const sync = { stats: { modActions: 0 }, queueLog() {} };
  let deleted = false;
  let timedOut = false;
  let modLogPayload = null;
  const client = {
    channels: {
      async fetch() {
        return { async send(payload) { modLogPayload = payload; } };
      },
    },
  };

  const scamRes = await mod.handleMessage(
    {
      channelId: '111111111111111111',
      channel: { name: 'general' },
      content: 'claim free nitro https://dlscord.com/gift',
      author: { id: '999', tag: 'spammer#1' },
      member: {
        id: '999',
        user: { id: '999' },
        guild: { ownerId: '1' },
        permissions: { has: () => false },
        moderatable: true,
        async timeout() {
          timedOut = true;
        },
      },
      async delete() {
        deleted = true;
      },
    },
    cfg,
    sync,
    client,
    10_000
  );

  assert.equal(scamRes.moderated, true);
  assert.equal(scamRes.violation.rule, 'scam_phish');
  assert.equal(deleted, true);
  assert.equal(timedOut, true);
  assert.equal(sync.stats.modActions, 1);
  const moderationEmbed = modLogPayload.embeds[0];
  assert.equal(moderationEmbed.color, 0xef4444);
  assert.ok(moderationEmbed.fields.every((field) => field.inline === false));
  assert.match(moderationEmbed.fields[3].value, /🟢 Deleted/);
  assert.match(moderationEmbed.fields[3].value, /🔴 Timed out/);

  // Staff member posting discord.gg invite is never moderated
  const staffRes = await mod.handleMessage(
    {
      channelId: '111111111111111111',
      content: 'Join our partner discord.gg/apex',
      author: { id: '2', tag: 'mod#1' },
      member: {
        id: '2',
        user: { id: '2' },
        guild: { ownerId: '1' },
        permissions: { has: (p) => p === 'Administrator' },
      },
      async delete() {
        throw new Error('Should never delete staff messages');
      },
    },
    cfg,
    sync,
    null,
    11_000
  );
  assert.equal(staffRes.moderated, false);
});

test('auto-reacts with configured emojis and creates discussion thread when enabled', async () => {
  const cfg = {
    enabled: true,
    autoReact: {
      enabled: true,
      rules: [
        {
          id: 'suggestions',
          channelId: '123456789012345678',
          emojis: ['👍', '👎'],
          keywordFilter: '',
          createThread: true,
          threadNamePrefix: 'Suggestion',
          enabled: true,
        },
      ],
    },
  };

  const added = [];
  let threadTitle = '';
  const sync = { stats: { reactionsAdded: 0 } };
  const res = await handleAutoReactions(
    {
      channelId: '123456789012345678',
      content: 'Add a shiny trade filter!',
      author: { bot: false, username: 'PlayerOne' },
      async react(e) {
        added.push(e);
      },
      async startThread(opts) {
        threadTitle = opts.name;
      },
    },
    cfg,
    sync
  );

  assert.equal(res.reacted, true);
  assert.deepEqual(added, ['👍', '👎']);
  assert.equal(res.threadCreated, true);
  assert.match(threadTitle, /^Suggestion:/);
  assert.equal(sync.stats.reactionsAdded, 2);
});
