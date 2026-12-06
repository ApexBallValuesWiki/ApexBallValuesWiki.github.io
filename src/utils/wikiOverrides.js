import staticOverridesJson from '../data/overrides/staticOverrides.json';
import { withUnitDisplayName } from './unitNames';

function cleanEmpty(value) {
  return value === '' || value === null ? undefined : value;
}

export function rowToWikiOverride(row, slug) {
  const targetRow = row || (slug ? staticOverridesJson?.wikiOverrides?.[slug] : null);
  if (!targetRow) return null;
  const primaryImage = cleanEmpty(targetRow.image_url) ?? cleanEmpty(targetRow.imageUrl);
  const altImage = cleanEmpty(targetRow.imageUrl) && cleanEmpty(targetRow.imageUrl) !== primaryImage
    ? cleanEmpty(targetRow.imageUrl)
    : undefined;
  return {
    name: cleanEmpty(targetRow.name),
    rarity: cleanEmpty(targetRow.rarity),
    imageUrl: primaryImage,
    fallbackImageUrl: altImage,
    description: cleanEmpty(targetRow.description),
    type: cleanEmpty(targetRow.type),
    rawType: cleanEmpty(targetRow.raw_type),
    category: cleanEmpty(targetRow.category),
    placementLimit: cleanEmpty(targetRow.placement_limit),
    totalCost: cleanEmpty(targetRow.total_cost),
    customUnit: targetRow.custom_unit || undefined,
    earlyGameRank: targetRow.early_game_rank ?? undefined,
    lateGameRank: targetRow.late_game_rank ?? undefined,
    obtain: Array.isArray(targetRow.obtain) ? targetRow.obtain : undefined,
    passive: cleanEmpty(targetRow.passive),
    ability: cleanEmpty(targetRow.ability),
    synergy: cleanEmpty(targetRow.synergy),
    minMaxStats: targetRow.min_max_stats && typeof targetRow.min_max_stats === 'object' ? targetRow.min_max_stats : undefined,
    upgrades: Array.isArray(targetRow.upgrades) ? targetRow.upgrades : undefined,
    liveWikiOverride: true,
    wikiUpdatedAt: targetRow.updated_at,
  };
}

export function mergeWikiOverride(unit, override) {
  if (!unit || !override) return unit;
  const isShiny = Boolean(unit.shiny || String(unit.slug || '').startsWith('shiny-'));
  const cleanOverride = Object.fromEntries(
    Object.entries(override).filter(([key, value]) => {
      if (value === undefined) return false;
      if (isShiny && (key === 'imageUrl' || key === 'image_url' || key === 'fallbackImageUrl' || key === 'image') && override.__fromBaseSlug) {
        return false;
      }
      return true;
    })
  );
  // Keep `categories` in sync with an overridden `category` so every consumer
  // (tag badges, unobtainable checks, filters) sees the admin's edit.
  if (cleanOverride.category) cleanOverride.categories = [cleanOverride.category];
  return withUnitDisplayName({ ...unit, ...cleanOverride });
}
