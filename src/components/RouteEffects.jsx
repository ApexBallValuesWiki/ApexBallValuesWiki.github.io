import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

function scrollToTargetElement(el, immediate = false) {
  if (!el) return;
  const headerOffset = 94;
  window.__apexLenis?.resize?.();
  const rect = el.getBoundingClientRect();
  const currentY = window.scrollY || document.documentElement.scrollTop || 0;
  const top = Math.max(0, currentY + rect.top - headerOffset);
  if (window.__apexLenis?.scrollTo) {
    window.__apexLenis.scrollTo(top, immediate ? { immediate: true, force: true } : { duration: 0.55, force: true });
  } else {
    window.scrollTo({ top, behavior: immediate ? 'auto' : 'smooth' });
  }
}

export default function RouteEffects() {
  const location = useLocation();

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('apex-route-change', { detail: { path: location.pathname } }));

    const rawHash = (location.hash || '').replace(/^#/, '');
    if (!rawHash) {
      const raf = requestAnimationFrame(() => {
        if (window.__apexLenis?.scrollTo) {
          window.__apexLenis.scrollTo(0, { immediate: true });
        } else {
          window.scrollTo(0, 0);
        }
      });
      return () => cancelAnimationFrame(raf);
    }

    let decodedId = rawHash;
    try { decodedId = decodeURIComponent(rawHash); } catch { /* ignore */ }
    let attempts = 0;
    let pollTimer = 0;
    let settleTimer = 0;
    let cancelled = false;

    const findTarget = () => document.getElementById(decodedId)
      || (typeof CSS !== 'undefined' && CSS.escape ? document.querySelector(`[data-anchor="${CSS.escape(decodedId)}"]`) : null);

    const tryFind = () => {
      if (cancelled) return;
      const target = findTarget();
      if (target) {
        scrollToTargetElement(target, attempts === 0);
        // Re-align once lazy route layout / Lenis bounds settle.
        settleTimer = window.setTimeout(() => {
          if (cancelled) return;
          const settledTarget = findTarget();
          if (settledTarget) scrollToTargetElement(settledTarget, true);
        }, 220);
        return;
      }
      attempts += 1;
      if (attempts < 18) {
        pollTimer = window.setTimeout(tryFind, 60);
      }
    };

    const raf = requestAnimationFrame(tryFind);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (pollTimer) window.clearTimeout(pollTimer);
      if (settleTimer) window.clearTimeout(settleTimer);
    };
  }, [location.pathname, location.hash]);

  return null;
}
