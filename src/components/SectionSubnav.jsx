import { Link } from 'react-router-dom';
import { getRarityGlow, isShinyRarity } from '../data/taxonomy';
import { encodeRouteParam } from '../utils/routeParams';
import './SectionSubnav.css';

const WIKI_TABS = [
  { id: 'hub', label: 'WIKI Hub', to: '/wiki' },
  { id: 'units', label: 'Units', to: '/wiki/units/Normie' },
  { id: 'search', label: 'Search', to: '/wiki/units/search' },
  { id: 'compare', label: 'Compare', to: '/wiki/compare' },
  { id: 'artifacts', label: 'Artifacts', to: '/wiki/artifacts' },
  { id: 'gamepasses', label: 'Gamepasses', to: '/wiki/gamepasses' },
  { id: 'materials', label: 'Materials', to: '/wiki/materials' },
  { id: 'crates', label: 'Crates', to: '/wiki/crates' },
];

const VALUES_TABS = [
  { id: 'hub', label: 'Values Hub', to: '/values' },
  { id: 'units', label: 'Units', to: '/values/units/Normie' },
  { id: 'search', label: 'Search', to: '/values/units/search' },
  { id: 'calculator', label: 'Calculator', to: '/values/calculator' },
  { id: 'afford', label: 'What Can I Afford?', to: '/values/afford' },
  { id: 'artifacts', label: 'Artifacts', to: '/values/artifacts' },
  { id: 'gamepasses', label: 'Gamepasses', to: '/values/gamepasses' },
  { id: 'crates', label: 'Crates', to: '/values/crates' },
];

export default function SectionSubnav({
  mode = 'wiki',
  activeSection = '',
  activeRarity = '',
  rarities = null,
}) {
  const isValues = mode === 'values';
  const tabs = isValues ? VALUES_TABS : WIKI_TABS;
  const basePath = isValues ? '/values/units' : '/wiki/units';

  const activeIsShiny = activeRarity ? isShinyRarity(activeRarity) : false;
  const activeBase = activeRarity ? activeRarity.replace(/^Shiny\s+/i, '') : '';
  const rarityList = Array.isArray(rarities) ? rarities : [];
  const baseRarities = rarityList.filter((r) => !isShinyRarity(r));
  const shinySet = new Set(rarityList.filter((r) => isShinyRarity(r)));

  const currentCounterpart = activeBase
    ? (activeIsShiny ? activeBase : `Shiny ${activeBase}`)
    : '';
  const canToggleCurrentShiny = Boolean(
    activeBase && (activeIsShiny ? baseRarities.includes(activeBase) : shinySet.has(`Shiny ${activeBase}`)),
  );

  return (
    <nav className="sec-subnav" aria-label={isValues ? 'Values section navigation' : 'WIKI section navigation'}>
      <div className="sec-subnav-row sec-subnav-sections">
        {tabs.map((tab) => {
          const active = activeSection === tab.id;
          return (
            <Link
              key={tab.id}
              to={tab.to}
              className={`sec-subnav-tab${active ? ' active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
        <Link
          to={isValues ? '/wiki' : '/values'}
          className="sec-subnav-tab sec-subnav-cross"
        >
          {isValues ? 'WIKI →' : 'Values →'}
        </Link>
      </div>

      {baseRarities.length > 0 && (
        <div className="sec-subnav-row sec-subnav-rarities" aria-label="Unit rarity tiers">
          {baseRarities.map((rarity) => {
            const targetRarity = activeIsShiny && shinySet.has(`Shiny ${rarity}`)
              ? `Shiny ${rarity}`
              : rarity;
            const active = activeBase === rarity;
            const glow = getRarityGlow(targetRarity);
            return (
              <Link
                key={rarity}
                to={`${basePath}/${encodeRouteParam(targetRarity)}`}
                className={`sec-subnav-pill${active ? ' active' : ''}`}
                style={{ '--pill-accent': glow }}
                aria-current={active ? 'page' : undefined}
              >
                <span className="sec-subnav-dot" aria-hidden="true" />
                <span>{targetRarity}</span>
              </Link>
            );
          })}
          {canToggleCurrentShiny && (
            <Link
              to={`${basePath}/${encodeRouteParam(currentCounterpart)}`}
              className={`sec-subnav-pill sec-subnav-shiny${activeIsShiny ? ' active' : ''}`}
            >
              {activeIsShiny ? `Base ${activeBase}` : '✨ Shiny View'}
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
