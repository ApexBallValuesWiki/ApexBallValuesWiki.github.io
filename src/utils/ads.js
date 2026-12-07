// AdsTerra placements for the Apex public site and Test Realm.
// Placements load automatically on allow-listed routes once live maintenance
// status is confirmed clear, unless VITE_ADS_ENABLED is explicitly false.

export const ADS_LAUNCH_READY = import.meta.env.VITE_ADS_ENABLED !== 'false';

const PRODUCTION_HOSTS = new Set(['apexballvalueswiki.github.io']);
const TEST_REALM_HOSTS = new Set(['zenithvalues.github.io']);

const CONTENT_EXACT = new Set([
  '/',
  '/wiki',
  '/wiki/compare',
  '/wiki/maps',
  '/wiki/traits',
  '/values',
  '/values/calculator',
  '/values/afford',
  '/minigames',
  '/minigames/ball-knowledge',
  '/minigames/ballonomics',
  '/minigames/balling',
  '/fanart',
]);

const CONTENT_PREFIXES = ['/wiki/', '/values/'];

const EXCLUDED_EXACT = new Set([
  '/privacy',
  '/terms',
  '/cookies',
  '/cookie-policy',
  '/disclaimer',
  '/legal',
  '/about',
  '/contact',
  '/credits',
  '/changelog',
  '/achievements',
  '/bug-report',
  '/theme-editor',
  '/themes',
  '/invite',
  '/admin',
]);

const DEFAULT_BANNER_BASE = (import.meta.env.VITE_ADSTERRA_BANNER_BASE || 'https://www.highperformanceformat.com').replace(/\/+$/, '');
const DEFAULT_NATIVE_URL = import.meta.env.VITE_ADSTERRA_NATIVE_URL || 'https://www.effectivegatecpm.com/e0c885251e9929836e281ac4ae518b0c/invoke.js';

const DEFAULT_TEST_REALM_BANNER_BASE = (import.meta.env.VITE_ADSTERRA_TEST_BANNER_BASE || 'https://bauval.org/22').replace(/\/+$/, '');
const DEFAULT_TEST_REALM_NATIVE_URL = import.meta.env.VITE_ADSTERRA_TEST_NATIVE_URL || 'https://bauval.org/21/e0c885251e9929836e281ac4ae518b0c';

function buildOptionalBanner(id, width, height, rawKey, bannerBase, cfAsync = false) {
  const key = String(rawKey || '').trim().replace(/[^a-f0-9]/gi, '');
  if (!key) return null;
  const invokeUrl = cfAsync
    ? `${bannerBase}/${key}/invoke.js`
    : `${bannerBase}/${key}`;
  return Object.freeze({
    id,
    format: 'iframe',
    key,
    width,
    height,
    ...(cfAsync ? {} : { cfAsync: false }),
    invokeUrl,
  });
}

export const ADSTERRA_PLACEMENTS = Object.freeze({
  native: Object.freeze({
    id: 'native',
    format: 'native',
    key: 'e0c885251e9929836e281ac4ae518b0c',
    containerId: 'container-e0c885251e9929836e281ac4ae518b0c',
    invokeUrl: DEFAULT_NATIVE_URL,
  }),
  banner320x50: Object.freeze({
    id: 'banner320x50',
    format: 'iframe',
    key: '7b13c295ef63ac5deb4e243191de0df6',
    width: 320,
    height: 50,
    invokeUrl: `${DEFAULT_BANNER_BASE}/7b13c295ef63ac5deb4e243191de0df6/invoke.js`,
  }),
  banner728x90: Object.freeze({
    id: 'banner728x90',
    format: 'iframe',
    key: '1dc2e19c430f34e5e1d924aeb166ae89',
    width: 728,
    height: 90,
    invokeUrl: `${DEFAULT_BANNER_BASE}/1dc2e19c430f34e5e1d924aeb166ae89/invoke.js`,
  }),
  banner300x250: buildOptionalBanner('banner300x250', 300, 250, import.meta.env.VITE_ADSTERRA_300X250_KEY, DEFAULT_BANNER_BASE, true),
  banner468x60: buildOptionalBanner('banner468x60', 468, 60, import.meta.env.VITE_ADSTERRA_468X60_KEY, DEFAULT_BANNER_BASE, true),
  banner160x600: buildOptionalBanner('banner160x600', 160, 600, import.meta.env.VITE_ADSTERRA_160X600_KEY, DEFAULT_BANNER_BASE, true),
  banner160x300: buildOptionalBanner('banner160x300', 160, 300, import.meta.env.VITE_ADSTERRA_160X300_KEY, DEFAULT_BANNER_BASE, true),
});

export const TEST_REALM_ADSTERRA_PLACEMENTS = Object.freeze({
  native: Object.freeze({
    id: 'native',
    format: 'native',
    key: 'e0c885251e9929836e281ac4ae518b0c',
    containerId: 'container-e0c885251e9929836e281ac4ae518b0c',
    fetchPriority: 'high',
    invokeUrl: DEFAULT_TEST_REALM_NATIVE_URL,
  }),
  banner320x50: Object.freeze({
    id: 'banner320x50',
    format: 'iframe',
    key: '7b13c295ef63ac5deb4e243191de0df6',
    width: 320,
    height: 50,
    cfAsync: false,
    invokeUrl: `${DEFAULT_TEST_REALM_BANNER_BASE}/7b13c295ef63ac5deb4e243191de0df6`,
  }),
  banner728x90: Object.freeze({
    id: 'banner728x90',
    format: 'iframe',
    key: '1dc2e19c430f34e5e1d924aeb166ae89',
    width: 728,
    height: 90,
    cfAsync: false,
    invokeUrl: `${DEFAULT_TEST_REALM_BANNER_BASE}/1dc2e19c430f34e5e1d924aeb166ae89`,
  }),
  banner300x250: buildOptionalBanner('banner300x250', 300, 250, import.meta.env.VITE_ADSTERRA_TEST_300X250_KEY, DEFAULT_TEST_REALM_BANNER_BASE, false),
  banner468x60: buildOptionalBanner('banner468x60', 468, 60, import.meta.env.VITE_ADSTERRA_TEST_468X60_KEY, DEFAULT_TEST_REALM_BANNER_BASE, false),
  banner160x600: buildOptionalBanner('banner160x600', 160, 600, import.meta.env.VITE_ADSTERRA_TEST_160X600_KEY, DEFAULT_TEST_REALM_BANNER_BASE, false),
  banner160x300: buildOptionalBanner('banner160x300', 160, 300, import.meta.env.VITE_ADSTERRA_TEST_160X300_KEY, DEFAULT_TEST_REALM_BANNER_BASE, false),
});

let maintenanceClear = false;
let currentPath = '';

export function isTestRealmHost(hostOverride) {
  if (typeof window === 'undefined' && hostOverride === undefined) return false;
  const host = String(hostOverride ?? window.location?.hostname ?? '').toLowerCase();
  return TEST_REALM_HOSTS.has(host);
}

export function isAdsAllowedHost(hostOverride) {
  if (typeof window === 'undefined' && hostOverride === undefined) return false;
  const host = String(hostOverride ?? window.location?.hostname ?? '').toLowerCase();
  return PRODUCTION_HOSTS.has(host) || isTestRealmHost(host);
}

export function getPlacementsForHost(hostOverride) {
  return isTestRealmHost(hostOverride) ? TEST_REALM_ADSTERRA_PLACEMENTS : ADSTERRA_PLACEMENTS;
}

export function isAdsAllowedPath(path) {
  const clean = String(path || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (EXCLUDED_EXACT.has(clean) || clean.startsWith('/admin/')) return false;
  if (CONTENT_EXACT.has(clean)) return true;
  return CONTENT_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

function notifyChange() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('apex-ads-state'));
  }
}

export function scrubAdCode() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  document.querySelectorAll('script[data-apex-adsterra="true"]').forEach((el) => el.remove());
  document.querySelectorAll('[data-apex-adsterra-container="true"]').forEach((el) => {
    el.innerHTML = '';
  });
}

export function setAdsEnabled(on) {
  maintenanceClear = Boolean(on);
  if (!areAdsAllowed()) scrubAdCode();
  notifyChange();
}

export function setAdsRoute(path) {
  currentPath = String(path || '');
  if (!areAdsAllowed()) scrubAdCode();
  notifyChange();
}

export function areAdsAllowed() {
  return ADS_LAUNCH_READY
    && isAdsAllowedHost()
    && maintenanceClear
    && isAdsAllowedPath(currentPath);
}

export function resolvePlacement(placement, isMobile = false, hostOverride) {
  const placements = getPlacementsForHost(hostOverride);
  if (placement === 'native') return placements.native || null;
  if (placement === 'banner320x50') return placements.banner320x50 || null;
  if (placement === 'banner728x90') return placements.banner728x90 || null;
  if (placement === 'banner300x250') return placements.banner300x250 || null;
  if (placement === 'banner468x60') return placements.banner468x60 || null;
  if (placement === 'banner160x600') return placements.banner160x600 || null;
  if (placement === 'banner160x300') return placements.banner160x300 || null;
  if (placement === 'banner' || placement === 'home' || placement === 'calculator') {
    return isMobile ? (placements.banner320x50 || null) : (placements.banner728x90 || null);
  }
  return null;
}

export function buildAdsterraBannerSrcDoc(spec) {
  if (!spec || spec.format !== 'iframe') return '';
  const safeKey = String(spec.key || '').replace(/[^a-f0-9]/gi, '');
  const width = Number(spec.width) || 320;
  const height = Number(spec.height) || 50;
  const invokeUrl = String(spec.invokeUrl || '');
  const cfAsyncAttr = spec.cfAsync === false ? ' data-cfasync="false"' : '';
  const optionsJson = JSON.stringify({
    key: safeKey,
    format: 'iframe',
    height,
    width,
    params: {},
  });
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; display: flex; align-items: center; justify-content: center; }
    </style>
  </head>
  <body>
    <script type="text/javascript">var atOptions = ${optionsJson}; window.__apexAdError = false;</script>
    <script type="text/javascript"${cfAsyncAttr} src="${invokeUrl}" onerror="window.__apexAdError=true"></script>
  </body>
</html>`;
}
