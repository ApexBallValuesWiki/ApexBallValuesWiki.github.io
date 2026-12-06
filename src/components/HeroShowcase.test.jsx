import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import HeroShowcase from './HeroShowcase';
import { HERO_ARTWORK } from '../data/heroArtwork';

describe('supplied artwork hero', () => {
  it('uses only the supplied collection with a clean kinetic hero', () => {
    // Supplying arbitrary live unit data must not alter the fixed hero deck.
    const units = [{ slug: 'unsupplied-live-unit', name: 'Unsupplied Live Unit', imageUrl: '/not-supplied.png' }];
    const html = renderToStaticMarkup(<MemoryRouter><HeroShowcase units={units} /></MemoryRouter>);
    expect(html).toContain('data-unit-count="38"');
    expect(HERO_ARTWORK.map((entry) => entry.slug)).toEqual(
      expect.arrayContaining(['shadow-prince', 'jester', 'zeus-ball']),
    );
    expect(HERO_ARTWORK.map((entry) => entry.slug)).not.toContain('nightmare-ball');
    expect(html).toContain('/provided/wukongball.png');
    expect(html).toContain('/hero-desktop/wukongball.webp');
    expect(html).toContain('media="(min-width: 761px)"');
    expect(html).toContain('Wukong artwork');
    expect(html).toContain('apex-hero-mini-controls');
    expect(html).toContain('Previous hero artwork');
    expect(html).toContain('Pause hero showcase');
    expect(html).toContain('Next hero artwork');
    expect(html).not.toContain('/not-supplied.png');
    expect(html).not.toContain('Unsupplied Live Unit');
    for (const oldCopy of ['Featured unit', 'A guide to Ball Tower Defense', 'Discover the index', 'Made for the game']) expect(html).not.toContain(oldCopy);
    expect(html).not.toMatch(/<(canvas|video)\b/);
  });
});
