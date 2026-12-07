import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CHANGELOG, TAG_META } from '../data/changelog';
import { fetchUpdateLogs } from '../utils/apexClient';
import './Changelog.css';
import KineticText from '../components/KineticText';

// ============================================================================
// Changelog — "What's new on APEX". Merges live team update logs from the
// worker with any bundled entries, newest first.
// ============================================================================

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  animate: (delay = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.35, delay } }),
};

function fmtDate(iso) {
  if (!iso) return 'Recent';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Recent';
}

export default function Changelog() {
  const [liveEntries, setLiveEntries] = useState([]);

  useEffect(() => {
    let alive = true;
    fetchUpdateLogs()
      .then((rows) => { if (alive && Array.isArray(rows)) setLiveEntries(rows); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const entries = useMemo(() => {
    const merged = [...liveEntries, ...CHANGELOG];
    return merged.sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')));
  }, [liveEntries]);

  return (
    <main className="changelog-page">
      <motion.section className="changelog-hero" variants={fadeUp} initial="initial" animate="animate">
        <p className="crumb">APEX / CHANGELOG</p>
        <KineticText as="h1" text="What's new on APEX" />
        <p className="changelog-sub">
          Non-technical site updates, new features, visual polish, and fixes — newest first.
          Daily market value adjustments live on the Values pages.
        </p>
      </motion.section>

      <div className="changelog-timeline">
        {entries.length === 0 && (
          <article className="changelog-entry card">
            <h2>Everything is up to date</h2>
            <p className="changelog-sub" style={{ margin: '6px 0 0' }}>
              Player-friendly update notes will appear here whenever new site improvements go live.
            </p>
          </article>
        )}
        {entries.map((entry, i) => {
          const tag = TAG_META[entry.tag] || TAG_META.site;
          return (
            <motion.article
              key={entry.id || `${entry.date}-${entry.title}`}
              className="changelog-entry card"
              variants={fadeUp}
              initial="initial"
              animate="animate"
              custom={Math.min(i * 0.05, 0.4)}
            >
              <div className="changelog-entry-head">
                <span className="changelog-date">{fmtDate(entry.date)}</span>
                <span className="changelog-tag" style={{ color: tag.color, borderColor: `color-mix(in srgb, ${tag.color} 45%, transparent)`, background: `color-mix(in srgb, ${tag.color} 12%, transparent)` }}>
                  {tag.label}
                </span>
                {entry.version && <span className="changelog-version">{entry.version}</span>}
              </div>
              <h2>{entry.title}</h2>
              {entry.summary && <p style={{ margin: '0 0 8px', color: 'var(--text-dim)', fontSize: '0.92rem' }}>{entry.summary}</p>}
              {Array.isArray(entry.items) && entry.items.length > 0 && (
                <ul>
                  {entry.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </motion.article>
          );
        })}
      </div>
    </main>
  );
}
