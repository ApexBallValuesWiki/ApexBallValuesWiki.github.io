import { useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { decodeRouteParam } from '../../utils/routeParams';
import PageShell from '../../components/PageShell';
import EntityGrid from '../../components/EntityGrid';
import SectionSubnav from '../../components/SectionSubnav';
import WikiSectionHeader from '../../components/wiki/WikiSectionHeader';
import { WIKI_NAV } from '../../config/navigation';
import { ITEM_GROUPS } from '../../data/items';
import { useData } from '../../context/DataContext';
import { wikiSectionByPath } from '../../config/wikiSections';
import { sectionArtFor } from '../../config/sectionArt';
import '../../styles/SectionCards.css';

const SECTION_ACCENTS = {
  artifacts: '#ffd24d',
  gamepasses: '#7cd4ff',
  materials: '#7dd3fc',
  currencies: '#facc15',
  crates: '#59d1ff',
};

const SECTION_BLURBS = {
  artifacts: 'Artifacts and keys — everything that opens something else in the game.',
  gamepasses: 'Store gamepasses and what each one unlocks.',
  materials: 'Crafting materials dropped by maps, bosses and events.',
  currencies: 'Gems, coins and tokens.',
  crates: 'Every crate in the game, with its contents and pity.',
};

/**
 * One page per WIKI item type (artifacts, gamepasses, crates, materials, …).
 * Everything an editor saves must show up here, so each section merges THREE
 * sources: the built-in database, the dedicated KV lane for that type
 * (`crates` / `materials` / `maps`) and the generic itemOverrides lane.
 */
export default function WikiItemSectionList({ sectionPath = null }) {
  const params = useParams();
  const path = sectionPath || decodeRouteParam(params.section);
  const section = wikiSectionByPath(path);
  const { itemRows, crates = [], materialRowMap = {} } = useData();

  const items = useMemo(() => {
    if (!section) return [];
    const staticItems = section.staticGroups.flatMap((group) => ITEM_GROUPS[group] || []);
    const custom = (itemRows || []).filter((row) => section.adminGroups.includes(row.group));

    // Dedicated lanes: the crate editor and the material editor write here.
    let lane = [];
    if (section.path === 'crates') {
      lane = [...(crates || []), ...staticItems.filter((row) => row.group === 'Crates')];
    } else if (section.path === 'materials') {
      const rows = Object.values(materialRowMap || {}).map((row) => ({
        ...row,
        group: 'Materials',
        name: row.name || row.slug,
        // the public page reads `imageUrl`; the admin writes `image_url`
        imageUrl: row.imageUrl || row.image_url || null,
        documented: true,
      }));
      lane = [...rows, ...staticItems.filter((row) => row.group === 'Materials' && !(materialRowMap || {})[row.slug])];
    } else {
      lane = staticItems;
    }

    // De-duplicate by slug, lane (live) first.
    const seen = new Set();
    return [...custom, ...lane].filter((row) => {
      if (!row || !row.slug || seen.has(row.slug)) return false;
      seen.add(row.slug);
      return true;
    });
  }, [section, itemRows, crates, materialRowMap]);

  if (!section) return <Navigate to="/wiki" replace />;
  const base = `/wiki/${section.path}`;
  const accent = SECTION_ACCENTS[section.path] || '#a7b0bd';
  const hasValuePage = ['artifacts', 'gamepasses', 'crates'].includes(section.path);

  return (
    <PageShell sidebarTitle="WIKI" navTree={WIKI_NAV}>
      <WikiSectionHeader
        title={section.label}
        crumbParent="WIKI"
        crumbTo="/wiki"
        subtitle={SECTION_BLURBS[section.path] || null}
        count={items.length}
        countLabel={section.label.toLowerCase()}
        accent={accent}
        art={sectionArtFor(section.path)}
        actions={
          <>
            <Link to="/wiki/units/search" className="wsh-btn">Search Units</Link>
            {hasValuePage && (
              <Link to={`/values/${section.path}`} className="wsh-btn primary">
                {section.label} Values →
              </Link>
            )}
          </>
        }
      />
      <SectionSubnav mode="wiki" activeSection={section.path} />
      <div className={`sec-cards sec-${section.path}`}>
        <EntityGrid
          entities={items}
          linkBase={base}
          accent={accent}
          emptyLabel={`No ${section.label.toLowerCase()} published yet.`}
        />
      </div>
    </PageShell>
  );
}
