/**
 * UX & Deep Architectural Customization Settings
 * Controls header layout style, background patterns, surface material,
 * UI density, border treatment, heading voice, 3D metallic finish,
 * cursor glow size/color/intensity, animation speed, colorblind modes,
 * and accessibility.
 */

const UX_STORAGE_KEY = 'apex-ux-settings-v1';

export const UX_DEFAULTS = {
  headerStyle: 'dock',       // dock | sleek | minimal | compact
  stickyHeader: true,        // true | false
  bgPattern: 'none',         // none | grid | dots | lines | crosshair | hex | circuit | noise
  bgPatternColor: '#ffffff',
  bgPatternOpacity: 1,       // 0.25 to 2.4 multiplier
  bgPatternScale: 1,         // 0.6 to 2.0 scale multiplier
  surfaceStyle: 'obsidian',  // obsidian | chrome | glass | wireframe
  cardRadius: 'sculpted',    // sharp | balanced | sculpted
  uiDensity: 'comfortable',  // compact | comfortable | spacious
  borderStyle: 'hairline',   // hairline | crisp | glow | minimal
  headingStyle: 'editorial', // editorial | tight | wide | uppercase
  fontStyle: 'sans',         // Montserrat across all interfaces
  metalFinish: 'chrome',     // chrome | titanium | mercury | prismatic
  glassOpacity: 0.75,        // surface opacity, 0.25–0.95
  glassBlur: 12,             // desktop backdrop blur in pixels
  heroTint: 0.16,            // selected accent influence on hero
  artTint: 0.96,             // theme-cutout tint opacity, 0–1
  artBrightness: 1,          // theme-cutout brightness, 0.5–1.5
  smoothScroll: true,
  scrollEase: 1.4,           // PC-only Lenis glide: 0.6 (crisp) to 1.5 (long/soft)
  scrollScene: true,
  cursorGlow: 0.24,          // 0 to 0.85
  cursorGlowSize: 280,       // 140 to 460 px
  cursorGlowColor: '',       // '' = match accent, or custom #hex
  animSpeed: 1,              // 0 = animations off; otherwise a speed multiplier (0.25–1.5)
  colorblind: 'none',        // none | protanopia | deuteranopia | tritanopia
  highContrast: false,
  accentLinks: false,        // subtle accent underline on interactive copy links
  fontSize: 'normal',        // small | normal | large | xlarge
  reducedMotion: false,
  motionOverride: 'auto',    // auto | on | off
};

export function systemReducedMotion() {
  try { return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches); }
  catch { return false; }
}

export function loadUXSettings() {
  try {
    const raw = localStorage.getItem(UX_STORAGE_KEY);
    if (raw) {
      const parsed = { ...UX_DEFAULTS, ...JSON.parse(raw) };
      parsed.animSpeed = normalizeAnimSpeed(parsed.animSpeed);
      parsed.fontStyle = 'sans'; // Montserrat lock
      return parsed;
    }
  } catch { /* ignore */ }
  return { ...UX_DEFAULTS };
}

export function saveUXSettings(settings) {
  try {
    localStorage.setItem(UX_STORAGE_KEY, JSON.stringify({ ...UX_DEFAULTS, ...settings }));
  } catch { /* ignore */ }
}

export function applyUXSettings(settings) {
  const root = document.documentElement;
  const s = { ...UX_DEFAULTS, ...settings };
  const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;

  const override = s.motionOverride === 'on' || s.motionOverride === 'off' ? s.motionOverride : 'auto';
  const osReduced = systemReducedMotion();
  const motionOn = override === 'on'
    || (override === 'auto' && !osReduced && s.reducedMotion !== true && Number(s.animSpeed) > 0);
  root.dataset.motion = motionOn ? 'on' : 'off';
  root.dataset.motionOverride = override;

  // Header layout & positioning
  root.dataset.headerStyle = HEADER_STYLES.some((item) => item.value === s.headerStyle) ? s.headerStyle : 'dock';
  root.dataset.stickyHeader = String(s.stickyHeader !== false);

  // Background pattern + fine tuning
  root.dataset.bgPattern = BG_PATTERNS.some((item) => item.value === s.bgPattern) ? s.bgPattern : 'none';
  const rawPatColor = /^#[0-9a-fA-F]{6}$/.test(String(s.bgPatternColor || '')) ? s.bgPatternColor : '';
  if (rawPatColor && rawPatColor.toLowerCase() !== '#ffffff') {
    root.style.setProperty('--bg-pattern-color', rawPatColor);
  } else {
    root.style.removeProperty('--bg-pattern-color');
  }
  root.style.setProperty('--bg-pattern-alpha', String(clamp(s.bgPatternOpacity, 0.25, 2.4, 1)));
  root.style.setProperty('--bg-pattern-scale', String(clamp(s.bgPatternScale, 0.6, 2.0, 1)));

  // Surface, radius, density, border & heading feel
  root.dataset.surfaceStyle = s.surfaceStyle || 'obsidian';
  root.dataset.cardRadius = s.cardRadius || 'sculpted';
  root.dataset.uiDensity = UI_DENSITIES.some((item) => item.value === s.uiDensity) ? s.uiDensity : 'comfortable';
  root.dataset.borderStyle = BORDER_STYLES.some((item) => item.value === s.borderStyle) ? s.borderStyle : 'hairline';
  root.dataset.headingStyle = HEADING_STYLES.some((item) => item.value === s.headingStyle) ? s.headingStyle : 'editorial';
  root.dataset.fontStyle = 'sans';
  root.dataset.metalFinish = s.metalFinish || 'chrome';

  const glassOpacity = clamp(s.glassOpacity, 0.25, 0.95, 0.75);
  const glassBlur = clamp(s.glassBlur, 0, 24, 12);
  root.style.setProperty('--glass-fill', `${Math.round(glassOpacity * 100)}%`);
  root.style.setProperty('--glass-blur', `${glassBlur}px`);
  root.dataset.glassZero = glassBlur <= 0 ? 'true' : 'false';

  const unifiedTint = clamp(s.artTint, 0, 1, 0.96);
  root.style.setProperty('--cutout-tint-strength', String(unifiedTint));
  root.style.setProperty('--hero-tint', `${Math.round(unifiedTint * 36)}%`);
  root.style.setProperty('--cutout-brightness', String(clamp(s.artBrightness, 0.5, 1.5, 1)));
  root.dataset.scrollScene = String(s.scrollScene !== false);
  root.dataset.smoothScroll = String(s.smoothScroll !== false);

  const glowOpacity = clamp(s.cursorGlow, 0, 0.85, 0.24);
  const glowSize = Math.round(clamp(s.cursorGlowSize, 140, 460, 280));
  root.style.setProperty('--cursor-glow-opacity', String(glowOpacity));
  root.style.setProperty('--cursor-glow-size', `${glowSize}px`);
  if (/^#[0-9a-fA-F]{6}$/.test(String(s.cursorGlowColor || ''))) {
    root.style.setProperty('--cursor-glow-color', s.cursorGlowColor);
  } else {
    root.style.removeProperty('--cursor-glow-color');
  }

  const speedNum = Number(s.animSpeed);
  root.dataset.animSpeed = motionOn
    ? (speedNum < 0.75 ? 'slow' : speedNum <= 1.25 ? 'normal' : 'fast')
    : 'none';
  root.style.setProperty('--theme-speed', String(speedNum <= 0 ? 1 : Math.max(0.25, speedNum)));
  root.style.setProperty('--anim-speed', String(speedNum <= 0 ? 0 : 1 / Math.max(speedNum, 0.0001)));
  root.dataset.colorblind = s.colorblind || 'none';
  root.dataset.highContrast = String(Boolean(s.highContrast));
  root.dataset.accentLinks = String(Boolean(s.accentLinks));
  root.dataset.fontSize = s.fontSize || 'normal';

  if (s.reducedMotion && !motionOn) root.dataset.reducedMotion = 'true';
  else delete root.dataset.reducedMotion;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('apex-ux-updated', { detail: s }));
  }
}

export const HEADER_STYLES = [
  { value: 'dock', label: 'Floating Dock', hint: 'Elevated capsule command bar' },
  { value: 'sleek', label: 'Sleek Glass', hint: 'Full-width frosted bar' },
  { value: 'minimal', label: 'Minimal Edge', hint: 'Razor-thin hairline header' },
  { value: 'compact', label: 'Compact Rail', hint: 'Slim height for max canvas' },
];

export const BG_PATTERNS = [
  { value: 'none', label: 'None' },
  { value: 'grid', label: 'Grid' },
  { value: 'dots', label: 'Dots' },
  { value: 'lines', label: 'Diagonal' },
  { value: 'crosshair', label: 'Crosshair' },
  { value: 'hex', label: 'Isometric' },
  { value: 'circuit', label: 'Matrix' },
  { value: 'noise', label: 'Film Grain' },
];

export const SURFACE_STYLES = [
  { value: 'obsidian', label: 'Obsidian Matte' },
  { value: 'chrome', label: 'Brushed Chrome' },
  { value: 'glass', label: 'Liquid Glass' },
  { value: 'wireframe', label: 'Neon Wireframe' },
];

export const CARD_RADII = [
  { value: 'sharp', label: 'Sharp (6px)', px: 6 },
  { value: 'balanced', label: 'Balanced (14px)', px: 14 },
  { value: 'sculpted', label: 'Sculpted (22px)', px: 22 },
  { value: 'pill', label: 'Soft Pill (26px)', px: 26 },
];

export const UI_DENSITIES = [
  { value: 'compact', label: 'Compact' },
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'spacious', label: 'Spacious' },
];

export const BORDER_STYLES = [
  { value: 'hairline', label: 'Subtle Hairline' },
  { value: 'crisp', label: 'Crisp Outline' },
  { value: 'glow', label: 'Accent Glow' },
  { value: 'minimal', label: 'Borderless' },
];

export const HEADING_STYLES = [
  { value: 'editorial', label: 'Editorial' },
  { value: 'tight', label: 'Tight Display' },
  { value: 'wide', label: 'Wide Tracking' },
  { value: 'uppercase', label: 'All Caps' },
];

export const FONT_STYLES = [{ value: 'sans', label: 'Montserrat' }];

export const METAL_FINISHES = [
  { value: 'chrome', label: 'Liquid Chrome' },
  { value: 'titanium', label: 'Brushed Titanium' },
  { value: 'mercury', label: 'Dark Mercury' },
  { value: 'prismatic', label: 'Prismatic Alloy' },
];

export const ANIM_SPEED_LABELS = { fast: 1.5, normal: 1, slow: 0.5, none: 0 };

export function normalizeAnimSpeed(raw) {
  if (raw === null || raw === undefined) return 1;
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.min(1.5, Math.max(0, raw));
  const mapped = ANIM_SPEED_LABELS[String(raw)];
  return mapped !== undefined ? mapped : 1;
}

export const COLORBLIND_MODES = [
  { value: 'none', label: 'Off' },
  { value: 'protanopia', label: 'Protanopia (Red-blind)' },
  { value: 'deuteranopia', label: 'Deuteranopia (Green-blind)' },
  { value: 'tritanopia', label: 'Tritanopia (Blue-blind)' },
];

export const FONT_SIZES = [
  { value: 'small', label: 'Small' },
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' },
  { value: 'xlarge', label: 'Extra Large' },
];
