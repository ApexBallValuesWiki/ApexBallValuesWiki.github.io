export const THEME_STORAGE_KEY = 'apex-site-theme-v1';
export const THEME_VAULT_KEY = 'apex-theme-vault-v1';

export const DEFAULT_THEME = {
  id: 'apex-classic',
  name: 'Apex Classic',
  category: 'minimal',
  colors: {
    bg: '#000000',
    bgElevated: '#08080b',
    bgCard: '#050507',
    bgCardHover: '#0c0c10',
    border: '#191920',
    borderStrong: '#ffffff',
    text: '#ffffff',
    textDim: '#b8b8c2',
    textFaint: '#72727e',
    accent: '#ffffff',
    accentInverse: '#000000',
    success: '#34d399',
    danger: '#f87171',
    youColor: '#38bdf8',
    themColor: '#fb7185',
  },
  effects: {
    glow: 0.22,
    scanlines: 0.06,
    grid: 0.07,
    vfx: 0.9,
    speed: 1,
    metallic: 0.85,
  },
  custom: {
    radius: 14,
    titleGlow: 0.5,
    shadowDepth: 'subtle',
    borderIntensity: 0.55,
    bgGradient: 'aurora',
    vignette: 0.65,
  },
  rewards: {
    mode: 'none',
    color: '#7cff45',
    density: 0.5,
    intensity: 0.5,
    pixelFont: true,
  },
};

export const SHADOW_DEPTHS = [
  { value: 'flat', label: 'Flat' },
  { value: 'subtle', label: 'Subtle' },
  { value: 'deep', label: 'Deep 3D' },
  { value: 'neon', label: 'Neon Bloom' },
];

export const BG_GRADIENTS = [
  { value: 'none', label: 'Pure Void' },
  { value: 'aurora', label: 'Top Aurora' },
  { value: 'spotlight', label: 'Center Halo' },
  { value: 'cyber', label: 'Dual Split' },
  { value: 'horizon', label: 'Horizon Beam' },
];

// Curated, non-redundant preset catalog: each preset has a distinct hue,
// contrast profile, and surface identity (no duplicate shade variations).
export const THEME_PRESETS = [
  DEFAULT_THEME,
  {
    id: 'cyber-cyan',
    name: 'Cyber Cyan',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#00080c',
      bgElevated: '#021218',
      bgCard: '#010d12',
      bgCardHover: '#031d26',
      border: '#0d3b4c',
      borderStrong: '#00e5ff',
      accent: '#00e5ff',
      accentInverse: '#00181f',
      textDim: '#a6f2ff',
      textFaint: '#5a99a8',
      youColor: '#00e5ff',
      themColor: '#ff5d9e',
    },
    effects: { glow: 0.42, scanlines: 0.14, grid: 0.12, vfx: 1.1, speed: 1, metallic: 0.9 },
  },
  {
    id: 'omega-violet',
    name: 'Omega Violet',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#05010c',
      bgElevated: '#0a0317',
      bgCard: '#080212',
      bgCardHover: '#120624',
      border: '#2d1452',
      borderStrong: '#b679ff',
      accent: '#a855f7',
      accentInverse: '#11001f',
      textDim: '#d8c4ff',
      textFaint: '#8a70aa',
      youColor: '#9366ff',
      themColor: '#ff4d94',
    },
    effects: { glow: 0.46, scanlines: 0.16, grid: 0.12, vfx: 1.15, speed: 0.95, metallic: 0.88 },
  },
  {
    id: 'crimson-eclipse',
    name: 'Crimson Eclipse',
    category: 'dark',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#090002',
      bgElevated: '#120205',
      bgCard: '#0d0103',
      bgCardHover: '#1d0409',
      border: '#450d17',
      borderStrong: '#ff4d66',
      accent: '#ff2e4c',
      accentInverse: '#1c0005',
      textDim: '#ffc2cb',
      textFaint: '#a66872',
      youColor: '#ff854d',
      themColor: '#ff2e4c',
    },
    effects: { glow: 0.45, scanlines: 0.14, grid: 0.1, vfx: 1.15, speed: 1, metallic: 0.92 },
  },
  {
    id: 'venom-matrix',
    name: 'Venom Matrix',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#000803',
      bgElevated: '#021208',
      bgCard: '#010d05',
      bgCardHover: '#041f0e',
      border: '#0c3f1e',
      borderStrong: '#4dff91',
      accent: '#2eff7a',
      accentInverse: '#001708',
      textDim: '#b8ffd2',
      textFaint: '#5ea378',
      success: '#2eff7a',
      youColor: '#2eff7a',
      themColor: '#ff5d6c',
    },
    effects: { glow: 0.4, scanlines: 0.18, grid: 0.14, vfx: 1.1, speed: 1, metallic: 0.85 },
  },
  {
    id: 'sovereign-gold',
    name: 'Sovereign Gold',
    category: 'dark',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#090600',
      bgElevated: '#120c02',
      bgCard: '#0e0901',
      bgCardHover: '#1c1304',
      border: '#4d350f',
      borderStrong: '#ffd25c',
      accent: '#ffc94d',
      accentInverse: '#1c1200',
      textDim: '#ffe4a3',
      textFaint: '#a88a48',
      youColor: '#ffd25c',
      themColor: '#ff6b6b',
    },
    effects: { glow: 0.42, scanlines: 0.12, grid: 0.1, vfx: 1.05, speed: 1, metallic: 0.95 },
  },
  {
    id: 'sakura-neon',
    name: 'Sakura Neon',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#090006',
      bgElevated: '#13010d',
      bgCard: '#0e0009',
      bgCardHover: '#200215',
      border: '#420b2d',
      borderStrong: '#ff70b8',
      accent: '#ff4da6',
      accentInverse: '#1a000f',
      textDim: '#ffc4e1',
      textFaint: '#a86888',
      youColor: '#ff66b2',
      themColor: '#55bfff',
    },
    effects: { glow: 0.4, scanlines: 0.14, grid: 0.1, vfx: 1.1, speed: 1, metallic: 0.88 },
  },
  {
    id: 'daylight',
    name: 'Daylight Studio ☀️',
    category: 'light',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#f2f5fa',
      bgElevated: '#ffffff',
      bgCard: '#ffffff',
      bgCardHover: '#eef2f9',
      border: '#d5dcea',
      borderStrong: '#aab6cc',
      accent: '#2563eb',
      accentInverse: '#ffffff',
      text: '#101522',
      textDim: '#3c465c',
      textFaint: '#6d7891',
    },
    effects: { glow: 0.12, scanlines: 0, grid: 0.05, vfx: 0.6, speed: 1, metallic: 0.75 },
  },
  {
    id: 'neon-lime',
    name: 'Neon Lime ⚡',
    category: 'neon',
    colors: { ...DEFAULT_THEME.colors, accent: '#a3e635', accentInverse: '#0a1400', textDim: '#d9f99d', textFaint: '#84a832', border: '#1f2a12', borderStrong: '#a3e635', success: '#a3e635' },
    effects: { glow: 0.4, scanlines: 0.1, grid: 0.1, vfx: 1.1, speed: 1.02, metallic: 0.86 },
  },
  {
    id: 'deep-ocean',
    name: 'Deep Ocean 🌊',
    category: 'dark',
    colors: { ...DEFAULT_THEME.colors, bg: '#020617', bgElevated: '#07132b', bgCard: '#04101f', bgCardHover: '#0a1c36', border: '#10305c', borderStrong: '#38bdf8', accent: '#38bdf8', accentInverse: '#001020', textDim: '#bae6fd', textFaint: '#5f87ad', youColor: '#22d3ee' },
    effects: { glow: 0.34, scanlines: 0.06, grid: 0.09, vfx: 0.95, speed: 0.98, metallic: 0.84 },
  },
  {
    id: 'sunset-coral',
    name: 'Sunset Coral 🌅',
    category: 'dark',
    colors: { ...DEFAULT_THEME.colors, bg: '#12060a', bgElevated: '#1b0a10', bgCard: '#16070c', bgCardHover: '#241017', border: '#3d1622', borderStrong: '#fb7185', accent: '#fb7185', accentInverse: '#1a0509', textDim: '#fecdd3', textFaint: '#9f6b74', themColor: '#fdba74' },
    effects: { glow: 0.38, scanlines: 0.08, grid: 0.08, vfx: 1.05, speed: 1, metallic: 0.82 },
  },
  {
    id: 'arcade-violet',
    name: 'Arcade Violet 🕹️',
    category: 'neon',
    colors: { ...DEFAULT_THEME.colors, bg: '#0a0416', bgElevated: '#120826', bgCard: '#0e0620', bgCardHover: '#190d33', border: '#2c1658', borderStrong: '#a78bfa', accent: '#a78bfa', accentInverse: '#0c0420', textDim: '#ddd6fe', textFaint: '#8b7fd4' },
    effects: { glow: 0.44, scanlines: 0.12, grid: 0.1, vfx: 1.12, speed: 1, metallic: 0.9 },
  },
  {
    id: 'ember-gold',
    name: 'Ember Gold 🔥',
    category: 'dark',
    colors: { ...DEFAULT_THEME.colors, bg: '#0d0a03', bgElevated: '#171106', bgCard: '#120d05', bgCardHover: '#1f170a', border: '#3d2e10', borderStrong: '#fbbf24', accent: '#fbbf24', accentInverse: '#140d00', textDim: '#fde68a', textFaint: '#a58640' },
    effects: { glow: 0.4, scanlines: 0.08, grid: 0.09, vfx: 1.08, speed: 1, metallic: 0.95 },
  },
  {
    id: 'ghost-mono',
    name: 'Ghost Mono 👻',
    category: 'minimal',
    colors: { ...DEFAULT_THEME.colors, bg: '#050505', bgElevated: '#0d0d0d', bgCard: '#0a0a0a', bgCardHover: '#141414', border: '#242424', borderStrong: '#e5e5e5', accent: '#e5e5e5', accentInverse: '#050505', textDim: '#a3a3a3', textFaint: '#6b6b6b' },
    effects: { glow: 0.2, scanlines: 0.04, grid: 0.06, vfx: 0.85, speed: 1, metallic: 0.8 },
  },
  {
    id: 'midnight-synth',
    name: 'Midnight Synthwave 🌆',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#060314',
      bgElevated: '#11082d',
      bgCard: '#0c0521',
      bgCardHover: '#190b3d',
      border: '#351b6b',
      borderStrong: '#f43f5e',
      accent: '#ec4899',
      accentInverse: '#140010',
      textDim: '#f5d0fe',
      textFaint: '#9d74c7',
      youColor: '#22d3ee',
      themColor: '#fb7185',
    },
    effects: { glow: 0.48, scanlines: 0.14, grid: 0.14, vfx: 1.2, speed: 1, metallic: 0.9 },
  },
  {
    id: 'arctic-frost',
    name: 'Arctic Frost ❄️',
    category: 'minimal',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#070b10',
      bgElevated: '#0e1621',
      bgCard: '#0a1019',
      bgCardHover: '#131d2b',
      border: '#1d2d42',
      borderStrong: '#bae6fd',
      accent: '#7dd3fc',
      accentInverse: '#04121d',
      text: '#f0f9ff',
      textDim: '#bae6fd',
      textFaint: '#6b8ba8',
      youColor: '#38bdf8',
      themColor: '#fda4af',
    },
    effects: { glow: 0.28, scanlines: 0.02, grid: 0.06, vfx: 0.85, speed: 0.95, metallic: 0.88 },
  },
  {
    id: 'toxic-hazard',
    name: 'Toxic Hazard ☣️',
    category: 'neon',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#060800',
      bgElevated: '#101502',
      bgCard: '#0a0e01',
      bgCardHover: '#171f03',
      border: '#324208',
      borderStrong: '#d9f99d',
      accent: '#bef264',
      accentInverse: '#0c1200',
      textDim: '#ecfccb',
      textFaint: '#889e4b',
      success: '#bef264',
      danger: '#fb923c',
      youColor: '#a3e635',
      themColor: '#fb923c',
    },
    effects: { glow: 0.44, scanlines: 0.14, grid: 0.12, vfx: 1.15, speed: 1.05, metallic: 0.86 },
  },
  {
    id: 'obsidian-rose',
    name: 'Obsidian Rose 🌹',
    category: 'dark',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#090608',
      bgElevated: '#150e12',
      bgCard: '#100a0d',
      bgCardHover: '#1d1319',
      border: '#38222e',
      borderStrong: '#fda4af',
      accent: '#f4a2b8',
      accentInverse: '#18090f',
      text: '#fff1f5',
      textDim: '#f5cfd8',
      textFaint: '#9f7885',
      youColor: '#f4a2b8',
      themColor: '#93c5fd',
    },
    effects: { glow: 0.3, scanlines: 0.04, grid: 0.05, vfx: 0.9, speed: 0.92, metallic: 0.88 },
  },
  {
    id: 'emerald-terminal',
    name: 'Emerald Terminal 💻',
    category: 'minimal',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#020905',
      bgElevated: '#05150c',
      bgCard: '#031008',
      bgCardHover: '#081d11',
      border: '#103b22',
      borderStrong: '#34d399',
      accent: '#10b981',
      accentInverse: '#00150d',
      text: '#ecfdf5',
      textDim: '#a7f3d0',
      textFaint: '#4c9476',
      youColor: '#34d399',
      themColor: '#f59e0b',
    },
    effects: { glow: 0.28, scanlines: 0.22, grid: 0.15, vfx: 1.0, speed: 1, metallic: 0.78 },
  },
  {
    id: 'paper-editorial',
    name: 'Paper Editorial 📄',
    category: 'light',
    colors: {
      ...DEFAULT_THEME.colors,
      bg: '#f7f4ec',
      bgElevated: '#fffdf8',
      bgCard: '#fffcf5',
      bgCardHover: '#efeade',
      border: '#ddd5c5',
      borderStrong: '#1c1917',
      accent: '#dc2626',
      accentInverse: '#fffdf8',
      text: '#1c1917',
      textDim: '#44403c',
      textFaint: '#78716c',
      success: '#15803d',
      danger: '#dc2626',
      youColor: '#0284c7',
      themColor: '#dc2626',
    },
    effects: { glow: 0.08, scanlines: 0, grid: 0.04, vfx: 0.55, speed: 1, metallic: 0.65 },
  },
];

function sanitizeHexColor(value, fallback) {
  const cleaned = String(value || '').trim().replace(/,+$/g, '');
  return /^#[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned : fallback;
}

const REWARD_MODE_IDS = ['none', 'knowledge', 'ballonomics', 'retro', 'premium', 'completionist', 'admin'];
const SHADOW_IDS = ['flat', 'subtle', 'deep', 'neon'];
const GRADIENT_IDS = ['none', 'aurora', 'spotlight', 'cyber', 'horizon'];

function sanitizeRewards(rewards) {
  const r = { ...DEFAULT_THEME.rewards, ...(rewards || {}) };
  r.mode = REWARD_MODE_IDS.includes(r.mode) ? r.mode : 'none';
  r.color = sanitizeHexColor(r.color, DEFAULT_THEME.rewards.color);
  const clamp01 = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5;
  };
  r.density = clamp01(r.density);
  r.intensity = clamp01(r.intensity);
  r.pixelFont = Boolean(r.pixelFont);
  r.glyph = typeof r.glyph === 'string' ? [...r.glyph.trim()].slice(0, 3).join('') : '';
  return r;
}

function sanitizeCustom(custom) {
  const c = { ...DEFAULT_THEME.custom, ...(custom || {}) };
  const radius = Number(c.radius);
  const titleGlow = Number(c.titleGlow);
  const borderIntensity = Number(c.borderIntensity);
  const vignette = Number(c.vignette);
  c.radius = Number.isFinite(radius) ? Math.max(0, Math.min(28, radius)) : DEFAULT_THEME.custom.radius;
  c.titleGlow = Number.isFinite(titleGlow) ? Math.max(0, Math.min(1, titleGlow)) : DEFAULT_THEME.custom.titleGlow;
  c.borderIntensity = Number.isFinite(borderIntensity) ? Math.max(0, Math.min(1, borderIntensity)) : DEFAULT_THEME.custom.borderIntensity;
  c.vignette = Number.isFinite(vignette) ? Math.max(0, Math.min(1, vignette)) : DEFAULT_THEME.custom.vignette;
  c.shadowDepth = SHADOW_IDS.includes(c.shadowDepth) ? c.shadowDepth : DEFAULT_THEME.custom.shadowDepth;
  c.bgGradient = GRADIENT_IDS.includes(c.bgGradient) ? c.bgGradient : DEFAULT_THEME.custom.bgGradient;
  return c;
}

function sanitizeTheme(theme) {
  const merged = {
    ...DEFAULT_THEME,
    ...theme,
    colors: { ...DEFAULT_THEME.colors, ...(theme?.colors || {}) },
    effects: { ...DEFAULT_THEME.effects, ...(theme?.effects || {}) },
    rewards: sanitizeRewards(theme?.rewards),
    custom: sanitizeCustom(theme?.custom),
  };

  Object.keys(DEFAULT_THEME.colors).forEach((key) => {
    merged.colors[key] = sanitizeHexColor(merged.colors[key], DEFAULT_THEME.colors[key]);
  });

  Object.keys(DEFAULT_THEME.effects).forEach((key) => {
    const value = Number(merged.effects[key]);
    merged.effects[key] = Number.isFinite(value) ? value : DEFAULT_THEME.effects[key];
  });

  return merged;
}

export function mergeTheme(theme) {
  return sanitizeTheme(theme);
}

/* ---- Color Math & Studio Utilities --------------------------------------- */

export function hexToRgb(hex) {
  const clean = sanitizeHexColor(hex, '#000000').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export function mixHex(hexA, hexB, weightB = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r + (b.r - a.r) * w,
    a.g + (b.g - a.g) * w,
    a.b + (b.b - a.b) * w
  );
}

export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function autoContrastColor(bgHex) {
  const darkCandidate = '#06080d';
  const lightCandidate = '#ffffff';
  return contrastRatio(bgHex, darkCandidate) >= contrastRatio(bgHex, lightCandidate)
    ? darkCandidate
    : lightCandidate;
}

export function generateThemeFromAccent(accentHex, polarity = 'dark', prevTheme = DEFAULT_THEME) {
  const accent = sanitizeHexColor(accentHex, '#38bdf8');
  const isLight = polarity === 'light';
  const isNeon = polarity === 'neon';

  const bg = isLight
    ? mixHex('#f5f7fc', accent, 0.05)
    : mixHex('#030407', accent, isNeon ? 0.06 : 0.03);
  const bgElevated = isLight
    ? '#ffffff'
    : mixHex('#080a10', accent, isNeon ? 0.11 : 0.06);
  const bgCard = isLight
    ? mixHex('#ffffff', accent, 0.02)
    : mixHex('#05070b', accent, isNeon ? 0.08 : 0.045);
  const bgCardHover = isLight
    ? mixHex('#edf1f8', accent, 0.08)
    : mixHex('#0d1018', accent, isNeon ? 0.16 : 0.1);
  const border = isLight
    ? mixHex('#d2dae6', accent, 0.22)
    : mixHex('#181c26', accent, isNeon ? 0.34 : 0.22);
  const borderStrong = isLight ? mixHex('#1e293b', accent, 0.45) : mixHex(accent, '#ffffff', 0.25);
  const text = isLight ? '#0f172a' : '#f8fafc';
  const textDim = isLight ? mixHex('#334155', accent, 0.12) : mixHex('#cbd5e1', accent, 0.26);
  const textFaint = isLight ? mixHex('#64748b', accent, 0.1) : mixHex('#7c8799', accent, 0.28);
  const accentInverse = autoContrastColor(accent);

  return sanitizeTheme({
    ...prevTheme,
    id: 'custom-generated',
    name: isLight ? 'Custom Daylight' : isNeon ? 'Custom Neon' : 'Custom Studio',
    colors: {
      ...prevTheme.colors,
      bg,
      bgElevated,
      bgCard,
      bgCardHover,
      border,
      borderStrong,
      text,
      textDim,
      textFaint,
      accent,
      accentInverse,
      youColor: accent,
    },
    effects: {
      ...prevTheme.effects,
      glow: isLight ? 0.12 : isNeon ? 0.48 : 0.3,
      scanlines: isLight ? 0 : isNeon ? 0.14 : 0.06,
      grid: isLight ? 0.04 : isNeon ? 0.12 : 0.08,
    },
  });
}

export function exportThemeAsCss(theme) {
  const t = sanitizeTheme(theme);
  const { colors, custom } = t;
  return `:root {
  --bg: ${colors.bg};
  --bg-elevated: ${colors.bgElevated};
  --bg-card: ${colors.bgCard};
  --bg-card-hover: ${colors.bgCardHover};
  --border: ${colors.border};
  --border-strong: ${colors.borderStrong};
  --text: ${colors.text};
  --text-dim: ${colors.textDim};
  --text-faint: ${colors.textFaint};
  --accent: ${colors.accent};
  --accent-inverse: ${colors.accentInverse};
  --success: ${colors.success};
  --danger: ${colors.danger};
  --you-color-theme: ${colors.youColor};
  --them-color-theme: ${colors.themColor};
  --ui-radius: ${custom.radius}px;
}`;
}

export function loadThemeVault() {
  try {
    const raw = localStorage.getItem(THEME_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveThemeToVault(theme, customName) {
  const vault = loadThemeVault();
  const cleaned = sanitizeTheme(theme);
  const entry = {
    vaultId: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    savedAt: new Date().toISOString(),
    theme: {
      ...cleaned,
      id: `vault-${Date.now()}`,
      name: (customName || cleaned.name || 'Saved Theme').trim().slice(0, 40),
    },
  };
  const next = [entry, ...vault].slice(0, 24);
  try {
    localStorage.setItem(THEME_VAULT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteThemeFromVault(vaultId) {
  const next = loadThemeVault().filter((item) => item.vaultId !== vaultId);
  try {
    localStorage.setItem(THEME_VAULT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadTheme() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) return mergeTheme(JSON.parse(raw));
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_THEME;
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(mergeTheme(theme)));
  } catch {
    // ignore blocked storage
  }
}

export function applyTheme(theme) {
  const merged = mergeTheme(theme);
  const root = document.documentElement;
  const { colors, effects } = merged;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('apex-theme-updated', { detail: merged }));
  }

  root.style.setProperty('--bg', colors.bg);
  root.style.setProperty('--bg-elevated', colors.bgElevated);
  root.style.setProperty('--bg-card', colors.bgCard);
  root.style.setProperty('--bg-card-hover', colors.bgCardHover);
  root.style.setProperty('--border', colors.border);
  root.style.setProperty('--border-strong', colors.borderStrong);
  root.style.setProperty('--text', colors.text);
  root.style.setProperty('--text-dim', colors.textDim);
  root.style.setProperty('--text-faint', colors.textFaint);
  root.style.setProperty('--accent', colors.accent);
  root.style.setProperty('--accent-inverse', colors.accentInverse);
  root.style.setProperty('--danger', colors.danger);
  root.style.setProperty('--success', colors.success);
  root.style.setProperty('--you-color-theme', colors.youColor);
  root.style.setProperty('--them-color-theme', colors.themColor);

  const rawGlow = Math.max(Number(effects.glow) || 0, 0);
  const rawVfx = Math.max(Number(effects.vfx) || 1, 0);
  const rawScanlines = Math.max(Number(effects.scanlines) || 0, 0);
  const rawGrid = Math.max(Number(effects.grid) || 0, 0);
  const rawMetallic = Math.max(0, Math.min(1.5, Number(effects.metallic ?? 0.85)));

  const effectiveGlow = rawGlow * rawVfx;
  const softRadius = Math.round(24 * effectiveGlow);
  const strongRadius = Math.round(46 * effectiveGlow);
  const softAlpha = Math.min(Math.round(effectiveGlow * 80), 95);
  const strongAlpha = Math.min(Math.round(effectiveGlow * 95), 98);

  root.style.setProperty('--theme-glow-alpha', String(rawGlow));
  root.style.setProperty('--theme-scanline-opacity', String(rawScanlines * rawVfx));
  root.style.setProperty('--theme-grid-opacity', String(rawGrid * rawVfx));
  root.style.setProperty('--theme-vfx', String(rawVfx));
  // --theme-speed is owned by utils/uxSettings.js (single writer). Writing
  // it here too caused the animation speed to flip whenever a theme changed.
  root.style.setProperty('--theme-metallic', String(rawMetallic));

  const glowSoftCss =
    effectiveGlow <= 0
      ? 'none'
      : `0 0 ${softRadius}px color-mix(in srgb, var(--accent) ${softAlpha}%, transparent), 0 0 ${Math.max(2, Math.round(softRadius / 3))}px color-mix(in srgb, var(--accent) ${Math.min(100, Math.round(softAlpha * 1.25))}%, transparent)`;
  const glowStrongCss =
    effectiveGlow <= 0
      ? 'none'
      : `0 0 ${strongRadius}px color-mix(in srgb, var(--accent) ${strongAlpha}%, transparent), 0 0 ${Math.max(4, Math.round(strongRadius / 3))}px color-mix(in srgb, var(--accent) 100%, transparent)`;

  root.style.setProperty('--glow-soft', glowSoftCss);
  root.style.setProperty('--glow-strong', glowStrongCss);

  const custom = merged.custom || {};
  const radiusPx = Math.max(0, Math.min(28, Number(custom.radius ?? 14)));
  root.style.setProperty('--ui-radius', `${radiusPx}px`);
  root.style.setProperty('--radius-xs', `${Math.round(radiusPx * 0.45)}px`);
  root.style.setProperty('--radius-sm', `${Math.round(radiusPx * 0.7)}px`);
  root.style.setProperty('--radius', `${radiusPx}px`);
  root.style.setProperty('--radius-md', `${Math.round(radiusPx * 1.1)}px`);
  root.style.setProperty('--radius-lg', `${Math.round(radiusPx * 1.35)}px`);
  root.style.setProperty('--radius-xl', `${Math.round(radiusPx * 1.7)}px`);
  root.style.setProperty('--radius-pill', radiusPx <= 1 ? '0px' : '999px');
  root.style.setProperty('--title-glow', String(Math.max(0, Math.min(1, Number(custom.titleGlow ?? 0.5)))));
  root.style.setProperty('--border-strength', String(Math.max(0, Math.min(1, Number(custom.borderIntensity ?? 0.55)))));
  root.style.setProperty('--theme-vignette', String(Math.max(0, Math.min(1, Number(custom.vignette ?? 0.65)))));

  const shadowMap = {
    flat: 'none',
    subtle: '0 20px 50px rgba(0, 0, 0, 0.72), var(--surface-refraction)',
    deep: '0 28px 72px rgba(0, 0, 0, 0.9), 0 8px 24px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
    neon: '0 22px 58px -18px color-mix(in srgb, var(--accent, #fff) 38%, transparent), 0 16px 40px rgba(0, 0, 0, 0.78), inset 0 1px 0 color-mix(in srgb, var(--accent, #fff) 28%, transparent)',
  };
  root.dataset.shadowDepth = custom.shadowDepth || 'subtle';
  root.dataset.bgGradient = custom.bgGradient || 'aurora';
  root.style.setProperty('--panel-shadow', shadowMap[custom.shadowDepth] || shadowMap.subtle);

  root.dataset.apexTheme = merged.id || 'custom';
  root.dataset.themePolarity = relativeLuminance(colors.bg) > 0.35 ? 'light' : 'dark';
  return merged;
}
