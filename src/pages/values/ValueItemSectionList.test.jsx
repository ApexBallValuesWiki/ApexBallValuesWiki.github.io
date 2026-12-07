import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const baked = JSON.parse(readFileSync(join(process.cwd(), 'public/overrides/staticOverrides.json'), 'utf8'));
const graveyard = baked.itemOverrides['graveyardkey'] || baked.itemOverrides['graveyard-key'];
const graveyardSlug = graveyard?.slug || 'graveyardkey';
const graveyardVal = baked.valueOverrides[graveyardSlug] || baked.valueOverrides['graveyard-key'];
const storage = baked.itemOverrides['more-storage'];

vi.mock('../../context/DataContext', () => ({
  useData: () => ({
    itemRows: [
      { ...graveyard, slug: graveyardSlug, updatedAt: graveyard.updated_at, updatedByName: graveyard.updated_by_name },
      { ...storage, slug: 'more-storage', updatedAt: storage.updated_at, updatedByName: storage.updated_by_name },
    ],
    crates: [],
    getValueEntryBySlug: (slug) => {
      if (slug === graveyardSlug) {
        return {
          ...graveyard,
          ...graveyardVal,
          slug: graveyardSlug,
          tradeValue: graveyardVal.baseValue,
          tradeValueMax: graveyardVal.baseValueMax,
          updatedAt: graveyardVal.updated_at,
          updatedByName: graveyard.updated_by_name,
          hasValue: true,
        };
      }
      return null;
    },
  }),
}));

import ValueItemSectionList from './ValueItemSectionList';

describe('ValueItemSectionList bylines', () => {
  it('renders Last updated byline on Artifacts and Gamepasses cards', () => {
    const artifactsHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/values/artifacts']}>
        <ValueItemSectionList sectionPath="artifacts" />
      </MemoryRouter>
    );
    expect(artifactsHtml).toContain('Graveyard Key');
    expect(artifactsHtml).toContain('Last updated by JustABacon |');

    const gamepassesHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/values/gamepasses']}>
        <ValueItemSectionList sectionPath="gamepasses" />
      </MemoryRouter>
    );
    expect(gamepassesHtml).toContain('More Storage');
    expect(gamepassesHtml).toContain('Last updated by JustABacon |');
  });

  it('omits Last updated byline on Crates cards', () => {
    const cratesHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/values/crates']}>
        <ValueItemSectionList sectionPath="crates" />
      </MemoryRouter>
    );
    expect(cratesHtml).not.toContain('Last updated by');
  });
});
