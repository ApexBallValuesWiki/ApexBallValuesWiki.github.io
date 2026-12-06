/**
 * Active WIKI item sections — ONE source of truth shared by:
 *   - AppRoutes (registers /wiki/<path> and /wiki/<path>/:slug)
 *   - TOP_NAV_LINKS / WikiHome (renders quick-browse cards)
 *   - Search (resolves admin-created items to their section URL)
 */

export const WIKI_ITEM_SECTIONS = [
  { path: 'artifacts', label: 'Artifacts', adminGroups: ['Artifact', 'Key'], staticGroups: ['Artifacts'] },
  { path: 'gamepasses', label: 'Gamepasses', adminGroups: ['Gamepass'], staticGroups: [] },
  { path: 'materials', label: 'Materials', adminGroups: ['Material', 'Materials'], staticGroups: ['Materials'] },
  { path: 'crates', label: 'Crates', adminGroups: ['Crate', 'Crates'], staticGroups: ['Crates'] },
];

export function wikiSectionByPath(path) {
  return WIKI_ITEM_SECTIONS.find((section) => section.path === path) || null;
}

export function wikiSectionForAdminGroup(group) {
  return WIKI_ITEM_SECTIONS.find((section) => section.adminGroups.includes(group)) || null;
}
