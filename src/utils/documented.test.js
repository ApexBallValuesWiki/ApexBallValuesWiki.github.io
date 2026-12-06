import { describe, expect, it } from 'vitest';
import { isEntryDocumented } from './documented';

describe('isEntryDocumented', () => {
  it('treats populated non-unit entries as documented even when documented flag is missing or false', () => {
    expect(isEntryDocumented({
      slug: 'more-storage',
      name: 'More Storage',
      group: 'Gamepass',
      description: 'Adds +50 storage.',
      effect: '+50 unit storage slots.',
      obtain: 'Roblox Store',
    })).toBe(true);

    expect(isEntryDocumented({
      slug: 'graveyard-key',
      name: 'Graveyard Key',
      group: 'Artifact',
      description: 'Opens the Mausoleum Crate.',
    })).toBe(true);

    expect(isEntryDocumented({
      slug: 'frozen-crate',
      name: 'Frozen Crate',
      group: 'Crates',
      documented: false,
      chances: { FrostBall: '50%' },
    })).toBe(true);

    expect(isEntryDocumented({
      slug: 'tundra',
      name: 'Tundra',
      documented: false,
      difficulty: 'Hard',
    })).toBe(true);

    expect(isEntryDocumented({
      slug: 'horseman-s-cloak',
      name: "Horseman's Cloak",
      kind: 'material',
      image_url: 'data:image/webp;base64,UklGRk==',
    })).toBe(true);
  });

  it('keeps empty non-unit stubs and undocumented units marked as pending', () => {
    expect(isEntryDocumented({ slug: 'frost-key', name: 'Frost Key', group: 'Artifacts', documented: false })).toBe(false);
    expect(isEntryDocumented({ slug: 'shadowball', rarity: 'Rares', category: 'Unobtainable', unavailableData: true, image_url: 'data:image/webp;base64,UklGRk==', documented: false })).toBe(false);
    expect(isEntryDocumented({ slug: 'kingball', rarity: 'Mythics', documented: false }, { isUnit: true })).toBe(false);
  });
});
