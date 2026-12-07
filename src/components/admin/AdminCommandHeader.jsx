import React, { useRef } from 'react';
import { getDisplayName } from '../../utils/teamMembers';
import { openAdminGuide } from './AdminGuide';
import AdminDraftsPanel from './AdminDraftsPanel';

const ROLE_EMOJI = {
  owner: '👑',
  admin: '🛡️',
  editor: '✏️',
  lead_value_editor: '💰',
  lead_wiki_editor: '📖',
  value_editor: '💰',
  wiki_editor: '📖',
  fanart_editor: '🎨',
};

export default function AdminCommandHeader({
  session,
  role,
  activeView,
  setActiveView,
  setActiveTool,
  spreadsheetMode,
  setSpreadsheetMode,
  valueAllowed,
  wikiAllowed,
  draftEntries = [],
  draftsOpen,
  setDraftsOpen,
  openDraft,
  discardDraft,
  publishPendingDelete,
  onResetPassword,
  onSignOut,
}) {
  const email = session?.user?.email;
  const draftsPillRef = useRef(null);
  const rawName = getDisplayName(email, true);
  const cleanName = rawName.replace(/\s*\([^)]+\)\s*$/u, '').replace(/\s*[\u{1F300}-\u{1FAFF}\u2600-\u27BF]+$/u, '').trim() || rawName;

  return (
    <header className="admin-topbar command-center-header">
      <div className="admin-topbar-left">
        <div className="admin-brand-cluster">
          <span className="admin-live-dot" aria-hidden="true" />
          <span className="admin-topbar-title">APEX Editor</span>
        </div>
        <span className="admin-topbar-user">
          <span className="admin-user-name">{cleanName}</span>
          <span className="admin-role-tag">
            <span aria-hidden="true">{ROLE_EMOJI[role] || '🔧'}</span> {role}
          </span>
        </span>
      </div>

      {/* Desktop quick mode switcher (mobile & tablet use the unified pill rail below) */}
      <div className="admin-command-pills" role="navigation" aria-label="Quick admin views">
        <button
          type="button"
          className={`admin-cmd-pill ${activeView === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveView('dashboard')}
          title="Start here: status, quick start guide and team access"
        >
          🏠 Home
        </button>
        {valueAllowed && (
          <button
            type="button"
            className={`admin-cmd-pill ${activeView === 'values' && !spreadsheetMode ? 'active' : ''}`}
            onClick={() => {
              setSpreadsheetMode(false);
              setActiveView('values');
              setActiveTool('values');
            }}
            title="Edit trade values one unit at a time"
          >
            💰 Values
          </button>
        )}
        {valueAllowed && (
          <button
            type="button"
            className={`admin-cmd-pill ${activeView === 'values' && spreadsheetMode ? 'active' : ''}`}
            onClick={() => {
              setSpreadsheetMode(true);
              setActiveView('values');
              setActiveTool('values');
            }}
            title="Spreadsheet view: edit many values in a table at once"
          >
            📋 Spreadsheet
          </button>
        )}
        {wikiAllowed && (
          <button
            type="button"
            className={`admin-cmd-pill ${activeView === 'wiki' ? 'active' : ''}`}
            onClick={() => {
              setActiveView('wiki');
              setActiveTool('units');
            }}
            title="Edit unit stats, descriptions and images"
          >
            📖 WIKI
          </button>
        )}
        <button
          type="button"
          className={`admin-cmd-pill ${activeView === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveView('logs')}
          title="See every change, who made it, and restore older values"
        >
          🕒 History
        </button>
        {(role === 'owner' || role === 'admin') && (
          <>
            <button
              type="button"
              className={`admin-cmd-pill ${activeView === 'bugs' ? 'active' : ''}`}
              onClick={() => setActiveView('bugs')}
              title="Review submitted bug reports"
            >
              🐛 Bug Reports
            </button>
            <button
              type="button"
              className={`admin-cmd-pill ${activeView === 'announcements' ? 'active' : ''}`}
              onClick={() => setActiveView('announcements')}
              title="Manage global site announcement banners"
            >
              📢 Announcements
            </button>
            <button
              type="button"
              className={`admin-cmd-pill ${activeView === 'bot' ? 'active' : ''}`}
              onClick={() => setActiveView('bot')}
              title="Configure the 24/7 Discord Gateway Bot, Honeypot, Automod, FAQ & Auto-Reactions"
            >
              🤖 Bot Dashboard
            </button>
          </>
        )}
      </div>

      <div className="admin-topbar-actions">
        {draftEntries.length > 0 && (
          <div className="admin-drafts-wrap">
            <button
              ref={draftsPillRef}
              type="button"
              className="admin-drafts-pill"
              onClick={() => setDraftsOpen((v) => !v)}
              title="Unsaved drafts and pending deletions in this browser"
              aria-expanded={draftsOpen}
            >
              ✏️ {draftEntries.length} unsaved
            </button>
            {draftsOpen && (
              <AdminDraftsPanel
                anchorRef={draftsPillRef}
                draftEntries={draftEntries}
                onClose={() => setDraftsOpen(false)}
                openDraft={openDraft}
                discardDraft={discardDraft}
                publishPendingDelete={publishPendingDelete}
              />
            )}
          </div>
        )}
        <button type="button" className="admin-topbar-btn" onClick={openAdminGuide} title="Show the beginner quick start guide" aria-label="Show help guide">
          ❓ <span>Help</span>
        </button>
        <button type="button" className="admin-topbar-btn" onClick={onResetPassword} title="Change your own passcode">
          🔒 <span>Password</span>
        </button>
        <button type="button" className="admin-topbar-btn danger" onClick={onSignOut}>
          Logout
        </button>
      </div>
    </header>
  );
}
