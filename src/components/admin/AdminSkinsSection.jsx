import { useMemo, useState } from 'react';
import { useData } from '../../context/DataContext';
import { SKINS_BY_CATEGORY } from '../../data/skins';
import { uploadUnitImage } from '../../utils/adminImage';
import { compressImage } from '../../utils/adminSafety';
import { slugify } from '../../utils/slug';
import SkinEditor from './SkinEditor';

/**
 * Skins editor — standardized two-column .admin-content-layout matching Units,
 * Maps, and Materials: searchable left picker + unified SkinEditor on the right.
 */
export default function AdminSkinsSection({ session, onSave, saving = false }) {
  const { createdSkins } = useData();
  const [slug, setSlug] = useState('');
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');

  const skins = useMemo(() => {
    const builtIn = Object.values(SKINS_BY_CATEGORY).flat().map((skin) => ({ ...skin, builtIn: true }));
    const overrideSlugs = new Set((createdSkins || []).map((row) => row.slug));
    return [...(createdSkins || []), ...builtIn.filter((skin) => !overrideSlugs.has(skin.slug))];
  }, [createdSkins]);

  const filteredSkins = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skins;
    return skins.filter((skin) =>
      `${skin.name || ''} ${skin.slug || ''} ${skin.category || skin.rarity || ''}`.toLowerCase().includes(q)
    );
  }, [skins, query]);

  const selected = skins.find((skin) => skin.slug === slug) || null;

  async function save(form, imageFile) {
    setNote('');
    const name = String(form.name || '').trim();
    if (!name) { setNote('Give the skin a name first.'); return; }
    const targetSlug = selected?.slug || slugify(name);
    let imageUrl = form.imageUrl || null;
    if (imageFile) {
      imageUrl = await uploadUnitImage(await compressImage(imageFile), targetSlug, session).catch(() => imageUrl);
    }
    await onSave?.({
      slug: targetSlug,
      name,
      kind: 'skin',
      category: form.rarity || 'Normie',
      rarity: form.rarity || 'Normie',
      crate: form.crate || null,
      description: form.description || '',
      image_url: imageUrl,
    });
    setSlug(targetSlug);
    setNote(`✓ ${name} saved — live on /wiki/skins.`);
  }

  return (
    <section className="admin-content-layout">
      <aside className="admin-unit-picker card">
        <div className="admin-section-head">
          <h2>Skins</h2>
          <span className="admin-count-badge">{filteredSkins.length}</span>
        </div>
        <div className="admin-search-wrap">
          <span className="admin-search-icon" aria-hidden="true">⌕</span>
          <input
            className="admin-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter skins…"
            aria-label="Search skins"
          />
          {query && (
            <button type="button" className="admin-search-clear" onClick={() => setQuery('')} aria-label="Clear search">✕</button>
          )}
        </div>
        <button
          type="button"
          className={!selected ? 'filled' : 'ghost'}
          style={{ width: '100%', marginBottom: 8 }}
          onClick={() => { setSlug(''); setNote(''); }}
        >
          ＋ New Skin
        </button>
        <div className="admin-unit-list" data-lenis-prevent>
          {filteredSkins.map((skin) => (
            <button
              type="button"
              key={skin.slug}
              className={skin.slug === selected?.slug ? 'admin-unit active' : 'admin-unit'}
              onClick={() => { setSlug(skin.slug); setNote(''); }}
            >
              <span className="admin-unit-text">
                <strong>{skin.name}</strong>
                <small>{skin.category || skin.rarity || 'Normie'}{skin.builtIn ? '' : ' · custom'}</small>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <SkinEditor
        key={selected?.slug || 'new'}
        skin={selected || { name: '', rarity: 'Normie', description: '', imageUrl: '' }}
        note={note}
        onSave={save}
        onReset={() => { setSlug(''); setNote(''); }}
        saving={saving}
      />
    </section>
  );
}
