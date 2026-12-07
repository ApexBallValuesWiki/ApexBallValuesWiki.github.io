import { describe, it, expect, beforeEach, vi } from 'vitest';
import worker from './cloudflare-proxy-worker';

const TEAM_EMAIL = 'gustavo.rb1410@gmail.com';
const TEST_PASSWORD = 'a-unique-test-passcode';
const auth = { 'x-admin-email': TEAM_EMAIL, 'x-admin-passcode': TEST_PASSWORD };
let database;
let env;
let ipCounter = 1;

function call(path, options = {}) {
  const headers = { 'cf-connecting-ip': `198.51.100.${ipCounter++}`, ...options.headers };
  const request = new Request(`https://worker.example${path}`, { ...options, headers });
  return worker.fetch(request, env, { waitUntil: () => {} });
}

beforeEach(() => {
  database = new Map(Object.entries({
    adminPasswords: JSON.stringify({ [TEAM_EMAIL]: TEST_PASSWORD }),
    bugReports: JSON.stringify([{ id: 1, title: 'Legacy report', contact: 'private@example.test' }]),
    fanartEntries: JSON.stringify([
      { id: 1, title: 'Public art', approved: true, updated_by: TEAM_EMAIL },
      { id: 2, title: 'Pending art', approved: false, updated_by: TEAM_EMAIL },
    ]),
    staticOverrides: JSON.stringify({ __v: 10, wikiOverrides: { unit: { name: 'Unit', updated_by: TEAM_EMAIL, upgrades: [{ value: 1, editor_email: TEAM_EMAIL }] } },
    // rev 9: history is stored for the value section only, so the audit tests use it.
    valueOverrides: { unit: { name: 'Unit', updated_by: TEAM_EMAIL } }, materialOverrides: { material: { name: 'Material' } }, deletedUnits: ['hidden-unit'] }),
    maintenance: JSON.stringify({ on: false, message: '', by: TEAM_EMAIL }),
    'history:value:unit': JSON.stringify([{ by: TEAM_EMAIL, before: { updated_by: TEAM_EMAIL, baseValue: 4 } }]),
    announcements: JSON.stringify([{ id: 1, message: 'Update', sentBy: TEAM_EMAIL }]),
  }));
  env = { APEX_OVERRIDES: {
    get: vi.fn(async (key) => database.get(key) || null),
    put: vi.fn(async (key, value) => { database.set(key, value); }),
  } };
});

describe('worker privacy and authorization', () => {
  it('does not expose the report inbox or roster without verified credentials', async () => {
    expect((await call('/bug-reports')).status).toBe(401);
    expect((await call('/roles')).status).toBe(401);
    expect((await call('/bug-reports', { headers: { 'x-admin-email': TEAM_EMAIL, 'x-admin-passcode': 'wrong' } })).status).toBe(401);
    expect((await call('/bug-reports', { headers: auth })).status).toBe(200);
    const rolesResponse = await call('/roles', { headers: auth });
    expect(rolesResponse.status).toBe(200);
    const roles = await rolesResponse.json();
    expect(roles).toMatchObject({ [TEAM_EMAIL]: 'owner', 'isaacconnan@gmail.com': 'admin', 'destroyha3@gmail.com': 'editor' });
    expect(roles).not.toHaveProperty('hellfiregamingytt@gmail.com');
  });

  it('limits browser CORS preflights to the explicit Apex, Test Realm, and local origins', async () => {
    const allowedOrigins = [
      'https://apexballvalueswiki.github.io',
      'https://zenithvalues.github.io',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
    ];
    for (const origin of allowedOrigins) {
      const response = await call('/roles', { method: 'OPTIONS', headers: { Origin: origin } });
      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }

    for (const origin of ['https://unrelated.github.io', 'http://localhost:3000']) {
      const response = await call('/roles', { method: 'OPTIONS', headers: { Origin: origin } });
      expect(response.status).toBe(403);
    }
  });

  it('restricts Shiny O/C rank writes to the Apex owner identity and owner role', async () => {
    const adminEmail = 'bananatempest25@gmail.com';
    const editorEmail = 'bigbig4780@gmail.com';
    const stagingOnlyEmail = 'hellfiregamingytt@gmail.com';
    database.set('adminPasswords', JSON.stringify({
      [TEAM_EMAIL]: TEST_PASSWORD,
      [adminEmail]: 'admin-test-passcode',
      [editorEmail]: 'editor-test-passcode',
      [stagingOnlyEmail]: 'staging-test-passcode',
    }));

    const ownerAccounts = await call('/admin/accounts', { headers: auth });
    expect(ownerAccounts.status).toBe(200);
    expect((await ownerAccounts.json()).canEditRanks).toBe(true);

    const adminAccounts = await call('/admin/accounts', {
      headers: { 'x-admin-email': adminEmail, 'x-admin-passcode': 'admin-test-passcode' },
    });
    expect(adminAccounts.status).toBe(200);
    expect((await adminAccounts.json()).canEditRanks).toBe(false);

    const payload = JSON.stringify({ ranks: [['Unit A', 'Unit B'], 'Unit C'] });
    const ownerResponse = await call('/admin/oc-ranks', {
      method: 'POST', headers: auth, body: payload,
    });
    expect(ownerResponse.status).toBe(200);
    expect(JSON.parse(database.get('ocRanks'))).toEqual([['Unit A', 'Unit B'], 'Unit C']);

    const adminResponse = await call('/admin/oc-ranks', {
      method: 'POST',
      headers: { 'x-admin-email': adminEmail, 'x-admin-passcode': 'admin-test-passcode' },
      body: payload,
    });
    expect(adminResponse.status).toBe(403);

    const editorResponse = await call('/admin/oc-ranks', {
      method: 'POST',
      headers: { 'x-admin-email': editorEmail, 'x-admin-passcode': 'editor-test-passcode' },
      body: payload,
    });
    expect(editorResponse.status).toBe(403);

    const stagingOnlyResponse = await call('/admin/oc-ranks', {
      method: 'POST',
      headers: { 'x-admin-email': stagingOnlyEmail, 'x-admin-passcode': 'staging-test-passcode' },
      body: payload,
    });
    expect(stagingOnlyResponse.status).toBe(403);
  });

  it('rejects old free-text reports and stores only allow-listed selections', async () => {
    const old = await call('/bug-reports', { method: 'POST', body: JSON.stringify({ title: 'free text', contact: 'child@example.test' }) });
    expect(old.status).toBe(400);
    const response = await call('/bug-reports', {
      method: 'POST',
      body: JSON.stringify({ type: 'structured-v1', category: 'Broken Link', area: 'Wiki', description: 'Sensitive free text', contact: 'child@example.test', page_url: 'https://private.test/' }),
    });
    expect(response.status).toBe(200);
    const stored = database.get('bugReports');
    expect(stored).toContain('Broken Link');
    expect(stored).not.toContain('child@example.test');
    expect(stored).not.toContain('Sensitive free text');
    expect(stored).not.toContain('private.test');
  });

  it('stores sanitized bug explanations while automatically redacting emails and links inside them', async () => {
    const response = await call('/bug-reports', {
      method: 'POST',
      body: JSON.stringify({
        type: 'structured-v1',
        category: 'UI/Display Issue',
        area: 'Theme Studio',
        severity: 'High',
        frequency: 'Every time',
        device: 'Desktop',
        detail: 'Liquid Glass header overlap',
        explanation: 'Clicking Glass preset makes the dropdown clip. Contact me@example.com or see https://evil.test/foo @someone',
      }),
    });
    expect(response.status).toBe(200);
    const reports = JSON.parse(database.get('bugReports'));
    const saved = reports[reports.length - 1];
    expect(saved.severity).toBe('High');
    expect(saved.frequency).toBe('Every time');
    expect(saved.detail).toBe('Liquid Glass header overlap');
    expect(saved.explanation).toContain('Clicking Glass preset makes the dropdown clip.');
    expect(saved.explanation).toContain('[email removed]');
    expect(saved.explanation).toContain('[link removed]');
    expect(saved.explanation).toContain('[handle removed]');
    expect(saved.explanation).not.toContain('me@example.com');
    expect(saved.explanation).not.toContain('evil.test');
  });

  it('redacts staff metadata recursively for visitors, but preserves it for editors', async () => {
    const publicBundle = await (await call('/overrides')).json();
    expect(publicBundle.wikiOverrides.unit.name).toBe('Unit');
    expect(publicBundle.wikiOverrides.unit.updated_by).toBeUndefined();
    expect(publicBundle.wikiOverrides.unit.upgrades[0].editor_email).toBeUndefined();
    const editorBundle = await (await call('/overrides', { headers: auth })).json();
    expect(editorBundle.wikiOverrides.unit.updated_by).toBe(TEAM_EMAIL);
    const history = await (await call('/history/value/unit')).json();
    expect(history[0].by).toBeUndefined();
    expect(history[0].before.updated_by).toBeUndefined();
  });

  it('requires a current bundle version and preserves omitted sections and staff metadata on publish', async () => {
    const missingVersion = await call('/overrides', { method: 'POST', headers: auth, body: JSON.stringify({ wikiOverrides: {} }) });
    expect(missingVersion.status).toBe(409);
    const response = await call('/overrides', { method: 'POST', headers: auth, body: JSON.stringify({ __baseVersion: 10, wikiOverrides: { unit: { name: 'Renamed' } } }) });
    expect(response.status).toBe(200);
    const saved = JSON.parse(database.get('staticOverrides'));
    expect(saved.__v).toBe(11);
    expect(saved.materialOverrides.material.name).toBe('Material');
    expect(saved.deletedUnits).toEqual(['hidden-unit']);
    expect(saved.wikiOverrides.unit.updated_by).toBe(TEAM_EMAIL);
    expect(saved.wikiOverrides.unit.name).toBe('Renamed');
  });

  it('fails closed rather than writing when the current database cannot be read', async () => {
    env.APEX_OVERRIDES.get = vi.fn(async (key) => {
      if (key === 'staticOverrides') throw new Error('temporary KV failure');
      return database.get(key) || null;
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await call('/overrides', { method: 'POST', headers: auth, body: JSON.stringify({ __baseVersion: 0, wikiOverrides: {} }) });
      expect(response.status).toBe(500);
      expect(JSON.parse(database.get('staticOverrides')).__v).toBe(10);
    } finally { log.mockRestore(); }
  });

  it('redacts a public edge-cache response created by an older worker', async () => {
    const oldCached = new Response(JSON.stringify({ wikiOverrides: { unit: { updated_by: TEAM_EMAIL, name: 'Unit' } } }), { headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('caches', { default: { match: vi.fn(async () => oldCached) } });
    try {
      const cachedBundle = await (await call('/overrides')).json();
      expect(cachedBundle.wikiOverrides.unit.name).toBe('Unit');
      expect(cachedBundle.wikiOverrides.unit.updated_by).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

  it('hides pending fan art and public staff metadata', async () => {
    const publicEntries = await (await call('/fanart')).json();
    expect(publicEntries).toHaveLength(1);
    expect(publicEntries[0].title).toBe('Public art');
    expect(publicEntries[0].updated_by).toBeUndefined();
    expect(await (await call('/fanart', { headers: auth })).json()).toHaveLength(2);
    expect((await (await call('/maintenance')).json()).by).toBeUndefined();
    expect((await (await call('/announcements')).json()).announcements[0].sentBy).toBeUndefined();
  });

  it('does not silently create default passwords for new roster members', async () => {
    await call('/bug-reports', { headers: auth });
    expect(JSON.parse(database.get('adminPasswords'))).toEqual({ [TEAM_EMAIL]: TEST_PASSWORD });
    database.set('adminPasswords', JSON.stringify({ [TEAM_EMAIL]: 'apex2026' }));
    expect((await call('/bug-reports', { headers: { 'x-admin-email': TEAM_EMAIL, 'x-admin-passcode': 'apex2026' } })).status).toBe(401);
    const legacyLogin = await call('/login', { method: 'POST', body: JSON.stringify({ email: TEAM_EMAIL, password: 'apex2026' }) });
    expect(legacyLogin.status).toBe(403);
    expect((await legacyLogin.json()).code).toBe('legacy_default');
    expect((await call('/change-password', { method: 'POST', body: JSON.stringify({ email: TEAM_EMAIL, currentPassword: 'apex2026', newPassword: 'a-new-strong-password' }) })).status).toBe(403);
  });
});

// Mirrors CHANGE_LOG_CAP in scripts/cloudflare-proxy-worker.js.
const CHANGE_LOG_CAP = 1000;

describe('truthful audit storage', () => {
  it('links a shared entry to its exact before/after history record', async () => {
    // rev 9 lean writes: history is only stored for the value section.
    const response = await call('/overrides/value/unit', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Revised' }) });
    expect(response.status).toBe(200);
    expect((await response.json()).audit).toEqual({ changeLog: true, unitHistory: true });
    const changes = JSON.parse(database.get('changeLog'));
    const history = JSON.parse(database.get('history:value:unit'));
    // The fixture already carries one value-history row, so compare the newest.
    const latest = history[history.length - 1];
    expect(changes[0].id).toBe(latest.id);
    expect(latest.before.name).toBe('Unit');
    expect(latest.after.name).toBe('Revised');
  });
  it('archives evicted entries and field history without exposing staff data publicly', async () => {
    // The hot feed keeps CHANGE_LOG_CAP (1,000) entries — the Logs page used to
    // stop at 200 (operator, 2026-11-12). Filling it exactly means the next
    // publish evicts and archives the oldest entry.
    const oldChanges = Array.from({ length: CHANGE_LOG_CAP }, (_, i) => ({ id: `old-${i}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, CHANGE_LOG_CAP - i)).toISOString(), by: TEAM_EMAIL, section: 'wiki', slug: 'unit' }));
    const oldHistory = Array.from({ length: 50 }, (_, i) => ({ id: `history-${i}`, by: TEAM_EMAIL, before: { n: i }, after: { n: i + 1 } }));
    database.set('changeLog', JSON.stringify(oldChanges));
    database.set('history:value:unit', JSON.stringify(oldHistory));
    env.APEX_OVERRIDES.list = vi.fn(async ({ prefix }) => ({ keys: [...database.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }));
    const response = await call('/overrides/value/unit', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Revised' }) });
    expect((await response.json()).audit).toEqual({ changeLog: true, unitHistory: true });
    expect(JSON.parse(database.get('changeLog'))).toHaveLength(CHANGE_LOG_CAP);
    expect(JSON.parse(database.get('history:value:unit'))).toHaveLength(50);
    expect((await call('/changes/archive')).status).toBe(401);
    const archived = await (await call('/changes/archive', { headers: auth })).json();
    expect(archived.entries[0].id).toBe(`old-${CHANGE_LOG_CAP - 1}`);
    const publicHistory = await (await call('/history/value/unit?id=history-0')).json();
    const restored = publicHistory.find((row) => row.id === 'history-0');
    expect(restored.before.n).toBe(0);
    expect(restored.by).toBeUndefined();
    expect((await call('/history/value/unit?private=1&id=history-0')).status).toBe(401);
    const privateHistory = await (await call('/history/value/unit?private=1&id=history-0', { headers: auth })).json();
    expect(privateHistory.find((row) => row.id === 'history-0').by).toBe(TEAM_EMAIL);
  });
  it('retains the old feed if archiving an evicted entry fails', async () => {
    const oldChanges = Array.from({ length: CHANGE_LOG_CAP }, (_, i) => ({ id: `old-${i}`, at: '2026-01-01T00:00:00Z' }));
    database.set('changeLog', JSON.stringify(oldChanges));
    env.APEX_OVERRIDES.put = vi.fn(async (key, value) => {
      if (key.startsWith('auditArchive:change:')) throw new Error('Archive write failed');
      database.set(key, value);
    });
    const response = await call('/overrides/wiki/unit', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Revised' }) });
    expect((await response.json()).audit.changeLog).toBe(false);
    expect(JSON.parse(database.get('changeLog'))).toEqual(oldChanges);
  });
  it('never wipes existing audit history after a failed read and reports the failure', async () => {
    database.set('changeLog', JSON.stringify([{ id: 'keep' }]));
    database.set('history:wiki:unit', JSON.stringify([{ id: 'keep-history' }]));
    env.APEX_OVERRIDES.get = vi.fn(async (key) => {
      if (key === 'changeLog' || key === 'history:wiki:unit') throw new Error('KV unavailable');
      return database.get(key) || null;
    });
    const response = await call('/overrides/wiki/unit', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Updated' }) });
    expect(response.status).toBe(200);
    expect((await response.json()).audit).toEqual({ changeLog: false, unitHistory: false });
    expect(JSON.parse(database.get('changeLog'))).toEqual([{ id: 'keep' }]);
    expect(JSON.parse(database.get('history:wiki:unit'))).toEqual([{ id: 'keep-history' }]);
    expect((await call('/changes', { headers: auth })).status).toBe(503);
    expect((await call('/history/wiki/unit')).status).toBe(503);
  });

  it('onboards and authenticates dynamically added team members without stale-cache or pruning failures', async () => {
    env.APEX_SESSION_SECRET = 'test-session-secret-for-unit-tests';
    const email = 'www.author.yeh@gmail.com';
    // 1. Owner adds Mark via /admin/roster
    const createRes = await call('/admin/roster', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ action: 'create', email, name: 'Mark', role: 'editor' }),
    });
    expect(createRes.status).toBe(200);
    expect((await createRes.json()).ok).toBe(true);

    // 2. Owner creates invite link for Mark immediately and Mark claims it
    const inviteRes = await call('/admin/invite', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ email, ttlMinutes: 60 }),
    });
    expect(inviteRes.status).toBe(200);
    const { token } = await inviteRes.json();
    expect(token).toBeTruthy();

    const claimRes = await call('/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    expect(claimRes.status).toBe(200);
    const claimed = await claimRes.json();
    expect(claimed.email).toBe(email);
    expect(claimed.passcode).toBeTruthy();

    // 3. Mark logs in via /login and exchanges for /session
    const loginRes = await call('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: claimed.passcode }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.success).toBe(true);
    expect(loginBody.email).toBe(email);
    expect(loginBody.role).toBe('editor');
    expect(loginBody.name).toBe('Mark');

    const markAuth = { 'x-admin-email': email, 'x-admin-passcode': claimed.passcode };
    const sessionRes = await call('/session', { method: 'POST', headers: markAuth });
    expect(sessionRes.status).toBe(200);
    const sessionBody = await sessionRes.json();
    expect(sessionBody.token).toBeTruthy();
    expect(sessionBody.role).toBe('editor');
    expect(sessionBody.name).toBe('Mark');

    const rolesRes = await call('/roles', { headers: { 'x-admin-session': sessionBody.token } });
    expect(rolesRes.status).toBe(200);
    const rolesMap = await rolesRes.json();
    expect(rolesMap[email]).toBe('editor');

    // 4. Another isolate adding a teammate directly in KV works immediately without waiting 30s
    const secondEmail = 'second.dynamic@example.com';
    const secondPass = 'StrongDynamicPasscode#2026!';
    const currentRoster = JSON.parse(database.get('teamRoster'));
    currentRoster.accounts[secondEmail] = { role: 'admin', name: 'Second', addedAt: new Date().toISOString() };
    database.set('teamRoster', JSON.stringify(currentRoster));
    const currentPasswords = JSON.parse(database.get('adminPasswords'));
    currentPasswords[secondEmail] = secondPass;
    database.set('adminPasswords', JSON.stringify(currentPasswords));

    const secondLogin = await call('/login', {
      method: 'POST',
      body: JSON.stringify({ email: secondEmail, password: secondPass }),
    });
    expect(secondLogin.status).toBe(200);
    expect((await secondLogin.json()).role).toBe('admin');

    // 5. Transient KV error on teamRoster never prunes existing dynamic passcodes
    const origGet = env.APEX_OVERRIDES.get;
    env.APEX_OVERRIDES.get = vi.fn(async (key) => {
      if (key === 'teamRoster') throw new Error('KV transient error');
      return origGet(key);
    });
    const resetRes = await call('/admin/reset-passcode', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ email: TEAM_EMAIL }),
    });
    expect(resetRes.status).toBe(200);
    const storedAfterFailure = JSON.parse(database.get('adminPasswords'));
    expect(storedAfterFailure[email]).toBe(claimed.passcode);
    expect(storedAfterFailure[secondEmail]).toBe(secondPass);
  });

  it('stores and serves /image/:slug as binary bytes (never root status JSON) and falls back to inline data URLs', async () => {
    const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const unauthPut = await call('/image/ball', {
      method: 'PUT',
      body: JSON.stringify({ image: samplePng }),
    });
    expect(unauthPut.status).toBe(401);

    const putRes = await call('/image/ball', {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ image: samplePng }),
    });
    expect(putRes.status).toBe(200);
    const putBody = await putRes.json();
    expect(putBody.url).toMatch(/^\/image\/ball\?v=\d+$/);

    const getRes = await call('/image/ball');
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await getRes.arrayBuffer());
    expect(bytes.length).toBe(68);
    expect(bytes[0]).toBe(0x89); // PNG magic byte

    const etag = getRes.headers.get('etag');
    const cachedRes = await call('/image/ball', { headers: { 'If-None-Match': etag } });
    expect(cachedRes.status).toBe(304);

    // Inline fallback when unitImage:<slug> KV key is missing
    const bundle = JSON.parse(database.get('staticOverrides'));
    bundle.wikiOverrides['shiny-poisonball'] = { name: 'Shiny PoisonBall', imageUrl: samplePng };
    database.set('staticOverrides', JSON.stringify(bundle));
    const fallbackRes = await call('/image/shiny-poisonball');
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers.get('content-type')).toBe('image/png');

    // Missing image returns 404 JSON instead of 200 status JSON
    const missingRes = await call('/image/does-not-exist');
    expect(missingRes.status).toBe(404);

    // Wiki override keeps image_url and imageUrl synchronized
    const syncRes = await call('/overrides/wiki/poisonball', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ image_url: '/images/units/unit-images-poisonball-1784062254778-poisonball.png' }),
    });
    expect(syncRes.status).toBe(200);
    const updated = JSON.parse(database.get('staticOverrides'));
    expect(updated.wikiOverrides.poisonball.image_url).toBe('/images/units/unit-images-poisonball-1784062254778-poisonball.png');
    expect(updated.wikiOverrides.poisonball.imageUrl).toBe('/images/units/unit-images-poisonball-1784062254778-poisonball.png');
  });

  it('dispatches all 4 Discord webhook channels cleanly without exposing raw URLs or staff emails, and manages update logs', async () => {
    const dispatches = [];
    const origFetch = globalThis.fetch;
    const sampleHook = (tag) => `https://discord.com/api/webhooks/123456789012345678/${tag.padEnd(44, 'A')}`;
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      dispatches.push({ url: String(url), body: JSON.parse(init?.body || '{}') });
      return new Response(null, { status: 204 });
    }));

    try {
      // Non-owners cannot configure or read Discord webhooks
      expect((await call('/admin/webhooks')).status).toBe(403);
      expect((await call('/admin/webhooks', { method: 'POST', headers: auth, body: JSON.stringify({ values: 'https://evil.test/hook' }) })).status).toBe(400);

      // Owner configures all 4 channels; GET returns masked metadata ONLY
      const saveRes = await call('/admin/webhooks', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          channels: {
            bugReports: sampleHook('bugs'),
            updates: sampleHook('updates'),
            values: sampleHook('values'),
            wiki: sampleHook('wiki'),
          },
        }),
      });
      expect(saveRes.status).toBe(200);
      const getRes = await (await call('/admin/webhooks', { headers: auth })).json();
      expect(getRes.channels.bugReports.configured).toBe(true);
      expect(getRes.channels.bugReports.masked).toMatch(/^…A{6}$/);
      expect(JSON.stringify(getRes)).not.toContain('https://discord.com/api/webhooks/');

      // 1. Bug Reports webhook fires with redacted explanation
      const bugRes = await call('/bug-reports', {
        method: 'POST',
        body: JSON.stringify({
          type: 'structured-v1',
          category: 'Wrong Data',
          area: 'Values',
          severity: 'High',
          frequency: 'Every time',
          explanation: 'Skeleball shows 5 instead of O/C — ping @everyone me@test.com',
        }),
      });
      expect(bugRes.status).toBe(200);

      // 2. Update Logs publishes to /update-logs + Update Logs webhook
      const logRes = await call('/update-logs', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          title: 'Better O/C Units & Onboarding Guide',
          tag: 'qol',
          itemsText: 'O/C and N/A units now stay intact\nAdded Brain Ball spotlight tutorial',
        }),
      });
      expect(logRes.status).toBe(200);
      const publicLogs = await (await call('/update-logs')).json();
      expect(publicLogs.entries[0].title).toBe('Better O/C Units & Onboarding Guide');

      // 3. Values update webhook formats O/C and pseudonym (never staff email)
      const valRes = await call('/overrides/value/skeleball', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ name: 'Skeleball', rarity: 'Rares', baseValue: 'O/C', specialValue: 'O/C', demand: 'High' }),
      });
      expect(valRes.status).toBe(200);

      // 4. WIKI batch update webhook groups wiki edits cleanly
      const wikiRes = await call('/overrides/batch', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          entries: [{ section: 'wiki', slug: 'new-hero-ball', row: { name: 'New Hero Ball', rarity: 'Omegas' } }],
        }),
      });
      expect(wikiRes.status).toBe(200);

      expect(dispatches).toHaveLength(4);
      expect(dispatches[0].body.allowed_mentions).toEqual({ parse: [] });
      expect(JSON.stringify(dispatches[0].body)).toContain('[handle removed]');
      expect(JSON.stringify(dispatches[0].body)).not.toContain('@everyone');
      expect(JSON.stringify(dispatches[0].body)).not.toContain('me@test.com');
      expect(JSON.stringify(dispatches[1].body)).toContain('Better O/C Units & Onboarding Guide');
      expect(JSON.stringify(dispatches[2].body)).toContain('Skeleball');
      expect(JSON.stringify(dispatches[2].body)).toContain('O/C');
      expect(JSON.stringify(dispatches[2].body)).toContain('Gustavo');
      expect(JSON.stringify(dispatches[2].body)).not.toContain(TEAM_EMAIL);
      expect(JSON.stringify(dispatches[3].body)).toContain('New Hero Ball');
    } finally {
      vi.stubGlobal('fetch', origFetch);
    }
  });

  it('purges edge caches on POST /overrides, preserves announceV on cold isolates, and bypasses cache on cacheBust', async () => {
    const deletedKeys = [];
    const mockCache = {
      match: vi.fn(async () => new Response(JSON.stringify({ __v: 1, wikiOverrides: {} }), {
        headers: { 'Content-Type': 'application/json', ETag: 'W/"1"', 'X-Apex-Sanitized': '1' },
      })),
      put: vi.fn(async () => {}),
      delete: vi.fn(async (req) => { deletedKeys.push(new URL(req.url).pathname); return true; }),
    };
    vi.stubGlobal('caches', { default: mockCache });

    try {
      // announceV saved in bundleMeta must survive a writeOverridesBundle
      database.set('bundleMeta', JSON.stringify({ v: 10, announceV: 7, at: new Date().toISOString() }));
      const publishRes = await call('/overrides', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ __baseVersion: 10, wikiOverrides: { unit: { name: 'Fresh' } } }),
      });
      expect(publishRes.status).toBe(200);
      expect(deletedKeys).toEqual(expect.arrayContaining(['/overrides', '/status', '/overrides/version']));
      expect(JSON.parse(database.get('bundleMeta')).announceV).toBe(7);

      // Cached 304 respects If-None-Match
      const hit304 = await call('/overrides', { headers: { 'If-None-Match': 'W/"1"' } });
      expect(hit304.status).toBe(304);

      // cacheBust bypasses edge cache match and reads live KV (__v: 11)
      const bypassed = await call('/overrides?_=123456');
      expect(bypassed.status).toBe(200);
      const body = await bypassed.json();
      expect(body.__v).toBe(11);
      expect(body.wikiOverrides.unit.name).toBe('Fresh');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('secures and validates Discord Gateway bot config, heartbeats, and defanged logs', async () => {
    env.DISCORD_BOT_SECRET = '0123456789abcdef0123456789abcdef';
    const botAuth = { 'X-Bot-Secret': env.DISCORD_BOT_SECRET };

    // Unauthenticated callers cannot read or change bot config, state, or heartbeats
    expect((await call('/discord-bot/config')).status).toBe(403);
    expect((await call('/discord-bot/state')).status).toBe(403);
    expect((await call('/discord-bot/heartbeat', { method: 'POST', body: '{}' })).status).toBe(401);
    expect((await call('/discord-bot/heartbeat', { method: 'POST', headers: { 'X-Bot-Secret': 'wrong-secret-000000' }, body: '{}' })).status).toBe(401);

    // Enabling honeypot without a valid trap channel snowflake fails cleanly
    const badHp = await call('/discord-bot/config', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ config: { honeypot: { enabled: true, channelId: '' } } }),
    });
    expect(badHp.status).toBe(400);

    const defaultBotConfig = await (await call('/discord-bot/config', { headers: auth })).json();
    expect(defaultBotConfig.config.autoReact.wflEmojis).toEqual(['🇼', '🇫', '🇱']);
    // Migrate older saved configs that contained an empty W/F/L emoji array.
    database.set('discordBotConfig', JSON.stringify({ config: { autoReact: { wflEmojis: [] } } }));
    const migratedBotConfig = await (await call('/discord-bot/config', { headers: auth })).json();
    expect(migratedBotConfig.config.autoReact.wflEmojis).toEqual(['🇼', '🇫', '🇱']);

    // Valid config sanitizes dangerous FAQ external URLs and saves safely
    const saveCfg = await call('/discord-bot/config', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        config: {
          modLogChannelId: '222222222222222222',
          honeypot: {
            enabled: true,
            channelId: '111111111111111111',
            mode: 'kick_dm',
            exemptRoleIds: ['333333333333333333', 'not-a-snowflake'],
          },
          autoAnswer: {
            enabled: true,
            faqRules: [
              {
                title: 'Trading Guide',
                triggerKeywords: ['how to trade'],
                answer: 'Use the Trade Calculator @everyone',
                linkPath: 'https://evil-phish.example/steal',
              },
              {
                title: 'Bug Report',
                triggerKeywords: ['report bug'],
                answer: 'Visit our form.',
                linkPath: '/bug-report',
              },
            ],
          },
          autoReact: { wflEmojis: ['✅', '<:win:123456789012345678>', '🏆', '☠️'] },
        },
      }),
    });
    expect(saveCfg.status).toBe(200);

    // Bot can read config with X-Bot-Secret; external linkPath was stripped while /bug-report stayed intact
    const botGetCfg = await call('/discord-bot/config', { headers: botAuth });
    expect(botGetCfg.status).toBe(200);
    const cfgJson = await botGetCfg.json();
    expect(cfgJson.config.honeypot.exemptRoleIds).toEqual(['333333333333333333']);
    expect(cfgJson.config.autoAnswer.faqRules[0].linkPath).toBe('');
    expect(cfgJson.config.autoAnswer.faqRules[0].answer).not.toContain('@everyone');
    expect(cfgJson.config.autoAnswer.faqRules[1].linkPath).toBe('/bug-report');
    expect(cfgJson.config.autoReact.wflEmojis).toEqual(['✅', '<:win:123456789012345678>', '🏆']);

    // Bot posts heartbeat + sanitized logs; admin sees online state & defanged log excerpt
    const hbRes = await call('/discord-bot/heartbeat', {
      method: 'POST',
      headers: botAuth,
      body: JSON.stringify({
        botTag: 'ApexBot#0001',
        guildId: '555555555555555555',
        guildName: 'APEX Ball TD',
        memberCount: 1200,
        channels: [{ id: '111111111111111111', name: 'honeypot', type: 0 }],
        roles: [{ id: '333333333333333333', name: 'Moderator', position: 10 }],
        stats: { honeypotTriggers: 2, dbEntryCount: 362 },
      }),
    });
    expect(hbRes.status).toBe(200);

    const logRes = await call('/discord-bot/logs', {
      method: 'POST',
      headers: botAuth,
      body: JSON.stringify({
        entries: [{
          level: 'honeypot',
          category: 'honeypot',
          userTag: 'hijacked#1234',
          channelId: '111111111111111111',
          channelName: 'honeypot',
          action: 'kicked (deleted)',
          detail: 'Free nitro https://dlscord.example/claim @everyone',
          dmSent: true,
        }],
      }),
    });
    expect(logRes.status).toBe(200);

    const stateRes = await call('/discord-bot/state', { headers: auth });
    expect(stateRes.status).toBe(200);
    const stateJson = await stateRes.json();
    expect(stateJson.online).toBe(true);
    expect(stateJson.state.guildName).toBe('APEX Ball TD');
    expect(stateJson.logs[0].detail).toContain('hxxps://dlscord.example/claim');
    expect(stateJson.logs[0].detail).not.toContain('@everyone');

    const delLogs = await call('/discord-bot/logs', { method: 'DELETE', headers: auth });
    expect(delLogs.status).toBe(200);
    const afterDel = await (await call('/discord-bot/state', { headers: auth })).json();
    expect(afterDel.logs).toHaveLength(0);
  });
});
