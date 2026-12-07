import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  ADS_LAUNCH_READY,
  ADSTERRA_PLACEMENTS,
  TEST_REALM_ADSTERRA_PLACEMENTS,
  areAdsAllowed,
  buildAdsterraBannerSrcDoc,
  isAdsAllowedHost,
  isAdsAllowedPath,
  resolvePlacement,
  setAdsEnabled,
  setAdsRoute,
} from './ads';

afterEach(() => vi.unstubAllGlobals());

describe('AdsTerra launch & placement configuration', () => {
  it('defines the three exact production AdsTerra placement keys and containers', () => {
    expect(ADSTERRA_PLACEMENTS.native.key).toBe('e0c885251e9929836e281ac4ae518b0c');
    expect(ADSTERRA_PLACEMENTS.native.containerId).toBe('container-e0c885251e9929836e281ac4ae518b0c');
    expect(ADSTERRA_PLACEMENTS.banner320x50.key).toBe('7b13c295ef63ac5deb4e243191de0df6');
    expect(ADSTERRA_PLACEMENTS.banner320x50.width).toBe(320);
    expect(ADSTERRA_PLACEMENTS.banner320x50.height).toBe(50);
    expect(ADSTERRA_PLACEMENTS.banner728x90.key).toBe('1dc2e19c430f34e5e1d924aeb166ae89');
    expect(ADSTERRA_PLACEMENTS.banner728x90.width).toBe(728);
    expect(ADSTERRA_PLACEMENTS.banner728x90.height).toBe(90);
    expect(resolvePlacement('banner', false, 'apexballvalueswiki.github.io').key).toBe('1dc2e19c430f34e5e1d924aeb166ae89');
    expect(resolvePlacement('banner', true, 'apexballvalueswiki.github.io').key).toBe('7b13c295ef63ac5deb4e243191de0df6');
    expect(buildAdsterraBannerSrcDoc(ADSTERRA_PLACEMENTS.banner728x90)).toContain('1dc2e19c430f34e5e1d924aeb166ae89');
  });

  it('defines the three exact Test Realm (zenithvalues.github.io) placements and bauval.org tags', () => {
    expect(TEST_REALM_ADSTERRA_PLACEMENTS.native).toMatchObject({
      key: 'e0c885251e9929836e281ac4ae518b0c',
      containerId: 'container-e0c885251e9929836e281ac4ae518b0c',
      fetchPriority: 'high',
      invokeUrl: 'https://bauval.org/21/e0c885251e9929836e281ac4ae518b0c',
    });
    expect(TEST_REALM_ADSTERRA_PLACEMENTS.banner320x50).toMatchObject({
      key: '7b13c295ef63ac5deb4e243191de0df6',
      width: 320,
      height: 50,
      cfAsync: false,
      invokeUrl: 'https://bauval.org/22/7b13c295ef63ac5deb4e243191de0df6',
    });
    expect(TEST_REALM_ADSTERRA_PLACEMENTS.banner728x90).toMatchObject({
      key: '1dc2e19c430f34e5e1d924aeb166ae89',
      width: 728,
      height: 90,
      cfAsync: false,
      invokeUrl: 'https://bauval.org/22/1dc2e19c430f34e5e1d924aeb166ae89',
    });

    vi.stubGlobal('window', { location: { hostname: 'zenithvalues.github.io' }, dispatchEvent: vi.fn() });
    expect(resolvePlacement('native').key).toBe('e0c885251e9929836e281ac4ae518b0c');
    expect(resolvePlacement('banner', false).key).toBe('1dc2e19c430f34e5e1d924aeb166ae89');
    expect(resolvePlacement('banner', true).key).toBe('7b13c295ef63ac5deb4e243191de0df6');

    const src728 = buildAdsterraBannerSrcDoc(TEST_REALM_ADSTERRA_PLACEMENTS.banner728x90);
    expect(src728).toContain('"key":"1dc2e19c430f34e5e1d924aeb166ae89"');
    expect(src728).toContain('data-cfasync="false" src="https://bauval.org/22/1dc2e19c430f34e5e1d924aeb166ae89"');

    const src320 = buildAdsterraBannerSrcDoc(TEST_REALM_ADSTERRA_PLACEMENTS.banner320x50);
    expect(src320).toContain('"key":"7b13c295ef63ac5deb4e243191de0df6"');
    expect(src320).toContain('data-cfasync="false" src="https://bauval.org/22/7b13c295ef63ac5deb4e243191de0df6"');
  });

  it('loads automatically on the Test Realm after maintenance confirmation, independently of statistics settings', () => {
    vi.stubGlobal('window', { location: { hostname: 'zenithvalues.github.io' }, dispatchEvent: vi.fn() });
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    vi.stubGlobal('localStorage', {
      getItem: (key) => key === 'apex-privacy-choice-v3'
        ? JSON.stringify({ version: 3, localStats: false })
        : null,
    });
    setAdsEnabled(true);
    setAdsRoute('/');
    expect(ADS_LAUNCH_READY).toBe(true);
    expect(areAdsAllowed()).toBe(true);

    setAdsEnabled(false);
    expect(areAdsAllowed()).toBe(false);

    expect(isAdsAllowedHost('localhost')).toBe(false);
    expect(isAdsAllowedHost('example.com')).toBe(false);
    expect(isAdsAllowedHost('not-zenithvalues.example')).toBe(false);
  });

  it('permits bauval.org and dynamic ad-creative sub-resources in index.html CSP', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
    expect(cspMatch).toBeTruthy();
    const csp = cspMatch[1];
    expect(csp).toContain('https://bauval.org');
    expect(csp).toContain('https://*.bauval.org');
    expect(csp).toMatch(/script-src[^;]*'unsafe-inline'[^;]*https:/);
    expect(csp).toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(csp).not.toMatch(/script-src[^;]*'sha256-/);
    expect(csp).toMatch(/frame-src[^;]*https:/);
    expect(csp).toMatch(/connect-src[^;]*https:/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it('excludes legal, admin, theme-editor and unknown routes while allowing minigames', () => {
    expect(isAdsAllowedPath('/privacy')).toBe(false);
    expect(isAdsAllowedPath('/terms')).toBe(false);
    expect(isAdsAllowedPath('/admin')).toBe(false);
    expect(isAdsAllowedPath('/theme-editor')).toBe(false);
    expect(isAdsAllowedPath('/achievements')).toBe(false);
    expect(isAdsAllowedPath('/not-a-page')).toBe(false);
    expect(isAdsAllowedPath('/wiki')).toBe(true);
    expect(isAdsAllowedPath('/values/calculator')).toBe(true);
    expect(isAdsAllowedPath('/minigames')).toBe(true);
    expect(isAdsAllowedPath('/minigames/ball-knowledge')).toBe(true);
    expect(isAdsAllowedPath('/minigames/ballonomics')).toBe(true);
    expect(isAdsAllowedPath('/minigames/balling')).toBe(true);
  });

  it('keeps optional multi-unit sizes disabled until keys are configured and avoids duplicate slots on shared pages', () => {
    for (const optionalSlot of ['banner300x250', 'banner468x60', 'banner160x600', 'banner160x300']) {
      expect(resolvePlacement(optionalSlot, false, 'apexballvalueswiki.github.io')).toBeNull();
      expect(resolvePlacement(optionalSlot, false, 'zenithvalues.github.io')).toBeNull();
    }

    // WikiHome, ValuesHome, TradeCalculator inherit top banner + bottom native from PageShell
    for (const rel of [
      'src/pages/wiki/WikiHome.jsx',
      'src/pages/values/ValuesHome.jsx',
      'src/pages/values/TradeCalculator.jsx',
    ]) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src).not.toContain('<AdSlot');
    }

    const shellSrc = readFileSync(resolve(process.cwd(), 'src/components/PageShell.jsx'), 'utf8');
    expect(shellSrc.match(/placement="banner"/g)?.length || 0).toBe(1);
    expect(shellSrc.match(/placement="native"/g)?.length || 0).toBe(1);

    const homeSrc = readFileSync(resolve(process.cwd(), 'src/pages/Home.jsx'), 'utf8');
    expect(homeSrc.match(/placement="banner"/g)?.length || 0).toBe(1);
    expect(homeSrc.match(/placement="native"/g)?.length || 0).toBe(1);

    for (const rel of [
      'src/pages/minigames/MinigamesHome.jsx',
      'src/pages/minigames/Ballonomics.jsx',
      'src/pages/minigames/Balling.jsx',
    ]) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src.match(/placement="banner"/g)?.length || 0).toBe(1);
      expect(src.match(/placement="native"/g)?.length || 0).toBe(1);
    }
  });
});
