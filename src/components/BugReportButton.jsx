import { NavLink } from 'react-router-dom';
import { useFloatingDrag } from '../hooks/useFloatingDrag';
import './BugReportButton.css';

export default function BugReportButton() {
  const { ref, style, dragging, isCustomPosition, dragHandlers } = useFloatingDrag('bug-report');

  return (
    <NavLink
      ref={ref}
      to="/bug-report"
      style={style}
      data-tutorial-target="bug-report-btn"
      className={({ isActive }) => `global-bug-report${isActive ? ' active' : ''}${dragging ? ' is-dragging' : ''}`}
      aria-label="Report a bug (drag to move, double-click to reset position)"
      title={isCustomPosition ? 'Report a bug (drag to move · double-click to reset)' : 'Report a bug (drag to move)'}
      {...dragHandlers}
    >
      <span className="global-bug-report-grip" aria-hidden="true">⋮⋮</span>
      <span className="global-bug-report-icon" aria-hidden="true">!</span>
      <span>Report Bug</span>
    </NavLink>
  );
}
