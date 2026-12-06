import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import SectionSubnav from '../../components/SectionSubnav';
import WikiSectionHeader from '../../components/wiki/WikiSectionHeader';
import ValuePillow from '../../components/ValuePillow';
import { VALUES_NAV } from '../../config/navigation';
import { wikiSectionByPath } from '../../config/wikiSections';
import { sectionArtFor } from '../../config/sectionArt';
import { ALL_ITEMS, CRATES } from '../../data/items';
import { itemIconFor } from '../../config/itemIcons';
import { useData } from '../../context/DataContext';
import { collectImageCandidates } from '../../utils/localAssets';
import { formatRelativeTime } from '../../utils/formatNumber';
import { publicDisplayName, updatedByline } from '../../utils/publicName';
import '../../components/UnitValueCard.css';
import './ValueItemSectionList.css';

function ValueItemArt({ item, fallbackLabel }) {
  const candidates = collectImageCandidates(item.imageUrl, item.image_url, item.image);
  const [idx, setIdx] = useState(0);
  const key = candidates.join('|');
  useEffect(() => {
    setIdx(0);
  }, [key]);
  const src = candidates[idx] || null;
  return (
    <div className="value-item-art" aria-hidden="true">
      {src ? (
        <img key={src} src={src} alt="" loading="lazy" onError={() => setIdx((i) => i + 1)} />
      ) : (
        <span className="value-item-glyph">{itemIconFor(item.group || fallbackLabel)}</span>
      )}
    </div>
  );
}

/**
 * Values → <item type>.
 *
 * Non-unit trade values (Artifacts, Gamepasses, Crates). Materials stay WIKI-only
 * and the standalone Items category has been removed.
 */

const SECTION_ACCENTS = {
  artifacts: '#ffd24d',
  gamepasses: '#7cd4ff',
  crates: '#59d1ff',
};

const SECTION_BLURBS = {
  artifacts: 'Artifacts and keys — everything that opens something else in the game.',
  gamepasses: 'Store gamepasses and what each one unlocks.',
  crates: 'Every crate in the game, with its live trade value.',
};

const BYLINE_SECTIONS = new Set(['artifacts', 'gamepasses']);
const HIDDEN_VALUE_SECTIONS = new Set(['currencies', 'materials', 'items']);

/** Merge the sources a section can live in (same rule as the WIKI page). */
function collectSectionItems(section, { itemRows, crates }) {
  const staticItems = (section.staticGroups || []).flatMap((group) =>
    ALL_ITEMS.filter((item) => item.group === group)
  );
  const custom = (itemRows || []).filter((row) => section.adminGroups.includes(row.group));

  let lane = [];
  if (section.path === 'crates') {
    lane = (crates || []).length ? crates : CRATES;
  }

  const bySlug = new Map();
  [...staticItems, ...lane, ...custom].forEach((item) => {
    if (!item?.slug) return;
    bySlug.set(item.slug, { ...(bySlug.get(item.slug) || {}), ...item });
  });
  return [...bySlug.values()].sort((a, b) =>
    String(a.name || a.slug).localeCompare(String(b.name || b.slug), undefined, { numeric: true, sensitivity: 'base' })
  );
}

export default function ValueItemSectionList({ sectionPath = null, section: sectionProp = null }) {
  const section = sectionProp || wikiSectionByPath(sectionPath);
  const { itemRows = [], crates = [], getValueEntryBySlug } = useData();

  const items = useMemo(() => {
    if (!section || HIDDEN_VALUE_SECTIONS.has(section.path)) return [];
    return collectSectionItems(section, { itemRows, crates }).map((item) => {
      const entry = getValueEntryBySlug?.(item.slug) || null;
      return { ...item, entry: entry && entry.hasValue ? entry : null };
    });
  }, [section, itemRows, crates, getValueEntryBySlug]);

  if (!section || HIDDEN_VALUE_SECTIONS.has(section.path)) {
    return <Navigate to="/values/artifacts" replace />;
  }

  const accent = SECTION_ACCENTS[section.path] || '#59d1ff';
  const priced = items.filter((item) => item.entry).length;
  const showByline = BYLINE_SECTIONS.has(section.path);

  return (
    <PageShell sidebarTitle="VALUES" navTree={VALUES_NAV}>
      <WikiSectionHeader
        eyebrow="Values"
        eyebrowTo="/values"
        title={section.label}
        count={items.length}
        countLabel={`entries · ${priced} with live trade value`}
        subtitle={SECTION_BLURBS[section.path] || 'Trade values for this section.'}
        accent={accent}
        art={sectionArtFor(section.path)}
        cutoutVariant="poseidon"
        actions={
          <Link to={`/wiki/${section.path}`} className="wsh-btn primary">
            {section.label} WIKI →
          </Link>
        }
      />
      <SectionSubnav mode="values" activeSection={section.path} />

      {items.length === 0 ? (
        <div className="empty-state">Nothing in this section yet — create one in the admin panel.</div>
      ) : (
        <div className="value-item-grid">
          {items.map((item) => {
            const updatedAt = showByline
              ? (item.entry?.updatedAt || item.entry?.updated_at || item.updatedAt || item.updated_at || null)
              : null;
            const authorRow = showByline
              ? (publicDisplayName(item.entry) ? item.entry : item)
              : null;
            const bylineText = showByline && updatedAt
              ? updatedByline(authorRow, updatedAt, formatRelativeTime(updatedAt), { label: 'Last updated' })
              : null;

            return (
              <article key={item.slug} className="value-item-card card" data-item-slug={item.slug}>
                <div className="value-item-card-head">
                  <ValueItemArt item={item} fallbackLabel={section.label} />
                  <div className="value-item-card-text">
                    <strong>{item.name || item.slug}</strong>
                    <small style={{ color: accent }}>{item.group || section.label}</small>
                  </div>
                </div>

                {item.entry ? (
                  <ValuePillow unit={item.entry} />
                ) : (
                  <div className="uv-no-data">No market data yet</div>
                )}

                {bylineText && (
                  <div className="uv-card-foot">
                    <div className="uv-card-foot-rule" aria-hidden="true" />
                    <div className="uv-card-foot-row">
                      <span className="uv-updated" title={new Date(updatedAt).toLocaleString()}>
                        {bylineText}
                      </span>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
