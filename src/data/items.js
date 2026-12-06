import { ITEM_CONSUMABLES, ITEM_ARTIFACTS, ITEM_GAMEPASSES, ITEM_MATERIALS, ITEM_CURRENCIES, ITEM_CRATES } from './taxonomy';
import { buildStub, mergeOverrides } from './placeholders';
import { slugify } from '../utils/slug';

// ITEMS DATABASE — Consumables, Materials, Currencies, Crates
// Same override pattern as units.js: fill ITEM_OVERRIDES keyed by slug(name).
// ITEM SCHEMA: slug, name, group, description, obtain, effect, baseValue

export const ITEM_OVERRIDES = {
  // 'frost-key': {
  //   description: 'Unlocks the Frozen Crate.',
  //   obtain: { method: 'Purchase', source: 'Shop', dropRate: null, notes: '' },
  //   effect: 'Opens 1 Frozen Crate.',
  //   baseValue: 0,
  // },
};

function buildGroup(names, group) {
  const stubs = names.map((name) => buildStub(name, { group }));
  return mergeOverrides(stubs, ITEM_OVERRIDES);
}

const LEGACY_ARTIFACT_NAMES = new Set(ITEM_ARTIFACTS.map((name) => name.toLowerCase()));
export const CONSUMABLES = buildGroup(
  ITEM_CONSUMABLES.filter((name) => !LEGACY_ARTIFACT_NAMES.has(name.toLowerCase())),
  'Consumables',
);
export const ARTIFACTS = buildGroup(ITEM_ARTIFACTS, 'Artifacts');
export const GAMEPASSES = buildGroup(ITEM_GAMEPASSES, 'Gamepass');
export const MATERIALS = buildGroup(ITEM_MATERIALS, 'Materials');
export const CURRENCIES = buildGroup(ITEM_CURRENCIES, 'Currencies');
export const CRATES = buildGroup(ITEM_CRATES, 'Crates');

export const ITEM_GROUPS = {
  Consumables: CONSUMABLES,
  Artifacts: ARTIFACTS,
  Gamepass: GAMEPASSES,
  Materials: MATERIALS,
  Currencies: CURRENCIES,
  Crates: CRATES,
};

export const ALL_ITEMS = Object.values(ITEM_GROUPS).flat();

export function getItemBySlug(slug) {
  return ALL_ITEMS.find((i) => i.slug === slugify(slug));
}
