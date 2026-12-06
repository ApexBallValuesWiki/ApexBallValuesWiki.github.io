import { memo, useEffect, useMemo, useState } from 'react';
import { getPublicUnitIcon, getUnitIcon } from '../data/unitIcons';
import { getCachedWikiImage, onWikiImageCacheChange } from '../utils/wikiImageCache';
import { useData } from '../context/DataContext';
import './UnitIcon.css';
import { collectImageCandidates } from '../utils/localAssets';

const FAILED_IMAGE_URLS = new Set();

function rememberFailedImageUrl(url) {
  if (!url || typeof url !== 'string') return;
  // Only suppress remote HTTP(S) URLs for the session; never poison inline
  // data URIs or local asset paths across route switches.
  if (!/^https?:\/\//i.test(url)) return;
  if (FAILED_IMAGE_URLS.size > 500) FAILED_IMAGE_URLS.clear();
  FAILED_IMAGE_URLS.add(url);
}

function firstUnfailedIndex(candidates) {
  const idx = candidates.findIndex((url) => !FAILED_IMAGE_URLS.has(url));
  return idx >= 0 ? idx : candidates.length;
}

function UnitIcon({ slug, name, glowColor, shiny = false, size = 64, imageUrl = null }) {
  const { getWikiOverride } = useData();
  const isShinyVariant = Boolean(shiny || String(slug || '').startsWith('shiny-'));
  const resolvedSlug = isShinyVariant && slug && !String(slug).startsWith('shiny-')
    ? `shiny-${slug}`
    : slug;
  const [cachedImageUrl, setCachedImageUrl] = useState(() => getCachedWikiImage(resolvedSlug));

  useEffect(() => {
    setCachedImageUrl(getCachedWikiImage(resolvedSlug));
    return onWikiImageCacheChange((event) => {
      if (event.detail?.slug === resolvedSlug) setCachedImageUrl(event.detail.imageUrl || null);
    });
  }, [resolvedSlug]);

  // Image-state isolation: strictly query only this variant's slug so
  // editing a Normal unit's stats/image can never leak onto its Shiny asset.
  const liveOverride = useMemo(() => getWikiOverride?.(resolvedSlug) || null, [getWikiOverride, resolvedSlug]);

  const candidates = useMemo(
    () => collectImageCandidates(
      imageUrl,
      liveOverride?.imageUrl,
      liveOverride?.fallbackImageUrl,
      cachedImageUrl,
      getUnitIcon(resolvedSlug, isShinyVariant),
      getPublicUnitIcon(resolvedSlug, isShinyVariant),
    ),
    [imageUrl, liveOverride?.imageUrl, liveOverride?.fallbackImageUrl, cachedImageUrl, resolvedSlug, isShinyVariant]
  );

  const [failedIndex, setFailedIndex] = useState(() => firstUnfailedIndex(candidates));

  useEffect(() => {
    setFailedIndex(firstUnfailedIndex(candidates));
  }, [candidates]);

  const activeSrc = candidates[failedIndex] || null;

  const handleImageError = () => {
    if (activeSrc) rememberFailedImageUrl(activeSrc);
    setFailedIndex((prev) => {
      let next = prev + 1;
      while (next < candidates.length && FAILED_IMAGE_URLS.has(candidates[next])) next += 1;
      return next;
    });
  };

  return (
    <div
      className="unit-icon"
      style={{
        width: size,
        height: size,
        '--icon-glow': glowColor || 'rgba(255,255,255,0.35)',
      }}
    >
      <div className="unit-icon-glow" />
      <div className="unit-icon-squircle">
        {activeSrc ? (
          <img
            key={activeSrc}
            src={activeSrc}
            alt={name}
            width={size}
            height={size}
            className="unit-icon-img"
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={handleImageError}
          />
        ) : (
          <div className="unit-icon-fallback">{name?.[0] ?? '?'}</div>
        )}
      </div>
    </div>
  );
}

export default memo(UnitIcon);
