import test from 'node:test';
import assert from 'node:assert/strict';
import { HoneypotHandler } from '../src/honeypot.js';
import { defaultBotConfig } from '../src/apexSync.js';

const TRAP_CHANNEL_ID = '111111111111111111';
const MOD_LOG_CHANNEL_ID = '222222222222222222';

function makeConfig(overrides = {}) {
  const base = defaultBotConfig();
  return {
    ...base,
    loggingChannelId: MOD_LOG_CHANNEL_ID,
    modLogChannelId: MOD_LOG_CHANNEL_ID,
    honeypot: {
      ...base.honeypot,
      enabled: true,
      channelId: TRAP_CHANNEL_ID,
      mode: 'kick_dm',
      exemptRoleIds: ['333333333333333333'],
      ...overrides,
    },
  };
}

function makeFakeMessage({
  channelId = TRAP_CHANNEL_ID,
  userId = '444444444444444444',
  bot = false,
  ownerId = '999999999999999999',
  staffPerm = false,
  roles = [],
  dmThrows = false,
  content = 'Free nitro at https://dlscord-app.example/claim',
  callLog = [],
} = {}) {
  const modMessages = [];
  const fakeMember = {
    id: userId,
    guild: { id: '555555555555555555', name: 'APEX Server', ownerId },
    user: {
      id: userId,
      tag: 'compromised#0001',
      bot,
      async send(payload) {
        if (dmThrows) throw new Error('50007 Cannot send messages to this user');
        callLog.push({ step: 'dm', payload });
      },
    },
    permissions: {
      has(perm) {
        return staffPerm && perm === 'ManageMessages';
      },
    },
    roles,
    kickable: true,
    bannable: true,
    moderatable: true,
    async kick(reason) {
      callLog.push({ step: 'kick', reason });
    },
    async ban(opts) {
      callLog.push({ step: 'ban', opts });
    },
    async timeout(ms, reason) {
      callLog.push({ step: 'timeout', ms, reason });
    },
  };

  const client = {
    channels: {
      async fetch(id) {
        if (id === MOD_LOG_CHANNEL_ID) {
          return {
            async send(payload) {
              callLog.push({ step: 'modLog', payload });
              modMessages.push(payload);
            },
          };
        }
        return null;
      },
    },
  };

  const sync = {
    stats: { honeypotTriggers: 0 },
    queued: [],
    queueLog(entry) {
      callLog.push({ step: 'workerLog', entry });
      this.queued.push(entry);
    },
    async flushLogs() {
      callLog.push({ step: 'flushLogs' });
    },
  };

  const message = {
    channelId,
    channel: { name: 'honeypot-trap' },
    content,
    guild: fakeMember.guild,
    author: fakeMember.user,
    member: fakeMember,
    async delete() {
      callLog.push({ step: 'delete' });
    },
  };

  return { message, client, sync, modMessages };
}

test('deletes trap message, sends DM before kicking, and writes a minimal User ID/action-time audit card', async () => {
  const handler = new HoneypotHandler();
  const callLog = [];
  const { message, client, sync, modMessages } = makeFakeMessage({ callLog });
  const res = await handler.handleMessage(message, makeConfig(), sync, client);

  assert.equal(res.triggered, true);
  assert.equal(res.deleted, true);
  assert.equal(res.dmSent, true);
  assert.equal(res.actionExecuted, 'kicked');

  // Strict ordering: delete -> DM -> kick -> modLog -> workerLog
  const steps = callLog.map((c) => c.step);
  assert.ok(steps.indexOf('delete') < steps.indexOf('dm'));
  assert.ok(steps.indexOf('dm') < steps.indexOf('kick'));
  assert.ok(steps.indexOf('kick') < steps.indexOf('modLog'));

  const dmStep = callLog.find((c) => c.step === 'dm');
  assert.match(dmStep.payload.embeds[0].title, /Honeypot/i);
  assert.match(dmStep.payload.embeds[0].description, /2FA|password/i);

  const auditEmbed = modMessages[0].embeds[0];
  assert.deepEqual(auditEmbed.fields.map((field) => field.name), ['User ID', 'Action Executed At']);
  assert.ok(auditEmbed.fields.every((field) => field.inline === false));
  assert.equal(auditEmbed.fields[0].value, '444444444444444444');
  assert.match(auditEmbed.fields[1].value, /^<t:\d+:F>$/);
  assert.equal(JSON.stringify(auditEmbed).includes('Excerpt'), false);
  assert.equal(JSON.stringify(sync.queued[0]).includes('Free nitro'), false);
  assert.equal(sync.stats.honeypotTriggers, 1);
  assert.equal(sync.queued[0].dmSent, true);
});

test('still kicks cleanly if target has DMs disabled', async () => {
  const handler = new HoneypotHandler();
  const callLog = [];
  const { message, client, sync } = makeFakeMessage({ callLog, dmThrows: true });
  const res = await handler.handleMessage(message, makeConfig(), sync, client);

  assert.equal(res.triggered, true);
  assert.equal(res.dmSent, false);
  assert.equal(res.actionExecuted, 'kicked');
  assert.equal(sync.queued[0].dmSent, false);
});

test('never triggers on bots, guild owner, staff, exempt roles, or non-honeypot channels', async () => {
  const handler = new HoneypotHandler();
  const cfg = makeConfig();

  for (const opts of [
    { bot: true },
    { userId: '999999999999999999', ownerId: '999999999999999999' },
    { staffPerm: true },
    { roles: ['333333333333333333'] },
    { channelId: '888888888888888888' },
  ]) {
    const callLog = [];
    const { message, client, sync } = makeFakeMessage({ ...opts, callLog });
    const res = await handler.handleMessage(message, cfg, sync, client);
    assert.equal(res.triggered, false);
    assert.equal(callLog.length, 0);
  }
});

test('suppresses duplicate kick/DM when a hijacked account sends rapid burst messages in #honeypot', async () => {
  const handler = new HoneypotHandler();
  const cfg = makeConfig();
  const callLog1 = [];
  const first = makeFakeMessage({ callLog: callLog1, userId: '777777777777777777' });
  const r1 = await handler.handleMessage(first.message, cfg, first.sync, first.client);
  assert.equal(r1.actionExecuted, 'kicked');

  const callLog2 = [];
  const second = makeFakeMessage({ callLog: callLog2, userId: '777777777777777777' });
  const r2 = await handler.handleMessage(second.message, cfg, second.sync, second.client);
  assert.equal(r2.duplicateSuppressed, true);
  assert.deepEqual(callLog2.map((c) => c.step), ['delete']);
});
