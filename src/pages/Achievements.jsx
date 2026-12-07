import { useEffect, useState } from 'react';
import PageShell from '../components/PageShell';
import PageIntro from '../components/PageIntro';
import ThemeCutout from '../components/ThemeCutout';
import {
  getAchievements,
  getTieredAchievementGroups,
  getUnlockedCount,
  getTotalCount,
} from '../utils/achievements';
import achievementDecoration from '../assets/units/provided/autumnball.png';
import './Achievements.css';

export default function Achievements() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener('apex-achievement-unlocked', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('apex-achievement-unlocked', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  void tick;
  const achievements = getAchievements();
  const { tracks, standalone } = getTieredAchievementGroups();
  const unlocked = getUnlockedCount();
  const total = getTotalCount();
  const overallPct = total > 0 ? Math.round((unlocked / total) * 100) : 0;

  // Preserve category ordering from achievements list
  const categoryOrder = [...new Set(achievements.map((a) => a.category))];

  return (
    <PageShell sidebarTitle="" navTree={[]} showAds={false}>
      <PageIntro title="Achievements" cutoutVariant="king">
        <p>Track your progress across tiered challenges and unlock exclusive reward effects.</p>
        <div className="ach-summary">
          <ThemeCutout as="span" className="ach-summary-art" src={achievementDecoration} />
          <div className="ach-summary-stats">
            <div className="ach-summary-numbers">
              <span className="ach-summary-count">{unlocked}</span>
              <span className="ach-summary-sep">/</span>
              <span className="ach-summary-total">{total}</span>
              <span className="ach-summary-label">Unlocked ({overallPct}%)</span>
            </div>
            <div className="ach-summary-bar" role="progressbar" aria-valuenow={overallPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="ach-summary-fill" style={{ width: `${overallPct}%` }} />
            </div>
          </div>
        </div>
      </PageIntro>

      <div className="ach-page">
        {categoryOrder.map((cat) => {
          const catTracks = tracks.filter((t) => t.category === cat);
          const catStandalone = standalone.filter((a) => a.category === cat);
          if (!catTracks.length && !catStandalone.length) return null;

          return (
            <section key={cat} className="ach-category">
              <h2 className="ach-cat-title">{cat}</h2>

              {catTracks.length > 0 && (
                <div className="ach-tracks-grid">
                  {catTracks.map((track) => {
                    const pct = Math.round((track.rawCurrent / Math.max(1, track.nextGoal)) * 100);
                    return (
                      <article
                        key={track.id}
                        className={`ach-track-card${track.completed ? ' completed' : ''}${track.unlockedCount > 0 ? ' has-unlock' : ''}`}
                      >
                        <div className="ach-track-head">
                          <div className="ach-icon-wrap">
                            <span className="ach-icon">{track.icon}</span>
                            {track.completed && <span className="ach-check">✓</span>}
                          </div>
                          <div className="ach-track-meta">
                            <div className="ach-track-title-row">
                              <strong className="ach-name">{track.name}</strong>
                              <span className="ach-tier-badge">
                                {track.completed
                                  ? `Mastered (${track.totalTiers}/${track.totalTiers})`
                                  : track.currentTier
                                    ? `${track.currentTier.tierLabel} · Tier ${track.unlockedCount}/${track.totalTiers}`
                                    : `Tier 0/${track.totalTiers}`}
                              </span>
                            </div>
                            <p className="ach-desc">
                              {track.nextTier
                                ? `Next tier: ${track.nextTier.name} (${track.nextTier.tierLabel}) · ${track.nextTier.desc}`
                                : `All ${track.totalTiers} tiers completed.`}
                            </p>
                          </div>
                        </div>

                        <div className="ach-tier-pips" aria-label={`${track.name} tiers`}>
                          {track.tiers.map((tier) => (
                            <div
                              key={tier.id}
                              className={`ach-tier-pip${tier.isUnlocked ? ' unlocked' : ''}${track.nextTier?.id === tier.id ? ' next' : ''}`}
                              title={`${tier.tierLabel}: ${tier.name} (${tier.goal})`}
                            >
                              <span className="ach-pip-dot" />
                              <span className="ach-pip-label">{tier.tierLabel}</span>
                              <span className="ach-pip-goal">{tier.goal}</span>
                            </div>
                          ))}
                        </div>

                        <div className="ach-progress-wrap">
                          <div className="ach-progress-bar" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100}>
                            <div
                              className="ach-progress-fill"
                              style={{ width: `${Math.min(100, (track.rawCurrent / Math.max(1, track.nextGoal)) * 100)}%` }}
                            />
                            <span className="ach-progress-text">
                              {track.completed
                                ? `${track.rawCurrent}/${track.nextGoal} Complete`
                                : `${track.rawCurrent}/${track.nextGoal} toward ${track.nextTier.tierLabel} (${Math.min(100, pct)}%)`}
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {catStandalone.length > 0 && (
                <div className="ach-grid">
                  {catStandalone.map((ach) => {
                    const pct = Math.round(ach.progress * 100);
                    return (
                      <div
                        key={ach.id}
                        className={`ach-card ${ach.isUnlocked ? 'unlocked' : 'locked'}${ach.id === 'gen-completionist' ? ' ach-card-completionist' : ''}`}
                      >
                        <div className="ach-icon-wrap">
                          <span className="ach-icon">{ach.icon}</span>
                          {ach.isUnlocked && <span className="ach-check">✓</span>}
                        </div>
                        <div className="ach-info">
                          <div className="ach-card-head">
                            <span className="ach-name">{ach.name}</span>
                            <span className="ach-pct-pill">{pct}%</span>
                          </div>
                          <span className="ach-desc">{ach.desc}</span>
                          <div className="ach-progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                            <div className="ach-progress-fill" style={{ width: `${pct}%` }} />
                            <span className="ach-progress-text">{ach.current}/{ach.goal}</span>
                          </div>
                          {ach.isUnlocked && ach.unlockedAt && (
                            <span className="ach-unlocked-date">
                              Unlocked {new Date(ach.unlockedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </PageShell>
  );
}
