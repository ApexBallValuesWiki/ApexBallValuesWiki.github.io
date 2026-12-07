// First-party choice for OPTIONAL on-device visit statistics. Essential
// settings and game progress do not depend on this choice. AdsTerra placements
// are configured separately and, as disclosed in the Privacy/Cookie notices,
// may load automatically on eligible routes.
export const PRIVACY_CHOICE_KEY = 'apex-privacy-choice-v3';
export const PRIVACY_CHANGE_EVENT = 'apex-privacy-choice-changed';
export const PRIVACY_OPEN_EVENT = 'apex-open-privacy-choices';

const LEGACY_PRIVACY_KEYS = ['apex-privacy-choice-v2', 'apex-privacy-choice-v1'];
const OPTIONAL_KEYS = ['apex-analytics-v1', 'apex-recent-searches-v1'];

export function getPrivacyChoice() {
  try {
    const rawCurrent = localStorage.getItem(PRIVACY_CHOICE_KEY);
    if (rawCurrent) {
      const parsed = JSON.parse(rawCurrent);
      if (typeof parsed?.localStats === 'boolean') {
        return { version: 3, localStats: parsed.localStats, at: parsed.at || null };
      }
    }

    // Preserve the prior local-statistics choice while migrating the key. Any
    // legacy advertising choice is intentionally ignored; ads are not gated by
    // this statistics-only control.
    for (const key of LEGACY_PRIVACY_KEYS) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.localStats === 'boolean') {
        return {
          version: Number(parsed.version) || (key.endsWith('v1') ? 1 : 2),
          localStats: parsed.localStats,
          at: parsed.at || null,
        };
      }
    }
    return null;
  } catch { return null; }
}

export function getStatsChoice() {
  return getPrivacyChoice()?.localStats ?? null;
}

export function localStatsAllowed() {
  return getStatsChoice() === true;
}

export function savePrivacyChoice({ localStats = false } = {}) {
  const choice = { version: 3, localStats: Boolean(localStats), at: new Date().toISOString() };
  try {
    localStorage.setItem(PRIVACY_CHOICE_KEY, JSON.stringify(choice));
    LEGACY_PRIVACY_KEYS.forEach((key) => localStorage.removeItem(key));
    if (!choice.localStats) {
      // Rejecting removes optional usage history while preserving game progress.
      OPTIONAL_KEYS.forEach((key) => localStorage.removeItem(key));
      const progressKey = 'apex-achievement-progress-v1';
      const raw = localStorage.getItem(progressKey);
      if (raw) {
        const progress = JSON.parse(raw);
        for (const field of ['visited_pages', 'last_visit_date', 'visit_dates', 'daily_streak', 'days_active']) delete progress[field];
        localStorage.setItem(progressKey, JSON.stringify(progress));
      }
    }
  } catch { /* storage may be blocked */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PRIVACY_CHANGE_EVENT));
}

/** Back-compat helper used by the local-statistics callers. */
export function saveStatsChoice(allow) {
  savePrivacyChoice({ localStats: Boolean(allow) });
}

export function openPrivacyChoices() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PRIVACY_OPEN_EVENT));
}

/** Remove this app's local keys only, not remote reports or other site data. */
export function clearApexLocalData() {
  try {
    for (const storage of [localStorage, sessionStorage]) {
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key?.startsWith('apex-'));
      keys.forEach((key) => storage.removeItem(key));
    }
  } catch { /* Browser storage may be unavailable. */ }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRIVACY_CHANGE_EVENT));
    window.dispatchEvent(new Event('apex-admin-auth-changed'));
  }
}
