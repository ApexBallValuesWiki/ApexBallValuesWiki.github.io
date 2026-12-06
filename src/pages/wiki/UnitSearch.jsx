import { useMemo } from 'react';
import PageShell from '../../components/PageShell';
import PageIntro from '../../components/PageIntro';
import SectionSubnav from '../../components/SectionSubnav';
import UnitSearchPanel from '../../components/UnitSearchPanel';
import { WIKI_NAV } from '../../config/navigation';
import { UNIT_RARITIES } from '../../data/taxonomy';
import { liveRarities } from '../../utils/rarityBrowse';
import { useData } from '../../context/DataContext';

export default function WikiUnitSearch() {
  const { unitValues } = useData();
  const rarities = useMemo(() => liveRarities(unitValues, UNIT_RARITIES), [unitValues]);
  return (
    <PageShell sidebarTitle="WIKI" navTree={WIKI_NAV}>
      <PageIntro title="Search WIKI Units" cutoutVariant="overlord">
        <p>Jump to any unit rarity page and highlight the matching card.</p>
      </PageIntro>
      <div style={{ marginTop: 18 }}>
        <SectionSubnav mode="wiki" activeSection="search" rarities={rarities} />
      </div>
      <div style={{ marginTop: 18 }}>
        <UnitSearchPanel basePath="/wiki/units" />
      </div>
    </PageShell>
  );
}
