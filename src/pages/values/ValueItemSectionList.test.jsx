import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const fixtures = vi.hoisted(() => {
  const updatedAt = '2026-11-15T14:11:56.976Z';
  const graveyard = {
    slug: 'graveyardkey',
    name: 'Graveyard Key',
    group: 'Artifact',
    description: 'Opens a connection to the graveyard.',
    updatedAt,
    updatedByName: 'JustABacon',
  };
  const moreStorage = {
    slug: 'more-storage',
    name: 'More Storage',
    group: 'Gamepass',
    description: 'Increases inventory storage.',
    updatedAt,
    updatedByName: 'JustABacon',
  };
  return {
    graveyard,
    moreStorage,
    itemRows: [graveyard, moreStorage],
    graveyardValue: {
      ...graveyard,
      baseValue: 7000,
      baseValueMax: 10500,
      gems: 6500,
      coins: 650000,
      demand: 'Below Average',
      scarcity: 'Flooded',
      trend: 'stable',
      tradeValue: 7000,
      tradeValueMax: 10500,
      hasValue: true,
    },
  };
});

vi.mock('../../context/DataContext', () => ({
  useData: () => ({
    itemRows: fixtures.itemRows,
    crates: [],
    getValueEntryBySlug: (slug) => (slug === fixtures.graveyard.slug ? fixtures.graveyardValue : null),
  }),
}));

import ValueItemSectionList from './ValueItemSectionList';

describe('ValueItemSectionList', () => {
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

  it('shows a useful empty state when a section has no entries', () => {
    const originalItems = fixtures.itemRows;
    fixtures.itemRows = [];
    try {
      const gamepassesHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={['/values/gamepasses']}>
          <ValueItemSectionList sectionPath="gamepasses" />
        </MemoryRouter>
      );
      expect(gamepassesHtml).toContain('Nothing in this section yet');
      expect(gamepassesHtml).not.toContain('value-item-grid');
    } finally {
      fixtures.itemRows = originalItems;
    }
  });
});
