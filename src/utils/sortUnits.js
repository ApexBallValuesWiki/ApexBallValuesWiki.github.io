import { UNIT_RARITIES } from '../data/taxonomy';
import { originRank } from './originTag';

// Position of each rarity in the canonical ladder (Normie -> Shiny ???).
// "Shiny <Rarity>" intentionally sits right after its base rarity.
const RARITY_ORDER = new Map(UNIT_RARITIES.map((rarity, index) => [rarity, index]));

function rarityRank(rarity) {
  const rank = RARITY_ORDER.get(rarity);
  return rank == null ? UNIT_RARITIES.length : rank;
}

function compareNameAZ(a, b) {
  return (a.name || '').localeCompare(b.name || '', undefined, {
    sensitivity: 'base',
    numeric: true,
  });
}

/**
 * Sort units by obtainability tier first
 * (Normal -> Seasonal -> Exclusive -> Limited -> Unobtainable), then A-Z.
 * Used inside rarity list views and pickers where rarity is shared or secondary.
 */
export function sortUnitsByOriginThenName(units) {
  return [...units].sort((a, b) => {
    const byOrigin = originRank(a) - originRank(b);
    if (byOrigin !== 0) return byOrigin;
    return compareNameAZ(a, b);
  });
}

/**
 * Sort units by rarity first (following the official rarity ladder),
 * then by obtainability tier (Normal -> Seasonal -> Exclusive -> Limited -> Unobtainable),
 * then alphabetically A-Z by name.
 */
export function sortUnitsByRarityThenName(units) {
  return [...units].sort((a, b) => {
    const byRarity = rarityRank(a.rarity) - rarityRank(b.rarity);
    if (byRarity !== 0) return byRarity;
    const byOrigin = originRank(a) - originRank(b);
    if (byOrigin !== 0) return byOrigin;
    return compareNameAZ(a, b);
  });
}

/**
 * Group + sort a list of units into rarity buckets. Each bucket keeps the
 * canonical rarity order and its units follow Normal -> Seasonal -> Exclusive -> Unobtainable
 * and A-Z within each bucket.
 */
export function groupAndSortUnitsByRarity(units) {
  return UNIT_RARITIES
    .map((rarity) => ({
      rarity,
      units: sortUnitsByRarityThenName(units.filter((u) => u.rarity === rarity)),
    }))
    .filter((group) => group.units.length > 0);
}
