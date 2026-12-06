import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { DataProvider } from './context/DataContext';
import Header from './components/Header';
import Home from './pages/Home';
import UnitCompareV2 from './pages/wiki/UnitCompareV2';
import ThemeStudio from './pages/ThemeStudio';
import WikiItemSectionList from './pages/wiki/WikiItemSectionList';
import WikiSectionHeader from './components/wiki/WikiSectionHeader';
import SectionSubnav from './components/SectionSubnav';
import { getAchievements } from './utils/achievements';
import { UNIT_RARITIES } from './data/taxonomy';
import { TOP_NAV_LINKS, ADMIN_TOP_NAV } from './config/navigation';

describe('redesign regression suite', () => {
  it('renders clean borderless logo, centered dropdown nav, and no Quick Presets in Header', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <DataProvider>
          <Header />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('site-header-home');
    expect(html).not.toContain('brand-mark');
    expect(html).not.toContain('header-search-btn');
    expect(html).not.toContain('Search Ctrl K');
    expect(html).not.toContain('Quick Presets');
    for (const link of TOP_NAV_LINKS) {
      expect(html).toContain(link.label.replace(/&/g, '&amp;'));
      expect(Array.isArray(link.children) && link.children.length).toBeGreaterThan(0);
      for (const child of link.children) {
        expect(typeof child.icon === 'string' && child.icon.length > 0).toBe(true);
      }
    }
    expect(Array.isArray(ADMIN_TOP_NAV.children) && ADMIN_TOP_NAV.children.length).toBeGreaterThan(0);
    for (const child of ADMIN_TOP_NAV.children) {
      expect(typeof child.icon === 'string' && child.icon.length > 0).toBe(true);
    }
  });

  it('places Values, Trade, and Community artwork on the right column with no distinct WIKI block', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <DataProvider>
          <Home />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('landing-market-main');
    expect(html).toContain('landing-trade-main');
    expect(html).toContain('landing-community-main');
    expect(html).toContain('data-word="values"');
    expect(html).toContain('data-word="trade"');
    expect(html).toContain('data-word="community"');
    expect(html).toContain('Unit comparison');
  });

  it('uses Unit Comparison naming and renders active WIKI sections without sidebars', () => {
    const compareHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/wiki/compare']}>
        <DataProvider>
          <UnitCompareV2 />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(compareHtml).toContain('Unit Comparison');
    expect(compareHtml).not.toContain('Unit Compare');
    expect(compareHtml).toContain('page-shell-no-sidebar');

    const headerHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WikiSectionHeader title="Artifacts" count={12} countLabel="artifacts" accent="#ffd24d" />
      </MemoryRouter>,
    );
    expect(headerHtml).toContain('class="wsh"');
    expect(headerHtml).toContain('class="wsh-sub"');
    expect(headerHtml).not.toContain('wsh-count');

    const artifactsHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/wiki/artifacts']}>
        <DataProvider>
          <WikiItemSectionList sectionPath="artifacts" />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(artifactsHtml).toContain('class="wsh"');
    expect(artifactsHtml).toContain('page-shell-no-sidebar');
  });

  it('reads Theme Studio section deep links from query params without crashing', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/theme-editor?tab=surfaces']}>
        <DataProvider>
          <ThemeStudio />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('Surfaces');
    expect(html).toContain('ts-live-chip');
  });

  it('renders SectionSubnav rarity & section links and touch-accessible Header toggles', () => {
    const wikiNavHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/wiki/units/Omegas']}>
        <SectionSubnav mode="wiki" activeSection="units" activeRarity="Omegas" rarities={UNIT_RARITIES} />
      </MemoryRouter>,
    );
    expect(wikiNavHtml).toContain('/wiki/units/Normie');
    expect(wikiNavHtml).toContain('/wiki/units/Mythics');
    expect(wikiNavHtml).toContain('/wiki/units/Secret');
    expect(wikiNavHtml).toContain('/wiki/units/Shiny%20Omegas');

    const valuesNavHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/values/units/Omegas']}>
        <SectionSubnav mode="values" activeSection="units" activeRarity="Omegas" rarities={UNIT_RARITIES} />
      </MemoryRouter>,
    );
    expect(valuesNavHtml).toContain('/values/calculator');
    expect(valuesNavHtml).toContain('/values/afford');
    expect(valuesNavHtml).toContain('/values/units/Transcendents');

    const headerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/values/units/Omegas']}>
        <DataProvider>
          <Header />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(headerHtml).toContain('nav-item-toggle');
  });

  it('survives malformed non-array achievements storage cleanly', () => {
    const prevStorage = globalThis.localStorage;
    try {
      globalThis.localStorage = {
        getItem: (k) => (k === 'apex-achievements-v1' ? '{"corrupt":true}' : null),
        setItem: () => {},
      };
      const items = getAchievements();
      expect(Array.isArray(items) && items.length > 0).toBe(true);
    } finally {
      globalThis.localStorage = prevStorage;
    }
  });
});
