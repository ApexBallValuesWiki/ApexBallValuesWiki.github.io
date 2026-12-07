import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { DataProvider } from '../context/DataContext';
import Home from './Home';

describe('home community links', () => {
  it('uses the supplied official Discord invite', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DataProvider>
          <Home />
        </DataProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('href="https://discord.gg/Wze7JBrJFZ"');
    expect(html).not.toContain('kWhpVncQwr');
  });
});
