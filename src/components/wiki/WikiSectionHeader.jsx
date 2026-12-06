import { Link } from 'react-router-dom';
import ThemeCutout from '../ThemeCutout';
import KineticText from '../KineticText';
import './WikiSectionHeader.css';

/**
 * Unified top panel for every WIKI / Values subsection (Items & Gear, Skins,
 * Maps, Reforges, Crates, etc.) matching the Values / WIKI unit header panel.
 */
export default function WikiSectionHeader({
  eyebrow = 'WIKI',
  eyebrowTo = '/wiki',
  title,
  subtitle = null,
  count = null,
  countLabel = 'entries',
  accent = '#a7b0bd',
  crumbTo = null,
  crumbParent = null,
  actions = null,
  art = null,
  cutoutVariant = null,
}) {
  return (
    <header className="wsh" style={{ '--wsh-accent': accent }}>
      {(art || cutoutVariant) && (
        <ThemeCutout
          as="div"
          src={art || undefined}
          variant={cutoutVariant || undefined}
          floating
          tintColor={accent}
          className="wsh-cutout"
        />
      )}
      <div className="wsh-text">
        <p className="wsh-crumb">
          <Link to={eyebrowTo}>{eyebrow}</Link>
          {crumbParent && (
            <>
              <span aria-hidden="true"> / </span>
              {crumbTo ? <Link to={crumbTo}>{crumbParent}</Link> : <span>{crumbParent}</span>}
            </>
          )}
          <span aria-hidden="true"> / </span>
          <span>{title}</span>
        </p>
        <div className="wsh-title-row">
          <span className="wsh-dot" aria-hidden="true" />
          <KineticText as="h1" text={title} />
        </div>
        {(count != null || subtitle) && (
          <p className="wsh-sub">
            {count != null ? `${count} ${countLabel}` : ''}
            {count != null && subtitle ? ' · ' : ''}
            {subtitle || ''}
          </p>
        )}
      </div>
      {actions && <div className="wsh-actions">{actions}</div>}
    </header>
  );
}
