import { describe, expect, it } from 'vitest';
import { collectImageCandidates, sanitizeImageUrl } from './localAssets';
import { getPublicUnitIcon, getUnitIcon } from '../data/unitIcons';
import { rowToWikiOverride } from './wikiOverrides';

describe('unit image fallback resolution', () => {
  it('filters junk strings and deduplicates fallback candidates in priority order', () => {
    expect(sanitizeImageUrl('None')).toBeNull();
    expect(sanitizeImageUrl('null')).toBeNull();
    expect(sanitizeImageUrl('  ')).toBeNull();

    const list = collectImageCandidates(
      'None',
      'https://apex-db.apexballtd-admin.workers.dev/image/poisonball?v=1',
      '/images/units/unit-images-poisonball-1784062254778-poisonball.png',
      '/images/units/unit-images-poisonball-1784062254778-poisonball.png',
    );
    expect(list).toEqual([
      'https://apex-db.apexballtd-admin.workers.dev/image/poisonball?v=1',
      '/images/units/unit-images-poisonball-1784062254778-poisonball.png',
    ]);
  });

  it('preserves divergent camelCase imageUrl as fallbackImageUrl in rowToWikiOverride', () => {
    const over = rowToWikiOverride({
      name: 'PoisonBall',
      image_url: 'https://apex-db.apexballtd-admin.workers.dev/image/poisonball?v=1794862246226',
      imageUrl: '/images/units/unit-images-poisonball-1784062254778-poisonball.png',
    }, 'poisonball');
    expect(over.imageUrl).toBe('https://apex-db.apexballtd-admin.workers.dev/image/poisonball?v=1794862246226');
    expect(over.fallbackImageUrl).toBe('/images/units/unit-images-poisonball-1784062254778-poisonball.png');
  });

  it('provides a bundled or local public fallback for all mapped Normie units without leaking normal art onto shiny units', () => {
    const mapped = [
      ['ball', false],
      ['eletricball', false],
      ['fireball', false],
      ['iceball', false],
      ['poisonball', false],
      ['shiny-ball', true],
      ['shiny-eletricball', true],
      ['shiny-fireball', true],
      ['shiny-iceball', true],
    ];
    for (const [slug, shiny] of mapped) {
      const fallback = getUnitIcon(slug, shiny) || getPublicUnitIcon(slug, shiny);
      expect(fallback, `missing fallback for ${slug}`).toBeTruthy();
    }
    expect(getPublicUnitIcon('shiny-poisonball', true)).toBeNull();
  });
});
