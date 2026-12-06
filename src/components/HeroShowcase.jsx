import { useCallback, useEffect, useRef, useState } from 'react';
import { HERO_ARTWORK } from '../data/heroArtwork';
import useMotionPreference from '../hooks/useMotionPreference';
import {
  HERO_ROTATION_MS, HERO_PENDING_TIMEOUT_MS, nextHeroSlug,
  requestHeroSlide, readyHeroSlide, finishHeroTransition,
} from '../utils/heroCarousel';
import HeroAtmosphere from './HeroAtmosphere';
import './HeroShowcase.css';
import { resolveImageUrl } from '../utils/localAssets';
import { loadUXSettings } from '../utils/uxSettings';

const HERO_PAUSED_STORAGE_KEY = 'apex-hero-paused-v1';
const HERO_SLIDE_STORAGE_KEY = 'apex-hero-slide-v1';
const DESKTOP_ART_MEDIA = '(min-width: 761px)';

function getInitialSlideState() {
  const fallback = { artwork: HERO_ARTWORK[0], id: 0 };
  let current = fallback;
  try {
    if (typeof window !== 'undefined') {
      const savedSlug = window.localStorage?.getItem(HERO_SLIDE_STORAGE_KEY);
      if (savedSlug) {
        const match = HERO_ARTWORK.find((item) => item.slug === savedSlug);
        if (match) current = { artwork: match, id: 0 };
      }
    }
  } catch {
    current = fallback;
  }
  return { current, previous: null, pending: null };
}

function readSavedPaused() {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage?.getItem(HERO_PAUSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function savePausedState(paused) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage?.setItem(HERO_PAUSED_STORAGE_KEY, paused ? '1' : '0');
  } catch {
    /* ignore quota/private mode errors */
  }
}

function saveSlideSlug(slug) {
  try {
    if (typeof window === 'undefined' || !slug) return;
    window.localStorage?.setItem(HERO_SLIDE_STORAGE_KEY, slug);
  } catch {
    /* ignore quota/private mode errors */
  }
}

function ArtworkLayer({ slide, phase, failed, onReady, onFailure, onTransitionComplete }) {
  const { artwork } = slide;
  const [desktopFailed, setDesktopFailed] = useState(false);
  const [prepared, setPrepared] = useState(() => typeof window !== 'undefined'
    && Boolean(artwork.desktopImage) && Boolean(window.matchMedia?.(DESKTOP_ART_MEDIA)?.matches));
  const selectedImage = prepared ? artwork.desktopImage : artwork.image;
  const imageStyle = { '--hero-image': `url(${JSON.stringify(selectedImage)})` };

  const isDesktopImage = (image) => Boolean(
    artwork.desktopImage && image.currentSrc
    && image.currentSrc === new URL(artwork.desktopImage, document.baseURI).href,
  );

  const readyWhenDecoded = (event) => {
    const image = event.currentTarget;
    setPrepared(isDesktopImage(image));
    if (phase !== 'pending') return;
    const ready = () => {
      const layer = image.closest('.apex-hero-art-layer');
      if (layer?.isConnected) getComputedStyle(layer).getPropertyValue('opacity');
      onReady(slide);
    };
    if (typeof image.decode === 'function') image.decode().catch(() => {}).then(ready);
    else ready();
  };

  const handleFailure = (event) => {
    if (!desktopFailed && isDesktopImage(event.currentTarget)) {
      setDesktopFailed(true);
      setPrepared(false);
      return;
    }
    onFailure(slide, phase);
  };

  return (
    <div
      className={`apex-hero-art-layer is-${phase}`}
      data-artwork={artwork.slug}
      aria-hidden="true"
      onTransitionEnd={(event) => {
        if (phase === 'leaving' && event.target === event.currentTarget && event.propertyName === 'opacity') {
          onTransitionComplete(slide.id);
        }
      }}
    >
      {failed ? <div className="apex-hero-art-missing">{artwork.name.charAt(0)}</div> : (
        <div className={`apex-hero-portrait${prepared ? ' is-prepared' : ''}`} style={imageStyle}>
          <picture>
            {!desktopFailed && artwork.desktopImage && <source type="image/webp" media={DESKTOP_ART_MEDIA} srcSet={artwork.desktopImage} />}
            <img
              src={resolveImageUrl(artwork.image)}
              className="apex-hero-unit"
              alt=""
              fetchPriority={slide.id === 0 ? 'high' : 'auto'}
              decoding="async"
              draggable="false"
              onLoad={readyWhenDecoded}
              onError={handleFailure}
            />
          </picture>
          <span className="apex-hero-unit-tint" />
          <span className="apex-hero-unit-contrast" />
        </div>
      )}
    </div>
  );
}

export default function HeroShowcase() {
  const heroRef = useRef(null);
  const requestId = useRef(0);
  const engagedTimerRef = useRef(null);
  const [slides, setSlides] = useState(() => getInitialSlideState());
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const [failedImages, setFailedImages] = useState(() => new Set());
  const [announcement, setAnnouncement] = useState('');
  const [userPaused, setUserPaused] = useState(() => readSavedPaused());
  const [controlsEngaged, setControlsEngaged] = useState(false);
  const [controlsHovered, setControlsHovered] = useState(false);
  const [animSpeed, setAnimSpeed] = useState(() => Number(loadUXSettings().animSpeed ?? 1));
  const userInteractedRef = useRef(false);
  const motionAllowed = useMotionPreference();
  const artwork = slides.current.artwork;
  const playing = motionAllowed && !userPaused && animSpeed > 0;

  useEffect(() => {
    const onUx = (event) => {
      const next = Number(event?.detail?.animSpeed ?? loadUXSettings().animSpeed ?? 1);
      setAnimSpeed(Number.isFinite(next) ? next : 1);
    };
    window.addEventListener('apex-ux-updated', onUx);
    return () => window.removeEventListener('apex-ux-updated', onUx);
  }, []);

  useEffect(() => {
    const updateVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  useEffect(() => {
    if (!heroRef.current || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0 });
    observer.observe(heroRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (engagedTimerRef.current) window.clearTimeout(engagedTimerRef.current);
    };
  }, []);

  // The background scanline is obscured by the hero; pause while hero is visible.
  useEffect(() => {
    const root = document.documentElement;
    if (inView) root.dataset.apexHeroVisible = 'true';
    else delete root.dataset.apexHeroVisible;
    return () => { delete root.dataset.apexHeroVisible; };
  }, [inView]);

  const pulseEngagement = useCallback(() => {
    setControlsEngaged(true);
    if (engagedTimerRef.current) window.clearTimeout(engagedTimerRef.current);
    // Keep at 15% transparency briefly on click, then clear class so CSS runs the 5s fade back to 95% transparency
    engagedTimerRef.current = window.setTimeout(() => {
      setControlsEngaged(false);
    }, 240);
  }, []);

  const changeUnit = useCallback((direction, announce = true) => {
    if (announce) userInteractedRef.current = true;
    const id = ++requestId.current;
    setSlides((current) => requestHeroSlide(current, HERO_ARTWORK, id, direction, announce));
  }, []);

  const togglePaused = useCallback(() => {
    pulseEngagement();
    userInteractedRef.current = true;
    saveSlideSlug(artwork.slug);
    setUserPaused((prev) => {
      const next = !prev;
      savePausedState(next);
      return next;
    });
  }, [pulseEngagement, artwork.slug]);

  useEffect(() => {
    if (userInteractedRef.current || userPaused) {
      saveSlideSlug(artwork.slug);
    }
  }, [artwork.slug, userPaused]);

  const commitPending = useCallback((pending) => {
    if (requestId.current !== pending.id) return;
    setSlides((current) => readyHeroSlide(current, pending.id, requestId.current));
  }, []);

  const finishPrevious = useCallback((id) => {
    setSlides((current) => finishHeroTransition(current, id, requestId.current));
  }, []);

  const onFailure = useCallback((slide, phase) => {
    setFailedImages((previous) => new Set(previous).add(slide.artwork.slug));
    if (phase === 'pending') commitPending(slide);
  }, [commitPending]);

  useEffect(() => {
    if (slides.pending && failedImages.has(slides.pending.artwork.slug)) commitPending(slides.pending);
  }, [slides.pending, failedImages, commitPending]);

  useEffect(() => {
    if (!slides.pending || slides.pending.ready) return undefined;
    const pending = slides.pending;
    const timer = window.setTimeout(() => commitPending(pending), HERO_PENDING_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [slides.pending, commitPending]);

  useEffect(() => {
    if (!slides.previous) return undefined;
    const previousId = slides.previous.id;
    if (!motionAllowed) {
      finishPrevious(previousId);
      return undefined;
    }
    const timer = window.setTimeout(() => finishPrevious(previousId), 1600);
    return () => window.clearTimeout(timer);
  }, [slides.previous, motionAllowed, finishPrevious]);

  useEffect(() => {
    if (slides.current.announce) setAnnouncement(slides.current.artwork.name);
  }, [slides.current]);

  useEffect(() => {
    if (navigator.connection?.saveData) return undefined;
    const next = nextHeroSlug(HERO_ARTWORK, artwork.slug);
    const entry = HERO_ARTWORK.find((item) => item.slug === next);
    if (!entry) return undefined;
    const preloader = new Image();
    preloader.decoding = 'async';
    preloader.src = window.matchMedia(DESKTOP_ART_MEDIA).matches ? (entry.desktopImage || entry.image) : entry.image;
    if (typeof preloader.decode === 'function') preloader.decode().catch(() => {});
    return () => { preloader.onload = null; preloader.onerror = null; };
  }, [artwork.slug]);

  useEffect(() => {
    if (!playing || !inView || !tabVisible || slides.pending || HERO_ARTWORK.length < 2) return undefined;
    const delay = Math.round(HERO_ROTATION_MS / Math.max(0.4, animSpeed));
    const timer = window.setTimeout(() => changeUnit(1, false), delay);
    return () => window.clearTimeout(timer);
  }, [slides.current.id, slides.pending, playing, inView, tabVisible, changeUnit, animSpeed]);

  const layer = (slide, phase) => <ArtworkLayer
    key={slide.id}
    slide={slide}
    phase={phase}
    failed={failedImages.has(slide.artwork.slug)}
    onReady={commitPending}
    onFailure={onFailure}
    onTransitionComplete={finishPrevious}
  />;

  return (
    <section ref={heroRef} className="apex-hero" aria-labelledby="apex-hero-title" aria-roledescription="carousel" data-unit-count={HERO_ARTWORK.length}>
      <HeroAtmosphere />
      <h1 id="apex-hero-title" className="apex-hero-display" aria-label="APEX">
        <span aria-hidden="true">
          {'APEX'.split('').map((letter, index) => (
            <span key={`${letter}-${index}`} className="kt-letter" style={{ '--kt-i': index }}>{letter}</span>
          ))}
        </span>
        <span className="apex-sr-only">APEX Wiki &amp; Values</span>
      </h1>

      <figure className="apex-hero-visual" aria-label={`${artwork.name} artwork`} data-unit-slug={artwork.slug} data-tutorial-target="hero-showcase">
        <div className="apex-hero-art">
          {slides.previous && layer(slides.previous, 'leaving')}
          {layer(slides.current, slides.previous ? 'entering' : slides.current.id === 0 ? 'initial' : 'current')}
          {slides.pending && layer(slides.pending, 'pending')}
        </div>
      </figure>

      <div
        className={`apex-hero-mini-controls${(controlsEngaged || controlsHovered) ? ' is-engaged' : ''}`}
        role="group"
        aria-label="Hero showcase playback"
        onMouseEnter={() => setControlsHovered(true)}
        onMouseLeave={() => setControlsHovered(false)}
      >
        <button
          type="button"
          className="apex-hero-mini-btn"
          aria-label="Previous hero artwork"
          title="Previous artwork"
          onClick={() => { pulseEngagement(); changeUnit(-1, true); }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
            <path d="M11 18V6l-8.5 6L11 18zm1-6l8.5 6V6L12 12z" />
          </svg>
        </button>
        <button
          type="button"
          className="apex-hero-mini-btn"
          aria-label={userPaused ? 'Resume hero showcase' : 'Pause hero showcase'}
          aria-pressed={userPaused}
          title={userPaused ? 'Resume rotation (saved)' : 'Pause rotation (saved)'}
          onClick={togglePaused}
        >
          {userPaused ? (
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
              <path d="M7 5.5h3.5v13H7zm6.5 0H17v13h-3.5z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="apex-hero-mini-btn"
          aria-label="Next hero artwork"
          title="Next artwork"
          onClick={() => { pulseEngagement(); changeUnit(1, true); }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
            <path d="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z" />
          </svg>
        </button>
      </div>

      <span className="apex-sr-only" aria-live="polite" aria-atomic="true">{announcement}</span>
    </section>
  );
}
