import React from 'react';
import { AdminImageDrop, AdminMessage } from './AdminParts';
import Dropdown from '../Dropdown';

export default function AdminMaterialsSection({
  materialList = [],
  materialQuery = '',
  setMaterialQuery,
  selectedMaterial,
  setMaterialSlug,
  materialForm,
  setMaterialForm,
  materialImageFile,
  setMaterialImageFile,
  saveMaterial,
  saving,
  message,
  messageAction,
}) {
  return (
    <section className="admin-content-layout">
      <aside className="admin-unit-picker card">
        <div className="admin-section-head">
          <h2>Materials</h2>
          <span className="admin-count-badge">{materialList.length}</span>
        </div>
        <div className="admin-field full">
          <span>Pick a material</span>
          <Dropdown
            value={selectedMaterial?.slug || ''}
            onChange={setMaterialSlug}
            searchable
            ariaLabel="Choose a material to edit"
            placeholder="Select a material…"
            options={materialList.map((m) => ({ value: m.slug, label: `${m.name}${m.documented ? '' : ' · stub'}` }))}
          />
        </div>
        <div className="admin-search-wrap">
          <span className="admin-search-icon" aria-hidden="true">⌕</span>
          <input
            className="admin-search"
            value={materialQuery}
            onChange={(e) => setMaterialQuery(e.target.value)}
            placeholder="Filter materials…"
            aria-label="Search materials"
          />
          {materialQuery && (
            <button type="button" className="admin-search-clear" onClick={() => setMaterialQuery('')} aria-label="Clear search">✕</button>
          )}
        </div>
        <div className="admin-unit-list" data-lenis-prevent>
          {materialList.map((m) => (
            <button
              type="button"
              key={m.slug}
              className={m.slug === selectedMaterial?.slug ? 'admin-unit active' : 'admin-unit'}
              onClick={() => setMaterialSlug(m.slug)}
            >
              <span className="admin-unit-text">
                <strong>{m.name}</strong>
                <small>{m.slug}{m.documented ? '' : ' · stub'}</small>
              </span>
            </button>
          ))}
        </div>
      </aside>
      <section className="admin-editor card">
        <p className="admin-kicker">Material</p>
        <h2>🧪 {selectedMaterial?.name || 'Material'}</h2>
        <AdminMessage message={message} action={messageAction} />
        <AdminImageDrop
          file={materialImageFile}
          imageUrl={materialForm.imageUrl || ''}
          onChange={setMaterialImageFile}
          onClear={() => {
            setMaterialImageFile(null);
            setMaterialForm((p) => ({ ...p, imageUrl: '' }));
          }}
          label="Material image (optional)"
          buttonLabel="📸 Upload Image"
          alt="Material preview"
        />
        <div className="admin-form-grid">
          <label className="admin-field">
            <span>Name</span>
            <input
              className="admin-text-input"
              value={materialForm.name}
              onChange={(e) => setMaterialForm((p) => ({ ...p, name: e.target.value }))}
            />
          </label>
          <label className="admin-field">
            <span>Effect</span>
            <input
              className="admin-text-input"
              value={materialForm.effect}
              onChange={(e) => setMaterialForm((p) => ({ ...p, effect: e.target.value }))}
              placeholder="e.g. Unlocks the Frost Key door"
            />
          </label>
          <label className="admin-field full">
            <span>Description</span>
            <textarea
              className="admin-textarea"
              rows={2}
              value={materialForm.description}
              onChange={(e) => setMaterialForm((p) => ({ ...p, description: e.target.value }))}
            />
          </label>
          <label className="admin-field full">
            <span>How to obtain (one per line)</span>
            <textarea
              className="admin-textarea"
              rows={2}
              value={materialForm.obtainText}
              onChange={(e) => setMaterialForm((p) => ({ ...p, obtainText: e.target.value }))}
            />
          </label>
        </div>
        <div className="admin-actions">
          <button
            type="button"
            className="filled"
            onClick={saveMaterial}
            disabled={saving}
          >
            {saving ? 'Saving…' : '💾 Save Material'}
          </button>
        </div>
      </section>
    </section>
  );
}
