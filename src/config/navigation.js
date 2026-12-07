import { UNIT_RARITIES } from '../data/taxonomy';
import { WIKI_ITEM_SECTIONS } from './wikiSections';
import { encodeRouteParam } from '../utils/routeParams';

export const TOP_NAV_LINKS = [
  {
    to: '/wiki',
    label: 'WIKI',
    children: [
      { to: '/wiki', label: 'WIKI Hub', desc: 'Overview & all rarity tiers', icon: 'hub' },
      { to: '/wiki/units/search', label: 'Search Units', desc: 'Find any unit across all rarities', icon: 'search' },
      { to: '/wiki/units/Normie', label: 'Units (Normie → Secrets)', desc: 'Stats, upgrades & rarity tiers', icon: 'units' },
      { to: '/wiki/units/Omegas', label: 'Omega Units', desc: 'Endgame stat sheets & scaling', icon: 'units' },
      { to: '/wiki/compare', label: 'Unit Comparison', desc: 'Side-by-side stat cards & ladders', icon: 'compare' },
      { to: '/wiki/maps', label: 'Maps', desc: 'Browse map art, difficulty & details', icon: 'maps' },
      { to: '/wiki/skins/Normie', label: 'Skins', desc: 'Browse skins by rarity', icon: 'skins' },
      { to: '/wiki/shiny-skins/Normie', label: 'Shiny Skins', desc: 'Browse shiny skins by rarity', icon: 'skins' },
      { to: '/wiki/artifacts', label: 'Artifacts', desc: 'Keys & rare collectibles', icon: 'items' },
      { to: '/wiki/gamepasses', label: 'Gamepasses', desc: 'Store passes & perks', icon: 'items' },
      { to: '/wiki/materials', label: 'Materials', desc: 'Crafting & upgrade mats', icon: 'items' },
      { to: '/wiki/crates', label: 'Crates', desc: 'Crate drops & odds', icon: 'items' },
    ],
  },
  {
    to: '/values',
    label: 'VALUES',
    matchPaths: ['/values'],
    children: [
      { to: '/values', label: 'Values Hub', desc: 'Overview & all rarity tiers', icon: 'hub' },
      { to: '/values/units/search', label: 'Search Unit Values', desc: 'Find any unit estimate & demand', icon: 'search' },
      { to: '/values/units/Normie', label: 'Units (Normie → Secrets)', desc: 'Market estimates, demand & scarcity', icon: 'units' },
      { to: '/values/units/Omegas', label: 'Omega Values', desc: 'High-tier market valuations', icon: 'units' },
      { to: '/values/calculator', label: 'Trade Calculator', desc: 'Compare values on both sides', icon: 'calculator' },
      { to: '/values/afford', label: 'What Can I Afford?', desc: 'Reverse budget unit finder', icon: 'afford' },
      { to: '/values/artifacts', label: 'Artifacts', desc: 'Values for keys & artifacts', icon: 'items' },
      { to: '/values/gamepasses', label: 'Gamepasses', desc: 'Values for store gamepasses', icon: 'items' },
      { to: '/values/crates', label: 'Crates', desc: 'Values for collectible crates', icon: 'items' },
    ],
  },
  {
    to: '/minigames',
    label: 'MINIGAMES & AWARDS',
    matchPaths: ['/minigames', '/achievements'],
    children: [
      { to: '/minigames', label: 'All Minigames', desc: 'Daily puzzles & Arcade hub', icon: 'minigames' },
      { to: '/minigames/ball-knowledge', label: 'Ball Knowledge', desc: 'Guess the unit from upgrade clues', icon: 'knowledge' },
      { to: '/minigames/ballonomics', label: 'Ballonomics', desc: 'Higher or lower trade value challenge', icon: 'ballonomics' },
      { to: '/minigames/balling', label: 'Balling', desc: 'Identify the pixelated unit icon', icon: 'balling' },
      { to: '/achievements', label: 'Achievements', desc: 'Trophies, streaks & theme rewards', icon: 'achievements' },
    ],
  },
  {
    to: '/theme-editor',
    label: 'THEME',
    children: [
      { to: '/theme-editor', label: 'Theme Studio', desc: 'Full appearance customizer', icon: 'studio' },
      { to: '/theme-editor?tab=colors', label: 'Colors & Palette', desc: 'Presets, accents & harmony', icon: 'colors' },
      { to: '/theme-editor?tab=surfaces', label: 'Surfaces & Chrome', desc: 'Top bar style, glass & radii', icon: 'surfaces' },
      { to: '/theme-editor?tab=motion', label: 'Motion & FX', desc: '3D scenes, glow & cursor aura', icon: 'motion' },
      { to: '/theme-editor?tab=access', label: 'Accessibility', desc: 'Contrast, font size & colorblind', icon: 'access' },
      { to: '/theme-editor?tab=advanced', label: 'Rewards & FX', desc: 'Unlocked achievement themes', icon: 'rewards' },
      { to: '/theme-editor?tab=vault', label: 'Vault & Share', desc: 'Save, export & import themes', icon: 'vault' },
    ],
  },
];

export const ADMIN_TOP_NAV = {
  to: '/admin',
  label: 'ADMIN',
  children: [
    { to: '/admin', label: 'Dashboard', desc: 'Overview, publish queue & status', icon: 'dashboard' },
    { to: '/admin?view=values&tool=values', label: 'Values Editor', desc: 'Manage unit & item trade values', icon: 'edit-values' },
    { to: '/admin?view=wiki&tool=wiki', label: 'WIKI Editor', desc: 'Manage units, crates & items', icon: 'edit-wiki' },
    { to: '/admin?view=discord-bot', label: 'Discord Bot', desc: 'Bot status, automod, leveling & logs', icon: 'dashboard' },
    { to: '/admin?view=logs', label: 'Logs & Info', desc: 'Audit history & contributions', icon: 'logs' },
    { to: '/admin?view=bugs', label: 'Bug Reports', desc: 'Review community bug reports', icon: 'bugs' },
    { to: '/admin?view=announcements', label: 'Announcements', desc: 'Site-wide banners & notices', icon: 'announcements' },
  ],
};

export const MOBILE_NAV_LINKS = [
  { to: '/wiki', label: 'Wiki', icon: '📖' },
  { to: '/values', label: 'Values', icon: '💰' },
  { to: '/values/calculator', label: 'Calc', icon: '🧮' },
  { to: '/minigames', label: 'Games', icon: '🎮' },
  { to: '/achievements', label: 'Awards', icon: '🏆' },
  { to: '/theme-editor', label: 'Theme', icon: '🎨' },
];

export const SHORTCUT_ROUTES = {
  w: '/wiki',
  v: '/values',
  c: '/values/calculator',
  b: '/minigames',
  t: '/theme-editor',
};

// Kept as metadata exports only; sidebars were retired in favor of Top Bar navigation.
export const WIKI_NAV = [
  {
    label: 'Units',
    base: '/wiki/units',
    searchPath: '/wiki/units/search',
    children: UNIT_RARITIES.map((r) => ({ label: r, path: `/wiki/units/${encodeRouteParam(r)}` })),
  },
  { label: 'Unit Comparison', base: '/wiki/compare', path: '/wiki/compare' },
  { label: 'Maps', base: '/wiki/maps', path: '/wiki/maps' },
  { label: 'Skins', base: '/wiki/skins', path: '/wiki/skins/Normie' },
  { label: 'Shiny Skins', base: '/wiki/shiny-skins', path: '/wiki/shiny-skins/Normie' },
  {
    label: 'Items & Gear',
    base: '/wiki/items',
    children: WIKI_ITEM_SECTIONS.map((section) => ({ label: section.label, path: `/wiki/${section.path}` })),
  },
];

export const VALUES_NAV = [
  {
    label: 'Units',
    base: '/values/units',
    searchPath: '/values/units/search',
    children: UNIT_RARITIES.map((r) => ({ label: r, path: `/values/units/${encodeRouteParam(r)}` })),
  },
  {
    label: 'Items & Gear',
    base: '/values/items',
    children: [
      { label: 'Artifacts', path: '/values/artifacts' },
      { label: 'Gamepasses', path: '/values/gamepasses' },
      { label: 'Crates', path: '/values/crates' },
    ],
  },
  { label: 'Trade Calculator', base: '/values/calculator', path: '/values/calculator' },
  { label: 'What Can I Afford?', base: '/values/afford', path: '/values/afford' },
];
