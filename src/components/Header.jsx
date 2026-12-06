import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import apexLogo from '../assets/apex-values-wiki-logo.png';
import { ADMIN_TOP_NAV, TOP_NAV_LINKS } from '../config/navigation';
import { useAdminStatus } from '../hooks/useAdminStatus';
import { prefetchRoute } from '../AppRoutes';
import OfflineValuesControl from './OfflineValuesControl';
import { DEFAULT_THEME, loadTheme } from '../config/theme';
import { applyUXSettings, HEADER_STYLES, loadUXSettings, saveUXSettings, SURFACE_STYLES } from '../utils/uxSettings';
import './Header.css';

const NAV_ICONS = {
  '/wiki': (
    <>
      <path d="M3.5 5.5c2.8-1.1 5.6-.7 8.5 1.1v11.5c-2.9-1.8-5.7-2.2-8.5-1.1z" />
      <path d="M20.5 5.5c-2.8-1.1-5.6-.7-8.5 1.1v11.5c2.9-1.8 5.7-2.2 8.5-1.1z" />
    </>
  ),
  '/values': (
    <>
      <path d="M12 3.2 20.5 10 12 20.8 3.5 10z" />
      <path d="M3.5 10h17M8.2 4.8 12 10l3.8-5.2" />
    </>
  ),
  '/minigames': (
    <>
      <path d="M7.2 8.2h9.6c1.9 0 2.9 1.4 3.5 4.2l.6 2.8c.4 1.9-1.3 2.8-2.6 1.7L16 14.8H8l-2.3 2.1c-1.3 1.1-3 .2-2.6-1.7l.6-2.8c.6-2.8 1.6-4.2 3.5-4.2z" />
      <path d="M7.4 10.2v3.6M5.6 12h3.6M15.8 11.1h.1M17.6 12.9h.1" />
    </>
  ),
  '/theme-editor': (
    <>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6h1.1c1.4 0 2-1.4 1.1-2.4-.8-.9-.2-2.1 1-2.1h1.7a3.9 3.9 0 0 0 3.9-3.9A8.8 8.8 0 0 0 12 3.2z" />
      <circle cx="7.8" cy="11.2" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="10.4" cy="7.7" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.9" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  '/admin': (
    <path d="M12 3.2 19.5 6.4v4.8c0 4.9-3 8-7.5 9.8-4.5-1.8-7.5-4.9-7.5-9.8V6.4z" />
  ),
};

const SUBNAV_ICONS = {
  hub: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  units: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M4.2 12h5M14.8 12h5" />
    </>
  ),
  items: (
    <>
      <path d="M12 3.2 19.8 7.5v9L12 20.8 4.2 16.5v-9z" />
      <path d="M4.2 7.5 12 11.8l7.8-4.3M12 11.8v9" />
    </>
  ),
  skins: (
    <>
      <path d="m11.5 3.2 1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8z" />
      <path d="M18.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </>
  ),
  maps: (
    <>
      <path d="M3.5 6.3 9 4l6 2.3L20.5 4v13.7L15 20l-6-2.3L3.5 20z" />
      <path d="M9 4v13.7M15 6.3V20" />
    </>
  ),
  traits: (
    <path d="M14.7 5.3a4.5 4.5 0 0 0-5.8 5.8L4 16l4 4 4.9-4.9a4.5 4.5 0 0 0 5.8-5.8l-2.6 2.6-2.2-2.2z" />
  ),
  compare: (
    <>
      <rect x="3.5" y="4.5" width="7" height="15" rx="1.6" />
      <rect x="13.5" y="4.5" width="7" height="15" rx="1.6" />
      <path d="M6 9h2M16 9h2M6 13h2M16 13h2" />
    </>
  ),
  calculator: (
    <>
      <rect x="5" y="3.2" width="14" height="17.6" rx="2.2" />
      <path d="M8.2 7.2h7.6M8.5 11.4h1m2.5 0h1m2.5 0h.1M8.5 14.8h1m2.5 0h1m2.5 0h.1M8.5 18h4.5m2.5 0h.1" />
    </>
  ),
  afford: (
    <>
      <path d="M4.5 7.5A2.5 2.5 0 0 1 7 5h10.5a2 2 0 0 1 2 2v2H16a3 3 0 0 0 0 6h3.5v2a2 2 0 0 1-2 2H7a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M16 12h4.5v2H16a1 1 0 0 1 0-2z" />
    </>
  ),
  minigames: NAV_ICONS['/minigames'],
  knowledge: (
    <path d="M9 17.5h6M10 20.5h4M8.2 14.2c-1.4-1.1-2.2-2.7-2.2-4.6a6 6 0 1 1 12 0c0 1.9-.8 3.5-2.2 4.6-.7.6-1.1 1.4-1.2 2.3H9.4c-.1-.9-.5-1.7-1.2-2.3z" />
  ),
  ballonomics: (
    <>
      <path d="M4 18.5h16M5.5 14.5l4.2-4.2 3.3 3 5.5-6.3" />
      <path d="M14.5 7h4v4" />
    </>
  ),
  balling: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.3" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.3" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.3" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.3" />
    </>
  ),
  achievements: (
    <path d="M8 4.2h8v4.2c0 3.6-1.6 5.6-4 5.6S8 12 8 8.4zM8 6H5v2c0 1.9 1 3 3 3M16 6h3v2c0 1.9-1 3-3 3M12 14v4M8.2 20h7.6" />
  ),
  studio: NAV_ICONS['/theme-editor'],
  colors: (
    <>
      <circle cx="9.5" cy="10" r="4.3" />
      <circle cx="14.5" cy="10" r="4.3" />
      <circle cx="12" cy="14.4" r="4.3" />
    </>
  ),
  surfaces: (
    <>
      <path d="M12 4 3.8 8.4 12 12.8l8.2-4.4z" />
      <path d="M3.8 12.2 12 16.6l8.2-4.4M3.8 16 12 20.4 20.2 16" />
    </>
  ),
  motion: (
    <path d="M13 3.2 5.5 13.4h6l-1 7.4L18.5 10.6h-6z" />
  ),
  access: (
    <>
      <path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  rewards: (
    <>
      <circle cx="12" cy="9.2" r="5" />
      <path d="M9.2 13.7 8 20.5l4-2.2 4 2.2-1.2-6.8" />
    </>
  ),
  vault: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2.4" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 9.4V8M12 16v-1.4M9.4 12H8M16 12h-1.4" />
    </>
  ),
  dashboard: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="4.5" rx="1.4" />
      <rect x="13" y="11" width="7" height="9" rx="1.5" />
      <rect x="4" y="13.5" width="7" height="6.5" rx="1.5" />
    </>
  ),
  'edit-values': NAV_ICONS['/values'],
  'edit-wiki': (
    <>
      <path d="M14.5 5.2 18.8 9.5 8.5 19.8H4.2v-4.3z" />
      <path d="m12.8 6.9 4.3 4.3" />
    </>
  ),
  logs: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M8.5 8.5h7M8.5 12.2h7M8.5 15.8h4.5" />
    </>
  ),
  bugs: (
    <>
      <rect x="7.5" y="7" width="9" height="11" rx="4.5" />
      <path d="M9.5 7V5.2M14.5 7V5.2M4.5 10.5h3M16.5 10.5h3M4.5 15h3M16.5 15h3M7.5 11.5h9" />
    </>
  ),
  announcements: (
    <>
      <path d="M5 10.5v3a1.5 1.5 0 0 0 1.5 1.5H9l5.5 3.5v-13L9 9H6.5A1.5 1.5 0 0 0 5 10.5z" />
      <path d="M17.5 9.2a4.2 4.2 0 0 1 0 5.6" />
    </>
  ),
};

function matchesNavLink(link, pathname) {
  if (Array.isArray(link.matchPaths) && link.matchPaths.length > 0) {
    return link.matchPaths.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  }
  return link.to === '/'
    ? pathname === '/'
    : pathname === link.to || pathname.startsWith(`${link.to}/`);
}

export default function Header() {
  const { isAdmin } = useAdminStatus();
  const location = useLocation();
  const navItems = isAdmin ? [...TOP_NAV_LINKS, ADMIN_TOP_NAV] : TOP_NAV_LINKS;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMobileGroup, setOpenMobileGroup] = useState(null);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [themePopOpen, setThemePopOpen] = useState(false);
  const [activeTheme, setActiveTheme] = useState(() => (typeof window === 'undefined' ? DEFAULT_THEME : loadTheme()));
  const [uxSettings, setUxSettings] = useState(() => (typeof window === 'undefined' ? { surfaceStyle: 'obsidian', headerStyle: 'dock' } : loadUXSettings()));
  const themePopRef = useRef(null);
  const navRef = useRef(null);
  const closeTimerRef = useRef(null);
  const switchTimerRef = useRef(null);
  const openDropdownRef = useRef(null);
  const pinnedDropdownRef = useRef(null);
  const hoverOpenedRef = useRef({ key: null, at: 0 });

  useEffect(() => {
    setMobileOpen(false);
    setOpenMobileGroup(null);
    openDropdownRef.current = null;
    pinnedDropdownRef.current = null;
    if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    setOpenDropdown(null);
    setThemePopOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onTheme = (e) => {
      if (e.detail) setActiveTheme(e.detail);
      else setActiveTheme(loadTheme());
    };
    const onUx = (e) => {
      if (e.detail) setUxSettings(e.detail);
      else setUxSettings(loadUXSettings());
    };
    window.addEventListener('apex-theme-updated', onTheme);
    window.addEventListener('apex-ux-updated', onUx);
    return () => {
      window.removeEventListener('apex-theme-updated', onTheme);
      window.removeEventListener('apex-ux-updated', onUx);
    };
  }, []);

  useEffect(() => {
    if (!themePopOpen && !openDropdown) return undefined;
    function onDocClick(event) {
      if (themePopOpen && themePopRef.current && !themePopRef.current.contains(event.target)) {
        setThemePopOpen(false);
      }
      if (openDropdownRef.current && navRef.current && !navRef.current.contains(event.target)) {
        openDropdownRef.current = null;
        pinnedDropdownRef.current = null;
        setOpenDropdown(null);
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setThemePopOpen(false);
        openDropdownRef.current = null;
        pinnedDropdownRef.current = null;
        setOpenDropdown(null);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [themePopOpen, openDropdown]);

  function openMenu(key) {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    // If another menu is currently open (especially pinned by click, or user is moving
    // diagonally down to the wide 2-col dropdown), require brief hover intent before switching.
    if (openDropdownRef.current && openDropdownRef.current !== key) {
      const intentDelay = pinnedDropdownRef.current === openDropdownRef.current ? 160 : 105;
      switchTimerRef.current = setTimeout(() => {
        pinnedDropdownRef.current = null;
        hoverOpenedRef.current = { key, at: Date.now() };
        openDropdownRef.current = key;
        setOpenDropdown(key);
        setThemePopOpen(false);
      }, intentDelay);
      return;
    }
    if (openDropdownRef.current !== key) {
      hoverOpenedRef.current = { key, at: Date.now() };
      openDropdownRef.current = key;
    }
    setOpenDropdown(key);
    setThemePopOpen(false);
  }

  function scheduleCloseMenu(key) {
    if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    if (pinnedDropdownRef.current === key) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      if (pinnedDropdownRef.current === key) return;
      if (openDropdownRef.current === key) {
        openDropdownRef.current = null;
        setOpenDropdown(null);
      }
    }, 220);
  }

  function closeMenus() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    openDropdownRef.current = null;
    pinnedDropdownRef.current = null;
    setOpenDropdown(null);
  }

  function updateQuickUX(key, value) {
    const current = loadUXSettings();
    const next = { ...current, [key]: value };
    if (key === 'motionOverride' && value === 'on') {
      next.reducedMotion = false;
      next.smoothScroll = true;
      if (!Number(next.animSpeed)) next.animSpeed = 1;
    }
    applyUXSettings(next);
    saveUXSettings(next);
  }

  const isHome = location.pathname === '/';

  return (
    <header className={`site-header${isHome ? ' site-header-home' : ''}`}>
      <div className="header-inner">
        <div className="brand">
          <NavLink to="/" className="brand-link">
            <img src={apexLogo} alt="" className="brand-logo" width={34} height={34} />
            <span className="brand-lockup">
              <span className="brand-text">APEX</span>
              <span className="brand-sep" aria-hidden="true" />
              <span className="brand-text-dim">
                <span className="brand-dot" aria-hidden="true" />
                WIKI · VALUES
              </span>
            </span>
          </NavLink>
        </div>

        <LayoutGroup id="header-nav-group">
          <nav className="main-nav" ref={navRef} aria-label="Main navigation">
            {navItems.map((link) => {
              const matches = matchesNavLink(link, location.pathname);
              const hasMenu = Array.isArray(link.children) && link.children.length > 0;
              const isOpen = openDropdown === link.to;

              return (
                <div
                  key={link.to}
                  className={`nav-group${isOpen ? ' is-open' : ''}`}
                  onMouseEnter={() => {
                    prefetchRoute(link.to);
                    if (hasMenu) openMenu(link.to);
                  }}
                  onMouseLeave={() => {
                    if (hasMenu) scheduleCloseMenu(link.to);
                  }}
                >
                  <div className="nav-item-wrap">
                    <Link
                      to={link.to}
                      aria-current={matches ? 'page' : undefined}
                      className={matches ? 'nav-item active' : 'nav-item'}
                      data-tutorial-target={
                        link.to === '/wiki' ? 'nav-wiki'
                          : link.to === '/values' ? 'nav-values'
                            : link.to === '/minigames' ? 'nav-minigames'
                              : link.to === '/achievements' ? 'nav-achievements'
                                : undefined
                      }
                      onFocus={() => prefetchRoute(link.to)}
                      onClick={() => closeMenus()}
                    >
                      {matches && (
                        <motion.span
                          layoutId="header-nav-pill"
                          className="nav-active-pill"
                          aria-hidden="true"
                          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                        />
                      )}
                      <span className="nav-item-content">
                        <svg className="nav-item-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          {NAV_ICONS[link.to]}
                        </svg>
                        <span className="nav-item-label">{link.label}</span>
                      </span>
                    </Link>
                    {hasMenu && (
                      <button
                        type="button"
                        className={`nav-item-toggle${matches ? ' active' : ''}`}
                        aria-expanded={isOpen}
                        aria-haspopup="menu"
                        aria-label={`${isOpen ? 'Close' : 'Open'} ${link.label} menu`}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
                          setThemePopOpen(false);
                          if (
                            openDropdownRef.current === link.to
                            && hoverOpenedRef.current.key === link.to
                            && Date.now() - hoverOpenedRef.current.at < 500
                          ) {
                            pinnedDropdownRef.current = link.to;
                            return;
                          }
                          hoverOpenedRef.current = { key: null, at: 0 };
                          const next = openDropdownRef.current === link.to ? null : link.to;
                          openDropdownRef.current = next;
                          pinnedDropdownRef.current = next;
                          setOpenDropdown(next);
                        }}
                      >
                        <svg className="nav-item-chev" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </button>
                    )}
                  </div>

                  {hasMenu && (
                    <div className="nav-dropdown">
                      <AnimatePresence>
                        {isOpen && (
                          <motion.div
                            key={link.to}
                            className="nav-dropdown-motion"
                            role="menu"
                            aria-label={`${link.label} subsections`}
                            initial={{ opacity: 0, y: -3 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -2 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                          >
                            <div className={`nav-dropdown-panel${link.children.length > 6 ? ' is-grid' : ''}`}>
                              {link.children.map((sub) => {
                                const subActive = (location.pathname + location.search) === sub.to
                                  || (sub.to.indexOf('?') === -1 && location.pathname === sub.to && !location.search);
                                const subIcon = SUBNAV_ICONS[sub.icon] || NAV_ICONS[link.to];
                                return (
                                  <Link
                                    key={sub.to}
                                    to={sub.to}
                                    role="menuitem"
                                    className={subActive ? 'nav-dropdown-link active' : 'nav-dropdown-link'}
                                    onMouseEnter={() => prefetchRoute(sub.to.split('?')[0])}
                                    onClick={() => closeMenus()}
                                  >
                                    <span className="nav-dropdown-icon" aria-hidden="true">
                                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                        {subIcon}
                                      </svg>
                                    </span>
                                    <span className="nav-dropdown-copy">
                                      <span className="nav-dropdown-title">{sub.label}</span>
                                      {sub.desc && <span className="nav-dropdown-desc">{sub.desc}</span>}
                                    </span>
                                  </Link>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </LayoutGroup>

        <div className="header-utilities">
          <OfflineValuesControl />
          <div className="header-theme-wrap" ref={themePopRef}>
            <button
              type="button"
              className={`header-action-btn header-theme-btn${themePopOpen ? ' is-open' : ''}`}
              data-tutorial-target="theme-switcher"
              onClick={() => {
                closeMenus();
                setThemePopOpen((v) => !v);
              }}
              aria-expanded={themePopOpen}
              aria-haspopup="dialog"
              aria-label="Quick theme switcher"
              title="Quick theme & surface switcher"
            >
              <span className="header-theme-orb" style={{ background: activeTheme?.colors?.accent || 'var(--accent)' }} aria-hidden="true" />
              <span className="header-theme-name">{activeTheme?.name?.replace(/[^\w\s()+-]/g, '').trim() || 'Theme'}</span>
              <svg className="header-theme-chev" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <AnimatePresence>
              {themePopOpen && (
                <motion.div
                  className="header-theme-pop"
                  role="dialog"
                  aria-label="Quick theme switcher"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="htp-head">
                    <div>
                      <span className="htp-kicker">ACTIVE APPEARANCE</span>
                      <strong className="htp-title">{activeTheme?.name || 'Custom Theme'}</strong>
                    </div>
                    <span className="htp-hex">{activeTheme?.colors?.accent || '#ffffff'}</span>
                  </div>

                  <div className="htp-group">
                    <span className="htp-label">Surface Material</span>
                    <div className="htp-seg">
                      {SURFACE_STYLES.map((surface) => (
                        <button
                          key={surface.value}
                          type="button"
                          className={(uxSettings.surfaceStyle || 'obsidian') === surface.value ? 'htp-pill active' : 'htp-pill'}
                          onClick={() => updateQuickUX('surfaceStyle', surface.value)}
                        >
                          {surface.label.split(' ')[1] || surface.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="htp-group">
                    <span className="htp-label">Top Bar Style</span>
                    <div className="htp-seg">
                      {HEADER_STYLES.map((style) => (
                        <button
                          key={style.value}
                          type="button"
                          className={(uxSettings.headerStyle || 'dock') === style.value ? 'htp-pill active' : 'htp-pill'}
                          onClick={() => updateQuickUX('headerStyle', style.value)}
                        >
                          {style.label.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="htp-toggles">
                    <button
                      type="button"
                      className={uxSettings.highContrast ? 'htp-pill active' : 'htp-pill'}
                      onClick={() => updateQuickUX('highContrast', !uxSettings.highContrast)}
                    >
                      High Contrast: {uxSettings.highContrast ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      className={uxSettings.motionOverride === 'off' ? 'htp-pill active' : 'htp-pill'}
                      onClick={() => updateQuickUX('motionOverride', uxSettings.motionOverride === 'off' ? 'auto' : 'off')}
                    >
                      Motion: {uxSettings.motionOverride === 'off' ? 'Reduced' : 'Smooth'}
                    </button>
                  </div>

                  <Link to="/theme-editor" className="htp-studio-link" onClick={() => setThemePopOpen(false)}>
                    <span>Open Full Theme Studio</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            className={`header-menu-btn${mobileOpen ? ' is-open' : ''}`}
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            <span aria-hidden="true">{mobileOpen ? '✕' : '☰'}</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            className="header-mobile-drawer"
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
          >
            {navItems.map((link) => {
              const eff = matchesNavLink(link, location.pathname);
              const hasSubs = Array.isArray(link.children) && link.children.length > 0;
              const groupExpanded = openMobileGroup === link.to;
              return (
                <div key={link.to} className="header-mobile-group">
                  <div className="header-mobile-row">
                    <Link
                      to={link.to}
                      className={eff ? 'header-mobile-link active' : 'header-mobile-link'}
                      onClick={() => setMobileOpen(false)}
                    >
                      <svg className="nav-item-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        {NAV_ICONS[link.to]}
                      </svg>
                      <span>{link.label}</span>
                    </Link>
                    {hasSubs && (
                      <button
                        type="button"
                        className={`header-mobile-expand${groupExpanded ? ' is-open' : ''}`}
                        aria-expanded={groupExpanded}
                        aria-label={`Toggle ${link.label} subsections`}
                        onClick={() => setOpenMobileGroup(groupExpanded ? null : link.to)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </button>
                    )}
                  </div>
                  {hasSubs && groupExpanded && (
                    <div className="header-mobile-subs">
                      {link.children.map((sub) => {
                        const subIcon = SUBNAV_ICONS[sub.icon] || NAV_ICONS[link.to];
                        return (
                          <Link
                            key={sub.to}
                            to={sub.to}
                            className="header-mobile-sublink"
                            onClick={() => setMobileOpen(false)}
                          >
                            <svg className="header-mobile-subicon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                              {subIcon}
                            </svg>
                            <span>{sub.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="header-mobile-foot">
              <Link to="/" className="header-mobile-foot-link" onClick={() => setMobileOpen(false)}>Home</Link>
              <Link to="/bug-report" className="header-mobile-foot-link bug" onClick={() => setMobileOpen(false)}>Report a Bug</Link>
              <Link to="/credits" className="header-mobile-foot-link" onClick={() => setMobileOpen(false)}>Credits</Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
