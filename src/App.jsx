import { useEffect, useState } from 'react';
import UnitImageLightbox from './components/UnitImageLightbox';
import { MotionConfig } from 'framer-motion';
import useMotionPreference from './hooks/useMotionPreference';
import { useAdminStatus } from './hooks/useAdminStatus';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Header from './components/Header';
import HoloBackground from './components/HoloBackground';
import AmbientAccents from './components/AmbientAccents';
import MotionNotice from './components/MotionNotice';
import RewardVfx from './components/RewardVfx';
import SmoothScroll from './components/SmoothScroll';
import ScrollReveal from './components/ScrollReveal';
import MobileBottomNav from './components/MobileBottomNav';
import GlobalAnnouncement from './components/GlobalAnnouncement';
import BackToTop from './components/BackToTop';
import BugReportButton from './components/BugReportButton';
import CommandPalette from './components/CommandPalette';
import { OfflineValuesBanner } from './components/OfflineValuesControl';
import ShortcutHelp from './components/ShortcutHelp';
import RouteEffects from './components/RouteEffects';
import FirstTimeTutorial from './components/FirstTimeTutorial';
import { openApexGuide } from './components/FirstTimeTutorial';
import AchievementPopup from './components/AchievementPopup';
import AppRoutes from './AppRoutes';
import PrivacyChoices from './components/PrivacyChoices';
import { setAdsEnabled, setAdsRoute } from './utils/ads';
import { openPrivacyChoices, PRIVACY_CHANGE_EVENT } from './utils/privacyChoices';
import { MaintenancePage } from './components/SiteGate';
import ErrorBoundary from './components/ErrorBoundary';
import { fetchMaintenanceStatus } from './utils/apexClient';
import { subscribeLiveStatus, ensureLiveStatus, refreshLiveStatus } from './utils/liveStatus';

import { SHORTCUT_ROUTES } from './config/navigation';
import { loadUXSettings, applyUXSettings } from './utils/uxSettings';
import { trackPageVisit, trackDailyVisit } from './utils/achievements';
import './styles/ux-enhancements.css';
import './styles/motion-refresh.css';
import './styles/light-polarity.css';
import { initHeaderSpotlight } from './utils/spotlight.js';

initHeaderSpotlight();

function isTypingTarget(target) {
  const tag = target?.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
}

export default function App() {
  const { isAdmin } = useAdminStatus();
  const location = useLocation();
  const navigate = useNavigate();
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [maintenance, setMaintenance] = useState({ on: false, message: '', loading: true });
  const [animSpeed, setAnimSpeed] = useState(() => Number(loadUXSettings().animSpeed ?? 1));
  const motionAllowed = useMotionPreference();

  // Maintenance is delivered by the SAME consolidated /status poll that
  // drives the shared database — no second 60s timer. A legacy worker (or a
  // slow first load) still falls back to the standalone endpoint once.
  useEffect(() => {
    let alive = true;
    const apply = (status) => {
      if (!alive || !status) return;
      const state = status.maintenance || { on: false, message: '', confirmed: false };
      setMaintenance({ on: !!state.on, message: state.message || '', loading: false });
      setAdsEnabled(state.confirmed === true && state.on === false);
    };
    const unsubscribe = subscribeLiveStatus(apply);
    ensureLiveStatus(1500).then(async (status) => {
      if (!alive) return;
      if (status) { apply(status); return; }
      const state = await fetchMaintenanceStatus();
      if (alive) {
        setMaintenance({ on: !!state.on, message: state.message || '', loading: false });
        setAdsEnabled(state.confirmed === true && state.on === false);
      }
    });
    const onUpdated = () => refreshLiveStatus();
    window.addEventListener('apex-maintenance-updated', onUpdated);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener('apex-maintenance-updated', onUpdated);
    };
  }, []);

  // Apply UX settings on mount and whenever the OS accessibility preference
  // changes at runtime (e.g. the visitor turns Windows animation effects back
  // on). `data-motion` is the single CSS gate for all animation rules.
  useEffect(() => {
    applyUXSettings(loadUXSettings());
    trackDailyVisit();
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onOsMotionChange = () => applyUXSettings(loadUXSettings());
    const onUxUpdated = (event) => {
      const nextSpeed = Number(event?.detail?.animSpeed ?? loadUXSettings().animSpeed ?? 1);
      setAnimSpeed(Number.isFinite(nextSpeed) ? nextSpeed : 1);
    };
    media?.addEventListener?.('change', onOsMotionChange);
    window.addEventListener('apex-ux-updated', onUxUpdated);
    return () => {
      media?.removeEventListener?.('change', onOsMotionChange);
      window.removeEventListener('apex-ux-updated', onUxUpdated);
    };
  }, []);

  // Optional on-device visit statistics are gated by the visitor's choice.
  useEffect(() => {
    trackPageVisit(location.pathname);
    const onPrivacyChange = () => {
      trackDailyVisit();
      trackPageVisit(location.pathname);
    };
    window.addEventListener(PRIVACY_CHANGE_EVENT, onPrivacyChange);
    return () => window.removeEventListener(PRIVACY_CHANGE_EVENT, onPrivacyChange);
  }, [location.pathname]);

  useEffect(() => {
    setAdsRoute(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    if (location.pathname === '/') {
      document.title = 'Apex WIKI & Values | Ball Tower Defense';
      return undefined;
    }
    let settled = false;
    const syncTitle = () => {
      const h1 = document.querySelector('h1');
      const heading = h1?.textContent?.trim();
      if (heading) {
        document.title = `${heading} | Apex WIKI & Values`;
        settled = true;
        return true;
      }
      document.title = 'Apex WIKI & Values | Ball Tower Defense';
      return false;
    };
    const raf = window.requestAnimationFrame(() => { syncTitle(); });
    const timer = window.setTimeout(() => {
      if (!settled) syncTitle();
    }, 180);
    const stopTimer = window.setTimeout(() => {
      obs?.disconnect();
    }, 1800);
    const rootEl = document.getElementById('root');
    const obs = !syncTitle() && typeof MutationObserver !== 'undefined' && rootEl
      ? new MutationObserver(() => {
          if (syncTitle()) obs.disconnect();
        })
      : null;
    if (obs && rootEl) {
      obs.observe(rootEl, { childList: true, subtree: true });
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.clearTimeout(stopTimer);
      obs?.disconnect();
    };
  }, [location.pathname]);

  // One-time cleanup of the legacy chunk-reload guard (kept from the old
  // code-split reload loop fix).
  useEffect(() => {
    try { sessionStorage.removeItem('apex-chunk-reload-v1'); } catch { /* storage may be blocked */ }
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setShortcutOpen(false);
        return;
      }

      if (event.key === '?' && !isTypingTarget(event.target)) {
        event.preventDefault();
        setShortcutOpen((open) => !open);
        return;
      }

      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === '/') {
        event.preventDefault();
        navigate(location.pathname.startsWith('/values') ? '/values/units/search' : '/wiki/units/search');
      } else if (key === 't') {
        event.preventDefault();
        navigate('/theme-editor');
      } else if (SHORTCUT_ROUTES[key]) {
        navigate(SHORTCUT_ROUTES[key]);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [location.pathname, navigate]);

  // Public routes remain available; only the admin page performs its own
  // verified-role check. Maintenance keeps the login route reachable so an
  // authorized owner can always reopen the public site.
  if (!maintenance.loading && maintenance.on && !isAdmin && !location.pathname.startsWith('/admin')) {
    return <><AmbientAccents /><MaintenancePage message={maintenance.message} /></>;
  }

  return (
    <MotionConfig
      reducedMotion={motionAllowed ? 'user' : 'always'}
      skipAnimations={!motionAllowed}
      transition={{ duration: animSpeed <= 0 ? 0 : 0.28 / Math.max(0.25, animSpeed), ease: [0.23, 1, 0.32, 1] }}
    >
    <SmoothScroll>
      <RouteEffects />
      <ScrollReveal />
      <HoloBackground />
      <AmbientAccents />
      <MotionNotice />
      <RewardVfx />
      <GlobalAnnouncement />
      {maintenance.on && isAdmin && !location.pathname.startsWith('/admin') && (
        <div role="status" style={{ position: 'fixed', bottom: '14px', right: '14px', zIndex: 90, background: 'rgba(229, 72, 77, 0.15)', border: '1px solid rgba(229, 72, 77, 0.5)', color: '#ff9b9b', borderRadius: '12px', padding: '10px 14px', fontSize: '13px', maxWidth: '300px' }}>
          🛠️ Maintenance mode is ON — visitors see the maintenance page. Manage it in the admin dashboard.
        </div>
      )}
      <Header />
      <MobileBottomNav />
      <ShortcutHelp open={shortcutOpen} onClose={() => setShortcutOpen(false)} isAdmin={isAdmin} />
      <BugReportButton />
      <CommandPalette />
      <OfflineValuesBanner />
      <BackToTop />
      {!location.pathname.startsWith('/admin') && <FirstTimeTutorial />}
      <AchievementPopup />
      <LiveUpdateToast />
      <UnitImageLightbox />
      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>
      <footer className="site-footer">
        <span>
          Apex WIKI &amp; Values | Unofficial companion for Ball Tower Defense. Not affiliated with Roblox Corporation or Cash Grab Studios.
        </span>
        <span className="site-footer-links">
          <Link to="/changelog">What's new</Link>
          <span aria-hidden="true">·</span>
          <Link to="/about">About</Link>
          <span aria-hidden="true">·</span>
          <Link to="/contact">Contact</Link>
          <span aria-hidden="true">·</span>
          <Link to="/privacy">Privacy</Link>
          <span aria-hidden="true">·</span>
          <Link to="/terms">Terms</Link>
          <span aria-hidden="true">·</span>
          <Link to="/disclaimer">Disclaimer</Link>
          <span aria-hidden="true">·</span>
          <button type="button" className="footer-privacy-button" onClick={openPrivacyChoices}>Privacy choices</button>
          <span aria-hidden="true">·</span>
          <Link to="/credits">Credits</Link>
          <span aria-hidden="true">·</span>
          <button type="button" className="footer-privacy-button" onClick={openApexGuide}>Quick start</button>
        </span>
      </footer>
      <PrivacyChoices />
    </SmoothScroll>
    </MotionConfig>
  );
}

function LiveUpdateToast() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let timer = 0;
    const onLive = () => {
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), 4000);
    };
    window.addEventListener('apex-live-updated', onLive);
    return () => {
      window.removeEventListener('apex-live-updated', onLive);
      window.clearTimeout(timer);
    };
  }, []);
  if (!visible) return null;
  return (
    <div
      role="status"
      style={{
        position: 'fixed', bottom: 14, right: 14, zIndex: 90,
        background: 'rgba(77, 157, 255, 0.14)', border: '1px solid rgba(77, 157, 255, 0.5)',
        color: '#9ecbff', borderRadius: 12, padding: '10px 14px', fontSize: 13, pointerEvents: 'none',
      }}
    >
      ⚡ Live data updated
    </div>
  );
}
