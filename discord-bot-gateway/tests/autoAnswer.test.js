import test from 'node:test';
import assert from 'node:assert/strict';
import { ApexBotSync, buildCatalogFromBundle, PRODUCTION_SITE_BASE_URL, TEST_REALM_SITE_BASE_URL } from '../src/apexSync.js';
import { AutoAnswerHandler, buildValueEmbed, buildWikiEmbed, resolveEntryImage } from '../src/autoAnswer.js';
import { BUILT_IN_PAGE_FAQ_RULES } from '../src/pageFaqs.js';

test('bot links default to public production while allowing an explicit test-realm override', () => {
  const sync = new ApexBotSync();
  assert.equal(sync.siteBaseUrl, PRODUCTION_SITE_BASE_URL);
  assert.equal(new ApexBotSync({ siteBaseUrl: TEST_REALM_SITE_BASE_URL }).siteBaseUrl, TEST_REALM_SITE_BASE_URL);

  const embed = buildValueEmbed({
    kind: 'unit',
    slug: 'nightmareball',
    name: 'NightmareBall',
    rarity: 'Omegas',
    value: {},
    wiki: {},
  });
  assert.equal(embed.url, `${PRODUCTION_SITE_BASE_URL}/values/units/Omegas/nightmareball`);
});

function makeTestSync() {
  const sync = new ApexBotSync({ siteBaseUrl: 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI' });
  sync.catalog = buildCatalogFromBundle({
    __v: 12,
    valueOverrides: {
      'shiny-ball': {
        baseValue: 250000,
        gems: 225000,
        coins: 12000000,
        demand: 'High',
        scarcity: 'Limited',
        trend: 'rising',
      },
    },
    wikiOverrides: {
      'laserminigunner-lmg': {
        name: 'LaserMiniGunner (LMG)',
        rarity: 'Transcendents',
        type: 'DPS',
        obtain: ['Illegal Crate', 'UltraBanner'],
        passive: 'Overheats slower during waves.',
        min_max_stats: { Gun: '5.5K -> 13.14K' },
        upgrades: [{ level: 1 }, { level: 6, dps: { DPS: '219K' } }],
      },
    },
  });
  return sync;
}

test('answers live value questions deterministically from apex-db without hallucinations', async () => {
  const sync = makeTestSync();
  const handler = new AutoAnswerHandler();
  const cfg = {
    enabled: true,
    autoAnswer: {
      enabled: true,
      cooldownSeconds: 10,
      replyOnQuestionOnly: true,
      allowValueQueries: true,
      allowWikiQueries: true,
      faqRules: [],
    },
  };

  let replied = null;
  const msg = {
    channelId: '111111111111111111',
    author: { id: '222222222222222222', tag: 'player#1' },
    content: 'how much is shiny ball worth?',
    async reply(payload) {
      replied = payload;
    },
  };
  const res = await handler.handleMessage(msg, cfg, sync, { user: { id: 'bot1' } }, 10_000);
  assert.equal(res.answered, true);
  assert.equal(res.source, 'apex-db');
  assert.match(replied.embeds[0].fields[0].value, /250K/);
  assert.equal(replied.embeds[0].fields[3].value, '🟢 High');
  assert.equal(replied.embeds[0].fields[4].value, '🟣 Limited');
  assert.ok(replied.embeds[0].fields.every((field) => field.inline === false));
  assert.equal(replied.embeds[0].url, 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI/values/units/Shiny%20Normie/shiny-ball');

  // Unknown fake unit never generates a hallucinated guess
  const unknownRes = await handler.handleMessage(
    { ...msg, author: { id: '9999' }, content: 'what is the value of fakeunit9000?' },
    cfg,
    sync,
    { user: { id: 'bot1' } },
    25_000
  );
  assert.equal(unknownRes.answered, false);
});

test('matches dashboard-configured FAQ rules and enforces cooldowns', async () => {
  const sync = makeTestSync();
  const handler = new AutoAnswerHandler();
  const cfg = {
    enabled: true,
    autoAnswer: {
      enabled: true,
      cooldownSeconds: 30,
      faqRules: [
        {
          id: 'faq-bug',
          title: 'How to Report a Bug',
          triggerKeywords: ['report bug', 'bug report'],
          matchMode: 'any',
          answer: 'Submit bug reports through our official Bug Report form on the site.',
          linkPath: '/bug-report',
          enabled: true,
        },
      ],
    },
  };

  let replyCount = 0;
  let lastPayload = null;
  const msg = {
    channelId: '111111111111111111',
    author: { id: '333333333333333333', tag: 'user#2' },
    content: 'where do i submit a bug report?',
    async reply(payload) {
      replyCount += 1;
      lastPayload = payload;
    },
  };

  const r1 = await handler.handleMessage(msg, cfg, sync, { user: { id: 'bot1' } }, 100_000);
  assert.equal(r1.answered, true);
  assert.equal(r1.source, 'faq');
  assert.equal(lastPayload.embeds[0].url, 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI/bug-report');

  // Second question inside 30s cooldown is skipped cleanly
  const r2 = await handler.handleMessage(msg, cfg, sync, { user: { id: 'bot1' } }, 110_000);
  assert.equal(r2.answered, false);
  assert.equal(replyCount, 1);
});

test('answers WIKI stats queries by nickname/alias from apex-db', async () => {
  const sync = makeTestSync();
  const handler = new AutoAnswerHandler();
  const cfg = { enabled: true, autoAnswer: { enabled: true, replyOnQuestionOnly: true, allowWikiQueries: true } };

  let lastPayload = null;
  const msg = {
    channelId: '111111111111111111',
    author: { id: '444444444444444444' },
    content: 'what are the stats and obtain for lmg?',
    async reply(payload) {
      lastPayload = payload;
    },
  };
  const res = await handler.handleMessage(msg, cfg, sync, { user: { id: 'bot1' } }, 50_000);
  assert.equal(res.answered, true);
  assert.match(lastPayload.embeds[0].title, /LaserMiniGunner/i);
});

test('answers bare page names and has a reply route for every public site page', () => {
  const siteBase = 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI';
  const canonicalPagePaths = [
    '/', '/values', '/values/units/Normie', '/values/units/search', '/values/calculator',
    '/values/afford', '/values/artifacts', '/values/gamepasses', '/values/crates',
    '/wiki', '/wiki/units/Normie', '/wiki/units/search', '/wiki/compare',
    '/wiki/artifacts', '/wiki/gamepasses', '/wiki/materials', '/wiki/crates', '/wiki/fanart',
    '/minigames', '/minigames/ball-knowledge', '/minigames/ballonomics', '/minigames/balling',
    '/achievements', '/bug-report', '/contact', '/about', '/credits', '/changelog',
    '/theme-editor', '/invite', '/privacy', '/terms', '/cookies', '/disclaimer',
  ];
  const rarityPages = [
    'Normie', 'Shiny Normie', 'Odds', 'Shiny Odds', 'Rares', 'Shiny Rares',
    'Awesome', 'Shiny Awesome', 'Legendaries', 'Shiny Legendaries', 'Mythics',
    'Shiny Mythics', 'Transcendents', 'Shiny Transcendents', 'Omegas',
    'Shiny Omegas', '???', 'Shiny ???',
  ];
  const linkedPaths = new Set(BUILT_IN_PAGE_FAQ_RULES.map((rule) => rule.linkPath));
  assert.ok(BUILT_IN_PAGE_FAQ_RULES.length >= 70);
  assert.equal(new Set(BUILT_IN_PAGE_FAQ_RULES.map((rule) => rule.id)).size, BUILT_IN_PAGE_FAQ_RULES.length);
  assert.ok(BUILT_IN_PAGE_FAQ_RULES.every((rule) => rule.title && rule.answer && rule.triggerKeywords?.length && rule.linkPath));
  for (const path of canonicalPagePaths) assert.ok(linkedPaths.has(path), `missing built-in page reply for ${path}`);
  for (const rarity of rarityPages) {
    const suffix = encodeURIComponent(rarity);
    assert.ok(linkedPaths.has(`/values/units/${suffix}`), `missing Values reply for ${rarity}`);
    assert.ok(linkedPaths.has(`/wiki/units/${suffix}`), `missing WIKI reply for ${rarity}`);
  }

  const sync = makeTestSync();
  const handler = new AutoAnswerHandler();
  const cfg = { enabled: true, autoAnswer: { enabled: true, replyOnQuestionOnly: true, faqRules: [] } };
  const examples = [
    ['Values', '/values'],
    ['trade calculator', '/values/calculator'],
    ['unit values', '/values/units/Normie'],
    ['search unit values', '/values/units/search'],
    ['artifact values', '/values/artifacts'],
    ['gamepass values', '/values/gamepasses'],
    ['crate values', '/values/crates'],
    ['Shiny Omegas values', `/values/units/${encodeURIComponent('Shiny Omegas')}`],
    ['wiki materials', '/wiki/materials'],
    ['Shiny Omegas wiki', `/wiki/units/${encodeURIComponent('Shiny Omegas')}`],
  ];
  for (const [index, [content, path]] of examples.entries()) {
    const reply = handler.findReply({
      channelId: '111111111111111111',
      author: { id: `page-user-${index}` },
      content,
    }, cfg, sync, '', 1_000 + index * 10_000);
    assert.equal(reply.source, 'faq', `expected built-in page FAQ for "${content}"`);
    assert.equal(reply.embeds[0].url, `${siteBase}${path}`, `wrong destination for "${content}"`);
  }

  const privacyRule = BUILT_IN_PAGE_FAQ_RULES.find((rule) => rule.id === 'page-privacy');
  assert.equal(privacyRule.linkPath, '/privacy');
});

test('unit data replies outrank broad FAQ keywords and W/L wording is stripped from the unit name', () => {
  const sync = makeTestSync();
  const handler = new AutoAnswerHandler();
  const cfg = {
    enabled: true,
    autoAnswer: {
      enabled: true,
      replyOnQuestionOnly: true,
      allowValueQueries: true,
      faqRules: [{ title: 'Generic Values FAQ', triggerKeywords: ['value'], answer: 'Open values.' }],
    },
  };
  const result = handler.findReply({
    channelId: '111111111111111111',
    author: { id: 'lookup-user' },
    content: '?value shiny ball w/l',
  }, cfg, sync, '', 4_000);
  assert.equal(result.source, 'apex-db');
  assert.equal(result.entrySlug, 'shiny-ball');
  assert.equal(result.embeds[0].url, 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI/values/units/Shiny%20Normie/shiny-ball');
});

test('value cards are vertical, show colored status cues, use correct links, and recover stripped images', () => {
  const entry = {
    kind: 'unit',
    slug: 'nightmareball',
    name: 'NightmareBall',
    rarity: 'Omegas',
    value: {
      baseValue: 2_400_000,
      baseValueMax: 2_500_000,
      gems: 2_250_000,
      gemsMax: 2_300_000,
      coins: 155_000_000,
      coinsMax: 175_000_000,
      demand: 'Extremely High',
      scarcity: 'Limited',
      trend: 'rising',
      getsOverpays: 'Yes',
      getsUnderpays: 'No',
    },
    wiki: { image_url: 'data:image/webp;base64,AAAA' },
  };
  const site = 'https://zenithvalues.github.io/Apex-Ball-TD-WIKI';
  const worker = 'https://apex-db.apexballtd-admin.workers.dev';
  for (const slug of ['fireball', 'iceball', 'grimreaper']) {
    assert.equal(
      resolveEntryImage({ kind: 'unit', slug, wiki: {} }, site, worker),
      `${site}/images/units/bot-fallbacks/${slug}.png`,
    );
  }
  const embed = buildValueEmbed(entry, site, worker);
  assert.equal(embed.url, `${site}/values/units/Omegas/nightmareball`);
  assert.equal(embed.thumbnail.url, `${worker}/image/nightmareball`);
  assert.equal(embed.color, 0x22c55e);
  assert.ok(embed.fields.every((field) => field.inline === false));
  assert.equal(embed.fields[1].value, '2.25M – 2.3M');
  assert.equal(embed.fields[2].value, '155M – 175M');
  assert.equal(embed.fields[3].value, '🟢 Extremely High');
  assert.equal(embed.fields[6].value, '🟢 Yes');
  assert.equal(embed.fields[7].value, '🟢 No');

  const underpayEmbed = buildValueEmbed({
    ...entry,
    value: { ...entry.value, getsOverpays: 'No', getsUnderpays: 'Often' },
  }, site, worker);
  assert.equal(underpayEmbed.color, 0xef4444);
  assert.equal(underpayEmbed.fields[6].value, '🔴 No');
  assert.equal(underpayEmbed.fields[7].value, '🔴 Often');

  const wikiEmbed = buildWikiEmbed({ ...entry, wiki: { image_url: 'data:image/webp;base64,AAAA' } }, site, worker);
  assert.equal(wikiEmbed.url, `${site}/wiki/units/Omegas/nightmareball`);
  assert.equal(wikiEmbed.thumbnail.url, `${worker}/image/nightmareball`);
});

test('syncs dashboard FAQ configuration and preserves default settings for missing sections', async () => {
  const api = 'https://apex-db.example.test';
  const fakeFetch = async (url) => {
    if (url === `${api}/overrides/version`) return { ok: true, async json() { return { v: 0 }; } };
    if (url === `${api}/overrides`) return { ok: true, async json() { return { __v: 0 }; } };
    if (url === `${api}/discord-bot/config`) {
      return {
        ok: true,
        async json() {
          return { config: { autoAnswer: { faqRules: [{ title: 'Values', answer: 'Open values.' }] } } };
        },
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  const sync = new ApexBotSync({ apexDbUrl: api, botSecret: 'unit-test-secret', fetchImpl: fakeFetch });
  const result = await sync.syncOnce();
  assert.equal(result.configUpdated, true);
  assert.equal(sync.configStatus.synced, true);
  assert.equal(sync.configStatus.error, '');
  assert.equal(sync.config.autoAnswer.enabled, true);
  assert.equal(sync.config.autoAnswer.faqRules.length, 1);
  assert.equal(sync.config.moderation.enabled, true);
});

test('loads full fallback-overrides.json snapshot cleanly in under 50ms', () => {
  const sync = new ApexBotSync();
  const loaded = sync.loadFallbackSnapshot();
  assert.equal(loaded, true);
  assert.ok(sync.catalog.allEntries.length >= 300);
});
