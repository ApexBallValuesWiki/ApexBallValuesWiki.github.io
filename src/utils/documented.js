/**
 * Determines whether a WIKI or catalogue entry should be treated as documented
 * so completed entries do not carry a stale "Pending" badge.
 *
 * Units keep strict `entry.documented` semantics so unobtainable placeholders
 * (`shadowball`, `zomball`, `grimreaper`) stay flagged as pending.
 * Non-unit entries (Artifacts, Gamepasses, Crates, Materials, Currencies,
 * Maps, Skins, Reforges/Traits) count as documented whenever `entry.documented`
 * is true OR any documentation content field is populated.
 */
function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasObtain(obtain) {
  if (!obtain) return false;
  if (typeof obtain === 'string') return obtain.trim().length > 0;
  if (Array.isArray(obtain)) return obtain.some((line) => hasText(String(line ?? '')));
  if (typeof obtain === 'object') {
    return ['method', 'source', 'dropRate', 'notes'].some((key) => hasText(String(obtain[key] ?? '')));
  }
  return false;
}

function hasChances(chances) {
  if (!chances) return false;
  if (typeof chances === 'string') return chances.trim().length > 0;
  if (Array.isArray(chances)) return chances.length > 0;
  if (typeof chances === 'object') return Object.keys(chances).length > 0;
  return false;
}

export function isEntryDocumented(entry, { isUnit = false } = {}) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.documented === true) return true;

  const looksLikeUnit = Boolean(
    isUnit
    || entry.unavailableData
    || Array.isArray(entry.upgrades)
    || (entry.rarity && !entry.group && !entry.category && entry.difficulty == null && entry.chances == null)
  );
  if (looksLikeUnit) return false;

  return Boolean(
    hasText(entry.description)
    || hasText(entry.effect)
    || hasText(entry.specials)
    || hasText(entry.bonus)
    || hasText(entry.difficulty)
    || hasText(entry.unlockRequirement)
    || hasText(entry.unlock_requirement)
    || hasText(entry.pity)
    || (entry.price != null && String(entry.price).trim() !== '')
    || hasObtain(entry.obtain)
    || hasChances(entry.chances)
    || hasText(entry.image_url)
    || hasText(entry.imageUrl)
    || hasText(entry.image)
    || (Array.isArray(entry.statBonuses) && entry.statBonuses.length > 0)
  );
}
