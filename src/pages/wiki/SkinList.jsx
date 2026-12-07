import { Link, useParams, Navigate } from 'react-router-dom';
import { decodeRouteParam } from '../../utils/routeParams';
import PageShell from '../../components/PageShell';
import EntityGrid from '../../components/EntityGrid';
import WikiSectionHeader from '../../components/wiki/WikiSectionHeader';
import { WIKI_NAV } from '../../config/navigation';
import { useData } from '../../context/DataContext';
import { SKINS_BY_CATEGORY, SHINY_SKINS_BY_CATEGORY } from '../../data/skins';
import { getSkinRarityColor } from '../../data/taxonomy';
import { sectionArtFor } from '../../config/sectionArt';
import '../../styles/SectionCards.css';

export default function SkinsList({ shiny = false }) {
  const params = useParams();
  const category = decodeRouteParam(params.category);
  const { createdSkins } = useData();
  const source = shiny ? SHINY_SKINS_BY_CATEGORY : SKINS_BY_CATEGORY;
  const base = shiny ? '/wiki/shiny-skins' : '/wiki/skins';
  if (!source[category]) return <Navigate to={`${base}/Normie`} replace />;

  const created = (createdSkins || []).filter((skin) => (
    (skin.category || 'Normie') === category && Boolean(skin.shiny) === shiny
  ));
  const createdSlugs = new Set(created.map((skin) => skin.slug));
  const skins = [...created, ...source[category].filter((skin) => !createdSlugs.has(skin.slug))];
  const title = shiny ? `Shiny ${category}` : category;
  // Every skin rarity paints its own colour (rev 8).
  const accent = getSkinRarityColor(category);

  return (
    <PageShell sidebarTitle="WIKI" navTree={WIKI_NAV}>
      <WikiSectionHeader
        title={`${title} skins`}
        crumbParent={shiny ? 'Shiny Skins' : 'Skins'}
        crumbTo={base}
        subtitle={shiny ? 'Every shiny skin in this rarity, with the crate it comes from.' : 'Every skin in this rarity, with the crate it comes from.'}
        count={skins.length}
        countLabel="skins"
        accent={accent}
        art={sectionArtFor('skins')}
        actions={
          <Link to="/wiki/crates" className="wsh-btn primary">
            Browse Crates →
          </Link>
        }
      />
      <div className="sec-cards sec-skins">
        <EntityGrid
          entities={skins}
          linkBase={`${base}/${category}`}
          accent={accent}
          emptyLabel={shiny ? 'No shiny skins in this rarity yet.' : 'No skins in this rarity yet.'}
        />
      </div>
    </PageShell>
  );
}
