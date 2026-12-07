import { useEffect, useState } from 'react';
import { getAdminCredentials, getAdminEmail, getAdminSessionToken, saveAdminRole, clearAdminCredentials } from '../utils/adminSession';
import { registerRuntimeTeamMember } from '../utils/teamMembers';
import { APEX_KV_URL, getAdminHeaders } from '../utils/apexClient';

const ADMIN_ROLES = new Set(['owner', 'admin', 'editor']);
export function isAdminRole(role) {
  return ADMIN_ROLES.has(String(role || '').trim().toLowerCase());
}

const NOT_LOGGED_IN = { loading: false, isAdmin: false, role: null, email: null };
const VERIFY_INTERVAL_MS = 15000;
let verification = null;
let cached = null;

/**
 * Verify the current browser credential against the live authenticated Worker
 * roster. A stored/static role is never a fallback: network errors, 404s,
 * malformed payloads and missing roster entries all fail closed.
 */
async function verifySavedCredentials({ force = false } = {}) {
  const email = getAdminEmail();
  const { passcode } = getAdminCredentials();
  const token = getAdminSessionToken();
  if (!email || (!token && !passcode)) return NOT_LOGGED_IN;

  const key = `${email}\0${token || passcode}`;
  if (!force && cached?.key === key && Date.now() < cached.expires) return cached.result;
  if (verification?.key === key) return verification.promise;

  const promise = (async () => {
    const response = await fetch(`${APEX_KV_URL}/roles`, {
      headers: getAdminHeaders(),
      cache: 'no-store',
    }).catch(() => null);

    if (!response?.ok) {
      if (response?.status === 401 || response?.status === 403) clearAdminCredentials();
      const result = NOT_LOGGED_IN;
      cached = { key, result, expires: Date.now() + 3000 };
      return result;
    }

    const rolesMap = await response.json().catch(() => null);
    if (!rolesMap || typeof rolesMap !== 'object' || Array.isArray(rolesMap)) {
      const result = NOT_LOGGED_IN;
      cached = { key, result, expires: Date.now() + 3000 };
      return result;
    }

    const normalized = Object.fromEntries(
      Object.entries(rolesMap).map(([rawEmail, rawRole]) => [
        String(rawEmail).trim().toLowerCase(),
        String(rawRole || '').trim().toLowerCase(),
      ]),
    );
    const liveRole = normalized[email];
    if (!isAdminRole(liveRole)) {
      const result = NOT_LOGGED_IN;
      cached = { key, result, expires: Date.now() + 3000 };
      return result;
    }

    // These are UI/display caches populated only from the authenticated live
    // response. They are not consulted as proof of authorization.
    saveAdminRole(liveRole);
    registerRuntimeTeamMember(email, { roleKey: liveRole });
    const result = { loading: false, isAdmin: true, role: liveRole, email };
    cached = { key, result, expires: Date.now() + VERIFY_INTERVAL_MS };
    return result;
  })().finally(() => { if (verification?.key === key) verification = null; });
  verification = { key, promise };
  return promise;
}

export function notifyAdminAuthChange() {
  cached = null;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('apex-admin-auth-changed'));
}

export function useAdminStatus() {
  const [state, setState] = useState({ loading: true, isAdmin: false, role: null, email: null });
  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async (force = false) => {
      const check = ++generation;
      const result = await verifySavedCredentials({ force });
      if (active && check === generation) setState(result);
    };
    const onStorage = (event) => {
      if (!event.key || ['apex-admin-email-v1', 'apex-admin-passcode-v1', 'apex-admin-session-v1', 'apex-admin-expires-v1'].includes(event.key)) {
        cached = null;
        refresh(true);
      }
    };
    const onFocus = () => refresh(true);
    refresh(true);
    const timer = window.setInterval(() => refresh(true), VERIFY_INTERVAL_MS);
    window.addEventListener('apex-admin-auth-changed', onFocus);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('apex-admin-auth-changed', onFocus);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  return state;
}
