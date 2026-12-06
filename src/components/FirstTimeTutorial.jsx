import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import brainBallMascot from '../assets/units/provided/brainball.png';
import { getPrivacyChoice, PRIVACY_CHANGE_EVENT } from '../utils/privacyChoices';
import './FirstTimeTutorial.css';

const TUTORIAL_KEY = 'apex-tutorial-seen-v3';

const TOUR_STEPS = [
  {
    id: 'welcome',
    kicker: 'STEP 1 OF 7 · WELCOME',
    title: "Hey! I'm Brain Ball!",
    body: 'Welcome to APEX WIKI & Values — your complete guide for Ball Tower Defense. Let me walk you through the main tools so nothing gets missed.',
    targets: null,
    hint: 'Use Next to move through each area.',
  },
  {
    id: 'hero',
    kicker: 'STEP 2 OF 7 · HERO SHOWCASE',
    title: 'Rotating Ball TD Gallery',
    body: 'The home hero cycles through Ball Tower Defense unit artwork. Use the subtle controls in the bottom-right corner anytime to rewind, pause, or skip slides.',
    targets: ['[data-tutorial-target="hero-showcase"]'],
    docked: true,
  },
  {
    id: 'wiki',
    kicker: 'STEP 3 OF 7 · WIKI',
    title: 'Encyclopedia, Stats & Maps',
    body: 'Open WIKI to explore every unit, upgrade cost, DPS tier, passive, trait, crate, and map breakdown — plus side-by-side unit comparisons.',
    targets: ['[data-tutorial-target="nav-wiki"]', '[data-tutorial-target="mobile-nav-wiki"]'],
  },
  {
    id: 'values',
    kicker: 'STEP 4 OF 7 · VALUES',
    title: 'Live Market Tiers & Affordability',
    body: 'Check updated value, gem, and coin estimates alongside demand, scarcity, and What Can I Afford? budget filters.',
    targets: ['[data-tutorial-target="nav-values"]', '[data-tutorial-target="mobile-nav-values"]'],
  },
  {
    id: 'calculator',
    kicker: 'STEP 5 OF 7 · TRADE CALCULATOR',
    title: 'Compare Trades Instantly',
    body: 'Test offers side by side right here on the home page or in the full Trade Calculator — complete with value ranges, demand comparison, and W/F/L verdicts.',
    targets: ['[data-tutorial-target="home-trade-calc"]', '[data-tutorial-target="mobile-nav-calc"]'],
  },
  {
    id: 'themes',
    kicker: 'STEP 6 OF 7 · THEMES & REWARDS',
    title: 'Themes, Surfaces & Unlocks',
    body: 'Switch colors, Liquid Glass or Obsidian Matte surfaces anytime, and play Minigames to unlock Achievement styles like Retro Ball and Golden Completionist!',
    targets: [
      '[data-tutorial-target="theme-switcher"]',
      '[data-tutorial-target="mobile-nav-theme"]',
      '[data-tutorial-target="nav-achievements"]',
      '[data-tutorial-target="mobile-nav-awards"]',
    ],
  },
  {
    id: 'bug-report',
    kicker: 'STEP 7 OF 7 · FEEDBACK',
    title: 'Spot a Glitch? Report It!',
    body: 'If you ever see a missing unit, wrong price, or display issue, tap the draggable Report Bug pill anytime to let the team know. Have fun exploring!',
    targets: ['[data-tutorial-target="bug-report-btn"]'],
  },
];

export function openApexGuide() {
  window.dispatchEvent(new CustomEvent('apex-open-guide'));
}

function findVisibleTarget(selectors) {
  if (!Array.isArray(selectors) || typeof document === 'undefined') return null;
  for (const selector of selectors) {
    const matches = document.querySelectorAll(selector);
    for (const el of matches) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const box = el.getBoundingClientRect();
      if (box && box.width >= 6 && box.height >= 6) return el;
    }
  }
  return null;
}

export default function FirstTimeTutorial() {
  const location = useLocation();
  const [visible, setVisible] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [cardDims, setCardDims] = useState({ width: 460, height: 245 });
  const wrapRef = useRef(null);

  const finishTour = useCallback(() => {
    setVisible(false);
    setStepIndex(0);
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
      localStorage.setItem('apex-tutorial-seen-v2', '1');
      localStorage.setItem('apex-tutorial-seen-v1', '1');
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try {
      const seen = Boolean(
        localStorage.getItem(TUTORIAL_KEY)
        || localStorage.getItem('apex-tutorial-seen-v2')
        || localStorage.getItem('apex-tutorial-seen-v1'),
      );
      if (seen) return undefined;
    } catch {
      return undefined;
    }

    const isHome = location.pathname === '/' || location.pathname === '';
    if (!isHome) return undefined;

    let timer = null;
    const schedule = (delay) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(true), delay);
    };

    if (getPrivacyChoice() !== null) {
      schedule(850);
      return () => { if (timer) window.clearTimeout(timer); };
    }

    const onPrivacyResolved = () => {
      if (getPrivacyChoice() !== null) schedule(450);
    };
    window.addEventListener(PRIVACY_CHANGE_EVENT, onPrivacyResolved);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(PRIVACY_CHANGE_EVENT, onPrivacyResolved);
    };
  }, [location.pathname]);

  useEffect(() => {
    const onOpen = () => {
      setStepIndex(0);
      setVisible(true);
    };
    window.addEventListener('apex-open-guide', onOpen);
    return () => window.removeEventListener('apex-open-guide', onOpen);
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const onKey = (event) => {
      if (event.key === 'ArrowRight') setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      else if (event.key === 'ArrowLeft') setStepIndex((i) => Math.max(0, i - 1));
      else if (event.key === 'Escape') finishTour();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, finishTour]);

  useEffect(() => {
    if (location.pathname.startsWith('/admin')) setVisible(false);
  }, [location.pathname]);

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];

  const measureTarget = useCallback(() => {
    if (!visible || !step.targets || typeof document === 'undefined') {
      setRect(null);
      return;
    }
    const el = findVisibleTarget(step.targets);
    if (!el) {
      setRect(null);
      return;
    }
    const box = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const left = Math.max(6, box.left - pad);
    const top = Math.max(6, box.top - pad);
    const right = Math.min(vw - 6, box.right + pad);
    const bottom = Math.min(vh - 6, box.bottom + pad);
    setRect({
      left,
      top,
      right,
      bottom,
      width: Math.max(18, right - left),
      height: Math.max(18, bottom - top),
      vw,
      vh,
      docked: Boolean(step.docked || box.height > vh * 0.48),
    });
  }, [visible, step.targets, step.docked]);

  // Smoothly bring the current step's target into view when switching steps.
  useEffect(() => {
    if (!visible || !step.targets || typeof document === 'undefined') return undefined;
    const el = findVisibleTarget(step.targets);
    if (!el) return undefined;
    const box = el.getBoundingClientRect();
    const vh = window.innerHeight || 720;
    const isFixedHeaderOrNav = box.height < vh * 0.45 && (box.top < 72 || box.bottom > vh - 72);
    const outOfView = box.height < vh * 0.5 && (box.top < 16 || box.bottom > vh - 24);
    if (isFixedHeaderOrNav && (box.top < 0 || box.bottom > vh)) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    } else if (!isFixedHeaderOrNav && outOfView) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
    }
    const t1 = window.setTimeout(measureTarget, 120);
    const t2 = window.setTimeout(measureTarget, 360);
    const t3 = window.setTimeout(measureTarget, 680);
    const onScrollEnd = () => measureTarget();
    window.addEventListener('scrollend', onScrollEnd, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('scrollend', onScrollEnd);
    };
  }, [visible, stepIndex, step.targets, measureTarget]);

  useLayoutEffect(() => {
    measureTarget();
    if (!visible) return undefined;
    window.addEventListener('resize', measureTarget, { passive: true });
    window.addEventListener('scroll', measureTarget, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, { capture: true });
    };
  }, [measureTarget, visible, stepIndex]);

  useLayoutEffect(() => {
    if (!visible || !wrapRef.current) return;
    const box = wrapRef.current.getBoundingClientRect();
    if (box.width > 40 && box.height > 40) {
      setCardDims((prev) => (
        Math.abs(prev.width - box.width) < 2 && Math.abs(prev.height - box.height) < 2
          ? prev
          : { width: Math.ceil(box.width), height: Math.ceil(box.height) }
      ));
    }
  }, [visible, stepIndex, rect]);

  if (!visible) return null;

  const isLast = stepIndex >= TOUR_STEPS.length - 1;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const wrapWidth = Math.min(480, vw - 24);
  const measuredHeight = wrapRef.current?.offsetHeight || 0;
  const safeHeight = Math.min(Math.max(cardDims.height || 245, measuredHeight, 250), vh - 28);
  const margin = 12;
  const privacyEl = typeof document !== 'undefined' ? document.querySelector('.privacy-choice') : null;
  const privacyGuard = privacyEl ? Math.ceil(privacyEl.getBoundingClientRect().height) + 18 : 0;
  const bottomNavGuard = Math.max(vw <= 760 ? 74 : margin, privacyGuard);

  let wrapStyle;
  let placement = 'centered';
  if (rect) {
    if (rect.docked) {
      placement = 'bottom-docked';
      const topPos = Math.max(margin, vh - safeHeight - bottomNavGuard - 8);
      const leftPos = Math.max(margin, Math.round((vw - wrapWidth) / 2));
      wrapStyle = { top: `${topPos}px`, left: `${leftPos}px`, width: `${wrapWidth}px` };
    } else {
      const spaceBelow = vh - bottomNavGuard - rect.bottom - 14;
      const spaceAbove = rect.top - margin - 14;
      const spaceRight = vw - rect.right - margin - 18;
      const spaceLeft = rect.left - margin - 18;
      const maxTop = Math.max(margin, vh - safeHeight - bottomNavGuard);

      if (spaceBelow < safeHeight && spaceAbove < safeHeight && vw >= 900 && (spaceRight >= wrapWidth || spaceLeft >= wrapWidth)) {
        const placeRight = spaceRight >= wrapWidth;
        placement = placeRight ? 'right' : 'left';
        const leftPos = placeRight
          ? Math.min(vw - wrapWidth - margin, rect.right + 18)
          : Math.max(margin, rect.left - wrapWidth - 18);
        const centeredTop = rect.top + rect.height / 2 - safeHeight / 2;
        const topPos = Math.min(maxTop, Math.max(margin, Math.round(centeredTop)));
        wrapStyle = { top: `${topPos}px`, left: `${leftPos}px`, width: `${wrapWidth}px` };
      } else {
        const placeAbove = spaceBelow < safeHeight && spaceAbove >= spaceBelow;
        placement = placeAbove ? 'above' : 'below';
        const idealTop = placeAbove ? rect.top - safeHeight - 14 : rect.bottom + 14;
        const topPos = Math.min(maxTop, Math.max(margin, idealTop));
        const idealLeft = rect.left + rect.width / 2 - wrapWidth / 2;
        const maxLeft = Math.max(margin, vw - wrapWidth - margin);
        const leftPos = Math.min(maxLeft, Math.max(margin, idealLeft));
        wrapStyle = { top: `${topPos}px`, left: `${leftPos}px`, width: `${wrapWidth}px` };
      }
    }
  }

  return (
    <div className="apex-spotlight-root" role="dialog" aria-modal="true" aria-label={`Interactive guide: ${step.title}`}>
      {rect ? (
        <>
          <div className="apex-spotlight-blocker" style={{ top: 0, left: 0, right: 0, height: `${rect.top}px` }} aria-hidden="true" />
          <div className="apex-spotlight-blocker" style={{ top: `${rect.top}px`, left: 0, width: `${rect.left}px`, height: `${rect.height}px` }} aria-hidden="true" />
          <div className="apex-spotlight-blocker" style={{ top: `${rect.top}px`, left: `${rect.right}px`, right: 0, height: `${rect.height}px` }} aria-hidden="true" />
          <div className="apex-spotlight-blocker" style={{ top: `${rect.bottom}px`, left: 0, right: 0, bottom: 0 }} aria-hidden="true" />
          <div
            className="apex-spotlight-ring"
            style={{ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` }}
            aria-hidden="true"
          />
        </>
      ) : (
        <div className="apex-spotlight-blocker apex-spotlight-full" aria-hidden="true" />
      )}

      <aside
        ref={wrapRef}
        className={`apex-guide-wrap${rect ? ' is-anchored' : ' is-centered'} placement-${placement}`}
        style={wrapStyle}
      >
        <div className="apex-guide-mascot" aria-hidden="true">
          <img src={brainBallMascot} alt="" className="apex-guide-mascot-img" draggable="false" />
        </div>

        <div className="apex-guide-card">
          <div className="apex-guide-tail" aria-hidden="true" />
          <div className="apex-guide-head">
            <img src={brainBallMascot} alt="" className="apex-guide-inline-mascot" aria-hidden="true" draggable="false" />
            <div>
              <span className="apex-guide-kicker">{step.kicker}</span>
              <h2>{step.title}</h2>
            </div>
          </div>

          <p className="apex-guide-intro">{step.body}</p>
          {step.hint && <p className="apex-guide-hint">{step.hint}</p>}

          <div className="apex-guide-dots" aria-hidden="true">
            {TOUR_STEPS.map((s, idx) => (
              <span key={s.id} className={idx === stepIndex ? 'apex-guide-dot active' : 'apex-guide-dot'} />
            ))}
          </div>

          <div className="apex-guide-foot">
            <span className="apex-guide-counter">
              {stepIndex + 1} / {TOUR_STEPS.length}
            </span>
            <div className="apex-guide-nav">
              {stepIndex > 0 && (
                <button
                  type="button"
                  className="apex-guide-btn secondary"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                >
                  ← Back
                </button>
              )}
              {isLast ? (
                <button type="button" className="apex-guide-btn primary" onClick={finishTour}>
                  Finish Tour ✓
                </button>
              ) : (
                <button
                  type="button"
                  className="apex-guide-btn primary"
                  onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                >
                  Next →
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
