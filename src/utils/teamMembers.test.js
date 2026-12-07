import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { TEAM_MEMBERS, getTeamMember, getDisplayName } from './teamMembers';

// The worker is the authentication source of truth. This test fails the build
// if the two rosters ever drift again (the exact bug found during the audit).
const workerSource = readFileSync(
  new URL('../../scripts/cloudflare-proxy-worker.js', import.meta.url),
  'utf8',
);

function workerRoster() {
  const match = workerSource.match(/const BASE_TEAM_ROLES = \{([\s\S]*?)\n\};/);
  if (!match) throw new Error('BASE_TEAM_ROLES block not found in worker');
  const roles = {};
  const entry = /'([^']+@[^']+)'\s*:\s*'([^']+)'/g;
  let found;
  while ((found = entry.exec(match[1]))) roles[found[1]] = found[2];
  return roles;
}

function workerPublicNames() {
  const match = workerSource.match(/export const TEAM_PUBLIC_NAMES = \{([\s\S]*?)\n\};/);
  if (!match) throw new Error('TEAM_PUBLIC_NAMES block not found in worker');
  const names = {};
  const entry = /'([^']+@[^']+)'\s*:\s*'([^']+)'/g;
  let found;
  while ((found = entry.exec(match[1]))) names[found[1]] = found[2];
  return names;
}

describe('team roster', () => {
  it('matches the Apex baseline role roster in both worker and client', () => {
    const expected = {
      'gustavo.rb1410@gmail.com': 'owner',
      'bananatempest25@gmail.com': 'admin',
      'johnmustard129@gmail.com': 'admin',
      'isaacconnan@gmail.com': 'admin',
      'bigbig4780@gmail.com': 'editor',
      'mnlghtapexhelper@gmail.com': 'editor',
      'knwasdo@gmail.com': 'editor',
      'destroyha3@gmail.com': 'editor',
    };
    const worker = workerRoster();
    const client = Object.fromEntries(
      Object.entries(TEAM_MEMBERS).map(([email, member]) => [email, member.roleKey]),
    );
    expect(worker).toEqual(expected);
    expect(client).toEqual(expected);
  });

  it('matches the Apex baseline public names in both worker and client', () => {
    const expected = {
      'gustavo.rb1410@gmail.com': 'Gustavo',
      'bananatempest25@gmail.com': 'Nemuiito',
      'johnmustard129@gmail.com': 'Silly Goober',
      'isaacconnan@gmail.com': 'Izak',
      'bigbig4780@gmail.com': 'Horren Balls',
      'mnlghtapexhelper@gmail.com': 'Moonlight',
      'knwasdo@gmail.com': 'Knwasdo',
      'destroyha3@gmail.com': 'Nose',
    };
    const worker = workerPublicNames();
    const client = Object.fromEntries(
      Object.entries(TEAM_MEMBERS).map(([email, member]) => [email, member.name]),
    );
    expect(worker).toEqual(expected);
    expect(client).toEqual(expected);
  });

  it('registers Moonlight as a least-privilege editor', () => {
    const member = getTeamMember('mnlghtapexhelper@gmail.com');
    expect(member.name).toBe('Moonlight');
    expect(member.roleKey).toBe('editor');
    expect(getDisplayName('mnlghtapexhelper@gmail.com')).toContain('Moonlight');
  });

  it('re-registers Nose as a least-privilege editor', () => {
    const worker = workerRoster();
    expect(worker['destroyha3@gmail.com']).toBe('editor');
    const member = getTeamMember('destroyha3@gmail.com');
    expect(member.name).toBe('Nose');
    expect(member.roleKey).toBe('editor');
  });

  it('keeps credentials out of both rosters', () => {
    const block = workerSource.match(/const BASE_TEAM_ROLES = \{([\s\S]*?)\n\};/)?.[1] || '';
    expect(block).not.toMatch(/\b(passcode|password|secret)\s*:/i);
    expect(JSON.stringify(TEAM_MEMBERS)).not.toMatch(/\b(passcode|password|secret)\s*:/i);
  });
});
