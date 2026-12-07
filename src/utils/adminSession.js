// Editor credentials live in sessionStorage, never localStorage, and expire
// after one shift. When the deployed Worker supports /session, a short-lived
// signed token replaces the plaintext passcode. The cached UI role below is
// only a display hint; every access decision must use a live Worker response.
import { TEAM_MEMBERS } from './teamMembers';

const EMAIL_KEY = 'apex-admin-email-v1';
const PASSCODE_KEY = 'apex-admin-passcode-v1';
const TOKEN_KEY = 'apex-admin-session-v1';
const EXPIRES_KEY = 'apex-admin-expires-v1';
const ROLE_KEY = 'apex-admin-role-v1';
const FALLBACK_TTL_MS = 8 * 60 * 60 * 1000;

function store() {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; }
  catch { return null; }
}

function clearLegacyLocalStorage() {
  try {
    localStorage.removeItem(EMAIL_KEY);
    localStorage.removeItem(PASSCODE_KEY);
  } catch { /* storage may be blocked */ }
}

export function saveAdminCredentials(email, passcode) {
  const s = store();
  if (!s) return;
  s.setItem(EMAIL_KEY, String(email || '').trim().toLowerCase());
  s.setItem(PASSCODE_KEY, String(passcode || ''));
  s.setItem(EXPIRES_KEY, String(Date.now() + FALLBACK_TTL_MS));
  s.removeItem(TOKEN_KEY);
  s.removeItem(ROLE_KEY);
  clearLegacyLocalStorage();
}

export function getAdminCredentials() {
  const s = store();
  if (!s) return { email: '', passcode: '' };
  const expires = Number(s.getItem(EXPIRES_KEY) || 0);
  if (expires && Date.now() > expires) {
    clearAdminCredentials();
    return { email: '', passcode: '' };
  }
  return {
    email: (s.getItem(EMAIL_KEY) || '').trim().toLowerCase(),
    passcode: s.getItem(PASSCODE_KEY) || '',
  };
}

export function saveAdminSessionToken(token, expiresAt, email, role = null) {
  const s = store();
  if (!s) return;
  s.setItem(TOKEN_KEY, String(token || ''));
  s.setItem(EXPIRES_KEY, String(Number(expiresAt) || Date.now() + FALLBACK_TTL_MS));
  if (email) s.setItem(EMAIL_KEY, String(email).trim().toLowerCase());
  if (role) saveAdminRole(role); // display hint only; never an authorization decision
  // The passcode is no longer needed on this device once a signed session
  // exists. Remove it so an XSS cannot read a long-lived shared secret.
  s.removeItem(PASSCODE_KEY);
  clearLegacyLocalStorage();
}

export function getAdminSessionToken() {
  const s = store();
  if (!s) return '';
  const expires = Number(s.getItem(EXPIRES_KEY) || 0);
  if (expires && Date.now() > expires) {
    clearAdminCredentials();
    return '';
  }
  return s.getItem(TOKEN_KEY) || '';
}

export function getAdminEmail() {
  const s = store();
  if (!s) return '';
  return (s.getItem(EMAIL_KEY) || '').trim().toLowerCase();
}

/**
 * Cache a role that was returned by authenticated GET /roles. This is useful
 * for labels and appearance only; callers must not use it to authorize access.
 */
export function saveAdminRole(role) {
  const s = store();
  const normalized = String(role || '').trim().toLowerCase();
  if (!s || !getAdminEmail() || !['owner', 'admin', 'editor'].includes(normalized)) return;
  s.setItem(ROLE_KEY, JSON.stringify({ email: getAdminEmail(), role: normalized }));
}

/** Return a display-only cached/static role. Never use this as authorization. */
export function getAdminRole() {
  const email = getAdminEmail();
  if (!email) return null;
  const s = store();
  try {
    const cached = JSON.parse(s?.getItem(ROLE_KEY) || 'null');
    if (cached?.email === email && ['owner', 'admin', 'editor'].includes(cached.role)) return cached.role;
  } catch { /* ignore an invalid role hint */ }
  return TEAM_MEMBERS[email]?.roleKey || null;
}

export function clearAdminCredentials() {
  const s = store();
  if (s) [EMAIL_KEY, PASSCODE_KEY, TOKEN_KEY, EXPIRES_KEY, ROLE_KEY].forEach((key) => s.removeItem(key));
  clearLegacyLocalStorage();
}

export function hasAdminAuth() {
  return Boolean(getAdminSessionToken() || getAdminCredentials().passcode);
}
