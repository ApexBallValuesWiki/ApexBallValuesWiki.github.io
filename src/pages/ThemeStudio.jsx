import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  applyTheme,
  autoContrastColor,
  BG_GRADIENTS,
  contrastRatio,
  DEFAULT_THEME,
  deleteThemeFromVault,
  exportThemeAsCss,
  generateThemeFromAccent,
  loadTheme,
  loadThemeVault,
  saveTheme,
  saveThemeToVault,
  SHADOW_DEPTHS,
  THEME_PRESETS,
} from '../config/theme';
import PageShell from '../components/PageShell';
import KineticText from '../components/KineticText';
import DepthScene from '../components/DepthScene';
import { useData } from '../context/DataContext';
import UnitValueCard from '../components/UnitValueCard';
import { formatCompactNumber } from '../utils/formatNumber';
import {
  applyUXSettings,
  BG_PATTERNS,
  BORDER_STYLES,
  CARD_RADII,
  COLORBLIND_MODES,
  FONT_SIZES,
  HEADER_STYLES,
  HEADING_STYLES,
  loadUXSettings,
  saveUXSettings,
  SURFACE_STYLES,
  systemReducedMotion,
  UI_DENSITIES,
  UX_DEFAULTS,
} from '../utils/uxSettings';
import { motionPauseReason } from '../utils/motionPreference';
import { incrementStat } from '../utils/achievements';
import { REWARD_MODES, getUnlockedRewards, isRewardAllowed, remainingFor } from '../utils/themeUnlocks';
import './ThemeStudio.css';

const ACCENT_SWATCHES = [
  '#ffffff', '#38bdf8', '#00e5ff', '#2eff7a', '#a3e635',
  '#ffc94d', '#fb923c', '#ff2e4c', '#ec4899', '#a855f7',
  '#818cf8', '#f4a2b8',
];

const PARTICLE_GLYPHS = ['?', '❓', '🧠', '💡', '📚', '⭐', '💎', '🔥', '🎯', '👑'];

const COLOR_FIELDS = [
  ['accent', 'Accent'],
  ['accentInverse', 'Accent Text'],
  ['bg', 'Background'],
  ['bgElevated', 'Panels'],
  ['bgCard', 'Cards'],
  ['bgCardHover', 'Card Hover'],
  ['border', 'Border'],
  ['borderStrong', 'Strong Border'],
  ['text', 'Primary Text'],
  ['textDim', 'Dim Text'],
  ['textFaint', 'Faint Text'],
  ['success', 'Success'],
  ['danger', 'Danger'],
  ['youColor', 'Calculator You'],
  ['themColor', 'Calculator Them'],
];

const EFFECT_FIELDS = [
  ['glow', 'Card glow', 0, 0.75, 0.01],
  ['scanlines', 'Scanlines', 0, 0.35, 0.01],
  ['grid', 'Background grid', 0, 0.22, 0.01],
  ['vfx', 'Effect strength', 0, 2, 0.05],
];

const PRESET_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'dark', label: 'Dark' },
  { id: 'neon', label: 'Neon' },
  { id: 'light', label: 'Light' },
  { id: 'minimal', label: 'Minimal' },
];

const SECTION_TABS = [
  { id: 'colors', label: '🎨 Colors & Palette' },
  { id: 'surfaces', label: '🖼️ Surfaces & Chrome' },
  { id: 'motion', label: '✨ Motion & FX' },
  { id: 'access', label: '♿ Accessibility' },
  { id: 'advanced', label: '🏆 Rewards & FX' },
  { id: 'vault', label: '💾 Vault & Share' },
];

const PREVIEW_TABS = [
  { id: 'showcase', label: 'Showcase' },
  { id: 'topbar', label: 'Top Bar' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'contrast', label: 'Contrast' },
];

function hsvToHex(h, s, v) {
  let r; let g; let b;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  const toHex = (n) => Math.round(n * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function contrastBadge(ratio) {
  if (ratio >= 7) return { grade: 'AAA', cls: 'good' };
  if (ratio >= 4.5) return { grade: 'AA', cls: 'ok' };
  if (ratio >= 3) return { grade: 'AA Large', cls: 'warn' };
  return { grade: 'Low', cls: 'bad' };
}

export default function ThemeStudio() {
  const [searchParams] = useSearchParams();
  const [activeSection, setActiveSection] = useState(() => {
    const requested = searchParams.get('tab') || searchParams.get('section');
    return SECTION_TABS.some((t) => t.id === requested) ? requested : 'colors';
  });
  useEffect(() => {
    const requested = searchParams.get('tab') || searchParams.get('section');
    if (requested && SECTION_TABS.some((t) => t.id === requested)) {
      setActiveSection(requested);
    }
  }, [searchParams]);
  const [previewMode, setPreviewMode] = useState('showcase');
  const [presetCategory, setPresetCategory] = useState('all');
  const [presetQuery, setPresetQuery] = useState('');
  const { unitValues } = useData();
  const [theme, setTheme] = useState(() => loadTheme());
  const [uxSettings, setUXSettings] = useState(() => loadUXSettings());
  const [vault, setVault] = useState(() => loadThemeVault());
  const [vaultName, setVaultName] = useState('');
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [rewardUnlocks, setRewardUnlocks] = useState(() => getUnlockedRewards());
  const fileInputRef = useRef(null);
  const statusTimerRef = useRef(null);

  // Undo / Redo snapshot history
  const [history, setHistory] = useState(() => [{ theme: loadTheme(), ux: loadUXSettings() }]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const skipHistoryRef = useRef(false);

  const rewardRemaining = useMemo(
    () => Object.fromEntries(REWARD_MODES.map((m) => [m.id, remainingFor(m.id)])),
    [rewardUnlocks]
  );

  useEffect(() => {
    const refresh = () => setRewardUnlocks(getUnlockedRewards());
    window.addEventListener('apex-achievement-unlocked', refresh);
    return () => window.removeEventListener('apex-achievement-unlocked', refresh);
  }, []);

  // Sync if user tweaks Quick Theme Switcher in Header while on /theme-editor
  useEffect(() => {
    const onExternalTheme = (e) => {
      if (e.detail) {
        setTheme((prev) => (JSON.stringify(prev) === JSON.stringify(e.detail) ? prev : e.detail));
      }
    };
    const onExternalUx = (e) => {
      if (e.detail) {
        setUXSettings((prev) => (JSON.stringify(prev) === JSON.stringify(e.detail) ? prev : e.detail));
      }
    };
    window.addEventListener('apex-theme-updated', onExternalTheme);
    window.addEventListener('apex-ux-updated', onExternalUx);
    return () => {
      window.removeEventListener('apex-theme-updated', onExternalTheme);
      window.removeEventListener('apex-ux-updated', onExternalUx);
    };
  }, []);

  const actualUnits = useMemo(() => {
    const mythic = unitValues.find((u) => u.rarity === 'Mythics' || u.rarity === 'Legendaries' || u.rarity === 'Mythic' || u.rarity === 'Legendary') || unitValues[0];
    const legendary = unitValues.find((u) => (u.rarity === 'Legendaries' || u.rarity === 'Awesome' || u.rarity === 'Legendary') && u.slug !== mythic?.slug) || unitValues[1] || unitValues[0];
    const ball = unitValues.find((u) => u.slug === 'ball') || unitValues[0];
    return { mythic, legendary, ball };
  }, [unitValues]);

  useEffect(() => {
    saveTheme(theme);
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    applyUXSettings(uxSettings);
    saveUXSettings(uxSettings);
  }, [uxSettings]);

  function pushSnapshot(nextTheme, nextUx) {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      return;
    }
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      const updated = [...sliced, { theme: nextTheme, ux: nextUx }].slice(-30);
      setHistoryIdx(updated.length - 1);
      return updated;
    });
  }

  function commitTheme(updater, message) {
    setTheme((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      pushSnapshot(next, uxSettings);
      return next;
    });
    if (message) showStatus(message);
  }

  function commitUX(updater, message) {
    setUXSettings((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      pushSnapshot(theme, next);
      return next;
    });
    if (message) showStatus(message);
  }

  function handleUndo() {
    if (historyIdx <= 0) return;
    const targetIdx = historyIdx - 1;
    const snap = history[targetIdx];
    if (!snap) return;
    skipHistoryRef.current = true;
    setHistoryIdx(targetIdx);
    setTheme(snap.theme);
    setUXSettings(snap.ux);
    showStatus('↩️ Undid last change.');
  }

  function handleRedo() {
    if (historyIdx >= history.length - 1) return;
    const targetIdx = historyIdx + 1;
    const snap = history[targetIdx];
    if (!snap) return;
    skipHistoryRef.current = true;
    setHistoryIdx(targetIdx);
    setTheme(snap.theme);
    setUXSettings(snap.ux);
    showStatus('↪️ Re-applied change.');
  }

  function updateUX(key, value) {
    commitUX((prev) => ({ ...prev, [key]: value }));
  }

  function handleSelectPreset(preset) {
    commitTheme((prev) => ({
      ...preset,
      effects: { ...prev.effects },
      rewards: { ...prev.rewards },
      custom: { ...prev.custom },
    }), `Applied "${preset.name}" — sliders kept.`);
  }

  function handleQuickAccent(hex) {
    commitTheme((prev) => ({
      ...prev,
      id: 'custom',
      name: 'Custom Accent',
      colors: {
        ...prev.colors,
        accent: hex,
        accentInverse: autoContrastColor(hex),
        borderStrong: hex,
      },
    }), `Accent set to ${hex.toUpperCase()}`);
    incrementStat('themes_created', 1);
  }

  function handleBuildFromAccent(polarity) {
    const accentHex = theme.colors?.accent || '#38bdf8';
    const built = generateThemeFromAccent(accentHex, polarity, theme);
    commitTheme({
      ...built,
      rewards: { ...theme.rewards },
      custom: { ...theme.custom },
    }, `✨ Built full ${polarity} palette from ${accentHex.toUpperCase()}`);
    incrementStat('themes_created', 1);
  }

  function handleAutoFixContrast() {
    const c = theme.colors || DEFAULT_THEME.colors;
    const isLightBg = contrastRatio(c.bg, '#000000') > contrastRatio(c.bg, '#ffffff');
    const safeText = isLightBg ? '#0f172a' : '#f8fafc';
    const safeDim = isLightBg ? '#334155' : '#cbd5e1';
    const safeInverse = autoContrastColor(c.accent);
    commitTheme((prev) => {
      const baseName = String(prev.name || 'Custom').replace(/(?:\s*\(AA\+\))+/gi, '').trim() || 'Custom';
      return {
        ...prev,
        id: 'custom',
        name: `${baseName} (AA+)`,
        colors: {
          ...prev.colors,
          text: contrastRatio(c.text, c.bg) >= 7 ? c.text : safeText,
          textDim: contrastRatio(c.textDim, c.bgCard) >= 4.5 ? c.textDim : safeDim,
          accentInverse: safeInverse,
        },
      };
    }, '✨ Adjusted text & inverse contrast for WCAG AA+ legibility.');
  }

  function handleColorChange(key, hex) {
    commitTheme((prev) => ({
      ...prev,
      id: 'custom',
      name: 'Custom Theme',
      colors: { ...prev.colors, [key]: hex },
    }));
    incrementStat('themes_created', 1);
  }

  function handleEffectChange(key, val) {
    commitTheme((prev) => ({
      ...prev,
      effects: { ...prev.effects, [key]: Number(val) },
    }));
  }

  function handleCustomChange(key, val) {
    commitTheme((prev) => ({
      ...prev,
      custom: { ...DEFAULT_THEME.custom, ...(prev.custom || {}), [key]: val },
    }));
  }

  function handleRewardMode(mode) {
    if (!isRewardAllowed(mode.id, rewardUnlocks)) {
      showStatus(mode.adminOnly ? '🎩 APEX Team is for team admins.' : `🔒 Locked — ${mode.category} set incomplete.`);
      return;
    }
    commitTheme(
      (prev) => ({ ...prev, rewards: { ...prev.rewards, mode: mode.id, color: mode.color || prev.rewards.color } }),
      mode.id === 'none' ? 'Reward theme off.' : `${mode.icon} ${mode.label} active — customize below.`
    );
  }

  function handleRewardChange(key, value) {
    commitTheme((prev) => ({ ...prev, rewards: { ...prev.rewards, [key]: value } }));
  }

  function showStatus(msg) {
    setStatusMsg(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatusMsg(''), 3000);
  }

  function handleExportBase64() {
    try {
      const json = JSON.stringify(theme);
      const b64 = btoa(encodeURIComponent(json));
      navigator.clipboard?.writeText(b64);
      incrementStat('themes_shared', 1);
      showStatus('✓ Exported Base64 theme to clipboard!');
    } catch {
      showStatus('❌ Failed to export theme');
    }
  }

  function handleExportJson() {
    try {
      const json = JSON.stringify(theme, null, 2);
      navigator.clipboard?.writeText(json);
      showStatus('✓ Exported JSON theme to clipboard!');
    } catch {
      showStatus('❌ Failed to export JSON');
    }
  }

  function handleExportCss() {
    try {
      const css = exportThemeAsCss(theme);
      navigator.clipboard?.writeText(css);
      showStatus('✓ Copied CSS :root variables to clipboard!');
    } catch {
      showStatus('❌ Failed to export CSS variables');
    }
  }

  function handleDownloadFile() {
    try {
      const blob = new Blob([JSON.stringify({ theme, uxSettings }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(theme.name || 'apex-theme').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showStatus('✓ Downloaded theme studio backup (.json)!');
    } catch {
      showStatus('❌ Download blocked by browser.');
    }
  }

  function handleUploadFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (parsed.theme?.colors) {
          commitTheme({ ...DEFAULT_THEME, ...parsed.theme, id: 'custom-imported' });
          if (parsed.uxSettings) {
            commitUX({ ...UX_DEFAULTS, ...parsed.uxSettings });
          }
        } else if (parsed.colors) {
          commitTheme({ ...DEFAULT_THEME, ...parsed, id: 'custom-imported' });
        } else {
          throw new Error('Invalid JSON');
        }
        incrementStat('themes_imported', 1);
        showStatus(`✓ Imported "${file.name}"!`);
      } catch {
        showStatus('❌ File is not a valid APEX theme JSON.');
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  }

  function handleImport() {
    if (!importText.trim()) {
      showStatus('❌ Paste Base64 or JSON first.');
      return;
    }
    try {
      let raw = importText.trim();
      if (!raw.startsWith('{')) {
        try {
          raw = decodeURIComponent(atob(raw));
        } catch {
          // ignore
        }
      }
      const parsed = JSON.parse(raw);
      const incomingTheme = parsed.theme?.colors ? parsed.theme : parsed;
      if (!incomingTheme.colors || !incomingTheme.effects) {
        throw new Error('Missing colors or effects object');
      }
      commitTheme({
        ...DEFAULT_THEME,
        ...incomingTheme,
        id: 'custom-imported',
        name: incomingTheme.name || 'Imported Theme',
        colors: { ...DEFAULT_THEME.colors, ...incomingTheme.colors },
        effects: { ...DEFAULT_THEME.effects, ...incomingTheme.effects },
      });
      if (parsed.uxSettings) {
        commitUX({ ...UX_DEFAULTS, ...parsed.uxSettings });
      }
      setImportText('');
      incrementStat('themes_imported', 1);
      showStatus('✓ Successfully imported custom theme!');
    } catch {
      showStatus('❌ Invalid theme format. Check Base64 / JSON string.');
    }
  }

  function handleRandomHarmony(style = 'balanced') {
    const baseHue = Math.random();
    const accentHue = (baseHue + 0.618033988749895) % 1;
    const youHue = (baseHue + 0.33) % 1;
    const themHue = (baseHue + 0.66) % 1;
    const isLight = style === 'light';
    const isNeon = style === 'neon';
    const isMono = style === 'mono';

    const accentHex = hsvToHex(
      isMono ? baseHue : accentHue,
      isMono ? 0.32 : isLight ? 0.78 : isNeon ? 0.94 : 0.84,
      isLight ? 0.72 : 1.0,
    );
    const built = generateThemeFromAccent(
      accentHex,
      isLight ? 'light' : isNeon ? 'neon' : 'dark',
      theme,
    );

    if (!isLight && !isMono) {
      built.colors.bg = hsvToHex(baseHue, isNeon ? 0.72 : 0.55, 0.035);
      built.colors.bgCard = hsvToHex(baseHue, isNeon ? 0.68 : 0.48, 0.065);
      built.colors.bgCardHover = hsvToHex(baseHue, isNeon ? 0.64 : 0.44, 0.11);
      built.colors.bgElevated = hsvToHex(baseHue, isNeon ? 0.66 : 0.46, 0.09);
      built.colors.border = hsvToHex(baseHue, isNeon ? 0.55 : 0.4, 0.24);
      built.colors.borderStrong = accentHex;
      built.colors.text = '#f8fafc';
      built.colors.textDim = '#cbd5e1';
      built.colors.textFaint = '#94a3b8';
      built.colors.youColor = hsvToHex(youHue, 0.84, 0.96);
      built.colors.themColor = hsvToHex(themHue, 0.84, 0.94);
    }

    commitTheme({
      ...built,
      id: `custom-${style}`,
      name: style === 'neon' ? 'Cyber Random' : style === 'mono' ? 'Monochrome Blend' : style === 'light' ? 'Daylight Harmony' : 'Harmonic Random',
      rewards: { ...theme.rewards },
      custom: { ...theme.custom },
      effects: {
        ...theme.effects,
        glow: isLight ? 0.12 : Number((0.35 + Math.random() * 0.3).toFixed(2)),
        scanlines: isLight ? 0 : Number((0.06 + Math.random() * 0.14).toFixed(2)),
        grid: Number((0.06 + Math.random() * 0.12).toFixed(2)),
        vfx: Number((0.9 + Math.random() * 0.35).toFixed(2)),
      },
    }, `🎲 Generated ${style} harmony theme!`);
  }

  function handleSaveToVault() {
    const nextVault = saveThemeToVault(theme, vaultName || theme.name || 'Saved Theme');
    setVault(nextVault);
    setVaultName('');
    showStatus('💾 Saved current theme to your local Vault!');
  }

  function handleDeleteVaultItem(vaultId) {
    setVault(deleteThemeFromVault(vaultId));
    showStatus('🗑️ Removed theme from Vault.');
  }

  function handleResetDefault() {
    commitTheme((prev) => ({
      ...DEFAULT_THEME,
      effects: { ...prev.effects },
      rewards: { ...prev.rewards },
    }), '✓ Reset colors to Apex Classic — personal sliders kept.');
  }

  function handleResetUX() {
    commitUX({ ...UX_DEFAULTS }, '✓ Reset surfaces, header layout & accessibility to defaults.');
  }

  function handleFullStudioReset() {
    commitTheme(DEFAULT_THEME);
    commitUX({ ...UX_DEFAULTS });
    showStatus('⚡ Full Theme Studio reset complete.');
  }

  const filteredPresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    return THEME_PRESETS.filter((p) => {
      const catOk = presetCategory === 'all' || (p.category || 'dark') === presetCategory;
      const qOk = !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [presetCategory, presetQuery]);

  const contrastScores = useMemo(() => {
    const c = theme.colors || DEFAULT_THEME.colors;
    return [
      { label: 'Text on BG', ratio: contrastRatio(c.text, c.bg), fg: c.text, bg: c.bg },
      { label: 'Dim on BG', ratio: contrastRatio(c.textDim, c.bg), fg: c.textDim, bg: c.bg },
      { label: 'Text on Card', ratio: contrastRatio(c.text, c.bgCard), fg: c.text, bg: c.bgCard },
      { label: 'Inverse on Accent', ratio: contrastRatio(c.accentInverse, c.accent), fg: c.accentInverse, bg: c.accent },
      { label: 'Success on Card', ratio: contrastRatio(c.success, c.bgCard), fg: c.success, bg: c.bgCard },
      { label: 'Danger on Card', ratio: contrastRatio(c.danger, c.bgCard), fg: c.danger, bg: c.bgCard },
    ];
  }, [theme.colors]);

  const currentRadiusPx = Number(theme.custom?.radius ?? 14);
  const currentRadiusKey = CARD_RADII.find((r) => Math.abs(r.px - currentRadiusPx) <= 2)?.value || '';

  return (
    <PageShell sidebarTitle="THEME STUDIO" navTree={[]} showAds={false}>
      <section className="ts-hero">
        <DepthScene className="ts-hero-depth" />
        <div className="ts-hero-copy">
          <p className="ts-kicker">APPEARANCE LAB — STUDIO PRO</p>
          <h1 className="ts-hero-title"><KineticText text={'Theme\neditor.'} /></h1>
          <p className="ts-sub">
            Sculpt colors, top bar style, glass materials, backdrop patterns, cursor aura,
            motion physics, and personal vault themes — all live sitewide.
          </p>
          <div className="ts-hero-toolbar">
            <button type="button" className="ts-tool-btn" onClick={handleUndo} disabled={historyIdx <= 0} title="Undo last change">
              ↩️ Undo
            </button>
            <button type="button" className="ts-tool-btn" onClick={handleRedo} disabled={historyIdx >= history.length - 1} title="Redo change">
              ↪️ Redo
            </button>
            <button type="button" className="ts-tool-btn accent" onClick={() => handleRandomHarmony('balanced')}>
              🎲 Harmony
            </button>
            <button type="button" className="ts-tool-btn" onClick={handleAutoFixContrast}>
              ✨ Auto-Contrast
            </button>
            <button type="button" className="ts-tool-btn danger" onClick={handleResetDefault}>
              ⚡ Reset Colors
            </button>
          </div>
        </div>
        <div className="ts-hero-meta">
          <span className="ts-live-chip">{theme.name || 'Custom Theme'}</span>
          <span
            className="ts-live-chip accent"
            style={{ background: 'var(--accent)', color: 'var(--accent-inverse)' }}
          >
            {theme.colors?.accent}
          </span>
        </div>
      </section>

      {statusMsg && (
        <motion.div
          className="badge filled"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ background: 'var(--accent)', color: 'var(--accent-inverse)', alignSelf: 'flex-start', padding: '8px 16px', fontSize: '0.85rem', marginBottom: 12 }}
        >
          {statusMsg}
        </motion.div>
      )}

      <div className="theme-studio-page">
        <div className="theme-studio-tabs" role="tablist" aria-label="Theme editor sections">
          {SECTION_TABS.map((tab, i) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSection === tab.id}
              className={activeSection === tab.id ? 'active' : ''}
              onClick={() => setActiveSection(tab.id)}
            >
              <span className="ts-tab-num">{String(i + 1).padStart(2, '0')}</span>
              <span className="ts-tab-label">{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="theme-studio-grid">
          {/* LEFT: CONTROLS */}
          <div className="theme-studio-controls" data-section={activeSection}>
            {/* ---- SECTION 01: COLORS & PALETTE ---- */}
            <div className="theme-section-card theme-section-colors">
              <h2><KineticText text="Quick accent & generator" step={0.06} /></h2>
              <p className="theme-card-hint">Tap any accent color or auto-generate an entire balanced theme around your current accent.</p>
              <div className="theme-quick-row">
                <span className="theme-quick-label">Quick Accents</span>
                <div className="accent-swatches">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`accent-swatch${(theme.colors?.accent || '').toLowerCase() === hex.toLowerCase() ? ' active' : ''}`}
                      style={{ background: hex, color: hex }}
                      aria-label={`Set accent color ${hex}`}
                      onClick={() => handleQuickAccent(hex)}
                    />
                  ))}
                </div>
              </div>
              <div className="theme-actions-bar">
                <button type="button" className="theme-btn primary" onClick={() => handleBuildFromAccent('dark')}>
                  🌑 Build Dark Theme from Accent
                </button>
                <button type="button" className="theme-btn" onClick={() => handleBuildFromAccent('neon')}>
                  ⚡ Build Neon Theme
                </button>
                <button type="button" className="theme-btn" onClick={() => handleBuildFromAccent('light')}>
                  ☀️ Build Light Theme
                </button>
                <button type="button" className="theme-btn" onClick={handleAutoFixContrast}>
                  ✨ Fix Readability Contrast
                </button>
              </div>
            </div>

            <div className="theme-section-card theme-section-colors">
              <h2><KineticText text="Pick a theme" step={0.06} /></h2>
              <p className="theme-card-hint">Filter 20 curated studio palettes. Your effect sliders, surface layout, and accessibility settings are preserved.</p>
              <div className="ts-filter-bar">
                <div className="ts-cat-pills">
                  {PRESET_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={presetCategory === cat.id ? 'preset-chip active' : 'preset-chip'}
                      onClick={() => setPresetCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  className="ts-preset-search"
                  placeholder="Search themes…"
                  aria-label="Filter presets"
                  value={presetQuery}
                  onChange={(e) => setPresetQuery(e.target.value)}
                />
              </div>
              <div className="theme-presets-grid">
                {filteredPresets.map((p) => {
                  const isActive = theme.id === p.id;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      className={isActive ? 'preset-chip active' : 'preset-chip'}
                      onClick={() => handleSelectPreset(p)}
                    >
                      <span className="preset-swatches">
                        <span className="preset-dot" style={{ background: p.colors.bg }} />
                        <span className="preset-dot" style={{ background: p.colors.accent }} />
                      </span>
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="theme-section-card theme-section-colors">
              <h2><KineticText text="Effects & backdrop aura" step={0.06} /></h2>
              <p className="theme-card-hint">Dial in glow intensity, scanlines, background grid, ambient gradients, and edge vignette depth.</p>
              <div className="theme-sliders-list">
                {EFFECT_FIELDS.map(([key, label, min, max, step]) => (
                  <div key={key} className="theme-slider-item">
                    <div className="theme-slider-head">
                      <span>{label}</span>
                      <strong>{theme.effects?.[key] ?? 0}</strong>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={theme.effects?.[key] ?? min}
                      onChange={(e) => handleEffectChange(key, e.target.value)}
                    />
                  </div>
                ))}
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Ambient Gradient Overlay</span></div>
                  <div className="ts-chip-row">
                    {BG_GRADIENTS.map((g) => (
                      <button
                        key={g.value}
                        type="button"
                        className={(theme.custom?.bgGradient || 'aurora') === g.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => handleCustomChange('bgGradient', g.value)}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Vignette Edge Darkness</span>
                    <strong>{Math.round((theme.custom?.vignette ?? 0.65) * 100)}%</strong>
                  </div>
                  <input
                    aria-label="Vignette darkness"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={theme.custom?.vignette ?? 0.65}
                    onChange={(e) => handleCustomChange('vignette', Number(e.target.value))}
                  />
                </div>
              </div>
            </div>

            <div className="theme-section-card theme-section-colors">
              <h2><KineticText text="Fine-tune colours" step={0.06} /></h2>
              <p className="theme-card-hint">Dial any single color token. Live WCAG contrast pills help keep text readable.</p>
              <div className="ts-contrast-bar">
                {contrastScores.slice(0, 4).map((item) => {
                  const badge = contrastBadge(item.ratio);
                  return (
                    <span key={item.label} className={`ts-contrast-pill ${badge.cls}`}>
                      <span>{item.label}</span>
                      <strong>{item.ratio.toFixed(1)}:1 · {badge.grade}</strong>
                    </span>
                  );
                })}
              </div>
              <div className="theme-colors-grid">
                {COLOR_FIELDS.map(([key, label]) => {
                  const val = theme.colors?.[key] || '#ffffff';
                  return (
                    <div key={key} className="color-picker-row">
                      <span className="color-picker-label">{label}</span>
                      <div className="color-picker-wrap">
                        <input
                          type="color"
                          value={val.length === 7 ? val : '#ffffff'}
                          onChange={(e) => handleColorChange(key, e.target.value)}
                        />
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => handleColorChange(key, e.target.value)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ---- SECTION 02: SURFACES & CHROME ---- */}
            <div className="theme-section-card theme-section-surfaces">
              <h2><KineticText text="Top bar & navigation style" step={0.06} /></h2>
              <p className="theme-card-hint">Switch between the Floating Command Dock, full-width Sleek Glass, Minimal Edge, or Compact Rail.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Header Layout</span><strong>{HEADER_STYLES.find((h) => h.value === (uxSettings.headerStyle || 'dock'))?.label || 'Floating Dock'}</strong></div>
                  <div className="ts-chip-row">
                    {HEADER_STYLES.map((h) => (
                      <button
                        key={h.value}
                        type="button"
                        className={(uxSettings.headerStyle || 'dock') === h.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => updateUX('headerStyle', h.value)}
                        title={h.hint}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Sticky Top Bar</span><strong>{uxSettings.stickyHeader !== false ? 'Sticky' : 'Static'}</strong></div>
                  <button
                    type="button"
                    className={uxSettings.stickyHeader !== false ? 'preset-chip active' : 'preset-chip'}
                    onClick={() => updateUX('stickyHeader', uxSettings.stickyHeader === false)}
                  >
                    {uxSettings.stickyHeader !== false ? 'Stays pinned at top' : 'Scrolls with page'}
                  </button>
                </div>
              </div>
            </div>

            <div className="theme-section-card theme-section-surfaces">
              <h2><KineticText text="Surface material & glass" step={0.06} /></h2>
              <p className="theme-card-hint">Customize card surfaces, shadows, border highlights, spacing density, and Montserrat display tracking.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Surface Material</span></div>
                  <div className="ts-chip-row">
                    {SURFACE_STYLES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        className={(uxSettings.surfaceStyle || 'obsidian') === s.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => updateUX('surfaceStyle', s.value)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(uxSettings.surfaceStyle || 'obsidian') === 'glass' && (
                  <>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Glass Opacity</span><strong>{Math.round((uxSettings.glassOpacity ?? 0.75) * 100)}%</strong></div>
                      <input aria-label="Glass opacity" type="range" min={0.25} max={0.95} step={0.05} value={uxSettings.glassOpacity ?? 0.75} onChange={(e) => updateUX('glassOpacity', Number(e.target.value))} />
                      <p className="theme-card-hint">Controls frosted translucency across cards and panels.</p>
                    </div>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Glass Blur</span><strong>{uxSettings.glassBlur ?? 12}px</strong></div>
                      <input aria-label="Glass blur" type="range" min={0} max={24} step={1} value={uxSettings.glassBlur ?? 12} onChange={(e) => updateUX('glassBlur', Number(e.target.value))} />
                      <p className="theme-card-hint">Controls backdrop frosting blur on Liquid Glass surfaces.</p>
                    </div>
                  </>
                )}

                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Corner Radius Presets</span><strong>{currentRadiusPx}px</strong></div>
                  <div className="ts-chip-row">
                    {CARD_RADII.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        className={currentRadiusKey === r.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => {
                          handleCustomChange('radius', r.px);
                          updateUX('cardRadius', r.value === 'pill' ? 'sculpted' : r.value);
                        }}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Corner radius</span>
                    <strong>{currentRadiusPx}</strong>
                  </div>
                  <input
                    aria-label="Corner radius"
                    type="range"
                    min={0}
                    max={26}
                    step={1}
                    value={currentRadiusPx}
                    onChange={(e) => handleCustomChange('radius', Number(e.target.value))}
                  />
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Card Shadow Depth</span></div>
                  <div className="ts-chip-row">
                    {SHADOW_DEPTHS.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        className={(theme.custom?.shadowDepth || 'subtle') === d.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => handleCustomChange('shadowDepth', d.value)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Border Style</span></div>
                  <div className="ts-chip-row">
                    {BORDER_STYLES.map((b) => (
                      <button
                        key={b.value}
                        type="button"
                        className={(uxSettings.borderStyle || 'hairline') === b.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => updateUX('borderStyle', b.value)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>UI Spacing Density</span></div>
                  <div className="ts-chip-row">
                    {UI_DENSITIES.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        className={(uxSettings.uiDensity || 'comfortable') === d.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => updateUX('uiDensity', d.value)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Headline glow</span>
                    <strong>{theme.custom?.titleGlow ?? 0.5}</strong>
                  </div>
                  <input
                    aria-label="Headline glow"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={theme.custom?.titleGlow ?? 0.5}
                    onChange={(e) => handleCustomChange('titleGlow', Number(e.target.value))}
                  />
                </div>

                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Display Tracking (Montserrat)</span></div>
                  <div className="ts-chip-row">
                    {HEADING_STYLES.map((h) => (
                      <button
                        key={h.value}
                        type="button"
                        className={(uxSettings.headingStyle || 'editorial') === h.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => updateUX('headingStyle', h.value)}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="theme-section-card theme-section-surfaces">
              <h2><KineticText text="Backdrop pattern lab" step={0.06} /></h2>
              <p className="theme-card-hint">Choose an architectural backdrop texture and tune its color, scale, and visibility.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Background Pattern</span></div>
                  <div className="ts-chip-row">
                    {BG_PATTERNS.map((p) => (
                      <button key={p.value} type="button" className={uxSettings.bgPattern === p.value ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('bgPattern', p.value)}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                {uxSettings.bgPattern !== 'none' && (
                  <>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Pattern Color</span><strong>{uxSettings.bgPatternColor || '#ffffff'}</strong></div>
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(uxSettings.bgPatternColor) ? uxSettings.bgPatternColor : '#ffffff'}
                        onChange={(e) => updateUX('bgPatternColor', e.target.value)}
                        style={{ width: 52, height: 32, padding: 0, border: '1px solid var(--border)', borderRadius: 8, background: 'none', cursor: 'pointer' }}
                      />
                    </div>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Pattern Opacity</span><strong>{Math.round((uxSettings.bgPatternOpacity ?? 1) * 100)}%</strong></div>
                      <input aria-label="Pattern opacity" type="range" min={0.25} max={2.4} step={0.05} value={uxSettings.bgPatternOpacity ?? 1} onChange={(e) => updateUX('bgPatternOpacity', Number(e.target.value))} />
                    </div>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Pattern Scale</span><strong>{Math.round((uxSettings.bgPatternScale ?? 1) * 100)}%</strong></div>
                      <input aria-label="Pattern scale" type="range" min={0.6} max={2.0} step={0.05} value={uxSettings.bgPatternScale ?? 1} onChange={(e) => updateUX('bgPatternScale', Number(e.target.value))} />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* ---- SECTION 03: MOTION & FX ---- */}
            <div className="theme-section-card theme-section-motion">
              <h2><KineticText text="Motion & scrolling" step={0.06} /></h2>
              <p className="theme-card-hint">Buttery animations on desktop, native momentum on touch. If your computer asks sites to reduce motion, choose “Force smooth motion” below.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Motion mode</span><strong>{uxSettings.motionOverride === 'on' ? 'Forced on' : uxSettings.motionOverride === 'off' ? 'Forced off' : 'Automatic'}</strong></div>
                  <div className="ts-chip-row">
                    {[
                      { value: 'auto', label: 'Automatic' },
                      { value: 'on', label: 'Force smooth motion' },
                      { value: 'off', label: 'Always reduce' },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={`Motion mode: ${option.label}`}
                        className={(uxSettings.motionOverride || 'auto') === option.value ? 'preset-chip active' : 'preset-chip'}
                        onClick={() => {
                          commitUX((prev) => {
                            const next = { ...prev, motionOverride: option.value };
                            if (option.value === 'on') {
                              next.reducedMotion = false;
                              next.smoothScroll = true;
                              if (!Number(next.animSpeed)) next.animSpeed = 1;
                            }
                            return next;
                          });
                        }}
                      >{option.label}</button>
                    ))}
                  </div>
                  <p className="theme-card-hint">
                    {motionPauseReason(uxSettings, systemReducedMotion())
                      ? `Currently paused: ${motionPauseReason(uxSettings, systemReducedMotion())}`
                      : 'Motion is active. Changes apply immediately.'}
                  </p>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>PC Smooth Scrolling</span><strong>{uxSettings.smoothScroll !== false ? 'ON' : 'OFF'}</strong></div>
                  <button type="button" className={uxSettings.smoothScroll !== false ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('smoothScroll', uxSettings.smoothScroll === false)}> {uxSettings.smoothScroll !== false ? 'Enabled' : 'Disabled'} </button>
                  <p className="theme-card-hint">Mouse and trackpad only. Touch, reduced motion and animations-off always stay native — no scroll-jacking.</p>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>PC Scroll Ease</span><strong>{Number(uxSettings.scrollEase ?? 1).toFixed(1)}×</strong></div>
                  <input aria-label="PC scroll ease" type="range" min={0.6} max={1.5} step={0.1} value={Number(uxSettings.scrollEase ?? 1)} onChange={(e) => updateUX('scrollEase', Number(e.target.value))} />
                  <p className="theme-card-hint">Lower is crisper, higher glides longer. Applies instantly on desktop.</p>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Animation Speed</span>
                    <strong>{Number(uxSettings.animSpeed) <= 0 ? 'Off' : `${Number(uxSettings.animSpeed).toFixed(2)}×`}</strong>
                  </div>
                  <input
                    aria-label="Animation speed"
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={Number(uxSettings.animSpeed) || 0}
                    onChange={(e) => updateUX('animSpeed', Number(e.target.value))}
                  />
                  <div className="theme-slider-ticks"><span>Off</span><span>0.75×</span><span>1.5×</span></div>
                </div>
              </div>
            </div>

            <div className="theme-section-card theme-section-motion">
              <h2><KineticText text="Cursor aura & artwork" step={0.06} /></h2>
              <p className="theme-card-hint">Customize pointer ambient halo radius/color, hero artwork tint, and floating depth layers.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Cursor Glow Intensity</span>
                    <strong>{Math.round((uxSettings.cursorGlow ?? 0.24) * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.75}
                    step={0.02}
                    value={uxSettings.cursorGlow ?? 0.24}
                    onChange={(e) => updateUX('cursorGlow', Number(e.target.value))}
                  />
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head">
                    <span>Cursor Glow Radius</span>
                    <strong>{Math.round(uxSettings.cursorGlowSize ?? 280)}px</strong>
                  </div>
                  <input
                    aria-label="Cursor glow size"
                    type="range"
                    min={140}
                    max={460}
                    step={10}
                    value={uxSettings.cursorGlowSize ?? 280}
                    onChange={(e) => updateUX('cursorGlowSize', Number(e.target.value))}
                  />
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Cursor Glow Color</span><strong>{uxSettings.cursorGlowColor || 'Auto (Accent)'}</strong></div>
                  <div className="ts-chip-row" style={{ alignItems: 'center' }}>
                    <button
                      type="button"
                      className={!uxSettings.cursorGlowColor ? 'preset-chip active' : 'preset-chip'}
                      onClick={() => updateUX('cursorGlowColor', '')}
                    >
                      Match Accent
                    </button>
                    <input
                      type="color"
                      aria-label="Custom cursor glow color"
                      value={/^#[0-9a-fA-F]{6}$/.test(uxSettings.cursorGlowColor) ? uxSettings.cursorGlowColor : (theme.colors?.accent || '#38bdf8')}
                      onChange={(e) => updateUX('cursorGlowColor', e.target.value)}
                      style={{ width: 46, height: 34, padding: 0, border: '1px solid var(--border)', borderRadius: 8, background: 'none', cursor: 'pointer' }}
                    />
                  </div>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Hero &amp; artwork tint</span><strong>{Math.round((uxSettings.artTint ?? 0.96) * 100)}%</strong></div>
                  <input aria-label="Hero and artwork tint strength" type="range" min={0} max={1} step={0.02} value={uxSettings.artTint ?? 0.96} onChange={(e) => updateUX('artTint', Number(e.target.value))} />
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Artwork brightness</span><strong>{Math.round((uxSettings.artBrightness ?? 1) * 100)}%</strong></div>
                  <input aria-label="Artwork brightness" type="range" min={0.5} max={1.5} step={0.05} value={uxSettings.artBrightness ?? 1} onChange={(e) => updateUX('artBrightness', Number(e.target.value))} />
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Ambient depth objects</span><strong>{uxSettings.scrollScene !== false ? 'ON' : 'OFF'}</strong></div>
                  <button type="button" className={uxSettings.scrollScene !== false ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('scrollScene', uxSettings.scrollScene === false)}> {uxSettings.scrollScene !== false ? 'Enabled' : 'Disabled'} </button>
                  <p className="theme-card-hint">Floating background objects behind the heroes and sections.</p>
                </div>
              </div>
            </div>

            {/* ---- SECTION 04: ACCESSIBILITY ---- */}
            <div className="theme-section-card theme-section-access">
              <h2><KineticText text="Reading & accessibility" step={0.06} /></h2>
              <p className="theme-card-hint">Stored strictly on this device. Works harmoniously alongside any custom theme.</p>
              <div className="theme-sliders-list">
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Font Size</span></div>
                  <div className="ts-chip-row">
                    {FONT_SIZES.map((f) => (
                      <button key={f.value} type="button" className={uxSettings.fontSize === f.value ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('fontSize', f.value)}>{f.label}</button>
                    ))}
                  </div>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Colourblind Mode</span></div>
                  <div className="ts-chip-row">
                    {COLORBLIND_MODES.map((c) => (
                      <button key={c.value} type="button" className={uxSettings.colorblind === c.value ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('colorblind', c.value)}>{c.label}</button>
                    ))}
                  </div>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>High Contrast</span><strong>{uxSettings.highContrast ? 'ON' : 'OFF'}</strong></div>
                  <button type="button" className={uxSettings.highContrast ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('highContrast', !uxSettings.highContrast)}>{uxSettings.highContrast ? 'Enabled' : 'Disabled'}</button>
                </div>
                <div className="theme-slider-item">
                  <div className="theme-slider-head"><span>Accent Link Underlines</span><strong>{uxSettings.accentLinks ? 'ON' : 'OFF'}</strong></div>
                  <button type="button" className={uxSettings.accentLinks ? 'preset-chip active' : 'preset-chip'} onClick={() => updateUX('accentLinks', !uxSettings.accentLinks)}>{uxSettings.accentLinks ? 'Enabled' : 'Disabled'}</button>
                  <p className="theme-card-hint">Adds crisp accent underlines to inline article links across the Wiki and FAQ.</p>
                </div>
              </div>
            </div>

            {/* ---- SECTION 05: REWARDS & GENERATORS ---- */}
            <div className="theme-section-card theme-section-advanced">
              <h2><KineticText text="Harmony generators" step={0.06} /></h2>
              <p className="theme-card-hint">Generate cohesive palettes in one click using different color-theory algorithms.</p>
              <div className="theme-actions-bar">
                <button type="button" className="theme-btn primary" onClick={() => handleRandomHarmony('balanced')}>🎲 Golden Harmony</button>
                <button type="button" className="theme-btn" onClick={() => handleRandomHarmony('neon')}>⚡ Cyber Neon</button>
                <button type="button" className="theme-btn" onClick={() => handleRandomHarmony('mono')}>🌑 Monochrome Blend</button>
                <button type="button" className="theme-btn" onClick={() => handleRandomHarmony('light')}>☀️ Daylight Harmony</button>
              </div>
            </div>

            <div className="theme-section-card theme-section-advanced">
              <h2><KineticText text="Reward effects" step={0.06} /></h2>
              <p className="theme-card-hint">Special looks earned by completing achievement sets — still fully customizable. Team admins unlock everything.</p>
              <div className="theme-presets-grid">
                {REWARD_MODES.map((mode) => {
                  const allowed = isRewardAllowed(mode.id, rewardUnlocks);
                  const active = theme.rewards.mode === mode.id;
                  const remaining = allowed ? 0 : (rewardRemaining[mode.id] || 0);
                  return (
                    <button
                      type="button"
                      key={mode.id}
                      className={active ? 'preset-chip active' : 'preset-chip'}
                      onClick={() => handleRewardMode(mode)}
                      title={allowed ? mode.desc : mode.adminOnly ? 'Team admins only' : `Complete every ${mode.category} achievement (${remaining} to go)`}
                    >
                      <span>{mode.icon}</span>
                      <span>{mode.label}</span>
                      {!allowed && mode.id !== 'none' && (
                        <span className="reward-lock">{mode.adminOnly ? '🎩' : `🔒${remaining}`}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const mode = REWARD_MODES.find((m) => m.id === theme.rewards.mode);
                if (!mode || mode.id === 'none') return null;
                return (
                  <div className="theme-sliders-list" style={{ marginTop: 12 }}>
                    <p className="theme-card-hint" style={{ marginBottom: 8 }}>{mode.desc}</p>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head"><span>Reward Color</span><strong>{theme.rewards.color || mode.color}</strong></div>
                      <div className="ts-chip-row" style={{ alignItems: 'center' }}>
                        <input
                          type="color"
                          value={/^#[0-9a-fA-F]{6}$/.test(theme.rewards.color) ? theme.rewards.color : (mode.color || '#ffd166')}
                          onChange={(e) => handleRewardChange('color', e.target.value)}
                          style={{ width: 52, height: 32, padding: 0, border: '1px solid var(--border)', borderRadius: 8, background: 'none', cursor: 'pointer' }}
                        />
                        <button
                          type="button"
                          className="preset-chip"
                          onClick={() => handleRewardChange('color', theme.colors?.accent || mode.color || '#ffd166')}
                        >
                          Match Theme Accent
                        </button>
                      </div>
                    </div>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head">
                        <span>{mode.id === 'ballonomics' ? 'Texture Size' : 'Density'}</span>
                        <strong>{Math.round(theme.rewards.density * 100)}%</strong>
                      </div>
                      <input type="range" min={0} max={1} step={0.05} value={theme.rewards.density} onChange={(e) => handleRewardChange('density', Number(e.target.value))} />
                    </div>
                    <div className="theme-slider-item">
                      <div className="theme-slider-head">
                        <span>Intensity</span>
                        <strong>{Math.round(theme.rewards.intensity * 100)}%</strong>
                      </div>
                      <input type="range" min={0} max={1} step={0.05} value={theme.rewards.intensity} onChange={(e) => handleRewardChange('intensity', Number(e.target.value))} />
                    </div>
                    {mode.id === 'retro' && (
                      <div className="theme-slider-item">
                        <div className="theme-slider-head">
                          <span>Pixel Arcade Font</span>
                          <strong>{theme.rewards.pixelFont !== false ? '8-Bit ON' : 'Montserrat'}</strong>
                        </div>
                        <button
                          type="button"
                          className={theme.rewards.pixelFont !== false ? 'preset-chip active' : 'preset-chip'}
                          onClick={() => handleRewardChange('pixelFont', theme.rewards.pixelFont === false)}
                        >
                          {theme.rewards.pixelFont !== false ? 'Press Start 2P Active' : 'Switch to 8-bit Pixel Font'}
                        </button>
                      </div>
                    )}
                    {mode.particles && (
                      <div className="theme-slider-item">
                        <div className="theme-slider-head"><span>Particle Glyph</span></div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {PARTICLE_GLYPHS.map((g) => {
                            const effective = theme.rewards.glyph || (mode.id === 'admin' ? '👑' : mode.id === 'completionist' ? '✦' : '?');
                            return (
                              <button
                                type="button"
                                key={g}
                                className={effective === g ? 'preset-chip active' : 'preset-chip'}
                                onClick={() => handleRewardChange('glyph', g)}
                                style={{ fontSize: '1rem', padding: '4px 9px' }}
                              >
                                {g}
                              </button>
                            );
                          })}
                          <input
                            type="text"
                            value={theme.rewards.glyph}
                            placeholder="custom…"
                            maxLength={8}
                            onChange={(e) => handleRewardChange('glyph', e.target.value)}
                            style={{ width: 90, padding: '5px 9px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-elevated)', color: 'var(--text)', fontSize: '0.85rem' }}
                          />
                        </div>
                        <p className="theme-card-hint" style={{ margin: '6px 0 0' }}>Pick or type any emoji — particles get painted in your Reward Color.</p>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* ---- SECTION 06: VAULT & SHARE ---- */}
            <div className="theme-section-card theme-section-vault">
              <h2><KineticText text="Saved theme vault" step={0.06} /></h2>
              <p className="theme-card-hint">Bookmark your favorite custom combinations locally and switch between them anytime.</p>
              <div className="ts-vault-save">
                <input
                  type="text"
                  placeholder="Name this theme (e.g. Tournament Dark)…"
                  value={vaultName}
                  maxLength={40}
                  onChange={(e) => setVaultName(e.target.value)}
                />
                <button type="button" className="theme-btn primary" onClick={handleSaveToVault}>
                  💾 Save to Vault
                </button>
              </div>
              {vault.length === 0 ? (
                <p className="theme-card-hint">No saved themes yet. Tweak any colors above and save your first custom preset!</p>
              ) : (
                <div className="ts-vault-list">
                  {vault.map((entry) => (
                    <div key={entry.vaultId} className="ts-vault-item">
                      <div className="ts-vault-swatches">
                        <span style={{ background: entry.theme.colors.bg }} />
                        <span style={{ background: entry.theme.colors.bgCard }} />
                        <span style={{ background: entry.theme.colors.accent }} />
                        <span style={{ background: entry.theme.colors.youColor }} />
                      </div>
                      <div className="ts-vault-info">
                        <strong>{entry.theme.name}</strong>
                        <span>{entry.theme.colors.accent}</span>
                      </div>
                      <div className="ts-vault-actions">
                        <button
                          type="button"
                          className="theme-btn"
                          onClick={() => commitTheme({ ...entry.theme }, `Loaded "${entry.theme.name}" from Vault.`)}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="theme-btn danger"
                          onClick={() => handleDeleteVaultItem(entry.vaultId)}
                          aria-label={`Delete ${entry.theme.name}`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="theme-section-card theme-section-vault">
              <h2><KineticText text="Share, export & backup" step={0.06} /></h2>
              <p className="theme-card-hint">Copy shareable codes, raw CSS custom properties, or download/upload full studio `.json` backups.</p>
              <div className="theme-actions-bar">
                <button type="button" className="theme-btn primary" onClick={handleExportBase64}>
                  📋 Export Base64
                </button>
                <button type="button" className="theme-btn" onClick={handleExportJson}>
                  💾 Export JSON
                </button>
                <button type="button" className="theme-btn" onClick={handleExportCss}>
                  🎨 Export CSS Vars
                </button>
                <button type="button" className="theme-btn" onClick={handleDownloadFile}>
                  ⬇️ Download .json
                </button>
              </div>
              <div className="theme-import-box">
                <textarea
                  placeholder="Paste exported Base64 or JSON theme string here to import..."
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                />
                <div className="theme-actions-bar">
                  <button type="button" className="theme-btn" onClick={handleImport}>
                    📥 Import Theme Code
                  </button>
                  <button type="button" className="theme-btn" onClick={() => fileInputRef.current?.click()}>
                    📂 Upload .json File
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleUploadFile}
                    style={{ display: 'none' }}
                  />
                </div>
              </div>
              <div className="theme-actions-bar" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
                <button type="button" className="theme-btn danger" onClick={handleResetDefault}>
                  ⚡ Reset Colors
                </button>
                <button type="button" className="theme-btn danger" onClick={handleResetUX}>
                  Reset Surfaces &amp; UX
                </button>
                <button type="button" className="theme-btn danger" onClick={handleFullStudioReset}>
                  Full Studio Reset
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: INTERACTIVE MULTI-MODE LIVE PREVIEW SANDBOX */}
          <div className="theme-studio-preview">
            <div className="theme-section-card theme-section-preview">
              <div className="ts-preview-head">
                <h2>👀 Live Preview</h2>
                <div className="ts-preview-tabs" role="tablist" aria-label="Preview view">
                  {PREVIEW_TABS.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      className={previewMode === pt.id ? 'active' : ''}
                      onClick={() => setPreviewMode(pt.id)}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="theme-card-hint">Real components with your theme applied — updates as you tweak.</p>

              <div className="live-preview-box">
                {previewMode === 'showcase' && (
                  <>
                    <div style={{ background: 'var(--accent)', color: 'var(--accent-inverse)', padding: '10px 16px', borderRadius: 'var(--radius-pill)', fontWeight: 800, fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>⚡ LIVE BROADCAST: Global Market Update Live!</span>
                      <span style={{ background: 'rgba(0,0,0,0.2)', padding: '2px 8px', borderRadius: '999px', fontSize: '0.68rem' }}>NEW</span>
                    </div>
                    <div className="preview-badge-row">
                      <span className="badge filled">MYTHIC</span>
                      <span className="badge">DPS UNIT</span>
                      <span className="badge dim">Standard</span>
                      <button type="button" className="badge filled" style={{ border: 'none', cursor: 'pointer' }}>
                        Sample Action
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14 }}>
                      {actualUnits.mythic && <UnitValueCard unit={actualUnits.mythic} linkBase="/values/units/Mythics" />}
                    </div>
                  </>
                )}

                {previewMode === 'topbar' && (
                  <div className="ts-mini-header-wrap">
                    <div className={`ts-mini-header style-${uxSettings.headerStyle || 'dock'}`}>
                      <span className="ts-mini-brand">
                        <i style={{ background: 'var(--accent)' }} />
                        <b>APEX</b>
                      </span>
                      <span className="ts-mini-nav">
                        <span>WIKI</span>
                        <span className="active">VALUES</span>
                        <span>CALC</span>
                      </span>
                      <span className="ts-mini-utils">
                        <span className="ts-mini-btn">⌘K</span>
                        <span className="ts-mini-orb" style={{ background: 'var(--accent)' }} />
                      </span>
                    </div>
                    <p className="theme-card-hint" style={{ marginTop: 10 }}>
                      Active Top Bar: <strong>{HEADER_STYLES.find((h) => h.value === (uxSettings.headerStyle || 'dock'))?.label}</strong>
                      {' · '}Material: <strong>{SURFACE_STYLES.find((s) => s.value === (uxSettings.surfaceStyle || 'obsidian'))?.label}</strong>
                    </p>
                  </div>
                )}

                {previewMode === 'calculator' && (
                  <>
                    <div className="preview-calc-row">
                      <div>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-faint)', display: 'block', textTransform: 'uppercase' }}>YOU GIVE</span>
                        <span className="preview-side-you">2× {actualUnits.mythic?.name || 'Unit'} ({formatCompactNumber((actualUnits.mythic?.tradeValue || 1) * 2)})</span>
                      </div>
                      <span className="badge" style={{ borderColor: 'var(--success)', color: 'var(--success)' }}>YOU WIN (+500K)</span>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-faint)', display: 'block', textTransform: 'uppercase' }}>THEY GIVE</span>
                        <span className="preview-side-them">5× {actualUnits.legendary?.name || 'Unit'} ({formatCompactNumber((actualUnits.legendary?.tradeValue || 1) * 5)})</span>
                      </div>
                    </div>
                    {actualUnits.legendary && <UnitValueCard unit={actualUnits.legendary} linkBase="/values/units/Legendaries" />}
                  </>
                )}

                {previewMode === 'contrast' && (
                  <div className="ts-contrast-matrix">
                    {contrastScores.map((item) => {
                      const badge = contrastBadge(item.ratio);
                      return (
                        <div key={item.label} className="ts-contrast-card" style={{ background: item.bg, color: item.fg }}>
                          <div>
                            <small>{item.label}</small>
                            <strong>Sample Text Aa</strong>
                          </div>
                          <span className={`ts-contrast-pill ${badge.cls}`}>{item.ratio.toFixed(1)}:1 · {badge.grade}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
