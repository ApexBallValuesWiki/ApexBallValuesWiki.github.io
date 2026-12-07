import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setupBuild({ disabled = false, host = 'apexballvalueswiki.github.io' } = {}) {
  if (disabled) vi.stubEnv('VITE_ADS_ENABLED', 'false');
  else vi.stubEnv('VITE_ADS_ENABLED', 'true');
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { location: { hostname: host }, dispatchEvent });
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ version: 3, localStats: false }),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  });
  return import('./ads');
}

describe('AdsTerra automatic route and kill-switch gates', () => {
  it('loads automatically on eligible routes on both realms; statistics choices do not control ads', async () => {
    for (const host of ['apexballvalueswiki.github.io', 'zenithvalues.github.io']) {
      vi.resetModules();
      const ads = await setupBuild({ host });
      ads.setAdsEnabled(true);
      ads.setAdsRoute('/');
      expect(ads.areAdsAllowed()).toBe(true);
      ads.setAdsRoute('/values/calculator');
      expect(ads.areAdsAllowed()).toBe(true);
    }
  });

  it('respects VITE_ADS_ENABLED=false even on an eligible route', async () => {
    const ads = await setupBuild({ disabled: true });
    ads.setAdsEnabled(true);
    ads.setAdsRoute('/');
    expect(ads.ADS_LAUNCH_READY).toBe(false);
    expect(ads.areAdsAllowed()).toBe(false);
  });

  it('stays off during maintenance mode and on unknown hosts', async () => {
    const prod = await setupBuild({ host: 'apexballvalueswiki.github.io' });
    prod.setAdsEnabled(false);
    prod.setAdsRoute('/');
    expect(prod.areAdsAllowed()).toBe(false);

    vi.resetModules();
    const local = await setupBuild({ host: 'localhost' });
    local.setAdsEnabled(true);
    local.setAdsRoute('/');
    expect(local.areAdsAllowed()).toBe(false);
  });

  it('never allows ads on legal or admin routes', async () => {
    const ads = await setupBuild();
    ads.setAdsEnabled(true);
    for (const path of ['/about', '/contact', '/privacy', '/cookies', '/admin']) {
      ads.setAdsRoute(path);
      expect(ads.areAdsAllowed()).toBe(false);
    }
  });
});
