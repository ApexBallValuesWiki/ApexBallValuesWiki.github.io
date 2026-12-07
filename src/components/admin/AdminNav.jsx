import { useEffect, useState } from 'react';
import CoolIcon from '../CoolIcon';
import './AdminNav.css';

/**
 * Admin sidebar with real dropdown menus (2026-11-12). Every group is a
 * collapsible menu; the group that owns the active view starts open. Nothing
 * is hidden — a closed group still shows its label, count and chevron.
 */
export const ADMIN_NAV_GROUPS = [
  {
    id: 'start',
    icon: '🏠',
    label: 'Start here',
    items: [
      { id: 'dashboard', icon: '📊', label: 'Dashboard' },
      { id: 'logs', icon: '📈', label: 'Logs & Info' },
    ],
  },
  {
    id: 'editors',
    icon: '✍️',
    label: 'Editors',
    // TWO editors, nothing else (operator, rev 9: "I want only WIKI AND VALUE
    // EDITORS and every other editor merged into them"). Units, artifacts,
    // gamepasses, currencies, items, crates, materials, maps, skins, traits and
    // the "create anything" form all live behind the family switch INSIDE these
    // two screens — same components, same KV lanes, one place to work.
    items: [
      { id: 'values', icon: '💰', label: 'Values Editor', tool: 'values' },
      { id: 'wiki', icon: '📖', label: 'WIKI Editor', tool: 'units' },
    ],
  },
  {
    id: 'community',
    icon: '💬',
    label: 'Community',
    items: [
      { id: 'bugs', icon: '🐛', label: 'Bug Reports', roles: ['owner', 'admin'] },
      { id: 'announcements', icon: '📢', label: 'Announcements', roles: ['owner', 'admin'] },
      { id: 'bot', icon: '🤖', label: 'Bot Dashboard', roles: ['owner', 'admin'] },
    ],
  },
];

export function adminGroupFor(view) {
  const group = ADMIN_NAV_GROUPS.find((g) => g.items.some((item) => item.id === view));
  return group?.id || 'start';
}

export default function AdminNav({ activeView, setActiveView, setActiveTool, role, wikiAllowed }) {
  const [openGroups, setOpenGroups] = useState(() => [adminGroupFor(activeView)]);

  // Opening a view from the top bar / dashboard should reveal its menu.
  useEffect(() => {
    const group = adminGroupFor(activeView);
    setOpenGroups((prev) => (prev.includes(group) ? prev : [...prev, group]));
  }, [activeView]);

  const toggle = (id) => setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));

  return (
    <nav className="admin-sidebar admin-nav" aria-label="Admin sections">
        <div className="admin-sidebar-eyebrow">
          <small>Control room</small>
          <strong>Apex Admin</strong>
        </div>
      {ADMIN_NAV_GROUPS.map((group) => {
        const items = group.items.filter((item) => {
          if (item.roles && !item.roles.includes(role)) return false;
          if (item.id === 'create' && !wikiAllowed) return false;
          return true;
        });
        if (!items.length) return null;
        const open = openGroups.includes(group.id);
        const hasActive = items.some((item) => item.id === activeView);
        return (
          <div key={group.id} className={`admin-nav-group${open ? ' open' : ''}${hasActive ? ' has-active' : ''}`}>
            <button
              type="button"
              className="admin-nav-group-btn"
              aria-expanded={open}
              aria-controls={`admin-nav-${group.id}`}
              onClick={() => toggle(group.id)}
            >
              <span className="admin-nav-group-icon" aria-hidden="true">{group.icon}</span>
              <span className="admin-nav-group-label">{group.label}</span>
              <span className="admin-nav-group-count">{items.length}</span>
              <CoolIcon name="chevron-down" size={16} className={`admin-nav-caret${open ? ' flipped' : ''}`} />
            </button>
            <div id={`admin-nav-${group.id}`} className="admin-nav-items" hidden={!open}>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-sidebar-item${activeView === item.id ? ' active' : ''}`}
                  aria-current={activeView === item.id ? 'page' : undefined}
                  onClick={() => {
                    setActiveView(item.id);
                    if (item.tool) setActiveTool(item.tool);
                  }}
                >
                  <span className="admin-sidebar-icon" aria-hidden="true">{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
