export function slugify(str) {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/\+/g, 'plus')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function cleanUnitInputName(name) {
  return String(name ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}

export function unitSlugFromName(name) {
  const cleanName = cleanUnitInputName(name);
  const baseSlug = slugify(cleanName);
  const trailingQ = (cleanName.match(/\?+$/)?.[0] || '').length;
  return baseSlug && trailingQ > 0
    ? `${baseSlug}-${trailingQ === 1 ? 'q' : `q${trailingQ}`}`
    : baseSlug;
}
