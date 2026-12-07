import { useEffect, useMemo, useState, useRef, useCallback} from 'react';
import { formatSiteNumber } from '../../utils/formatNumber';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ALL_UNITS } from '../../data/units';
import CreateHub from '../../components/admin/CreateHub';
import staticOverridesJson from '../../data/overrides/staticOverrides.json';
import { CRATES, MATERIALS } from '../../data/items';
import { ALL_MAPS } from '../../data/maps';
import { ALL_SKINS, ALL_SHINY_SKINS } from '../../data/skins';
import { useData } from '../../context/DataContext';
import { SHINY_UNITS } from '../../data/units';
import { useWikiImageOverrides } from '../../hooks/useWikiImageOverrides';
import { UNIT_RARITIES, isShinyRarity } from '../../data/taxonomy';
import { computeTradeValue } from '../../utils/calculator';
import { slugify } from '../../utils/slug';
import { APEX_KV_URL, requestAdminSession, getAdminHeaders, fetchAdminRoles, pushKvEntry, deleteKvEntry, fetchChangeLog, logoutEverywhere, addDeletedUnit, restoreDeletedUnit, fetchUnitHistory, fetchMaintenanceStatus, setMaintenance } from '../../utils/apexClient';
import { saveAdminCredentials, getAdminCredentials, getAdminEmail, getAdminSessionToken, clearAdminCredentials } from '../../utils/adminSession';
import AnnouncementStudio from '../../components/admin/AnnouncementStudio';
import DiscordBotStudio from '../../components/admin/DiscordBotStudio';
import AdminDashboard from '../../components/admin/AdminDashboard';
import AdminCommandHeader from '../../components/admin/AdminCommandHeader';
import AdminMaterialsSection from '../../components/admin/AdminMaterialsSection';
import AdminLogsSection from '../../components/admin/AdminLogsSection';
import BlameLog from '../../components/admin/BlameLog';
import SpreadsheetMode from '../../components/admin/SpreadsheetMode';
import { makeSpreadsheetPatch, makeSpreadsheetInitialRow } from '../../utils/spreadsheetValues';
import { EXPECTED_WORKER_VERSION } from '../../config/workerVersion';
import { isWorkerAtLeast } from '../../utils/workerCompatibility';
import SoftLockBanner from '../../components/admin/SoftLockBanner';
import ShinySyncPanel from '../../components/admin/ShinySyncPanel';
import { buildFullPublishBundle, pushBundleToCloudflareKV } from '../../components/admin/adminKV';
import { removeCachedWikiImage, saveCachedWikiImage, loadCachedWikiImages } from '../../utils/wikiImageCache';
import {
  canEditValue,
  canEditWiki,
  errorMessage,
  formToUpgrade,
  linesToObject,
  normalizeValueForm,
  valueRowToForm,
  wikiRowToForm,
} from '../../utils/adminForms';
import { uploadUnitImage, uploadContentImage } from '../../utils/adminImage';
import {
  setLocalValueOverride,
  setLocalWikiOverride,
  loadLocalValueOverrides,
  loadLocalWikiOverrides,
  loadLocalMapOverrides,
  setLocalMapOverride,
  loadLocalCrateOverrides,
  setLocalCrateOverride,
  loadLocalMaterialOverrides,
  setLocalMaterialOverride,
  loadLocalDeletedOverrides,
  markLocalOverrideDeleted,
  markLocalUnitDeleted,
  unmarkLocalUnitDeleted,
  unmarkLocalOverrideDeleted,
  clearLocalDeletedOverrides
} from '../../utils/localOverrides';
import { registerRuntimeTeamMember } from '../../utils/teamMembers';
import { buildShinyPayload, findShinyUnit, makeShinySlug, scaleDamageStats, scaleUpgrades, SHINY_DAMAGE_MULTIPLIER } from '../../utils/shinySync';
import { isAdminRole, notifyAdminAuthChange } from '../../hooks/useAdminStatus';
import Dropdown from '../../components/Dropdown';
import { AdminLog, AdminMessage, AuthPanel, ContentEditor, DeletedUnitsPanel, UnitPicker, ValueEditor, WikiEditor, loadPersistedLogs, persistLog } from '../../components/admin/AdminParts';
import ContributionGraph from '../../components/admin/ContributionGraph';
import BugReportAdmin from '../../components/bugs/BugReportAdmin';
import MarketAnalytics from '../../components/MarketAnalytics';
import { createUndoRedo } from '../../utils/undoRedo';
import {
  fuzzyMatch, saveFormDraft, loadFormDraft, clearFormDraft,
  pushRecentEdit, loadRecentEdits, scorePasscode, compressImage,
} from '../../utils/adminSafety';
import { recordValueChange } from '../../components/ValueTrendGraph';
import './AdminHome.css';

// NORMAL → SHINY AUTOSYNC
// Automatically generates the Shiny variant when saving a Normal unit.
// Rules: 1.5× all damage/DPS stats, everything else identical.
async function autoSyncShinyVariant(normalPayload, normalUnit, allUnits, session, localWikiOverride, setWikiRows, setLocalWikiOverride) {
  if (!normalUnit || isShinyRarity(normalUnit.rarity)) return;
  const shinyPayload = buildShinyPayload(normalPayload, normalUnit, allUnits);
  if (!shinyPayload) return;
  const shinySlug = shinyPayload.slug;

  // Save to local override
  setLocalWikiOverride(shinySlug, shinyPayload);

  // Update wiki rows state
  setWikiRows((prev) => {
    const filtered = prev.filter((r) => r.slug !== shinySlug);
    return [shinyPayload, ...filtered];
  });
}

const NEW_UNIT_RARITY_GROUPS = [
  { label: 'Base Rarities', options: UNIT_RARITIES.filter((r) => !r.startsWith('Shiny')).map((r) => ({ value: r, label: r })) },
  { label: 'Shiny Rarities', options: UNIT_RARITIES.filter((r) => r.startsWith('Shiny')).map((r) => ({ value: r, label: r })) },
];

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

const SIDEBAR_ITEMS = [
  { id: 'dashboard', icon: '📊', label: 'Dashboard' },
  { id: 'values', icon: '💰', label: 'Values Editor' },
  { id: 'wiki', icon: '📖', label: 'WIKI Editor' },
  { id: 'create', icon: '✨', label: 'Create' },
  { id: 'maps', icon: '🗺️', label: 'Maps' },
  { id: 'crates', icon: '📦', label: 'Crates' },
  { id: 'materials', icon: '🧪', label: 'Materials' },
  { id: 'bugs', icon: '🐛', label: 'Bug Reports' },
  { id: 'announcements', icon: '📢', label: 'Announcements' },
  { id: 'discord-bot', icon: '🤖', label: 'Discord Bot' },
  { id: 'logs', icon: '📈', label: 'Logs & Info' },
];

export default function AdminHome() {
  const location = useLocation();
  const navigate = useNavigate();
  const resetMode = location.pathname.endsWith('/reset-password');
  const { refresh, refreshWiki, refreshContent, createdUnits, createdMaps, createdSkins, createdMaterials, materialRowMap, deletedUnitSlugs, isUnitDeleted, wikiRows: liveWikiRows = [] } = useData();
  const generatedUnits = useMemo(() => {
    return ALL_UNITS.filter((unit) => {
      const isUnob = unit.category === 'Unobtainable' || unit.categories?.includes('Unobtainable');
      return (unit.documented && !unit.unavailableData) || isUnob;
    });
  }, []);

  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMessage, setAuthMessage] = useState('');
  const [adminUser, setAdminUser] = useState(null);
  const [adminLoading, setAdminLoading] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  // Members still on the DEFAULT passcode ('apex2026') are locked to the
  // password-change screen until they set their own — no editing before.
  const [mustChangePassword, setMustChangePassword] = useState(() => {
    try {
      return getAdminCredentials().passcode === 'apex2026';
    } catch { return false; }
  });

  const [query, setQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState('all');
  const [spreadsheetMode, setSpreadsheetMode] = useState(false);
  // Keep in-progress spreadsheet edits alive when changing admin views.
  const [spreadsheetEdits, setSpreadsheetEdits] = useState({});
  const [previewMode, setPreviewMode] = useState(true);
  const [valueRows, setValueRows] = useState([]);
  const [valueLog] = useState([]);
  const [wikiRows, setWikiRows] = useState([]);
  const [mapRows, setMapRows] = useState([]);
  const [crateRows, setCrateRows] = useState([]);
  const [wikiLog] = useState([]);
  const [dataVersion, setDataVersion] = useState(0);
  const units = useMemo(() => [...generatedUnits, ...(createdUnits || [])].filter((u) => !isUnitDeleted(u.slug)), [generatedUnits, createdUnits, isUnitDeleted]);
  const allSlugs = useMemo(() => units.map((u) => u.slug), [units]);
  const { imageMap } = useWikiImageOverrides(allSlugs);

  // Robustly build the admin image map merging all sources
  const adminImageMap = useMemo(() => {
    const map = {};
    
    // 1. Cached image overrides (lowest priority)
    try {
      const cache = loadCachedWikiImages() || {};
      Object.entries(cache).forEach(([slug, url]) => {
        if (url) map[slug] = url;
      });
    } catch (e) {
      console.warn('Failed to load cached wiki images in adminImageMap', e);
    }

    // 2. Global context live rows (from useData().wikiRows)
    (Array.isArray(liveWikiRows) ? liveWikiRows : []).forEach((row) => {
      if (row?.slug && (row.image_url || row.imageUrl)) {
        map[row.slug] = row.image_url || row.imageUrl;
      }
    });

    // 3. Local admin fetched rows (from AdminHome state wikiRows)
    (Array.isArray(wikiRows) ? wikiRows : []).forEach((row) => {
      if (row?.slug && (row.image_url || row.imageUrl)) {
        map[row.slug] = row.image_url || row.imageUrl;
      }
    });

    // 4. Local draft overrides (client PRVW - highest priority)
    try {
      const localWiki = loadLocalWikiOverrides() || {};
      Object.entries(localWiki).forEach(([slug, row]) => {
        if (row && (row.image_url || row.imageUrl)) {
          map[slug] = row.image_url || row.imageUrl;
        }
      });
    } catch (e) {
      console.warn('Failed to load local wiki overrides in adminImageMap', e);
    }

    return map;
  }, [liveWikiRows, wikiRows, dataVersion]);

  const unitsWithImages = useMemo(
    () => units.map((u) => ({ ...u, imageUrl: adminImageMap[u.slug] || imageMap[u.slug] || u.imageUrl || u.image_url || null })),
    [units, adminImageMap, imageMap]
  );
  const [selectedSlug, setSelectedSlug] = useState(generatedUnits[0]?.slug || '');
  const [activeTool, setActiveTool] = useState('values');
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitRarity, setNewUnitRarity] = useState('Normie');
  const [contentSlug, setContentSlug] = useState(ALL_MAPS[0]?.slug || CRATES[0]?.slug || '');
  const [contentForm, setContentForm] = useState({});
  const [contentImageFile, setContentImageFile] = useState(null);
  const [activeView, setActiveView] = useState('dashboard');
  const [searchParams, setSearchParams] = useSearchParams();
  // Subpages live in the URL (?view=…&tool=…) so a refresh keeps you where
  // you were and deep links (e.g. /admin?view=create) work.
  useEffect(() => {
    try {
      const v = searchParams.get('view');
      const t = searchParams.get('tool');
      const known = SIDEBAR_ITEMS.some((i) => i.id === v);
      if (known) setActiveView(v); // role gates are enforced at render time
      if (t === 'values' || t === 'wiki' || t === 'maps' || t === 'crates') setActiveTool(t);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      const next = {};
      if (activeView !== 'dashboard') next.view = activeView;
      if (activeTool !== 'values') next.tool = activeTool;
      setSearchParams(next, { replace: true });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView, activeTool]);

  // Maintenance mode (owner/admin): closes the site for visitors
  const [maintenance, setMaintenanceState] = useState({ on: false, message: '', loading: true });
  const refreshMaintenance = useCallback(async () => {
    const state = await fetchMaintenanceStatus();
    setMaintenanceState({ on: !!state.on, message: state.message || '', loading: false });
  }, []);
  useEffect(() => {
    refreshMaintenance();
    const pollId = window.setInterval(refreshMaintenance, 60000);
    const onUpdated = () => refreshMaintenance();
    window.addEventListener('apex-maintenance-updated', onUpdated);
    return () => { window.clearInterval(pollId); window.removeEventListener('apex-maintenance-updated', onUpdated); };
  }, [refreshMaintenance]);

  async function handleToggleMaintenance() {
    if (role !== 'owner' && role !== 'admin') return;
    const turningOn = !maintenance.on;
    const extra = turningOn ? '\n\nVisitors will see a "we are under maintenance" page until it is turned off. Team members keep full access.' : '';
    if (!window.confirm(`${turningOn ? 'Turn maintenance mode ON and close the site for visitors?' : 'Turn maintenance mode OFF and reopen the site?'}${extra}`)) return;
    setMaintenanceState((p) => ({ ...p, loading: true }));
    const res = await setMaintenance(turningOn, '');
    if (res.ok) {
      window.dispatchEvent(new CustomEvent('apex-maintenance-updated'));
      setMessage(turningOn ? '🛠 Maintenance mode is ON — visitors now see the maintenance page.' : '✅ Maintenance mode is OFF — the site is open again.');
      setMessageAction(null);
      await refreshMaintenance();
    } else {
      setMaintenanceState((p) => ({ ...p, loading: false }));
      setMessage(`⚠️ Could not switch maintenance mode: ${res.error || 'worker not reachable'}. Needs the updated worker deployed.`);
      setMessageAction(null);
    }
  }

  const selectedUnit = unitsWithImages.find((unit) => unit.slug === selectedSlug) || unitsWithImages[0];
  const selectedValueRow = useMemo(() => {
    const dbRow = valueRows.find((row) => row.slug === selectedUnit?.slug);
    if (!previewMode || !selectedUnit) return dbRow || null;
    const localOver = loadLocalValueOverrides()[selectedUnit.slug];
    return localOver ? { ...(dbRow || {}), ...localOver, slug: selectedUnit.slug } : (dbRow || null);
  }, [valueRows, selectedUnit, previewMode, dataVersion]);

  const selectedWikiRow = useMemo(() => {
    const dbRow = wikiRows.find((row) => row.slug === selectedUnit?.slug);
    if (!previewMode || !selectedUnit) return dbRow || null;
    const localOver = loadLocalWikiOverrides()[selectedUnit.slug];
    return localOver ? { ...(dbRow || {}), ...localOver, slug: selectedUnit.slug } : (dbRow || null);
  }, [wikiRows, selectedUnit, previewMode, dataVersion]);

  const contentItems = activeTool === 'maps' ? ALL_MAPS : CRATES;
  const selectedContentItem = contentItems.find((item) => item.slug === contentSlug) || contentItems[0];
  const selectedContentRow = (activeTool === 'maps' ? mapRows : crateRows).find((row) => row.slug === selectedContentItem?.slug);

  const [valueForm, setValueForm] = useState(() => valueRowToForm(null, generatedUnits[0]?.slug));
  const [wikiForm, setWikiForm] = useState(() => wikiRowToForm(null, generatedUnits[0]));
  const [wikiImageFile, setWikiImageFile] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [localChangeLog, setLocalChangeLog] = useState(() => loadPersistedLogs());
  const [liveDbTime, setLiveDbTime] = useState(null);
  const [serverEdits, setServerEdits] = useState(null);
  const [messageAction, setMessageAction] = useState(null);
  const [recentEdits, setRecentEdits] = useState(() => loadRecentEdits());
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsVersion, setDraftsVersion] = useState(0);
  const undoRedo = useMemo(() => createUndoRedo(), []);
  const commitRangeRef = useRef(null);
  const justSavedRef = useRef(false);
  const bundleVersionRef = useRef(0);

  // Baseline-snapshot dirty tracking. The old row-vs-form comparison was
  // wrong at rest (e.g. an empty crate form vs. CRATES[0] read as "dirty"
  // with the user touching nothing — causing the false "Are you sure?"
  // popup on EVERY view switch). A form is dirty only if it differs from
  // what it was when it was last seeded/saved/reset.
  const dirtyBaselinesRef = useRef({});
  const baseline = (kind, form) => { dirtyBaselinesRef.current[kind] = JSON.stringify(form); };
  const isDirty = (kind, form) =>
    dirtyBaselinesRef.current[kind] !== undefined && JSON.stringify(form) !== dirtyBaselinesRef.current[kind];

  const valueDirty = isDirty('value', valueForm);
  const wikiDirty = isDirty('wiki', wikiForm) || !!wikiImageFile;
  const contentDirty = !!contentImageFile || isDirty('content', contentForm);
  const anyDirty = valueDirty || wikiDirty || contentDirty || Object.keys(spreadsheetEdits).length > 0;

  // Dirty-state shield: warn on tab close / reload…
  useEffect(() => {
    function warn(event) { if (anyDirty) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  // …on leaving the admin route entirely…
  const anyDirtyRef = useRef(false);
  anyDirtyRef.current = anyDirty;
  const wasAdminRef = useRef(location.pathname.startsWith('/admin'));
  useEffect(() => {
    const onAdmin = location.pathname.startsWith('/admin');
    const leaving = wasAdminRef.current && !onAdmin;
    wasAdminRef.current = onAdmin;
    if (leaving && anyDirtyRef.current && !window.confirm('You have unsaved changes. Leave the admin panel anyway?')) {
      navigate('/admin');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // …and on switching tool/view inside the admin panel.
  const viewGuardRef = useRef({ tool: activeTool, view: activeView });
  useEffect(() => {
    const prev = viewGuardRef.current;
    const changed = prev.tool !== activeTool || prev.view !== activeView;
    if (!changed) return;
    if (anyDirtyRef.current && !window.confirm('You have unsaved changes. Switch anyway?')) {
      setActiveTool(prev.tool);
      setActiveView(prev.view);
      return; // ref intentionally unchanged → re-run sees no change, no loop
    }
    viewGuardRef.current = { tool: activeTool, view: activeView };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, activeView]);

  useEffect(() => {
    let active = true;
    const savedEmail = getAdminEmail();
    const savedPasscode = getAdminCredentials().passcode;
    const savedToken = getAdminSessionToken();
    const cleanEmail = savedEmail.trim().toLowerCase();
    if (!cleanEmail || (!savedPasscode && !savedToken)) {
      setAuthLoading(false);
      return () => { active = false; };
    }

    // A saved browser session is only a credential candidate. Do not render
    // the dashboard or infer a role from the static roster until the live
    // authenticated /roles endpoint confirms this account.
    setAdminLoading(true);
    fetchAdminRoles().then(({ ok, status, roles }) => {
      if (!active) return;
      const liveRole = roles?.[cleanEmail];
      if (ok && isAdminRole(liveRole)) {
        registerRuntimeTeamMember(cleanEmail, { roleKey: liveRole });
        setSession({ user: { id: cleanEmail, email: cleanEmail } });
        setAdminUser({ email: cleanEmail, role: liveRole });
        setMustChangePassword(savedPasscode === 'apex2026');
        setPreviewMode(true);
      } else {
        if (status === 401 || status === 403) clearAdminCredentials();
        setSession(null);
        setAdminUser(null);
        setAuthMessage(status === 404 || status === 0
          ? 'Saved login could not be verified with the live team service. Connect to the service and sign in again.'
          : 'Saved login is not authorized on the live team roster. Please sign in again.');
      }
      setAdminLoading(false);
      setAuthLoading(false);
    }).catch(() => {
      if (!active) return;
      setSession(null);
      setAdminUser(null);
      setAdminLoading(false);
      setAuthLoading(false);
      setAuthMessage('Saved login could not be verified with the live team service. Please sign in when it is reachable.');
    });

    return () => { active = false; };
  }, []);

  const role = adminUser?.role || null;
  const valueAllowed = canEditValue(role);
  const wikiAllowed = canEditWiki(role);
  const stats = {
    units: units.length,
    values: valueRows.length,
    maps: mapRows.length,
    crates: crateRows.length,
  };
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  // Shared publishes only; browser-local drafts are a separate record.
  const edits24h = serverEdits ? serverEdits.filter((e) => new Date(e?.at || 0).getTime() >= dayAgo).length : null;
  const anyAllowed = valueAllowed || wikiAllowed;

  // Track changes locally for the Admin Log display (persisted to localStorage)
  function logChange(slug, kind, detail) {
    const entry = {
      id: Date.now() + Math.random(),
      slug,
      kind,
      detail,
      changed_at: new Date().toISOString(),
      changed_by_email: session?.user?.email || 'unknown',
    };
    persistLog(entry);
    setLocalChangeLog((prev) => [entry, ...prev].slice(0, 200));
  }

  useEffect(() => {
    if (valueAllowed) setActiveTool('values');
    else if (wikiAllowed) setActiveTool('wiki');
  }, [valueAllowed, wikiAllowed]);

  async function refreshAdminData({ logsOnly: _logsOnly = false } = {}) {
    setDataVersion((v) => v + 1);

    const localValues = loadLocalValueOverrides() || {};
    const localWiki = loadLocalWikiOverrides() || {};
    const localMaps = loadLocalMapOverrides() || {};
    const localCrates = loadLocalCrateOverrides() || {};

    // Pull the LIVE Cloudflare KV database bundle first so the panel always
    // reflects what players see (including other admins' edits). The local
    // sandbox drafts are layered LAST, so a local PRVW draft always wins.
    let kvData = null;
    try {
      const res = await fetch(`${APEX_KV_URL}/overrides`, { headers: getAdminHeaders(), cache: 'no-store' }).catch(() => null);
      if (res && res.ok) kvData = await res.json();
      if (typeof kvData?.__v === 'number') bundleVersionRef.current = kvData.__v;
      if (kvData?.timestamp) setLiveDbTime(new Date(kvData.timestamp));
    } catch {
      kvData = null; // Worker offline → fall back to static + local layers only
    }
    // Shared change feed (for the "Edits (24h)" stat card + server log tab)
    fetchChangeLog({ strict: true })
      .then((changes) => setServerEdits(changes))
      .catch(() => setServerEdits(null));

    // Tolerant row builders: accept both camelCase bundle entries
    // (`baseValue`, `unlockRequirement`, `imageUrl`) and snake_case DB row
    // entries (`base_value`, `unlock_requirement`, `image_url`), and NEVER
    // drop fields like trend/notes/updated_at (dropping them made forms
    // revert to fallback data after a refresh).
    const buildValueRow = (slug, val = {}) => {
      const row = { ...val, slug };
      // Keep snake/camel aliases synchronized while retaining unknown fields.
      for (const [snake, camel] of [['base_value', 'baseValue'], ['base_value_max', 'baseValueMax'], ['gems_max', 'gemsMax'], ['coins_max', 'coinsMax']]) {
        const chosen = val[camel] !== undefined ? val[camel] : val[snake];
        if (chosen !== undefined) { row[snake] = chosen; row[camel] = chosen; }
      }
      return row;
    };

    const buildWikiRow = (slug, wiki = {}) => ({
      slug,
      name: wiki.name,
      rarity: wiki.rarity,
      image_url: wiki.image_url ?? wiki.imageUrl,
      description: wiki.description,
      type: wiki.type,
      raw_type: wiki.raw_type ?? wiki.rawType,
      category: wiki.category,
      placement_limit: wiki.placement_limit ?? wiki.placementLimit,
      total_cost: wiki.total_cost ?? wiki.totalCost,
      custom_unit: wiki.custom_unit ?? wiki.customUnit,
      early_game_rank: wiki.early_game_rank ?? wiki.earlyGameRank,
      late_game_rank: wiki.late_game_rank ?? wiki.lateGameRank,
      obtain: wiki.obtain,
      passive: wiki.passive,
      ability: wiki.ability,
      synergy: wiki.synergy,
      min_max_stats: wiki.min_max_stats ?? wiki.minMaxStats,
      upgrades: wiki.upgrades,
      updated_at: wiki.updated_at,
      updated_by: wiki.updated_by,
    });

    const buildMapRow = (slug, map = {}) => ({
      slug,
      name: map.name,
      description: map.description,
      difficulty: map.difficulty,
      unlock_requirement: map.unlock_requirement ?? map.unlockRequirement,
      image_url: map.image_url ?? map.imageUrl,
      updated_at: map.updated_at,
      updated_by: map.updated_by,
    });

    const buildCrateRow = (slug, crate = {}) => ({
      slug,
      name: crate.name,
      description: crate.description,
      image_url: crate.image_url ?? crate.imageUrl,
      chances: crate.chances,
      obtain: crate.obtain,
      effect: crate.effect,
      updated_at: crate.updated_at,
      updated_by: crate.updated_by,
    });

    // Merge priority (lowest → highest): bundled static JSON → live Cloudflare
    // KV database → local sandbox (PRVW) drafts.
    const valueMap = {};
    [staticOverridesJson?.valueOverrides, kvData?.valueOverrides, localValues].forEach((src) => {
      Object.entries(src || {}).forEach(([slug, val]) => {
        if (val && typeof val === 'object' && !Array.isArray(val)) valueMap[slug] = { ...(valueMap[slug] || {}), ...buildValueRow(slug, val) };
      });
    });

    const wikiMap = {};
    [staticOverridesJson?.wikiOverrides, kvData?.wikiOverrides, localWiki].forEach((src) => {
      Object.entries(src || {}).forEach(([slug, wiki]) => {
        wikiMap[slug] = buildWikiRow(slug, wiki);
      });
    });

    const mapMap = {};
    [staticOverridesJson?.mapOverrides, kvData?.mapOverrides, localMaps].forEach((src) => {
      Object.entries(src || {}).forEach(([slug, map]) => {
        mapMap[slug] = buildMapRow(slug, map);
      });
    });

    const crateMap = {};
    [staticOverridesJson?.crateOverrides, kvData?.crateOverrides, localCrates].forEach((src) => {
      Object.entries(src || {}).forEach(([slug, crate]) => {
        crateMap[slug] = buildCrateRow(slug, crate);
      });
    });

    setValueRows(Object.values(valueMap));
    setWikiRows(Object.values(wikiMap));
    setMapRows(Object.values(mapMap));
    setCrateRows(Object.values(crateMap));

    // Change logs are local-only now (logChange above) — the live database
    // is the Cloudflare KV bundle, which has no separate log tables.
    return;
  }

  async function pushToCloudflareKV({ isRestore = false } = {}) {
    setSaving(true);
    try {
      let bundle = await buildFullPublishBundle();
      let result = await pushBundleToCloudflareKV(bundle, { isRestore, onStatus: setMessage });
      if (result.conflict) {
        // Someone else saved while we were editing: refetch their data,
        // re-merge our drafts on top, and try exactly once more.
        setMessage('🔄 Database changed while saving — re-merging your edits…');
        await refreshAdminData();
        bundle = await buildFullPublishBundle({ freshKV: true });
        result = await pushBundleToCloudflareKV(bundle, { isRestore, onStatus: setMessage });
        if (result.conflict) {
          setMessage('⚠️ Still out of date after retry — your edits are saved locally. Try saving again in a moment.');
          setMessageAction({ label: '🔄 Publish again', run: () => { pushToCloudflareKV({ isRestore }); } });
          setSaving(false);
          return;
        }
      }
      if (typeof result.version === 'number') bundleVersionRef.current = result.version;
      if (result.ok) {
        clearLocalDeletedOverrides();
      }
    } catch (e) {
      setMessage(`⚠️ Failed to build publish bundle: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  // ---- Per-slug publishing (concurrent-safe): pushes ONE local draft entry
  // straight to the KV database. No full-bundle overwrite, so two admins
  // editing different units can never erase each other anymore.
  function localDraftFor(section, slug) {
    if (section === 'value') return (loadLocalValueOverrides() || {})[slug];
    if (section === 'wiki') return (loadLocalWikiOverrides() || {})[slug];
    if (section === 'map') return (loadLocalMapOverrides() || {})[slug];
    if (section === 'crate') return (loadLocalCrateOverrides() || {})[slug];
    if (section === 'materials') return (loadLocalMaterialOverrides() || {})[slug];
    return null;
  }

  async function pushEntryToKV(section, slug, { silent = true, patch = null } = {}) {
    const draft = patch || localDraftFor(section, slug);
    if (!draft) {
      // No local draft — fall back to a full publish.
      return pushToCloudflareKV();
    }
    const result = await pushKvEntry(section, slug, draft);
    if (result.ok) {
      if (typeof result.version === 'number') bundleVersionRef.current = result.version;
      unmarkLocalOverrideDeleted(section, slug);
      if (!silent) setMessage(`✓ Published to live database (v${result.version}).`);
    } else if (result.status === 401) {
      if (!silent) setMessage('⚠️ Saved locally, but cloud publish failed: Your saved login/passcode is invalid.');
    } else if (!silent) {
      setMessage(`⚠️ Cloud publish failed: ${result.error || `Server error (HTTP ${result.status || 'network'})`}`);
      setMessageAction({ label: '🔄 Try again', run: () => { pushEntryToKV(section, slug, { silent }); } });
    }
    return result;
  }

  // ---- BACKGROUND PUBLISH QUEUE ------------------------------------------------
  // Save buttons never wait for the network: the local write is instant and
  // the cloud publish runs behind the UI. Serial + deduped, so 50 rapid saves
  // collapse into one publish per unit (latest state wins) and can never
  // clobber each other. Failures retry automatically, then surface a Retry
  // button — local drafts are always safe either way.
  const publishQueueRef = useRef(Promise.resolve());
  const pendingPublishRef = useRef(new Map());

  function queueCloudPublish(section, slug, patch = null) {
    const key = `${section}:${slug}`;
    const prior = pendingPublishRef.current.get(key);
    // A full pending save must stay full; otherwise combine adjacent partial
    // spreadsheet patches without dropping a column.
    const combined = prior ? (prior.patch && patch ? { ...prior.patch, ...patch } : null) : patch;
    pendingPublishRef.current.set(key, { section, slug, patch: combined });
    publishQueueRef.current = publishQueueRef.current
      .then(async () => {
        await new Promise((r) => setTimeout(r, 250)); // collapse rapid re-saves of the same unit
        const pending = pendingPublishRef.current.get(key);
        if (!pending) return;
        pendingPublishRef.current.delete(key);
        let result = null;
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            result = await pushEntryToKV(pending.section, pending.slug, { silent: true, patch: pending.patch });
          } catch { result = null; }
          if (result && result.ok) break;
          if (result && result.status === 401) break; // no point retrying a bad login
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
        if (result && result.ok) {
          const auditFailed = result.audit && (result.audit.changeLog === false || result.audit.unitHistory === false);
          setMessage(!result.audit
            ? `⚠️ ${pending.slug} was published, but this worker did not report audit status.`
            : auditFailed ? `⚠️ ${pending.slug} was published, but the server could not save its complete audit history. Contact the owner.`
            : `☁️ Live: ${pending.slug} published${typeof result.version === 'number' ? ` (v${result.version})` : ''}.`);
        } else {
          const why = (result && result.error) ? result.error : `HTTP ${result && result.status ? result.status : 'network error'}`;
          setMessage(`⚠️ Cloud publish failed for ${pending.slug}: ${why} — your edits are safe locally and will publish with the next save.`);
          setMessageAction({ label: '🔄 Publish now', run: () => { queueCloudPublish(pending.section, pending.slug, pending.patch); } });
        }
      })
      .catch(() => { /* the queue must never die */ });
    return key;
  }

  async function deleteEntryFromKV(section, slug) {
    const result = await deleteKvEntry(section, slug);
    if (result.ok) {
      if (typeof result.version === 'number') bundleVersionRef.current = result.version;
      const auditFailed = result.audit && (result.audit.changeLog === false || result.audit.unitHistory === false);
      setMessage(!result.audit
        ? `⚠️ ${slug} was deleted, but this worker did not report audit status.`
        : auditFailed ? `⚠️ ${slug} was deleted, but the server could not save its complete audit history. Contact the owner.`
        : `☁️ ${slug} was deleted from the shared database.`);
    } else if (result.status === 401) setMessage('⚠️ Cloud delete failed: invalid saved login/passcode.');
    else {
      setMessage(`⚠️ Cloud delete failed: ${result.error || 'Server error'}`);
      setMessageAction({ label: '🔄 Try again', run: () => { deleteEntryFromKV(section, slug); } });
    }
    return result.ok;
  }

  // Revert a server history entry: restore its `before` payload (or delete
  // the entry if the change created it).
  async function revertChange(entry) {
    if (!entry?.section || !entry?.slug) return;
    try {
      const versionResponse = await fetch(`${APEX_KV_URL}/version`, { cache: 'no-store' });
      const version = versionResponse.ok ? (await versionResponse.json()).version : null;
      if (!isWorkerAtLeast(version, EXPECTED_WORKER_VERSION)) {
        setMessage(`⚠️ Applying prior fields requires the coordinated worker update (${EXPECTED_WORKER_VERSION}).`);
        return;
      }
      const result = entry.before
        ? await pushKvEntry(entry.section, entry.slug, entry.before)
        : await deleteKvEntry(entry.section, entry.slug);
      if (!result.ok) { setMessage(`⚠️ Revert failed: ${result.error || 'Server error'}`); return; }
      if (typeof result.version === 'number') bundleVersionRef.current = result.version;
      const auditFailed = result.audit && (result.audit.changeLog === false || result.audit.unitHistory === false);
      setMessage(!result.audit
        ? `⚠️ Previous fields were applied, but this worker did not report audit status.`
        : auditFailed ? `⚠️ Previous fields were applied, but the server could not save the complete audit history. Contact the owner.`
        : `↩️ Previous fields applied to ${entry.section} / ${entry.slug}.`);
      logChange(entry.slug, entry.section, `Reverted to previous ${entry.section} value`);
      await Promise.all([refreshAdminData(), refresh(), refreshWiki()]);
    } catch (e) {
      setMessage(`⚠️ Revert failed: ${e.message}`);
      setMessageAction({ label: '🔄 Try again', run: () => { revertChange(entry); } });
    }
  }

  function isContentFormDirty(form, row, item, kind) {
    if (!item) return false;
    const isMap = kind === 'maps';

    // Compare the camelCase FORM fields against the snake_case DATABASE ROW
    // fields safely: both sides are normalized to strings, and the "original"
    // side uses the exact same fallback chain the form-init effect uses, so a
    // just-saved payload always evaluates to dirty === false.
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    const currentName = str(form.name);
    const currentDesc = str(form.description);
    const currentImage = str(form.imageUrl);

    const originalName = str(row?.name || item.name);
    const originalDesc = str(row?.description);
    const originalImage = str(row?.image_url || row?.imageUrl || (isMap ? item.image : item.imageUrl));

    if (isMap) {
      const currentDiff = str(form.difficulty);
      const currentUnlock = str(form.unlockRequirement);

      const originalDiff = str(row?.difficulty);
      const originalUnlock = str(row?.unlock_requirement || item.unlockRequirement);

      return currentName !== originalName ||
             currentDesc !== originalDesc ||
             currentImage !== originalImage ||
             currentDiff !== originalDiff ||
             currentUnlock !== originalUnlock;
    }

    const currentObtain = str(form.obtain);
    const currentEffect = str(form.effect);
    const currentChances = JSON.stringify(form.chances || {});

    const originalObtain = str(row?.obtain);
    const originalEffect = str(row?.effect);
    const originalChances = JSON.stringify(row?.chances || {});

    return currentName !== originalName ||
           currentDesc !== originalDesc ||
           currentImage !== originalImage ||
           currentObtain !== originalObtain ||
           currentEffect !== originalEffect ||
           currentChances !== originalChances;
  }

  useEffect(() => {
    if (anyAllowed) refreshAdminData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyAllowed]);

  useEffect(() => {
    if (justSavedRef.current) {
      justSavedRef.current = false;
      return; // Skip re-seed right after save to preserve user input
    }
    const seededValue = valueRowToForm(selectedValueRow, selectedUnit?.slug);
    const seededWiki = wikiRowToForm(selectedWikiRow, selectedUnit);
    setValueForm(seededValue);
    setWikiForm(seededWiki);
    setWikiImageFile(null);
    baseline('value', seededValue);
    baseline('wiki', seededWiki);
    // Draft autosave restore: if this slug has an unsaved local draft (e.g.
    // the editor refreshed mid-edit), bring it back instead of losing it.
    // (Baselines stay at the seeded values, so a restored draft correctly
    // shows as unsaved work.)
    const valueDraft = loadFormDraft('value');
    if (valueDraft?.slug === selectedUnit?.slug) {
      setValueForm(valueDraft.form);
      setMessage('↩️ Restored your unsaved value draft (not published yet).');
    }
    const wikiDraft = loadFormDraft('wiki');
    if (wikiDraft?.slug === selectedUnit?.slug) {
      setWikiForm(wikiDraft.form);
      setMessage('↩️ Restored your unsaved WIKI draft (not published yet).');
    }
  }, [selectedUnit?.slug, previewMode]);

  // Draft autosave persist: every keystroke into an editor form is kept in
  // localStorage (throttle: 400ms) so a refresh/navigation never loses work.
  useEffect(() => {
    if (activeTool !== 'values' || !selectedUnit?.slug || !valueDirty) return undefined;
    const t = setTimeout(() => saveFormDraft('value', selectedUnit.slug, valueForm), 400);
    return () => clearTimeout(t);
  }, [valueForm, valueDirty, activeTool, selectedUnit?.slug]);

  useEffect(() => {
    if (activeTool !== 'wiki' || !selectedUnit?.slug || !wikiDirty) return undefined;
    const t = setTimeout(() => saveFormDraft('wiki', selectedUnit.slug, wikiForm), 400);
    return () => clearTimeout(t);
  }, [wikiForm, wikiDirty, activeTool, selectedUnit?.slug]);

  useEffect(() => {
    if (!selectedContentItem?.slug) return undefined;
    const kind = activeTool === 'maps' ? 'maps' : 'crates';
    if (!contentDirty) return undefined;
    const t = setTimeout(() => saveFormDraft(kind, selectedContentItem.slug, contentForm), 400);
    return () => clearTimeout(t);
  }, [contentForm, contentDirty, activeTool, selectedContentItem?.slug]);

  // Note: Don't re-seed form on dataVersion change to prevent wiping user input.
  // The form is already set correctly after each save via setValueForm(payload).
  // Only re-seed when the selected unit changes (handled by the other useEffect).

  const contentSeedRef = useRef(null);
  useEffect(() => {
    if (!selectedContentItem) return;
    // Re-seed ONLY when the tool or the selected item actually changes.
    // Row objects get new identities on every KV sync — reseeding on those
    // wiped in-progress edits while typing (looked like saving was broken).
    const seedKey = `${activeTool}:${selectedContentItem.slug}`;
    if (contentSeedRef.current === seedKey) return;
    contentSeedRef.current = seedKey;
    const seededContent = activeTool === 'maps' ? { name: selectedContentRow?.name || selectedContentItem.name, description: selectedContentRow?.description || '', difficulty: selectedContentRow?.difficulty || '', unlockRequirement: selectedContentRow?.unlock_requirement || selectedContentItem.unlockRequirement || '', imageUrl: selectedContentRow?.image_url || selectedContentItem.image || '' } : { name: selectedContentRow?.name || selectedContentItem.name, description: selectedContentRow?.description || '', chances: selectedContentRow?.chances || {}, obtain: selectedContentRow?.obtain || '', effect: selectedContentRow?.effect || '', imageUrl: selectedContentRow?.image_url || selectedContentItem.imageUrl || '' };
    setContentForm(seededContent);
    setContentImageFile(null);
    baseline('content', seededContent);
    const contentDraft = loadFormDraft(activeTool === 'maps' ? 'maps' : 'crates');
    if (contentDraft?.slug === selectedContentItem.slug) {
      setContentForm(contentDraft.form);
      setMessage(`↩️ Restored your unsaved ${activeTool === 'maps' ? 'map' : 'crate'} draft (not published yet).`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, selectedContentItem?.slug]);

  const filteredUnits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = unitsWithImages.filter((unit) => {
      const matchesText = fuzzyMatch(q, `${unit.name || ''} ${unit.slug || ''} ${unit.rarity || ''} ${unit.type || ''}`);
      const matchesFilter = unitFilter === 'all' || (unitFilter === 'live' ? (activeTool === 'values' ? valueRows : wikiRows).some((row) => row.slug === unit.slug) : unit.rarity === unitFilter);
      return matchesText && matchesFilter;
    });
    const custom = filtered.filter((u) => u.customUnit);
    const regular = filtered.filter((u) => !u.customUnit).slice(0, Math.max(20, 1000 - custom.length));
    return [...custom, ...regular];
  }, [query, unitsWithImages, unitFilter, activeTool, valueRows, wikiRows]);

  const tradeValue = computeTradeValue(valueForm.baseValue, valueForm.demand, valueForm.scarcity);

  function selectUnit(unitOrSlug) {
    if (!unitOrSlug) return;
    const targetSlug = typeof unitOrSlug === 'string' ? unitOrSlug : unitOrSlug.slug;
    if (targetSlug) {
      setSelectedSlug(targetSlug);
      setMessage('');
    }
  }
  function updateValueField(key, value) {
    setValueForm((prev) => ({ ...prev, [key]: value }));
  }
  function updateWikiField(key, value) {
    setWikiForm((prev) => ({ ...prev, [key]: value }));
  }

  async function signIn(event) {
    event.preventDefault();
    setAuthMessage('');
    const cleanEmail = email.trim().toLowerCase();
    const passcode = password.trim();
    if (!cleanEmail || !cleanEmail.includes('@') || !passcode) {
      setAuthMessage('⚠️ Enter your team email and password.');
      return;
    }

    setAdminLoading(true);
    try {
      const response = await fetch(`${APEX_KV_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email: cleanEmail, password: passcode }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        setAuthMessage(`⚠️ Login failed: ${errData.error || 'Incorrect email or password.'}`);
        setAdminLoading(false);
        return;
      }

      const loginData = await response.json().catch(() => ({}));
      // The /login response confirms the secret only. Its role field is not
      // trusted; only an authenticated, no-store GET /roles may grant UI access.
      saveAdminCredentials(cleanEmail, passcode);
      await requestAdminSession(cleanEmail, passcode);
      const { ok, status, roles } = await fetchAdminRoles();
      const liveRole = roles?.[cleanEmail];
      if (!ok || !isAdminRole(liveRole)) {
        clearAdminCredentials();
        setAdminUser(null);
        setSession(null);
        setAuthMessage(status === 404 || status === 0
          ? '⚠️ Login succeeded, but live team authorization is unavailable. No admin access was granted.'
          : '⚠️ Login succeeded, but this account is not authorized by the live team roster.');
        setAdminLoading(false);
        return;
      }

      registerRuntimeTeamMember(cleanEmail, { name: loginData.name, roleKey: liveRole });
      setMustChangePassword(loginData.mustChangePassword === true || passcode === 'apex2026');
      setSession({ user: { id: cleanEmail, email: cleanEmail } });
      setAdminUser({ email: cleanEmail, role: liveRole });
      setPreviewMode(true);
      setAuthMessage('✓ Sign-in and live team authorization verified.');
      notifyAdminAuthChange();
    } catch (e) {
      clearAdminCredentials();
      setAdminUser(null);
      setSession(null);
      setAuthMessage(`⚠️ Could not verify access with the live team service: ${e.message}`);
    }
    setAdminLoading(false);
  }

  async function signOut() {
    clearAdminCredentials();
    setSession(null);
    setAdminUser(null);
    setAuthMessage('');
    setValueRows([]);
    setWikiRows([]);
    setMapRows([]);
    setCrateRows([]);
    notifyAdminAuthChange();
  }

  async function updatePassword(event) {
    event.preventDefault();
    setAuthMessage('');
    const cleanEmail = email.trim().toLowerCase();
    const currentPass = password.trim();
    const nextPasscode = newPassword.trim();
    const confirm = confirmPassword.trim();

    if (scorePasscode(nextPasscode).score < 3) {
      setAuthMessage('⚠️ Passcode too weak — use at least 12 characters with a capital letter and a number (symbols help).');
      return;
    }
    if (nextPasscode.length < 12) {
      setAuthMessage('⚠️ New password must be at least 12 characters.');
      return;
    }
    if (nextPasscode !== confirm) {
      setAuthMessage('⚠️ New password and confirmation do not match.');
      return;
    }

    setResetSaving(true);
    try {
      const response = await fetch(`${APEX_KV_URL}/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: cleanEmail, currentPassword: currentPass, newPassword: nextPasscode }),
      });
      
      if (response.ok) {
        // Success: wipe every stored credential + session so the editor is
        // fully logged out, then route back to the LOGIN screen so they must
        // verify their NEW password immediately.
        clearAdminCredentials();
        setSession(null);
        setAdminUser(null);
        setValueRows([]);
        setWikiRows([]);
        setMapRows([]);
        setCrateRows([]);
        setEmail('');
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setMustChangePassword(false);
        setAuthMessage('✅ Password updated successfully! You have been logged out for security. Please log in below with your NEW password to verify it works.');
        notifyAdminAuthChange();
        navigate('/admin');
      } else {
        const errData = await response.json().catch(() => ({}));
        setAuthMessage(`⚠️ Error: ${errData.error || 'Could not update password.'}`);
      }
    } catch (e) {
      setAuthMessage(`⚠️ Error: Could not connect to the database: ${e.message}`);
    }
    setResetSaving(false);
  }

  // Create a REAL unit (owner/editor tool): writes a WIKI row for a slug
  // outside the static roster — the site picks it up as a genuine unit with
  // its own page, shiny variant and Values entry.
  const existingSlugs = useMemo(() => new Set([...ALL_UNITS.map((u) => u.slug), ...(createdUnits || []).map((u) => u.slug)]), [createdUnits]);
  const mapSlugs = useMemo(() => new Set([...ALL_MAPS.map((m) => m.slug), ...(createdMaps || []).map((m) => m.slug)]), [createdMaps]);
  const skinSlugs = useMemo(() => new Set([...ALL_SKINS.map((m) => m.slug), ...ALL_SHINY_SKINS.map((m) => m.slug), ...(createdSkins || []).map((m) => m.slug)]), [createdSkins]);
  const materialSlugs = useMemo(() => new Set([...MATERIALS.map((m) => m.slug), ...(createdMaterials || []).map((m) => m.slug)]), [createdMaterials]);

  async function handleCreateUnit(payload) {
    if (!wikiAllowed) return;
    if (!(await verifySession())) return;
    setLocalWikiOverride(payload.slug, payload);
    setWikiRows((prev) => [payload, ...prev.filter((r) => r.slug !== payload.slug)]);
    logChange(payload.slug, 'wiki', `Created unit ${payload.name} (${payload.rarity})`);
    setMessage(`✓ Created ${payload.name}! Now fill in its stat sheet below — Ctrl+S saves as you go.`);
    setMessageAction(null);
    setActiveTool('wiki');
    setSelectedSlug(payload.slug);
    setActiveView('wiki');
    try { await Promise.all([refreshAdminData(), refresh(), refreshWiki()]); } catch { /* ignore */ }
    queueCloudPublish('wiki', payload.slug);
  }

  // Delete ANY unit (built-in or created) from the entire site: it vanishes
  // from Values, WIKI, search and counts everywhere until restored. Local
  // mark = instant; the KV registry (bundle.deletedUnits) = global. The
  // shiny variant goes with the base.
  const [restoringUnit, setRestoringUnit] = useState(null);

  async function deleteUnit() {
    if (!wikiAllowed || !selectedUnit) return;
    if (!(await verifySession())) return;
    const baseSlug = selectedUnit.slug.replace(/^shiny-/, '');
    if (!window.confirm(`Delete "${selectedUnit.name}" from the ENTIRE site?\n\nIt disappears from Values, the WIKI, search and counts — everywhere. You can restore it later from Logs & Info.`)) return;
    const name = selectedUnit.name;
    clearFormDraft('wiki');
    clearFormDraft('value');
    // IMPORTANT: the unit's wiki/value rows are KEPT (local + KV). The
    // deleted-units registry is what hides it site-wide — and keeping the
    // rows is what makes restore possible. Deleting the rows here used to
    // destroy created units forever (they had no other copy of their data).
    markLocalUnitDeleted(baseSlug);
    removeCachedWikiImage(baseSlug);
    setWikiRows((prev) => prev.filter((r) => r.slug !== baseSlug && r.slug !== `shiny-${baseSlug}`));
    setValueRows((prev) => prev.filter((r) => r.slug !== baseSlug && r.slug !== `shiny-${baseSlug}`));
    setSelectedSlug(generatedUnits.find((u) => !isUnitDeleted(u.slug))?.slug || '');
    setMessage(`🗑️ Deleted "${name}" from the site. Restore it any time in Logs & Info.`);
    setMessageAction(null);
    setDraftsVersion((v) => v + 1);
    try { await Promise.all([refreshAdminData(), refresh()]); } catch { /* ignore */ }
    // Global registry + leftover-row cleanup (idempotent; the registry
    // endpoint rides the pending worker deploy — until then the local mark
    // still hides the unit in this browser).
    const res = await addDeletedUnit(baseSlug);
    if (!res.ok && res.status === 404) setMessage(`🗑️ Deleted "${name}" locally — syncs site-wide once the worker update is deployed.`);
  }

  async function handleRestoreUnit(slug) {
    setRestoringUnit(slug);
    try {
      unmarkLocalUnitDeleted(slug);
      // HONEST RESTORE: the old code ignored the worker's answer and always
      // claimed success — a rejected restore (expired login, old worker)
      // looked like it worked while the unit stayed hidden forever.
      const res = await restoreDeletedUnit(slug).catch(() => ({ ok: false, status: 0 }));
      if (!res.ok) {
        if (res.status === 401) {
          setMessage(`⚠️ Could not restore "${slug}" — your login expired. Log in again, then press Restore once more.`);
          setMessageAction(null);
          return;
        }
        // Local mark is cleared; the site-wide registry syncs once the
        // worker update is deployed. Say so instead of claiming success.
        setMessage(`↩️ "${slug}" is restored in this browser. It returns for everyone once the worker update is deployed.`);
        setMessageAction(null);
        await refreshAdminData().catch(() => {});
        return;
      }
      // DEEP RESTORE: units deleted by the OLD code had their rows wiped
      // from the database. If this unit's data is missing, rebuild it from
      // the server-side edit history (every save was recorded there).
      const revived = await resurrectUnitFromHistory(slug);
      await Promise.all([refreshAdminData(), refresh()]);
      setMessage(revived
        ? `↩️ Restored "${slug}" — its data was rebuilt from edit history and it is live everywhere again.`
        : `↩️ Restored "${slug}" — it is live everywhere again.`);
      setMessageAction(null);
    } finally {
      setRestoringUnit(null);
    }
  }

  // Rebuild a wiped unit's rows (wiki + value, base and shiny) from the
  // worker's edit history. Returns true if anything was rebuilt.
  async function resurrectUnitFromHistory(slug) {
    if (!session?.user?.id) return false;
    let rebuilt = false;
    for (const section of ['wiki', 'value']) {
      for (const s of [slug, `shiny-${slug}`]) {
        try {
          const history = await fetchUnitHistory(section, s);
          if (!Array.isArray(history) || !history.length) continue;
          // newest record that still carries data (after for edits, before
          // for the wipe-delete itself)
          let row = null;
          for (let i = history.length - 1; i >= 0; i -= 1) {
            const r = history[i];
            const candidate = r?.after || r?.before;
            if (candidate && typeof candidate === 'object' && (candidate.slug || r.slug === s)) { row = candidate; break; }
          }
          if (!row) continue;
          const payload = { ...row, slug: s, resurrected: true, resurrected_at: new Date().toISOString() };
          if (section === 'wiki') setLocalWikiOverride(s, payload);
          else setLocalValueOverride(s, payload);
          await pushKvEntry(section, s, payload).catch(() => {});
          logChange(s, section, `Deep-restore: rebuilt ${section} row from edit history`);
          rebuilt = true;
        } catch { /* history unavailable — skip */ }
      }
    }
    return rebuilt;
  }

  // Materials editor (editing; creation lives in the Create hub)
  const [materialSlug, setMaterialSlug] = useState(null);
  const [materialQuery, setMaterialQuery] = useState('');
  const [materialForm, setMaterialForm] = useState({ name: '', description: '', effect: '', obtainText: '', imageUrl: null });
  const [materialImageFile, setMaterialImageFile] = useState(null);

  const materialList = useMemo(() => {
    // Static roster merged with the materials lane (own system — never wiki
    // rows, never units, never shiny variants).
    const base = MATERIALS.map((m) => {
      const row = materialRowMap?.[m.slug];
      return row ? { ...m, name: row.name || m.name, description: row.description || m.description || '', effect: row.effect || '', obtain: Array.isArray(row.obtain) ? row.obtain : [], imageUrl: row.image_url ?? row.imageUrl ?? null, documented: true } : { ...m, description: m.description || '', effect: m.effect || '', obtain: m.obtain || [], imageUrl: m.imageUrl || null };
    });
    const q = materialQuery.trim().toLowerCase();
    return [...base, ...(createdMaterials || [])].filter((m) => !q || String(m.name).toLowerCase().includes(q) || m.slug.includes(q));
  }, [materialRowMap, createdMaterials, materialQuery]);

  const selectedMaterial = materialList.find((m) => m.slug === materialSlug) || materialList[0];

  // CLEAR THE WORKSPACE (one time): materials used to be stored as WIKI rows
  // with a kind marker. They now live in their OWN system. On first load we
  // sweep the local WIKI lane: real material rows migrate to the materials
  // lane; any 'shiny-' material junk (there are NO shiny materials) is
  // deleted outright.
  const materialsSweptRef = useRef(false);
  useEffect(() => {
    if (materialsSweptRef.current) return;
    materialsSweptRef.current = true;
    try {
      const wikiLane = loadLocalWikiOverrides() || {};
      const legacy = Object.entries(wikiLane).filter(([, row]) => row && row.kind === 'material');
      if (!legacy.length) return;
      let moved = 0;
      let dropped = 0;
      legacy.forEach(([slug, row]) => {
        setLocalWikiOverride(slug, null); // remove from the WIKI workspace
        if (slug.startsWith('shiny-')) { dropped += 1; return; }
        setLocalMaterialOverride(slug, row); // into the materials system
        moved += 1;
      });
      logChange('materials', 'system', `Materials moved to their own system (${moved} migrated, ${dropped} shiny junk dropped)`);
    } catch { /* ignore */ }
  }, []);

  const materialSeedRef = useRef(null);
  useEffect(() => {
    if (!selectedMaterial) return;
    if (materialSeedRef.current === selectedMaterial.slug) return;
    materialSeedRef.current = selectedMaterial.slug;
    setMaterialForm({ name: selectedMaterial.name || '', description: selectedMaterial.description || '', effect: selectedMaterial.effect || '', obtainText: (selectedMaterial.obtain || []).join('\n'), imageUrl: selectedMaterial.imageUrl || null });
    setMaterialImageFile(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMaterial?.slug]);

  async function saveMaterial() {
    if (!wikiAllowed || !selectedMaterial) return;
    if (!session?.user?.id) { setMessage('Session expired. Please log in again.'); return; }
    if (!(await verifySession())) return;
    setSaving(true);
    setMessage('');
    try {
      let imageUrl = materialForm.imageUrl || null;
      if (materialImageFile) imageUrl = await uploadUnitImage(materialImageFile, selectedMaterial.slug, session);
      const payload = {
        slug: selectedMaterial.slug,
        name: materialForm.name.trim() || selectedMaterial.slug,
        kind: 'material',
        description: materialForm.description.trim(),
        effect: materialForm.effect.trim(),
        obtain: materialForm.obtainText.split('\n').map((line) => line.trim()).filter(Boolean),
        image_url: imageUrl,
        updated_at: new Date().toISOString(),
        updated_by: session.user.email,
      };
      setLocalMaterialOverride(payload.slug, payload);
      logChange(payload.slug, 'material', `Material updated: ${payload.name}`);
      setMessage(`✓ Saved material "${payload.name}"!`);
      setMessageAction(null);
      materialSeedRef.current = null; // re-seed from the saved state
      try { await Promise.all([refreshAdminData(), refreshWiki()]); } catch { /* ignore */ }
      queueCloudPublish('materials', payload.slug);
    } catch (error) {
      setMessage(`Material save failed: ${errorMessage(error)}`);
    }
    setSaving(false);
  }

  // Create hub handlers (real entities, no "custom" concept)
  async function handleCreateMap(payload) {
    if (!wikiAllowed) return;
    if (!(await verifySession())) return;
    setLocalMapOverride(payload.slug, payload);
    setMapRows((prev) => [payload, ...prev.filter((r) => r.slug !== payload.slug)]);
    logChange(payload.slug, 'map', `Created map ${payload.name}`);
    setMessage(`✓ Created map "${payload.name}"! Now fill in its details in the Maps editor.`);
    setMessageAction(null);
    setActiveView('maps');
    setActiveTool('maps');
    setContentSlug(payload.slug);
    try { await Promise.all([refreshAdminData(), refreshContent()]); } catch { /* ignore */ }
    queueCloudPublish('map', payload.slug);
  }

  async function handleCreateSkin(payload) {
    if (!wikiAllowed) return;
    if (!(await verifySession())) return;
    setLocalWikiOverride(payload.slug, payload);
    setWikiRows((prev) => [payload, ...prev.filter((r) => r.slug !== payload.slug)]);
    logChange(payload.slug, 'skin', `Created skin ${payload.name}${payload.shiny ? ' (Shiny)' : ''}`);
    setMessage(`✓ Created skin "${payload.name}"! It is live on the skins pages.`);
    setMessageAction(null);
    try { await Promise.all([refreshAdminData(), refreshWiki()]); } catch { /* ignore */ }
    queueCloudPublish('wiki', payload.slug);
  }

  async function handleCreateMaterial(payload) {
    if (!wikiAllowed) return;
    if (!(await verifySession())) return;
    setLocalMaterialOverride(payload.slug, payload);
    logChange(payload.slug, 'material', `Created material ${payload.name}`);
    setMessage(`✓ Created material "${payload.name}"! Edit it any time under Materials.`);
    setMessageAction(null);
    setActiveView('materials');
    try { await Promise.all([refreshAdminData(), refreshWiki()]); } catch { /* ignore */ }
    queueCloudPublish('materials', payload.slug);
  }

  // Re-check the authenticated live roster before every privileged write.
  // No cached/static role, /changes probe, offline response, or 404 grants access.
  async function verifySession() {
    const cleanEmail = String(session?.user?.email || getAdminEmail() || '').trim().toLowerCase();
    if (!cleanEmail) return false;
    try {
      const { ok, status, roles } = await fetchAdminRoles();
      const liveRole = roles?.[cleanEmail];
      if (ok && isAdminRole(liveRole)) {
        registerRuntimeTeamMember(cleanEmail, { roleKey: liveRole });
        setAdminUser({ email: cleanEmail, role: liveRole });
        return true;
      }
      setAdminUser(null);
      if (status === 401 || status === 403) {
        clearAdminCredentials();
        setSession(null);
        setMustChangePassword(false);
      }
      setMessage('⚠️ Live team authorization could not be verified. This action was blocked; any unsaved changes remain a local draft.');
      return false;
    } catch {
      setAdminUser(null);
      setMessage('⚠️ The live team service is unavailable, so this action was blocked. Any unsaved changes remain a local draft.');
      return false;
    }
  }

  // Log out everywhere (#22): rotates the passcode server-side and saves the
  // new one here — every other device's saved login becomes invalid instantly.
  async function handleLogoutEverywhere() {
    if (!window.confirm('Log out ALL other devices? Your passcode will be rotated — only this browser stays signed in.')) return;
    try {
      const result = await logoutEverywhere();
      if (result.ok && result.passcode) {
        saveAdminCredentials(getAdminEmail(), result.passcode);
        setAuthMessage('✓ All other devices were logged out. Your new passcode was saved in this browser automatically.');
      } else {
        setAuthMessage(`⚠️ Could not log out everywhere: ${result.error || 'server error'} (needs the updated worker deployed).`);
      }
    } catch (e) {
      setAuthMessage(`⚠️ Could not log out everywhere: ${e.message}`);
    }
  }

  // Unpublished-work indicator (#20)
  // Honest definition of "unsaved": live form drafts (autosaved, not yet
  // saved/published) + deletions that have not reached the cloud yet.
  const SECTION_META = {
    value: { icon: '💰', tool: 'values' },
    wiki: { icon: '📖', tool: 'wiki' },
    maps: { icon: '🗺️', tool: 'maps' },
    crates: { icon: '📦', tool: 'crates' },
  };

  const draftEntries = useMemo(() => {
    void draftsVersion;
    const entries = [];
    for (const kind of ['value', 'wiki', 'maps', 'crates']) {
      const draft = loadFormDraft(kind);
      if (draft?.slug) entries.push({ type: 'form', kind, slug: draft.slug });
    }
    const deleted = loadLocalDeletedOverrides() || {};
    Object.entries(deleted).forEach(([section, slugs]) =>
      (slugs || []).forEach((slug) => entries.push({ type: 'delete', kind: section, slug })));
    return entries;
  }, [draftsVersion]);

  function openDraft(entry) {
    const meta = SECTION_META[entry.kind] || SECTION_META.value;
    if (entry.kind === 'value' || entry.kind === 'wiki') {
      setActiveTool(meta.tool);
      setSelectedSlug(entry.slug);
    } else {
      setActiveTool(meta.tool);
      setContentSlug(entry.slug);
    }
    setDraftsOpen(false);
  }

  function discardDraft(entry) {
    if (entry.type === 'form') clearFormDraft(entry.kind);
    else unmarkLocalOverrideDeleted(entry.kind, entry.slug);
    setDraftsVersion((v) => v + 1);
  }

  async function publishPendingDelete(entry) {
    const ok = await deleteEntryFromKV(entry.kind, entry.slug);
    if (ok) {
      unmarkLocalOverrideDeleted(entry.kind, entry.slug);
      setDraftsVersion((v) => v + 1);
      refreshAdminData().catch(() => {});
    }
  }

  function handleSelectRecent(entry) {
    setActiveTool(entry.kind === 'values' ? 'values' : 'wiki');
    setSelectedSlug(entry.slug);
  }

  // Keep the displayed role fresh, and re-check immediately on tab focus.
  // Privileged writes still do their own uncached verification below.
  useEffect(() => {
    if (!session?.user?.id) return undefined;
    const refreshRole = () => { verifySession(); };
    const timer = window.setInterval(refreshRole, 15000);
    window.addEventListener('focus', refreshRole);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshRole);
    };
  }, [session?.user?.id]);

  // SPREADSHEET MODE: save a batch of value rows. Each row follows the exact
  // same canonical path as a single save (local override + row state + log +
  // background publish), so nothing can drift between the two editors.
  async function saveSpreadsheetRows(rows) {
    if (!valueAllowed || !rows?.length) return false;
    if (!(await verifySession())) return false;
    setSaving(true);
    try {
      // Never infer an absent remote row from a failed/offline request. The
      // server snapshot determines whether a patch or a full seed is safe.
      const versionResponse = await fetch(`${APEX_KV_URL}/version`, { cache: 'no-store' });
      const version = versionResponse.ok ? (await versionResponse.json()).version : null;
      if (!isWorkerAtLeast(version, EXPECTED_WORKER_VERSION)) {
        throw new Error(`Spreadsheet publishing requires the coordinated worker update (${EXPECTED_WORKER_VERSION}).`);
      }
      const response = await fetch(`${APEX_KV_URL}/overrides`, { headers: getAdminHeaders(), cache: 'no-store' });
      if (!response.ok) throw new Error(`Database refresh failed (HTTP ${response.status}). Edits were not queued.`);
      const bundle = await response.json();
      if (!bundle || typeof bundle.valueOverrides !== 'object' || Array.isArray(bundle.valueOverrides)) {
        throw new Error('The database returned an invalid values section. Edits were not queued.');
      }
      // Validate the entire batch before changing any local or remote rows.
      const validated = rows.map((row) => {
        const changes = makeSpreadsheetPatch(row.changes);
        const exists = Object.prototype.hasOwnProperty.call(bundle.valueOverrides, row.slug);
        const outbound = exists ? changes : { ...makeSpreadsheetInitialRow(row.form), ...changes };
        return { ...row, changes, outbound };
      });
      const local = loadLocalValueOverrides() || {};
      for (const row of validated) {
        const stamp = { updated_at: new Date().toISOString(), updated_by: session.user.email };
        // Keep current visible values and other draft data locally. Publish
        // only changed columns for existing records, avoiding stale overwrites.
        const previous = valueRows.find((item) => item.slug === row.slug) || {};
        const payload = { ...previous, ...(local[row.slug] || {}), ...row.outbound, ...row.changes, slug: row.slug, ...stamp };
        setLocalValueOverride(row.slug, payload);
        setValueRows((prev) => [payload, ...prev.filter((item) => item.slug !== row.slug)]);
        logChange(row.slug, 'value', `Spreadsheet draft saved: ${row.name}`);
        queueCloudPublish('value', row.slug, { ...row.outbound, ...stamp });
      }
      setDraftsVersion((v) => v + 1);
      setMessage(`Saved ${validated.length} local draft${validated.length === 1 ? '' : 's'}; cloud publishing is queued.`);
      setMessageAction(null);
      return true;
    } catch (error) {
      const message = errorMessage(error, 'Could not save spreadsheet edits.');
      setMessage(`⚠️ ${message} Your spreadsheet edits remain unsaved.`);
      throw new Error(message);
    } finally {
      setSaving(false);
    }
  }

  // BULK SHINY SYNC: recompute + publish the selected shiny variants.
  async function handleShinySync(selectedBaseSlugs) {
    if (!wikiAllowed || !selectedBaseSlugs?.length) return false;
    if (!(await verifySession())) return false;
    const bySlug = new Map((wikiRows || []).map((r) => [r.slug, r]));
    let synced = 0;
    for (const baseSlug of selectedBaseSlugs) {
      const baseRow = bySlug.get(baseSlug);
      const unit = (units || []).find((u) => u.slug === baseSlug);
      if (!baseRow || !unit) continue;
      const payload = buildShinyPayload(baseRow, unit, units);
      if (!payload) continue;
      setLocalWikiOverride(payload.slug, payload);
      setWikiRows((prev) => [payload, ...prev.filter((r) => r.slug !== payload.slug)]);
      queueCloudPublish('wiki', payload.slug);
      synced += 1;
    }
    logChange('shiny-sync', 'wiki', `Shiny sync: ${synced} variants re-synced`);
    setMessage(`✨ Re-synced ${synced} shiny variant${synced > 1 ? 's' : ''}! — ☁️ publishing live in the background…`);
    setMessageAction(null);
    return true;
  }

  async function saveValue() {
    if (!valueAllowed || !selectedUnit) return;
    if (!session?.user?.id) {
      setMessage('Session expired. Please log in again.');
      return;
    }
    // Pre-flight credential check: fail BEFORE saving (drafts are preserved),
    // never after the editor already typed a full form.
    if (!(await verifySession())) return;
    // Commit any pending range input and get the parsed values directly
    let committedRange = null;
    if (commitRangeRef.current) committedRange = commitRangeRef.current();
    // Apply committed range to form state synchronously before normalizing
    const formSnapshot = { ...valueForm };
    if (committedRange) {
      formSnapshot.baseValue = committedRange.baseValue;
      formSnapshot.baseValueMax = committedRange.baseValueMax;
    }
    setSaving(true);
    setMessage('');
    try {
      const next = normalizeValueForm(formSnapshot);
      const currentValue = selectedValueRow?.base_value || 0;

      // Record value change for trend graph
      recordValueChange(selectedUnit.slug, currentValue, { value: next.baseValue, gems: next.gems, coins: next.coins });

      // Push to undo stack
      undoRedo.push({ kind: 'value', form: valueForm, slug: selectedUnit.slug, at: Date.now() });

      // SANDBOX→KV FLOW (the one canonical save path): write the local
      // override as the canonical draft, then publish the whole bundle to the
      // Cloudflare KV database. The publish makes it live for all players.
      const payload = {
        slug: selectedUnit.slug,
        base_value: next.baseValue, baseValue: next.baseValue,
        base_value_max: next.baseValueMax, baseValueMax: next.baseValueMax,
        gems: next.gems, coins: next.coins,
        gems_max: next.gemsMax, gemsMax: next.gemsMax,
        coins_max: next.coinsMax, coinsMax: next.coinsMax,
        demand: next.demand, scarcity: next.scarcity, trend: next.trend, notes: next.notes,
        updated_at: new Date().toISOString(), updated_by: session.user.email
      };
      setLocalValueOverride(selectedUnit.slug, payload);
      setValueRows((prev) => {
        const filtered = prev.filter((r) => r.slug !== selectedUnit.slug);
        return [payload, ...filtered];
      });
      justSavedRef.current = true;
      logChange(selectedUnit.slug, 'value', `Value: ${formatSiteNumber(next.baseValue)}${next.baseValueMax ? '-' + formatSiteNumber(next.baseValueMax) : ''} | Gems: ${formatSiteNumber(next.gems)} | Coins: ${formatSiteNumber(next.coins)} | ${next.demand} / ${next.scarcity}`);
      setMessage(`✓ Saved! Value: ${formatSiteNumber(next.baseValue)}${next.baseValueMax ? '-' + formatSiteNumber(next.baseValueMax) : ''} | Gems: ${formatSiteNumber(next.gems)} | Coins: ${formatSiteNumber(next.coins)} — ☁️ publishing live…`);
      setMessageAction(null);
      baseline('value', valueForm); // the on-screen form IS what was saved
      clearFormDraft('value');
      pushRecentEdit({ slug: selectedUnit.slug, name: selectedUnit.name || selectedUnit.slug, kind: 'values' });
      setRecentEdits(loadRecentEdits());
      setDraftsVersion((v) => v + 1);
      queueCloudPublish('value', selectedUnit.slug); // background: never blocks the button
    } catch (error) {
      setMessage(`Save failed: ${errorMessage(error)}`);
    }
    setSaving(false);
  }

  async function resetValue() {
    if (!valueAllowed || !selectedUnit) return;
    clearFormDraft('value');
    setLocalValueOverride(selectedUnit.slug, null);
    markLocalOverrideDeleted('value', selectedUnit.slug);
    setMessage(`Marked ${selectedUnit.name} for deletion locally; publishing…`);
    setValueRows((prev) => [...prev]);
    try {
      await refresh();
      await refreshAdminData();
    } catch {
      // ignore
    }
    deleteEntryFromKV('value', selectedUnit.slug);
  }

  async function saveWiki() {
    if (!wikiAllowed || !selectedUnit) return;
    if (!session?.user?.id) {
      setMessage('Session expired. Please log in again.');
      return;
    }
    // Pre-flight credential check: fail BEFORE saving (drafts are preserved),
    // never after the editor already typed a full form.
    if (!(await verifySession())) return;
        undoRedo.push({ kind: 'wiki', form: wikiForm, slug: selectedUnit.slug, at: Date.now() });
    setSaving(true);
    setMessage('');
    try {
      const minMaxStats = linesToObject(wikiForm.minMaxStatsText);
      const upgrades = (wikiForm.upgradeForms || []).map(formToUpgrade);
      const obtain = wikiForm.obtainText.split('\n').map((line) => line.trim()).filter(Boolean);
      let imageUrl = wikiForm.imageUrl || null;
      if (wikiImageFile) {
        imageUrl = await uploadUnitImage(wikiImageFile, selectedUnit.slug, session);
      }
      // SANDBOX→KV FLOW: local override (canonical draft) → publish bundle.
      const payload = {
        slug: selectedUnit.slug,
        name: wikiForm.name || selectedUnit.name, rarity: selectedUnit.rarity, description: wikiForm.description, type: wikiForm.type,
        raw_type: wikiForm.rawType, category: wikiForm.category, placement_limit: wikiForm.placementLimit,
        total_cost: wikiForm.totalCost, early_game_rank: wikiForm.earlyGameRank || null, late_game_rank: wikiForm.lateGameRank || null,
        passive: wikiForm.passive, ability: wikiForm.ability, synergy: wikiForm.synergy,
        obtain, min_max_stats: minMaxStats, upgrades, image_url: imageUrl, updated_at: new Date().toISOString(),
        updated_by: session.user.email,
      };
      setLocalWikiOverride(selectedUnit.slug, payload);
      setWikiRows((prev) => {
        const filtered = prev.filter((r) => r.slug !== selectedUnit.slug);
        return [payload, ...filtered];
      });
      // Re-seed the form from the CANONICAL saved payload and clear the
      // pending image file — otherwise `wikiDirty` stays true forever
      // (`|| !!wikiImageFile`) and the form appears unsaved/reverted.
      setWikiForm(wikiRowToForm(payload, selectedUnit));
      setWikiImageFile(null);
      baseline('wiki', wikiRowToForm(payload, selectedUnit));
      if (imageUrl) saveCachedWikiImage(selectedUnit.slug, imageUrl);
      setMessage('✓ Saved WIKI override! Auto-syncing Shiny variant…');
      logChange(selectedUnit.slug, 'wiki', `Wiki updated: ${wikiForm.name || selectedUnit.name}`);
      // AUTO-SYNC: silently generate the Shiny variant with 1.5× damage
      try {
        await autoSyncShinyVariant(payload, selectedUnit, units, session, setLocalWikiOverride, setWikiRows, setLocalWikiOverride);
      } catch (e) {
        console.warn('Shiny auto-sync skipped:', e);
      }
      try {
        refreshWiki();
      } catch {
        // ignore
      }
      queueCloudPublish('wiki', selectedUnit.slug); // background: never blocks the button
      clearFormDraft('wiki');
      pushRecentEdit({ slug: selectedUnit.slug, name: selectedUnit.name || selectedUnit.slug, kind: 'wiki' });
      setRecentEdits(loadRecentEdits());
      setDraftsVersion((v) => v + 1);
      // The shiny auto-sync above wrote its own local draft — publish it too.
      const shinySlug = makeShinySlug(selectedUnit.slug);
      if (shinySlug !== selectedUnit.slug) {
        queueCloudPublish('wiki', shinySlug);
      }
    } catch (error) {
      setMessage(`Wiki save failed: ${errorMessage(error)}`);
    }
    setSaving(false);
  }

  async function saveContent() {
    if (!wikiAllowed || !selectedContentItem) return;
    if (!session?.user?.id) {
      setMessage('Session expired. Please log in again.');
      return;
    }
    // Pre-flight credential check: fail BEFORE saving (drafts are preserved),
    // never after the editor already typed a full form.
    if (!(await verifySession())) return;
        undoRedo.push({ kind: 'content', form: contentForm, slug: selectedContentItem.slug, at: Date.now() });
    setSaving(true); setMessage('');
    try {
      const mapsMode = activeTool === 'maps';
      const imageUrl = contentImageFile ? await uploadContentImage(contentImageFile, mapsMode ? 'maps' : 'crates', selectedContentItem.slug, session) : (contentForm.imageUrl || null);
      const payload = mapsMode ? { slug: selectedContentItem.slug, name: contentForm.name, description: contentForm.description || null, difficulty: contentForm.difficulty || null, unlock_requirement: contentForm.unlockRequirement || null, image_url: imageUrl, updated_by: session.user.email, updated_at: new Date().toISOString() } : { slug: selectedContentItem.slug, name: contentForm.name, description: contentForm.description || null, image_url: imageUrl, chances: contentForm.chances || {}, obtain: contentForm.obtain || null, effect: contentForm.effect || null, updated_by: session.user.email, updated_at: new Date().toISOString() };

      // SANDBOX→KV FLOW: write the local override, update the rows state,
      // then publish this ONE entry to Cloudflare KV (concurrent-safe).
      if (mapsMode) {
        setLocalMapOverride(selectedContentItem.slug, payload);
        setMapRows((prev) => {
          const filtered = prev.filter((r) => r.slug !== selectedContentItem.slug);
          return [payload, ...filtered];
        });
      } else {
        setLocalCrateOverride(selectedContentItem.slug, payload);
        setCrateRows((prev) => {
          const filtered = prev.filter((r) => r.slug !== selectedContentItem.slug);
          return [payload, ...filtered];
        });
      }
      // Re-seed the form from the CANONICAL saved payload (mapping the
      // snake_case row fields back onto the camelCase form fields, with the
      // same fallbacks the init effect uses) and clear the pending image
      // file — this is what makes the "● Unsaved Changes" pill disappear.
      const savedContent = mapsMode
        ? {
            name: payload.name || selectedContentItem.name,
            description: payload.description || '',
            difficulty: payload.difficulty || '',
            unlockRequirement: payload.unlock_requirement || selectedContentItem.unlockRequirement || '',
            imageUrl: payload.image_url || selectedContentItem.image || '',
          }
        : {
            name: payload.name || selectedContentItem.name,
            description: payload.description || '',
            chances: payload.chances || {},
            obtain: payload.obtain || '',
            effect: payload.effect || '',
            imageUrl: payload.image_url || selectedContentItem.imageUrl || '',
          };
      setContentForm(savedContent);
      setContentImageFile(null);
      baseline('content', savedContent);
      setMessage(`✓ Saved ${mapsMode ? 'map' : 'crate'} override!`);
      clearFormDraft(activeTool === 'maps' ? 'maps' : 'crates');
      setDraftsVersion((v) => v + 1);
      logChange(selectedContentItem.slug, mapsMode ? 'map' : 'crate', `${mapsMode ? 'Map' : 'Crate'} updated: ${contentForm.name}`);
      queueCloudPublish(mapsMode ? 'map' : 'crate', selectedContentItem.slug);
    } catch (error) { setMessage(`Content save failed: ${errorMessage(error)}`); }
    setSaving(false);
  }

  async function resetContent() {
    if (!selectedContentItem) return;
    const mapsMode = activeTool === 'maps';
    if (mapsMode) {
      setLocalMapOverride(selectedContentItem.slug, null);
      markLocalOverrideDeleted('map', selectedContentItem.slug);
      setMapRows((prev) => prev.filter((r) => r.slug !== selectedContentItem.slug));
    } else {
      setLocalCrateOverride(selectedContentItem.slug, null);
      markLocalOverrideDeleted('crate', selectedContentItem.slug);
      setCrateRows((prev) => prev.filter((r) => r.slug !== selectedContentItem.slug));
    }
    setMessage('Content override marked for deletion locally; publishing…');
    const resetContentForm = mapsMode
      ? { name: selectedContentItem.name, description: '', difficulty: '', unlockRequirement: selectedContentItem.unlockRequirement || '', imageUrl: selectedContentItem.image || '' }
      : { name: selectedContentItem.name, description: '', chances: {}, obtain: '', effect: '', imageUrl: selectedContentItem.imageUrl || '' };
    setContentForm(resetContentForm);
    baseline('content', resetContentForm);
    deleteEntryFromKV(mapsMode ? 'map' : 'crate', selectedContentItem.slug);
  }

  async function resetWiki() {
    if (!wikiAllowed || !selectedUnit) return;
    setLocalWikiOverride(selectedUnit.slug, null);
    markLocalOverrideDeleted('wiki', selectedUnit.slug);
    removeCachedWikiImage(selectedUnit.slug);
    setMessage(`Marked the WIKI override for ${selectedUnit.name} for deletion locally; publishing…`);
    setWikiRows((prev) => [...prev]);
    try {
      await refreshAdminData({ logsOnly: true });
    } catch {
      // ignore
    }
    deleteEntryFromKV('wiki', selectedUnit.slug);
  }

  function applySnapshot(snapshot, label) {
    if (!snapshot?.form) return;
    if (snapshot.kind === 'value') {
      setSelectedSlug(snapshot.slug);
      setValueForm(snapshot.form);
    } else if (snapshot.kind === 'wiki') {
      setSelectedSlug(snapshot.slug);
      setWikiForm(snapshot.form);
    } else if (snapshot.kind === 'content') {
      setContentSlug(snapshot.slug);
      setContentForm(snapshot.form);
    }
    baseline(snapshot.kind === 'content' ? 'content' : snapshot.kind, snapshot.form);
    setMessage(label);
    setMessageAction(null);
  }
  const undoHotkeyRef = useRef(null);
  undoHotkeyRef.current = () => {
    const snapshot = undoRedo.undo();
    if (snapshot) applySnapshot(snapshot, `↩️ Undid ${snapshot.kind} change for ${snapshot.slug}.`);
  };
  const redoHotkeyRef = useRef(null);
  redoHotkeyRef.current = () => {
    const snapshot = undoRedo.redo();
    if (snapshot) applySnapshot(snapshot, `↪️ Redid ${snapshot.kind} change for ${snapshot.slug}.`);
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveHotkeyRef.current?.();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        // Only inside the admin panel, and never while typing in inputs —
        // native text undo stays available there.
        const tag = String(e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
        e.preventDefault();
        if (e.shiftKey) redoHotkeyRef.current?.();
        else undoHotkeyRef.current?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function clearAllLocalOverrides() {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('apex-local-value-overrides-v1');
      localStorage.removeItem('apex-local-wiki-overrides-v1');
      localStorage.removeItem('apex-local-map-overrides-v1');
      localStorage.removeItem('apex-local-crate-overrides-v1');
      clearLocalDeletedOverrides();
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('apex-values-updated'));
      window.dispatchEvent(new CustomEvent('apex-wiki-updated'));
      window.dispatchEvent(new CustomEvent('apex-maps-updated'));
      window.dispatchEvent(new CustomEvent('apex-crates-updated'));
    }
    setValueRows((prev) => [...prev]);
    setWikiRows((prev) => [...prev]);
    setMapRows((prev) => [...prev]);
    setCrateRows((prev) => [...prev]);
    try {
      refreshAdminData({ logsOnly: true });
    } catch {
      // ignore
    }
    setMessage('🗑️ Cleared all local PRVW overrides (units, values, maps & crates) across the entire site! All items restored to clean live Cloudflare KV data.');
  }

  if (authLoading) return <main className="admin-page"><div className="admin-editor card">Loading admin…</div></main>;

  if (mustChangePassword && session) {
    return (
      <main className="admin-page">
        <AuthPanel title="Set Your Own Password First" message={authMessage}>
          <div className="admin-message" role="alert" style={{ marginBottom: 14 }}>
            ⚠️ You are still using the <strong>default password</strong> — change it before you can edit the site. Pick something only you know.
          </div>
          <form className="admin-auth-form" onSubmit={updatePassword}>
            <label>Your Email Address</label>
            <input type="email" value={email || session.user.email} onChange={(e) => setEmail(e.target.value)} placeholder="editor@email.com" required />
            <label>Current Password (the default one)</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Current Password…" required />
            <label>New Password</label>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password…" minLength={12} required aria-describedby="pass-strength-meter" />
            {newPassword && (
              <div id="pass-strength-meter" className={`pass-strength s-${scorePasscode(newPassword).score}`} aria-live="polite">
                <div className="pass-bars" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < scorePasscode(newPassword).score ? 'on' : ''} />)}
                </div>
                <small>{scorePasscode(newPassword).label}</small>
              </div>
            )}
            <label>Confirm New Password</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm New Password…" minLength={12} required />
            <button type="submit" className="filled" disabled={resetSaving}>{resetSaving ? 'Saving…' : '🔐 Change Password & Continue'}</button>
          </form>
          <button type="button" className="ghost admin-logout-all" onClick={signOut} style={{ marginTop: 12 }}>Cancel & log out</button>
        </AuthPanel>
      </main>
    );
  }

  if (resetMode) {
    return (
      <main className="admin-page">
        <AuthPanel title="Change Personal Password" message={authMessage}>
          <form className="admin-auth-form" onSubmit={updatePassword}>
            <p className="admin-muted">Change your personal admin password dynamically. Initial default password is "apex2026".</p>
            <label>Your Email Address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="editor@email.com" required />
            <label>Current Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Current Password…" required />
            <label>New Password</label>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password…" minLength={12} required aria-describedby="pass-strength-meter" />
            {newPassword && (
              <div id="pass-strength-meter" className={`pass-strength s-${scorePasscode(newPassword).score}`} aria-live="polite">
                <div className="pass-bars" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < scorePasscode(newPassword).score ? 'on' : ''} />)}
                </div>
                <small>{scorePasscode(newPassword).label}</small>
              </div>
            )}
            <label>Confirm New Password</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm New Password…" minLength={12} required />
            <button type="button" className="ghost admin-logout-all" onClick={handleLogoutEverywhere} title="Rotate your passcode so every other device gets logged out">
              🚪 Log out everywhere
            </button>
            <button type="submit" className="filled" disabled={resetSaving}>{resetSaving ? 'Updating…' : 'Update Password'}</button>
            <button type="button" onClick={() => { setEmail(''); setPassword(''); navigate('/admin'); }} disabled={resetSaving}>Back to Login</button>
          </form>
        </AuthPanel>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="admin-page">
        <AuthPanel title="Testing Admin Login" message={authMessage}>
          <form className="admin-auth-form" onSubmit={signIn}>
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="editor@email.com" />
            <label>Personal Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password…" />
            <button type="submit" className="filled">Login</button>
            <button type="button" onClick={() => { setAuthMessage(''); setEmail(''); setPassword(''); navigate('/admin/reset-password'); }}>🔒 Change Personal Password</button>
          </form>
        </AuthPanel>
      </main>
    );
  }

  if (adminLoading) return <main className="admin-page"><div className="admin-editor card">Checking permissions…</div></main>;

  if (!anyAllowed) {
    return (
      <main className="admin-page">
        <AuthPanel title="Access Denied" message={authMessage || `Logged in as ${session.user.email}, but this account does not have admin permissions.`}>
          <button type="button" className="admin-denied-button" onClick={signOut}>Logout</button>
        </AuthPanel>
      </main>
    );
  }

  const canManageSite = role === 'owner' || role === 'admin';

  return (
    <main className="admin-page">
      {/* Maintenance notice — the admin exception page: the panel keeps
          working while the public site shows the maintenance screen. */}
      {maintenance?.on && (
        <div
          role="status"
          style={{
            display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
            margin: '0 0 14px', padding: '12px 16px',
            background: 'rgba(229, 72, 77, 0.12)',
            border: '1px solid rgba(229, 72, 77, 0.45)',
            borderRadius: '12px', color: '#ffb3b6', fontSize: '13.5px',
          }}
        >
          <span style={{ fontSize: '18px' }}>🛠️</span>
          <span style={{ flex: 1, minWidth: '220px' }}>
            <strong>Maintenance mode is ON.</strong> Visitors are seeing the “We’re under maintenance” page — the admin panel stays open for the team.
          </span>
          {canManageSite && (
            <button
              type="button"
              onClick={handleToggleMaintenance}
              disabled={maintenance.loading}
              style={{
                padding: '7px 14px', borderRadius: '9px', cursor: 'pointer',
                border: '1px solid rgba(229, 72, 77, 0.6)',
                background: 'rgba(229, 72, 77, 0.25)', color: '#ffd6d8',
                fontSize: '13px', fontWeight: 600,
              }}
            >
              {maintenance.loading ? '…' : 'Turn maintenance OFF'}
            </button>
          )}
        </div>
      )}
      {/* Top Command Center Bar */}
      <AdminCommandHeader
        session={session}
        role={role}
        activeView={activeView}
        setActiveView={setActiveView}
        setActiveTool={setActiveTool}
        spreadsheetMode={spreadsheetMode}
        setSpreadsheetMode={setSpreadsheetMode}
        valueAllowed={valueAllowed}
        wikiAllowed={wikiAllowed}
        draftEntries={draftEntries}
        draftsOpen={draftsOpen}
        setDraftsOpen={setDraftsOpen}
        openDraft={openDraft}
        discardDraft={discardDraft}
        publishPendingDelete={publishPendingDelete}
        onResetPassword={() => navigate('/admin/reset-password')}
        onSignOut={signOut}
      />

      <div className="admin-layout-main">
        {/* Sidebar */}
        <nav className="admin-sidebar">
          {SIDEBAR_ITEMS.map(item => {
            if (item.id === 'bugs' && role !== 'owner' && role !== 'admin') return null;
            if (item.id === 'announcements' && role !== 'owner' && role !== 'admin') return null;
            if (item.id === 'discord-bot' && role !== 'owner' && role !== 'admin') return null;
            if (item.id === 'create' && !wikiAllowed) return null;
            return (
              <button key={item.id} className={`admin-sidebar-item ${activeView === item.id ? 'active' : ''}`} onClick={() => { setActiveView(item.id); if (['values','wiki','maps','crates'].includes(item.id)) setActiveTool(item.id); }}>
                <span className="admin-sidebar-icon">{item.icon}</span>
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <motion.div
          key={activeView}
          className="admin-content"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
        >
          {/* Dashboard View */}
          {activeView === 'dashboard' && (
            <AdminDashboard
              stats={stats}
              wikiCount={wikiRows.length}
              shinyCount={SHINY_UNITS.length}
              edits24h={edits24h}
              role={role}
              wikiAllowed={wikiAllowed}
              valueAllowed={valueAllowed}
              maintenance={maintenance}
              onToggleMaintenance={handleToggleMaintenance}
              deletedCount={deletedUnitSlugs.length}
              recentEdits={recentEdits}
              onNavigate={(view) => { setActiveView(view); if (['values','wiki','maps','crates'].includes(view)) setActiveTool(view); }}
            />
          )}

          {/* Editor Views - only show when corresponding sidebar is active */}
          {activeView === 'bugs' && (role === 'owner' || role === 'admin') ? (
            <BugReportAdmin />
          ) : activeView === 'materials' ? (
            <AdminMaterialsSection
              materialList={materialList}
              materialQuery={materialQuery}
              setMaterialQuery={setMaterialQuery}
              selectedMaterial={selectedMaterial}
              setMaterialSlug={setMaterialSlug}
              materialForm={materialForm}
              setMaterialForm={setMaterialForm}
              materialImageFile={materialImageFile}
              setMaterialImageFile={setMaterialImageFile}
              saveMaterial={saveMaterial}
              saving={saving}
              message={message}
              messageAction={messageAction}
            />
          ) : activeView === 'maps' || activeView === 'crates' ? (
            <section className="admin-content-layout">
              <aside className="admin-unit-picker card">
                <div className="admin-section-head">
                  <h2>{activeTool === 'maps' ? 'Maps' : 'Crates'}</h2>
                  <span>{contentItems.length}</span>
                </div>
                <input
                  className="admin-search"
                  placeholder={`Search ${activeTool}…`}
                  onChange={(e) => {
                    const q = e.target.value.toLowerCase();
                    setContentSlug(contentItems.find((item) => item.name.toLowerCase().includes(q))?.slug || contentItems[0]?.slug);
                  }}
                />
                <div className="admin-unit-list">
                  {contentItems.map((item) => (
                    <button
                      type="button"
                      key={item.slug}
                      className={item.slug === selectedContentItem?.slug ? 'admin-unit active' : 'admin-unit'}
                      onClick={() => setContentSlug(item.slug)}
                    >
                      <span className="admin-unit-text">
                        <strong>{item.name}</strong>
                        <small>{item.slug}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </aside>
              <ContentEditor
                kind={activeTool}
                item={selectedContentItem}
                form={contentForm}
                setForm={setContentForm}
                imageFile={contentImageFile}
                setImageFile={setContentImageFile}
                onSave={saveContent}
                onReset={resetContent}
                saving={saving}
                dirty={contentDirty}
              />
            </section>
          ) : (activeView === 'values' || activeView === 'wiki') && (
            <div className="admin-tool-stack">
              {activeTool === 'values' && (
                <div className="admin-tool-bar">
                  <button
                    type="button"
                    className={spreadsheetMode ? '' : 'filled'}
                    onClick={() => setSpreadsheetMode((v) => !v)}
                    disabled={!valueAllowed}
                  >
                    {spreadsheetMode ? '← Back to form editor' : '📊 Spreadsheet Mode'}
                  </button>
                </div>
              )}
              {spreadsheetMode && activeTool === 'values' ? (
                <>
                  <AdminMessage message={message} action={messageAction} />
                  <SpreadsheetMode
                    units={unitsWithImages}
                    valueRows={valueRows}
                    saving={saving}
                    canEdit={valueAllowed}
                    edits={spreadsheetEdits}
                    setEdits={setSpreadsheetEdits}
                    onSaveRows={saveSpreadsheetRows}
                  />
                </>
              ) : (
                <>
                  <SoftLockBanner slug={selectedUnit?.slug} selfEmail={session?.user?.email} />
                  {activeTool === 'wiki' && (
                    <ShinySyncPanel units={units} wikiRows={wikiRows} canEdit={wikiAllowed} onSyncSelected={handleShinySync} />
                  )}
                  <section className="admin-layout">
                    {activeTool === 'values' ? (
                      <ValueEditor
                        unit={selectedUnit}
                        form={valueForm}
                        tradeValue={tradeValue}
                        selectedRow={selectedValueRow}
                        updateField={updateValueField}
                        saveValue={saveValue}
                        resetValue={resetValue}
                        refresh={refreshAdminData}
                        saving={saving}
                        message={message}
                        messageAction={messageAction}
                        navigate={navigate}
                        dirty={valueDirty}
                        imageMap={adminImageMap}
                        wikiRows={wikiRows}
                        commitRangeRef={commitRangeRef}
                      />
                    ) : (
                      <WikiEditor
                        unit={selectedUnit}
                        form={wikiForm}
                        selectedRow={selectedWikiRow}
                        updateField={updateWikiField}
                        imageFile={wikiImageFile}
                        setImageFile={setWikiImageFile}
                        saveWiki={saveWiki}
                        resetWiki={resetWiki}
                        canDeleteUnit={!!selectedUnit}
                        onDeleteUnit={deleteUnit}
                        refresh={refreshAdminData}
                        saving={saving}
                        message={message}
                        messageAction={messageAction}
                        navigate={navigate}
                        dirty={wikiDirty}
                        imageMap={adminImageMap}
                        wikiRows={wikiRows}
                      />
                    )}
                    <UnitPicker
                      units={filteredUnits}
                      total={units.length}
                      query={query}
                      setQuery={setQuery}
                      filter={unitFilter}
                      setFilter={setUnitFilter}
                      selectedUnit={selectedUnit}
                      selectUnit={selectUnit}
                      valueRows={valueRows}
                      wikiRows={wikiRows}
                      mode={activeTool}
                      imageMap={adminImageMap}
                      recentEdits={recentEdits}
                      onSelectRecent={handleSelectRecent}
                    />
                  </section>
                </>
              )}
            </div>
          )}

          {/* Create hub (WIKI editors): Units · Maps · Skins · Materials */}
          {activeView === 'create' && wikiAllowed && (
            <CreateHub
              session={session}
              saving={saving}
              existingSlugs={existingSlugs}
              mapSlugs={mapSlugs}
              skinSlugs={skinSlugs}
              materialSlugs={materialSlugs}
              onCreate={handleCreateUnit}
              onCreateMap={handleCreateMap}
              onCreateSkin={handleCreateSkin}
              onCreateMaterial={handleCreateMaterial}
            />
          )}

          {/* Announcements Studio (owner only) */}
          {activeView === 'announcements' && (role === 'owner' || role === 'admin') && (
            <AnnouncementStudio onStatus={setMessage} />
          )}

          {/* Discord Gateway Bot Studio (owner/admin only) */}
          {activeView === 'discord-bot' && (role === 'owner' || role === 'admin') && (
            <DiscordBotStudio onStatus={setMessage} />
          )}

          {/* Logs & Info */}
          {activeView === 'logs' && (
            <AdminLogsSection
              role={role}
              message={message}
              messageAction={messageAction}
              valueLog={valueLog}
              wikiLog={wikiLog}
              localChangeLog={localChangeLog}
              onClearLogs={() => setLocalChangeLog([])}
              onRevert={revertChange}
              deletedUnitSlugs={deletedUnitSlugs}
              onRestoreUnit={handleRestoreUnit}
              restoringUnit={restoringUnit}
              valueRows={valueRows}
              units={units}
            />
          )}
        </motion.div>
      </div>
    </main>
  );
}
