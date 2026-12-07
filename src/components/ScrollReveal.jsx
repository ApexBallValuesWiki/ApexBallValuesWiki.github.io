import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import useMotionPreference from '../hooks/useMotionPreference';

// Fade in ordinary UI as it appears: tagged sections plus the common card and
// panel classes across wiki, values, compare, theme studio and admin.
export const REVEAL_SELECTOR = [
  '[data-scroll-reveal]',
  '.unit-card',
  '.entity-card',
  '.wiki-portal-tile',
  '.hub-tier-card',
  '.admin-stat-card',
  '.cmp-panel',
  '.theme-section-card',
  '.value-pillow',
  '.landing-hero-strip img',
].join(', ');

const IGNORED_ANCESTORS = '.dd-menu, .term-tip-pop, .spot-layer, .cmd-overlay, .unit-lightbox-backdrop';

// Lightweight IntersectionObserver reveal — avoids full-tree getBoundingClientRect()
// scans on unrelated DOM updates so huge grids stay silky at 2K.
export default function ScrollReveal() {
  const { pathname } = useLocation();
  const motionAllowed = useMotionPreference();
  useEffect(() => {
    if (!motionAllowed || !('IntersectionObserver' in window)) return undefined;
    const watched = new WeakSet();
    const added = new Set();
    const removed = new Set();
    let frame = 0;
    const root = document.getElementById('root') || document.body;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('scroll-revealed');
          observer.unobserve(entry.target);
          watched.delete(entry.target);
        }
      }
    }, { threshold: 0.08, rootMargin: '80px 0px 80px 0px' });

    const walk = (node, visit) => {
      if (!node || node.nodeType !== 1) return;
      if (node.closest?.(IGNORED_ANCESTORS)) return;
      if (node.matches(REVEAL_SELECTOR)) visit(node);
      if (node.childElementCount > 0) {
        node.querySelectorAll(REVEAL_SELECTOR).forEach(visit);
      }
    };
    const observe = (node) => {
      if (!node.isConnected || node.classList.contains('scroll-revealed') || watched.has(node)) return;
      watched.add(node);
      observer.observe(node);
    };
    const unobserve = (node) => {
      if (!watched.has(node)) return;
      observer.unobserve(node);
      watched.delete(node);
    };
    const flush = () => {
      frame = 0;
      removed.forEach((node) => walk(node, unobserve));
      added.forEach((node) => walk(node, observe));
      removed.clear();
      added.clear();
    };

    walk(root, observe);

    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) added.add(node);
        }
        for (const node of record.removedNodes) {
          if (node.nodeType === 1) removed.add(node);
        }
      }
      if ((added.size || removed.size) && !frame) {
        frame = requestAnimationFrame(flush);
      }
    });
    mutations.observe(root, { childList: true, subtree: true });
    return () => {
      mutations.disconnect();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname, motionAllowed]);
  return null;
}
