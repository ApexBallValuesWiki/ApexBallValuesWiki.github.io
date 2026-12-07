// TEAM ROSTER — the Worker is the authority. This checked-in list only
// supplies friendly labels for known Apex editors; a name here never grants
// admin access without a successful live GET /roles response.
// Roles: owner | admin | editor. Match scripts/cloudflare-proxy-worker.js.
export const TEAM_MEMBERS = {
  'gustavo.rb1410@gmail.com': { name: 'Gustavo', roleKey: 'owner', roleLabel: 'Owner', icon: '👑' },
  'bananatempest25@gmail.com': { name: 'Nemuiito', roleKey: 'admin', roleLabel: 'Co-Owner', icon: '👑' },
  'johnmustard129@gmail.com': { name: 'Silly Goober', roleKey: 'admin', roleLabel: 'Admin', icon: '🎩' },
  'isaacconnan@gmail.com': { name: 'Izak', roleKey: 'admin', roleLabel: 'Admin', icon: '🎩' },
  'bigbig4780@gmail.com': { name: 'Horren Balls', roleKey: 'editor', roleLabel: 'Editor', icon: '📃' },
  'mnlghtapexhelper@gmail.com': { name: 'Moonlight', roleKey: 'editor', roleLabel: 'Editor', icon: '🌙' },
  'knwasdo@gmail.com': { name: 'Knwasdo', roleKey: 'editor', roleLabel: 'Editor', icon: '📝' },
  'destroyha3@gmail.com': { name: 'Nose', roleKey: 'editor', roleLabel: 'Editor', icon: '📃' },
};

const DYNAMIC_TEAM_MEMBERS = new Map();
const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', editor: 'Editor' };
const ROLE_ICONS = { owner: '👑', admin: '🎩', editor: '📝' };

/** Cache display metadata learned from an authenticated live worker response. */
export function registerRuntimeTeamMember(email, { name, roleKey } = {}) {
  if (!email) return;
  const clean = String(email).trim().toLowerCase();
  if (!clean || TEAM_MEMBERS[clean]) return;
  const prev = DYNAMIC_TEAM_MEMBERS.get(clean) || {};
  const cleanRole = ROLE_LABELS[roleKey] ? roleKey : (prev.roleKey || 'editor');
  const cleanName = String(name || '').trim() || prev.name || clean.split('@')[0];
  DYNAMIC_TEAM_MEMBERS.set(clean, {
    name: cleanName,
    roleKey: cleanRole,
    roleLabel: ROLE_LABELS[cleanRole],
    icon: ROLE_ICONS[cleanRole],
  });
}

export function clearRuntimeTeamMembers() {
  DYNAMIC_TEAM_MEMBERS.clear();
}

export function getTeamMember(email) {
  if (!email) return { name: 'Anonymous', roleLabel: 'Editor', icon: '👤' };
  const clean = String(email).trim().toLowerCase();
  return TEAM_MEMBERS[clean] || DYNAMIC_TEAM_MEMBERS.get(clean) || { name: clean.split('@')[0], roleLabel: 'Editor', icon: '👤' };
}

export function getDisplayName(email, withRole = false) {
  const member = getTeamMember(email);
  return withRole ? `${member.name} ${member.icon} (${member.roleLabel})` : `${member.name} ${member.icon}`;
}
