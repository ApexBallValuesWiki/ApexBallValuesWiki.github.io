// ============================================================================
// Origin tags — badges showing obtainability tiers (Normal, Seasonal,
// Exclusive, Limited, Unobtainable). Canonical tier ordering places Normal
// units first, followed by Seasonal, Exclusive, Limited, and Unobtainable,
// sorted strictly A-Z within each obtainability tier.
// ============================================================================

export const UNIT_TAGS = ['Normal', 'Seasonal', 'Exclusive', 'Unobtainable', 'Limited'];

export const ORIGIN_TIER_ORDER = ['Normal', 'Seasonal', 'Exclusive', 'Limited', 'Unobtainable'];

const TAG_STYLE = {
  Normal: { color: '#a7b0bd' },
  Seasonal: { color: '#7cd4ff' },
  Exclusive: { color: '#c04dff' },
  Unobtainable: { color: '#ff5c5c' },
  Limited: { color: '#ff9d3b' },
};

/**
 * Resolve the origin tag for a unit/entity object. Always returns
 * { label, color } — units without a special category get "Normal".
 */
export function originTag(entity) {
  if (!entity) return { label: 'Normal', color: TAG_STYLE.Normal.color };
  const cats = typeof entity.category === 'string' && entity.category.trim()
    ? [entity.category.trim()]
    : Array.isArray(entity.categories) && entity.categories.length
      ? entity.categories
      : [];
  const hit = cats.find((c) => c && c !== 'Standard' && TAG_STYLE[c]);
  const label = hit || 'Normal';
  return { label, color: TAG_STYLE[label].color };
}

export function originRank(entity) {
  const { label } = originTag(entity);
  const idx = ORIGIN_TIER_ORDER.indexOf(label);
  return idx === -1 ? ORIGIN_TIER_ORDER.length : idx;
}

/**
 * Map any stored category value onto the current tag list.
 */
export function normalizeUnitTag(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  return TAG_STYLE[clean] && clean !== 'Standard' ? clean : 'Normal';
}

/**
 * Split a unit list into origin sections sorted A-Z inside each tier:
 * Normal -> Seasonal -> Exclusive -> Limited -> Unobtainable.
 */
export function groupByOrigin(entities = []) {
  const buckets = new Map();
  for (const entity of entities) {
    const { label, color } = originTag(entity);
    if (!buckets.has(label)) buckets.set(label, { tag: label, color, units: [] });
    buckets.get(label).units.push(entity);
  }
  return [...buckets.values()]
    .sort((a, b) => ORIGIN_TIER_ORDER.indexOf(a.tag) - ORIGIN_TIER_ORDER.indexOf(b.tag))
    .map((bucket) => ({
      ...bucket,
      units: [...bucket.units].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base', numeric: true })
      ),
    }));
}
