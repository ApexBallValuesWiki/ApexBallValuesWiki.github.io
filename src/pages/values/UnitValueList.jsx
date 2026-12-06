import { useMemo } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import UnitValueCard from '../../components/UnitValueCard';
import SectionSubnav from '../../components/SectionSubnav';
import ThemeCutout, { getCutoutForRarity } from '../../components/ThemeCutout';
import { VALUES_NAV } from '../../config/navigation';
import { UNIT_RARITIES, getRarityGlow, isShinyRarity } from '../../data/taxonomy';
import { useScrollToHighlight } from '../../utils/useScrollToHighlight';
import { liveRarities } from '../../utils/rarityBrowse';
import { useLiveValues } from '../../hooks/useLiveValues';
import OriginDivider from '../../components/OriginDivider';
import { groupByOrigin } from '../../utils/originTag';
import { decodeRouteParam, encodeRouteParam } from '../../utils/routeParams';
import '../../components/EntityGrid.css';
import './ValueUnitsList.css';
import KineticText from '../../components/KineticText';

export default function ValueUnitsList() {
  const params = useParams();
  const rarity = decodeRouteParam(params.rarity);
  const highlighted = useScrollToHighlight();
  const { unitValues, error } = useLiveValues();
  const validRarities = useMemo(() => liveRarities(unitValues, UNIT_RARITIES), [unitValues]);
  const isValidRarity = validRarities.includes(rarity);

  const units = useMemo(
    () => (isValidRarity ? unitValues.filter((u) => u.rarity === rarity) : []),
    [unitValues, rarity, isValidRarity]
  );
  // "── // Seasonal // ──" / "── // Exclusive // ──" dividers so event units
  // never blur into the standard ones. Single-origin tiers stay untouched.
  const originGroups = useMemo(() => groupByOrigin(units), [units]);
  const grouped = originGroups.length > 1;

  if (!isValidRarity) return <Navigate to="/values/units/Normie" replace />;

  const encodedRarity = encodeRouteParam(rarity);
  const linkBase = `/values/units/${encodedRarity}`;
  const rarityGlow = getRarityGlow(rarity);
  const isShiny = isShinyRarity(rarity);
  const counterpartRarity = isShiny ? rarity.replace(/^Shiny\s+/i, '') : `Shiny ${rarity}`;
  const hasCounterpart = UNIT_RARITIES.includes(counterpartRarity);

  return (
    <PageShell sidebarTitle="VALUES" navTree={VALUES_NAV}>
      <div className="rarity-list-header" style={{ '--rarity-accent': rarityGlow }}>
        <ThemeCutout
          variant={getCutoutForRarity(rarity)}
          floating
          className="rarity-list-cutout"
        />
        <div className="rarity-list-title-group">
          <p className="crumb">
            <Link to="/values">Values</Link>
            <span aria-hidden="true">/</span>
            <Link to="/values/units/search">Units</Link>
            <span aria-hidden="true">/</span>
            <span>{rarity}</span>
          </p>
          <div className="rarity-list-title-row">
            <span className="rarity-list-dot" aria-hidden="true" />
            <KineticText as="h1" text={rarity} />
          </div>
          <p className="rarity-list-sub">{units.length} units</p>
        </div>
        <div className="rarity-list-actions">
          {hasCounterpart && (
            <Link
              to={`/values/units/${encodeRouteParam(counterpartRarity)}`}
              className="rarity-list-btn"
            >
              {isShiny ? `Base ${counterpartRarity}` : `✨ ${counterpartRarity}`}
            </Link>
          )}
          <Link to={`/wiki/units/${encodedRarity}`} className="rarity-list-btn primary">
            {rarity} WIKI →
          </Link>
        </div>
      </div>

      <SectionSubnav
        mode="values"
        activeSection="units"
        activeRarity={rarity}
        rarities={validRarities}
      />

      {error && <p className="pending-flag">Live values could not load; showing bundled fallback values.</p>}

      {units.length === 0 ? (
        <div className="empty-state">No {rarity} units yet.</div>
      ) : (
        grouped ? (
          originGroups.map((group, index) => (
            <div key={`values-${rarity}-${group.tag}`} className="origin-section" data-origin={group.tag}>
              {!(index === 0 && group.tag === 'Normal') && (
                <OriginDivider label={group.tag} color={group.color} />
              )}
              <div className="uv-grid">
                {group.units.map((u) => (
                  <UnitValueCard
                    key={u.slug}
                    unit={u}
                    linkBase={linkBase}
                    highlighted={highlighted === u.slug}
                  />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div key={`values-${rarity}`} className="uv-grid">
            {units.map((u) => (
              <UnitValueCard
                key={u.slug}
                unit={u}
                linkBase={linkBase}
                highlighted={highlighted === u.slug}
              />
            ))}
          </div>
        )
      )}
    </PageShell>
  );
}
