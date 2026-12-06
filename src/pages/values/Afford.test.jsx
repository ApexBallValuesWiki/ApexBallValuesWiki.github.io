import { describe, expect, it } from 'vitest';
import { compareAffordUnits, priceOf } from './Afford';

describe('Afford O/C & N/A pricing and ordering', () => {
  it('marks O/C and N/A units as noPrice so they do not get double-counted', () => {
    const oc = priceOf({ slug: 'shiny-templeball', rarity: 'Shiny Omegas', specialValue: 'O/C', gems: null, coins: null }, 'gems');
    expect(oc).toMatchObject({ special: true, noPrice: true, note: 'O/C', label: 'O/C' });

    const na = priceOf({ slug: 'shiny-voidball', rarity: 'Shiny Omegas', specialValue: 'N/A', gems: null, coins: null }, 'gems');
    expect(na).toMatchObject({ special: true, noPrice: true, note: 'N/A', label: 'N/A' });

    const priced = priceOf({ slug: 'voidball', rarity: 'Omegas', gems: 250_000_000, coins: 1_000_000_000 }, 'gems');
    expect(priced).toMatchObject({ special: false, noPrice: false, price: 250_000_000 });
  });

  it('ranks fixed-price units ahead of O/C and N/A units in high, low, and same-rarity sorts', () => {
    const pricedHigh = { slug: 'voidball', name: 'VoidBall', rarity: 'Omegas', price: 200_000_000, noPrice: false };
    const pricedLow = { slug: 'mechaball', name: 'MechaBall', rarity: 'Omegas', price: 50_000_000, noPrice: false };
    const ocUnit = { slug: 'ocball', name: 'OCBall', rarity: 'Omegas', price: 300_000_000, noPrice: true, ocRank: 1 };
    const naUnit = { slug: 'naball', name: 'NABall', rarity: 'Omegas', price: 300_000_000, noPrice: true, ocRank: 2 };

    const highSorted = [ocUnit, pricedLow, naUnit, pricedHigh].sort((a, b) => compareAffordUnits(a, b, 'high'));
    expect(highSorted.map((u) => u.slug)).toEqual(['voidball', 'mechaball', 'ocball', 'naball']);

    const lowSorted = [ocUnit, pricedHigh, naUnit, pricedLow].sort((a, b) => compareAffordUnits(a, b, 'low'));
    expect(lowSorted.map((u) => u.slug)).toEqual(['mechaball', 'voidball', 'ocball', 'naball']);

    const raritySorted = [ocUnit, pricedLow, naUnit, pricedHigh].sort((a, b) => compareAffordUnits(a, b, 'rarity'));
    expect(raritySorted.map((u) => u.slug)).toEqual(['voidball', 'mechaball', 'ocball', 'naball']);
  });
});
