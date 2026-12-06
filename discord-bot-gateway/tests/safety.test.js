import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SlidingWindowLimiter,
  containsDiscordInvite,
  defangUrl,
  findBlockedWord,
  isStaffOrExempt,
  isValidSnowflake,
  looksLikeScamOrPhish,
  scrubReply,
} from '../src/safety.js';

test('validates Discord snowflakes strictly', () => {
  assert.equal(isValidSnowflake('123456789012345678'), true);
  assert.equal(isValidSnowflake('999'), false);
  assert.equal(isValidSnowflake('abc123456789012345'), false);
});

test('scrubs @everyone, @here, role pings, and defangs URLs in logs', () => {
  const scrubbed = scrubReply('Hello @everyone and @here <@&123456789012345678>');
  assert.ok(!scrubbed.includes('@everyone'));
  assert.ok(!scrubbed.includes('@here'));
  assert.ok(!scrubbed.includes('<@&123456789012345678>'));

  const defanged = defangUrl('claim https://evil-nitro.example/gift now');
  assert.equal(defanged, 'claim hxxps://evil-nitro.example/gift now');
});

test('exempts bots, server owner, staff permissions, and exempt roles', () => {
  assert.equal(isStaffOrExempt({ user: { bot: true }, id: '1' }).exempt, true);
  assert.equal(isStaffOrExempt({ id: '99', user: { id: '99' }, guild: { ownerId: '99' } }).exempt, true);
  assert.equal(
    isStaffOrExempt({
      id: '50',
      user: { id: '50' },
      guild: { ownerId: '99' },
      permissions: { has: (p) => p === 'ManageMessages' },
    }).exempt,
    true
  );
  assert.equal(
    isStaffOrExempt(
      {
        id: '51',
        user: { id: '51' },
        guild: { ownerId: '99' },
        roles: ['111111111111111111', '222222222222222222'],
      },
      ['222222222222222222']
    ).exempt,
    true
  );
  assert.equal(
    isStaffOrExempt({
      id: '52',
      user: { id: '52' },
      guild: { ownerId: '99' },
      permissions: { has: () => false },
      roles: ['111111111111111111'],
    }).exempt,
    false
  );
});

test('detects scam/phish links, discord invites, and blocked words without flagging legitimate wiki links', () => {
  assert.equal(looksLikeScamOrPhish('free nitro https://dlscord-gift.com/claim'), true);
  assert.equal(looksLikeScamOrPhish('Check https://apexballvalueswiki.github.io/values for prices!'), false);
  assert.equal(containsDiscordInvite('Join discord.gg/abc123 now'), true);
  assert.equal(containsDiscordInvite('I traded a shiny ball'), false);
  assert.equal(findBlockedWord('hey click badsite here', ['badsite', 'scamword']), 'badsite');
  assert.equal(findBlockedWord('nice trade!', ['badsite']), null);
});

test('built-in automod catches profanity/explicit-content leetspeak and separator evasions without substring false positives', () => {
  assert.equal(findBlockedWord('sh1t'), 'shit');
  assert.equal(findBlockedWord("f'uc-"), 'fuc');
  assert.equal(findBlockedWord('s3x'), 'sex');
  assert.equal(findBlockedWord('s h i t'), 'shit');
  assert.equal(findBlockedWord('shiiiit'), 'shit');
  assert.equal(findBlockedWord('classic assistant in Essex'), null);
  assert.equal(findBlockedWord('clean chat and a unit value'), null);
});

test('SlidingWindowLimiter tracks counts within window cleanly', () => {
  const limiter = new SlidingWindowLimiter();
  assert.equal(limiter.record('u1', 5000, 1000), 1);
  assert.equal(limiter.record('u1', 5000, 2000), 2);
  assert.equal(limiter.record('u1', 5000, 3000), 3);
  assert.equal(limiter.record('u1', 5000, 9000), 1);
});
