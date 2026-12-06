// UNIT ICONS
// Explicit icon images plus artwork fallbacks for normal unit variants.
// Shiny units NEVER silently fall back to the normal variant's artwork unless
// an explicit shiny image is present.
import ball from '../assets/units/ball.png';
import shinyBall from '../assets/units/shiny-ball.png';
import eletricball from '../assets/units/eletricball.png';
import shinyEletricball from '../assets/units/shiny-eletricball.png';
import fireball from '../assets/units/fireball.png';
import shinyFireball from '../assets/units/shiny-fireball.png';
import iceball from '../assets/units/iceball.png';
import shinyIceball from '../assets/units/shiny-iceball.png';
import grimreaper from '../assets/units/grimreaper.png';

const HERO_WEBP_ASSETS = import.meta.glob('../assets/units/hero-desktop/*.webp', {
  eager: true,
  import: 'default',
});
const PROVIDED_PNG_ASSETS = import.meta.glob('../assets/units/provided/*.png', {
  eager: true,
  import: 'default',
});

function assetsByStem(assets) {
  return Object.fromEntries(Object.entries(assets).map(([path, url]) => [
    path.split('/').pop().replace(/\.(?:png|webp)$/i, ''),
    url,
  ]));
}

// Prefer the lighter WebP hero copies; the PNG set supplies assets that have
// no WebP counterpart (currently NightmareBall).
const LOCAL_UNIT_ART = Object.freeze({
  ...assetsByStem(PROVIDED_PNG_ASSETS),
  ...assetsByStem(HERO_WEBP_ASSETS),
});

const LOCAL_UNIT_ART_ALIASES = Object.freeze({
  jesterball: 'jester',
  'laserminigunner-lmg': 'laserminigunner',
  'overclockedoverlord-oco': 'overclockedoverlord',
});

export const UNIT_ICONS = Object.freeze({
  ball,
  eletricball,
  fireball,
  iceball,
  grimreaper,
});

export const SHINY_UNIT_ICONS = Object.freeze({
  ball: shinyBall,
  eletricball: shinyEletricball,
  fireball: shinyFireball,
  iceball: shinyIceball,
  grimreaper,
});

export function getUnitIcon(slug, shiny = false) {
  const isShiny = Boolean(shiny || slug?.startsWith('shiny-'));
  const baseSlug = slug?.startsWith('shiny-') ? slug.slice('shiny-'.length) : slug;
  const table = isShiny ? SHINY_UNIT_ICONS : UNIT_ICONS;
  return table[baseSlug] || null;
}

// Previously uploaded public images remain the last-resort fallback for normal
// units that have neither a live Wiki image nor one of the provided art files.
const LEGACY_PUBLIC_UNIT_ICON_PATHS = Object.freeze({
  babyball: '/images/units/unit-images-babyball.png',
  'ball-2-0': '/images/units/unit-images-ball-2-0.png',
  ball: '/images/units/unit-images-ball.webp',
  grug: '/images/units/unit-images-grug.png',
  krampusball: '/images/units/unit-images-krampusball.png',
  oldball: '/images/units/unit-images-oldball.png',
  poisonball: '/images/units/unit-images-poisonball-1784062254778-poisonball.png',
  policeball: '/images/units/unit-images-policeball.png',
  'shiny-forestball': '/images/units/unit-images-shiny-forestball.webp',
  'shiny-rainball': '/images/units/unit-images-shiny-rainball-1784063427462-screenshot-2026-07-13-at-12.50.46-pm.png',
  survivorball: '/images/units/unit-images-survivorball.png',
  wormball: '/images/units/unit-images-wormball.png',
  wukongball: '/images/units/unit-images-wukongball.png',
});

export const PUBLIC_UNIT_ICON_PATHS = Object.freeze({
  ...LEGACY_PUBLIC_UNIT_ICON_PATHS,
  ...Object.fromEntries(Object.entries(LOCAL_UNIT_ART).map(([slug, url]) => [slug, url])),
  ...Object.fromEntries(Object.entries(LOCAL_UNIT_ART_ALIASES).map(([slug, asset]) => [slug, LOCAL_UNIT_ART[asset]]).filter(([, url]) => Boolean(url))),
});

export function getPublicUnitIcon(slug, shiny = false) {
  if (!slug) return null;
  const isShiny = Boolean(shiny || slug.startsWith('shiny-'));
  if (isShiny) {
    const shinyKey = slug.startsWith('shiny-') ? slug : `shiny-${slug}`;
    // Do not use normal-unit artwork as an implicit shiny portrait.
    return LEGACY_PUBLIC_UNIT_ICON_PATHS[shinyKey] || null;
  }
  return PUBLIC_UNIT_ICON_PATHS[slug] || LOCAL_UNIT_ART[LOCAL_UNIT_ART_ALIASES[slug]] || null;
}
