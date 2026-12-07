import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import EntityGrid from '../../components/EntityGrid';
import WikiSectionHeader from '../../components/wiki/WikiSectionHeader';
import { WIKI_NAV } from '../../config/navigation';
import { useData } from '../../context/DataContext';
import { ALL_TRAITS } from '../../data/traits';
import { mergeCollection } from '../../utils/collectionRows';
import { sectionArtFor } from '../../config/sectionArt';
import '../../styles/SectionCards.css';

export default function TraitsList() {
  const { itemRows } = useData();
  const traits = useMemo(() => mergeCollection(ALL_TRAITS, itemRows, 'Trait'), [itemRows]);
  return (
    <PageShell sidebarTitle="WIKI" navTree={WIKI_NAV}>
      <WikiSectionHeader
        title="Reforges"
        subtitle="Unit reforges and the effect each one applies."
        count={traits.length}
        countLabel="reforges"
        accent="#c084fc"
        art={sectionArtFor('traits')}
        actions={
          <Link to="/wiki/units/search" className="wsh-btn primary">
            Browse Units →
          </Link>
        }
      />
      <div className="sec-cards sec-traits">
        <EntityGrid entities={traits} linkBase="/wiki/traits" accent="#c084fc" emptyLabel="No reforges published yet." />
      </div>
    </PageShell>
  );
}
