// ============================================================================
// REWARD THEMES — special themes/VFX unlocked by completing achievement
// sets. Admins (owner/admin on the roster) unlock everything, including the
// exclusive APEX Team theme. Golden Completionist is unlocked strictly by
// earning every achievement (or team admin access) and cannot be recreated
// with normal Theme Studio pickers.
// ============================================================================

import { ACHIEVEMENTS } from './achievements';
import { TEAM_MEMBERS } from './teamMembers';
import { getAdminEmail, getAdminRole } from './adminSession';

export const REWARD_MODES = [
  { id: 'none', label: 'None', icon: '🚫', desc: 'No reward overlay. Uses your standard theme colors and effects.' },
  { id: 'knowledge', label: 'Knowledge Rise', icon: '🧠', category: 'Ball Knowledge', color: '#7cff45', particles: true, desc: 'Custom rising question sigils and star sparkles drift softly in the background.' },
  { id: 'ballonomics', label: 'Money Grid', icon: '📈', category: 'Ballonomics', color: '#ffd94d', desc: 'Faceted coins and diamond gems inlaid on the grid with interactive click glints.' },
  { id: 'retro', label: 'Retro Ball', icon: '🟪', category: 'Balling', color: '#ff7ad9', desc: 'Arcade bevel framing paired with an optional 8-bit pixel font toggle (clean Montserrat when off).' },
  { id: 'premium', label: 'Premium Aura', icon: '👑', category: 'General', color: '#ffd76a', desc: 'Ambient aura backdrop and refined gilded card highlights.' },
  { id: 'completionist', label: 'Golden Completionist', icon: '🏆', category: 'Completionist', color: '#f7d060', particles: true, desc: 'Radiant aura, dense floating particles, and gilded foil framing — customizable with your Reward Color & glyph.' },
  { id: 'admin', label: 'APEX Team', icon: '🎩', adminOnly: true, color: '#ffd76a', particles: true, desc: 'Exclusive to the team running the site, with prestige crown particles and aura.' },
];

export const ACHIEVEMENTS_KEY = 'apex-achievements-v1';
export const ADMIN_EMAIL_KEY = 'apex-admin-email-v1';

function isCategoryComplete(unlocked, category) {
  return ACHIEVEMENTS
    .filter((a) => a.category === category)
    .every((a) => unlocked.has(a.id));
}

/** Pure: which reward themes are unlocked, given achievement ids + email. */
export function computeUnlocks({ unlockedIds = [], adminEmail = null, adminRole = null } = {}) {
  const unlocked = new Set(unlockedIds);
  const member = adminEmail ? TEAM_MEMBERS[String(adminEmail).trim().toLowerCase()] : null;
  const resolvedRole = adminRole || member?.roleKey || null;
  const isAdmin = Boolean(resolvedRole === 'owner' || resolvedRole === 'admin');

  const knowledge = isCategoryComplete(unlocked, 'Ball Knowledge');
  const ballonomics = isCategoryComplete(unlocked, 'Ballonomics');
  const retro = isCategoryComplete(unlocked, 'Balling');
  const premium = isCategoryComplete(unlocked, 'General');
  const all = isAdmin || (knowledge && ballonomics && retro && premium);
  const everyOther = ACHIEVEMENTS.filter((a) => a.id !== 'gen-completionist').every((a) => unlocked.has(a.id));
  const completionist = isAdmin || unlocked.has('gen-completionist') || everyOther;

  return {
    knowledge,
    ballonomics,
    retro,
    premium,
    completionist,
    admin: isAdmin,
    all,
  };
}

/** True when `mode` may be applied right now. */
export function isRewardAllowed(mode, unlocks) {
  if (!mode || mode === 'none') return true;
  const u = unlocks;
  if (!u) return false;
  if (mode === 'admin') return u.admin;
  if (mode === 'completionist') return Boolean(u.completionist || u.admin);
  return Boolean(u.all || u[mode]);
}

/** How many achievements remain in a reward's category (for lock labels). */
export function remainingFor(modeId) {
  let unlocked = new Set();
  try {
    const raw = localStorage.getItem(ACHIEVEMENTS_KEY);
    if (raw) unlocked = new Set((JSON.parse(raw) || []).map((a) => a.id || a));
  } catch { /* storage unavailable */ }
  if (modeId === 'completionist') {
    return ACHIEVEMENTS.filter((a) => !unlocked.has(a.id)).length;
  }
  const mode = REWARD_MODES.find((m) => m.id === modeId);
  if (!mode?.category) return 0;
  return ACHIEVEMENTS.filter((a) => a.category === mode.category && !unlocked.has(a.id)).length;
}

/** Live unlock state from localStorage (achievements + saved admin email). */
export function getUnlockedRewards() {
  let unlockedIds = [];
  let adminEmail = null;
  let adminRole = null;
  try {
    const raw = localStorage.getItem(ACHIEVEMENTS_KEY);
    if (raw) unlockedIds = (JSON.parse(raw) || []).map((a) => a.id || a);
  } catch { /* storage unavailable */ }
  try {
    adminEmail = getAdminEmail();
    adminRole = getAdminRole();
  } catch { /* storage unavailable */ }
  return computeUnlocks({ unlockedIds, adminEmail, adminRole });
}
