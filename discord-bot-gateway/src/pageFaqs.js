// Built-in, deterministic links for every public top-level site page and the
// live Values/WIKI category pages. Unit detail pages are resolved from apex-db.
// Keep this list free of claims that aren't visible on the linked page.
const SITE_PAGES = [
  {
    id: 'page-home',
    title: 'APEX Ball TD Wiki Home',
    triggerKeywords: ['home page', 'open home', 'site home', 'start page'],
    answer: 'Start at the APEX Ball TD Wiki home page for the main navigation and featured sections.',
    linkPath: '/',
  },
  {
    id: 'page-values',
    title: 'Values & Trading',
    triggerKeywords: ['values', 'values page', 'trade values', 'value list', 'price list'],
    answer: 'Browse the live Values section for unit and item trade values, demand, scarcity, trends, and overpay or underpay notes.',
    linkPath: '/values',
  },
  {
    id: 'page-value-units',
    title: 'Unit Values',
    triggerKeywords: ['unit values', 'values units', 'browse unit values', 'unit value list'],
    answer: 'Browse unit values by rarity, or ask me about a specific unit and I can look up its live value.',
    linkPath: '/values/units/Normie',
  },
  {
    id: 'page-value-search',
    title: 'Search Unit Values',
    triggerKeywords: ['search values', 'values search', 'search unit values'],
    answer: 'Use the Values unit search to find a unit before opening its value details.',
    linkPath: '/values/units/search',
  },
  {
    id: 'page-trade-calculator',
    title: 'Trade Calculator',
    triggerKeywords: ['trade calculator', 'trade calc', 'wfl calculator', 'wfl calc', 'calculator'],
    answer: 'Open the trade calculator to compare the values on both sides of a trade.',
    linkPath: '/values/calculator',
  },
  {
    id: 'page-afford',
    title: 'Affordability Calculator',
    triggerKeywords: ['affordability calculator', 'what can i afford', 'can i afford', 'afford page'],
    answer: 'Use the affordability page to explore units within a value budget.',
    linkPath: '/values/afford',
  },
  {
    id: 'page-value-artifacts',
    title: 'Artifact Values',
    triggerKeywords: ['artifact values', 'values artifacts', 'artifact value list'],
    answer: 'Browse value entries in the Artifacts section.',
    linkPath: '/values/artifacts',
  },
  {
    id: 'page-value-gamepasses',
    title: 'Gamepass Values',
    triggerKeywords: ['gamepass values', 'gamepass value list', 'values gamepasses'],
    answer: 'Browse value entries in the Gamepasses section.',
    linkPath: '/values/gamepasses',
  },
  {
    id: 'page-value-crates',
    title: 'Crate Values',
    triggerKeywords: ['crate values', 'crate value list', 'values crates'],
    answer: 'Browse value entries in the Crates section.',
    linkPath: '/values/crates',
  },
  {
    id: 'page-wiki-home',
    title: 'Game Wiki',
    triggerKeywords: ['open wiki', 'wiki home', 'game wiki', 'wiki page'],
    answer: 'Open the WIKI for unit stats and documented game content. Ask about a specific unit for its live entry.',
    linkPath: '/wiki',
  },
  {
    id: 'page-wiki-units',
    title: 'Unit Wiki',
    triggerKeywords: ['unit wiki', 'units wiki', 'browse wiki units', 'wiki unit list'],
    answer: 'Browse documented units by rarity in the WIKI.',
    linkPath: '/wiki/units/Normie',
  },
  {
    id: 'page-wiki-unit-search',
    title: 'Search the Unit Wiki',
    triggerKeywords: ['wiki unit search', 'search wiki units', 'unit wiki search'],
    answer: 'Search the WIKI unit index to find a documented unit.',
    linkPath: '/wiki/units/search',
  },
  {
    id: 'page-wiki-compare',
    title: 'Unit Comparison',
    triggerKeywords: ['compare units', 'unit comparison', 'compare unit stats', 'unit compare'],
    answer: 'Open the unit comparison tool to compare documented unit stats.',
    linkPath: '/wiki/compare',
  },
  {
    id: 'page-wiki-artifacts',
    title: 'WIKI Artifacts',
    triggerKeywords: ['wiki artifacts', 'artifact wiki', 'artifact information'],
    answer: 'Browse documented artifacts in the WIKI.',
    linkPath: '/wiki/artifacts',
  },
  {
    id: 'page-wiki-gamepasses',
    title: 'WIKI Gamepasses',
    triggerKeywords: ['wiki gamepasses', 'gamepass wiki', 'gamepass information'],
    answer: 'Browse documented gamepasses in the WIKI.',
    linkPath: '/wiki/gamepasses',
  },
  {
    id: 'page-wiki-materials',
    title: 'WIKI Materials',
    triggerKeywords: ['wiki materials', 'materials wiki', 'material information'],
    answer: 'Browse documented materials in the WIKI.',
    linkPath: '/wiki/materials',
  },
  {
    id: 'page-wiki-crates',
    title: 'WIKI Crates',
    triggerKeywords: ['wiki crates', 'crate wiki', 'crate information'],
    answer: 'Browse documented crates in the WIKI.',
    linkPath: '/wiki/crates',
  },
  {
    id: 'page-minigames',
    title: 'Mini-Games',
    triggerKeywords: ['mini games', 'minigames', 'mini-game page'],
    answer: 'Open the Mini-Games hub to choose a game.',
    linkPath: '/minigames',
  },
  {
    id: 'page-ball-knowledge',
    title: 'Ball Knowledge',
    triggerKeywords: ['ball knowledge', 'unit quiz', 'quiz game'],
    answer: 'Play Ball Knowledge to test your knowledge of Ball TD units.',
    linkPath: '/minigames/ball-knowledge',
  },
  {
    id: 'page-ballonomics',
    title: 'Ballonomics',
    triggerKeywords: ['ballonomics', 'ball economics game'],
    answer: 'Open Ballonomics from the Mini-Games section.',
    linkPath: '/minigames/ballonomics',
  },
  {
    id: 'page-balling',
    title: 'Balling',
    triggerKeywords: ['balling game', 'play balling'],
    answer: 'Open Balling from the Mini-Games section.',
    linkPath: '/minigames/balling',
  },
  {
    id: 'page-fanart',
    title: 'Fan Art Gallery',
    triggerKeywords: ['fan art', 'fanart gallery', 'community art'],
    answer: 'Browse the community Fan Art gallery.',
    linkPath: '/wiki/fanart',
  },
  {
    id: 'page-achievements',
    title: 'Achievements',
    triggerKeywords: ['achievements page', 'site achievements', 'badges page'],
    answer: 'Open the site Achievements page.',
    linkPath: '/achievements',
  },
  {
    id: 'page-bug-report',
    title: 'Bug Report',
    triggerKeywords: ['bug report', 'report a bug', 'report bug', 'website bug'],
    answer: 'Use the Bug Report form to report a problem with the site.',
    linkPath: '/bug-report',
  },
  {
    id: 'page-contact',
    title: 'Contact',
    triggerKeywords: ['contact page', 'contact the team', 'contact apex'],
    answer: 'Open the Contact page for the site’s contact information.',
    linkPath: '/contact',
  },
  {
    id: 'page-about',
    title: 'About APEX',
    triggerKeywords: ['about page', 'about apex', 'about this site'],
    answer: 'Read about the APEX Ball TD Wiki project.',
    linkPath: '/about',
  },
  {
    id: 'page-credits',
    title: 'Credits',
    triggerKeywords: ['credits page', 'site credits', 'who made this site'],
    answer: 'Open the Credits page for project acknowledgements.',
    linkPath: '/credits',
  },
  {
    id: 'page-changelog',
    title: 'Changelog',
    triggerKeywords: ['changelog', 'change log', 'site updates'],
    answer: 'Open the Changelog to see site updates.',
    linkPath: '/changelog',
  },
  {
    id: 'page-theme-editor',
    title: 'Theme Studio',
    triggerKeywords: ['theme editor', 'theme studio', 'customize theme', 'themes page'],
    answer: 'Open the Theme Studio to customize the site appearance.',
    linkPath: '/theme-editor',
  },
  {
    id: 'page-invite',
    title: 'Invite / Claim',
    triggerKeywords: ['invite claim', 'invite page', 'claim invite'],
    answer: 'Open the Invite page for the available invite and claim flow.',
    linkPath: '/invite',
  },
  {
    id: 'page-privacy',
    title: 'Privacy Policy',
    triggerKeywords: ['privacy policy', 'privacy page', 'data privacy'],
    answer: 'Read the site Privacy Policy.',
    linkPath: '/privacy',
  },
  {
    id: 'page-terms',
    title: 'Terms of Service',
    triggerKeywords: ['terms of service', 'terms page', 'site terms'],
    answer: 'Read the site Terms of Service.',
    linkPath: '/terms',
  },
  {
    id: 'page-cookies',
    title: 'Cookie Policy',
    triggerKeywords: ['cookie policy', 'cookies page', 'cookie settings'],
    answer: 'Open the Cookies page for the site cookie policy and settings.',
    linkPath: '/cookies',
  },
  {
    id: 'page-disclaimer',
    title: 'Disclaimer',
    triggerKeywords: ['disclaimer page', 'values disclaimer', 'site disclaimer'],
    answer: 'Read the site Disclaimer.',
    linkPath: '/disclaimer',
  },
];

const UNIT_RARITIES = [
  'Normie', 'Shiny Normie', 'Odds', 'Shiny Odds', 'Rares', 'Shiny Rares',
  'Awesome', 'Shiny Awesome', 'Legendaries', 'Shiny Legendaries', 'Mythics',
  'Shiny Mythics', 'Transcendents', 'Shiny Transcendents', 'Omegas',
  'Shiny Omegas', '???', 'Shiny ???',
];

function rarityKey(rarity) {
  return rarity.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const RARITY_PAGE_RULES = UNIT_RARITIES.flatMap((rarity) => {
  const key = rarityKey(rarity);
  const routeRarity = encodeURIComponent(rarity);
  const queryName = key.replace(/\s+/g, ' ');
  return [
    {
      id: `page-values-rarity-${key.replace(/\s+/g, '-')}`,
      title: `${rarity} Values`,
      triggerKeywords: [`${queryName} values`, `values ${queryName}`, `${queryName} unit values`],
      answer: `Browse live Values entries in the ${rarity} rarity. Ask for an individual unit’s value to get its database card.`,
      linkPath: `/values/units/${routeRarity}`,
    },
    {
      id: `page-wiki-rarity-${key.replace(/\s+/g, '-')}`,
      title: `${rarity} WIKI Units`,
      triggerKeywords: [`${queryName} wiki`, `${queryName} units wiki`, `wiki ${queryName} units`],
      answer: `Browse documented ${rarity} units in the WIKI. Ask for an individual unit’s stats to get its database card.`,
      linkPath: `/wiki/units/${routeRarity}`,
    },
  ];
});

export const BUILT_IN_PAGE_FAQ_RULES = Object.freeze([...SITE_PAGES, ...RARITY_PAGE_RULES]);
