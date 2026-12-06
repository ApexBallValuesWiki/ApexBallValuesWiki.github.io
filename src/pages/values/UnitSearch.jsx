import { useMemo } from 'react';
import PageShell from '../../components/PageShell';
import PageIntro from '../../components/PageIntro';
import SectionSubnav from '../../components/SectionSubnav';
import UnitSearchPanel from '../../components/UnitSearchPanel';
import { VALUES_NAV } from '../../config/navigation';
import { UNIT_RARITIES } from '../../data/taxonomy';
import { liveRarities } from '../../utils/rarityBrowse';
import { useData } from '../../context/DataContext';

export default function ValuesUnitSearch() {
  const { unitValues } = useData();
  const rarities = useMemo(() => liveRarities(unitValues, UNIT_RARITIES), [unitValues]);
  return (
    <PageShell sidebarTitle="VALUES" navTree={VALUES_NAV}>
      <PageIntro title="Search Unit Values" cutoutVariant="poseidon">
        <p>Find any unit value page by rarity and highlight the matching card.</p>
      </PageIntro>

      <div style={{ marginTop: 18 }}>
        <SectionSubnav mode="values" activeSection="search" rarities={rarities} />
      </div>

      <div style={{ marginTop: 18, paddingBottom: 32 }}>
        <UnitSearchPanel basePath="/values/units" />
      </div>
    </PageShell>
  );
}
