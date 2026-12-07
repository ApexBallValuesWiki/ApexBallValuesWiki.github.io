import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { loadUXSettings } from '../utils/uxSettings';
import useMotionPreference from '../hooks/useMotionPreference';

// Desktop / PC detection. Some Windows laptops and 2-in-1 devices report
// `(pointer: fine)` as false even with a mouse attached, which silently killed
// Lenis on exactly the machines the operator complained about. Use a width
// check plus "not a touch-first device" instead — far more reliable.
const WIDE_MEDIA = '(min-width: 900px)';
const COARSE_MEDIA = '(pointer: coarse)';

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

/**
 * One scroll controller for every route — never a second one.
 *
 * "Re-adding" PC smooth scrolling means the desktop path is now explicit and
 * observable: <html data-apex-smooth-scroll="lenis|native|off"> is written on
 * every change, and the Theme Studio exposes a live PC scroll-ease control.
 * Reduced motion, animations-off and coarse pointers always stay native.
 */
export default function SmoothScroll({ children }) {
  const lenisRef = useRef(null);
  const glowRef = useRef(null);
  const location = useLocation();
  const [ux, setUx] = useState(() => loadUXSettings());
  const motionAllowed = useMotionPreference();
  const [desktop, setDesktop] = useState(
    () => typeof window === 'undefined'
      || (Boolean(window.matchMedia?.(WIDE_MEDIA)?.matches) && !window.matchMedia?.(COARSE_MEDIA)?.matches),
  );
  const [finePointer, setFinePointer] = useState(
    () => typeof window === 'undefined' || !window.matchMedia?.(COARSE_MEDIA)?.matches,
  );

  useEffect(() => {
    const wideMedia = window.matchMedia?.(WIDE_MEDIA);
    const coarseMedia = window.matchMedia?.(COARSE_MEDIA);
    const updateMedia = () => {
      setDesktop(Boolean(wideMedia?.matches) && !coarseMedia?.matches);
      setFinePointer(!coarseMedia?.matches);
    };
    const updateUx = (event) => setUx(event.detail || loadUXSettings());
    updateMedia();
    wideMedia?.addEventListener?.('change', updateMedia);
    coarseMedia?.addEventListener?.('change', updateMedia);
    window.addEventListener('apex-ux-updated', updateUx);
    return () => {
      wideMedia?.removeEventListener?.('change', updateMedia);
      coarseMedia?.removeEventListener?.('change', updateMedia);
      window.removeEventListener('apex-ux-updated', updateUx);
    };
  }, []);

  const speed = Number(ux.animSpeed);
  const canAnimate = motionAllowed && ux.reducedMotion !== true && speed > 0;
  const wantsSmooth = desktop && canAnimate && ux.smoothScroll !== false;
  const scrollState = wantsSmooth ? 'lenis' : (desktop && canAnimate ? 'native' : 'off');
  const scrollEase = clamp(ux.scrollEase, 0.6, 1.5, 1);
  const effectiveSpeed = speed > 0 ? clamp(speed, 0.4, 1.5, 1) : 1;

  // Diagnostics + CSS hooks. Written before the controller is created so a
  // browser probe can tell exactly which path this PC is using.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.apexSmoothScroll = scrollState;
    return () => { delete root.dataset.apexSmoothScroll; };
  }, [scrollState]);

  useEffect(() => {
    if (!wantsSmooth) return undefined;
    const lenis = new Lenis({
      // Higher ease = a longer, softer glide; animation speed scales glide duration smoothly.
      duration: clamp(0.95 / (scrollEase * effectiveSpeed), 0.48, 1.65, 0.95),
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: clamp(0.96 / scrollEase, 0.65, 1.3, 0.96),
      allowNestedScroll: true,
      anchors: { offset: -70 },
      stopInertiaOnNavigate: true,
      autoResize: true,
    });
    lenisRef.current = lenis;
    window.__apexLenis = lenis;

    // Demand-driven ticker: sleep completely at rest so idle pages execute zero
    // RAF frames, and guard against re-entrant wake() calls inside lenis.raf()
    // so exactly ONE animation frame callback is ever scheduled at a time.
    let rafId = 0;
    let inTick = false;
    let lastActiveAt = performance.now();
    const stopRaf = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    const schedule = () => {
      if (!rafId && !document.hidden) {
        rafId = requestAnimationFrame(raf);
      }
    };
    const wake = () => {
      lastActiveAt = performance.now();
      if (!inTick) schedule();
    };
    const onNativeScroll = () => {
      if (!lenis.isScrolling) wake();
    };
    const raf = (time) => {
      rafId = 0;
      inTick = true;
      try {
        // Clamp stale Lenis clock after sleeping at rest so the first frame
        // after an idle pause eases smoothly (~16.7ms step) instead of jumping
        // straight to the target in a single huge delta.
        if (lenis.time && (time - lenis.time) > 64) {
          lenis.time = time - 16.7;
        }
        lenis.raf(time);
      } finally {
        inTick = false;
      }
      const stillMoving = Boolean(lenis.isScrolling) || Math.abs(lenis.velocity || 0) > 0.01;
      if (!document.hidden && (stillMoving || (time - lastActiveAt) < 120)) {
        schedule();
      }
    };

    const origScrollTo = lenis.scrollTo.bind(lenis);
    lenis.scrollTo = (...args) => {
      wake();
      return origScrollTo(...args);
    };

    const onScrollKey = (event) => {
      if (event.key === 'PageDown' || event.key === 'PageUp' || event.key === 'Home' || event.key === 'End' || event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === ' ') {
        wake();
      }
    };
    const onVisibility = () => {
      if (document.hidden) stopRaf();
    };

    window.addEventListener('wheel', wake, { passive: true });
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    window.addEventListener('keydown', onScrollKey, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopRaf();
      window.removeEventListener('wheel', wake);
      window.removeEventListener('touchstart', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('scroll', onNativeScroll);
      window.removeEventListener('keydown', onScrollKey);
      document.removeEventListener('visibilitychange', onVisibility);
      lenis.destroy();
      lenisRef.current = null;
      if (window.__apexLenis === lenis) delete window.__apexLenis;
    };
  }, [wantsSmooth, scrollEase, effectiveSpeed]);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return undefined;
    if (!location.hash) {
      lenis.scrollTo(0, { immediate: true });
    }
    const timer = setTimeout(() => lenis.resize(), 140);
    return () => clearTimeout(timer);
  }, [location.pathname, location.hash]);

  // Cursor glow is deliberately very faint, and inactive for touch/reduced motion.
  const showGlow = finePointer && canAnimate && Number(ux.cursorGlow) > 0;
  useEffect(() => {
    const glow = glowRef.current;
    if (!glow || !showGlow) return undefined;
    let frame = 0; let targetX = 0; let targetY = 0; let x = 0; let y = 0;
    let initialized = false; let lastTime = 0;
    let halfSize = (Number(ux.cursorGlowSize) || glow.offsetWidth || 280) * 0.5;
    const syncSize = (event) => {
      const nextSize = Number(event?.detail?.cursorGlowSize);
      if (Number.isFinite(nextSize) && nextSize > 0) halfSize = nextSize * 0.5;
      else halfSize = (glow.offsetWidth || 280) * 0.5;
    };
    function update(time) {
      const dt = lastTime ? Math.min(40, time - lastTime) : 16.7;
      lastTime = time;
      const easing = 1 - Math.exp(-dt / 105);
      x += (targetX - x) * easing; y += (targetY - y) * easing;
      glow.style.transform = `translate3d(${(x - halfSize).toFixed(1)}px, ${(y - halfSize).toFixed(1)}px, 0)`;
      if (Math.abs(targetX - x) > 0.5 || Math.abs(targetY - y) > 0.5) frame = requestAnimationFrame(update);
      else { frame = 0; lastTime = 0; }
    }
    function move(e) {
      targetX = e.clientX; targetY = e.clientY;
      if (!initialized) { x = targetX; y = targetY; initialized = true; }
      if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('apex-ux-updated', syncSize);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('apex-ux-updated', syncSize);
    };
  }, [showGlow, ux.cursorGlowSize]);

  return <>{showGlow && <div ref={glowRef} className="apex-cursor-glow" aria-hidden="true" />}{children}</>;
}
