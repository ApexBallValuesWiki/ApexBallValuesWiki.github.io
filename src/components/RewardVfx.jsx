import { useEffect, useMemo, useRef, useState } from 'react';
import { loadTheme } from '../config/theme';
import { getUnlockedRewards, isRewardAllowed } from '../utils/themeUnlocks';
import './RewardVfx.css';

// ============================================================================
// REWARD VFX — hardware-friendly, sprite-cached reward layers.
// Every particle renderer pre-bakes offscreen sprites ONCE on mount/change so
// the requestAnimationFrame loop only executes fast ctx.drawImage() blits (zero
// per-frame ctx.shadowBlur or ctx.fillText). Money Grid uses a single 420x420
// offscreen tile repeated via CSS background-image instead of a full-screen
// 68 MB canvas buffer.
// ============================================================================

function currentRewardState(themeFromEvent) {
  const theme = themeFromEvent || loadTheme();
  const unlocks = getUnlockedRewards();
  const mode = isRewardAllowed(theme.rewards.mode, unlocks) ? theme.rewards.mode : 'none';
  return { theme, unlocks, mode };
}

function readSpeedSettings() {
  try {
    const ux = JSON.parse(localStorage.getItem('apex-ux-settings-v1') || '{}');
    const speed = Number(ux.animSpeed);
    const motionOff = Number.isFinite(speed) && speed <= 0;
    const osReduce = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const override = ux.motionOverride;
    const animate = override === 'on' || (override !== 'off' && !osReduce && !ux.reducedMotion && !motionOff);
    return {
      animate,
      speed: Number.isFinite(speed) && speed > 0 ? Math.min(1.5, Math.max(0.25, speed)) : 1,
    };
  } catch {
    return { animate: true, speed: 1 };
  }
}

function parseHexRgb(color, fallback = [255, 215, 106]) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(color || '').trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
}

const EMOJI_FONT = 'system-ui, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

function buildSparkleSprite(rgb, size = 36) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const half = size / 2;
  const [r, g, b] = rgb;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.98)');
  grad.addColorStop(0.26, `rgba(${r},${g},${b},0.85)`);
  grad.addColorStop(0.6, `rgba(${r},${g},${b},0.2)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point star flare
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  const arm = half * 0.85;
  const waist = half * 0.14;
  ctx.moveTo(half, half - arm);
  ctx.lineTo(half + waist, half - waist);
  ctx.lineTo(half + arm, half);
  ctx.lineTo(half + waist, half + waist);
  ctx.lineTo(half, half + arm);
  ctx.lineTo(half - waist, half + waist);
  ctx.lineTo(half - arm, half);
  ctx.lineTo(half - waist, half - waist);
  ctx.closePath();
  ctx.fill();
  return c;
}

function buildKnowledgeQuestionSprite(rgb, intensity = 0.5, size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const cx = size / 2;
  const cy = size / 2;
  const [r, g, b] = rgb;

  // Soft outer radial aura baked once (zero runtime shadowBlur)
  const halo = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.48);
  halo.addColorStop(0, `rgba(${r},${g},${b},${0.34 + intensity * 0.22})`);
  halo.addColorStop(0.55, `rgba(${r},${g},${b},${0.12 + intensity * 0.08})`);
  halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Geometric orbital knowledge ring
  ctx.save();
  ctx.strokeStyle = `rgba(${r},${g},${b},0.32)`;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Inner subtle crest circle
  ctx.strokeStyle = `rgba(${r},${g},${b},0.18)`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.25, 0, Math.PI * 2);
  ctx.stroke();

  // Bespoke sculpted geometric "?" glyph with luminous terminal orb
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer glow stroke pass
  ctx.strokeStyle = `rgba(${r},${g},${b},0.48)`;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.08, size * 0.115, Math.PI * 0.92, Math.PI * 0.24);
  ctx.quadraticCurveTo(cx + size * 0.09, cy + size * 0.025, cx, cy + size * 0.075);
  ctx.stroke();

  // Crisp bright core stroke
  const ink = ctx.createLinearGradient(cx - 18, cy - 32, cx + 18, cy + 28);
  ink.addColorStop(0, '#ffffff');
  ink.addColorStop(0.45, `rgb(${r},${g},${b})`);
  ink.addColorStop(1, `rgba(${r},${g},${b},0.92)`);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.08, size * 0.115, Math.PI * 0.92, Math.PI * 0.24);
  ctx.quadraticCurveTo(cx + size * 0.09, cy + size * 0.025, cx, cy + size * 0.075);
  ctx.stroke();

  // Glowing question terminal diamond/orb
  ctx.fillStyle = `rgba(${r},${g},${b},0.45)`;
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.175, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.175, 4.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return c;
}

function buildTextGlyphSprite(glyph, rgb, intensity = 0.5, size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const cx = size / 2;
  const cy = size / 2;
  const [r, g, b] = rgb;
  const isEmoji = /\p{Extended_Pictographic}/u.test(glyph);

  const halo = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.46);
  halo.addColorStop(0, `rgba(${r},${g},${b},${0.32 + intensity * 0.2})`);
  halo.addColorStop(0.6, `rgba(${r},${g},${b},0.08)`);
  halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.font = `800 ${Math.round(size * 0.44)}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = `rgb(${r},${g},${b})`;
  ctx.shadowBlur = 14;
  if (!isEmoji) ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillText(glyph, cx, cy + 2);
  ctx.shadowBlur = 0;
  if (!isEmoji) {
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.fillText(glyph, cx, cy + 2);
  }
  return c;
}

export default function RewardVfx() {
  const [state, setState] = useState(() => currentRewardState());

  useEffect(() => {
    const refresh = (event) => {
      const detail = event && event.detail;
      const next = currentRewardState(detail && detail.rewards ? detail : null);
      setState((prev) => {
        if (
          prev.mode === next.mode
          && prev.theme?.rewards?.color === next.theme?.rewards?.color
          && prev.theme?.rewards?.density === next.theme?.rewards?.density
          && prev.theme?.rewards?.intensity === next.theme?.rewards?.intensity
          && prev.theme?.rewards?.glyph === next.theme?.rewards?.glyph
          && prev.theme?.rewards?.pixelFont === next.theme?.rewards?.pixelFont
        ) {
          return prev;
        }
        return next;
      });
    };
    window.addEventListener('apex-theme-updated', refresh);
    window.addEventListener('apex-ux-updated', refresh);
    window.addEventListener('apex-achievement-unlocked', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('apex-theme-updated', refresh);
      window.removeEventListener('apex-ux-updated', refresh);
      window.removeEventListener('apex-achievement-unlocked', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const { theme, mode } = state;
  const rewards = theme.rewards;
  const effectiveColor = rewards.color || theme.colors?.accent || '#f7d060';

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reward = mode;
    root.dataset.retroFont = mode === 'retro' && rewards.pixelFont !== false ? 'on' : 'off';
    root.style.setProperty('--reward-color', effectiveColor);
    const [r, g, b] = parseHexRgb(effectiveColor);
    root.style.setProperty('--reward-glow', `rgba(${r}, ${g}, ${b}, 0.45)`);
    root.style.setProperty('--reward-density', String(rewards.density));
    root.style.setProperty('--reward-intensity', String(rewards.intensity));
    return () => {
      delete root.dataset.reward;
      delete root.dataset.retroFont;
    };
  }, [mode, effectiveColor, rewards.density, rewards.intensity, rewards.pixelFont]);

  const glyph = (rewards.glyph || '').trim();

  return (
    <>
      {mode === 'knowledge' && (
        <KnowledgeFloat
          color={rewards.color}
          glyph={glyph || '?'}
          density={rewards.density}
          intensity={rewards.intensity}
        />
      )}
      {mode === 'admin' && (
        <PrestigeRain
          color={rewards.color || '#ffd76a'}
          glyph={glyph || '👑'}
          density={rewards.density}
          intensity={rewards.intensity}
        />
      )}
      {mode === 'ballonomics' && (
        <MoneyGrid
          color={rewards.color}
          density={rewards.density}
          intensity={rewards.intensity}
        />
      )}
      {mode === 'completionist' && (
        <>
          <div className="reward-completionist-aura" aria-hidden="true" />
          <CompletionistGold
            color={effectiveColor}
            glyph={glyph || '✦'}
            density={rewards.density}
            intensity={rewards.intensity}
          />
        </>
      )}
      {(mode === 'premium' || mode === 'admin') && (
        <div className={mode === 'admin' ? 'reward-aurora admin' : 'reward-aurora'} aria-hidden="true" />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// KNOWLEDGE RISE — pre-baked custom "?" sigil + star sparkle blits (<0.4ms)
// ---------------------------------------------------------------------------
function KnowledgeFloat({ color, glyph, density, intensity }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let { animate, speed } = readSpeedSettings();
    let raf = 0;
    let alive = true;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const rgb = parseHexRgb(color, [124, 255, 69]);

    const mainSprite = glyph === '?'
      ? buildKnowledgeQuestionSprite(rgb, intensity, 128)
      : buildTextGlyphSprite(glyph, rgb, intensity, 128);
    const sparkSprite = buildSparkleSprite(rgb, 36);

    function resize() {
      canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    }
    resize();

    const glyphCount = Math.round(7 + density * 17);
    const sparkleCount = Math.round(14 + density * 34);
    const alphaBase = 0.22 + intensity * 0.44;

    const glyphs = Array.from({ length: glyphCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 26 + Math.random() * 28,
      speed: 11 + Math.random() * 17,
      sway: Math.random() * Math.PI * 2,
      swayAmp: 7 + Math.random() * 13,
      swaySpeed: 0.26 + Math.random() * 0.48,
      rot: (Math.random() - 0.5) * 0.35,
      rotSpeed: (Math.random() - 0.5) * 0.24,
      alpha: alphaBase * (0.55 + Math.random() * 0.45),
    }));
    const sparkles = Array.from({ length: sparkleCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 6 + Math.random() * 9,
      speed: 6 + Math.random() * 11,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.35 + Math.random() * 0.55,
      alpha: alphaBase * (0.35 + Math.random() * 0.45),
      twinkle: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.0 + Math.random() * 1.5,
    }));

    const start = performance.now();
    let last = 0;

    function frame(now) {
      raf = 0;
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) * speed : 0.016;
      last = now;
      const fade = Math.min(1, (now - start) / 700);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < glyphs.length; i += 1) {
        const g = glyphs[i];
        if (animate) {
          g.y -= (g.speed / height) * dpr * dt * 1.25;
          g.sway += g.swaySpeed * dt;
          g.rot += g.rotSpeed * dt;
          if (g.y < -0.09) { g.y = 1.09; g.x = Math.random(); }
        }
        const px = g.x * width + Math.sin(g.sway) * g.swayAmp * dpr;
        const py = g.y * height;
        const drawSize = g.size * dpr;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.sin(g.rot) * 0.16);
        ctx.globalAlpha = g.alpha * fade;
        ctx.drawImage(mainSprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      }

      for (let i = 0; i < sparkles.length; i += 1) {
        const s = sparkles[i];
        if (animate) {
          s.y -= (s.speed / height) * dpr * dt * 1.25;
          s.sway += s.swaySpeed * dt;
          s.twinkle += s.twinkleSpeed * dt;
          if (s.y < -0.06) { s.y = 1.06; s.x = Math.random(); }
        }
        const px = s.x * width + Math.sin(s.sway) * 8 * dpr;
        const py = s.y * height;
        const drawSize = s.size * dpr * (0.85 + 0.25 * Math.sin(s.twinkle));
        ctx.globalAlpha = s.alpha * (0.55 + 0.45 * Math.sin(s.twinkle)) * fade;
        ctx.drawImage(sparkSprite, px - drawSize * 0.5, py - drawSize * 0.5, drawSize, drawSize);
      }
      ctx.globalAlpha = 1;
      if (animate && !document.hidden) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const onUx = () => {
      const next = readSpeedSettings();
      animate = next.animate;
      speed = next.speed;
      if (animate && !document.hidden && alive && !raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      } else if (!animate) {
        last = 0;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        requestAnimationFrame(frame);
      }
    };
    const onVisible = () => {
      if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
      else if (!document.hidden && animate && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    window.addEventListener('resize', resize);
    window.addEventListener('apex-ux-updated', onUx);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('apex-ux-updated', onUx);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [color, glyph, density, intensity]);

  return <canvas ref={canvasRef} className="reward-float-canvas" aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// PRESTIGE RAIN (APEX Team) — sprite-cached downward rain + custom glyph
// ---------------------------------------------------------------------------
function PrestigeRain({ color, glyph, density, intensity }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let { animate, speed } = readSpeedSettings();
    let raf = 0;
    let alive = true;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const rgb = parseHexRgb(color, [255, 215, 106]);

    const glyphSprite = buildTextGlyphSprite(glyph, rgb, intensity, 96);
    const sparkSprite = buildSparkleSprite(rgb, 28);

    function resize() {
      canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    }
    resize();

    const count = Math.round(18 + density * 60);
    const alphaBase = 0.24 + intensity * 0.5;
    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      size: i % 5 === 0 ? (20 + Math.random() * 14) : (6 + Math.random() * 8),
      speed: 44 + Math.random() * 76,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.4 + Math.random() * 1.1,
      alpha: alphaBase * (0.5 + Math.random() * 0.5),
      isGlyph: i % 5 === 0,
    }));

    const start = performance.now();
    let last = 0;

    function frame(now) {
      raf = 0;
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) * speed : 0.016;
      last = now;
      const fade = Math.min(1, (now - start) / 650);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (animate) {
          p.y += (p.speed / height) * dpr * dt;
          p.sway += p.swaySpeed * dt;
          if (p.y > 1.07) { p.y = -0.07; p.x = Math.random(); }
        }
        const px = (p.x + Math.sin(p.sway) * 0.012) * width;
        const py = p.y * height;
        const drawSize = p.size * dpr;
        ctx.globalAlpha = p.alpha * fade;
        const sprite = p.isGlyph ? glyphSprite : sparkSprite;
        ctx.drawImage(sprite, px - drawSize * 0.5, py - drawSize * 0.5, drawSize, drawSize);
      }
      ctx.globalAlpha = 1;
      if (animate && !document.hidden) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const onUx = () => {
      const next = readSpeedSettings();
      animate = next.animate;
      speed = next.speed;
      if (animate && !document.hidden && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    const onVisible = () => {
      if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
      else if (!document.hidden && animate && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    window.addEventListener('resize', resize);
    window.addEventListener('apex-ux-updated', onUx);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('apex-ux-updated', onUx);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [color, glyph, density, intensity]);

  return <canvas ref={canvasRef} className="reward-rain-canvas" aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// COMPLETIONIST RADIANCE — customizable dense diamond dust, sparkles & sigils
// painted dynamically in the user's Reward Color + Theme accent
// ---------------------------------------------------------------------------
function CompletionistGold({ color, glyph, density, intensity }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let { animate, speed } = readSpeedSettings();
    let raf = 0;
    let alive = true;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const [r, g, b] = parseHexRgb(color, [247, 208, 96]);
    const highlightRgb = [Math.min(255, r + 42), Math.min(255, g + 42), Math.min(255, b + 42)];
    const deepRgb = [
      Math.max(0, Math.round(r * 0.72)),
      Math.max(0, Math.round(g * 0.68)),
      Math.max(0, Math.round(b * 0.6)),
    ];

    const primarySpark = buildSparkleSprite(highlightRgb, 38);
    const secondaryDust = buildSparkleSprite(deepRgb, 26);
    const crownSigil = buildTextGlyphSprite(glyph || '✦', [r, g, b], Math.max(0.75, intensity), 96);

    function resize() {
      canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    }
    resize();

    const count = Math.round(64 + density * 108);
    const baseAlpha = 0.36 + intensity * 0.44;
    const motes = Array.from({ length: count }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      size: i % 5 === 0 ? (17 + Math.random() * 14) : (6 + Math.random() * 11),
      vy: 10 + Math.random() * 20,
      vx: (Math.random() - 0.5) * 8,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.7 + Math.random() * 1.5,
      alpha: baseAlpha * (0.5 + Math.random() * 0.5),
      kind: i % 5 === 0 ? 2 : (i % 2),
    }));

    const start = performance.now();
    let last = 0;

    function frame(now) {
      raf = 0;
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) * speed : 0.016;
      last = now;
      const fade = Math.min(1, (now - start) / 650);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < motes.length; i += 1) {
        const m = motes[i];
        if (animate) {
          m.y -= (m.vy / height) * dpr * dt * 1.18;
          m.x += (m.vx / width) * dpr * dt;
          m.phase += m.phaseSpeed * dt;
          if (m.y < -0.06) { m.y = 1.06; m.x = Math.random(); }
          if (m.x < -0.05) m.x = 1.05;
          if (m.x > 1.05) m.x = -0.05;
        }
        const px = m.x * width + Math.sin(m.phase) * 7 * dpr;
        const py = m.y * height;
        const pulse = 0.78 + 0.24 * Math.sin(m.phase * 1.4);
        const drawSize = m.size * dpr * pulse;
        ctx.globalAlpha = m.alpha * (0.65 + 0.35 * Math.sin(m.phase)) * fade;
        const sprite = m.kind === 2 ? crownSigil : (m.kind === 1 ? primarySpark : secondaryDust);
        ctx.drawImage(sprite, px - drawSize * 0.5, py - drawSize * 0.5, drawSize, drawSize);
      }
      ctx.globalAlpha = 1;
      if (animate && !document.hidden) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const onUx = () => {
      const next = readSpeedSettings();
      animate = next.animate;
      speed = next.speed;
      if (animate && !document.hidden && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    const onVisible = () => {
      if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
      else if (!document.hidden && animate && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    window.addEventListener('resize', resize);
    window.addEventListener('apex-ux-updated', onUx);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('apex-ux-updated', onUx);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [color, glyph, density, intensity]);

  return <canvas ref={canvasRef} className="reward-float-canvas reward-completionist-canvas" aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// MONEY GRID (Ballonomics) — single 420x420 tiled pattern (<700 KB vs 68 MB)
// drawn once to a tiny pattern tile and composited cleanly with translate3d,
// paired with demand-only interactive click burst sparks (zero idle CPU).
// ---------------------------------------------------------------------------
const GRID = 140;
const TILE_CELLS = 3;
const TILE_PX = GRID * TILE_CELLS; // 420px seamless tile

function buildMoneyTileUrl(color, density, intensity) {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = TILE_PX;
  canvas.height = TILE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const [r, g, b] = parseHexRgb(color, [255, 217, 77]);
  const rgba = (a) => `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, a))})`;
  const baseAlpha = 0.34 + intensity * 0.58;
  const chance = 0.24 + density * 0.56;

  const hash = (x, y) => {
    let h = ((x + 17) * 73856093) ^ ((y + 31) * 19349663);
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };

  function drawCoin(cx, cy, s, a) {
    // Subtle cell aura
    const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 1.8);
    aura.addColorStop(0, rgba(a * 0.2));
    aura.addColorStop(1, rgba(0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Outer & embossed coin rings
    ctx.strokeStyle = rgba(a * 0.95);
    ctx.lineWidth = Math.max(1.2, s * 0.11);
    ctx.beginPath();
    ctx.arc(cx, cy, s, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = rgba(a * 0.52);
    ctx.lineWidth = Math.max(1, s * 0.065);
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.66, 0, Math.PI * 2);
    ctx.stroke();

    // Inner currency diamond emblem
    const d = s * 0.34;
    ctx.strokeStyle = rgba(a * 0.88);
    ctx.lineWidth = Math.max(1, s * 0.075);
    ctx.beginPath();
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d * 0.72, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d * 0.72, cy);
    ctx.closePath();
    ctx.stroke();

    // Rim glint
    ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.55})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.84, -2.5, -1.75);
    ctx.stroke();
  }

  function drawGem(cx, cy, s, a) {
    const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 1.9);
    aura.addColorStop(0, rgba(a * 0.22));
    aura.addColorStop(1, rgba(0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 1.9, 0, Math.PI * 2);
    ctx.fill();

    const w = s * 1.05;
    const h = s * 1.24;
    ctx.fillStyle = rgba(a * 0.08);
    ctx.strokeStyle = rgba(a * 0.95);
    ctx.lineWidth = Math.max(1.2, s * 0.1);
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.5);
    ctx.lineTo(cx + w * 0.5, cy - h * 0.12);
    ctx.lineTo(cx + w * 0.32, cy + h * 0.5);
    ctx.lineTo(cx - w * 0.32, cy + h * 0.5);
    ctx.lineTo(cx - w * 0.5, cy - h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp crown facets
    ctx.strokeStyle = rgba(a * 0.58);
    ctx.lineWidth = Math.max(0.9, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, cy - h * 0.12);
    ctx.lineTo(cx - w * 0.18, cy - h * 0.24);
    ctx.lineTo(cx + w * 0.18, cy - h * 0.24);
    ctx.lineTo(cx + w * 0.5, cy - h * 0.12);
    ctx.moveTo(cx - w * 0.18, cy - h * 0.24);
    ctx.lineTo(cx - w * 0.12, cy + h * 0.5);
    ctx.moveTo(cx + w * 0.18, cy - h * 0.24);
    ctx.lineTo(cx + w * 0.12, cy + h * 0.5);
    ctx.stroke();

    // Top-left facet star glint
    ctx.fillStyle = `rgba(255,255,255,${a * 0.72})`;
    ctx.beginPath();
    ctx.arc(cx - w * 0.18, cy - h * 0.24, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle corner intersection ticks synced to the 140px grid
  ctx.strokeStyle = rgba(baseAlpha * 0.22);
  ctx.lineWidth = 1;
  for (let iy = 0; iy < TILE_CELLS; iy += 1) {
    for (let ix = 0; ix < TILE_CELLS; ix += 1) {
      const gx = ix * GRID;
      const gy = iy * GRID;
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, gy + 0.5);
      ctx.lineTo(gx + 7, gy + 0.5);
      ctx.moveTo(gx + 0.5, gy + 0.5);
      ctx.lineTo(gx + 0.5, gy + 7);
      ctx.stroke();

      const h = hash(ix, iy);
      if (h > chance) continue;
      const cx = (ix + 0.5) * GRID;
      const cy = (iy + 0.5) * GRID;
      const a = baseAlpha * (0.48 + h * 0.52);
      const s = 11 + h * 6.5;
      if ((ix + iy) % 2 === 0) drawCoin(cx, cy, s, a);
      else drawGem(cx, cy, s, a);
    }
  }

  return canvas.toDataURL('image/png');
}

function MoneyGrid({ color, density, intensity }) {
  const tileUrl = useMemo(() => buildMoneyTileUrl(color, density, intensity), [color, density, intensity]);
  const [bursts, setBursts] = useState([]);

  // Lightweight demand-only click glints: spawns only on click and expires in 650ms (no RAF!)
  useEffect(() => {
    const onPointerDown = (event) => {
      const { animate } = readSpeedSettings();
      if (!animate) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const x = Math.round(event.clientX);
      const y = Math.round(event.clientY);
      setBursts((prev) => [...prev.slice(-4), { id, x, y }]);
      window.setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 650);
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  return (
    <>
      <div
        className="reward-money-grid"
        aria-hidden="true"
        style={tileUrl ? { backgroundImage: `url(${tileUrl})` } : undefined}
      />
      {bursts.length > 0 && (
        <div className="reward-money-bursts" aria-hidden="true">
          {bursts.map((b) => (
            <span key={b.id} className="reward-money-ripple" style={{ left: b.x, top: b.y }} />
          ))}
        </div>
      )}
    </>
  );
}
