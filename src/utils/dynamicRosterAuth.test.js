import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  saveAdminCredentials,
  saveAdminSessionToken,
  saveAdminRole,
  getAdminRole,
  clearAdminCredentials,
} from './adminSession';
import { TEAM_MEMBERS, registerRuntimeTeamMember, getTeamMember, getDisplayName } from './teamMembers';
import { computeUnlocks } from './themeUnlocks';
import { requestAdminSession, fetchAdminRoles } from './apexClient';

function installMemoryStorages() {
  const mk = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); },
      clear: () => { map.clear(); },
    };
  };
  globalThis.localStorage = mk();
  globalThis.sessionStorage = mk();
}

describe('dynamic team roster authentication', () => {
  beforeEach(() => {
    installMemoryStorages();
    vi.restoreAllMocks();
  });

  it('registers dynamic member profiles at runtime without mutating static TEAM_MEMBERS', () => {
    const dynamicEmail = 'www.author.yeh@gmail.com';
    expect(TEAM_MEMBERS[dynamicEmail]).toBeUndefined();

    registerRuntimeTeamMember(dynamicEmail, { name: 'Mark', roleKey: 'editor' });
    expect(TEAM_MEMBERS[dynamicEmail]).toBeUndefined();
    expect(getTeamMember(dynamicEmail)).toMatchObject({ name: 'Mark', roleKey: 'editor', roleLabel: 'Editor' });
    expect(getDisplayName(dynamicEmail, true)).toBe('Mark 📝 (Editor)');
  });

  it('persists and clears dynamic roles cleanly in adminSession', () => {
    saveAdminCredentials('www.author.yeh@gmail.com', 'strong-passcode');
    expect(getAdminRole()).toBeNull();

    saveAdminRole('admin');
    expect(getAdminRole()).toBe('admin');

    clearAdminCredentials();
    expect(getAdminRole()).toBeNull();
  });

  it('grants admin reward theme unlocks for dynamic admin/owner roles', () => {
    const unlocks = computeUnlocks({ adminEmail: 'dynamic.admin@example.com', adminRole: 'admin' });
    expect(unlocks.admin).toBe(true);
    expect(unlocks.all).toBe(true);

    const editorUnlocks = computeUnlocks({ adminEmail: 'www.author.yeh@gmail.com', adminRole: 'editor' });
    expect(editorUnlocks.admin).toBe(false);
  });

  it('captures role and name from /session and live /roles responses', async () => {
    const email = 'www.author.yeh@gmail.com';
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          token: 'tok.123',
          expiresAt: Date.now() + 60000,
          email,
          role: 'editor',
          name: 'Mark',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ [email]: 'admin' }),
      });

    saveAdminCredentials(email, 'strong-passcode');
    const ok = await requestAdminSession(email, 'strong-passcode');
    expect(ok).toBe(true);
    expect(getAdminRole()).toBe('editor');
    expect(getTeamMember(email).name).toBe('Mark');

    const rolesRes = await fetchAdminRoles();
    expect(rolesRes.ok).toBe(true);
    expect(rolesRes.roles[email]).toBe('admin');
    expect(getAdminRole()).toBe('admin');
  });

  it('never hard-blocks login or status verification on static TEAM_MEMBERS', () => {
    const adminHomeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/admin/AdminHome.jsx'), 'utf8');
    const hookSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useAdminStatus.js'), 'utf8');
    expect(adminHomeSrc).not.toContain('Email not found on the Testing team roster');
    expect(hookSrc).not.toContain('if (!member');
    expect(hookSrc).toContain('/roles');
    expect(saveAdminSessionToken).toBeTypeOf('function');
  });
});
