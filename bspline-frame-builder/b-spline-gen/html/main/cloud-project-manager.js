// cloud-project-manager.js — fullscreen Project Manager panel backed by
// Cloudflare Worker KV. Replaced preset-manager.js / cloud-preset-manager.js,
// both deleted in BG1.
//
// Terminology: "projects" everywhere (was "presets").
//
// API (Worker at window.BSPLINE_PRESETS_API_URL):
//   GET    /projects              -> { names: [...] }
//   GET    /projects/:name        -> snapshot JSON
//   PUT    /projects/:name        -> save snapshot
//   DELETE /projects/:name        -> delete
//
// One-time localStorage migration: on first open, if localStorage contains
// 'splineGenPresets' (old local preset store), offers to upload them to cloud.
// Marks completion with 'splineGenProjectsMigrated' so the prompt never repeats.

import { P, DEFAULT, NEW_BOARD_ONLY_KEYS, preDelta, postDelta, extraThickenThinMask, persistableP, isFusionMode, flushSessionSave } from '../core/state.js';
import { COORD_SYSTEM } from '../core/coords.js';
import { applySnapshot } from './snapshot-manager.js';
import { isDirty, markClean, onDirtyChange } from '../core/dirty.js';
import { setProjectInfoSource } from './copy-diagnostics.js';
import { confirmDialog } from '../core/confirm-dialog.js';
import { showToast } from '../core/toast.js';
import { FRAME_DEFS, findFrameTemplate } from '../core/frame-record.js';
import { editFetch, bindEditPasswordSettings } from './edit-password.js';
import { withLoadingStage, beginLoadingSequence, whileAskingUser } from '../core/loading-signal.js';
import { renderPmToolbar, syncPmToolbar, PM_PLACES } from './pm-toolbar.js';
import { uiIconHtml } from '../core/icons.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { newSharedForBoard } from '../core/noise/tweaks-ui.js';
import { encodeGrid } from '../core/grid-codec.js';
import { stlLayersForSave } from './stl-panel.js';

// ─── Config ───────────────────────────────────────────────────────────────────
function getApiUrl() {
  const url = (typeof window !== 'undefined' && window.BSPLINE_PRESETS_API_URL) || null;
  return url ? url.replace(/\/+$/, '') : null;
}

// ─── Snapshot helpers (same logic as the old managers) ────────────────────────

/**
 * Capture a small JPEG of the current Three.js viewport for use as a
 * project thumbnail. Synchronously triggers a fresh render so the WebGL
 * buffer has content (the renderer is created without
 * preserveDrawingBuffer, so we must read in the same execution as the
 * render call). Downscales to 256×192 to keep the data URL ~15-30 KB.
 * Returns a data URL string, or null if anything goes wrong (capture is
 * non-essential — never block a save because of it).
 */
function captureThumbnail(preview, w = 256, h = 192, quality = 0.7) {
  try {
    if (!preview || !preview._renderer || !preview._scene || !preview._camera) {
      return null;
    }
    // Force a fresh render so the canvas has a current frame.
    preview._renderer.render(preview._scene, preview._camera);
    const src = preview._renderer.domElement;
    if (!src || !src.width || !src.height) return null;

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    // White background so transparent corners don't bleed black on dark UI
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    // Fred: thumbnails looked skewed -- the viewport (tall on a phone) was stretched into w x h.
    // Centre-crop the source to the thumbnail's aspect instead (like CSS object-fit: cover).
    const tA = w / h, sA = src.width / src.height;
    let sw = src.width, sh = src.height;
    if (sA > tA) sw = Math.round(src.height * tA); else sh = Math.round(src.width / tA);
    ctx.drawImage(src, Math.round((src.width - sw) / 2), Math.round((src.height - sh) / 2), sw, sh, 0, 0, w, h);
    return off.toDataURL('image/jpeg', quality);
  } catch (err) {
    console.warn('[project-manager] thumbnail capture failed:', err);
    return null;
  }
}

/** The open project's own name (its leaf, without folders), or null when none is associated -- the board's name in
 *  Fusion (Send targets). */
export function currentProjectName() {
  return _currentFile ? _currentFile.split('/').pop() : null;
}

/** Which project is open, for Settings > Save log (main/copy-diagnostics.js): { name (full path in Projects, or null),
 *  location ('cloud Projects' | 'unsaved'), unsavedChanges }. The app's only save target is the cloud Projects store
 *  (no Google Drive, no local project file), so those are the only two locations. Reads _currentFile + the dirty flag;
 *  holds no state of its own. */
export function currentProjectInfo() {
  return {
    name: _currentFile || null, location: _currentFile ? 'cloud Projects' : 'unsaved', dirty: isDirty(),
    // the exact GET the app loads this project from (_loadFrom); reading is open, only saving needs the edit password
    url: _currentFile && _API_URL ? `${_API_URL}/projects/${encodeURIComponent(_currentFile)}` : null,
    urlNote: 'record on the worker; reading needs no access code (saving needs the edit password, never included here)',
  };
}

setProjectInfoSource(currentProjectInfo); // Settings > Save log names the open project (main/copy-diagnostics.js)

/** The project JSON every Save writes (Save / Save As / quick save PUT exactly this). Exported for tools/weekly-boards, which
 *  saves its generated boards through the same serializer (no second one). */
export async function buildSnapshot() {
  const cleanP = persistableP();
  cleanP.stlLayers = await stlLayersForSave(cleanP.stlLayers); // STL-REF: a library Mesh is saved as a reference (main/stl-panel.js)
  if (cleanP.points && Array.isArray(cleanP.points)) {
    cleanP.points = cleanP.points.map((pt) => {
      const phys = COORD_SYSTEM.toPhysical(pt[0], pt[1]);
      return [phys.x, phys.y];
    });
  }
  return {
    P: cleanP,
    preDelta:             encodeGrid(preDelta), // core/grid-codec.js: the one stored form of a big Float32 grid
    postDelta:            encodeGrid(postDelta),
    extraThickenThinMask: encodeGrid(extraThickenThinMask),
    thumbnail:            captureThumbnail(_preview),
  };
}

/** A loaded project's points back to UI coordinates (the Load path's own step; tools/weekly-boards' round trip uses it). */
export function unpackPoints(snap) {
  if (snap?.P && Array.isArray(snap.P.points)) {
    snap.P.points = snap.P.points.map((pt) => {
      const ui = COORD_SYSTEM.toUI(pt[0], pt[1]);
      return [ui.x, ui.y];
    });
  }
  return snap;
}

// ─── Module state ─────────────────────────────────────────────────────────────
let _preview  = null;
let _API_URL  = null;
// _projects: array of { name, savedAt?, size? } sorted newest first (then name). The `name`
// is the FULL slash-separated path ("MyFolder/Sub/Project1"). Folder
// hierarchy is virtual — derived from the path, not stored separately.
let _projects = [];
let _selected = null;        // currently highlighted full project path
let _selectedKind = null;    // 'project' | 'folder' | null
let _currentFolder = '';     // '' = root, otherwise 'A/B/C' (no trailing slash)

// _currentFile: the project the current editing session is "associated with"
// — set after a successful Save or Load. Save button silently overwrites
// this; Save As… always prompts for a new name. Cleared on delete of the
// matching project; rewritten on rename. Mirrors how every desktop app
// distinguishes Save (Ctrl+S) from Save As (Ctrl+Shift+S).
let _currentFile = null;
const CURFILE_LS_KEY = 'splineGenProjectMgrCurrentFile';
let _viewMode = 'tiles';     // 'tiles' | 'list' (persisted in localStorage)
const VIEW_LS_KEY = 'splineGenProjectMgrView';

// _virtualFolders: explicit folder paths created via "New Folder" before
// any project lives in them. Persisted in localStorage so they survive
// reloads. Removed when the folder becomes non-empty (project saved into
// it makes the folder real) or when the user deletes the empty folder.
let _virtualFolders = new Set();
const VFOLDERS_LS_KEY = 'splineGenProjectMgrEmptyFolders';

// _metaCache: full snapshot metadata fetched lazily for list-view columns
// (and tile thumbnails). Keyed by full project path. Each entry is
// { thumbnail, sizeBytes, stockW, stockH, resolution, noiseType, hasStamps }
// or { error: true } if the fetch failed (so we don't retry indefinitely).
const _metaCache = new Map();
let _metaIO = null;  // IntersectionObserver, lazily created

// DOM refs (populated once the modal is first opened)
let _modal, _fmList, _fmName;
let _btnSave, _btnSaveAs, _btnLoad, _btnRename, _btnDelete, _btnNewFolder;
let _viewBtnTiles, _viewBtnList;
let _breadcrumbEl, _selbarInfoEl;
let _statusEl, _msgEl;
let _listenersWired = false;  // guard so we only wire listener once per modal

// ─── Public entry point ───────────────────────────────────────────────────────
export function bindProjectManager(preview) {
  bindEditPasswordSettings(); // F35 item 34: the Settings field (change / clear the cached edit password)
  _preview = preview;
  _API_URL  = getApiUrl();

  // Restore persisted view mode + virtual folders + current file association.
  try {
    const v = localStorage.getItem(VIEW_LS_KEY);
    if (v === 'tiles' || v === 'list') _viewMode = v;
    const f = JSON.parse(localStorage.getItem(VFOLDERS_LS_KEY) || '[]');
    if (Array.isArray(f)) _virtualFolders = new Set(f);
    const cf = localStorage.getItem(CURFILE_LS_KEY);
    if (cf) _currentFile = cf;
  } catch { /* corrupted prefs — ignore */ }
  // workflow audit #10: show the associated project's name from the start (it only appeared once the manager opened)
  updateHeaderFileIndicator();

  if (!_API_URL) {
    console.info('[project-manager] BSPLINE_PRESETS_API_URL not set — cloud disabled');
  }

  // Wire the trigger button (the sidebar's [data-open-projects] copy was
  // removed in PM2 — the navbar folder icon is the one door now).
  document.querySelectorAll('#btnOpenProjectManager')
    .forEach((el) => el.addEventListener('click', openModal));
  document.getElementById('btnNewProject')?.addEventListener('click', () => { newProject(); });

  // Navbar quick-save button: silent overwrite if a file is associated,
  // otherwise opens the modal and starts a Save As prompt.
  const btnQuickSave = document.getElementById('btnQuickSave');
  if (btnQuickSave) {
    btnQuickSave.addEventListener('click', () => quickSave());
  }

  // Wire Ctrl+S / Cmd+S anywhere in the app for the same behavior.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's' && !e.shiftKey) {
      e.preventDefault();
      quickSave();
    }
  });

  // H16 (Fred: "no, just a colour vs grey" -- replaces UX1's dirty-dot):
  // the Save button itself IS the unsaved-changes signal. `.disabled`
  // (base.css: light grey bg/text/border, `history.js`'s own established
  // "looks disabled, isn't" pattern for Undo/Redo) toggled by CLASS only
  // -- never the `disabled` ATTRIBUTE -- so it stays fully clickable
  // either way. onDirtyChange fires immediately with the current value on
  // subscription (core/dirty.js), so this also sets the correct initial
  // state with no separate init call needed.
  onDirtyChange((dirty) => {
    const btn = document.getElementById('btnQuickSave');
    if (!btn) return;
    btn.classList.toggle('disabled', !dirty);
    btn.title = dirty ? 'Save' : 'Saved';
  });
}

// ─── Open / Close ─────────────────────────────────────────────────────────────
function openModal() {
  _modal = document.getElementById('projectManagerModal');
  if (!_modal) { console.warn('[project-manager] #projectManagerModal not found'); return; }

  _modal.style.display = 'flex';
  _modal.setAttribute('aria-hidden', 'false');

  // the one declared button table (main/pm-toolbar.js), each button in the bar it declares, once
  for (const [place, id] of Object.entries(PM_PLACES)) renderPmToolbar(document.getElementById(id), place);
  grabDomRefs();
  wireModalListeners();
  applyViewModeToToggle();
  renderBreadcrumb();
  setSelbarInfo();
  // Refresh the modal save-button label + the (optional) header file
  // indicator so they reflect the persisted _currentFile on first open.
  updateSaveButtonLabel();
  updateHeaderFileIndicator();

  // Migration check first, then refresh the list
  checkMigration().then(() => refreshList());
}

function closeModal() {
  if (_modal) {
    // Blur any descendant that still has focus before marking the modal
    // hidden from assistive tech — otherwise the browser warns that a
    // focused element is being hidden via aria-hidden on an ancestor.
    if (_modal.contains(document.activeElement) && document.activeElement.blur) {
      document.activeElement.blur();
    }
    _modal.style.display = 'none';
    _modal.setAttribute('aria-hidden', 'true');
  }
  document.removeEventListener('keydown', onModalKey);
}

function grabDomRefs() {
  _fmList         = document.getElementById('fmProjectList');
  _fmName         = document.getElementById('fmProjectName');
  _btnSave        = document.getElementById('fmBtnSave');
  _btnSaveAs      = document.getElementById('fmBtnSaveAs');
  _btnLoad        = document.getElementById('fmBtnLoad');
  _btnRename      = document.getElementById('fmBtnRename');
  _btnDelete      = document.getElementById('fmBtnDelete');
  _btnNewFolder   = document.getElementById('fmBtnNewFolder');
  _viewBtnTiles   = document.getElementById('fmViewToggleTiles');
  _viewBtnList    = document.getElementById('fmViewToggleList');
  _breadcrumbEl   = document.getElementById('fmBreadcrumb');
  _selbarInfoEl   = document.getElementById('fmSelbarInfo');
  _statusEl       = document.getElementById('fmProjectStatus');
  _msgEl          = document.getElementById('fmProjectMsg');
}

function wireModalListeners() {
  // ESC handler re-registered on every open (it removes itself on close)
  document.addEventListener('keydown', onModalKey);

  if (_listenersWired) return; // all other listeners wired only once
  _listenersWired = true;

  document.getElementById('fmCloseBtn')?.addEventListener('click', closeModal);
  _modal.addEventListener('click', (e) => { if (e.target === _modal) closeModal(); });

  _btnSave?.addEventListener('click',   onSave);
  _btnSaveAs?.addEventListener('click', onSaveAs);
  _btnLoad?.addEventListener('click',   () => onLoad(_selected));
  _btnRename?.addEventListener('click', onRename);
  _btnDelete?.addEventListener('click', onDelete);
  _btnNewFolder?.addEventListener('click', onNewFolder);
  document.getElementById('fmBtnNew')?.addEventListener('click', async () => { if (await newProject()) closeModal(); });
  // the header's Pull from Fusion, here for the phone (its header drops it): the header button's own handler
  document.getElementById('fmBtnPullFromFusion')?.addEventListener('click', () => { closeModal(); document.getElementById('btnPullFromFusion')?.click(); });

  // View toggle
  _viewBtnTiles?.addEventListener('click', () => setViewMode('tiles'));
  _viewBtnList?.addEventListener('click',  () => setViewMode('list'));

  // Breadcrumb delegation — clicking a crumb navigates there
  _breadcrumbEl?.addEventListener('click', (e) => {
    const crumb = e.target.closest('.pm-crumb');
    if (!crumb || crumb.classList.contains('pm-crumb-current')) return;
    const path = crumb.dataset.path || '';
    enterFolder(path);
  });

  // Delegated click/dblclick on the content area — handles tile, table row,
  // and any folder element (each carries data-path or data-name).
  _fmList?.addEventListener('click', (e) => {
    const rb = e.target.closest('.pm-recent-btn');
    if (rb) { _onRecentClick(rb); return; }
    const folder = e.target.closest('[data-folder-path]');
    if (folder) {
      // Single-click on folder = select it; double handler enters
      selectFolder(folder.dataset.folderPath);
      return;
    }
    const item = e.target.closest('[data-name]');
    if (item) selectProject(item.dataset.name);
  });
  _fmList?.addEventListener('dblclick', (e) => {
    const folder = e.target.closest('[data-folder-path]');
    if (folder) { enterFolder(folder.dataset.folderPath); return; }
    const item = e.target.closest('[data-name]');
    if (item) onLoad(item.dataset.name);
  });
}

function onModalKey(e) {
  if (e.key === 'Escape') { closeModal(); return; }
  // Backspace navigates up a folder (when not typing in an input)
  if (e.key === 'Backspace' && _currentFolder &&
      !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    enterFolder(parentFolder(_currentFolder));
    return;
  }
  // Enter on a selected project = load
  if (e.key === 'Enter' && _selected && _selectedKind === 'project' &&
      document.activeElement !== _fmName) {
    e.preventDefault();
    onLoad(_selected);
  }
}

function setViewMode(mode) {
  if (mode !== 'tiles' && mode !== 'list') return;
  _viewMode = mode;
  try { localStorage.setItem(VIEW_LS_KEY, mode); } catch {}
  applyViewModeToToggle();
  renderList();
}

function applyViewModeToToggle() {
  _viewBtnTiles?.classList.toggle('active', _viewMode === 'tiles');
  _viewBtnList?.classList.toggle('active',  _viewMode === 'list');
  _viewBtnTiles?.setAttribute('aria-selected', _viewMode === 'tiles' ? 'true' : 'false');
  _viewBtnList?.setAttribute('aria-selected',  _viewMode === 'list' ? 'true' : 'false');
}

// ─── Project list ─────────────────────────────────────────────────────────────
/** Workflow audit #14: newest save first (today's save from the phone is on top), then by name. */
const _savedTime = (p) => (p && p.savedAt ? new Date(p.savedAt).getTime() || 0 : 0);
const _newestFirst = (a, b) => (_savedTime(b) - _savedTime(a)) || a.name.localeCompare(b.name);

// 2026-10-06 (the live worker: 500 "KV list() limit exceeded for the day"): ONE list fetch serves every opening of
// the Projects panel within LIST_CACHE_TTL_MS (measured before: a page load that opened the panel listed twice); a fetch already in flight is shared; any write clears it (_trackMutation), so
// the refresh after a save / delete / rename always reads the store fresh.
export const LIST_CACHE_TTL_MS = 30000;
let _listCache = null; // { at, promise }
export function _fetchProjectList() {
  if (_listCache && Date.now() - _listCache.at < LIST_CACHE_TTL_MS) return _listCache.promise;
  // Cache-bust + no-store so the browser never serves a stale list
  const promise = fetch(`${_API_URL}/projects?_=${Date.now()}`, { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  const entry = { at: Date.now(), promise };
  _listCache = entry;
  promise.catch(() => { if (_listCache === entry) _listCache = null; }); // a failed list is never reused
  return promise;
}

async function refreshList() {
  if (!_API_URL) {
    setStatus('⚠ No API configured');
    _projects = [];
    renderList();
    return;
  }
  setStatus('Loading…');
  try {
    // Cloudflare KV is eventually consistent, so a fresh GET right after a PUT/DELETE may still return old data --
    // that's why mutation handlers do an optimistic local update before/instead of relying on this fetch.
    const data = await _fetchProjectList();
    // Prefer items[] (with metadata), fall back to names[] for old Workers.
    const items = Array.isArray(data.items) && data.items.length
      ? data.items
      : (data.names || []).map((name) => ({ name }));
    // Reconcile against recent local mutations — without this, KV's
    // eventual consistency would resurrect just-deleted projects (and
    // hide just-saved ones) until propagation completes.
    _projects = _reconcileWithMutations(items);
    setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
  } catch (e) {
    console.warn('[project-manager] list failed:', e);
    _projects = [];
    setStatus('⚠ Offline — check connection');
  }
  renderList();
}

/**
 * Optimistic local mutation of _projects so the UI updates instantly after
 * a successful save/delete/rename, regardless of Cloudflare KV's eventual-
 * consistency lag on the next GET. Re-sorts to keep alphabetical order
 * stable. Caller is responsible for renderList() + a background refreshList
 * if it wants to reconcile with server state.
 *
 * IMPORTANT: optimistic mutations are also recorded in _recentMutations
 * so the next background refreshList can RESPECT them (filter out items
 * we just deleted, ensure items we just saved are present) — without this,
 * a stale GET arriving moments after a DELETE would resurrect the deleted
 * row, making delete look unreliable.
 */
const MUTATION_TTL_MS = 10000;  // longer than typical KV propagation
const _recentMutations = new Map();  // name -> { kind: 'added'|'removed', ts }

function _trackMutation(name, kind) {
  _recentMutations.set(name, { kind, ts: Date.now() });
  _listCache = null; // a write: the next list reads the store
}

function _reconcileWithMutations(serverItems) {
  const now = Date.now();
  // Expire old entries
  for (const [name, mut] of _recentMutations) {
    if (now - mut.ts > MUTATION_TTL_MS) _recentMutations.delete(name);
  }
  // Apply remaining mutations on top of server state
  let result = serverItems.slice();
  for (const [name, mut] of _recentMutations) {
    if (mut.kind === 'removed') {
      result = result.filter(p => p.name !== name);
    } else if (mut.kind === 'added') {
      if (!result.find(p => p.name === name)) {
        result.push({ name, savedAt: mut.ts });
      }
    }
  }
  return result.sort(_newestFirst);
}

function _optimisticUpsert(name) {
  const entry = { name, savedAt: Date.now() };
  const idx = _projects.findIndex(p => p.name === name);
  if (idx >= 0) _projects[idx] = entry;
  else _projects.push(entry);
  _projects.sort(_newestFirst);
  _trackMutation(name, 'added');
}
function _optimisticRemove(name) {
  _projects = _projects.filter(p => p.name !== name);
  _trackMutation(name, 'removed');
}

// ─── Folder helpers ──────────────────────────────────────────────────────────

/** "A/B/C" -> "A/B" ; "A" -> "" ; "" -> "" */
function parentFolder(path) {
  if (!path) return '';
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

/** "A/B/Project1" inside folder "A" -> ['B', 'Project1'] */
function relativeTo(name, folder) {
  if (!folder) return name.split('/');
  const prefix = folder + '/';
  if (!name.startsWith(prefix)) return null;
  return name.slice(prefix.length).split('/');
}

/**
 * Compute what to display in the current folder: { folders: Set<path>,
 * projects: Array<{name, savedAt}> }. Folders are derived from any
 * project name that has a longer path AND from _virtualFolders entries
 * that fall under the current folder.
 */
function getCurrentFolderContents() {
  const folders = new Set();
  const projects = [];

  // From real projects
  for (const p of _projects) {
    const rel = relativeTo(p.name, _currentFolder);
    if (rel === null) continue;  // not in this folder
    if (rel.length === 1) {
      // direct child project
      projects.push(p);
    } else {
      // subfolder — first segment is the immediate child folder name
      folders.add(rel[0]);
    }
  }

  // From explicit virtual folders
  for (const vf of _virtualFolders) {
    const rel = relativeTo(vf, _currentFolder);
    if (rel === null) continue;
    if (rel.length >= 1 && rel[0]) folders.add(rel[0]);
  }

  return { folders, projects };
}

function enterFolder(path) {
  _currentFolder = path || '';
  _selected = null;
  _selectedKind = null;
  renderBreadcrumb();
  updateButtons();
  setSelbarInfo();
  renderList();
}

function selectFolder(folderName) {
  _selected = folderName;       // full path of the folder
  _selectedKind = 'folder';
  updateButtons();
  setSelbarInfo();
  applySelectionStyles();
}

/**
 * Update only the `fm-selected` CSS class on the existing tiles/rows in
 * place — no innerHTML rewrite. This keeps the original DOM nodes alive
 * so the browser's dblclick can fire reliably (it requires both clicks
 * to land on related/same nodes; a full re-render between them swaps
 * the node out from under the second click).
 */
function applySelectionStyles() {
  if (!_fmList) return;
  _fmList.querySelectorAll('.pm-tile, .pm-row').forEach((el) => {
    let isSelected = false;
    if (el.dataset.folderPath !== undefined) {
      isSelected = (_selectedKind === 'folder' && _selected === el.dataset.folderPath);
    } else if (el.dataset.name !== undefined) {
      isSelected = (_selectedKind === 'project' && _selected === el.dataset.name);
    }
    el.classList.toggle('fm-selected', isSelected);
  });
}

function renderBreadcrumb() {
  if (!_breadcrumbEl) return;
  const segs = _currentFolder ? _currentFolder.split('/') : [];
  let acc = '';
  const parts = [
    `<span class="pm-crumb${segs.length === 0 ? ' pm-crumb-current' : ''}" data-path="">📁</span>`,
  ];
  segs.forEach((seg, i) => {
    acc = acc ? acc + '/' + seg : seg;
    const isLast = i === segs.length - 1;
    parts.push(`<span class="pm-crumb-sep">/</span>`);
    parts.push(
      `<span class="pm-crumb${isLast ? ' pm-crumb-current' : ''}" data-path="${escapeAttr(acc)}">${escapeText(seg)}</span>`
    );
  });
  _breadcrumbEl.innerHTML = parts.join('');
  notoEmojify(_breadcrumbEl); // the root's 📁 as a Noto picture (core/noto-emoji.js)
}

// ─── Render dispatcher ───────────────────────────────────────────────────────

function renderList() {
  if (!_fmList) return;
  // Tear down any previous IntersectionObserver — new one will be created
  // when needed by the renderers.
  if (_metaIO) { _metaIO.disconnect(); _metaIO = null; }

  const { folders, projects } = getCurrentFolderContents();
  const folderArr = Array.from(folders).sort((a, b) => a.localeCompare(b));

  if (folderArr.length === 0 && projects.length === 0) {
    const isRoot = !_currentFolder;
    _fmList.innerHTML = `<div class="pm-empty">
      ${isRoot ? uiIconHtml('inbox') : ''}
      <div>${isRoot ? 'No projects yet — tap Save to add one.' : 'This folder is empty.'}</div>
    </div>`;
  } else if (_viewMode === 'tiles') {
    renderTiles(folderArr, projects);
  } else {
    renderTable(folderArr, projects);
  }
  _fmList.insertAdjacentHTML('afterbegin', _recentRowHtml()); // the newest save, first line (Fred 2026-12-26)
  const rt = _fmList.querySelector('.pm-recent-text');
  if (rt) notoEmojify(rt); // its 📱 / 💻 as a Noto picture
}

function renderTiles(folderArr, projects) {
  const folderHtml = folderArr.map((name) => {
    const fullPath = _currentFolder ? `${_currentFolder}/${name}` : name;
    const sel = (_selected === fullPath && _selectedKind === 'folder') ? ' fm-selected' : '';
    return `<div class="pm-tile pm-tile-folder${sel}" data-folder-path="${escapeAttr(fullPath)}" title="${escapeAttr(fullPath)}">
      <div class="pm-tile-thumb">${uiIconHtml('folder')}</div>
      <div class="pm-tile-name">${escapeText(name)}</div>
      <div class="pm-tile-date">folder</div>
    </div>`;
  }).join('');

  const projectHtml = projects.map((p) => {
    const sel = (p.name === _selected && _selectedKind === 'project') ? ' fm-selected' : '';
    const leafName = p.name.split('/').pop();
    const dateShort = p.savedAt ? formatRelativeDate(p.savedAt) : '—';
    const cached = _metaCache.get(p.name);
    const thumb = cached?.thumbnail
      ? `<img src="${escapeAttr(cached.thumbnail)}" alt="">`
      : uiIconHtml('image');
    return `<div class="pm-tile${sel}" data-name="${escapeAttr(p.name)}" title="${escapeAttr(p.name)}">
      <div class="pm-tile-thumb">${thumb}</div>
      <div class="pm-tile-name">${escapeText(leafName)}</div>
      <div class="pm-tile-date">${escapeText(dateShort)}</div>
    </div>`;
  }).join('');

  _fmList.innerHTML = `<div class="pm-tile-grid">${folderHtml}${projectHtml}</div>`;

  // Lazy-fetch thumbnails for projects whose tiles scroll into view
  setupLazyMeta();
}

function renderTable(folderArr, projects) {
  const folderRows = folderArr.map((name) => {
    const fullPath = _currentFolder ? `${_currentFolder}/${name}` : name;
    const sel = (_selected === fullPath && _selectedKind === 'folder') ? ' fm-selected' : '';
    return `<tr class="fm-row pm-list-folder${sel}" data-folder-path="${escapeAttr(fullPath)}">
      <td>${uiIconHtml('folder', { className: 'pm-list-icon' })}${escapeText(name)}</td>
      <td colspan="5" style="color:#aaa;font-style:italic;">folder</td>
    </tr>`;
  }).join('');

  const projectRows = projects.map((p) => {
    const sel = (p.name === _selected && _selectedKind === 'project') ? ' fm-selected' : '';
    const leafName = p.name.split('/').pop();
    const dateShort = p.savedAt ? formatRelativeDate(p.savedAt) : '—';
    const m = _metaCache.get(p.name) || {};
    const stock = (m.stockW != null && m.stockH != null)
      ? `${formatStockDim(m.stockW)}×${formatStockDim(m.stockH)}`
      : '…';
    const res   = m.resolution != null ? String(m.resolution) : '…';
    const stamps = m.hasStamps == null ? '…' : (m.hasStamps ? '<span class="pm-col-yes">yes</span>' : '<span class="pm-col-no">no</span>');
    const noise = m.noiseType ? escapeText(m.noiseType) : (m.noiseType === '' ? '—' : '…');
    return `<tr class="fm-row${sel}" data-name="${escapeAttr(p.name)}" title="${escapeAttr(p.name)}">
      <td>${uiIconHtml('description', { className: 'pm-list-icon' })}${escapeText(leafName)}</td>
      <td class="pm-col-num">${escapeText(stock)}</td>
      <td class="pm-col-num pm-col-mobile-hide">${escapeText(res)}</td>
      <td>${stamps}</td>
      <td class="pm-col-mobile-hide">${noise}</td>
      <td class="pm-col-num">${escapeText(dateShort)}</td>
    </tr>`;
  }).join('');

  _fmList.innerHTML = `<table class="pm-list-table">
    <thead><tr>
      <th>Name</th>
      <th>Stock</th>
      <th class="pm-col-mobile-hide">Resolution</th>
      <th>Stamps</th>
      <th class="pm-col-mobile-hide">Noise</th>
      <th>Saved</th>
    </tr></thead>
    <tbody>${folderRows}${projectRows}</tbody>
  </table>`;

  setupLazyMeta();
}

// ─── Lazy metadata + thumbnail fetch ─────────────────────────────────────────

/** Set up an IntersectionObserver that fetches each project's full
 *  snapshot the first time its tile/row scrolls into view, then re-renders
 *  to surface the thumbnail / list-column data. */
function setupLazyMeta() {
  if (!_fmList) return;
  if (!('IntersectionObserver' in window)) {
    // Fallback: fetch everything immediately. Slow but correct.
    _fmList.querySelectorAll('[data-name]').forEach(el => fetchMeta(el.dataset.name));
    return;
  }
  if (_metaIO) _metaIO.disconnect();
  _metaIO = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const name = entry.target.dataset.name;
      if (name) {
        _metaIO.unobserve(entry.target);
        fetchMeta(name);
      }
    }
  }, { root: _fmList, rootMargin: '200px' });

  _fmList.querySelectorAll('[data-name]').forEach((el) => {
    if (!_metaCache.has(el.dataset.name)) _metaIO.observe(el);
  });
}

/**
 * SE5b: does this saved project have at least one visible layer with real
 * drawn content? Replaces the retired `P.stampLayers[i].enabled` read.
 *
 * NOTE: this can't read `editor._layers` like every other SE5b site does —
 * `fetchMeta` runs for EVERY project tile in the browser list as it scrolls
 * into view (`setupLazyMeta` above), almost always for projects that are
 * NOT the one currently open, so there is no live `window.svgEditor` for
 * them. Instead this parses the fetched project's own `P.editorSvg` string
 * (a lightweight, editor-independent parse) and cross-checks its
 * `data-editor-layers` roster for `visible`. This is also a real
 * correctness improvement over the old `.enabled` read, not just an
 * equivalent swap: `.enabled` defaulted `false` for layers 1/2 and was
 * never set for content drawn directly (not Browse-imported) — the exact
 * SA-LAYER-1 pattern — so a project with real, visible stamp content in
 * layer 2/3 could have shown `hasStamps: false` here even before SE5b.
 */
function _hasVisibleStampContent(editorSvg) {
  if (!editorSvg) return false;
  try {
    const root = new DOMParser().parseFromString(editorSvg, 'image/svg+xml').documentElement;
    if (!root || !root.children || root.children.length === 0) return false;
    let visibleIds = null;
    const layersJson = root.getAttribute('data-editor-layers');
    if (layersJson) {
      try {
        const roster = JSON.parse(layersJson);
        if (Array.isArray(roster)) {
          visibleIds = new Set(roster.filter((l) => l && l.visible !== false).map((l) => String(l.id)));
        }
      } catch (_) { /* malformed roster — fall through to "any content counts" */ }
    }
    return Array.from(root.children).some((ch) => {
      const layerId = ch.getAttribute('data-layer');
      if (visibleIds && layerId != null) return visibleIds.has(String(layerId));
      return true; // no roster info to check visibility against — any content counts
    });
  } catch (_) {
    return false;
  }
}

async function fetchMeta(name) {
  if (_metaCache.has(name)) return;
  if (!_API_URL) return;
  // Mark as in-flight so we don't double-fetch
  _metaCache.set(name, { loading: true });
  try {
    const r = await fetch(`${_API_URL}/projects/${encodeURIComponent(name)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const sizeBytes = text.length;
    const snap = JSON.parse(text);
    const P = snap?.P || {};
    _metaCache.set(name, {
      thumbnail:  snap?.thumbnail || null,
      sizeBytes,
      stockW:     P.widthIn  ?? null,
      stockH:     P.heightIn ?? null,
      resolution: P.spacing  ?? null,
      noiseType:  P.noiseType ?? '',
      hasStamps:  _hasVisibleStampContent(P.editorSvg),
    });
    // Re-render the single affected tile/row in place. Simplest approach:
    // re-render the whole list (cheap — only rebuilds the DOM for items
    // currently in view, since the meta cache provides instant data).
    renderList();
  } catch (err) {
    console.warn('[project-manager] meta fetch failed for', name, err);
    _metaCache.set(name, { error: true });
  }
}

// "10:42", "yesterday", "Mar 14", "Mar 14 2024" — short forms.
// Full timestamp lives in the title attribute (hover) and the dateFull span.
function formatRelativeDate(epoch) {
  const d   = new Date(epoch);
  const now = new Date();
  if (Number.isNaN(d.getTime())) return '—';

  // Same calendar day → time only
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  // Yesterday
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'yesterday';

  // Same year → "Mar 14"
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  // Older → "Mar 14 2024"
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function selectProject(name) {
  _selected = name;
  _selectedKind = 'project';
  if (_fmName) _fmName.value = name;
  updateButtons();
  setSelbarInfo();
  applySelectionStyles();
}

function updateButtons() {
  // each selection button declares what it needs (main/pm-toolbar.js PM_TOOLBAR needsSelection): Load a project,
  // Rename / Delete a project or a folder
  syncPmToolbar(_selected ? _selectedKind : null);
}

function setSelbarInfo() {
  if (!_selbarInfoEl) return;
  if (!_selected) {
    _selbarInfoEl.innerHTML = '<span class="pm-selbar-info-meta">No selection</span>';
    return;
  }
  const leafName = _selected.split('/').pop();
  if (_selectedKind === 'folder') {
    // Count direct children (projects + subfolders) for context
    const inside = _projects.filter(p => p.name.startsWith(_selected + '/')).length;
    _selbarInfoEl.innerHTML = `📁 <span class="pm-selbar-info-name">${escapeText(leafName)}</span>` +
      ` <span class="pm-selbar-info-meta">· ${inside} item${inside === 1 ? '' : 's'} inside</span>`;
    notoEmojify(_selbarInfoEl);
    return;
  }
  // Project — show metadata if cached
  const m = _metaCache.get(_selected);
  const parts = [`<span class="pm-selbar-info-name">${escapeText(leafName)}</span>`];
  if (m && !m.loading && !m.error) {
    if (m.sizeBytes != null) parts.push(formatBytes(m.sizeBytes));
    if (m.stockW != null && m.stockH != null) parts.push(`${formatStockDim(m.stockW)}×${formatStockDim(m.stockH)}`);
    if (m.noiseType) parts.push(escapeText(m.noiseType));
    if (m.hasStamps) parts.push('stamps');
  }
  _selbarInfoEl.innerHTML = parts.join(' <span class="pm-selbar-info-meta">·</span> ');
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Format a stock dimension (inches) for display. Avoids exposing IEEE-754
 * float noise like "6.500000000000001" by rounding to 3 decimals and
 * trimming trailing zeros. See BUG-09.
 */
function formatStockDim(v) {
  if (v == null) return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  // Round to 3 dp, then strip trailing zeros and a trailing dot.
  return n.toFixed(3).replace(/\.?0+$/, '');
}

// ─── Save / Save As ──────────────────────────────────────────────────────────

/**
 * Save current state. Behavior depends on file association (_currentFile):
 *  - If set       → silent overwrite to that name (Ctrl+S behavior).
 *  - If not set   → prompt for a name (first save in session).
 * Use onSaveAs() to always prompt regardless.
 */
async function onSave() {
  if (_currentFile) return _saveTo(_currentFile);
  return onSaveAs();
}

/** Save As… — always prompts for a new name even if a file is associated. */
/** Workflow audit #11: a first save offers a name instead of an empty box -- the frame, the stock size and the
 *  date, e.g. "Hourglass 7x9 2026-09-28". */
function _suggestedName() {
  const tpl = findFrameTemplate(FRAME_DEFS, P.frame && P.frame.templateId);
  const frame = tpl ? String(tpl.name || '').replace(/^Template\s*\d+\s*[-–]\s*/i, '') : 'Board';
  const n = (v) => (Number.isFinite(+v) ? String(+(+v).toFixed(2)) : '?');
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${frame || 'Board'} ${n(P.widthIn)}x${n(P.heightIn)} ${date}`;
}

async function onSaveAs() {
  const leafSuggestion = _currentFile
    ? _currentFile.split('/').pop()
    : ((_selectedKind === 'project' && _selected) ? _selected.split('/').pop() : _suggestedName());
  const raw = await promptForName(
    _currentFolder
      ? `Save into 📁 ${_currentFolder}/  —  enter a name (or full path with slashes):`
      : 'Save current state — enter a name (use / for subfolders):',
    leafSuggestion,
    'project name'
  );
  if (raw == null) return;  // cancelled
  const trimmed = raw.trim();
  if (!trimmed) { setMsg('Enter a project name first.', 'warn'); return; }
  // Sanitize: collapse multiple slashes, strip leading/trailing slashes.
  const cleaned = trimmed.replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) { setMsg('Invalid name.', 'warn'); return; }
  // Absolute (contains slash) → use as-is. Bare name → prepend current folder.
  const fullName = (cleaned.includes('/') || !_currentFolder)
    ? cleaned : `${_currentFolder}/${cleaned}`;
  // Save audit #7: never overwrite a DIFFERENT existing project without asking
  if (fullName !== _currentFile && _projectExists(fullName)
      && !(await confirmDialog(`"${fullName}" already exists. Replace it?`))) return;
  // Send targets: a copy under a new name is a different project -- its own board in Fusion, never the original's
  if (fullName !== _currentFile) P.boardId = null;
  return _saveTo(fullName);
}

/**
 * Fred ("i dont think there a way to make a new file" -> "yes please"): start a new project. The drawing is emptied,
 * the sculpt edits dropped and a fresh terrain seed rolled; the stock size, the frame and every other setting are
 * kept as the starting point. The project association is dropped, so the next Save asks for a name instead of
 * overwriting the project that was open. Asks first when there are unsaved changes. Runs through the same apply
 * step as a project load (applySnapshot 'load': editor reopened empty, masks / preview rebuilt). Returns whether it ran.
 */
export async function newProject() {
  if (isDirty() && !(await confirmDialog('Start a new project? Your unsaved changes will be lost.',
    { okLabel: 'New project', zIndex: 20000 }))) return false;
  const snapP = JSON.parse(JSON.stringify(persistableP()));
  // Fred 2026-11-23 (the unified layer stack): a NEW file has NO layers -- no drawing layer (editor-io.js
  // resetArtworkToFresh makes none now), no STL, no height patch, no stack order; the board settings stay as before
  snapP.editorSvg = null;
  snapP.stlLayers = [];
  snapP.heightLayers = [];
  snapP.layerOrder = null;
  snapP.seed = Math.floor(Math.random() * 99999);
  for (const k of NEW_BOARD_ONLY_KEYS) snapP[k] = DEFAULT[k]; // a new board's own values (terrainFit 'fill'), even from a legacy board
  snapP.boardId = null; // Send targets: a new project gets its own board in Fusion
  newSharedForBoard(snapP); // Fred 2026-12-26: a new file's five shared sliders start on the filter's best, no memory
  await applySnapshot({ P: snapP }, _preview, { source: 'load', historyLabel: 'New project' }); // no deltas in the snapshot: sculpt cleared
  setCurrentFile(null);
  markClean();
  showToast('✓ New project');
  return true;
}

// ─── "Continue from phone" (workflow audit #8; Fred 2026-12-26: no floating notice, the Projects modal's FIRST row) ──
// The newest save in the list (any folder, any device) is a highlighted "Recent" row above the usual list: its name, a
// device icon, "saved N min ago on <device>", Load and (inside Fusion) Load & Send. The rule, one for every case:
//   newest save this device has not seen (its own save / load, _knownSavedAt)  -> "📱 saved N min ago on another device"
//   newest save this device saved or loaded, and it is the open project        -> "open" tag, "saved N min ago"
//   newest save this device saved or loaded, not open                          -> "saved N min ago on this device"
const _agoText = (t) => {
  const mins = Math.max(1, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return `${mins} min ago`;
  return mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} d ago`;
};

/** The newest project of the list as { name, t, state: 'remote'|'open'|'here' }, or null (no list / no dated save). */
function _recentProject() {
  const newest = _projects
    .filter((p) => p && p.name && !String(p.name).startsWith('cam-profile::'))
    .map((p) => ({ name: p.name, t: _savedMs(p.savedAt) }))
    .filter((p) => p.t)
    .sort((a, b) => b.t - a.t)[0];
  if (!newest) return null;
  const state = _knownSavedAt(newest.name) < newest.t - 1000 ? 'remote' : (newest.name === _currentFile ? 'open' : 'here');
  return { ...newest, state };
}

function _recentRowHtml() {
  const r = _recentProject();
  if (!r) return '';
  const where = r.state === 'remote' ? ' on another device' : (r.state === 'here' ? ' on this device' : '');
  const icon = r.state === 'remote' ? '📱' : '💻';
  return `<div class="pm-recent" data-recent="${escapeAttr(r.name)}">`
    + `<span class="pm-recent-tag">Recent</span>`
    + `<span class="pm-recent-text">${icon} <b>${escapeText(r.name.split('/').pop())}</b>`
    + `${r.state === 'open' ? ' <span class="pm-recent-open">open</span>' : ''}`
    + ` <span class="pm-recent-ago">saved ${_agoText(r.t)}${where}</span></span>`
    + '<button type="button" class="pm-recent-btn" data-a="load">Load</button>'
    + (isFusionMode ? '<button type="button" class="pm-recent-btn pm-recent-send" data-a="send">Load &amp; Send</button>' : '')
    + '</div>';
}

/** A click on the Recent row's Load / Load & Send. */
async function _onRecentClick(btn) {
  const name = btn.closest('[data-recent]')?.dataset.recent;
  const ok = await _loadFrom(name);
  if (!ok) return;
  if (btn.dataset.a === 'send') setTimeout(() => document.getElementById('btnDownload')?.click(), 800); // the one Send
  setTimeout(closeModal, 400);
}

/** Quick Save from outside the modal (navbar button). Same Save behavior:
 *  silent if a file is associated, otherwise opens the modal and prompts. */
export async function quickSave() {
  if (_currentFile) {
    if (!_API_URL) { console.warn('[project-manager] quickSave: no API'); return; }
    return _saveTo(_currentFile);
  }
  // No association — open the modal and start the Save As flow
  document.getElementById('btnOpenProjectManager')?.click();
  // Wait a beat for the modal to wire up DOM refs, then prompt
  setTimeout(() => onSaveAs(), 100);
}

/** Inner save implementation. Takes a fully-qualified name. */
const _projectExists = (name) => _projects.some((p) => p.name === name);

// Workflow audit #9 (Fred: "9 ok"): the cloud's save time of each project as THIS device last saw it (its own save,
// or the load it came from). Before overwriting a project, a newer save time in the cloud means another device
// (the phone, the PC) saved it since -- asked, never silently overwritten. Client-side only: the worker already
// stamps savedAt on every PUT and lists it. (KV's list can lag ~60 s, so a save seconds old may go unseen.)
const KNOWN_SAVED_LS_KEY = 'bspline.pm.knownSavedAt';
const _savedMs = (v) => (v == null ? 0 : (typeof v === 'number' ? v : (new Date(v).getTime() || 0)));
function _knownSavedAt(name) {
  try { return (JSON.parse(localStorage.getItem(KNOWN_SAVED_LS_KEY) || '{}'))[name] || 0; } catch { return 0; }
}
function _rememberSavedAt(name, savedAt) {
  const ms = _savedMs(savedAt);
  if (!ms) return;
  try {
    const m = JSON.parse(localStorage.getItem(KNOWN_SAVED_LS_KEY) || '{}');
    m[name] = ms;
    localStorage.setItem(KNOWN_SAVED_LS_KEY, JSON.stringify(m));
  } catch { /* storage full / unavailable: no check next time */ }
}
/** The cloud's current save time of `name` (a fresh list), or 0 when unknown / offline. */
async function _cloudSavedAt(name) {
  try {
    const r = await fetch(`${_API_URL}/projects?_=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return 0;
    const data = await r.json();
    const item = (data.items || []).find((p) => p.name === name);
    return item ? _savedMs(item.savedAt) : 0;
  } catch { return 0; }
}

async function _saveTo(fullName) {
  flushSessionSave(); // Save / Save As / quick save: the session copy is current first (state.js SESSION_SAVE)
  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return; }

  const known = _knownSavedAt(fullName);
  if (known) {
    const cloud = await withLoadingStage('cloudSave', () => _cloudSavedAt(fullName)); // item 41: the check waits on the cloud too
    if (cloud > known + 1000) {
      const when = new Date(cloud).toLocaleString();
      const ok = await confirmDialog(`"${fullName}" was saved from another device since you opened it (${when}).\n`
        + 'Overwrite it with this version? (Cancel, then load it from Projects to get the other version.)',
        { okLabel: 'Overwrite', zIndex: 20000 });
      if (!ok) { setMsg('Not saved — the cloud version is newer.', 'warn'); return; }
    }
  }

  if (_btnSave) _btnSave.disabled = true;
  setMsg(`Saving "${fullName}"…`);
  try {
    const r = await withLoadingStage('cloudSave', async () => editFetch(`${_API_URL}/projects/${encodeURIComponent(fullName)}`, {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(await buildSnapshot()),
    }));
    if (!r.ok) throw new Error((await safeJson(r)).error || `HTTP ${r.status}`);
    _rememberSavedAt(fullName, (await safeJson(r)).savedAt || Date.now());
    setMsg(`✓ Saved "${fullName}"`, 'ok');
    showToast(`✓ Saved "${fullName}"`);
    markClean();
    closeModal();
    // Optimistic UI update first — KV's eventual consistency means an
    // immediate refreshList() may return the pre-write list. Mutate
    // locally so the user sees the new entry instantly, then kick off a
    // background reconcile that will catch any other clients' changes.
    _optimisticUpsert(fullName);
    // Drop any virtual-folder entry that this save just made real.
    const parent = parentFolder(fullName);
    if (parent) {
      _virtualFolders.delete(parent);
      saveVirtualFolders();
    }
    // Bust the meta cache so the next render fetches fresh data (new
    // thumbnail, fresh size, etc.)
    _metaCache.delete(fullName);
    // Establish file association — subsequent quick-saves overwrite this.
    setCurrentFile(fullName);
    _selected = fullName;
    _selectedKind = 'project';
    setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
    updateButtons();
    setSelbarInfo();
    renderList();
    refreshList().catch(() => {});
  } catch (e) {
    // Save audit #6: the navbar Save / Ctrl+S run with the modal closed -- setMsg alone was invisible
    const why = /413/.test(e.message) ? 'the project is too big for the cloud (10 MB)' : e.message;
    setMsg(`Save failed: ${why}`, 'error');
    showToast(`Save failed: ${why}`, 'error');
  } finally {
    if (_btnSave) _btnSave.disabled = false;
  }
}

function saveVirtualFolders() {
  try {
    localStorage.setItem(VFOLDERS_LS_KEY, JSON.stringify(Array.from(_virtualFolders)));
  } catch {}
}

/** Update the file association ("currently editing X"). Persists so the
 *  association survives page reloads. Pass null to clear. */
function setCurrentFile(name) {
  _currentFile = name || null;
  try {
    if (_currentFile) localStorage.setItem(CURFILE_LS_KEY, _currentFile);
    else              localStorage.removeItem(CURFILE_LS_KEY);
  } catch {}
  updateHeaderFileIndicator();
  updateSaveButtonLabel();
}

function updateHeaderFileIndicator() {
  const el = document.getElementById('fmCurrentFileLabel');
  if (!el) return;
  // Fred: a project that was never saved shows an "Unsaved" label instead of nothing. Fred 2026-10-11: this is the
  // header's ONE name (the disk button is icon-only), so no leading "·" separator
  el.textContent = _currentFile || 'Unsaved';
  el.title = _currentFile || 'Not saved yet';
  el.style.fontStyle = _currentFile ? '' : 'italic';
  el.style.display = 'inline-block'; // inline-block: its max-width / ellipsis apply
  const m = document.getElementById('fmModalCurrentFile');
  if (m) {
    m.textContent = _currentFile ? _currentFile : 'Unsaved project';
    m.title = _currentFile || 'Not saved yet';
    m.classList.toggle('pm-current-unsaved', !_currentFile);
  }
}

function updateSaveButtonLabel() {
  if (!_btnSave) return;
  // Inside button there's a label span we can update; tooltip too.
  const labelEl = _btnSave.querySelector('.pm-save-label');
  if (labelEl) {
    labelEl.textContent = _currentFile ? 'Save' : 'Save…';
  }
  _btnSave.title = _currentFile
    ? `Save (overwrite "${_currentFile}")`
    : 'Save current state — prompts for a name';
}

// ─── New folder ──────────────────────────────────────────────────────────────
async function onNewFolder() {
  const raw = await promptForName(
    _currentFolder
      ? `Create folder inside 📁 ${_currentFolder}/`
      : 'Create folder at root',
    '',
    'folder name'
  );
  if (raw == null) return;
  const cleaned = raw.trim().replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) { setMsg('Invalid folder name.', 'warn'); return; }
  const fullPath = _currentFolder ? `${_currentFolder}/${cleaned}` : cleaned;
  _virtualFolders.add(fullPath);
  saveVirtualFolders();
  setMsg(`✓ Folder "${fullPath}" created (empty)`, 'ok');
  enterFolder(fullPath);  // auto-navigate into it
}

// ─── Load ─────────────────────────────────────────────────────────────────────
async function onLoad(name) {
  const ok = await _loadFrom(name);
  if (ok) setTimeout(closeModal, 400);
}

/** Inner load implementation. Fetches a project by name, applies it, and
 *  establishes the file association. Used by the modal Load button and row
 *  double-click. Returns true on success. Safe to call with the
 *  modal closed (setMsg no-ops without a status element; showToast
 *  self-hosts). */
async function _loadFrom(name) {
  if (!name)     return false;
  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return false; }
  // Save audit #8: the app's own dialog -- window.confirm is disabled inside Fusion (returned null: Load did nothing)
  if (isDirty() && !(await confirmDialog('You have unsaved changes. Load this project and lose them?'))) return false;

  setMsg('Loading…');
  beginLoadingSequence('projectLoad'); // item 41: waiting -> restoring -> carving -> building, as steps
  try {
    const r    = await withLoadingStage('cloudLoad', () => fetch(`${_API_URL}/projects/${encodeURIComponent(name)}`));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const snap = await r.json();
    // #9: the cloud save time this load is based on (the list's, else a fresh look)
    const listed = _projects.find((p) => p.name === name);
    _rememberSavedAt(name, (listed && listed.savedAt) || await _cloudSavedAt(name) || Date.now());
    await applySnapshot(unpackPoints(snap), _preview, { source: 'load', historyLabel: `Loaded "${name}"` });
    // Establish file association — subsequent quick-saves overwrite this.
    setCurrentFile(name);
    markClean();
    setMsg(`✓ Loaded "${name}"`, 'ok');
    showToast(`✓ Loaded "${name}"`);
    return true;
  } catch (e) {
    setMsg(`Load failed: ${e.message}`, 'error');
    showToast(`Load failed: ${e.message}`, 'error');
    return false;
  }
}

// ─── Rename ───────────────────────────────────────────────────────────────────
async function onRename() {
  if (!_selected) return;

  if (_selectedKind === 'folder') {
    return renameFolder(_selected);
  }

  const oldLeaf = _selected.split('/').pop();
  const newLeaf = await promptForName(
    `Rename "${_selected}" — new name (or full path with slashes to move):`,
    oldLeaf,
    'new name'
  );
  if (newLeaf == null) return;
  const cleaned = newLeaf.trim().replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) { setMsg('Invalid name.', 'warn'); return; }
  // If user typed a path, treat as absolute. Otherwise keep parent folder.
  const parent = parentFolder(_selected);
  const newName = cleaned.includes('/') ? cleaned : (parent ? `${parent}/${cleaned}` : cleaned);
  if (newName === _selected) return;
  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return; }
  // Save audit #7: renaming onto an existing project would destroy it
  if (_projectExists(newName) && !(await confirmDialog(`"${newName}" already exists. Replace it?`))) return;

  setMsg('Renaming…');
  try {
    // Read old → write new → delete old
    const r1 = await fetch(`${_API_URL}/projects/${encodeURIComponent(_selected)}`);
    if (!r1.ok) throw new Error(`HTTP ${r1.status}`);
    const body = await r1.text();

    const r2 = await editFetch(`${_API_URL}/projects/${encodeURIComponent(newName)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (!r2.ok) throw new Error(`HTTP ${r2.status}`);

    await editFetch(`${_API_URL}/projects/${encodeURIComponent(_selected)}`, { method: 'DELETE' });

    setMsg(`✓ Renamed to "${newName}"`, 'ok');
    // Optimistic: drop the old name, add the new one, instant re-render.
    const oldName = _selected;
    _optimisticRemove(oldName);
    _optimisticUpsert(newName);
    _metaCache.delete(oldName);  // old key no longer valid
    // Update file association if this rename affects the active file
    if (_currentFile === oldName) setCurrentFile(newName);
    _selected = newName;
    _selectedKind = 'project';
    setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
    updateButtons();
    setSelbarInfo();
    renderList();
    refreshList().catch(() => {});
  } catch (e) {
    setMsg(`Rename failed: ${e.message}`, 'error');
  }
}

/** Rename a (virtual or real) folder. Real folders rename by re-keying
 *  every project underneath. */
async function renameFolder(oldPath) {
  const oldLeaf = oldPath.split('/').pop();
  const newLeaf = await promptForName(`Rename folder "${oldPath}" — new name:`, oldLeaf, 'folder name');
  if (newLeaf == null) return;
  const cleaned = newLeaf.trim().replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned || cleaned === oldLeaf) return;
  const parent = parentFolder(oldPath);
  const newPath = parent ? `${parent}/${cleaned}` : cleaned;

  // If the folder is purely virtual (no projects inside), just rename the entry
  const childrenInside = _projects.filter(p => p.name === oldPath || p.name.startsWith(oldPath + '/'));
  if (childrenInside.length === 0) {
    if (_virtualFolders.delete(oldPath)) {
      _virtualFolders.add(newPath);
      saveVirtualFolders();
      setMsg(`✓ Renamed empty folder to "${newPath}"`, 'ok');
      _selected = newPath;
      _selectedKind = 'folder';
      renderBreadcrumb();
      updateButtons();
      setSelbarInfo();
      renderList();
    }
    return;
  }

  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return; }
  if (!(await confirmDialog(`Rename folder "${oldPath}" → "${newPath}"?\nAll ${childrenInside.length} project(s) inside will be re-keyed.`))) return;

  setMsg(`Renaming folder (${childrenInside.length} project${childrenInside.length === 1 ? '' : 's'})…`);
  let ok = 0, fail = 0;
  for (const p of childrenInside) {
    const newKey = newPath + p.name.slice(oldPath.length);
    try {
      const r1 = await fetch(`${_API_URL}/projects/${encodeURIComponent(p.name)}`);
      if (!r1.ok) throw new Error(`HTTP ${r1.status}`);
      const body = await r1.text();
      const r2 = await editFetch(`${_API_URL}/projects/${encodeURIComponent(newKey)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
      });
      if (!r2.ok) throw new Error(`HTTP ${r2.status}`);
      await editFetch(`${_API_URL}/projects/${encodeURIComponent(p.name)}`, { method: 'DELETE' });
      _optimisticRemove(p.name);
      _optimisticUpsert(newKey);
      _metaCache.delete(p.name);
      ok++;
    } catch (e) {
      console.warn('rename child failed', p.name, e);
      fail++;
    }
  }
  setMsg(`Folder renamed: ${ok} moved${fail ? `, ${fail} failed` : ''}`, fail ? 'warn' : 'ok');
  // If the active file lived under the renamed folder, re-key it too.
  if (_currentFile && (_currentFile === oldPath || _currentFile.startsWith(oldPath + '/'))) {
    setCurrentFile(newPath + _currentFile.slice(oldPath.length));
  }
  _selected = newPath;
  _selectedKind = 'folder';
  setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
  updateButtons();
  setSelbarInfo();
  renderList();
  refreshList().catch(() => {});
}

// ─── Delete ───────────────────────────────────────────────────────────────────
async function onDelete() {
  if (!_selected) return;

  if (_selectedKind === 'folder') {
    return deleteFolder(_selected);
  }

  if (!(await confirmDialog(`Delete project "${_selected}"?\nThis cannot be undone.`))) return;
  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return; }

  setMsg('Deleting…');
  try {
    const r = await editFetch(`${_API_URL}/projects/${encodeURIComponent(_selected)}`, { method: 'DELETE' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    setMsg(`✓ Deleted "${_selected}"`, 'ok');
    // Optimistic local removal so the row disappears instantly even if
    // KV's next list still includes it. Background refreshList catches up.
    const justDeleted = _selected;
    _optimisticRemove(justDeleted);
    _metaCache.delete(justDeleted);
    // If the deleted file was the active session file, clear the
    // association so the next quick-save prompts for a name.
    if (_currentFile === justDeleted) setCurrentFile(null);
    _selected = null;
    _selectedKind = null;
    if (_fmName) _fmName.value = '';
    setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
    updateButtons();
    setSelbarInfo();
    renderList();
    refreshList().catch(() => {});
  } catch (e) {
    setMsg(`Delete failed: ${e.message}`, 'error');
  }
}

/** Delete a folder. Empty (virtual-only) folders just remove the entry.
 *  Real folders need explicit confirmation since every project inside dies. */
async function deleteFolder(path) {
  const inside = _projects.filter(p => p.name === path || p.name.startsWith(path + '/'));
  if (inside.length === 0) {
    if (_virtualFolders.delete(path)) {
      saveVirtualFolders();
      setMsg(`✓ Removed empty folder "${path}"`, 'ok');
      _selected = null; _selectedKind = null;
      updateButtons(); setSelbarInfo(); renderList();
    }
    return;
  }

  if (!_API_URL) { setMsg('No cloud API configured.', 'warn'); return; }
  if (!(await confirmDialog(
    `Delete folder "${path}" AND all ${inside.length} project${inside.length === 1 ? '' : 's'} inside?\n\nThis cannot be undone.`
  ))) return;

  setMsg(`Deleting folder (${inside.length} project${inside.length === 1 ? '' : 's'})…`);
  let ok = 0, fail = 0;
  for (const p of inside) {
    try {
      const r = await editFetch(`${_API_URL}/projects/${encodeURIComponent(p.name)}`, { method: 'DELETE' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      _optimisticRemove(p.name);
      _metaCache.delete(p.name);
      ok++;
    } catch (e) {
      console.warn('delete child failed', p.name, e);
      fail++;
    }
  }
  _virtualFolders.delete(path);
  saveVirtualFolders();
  setMsg(`Folder deleted: ${ok} project${ok === 1 ? '' : 's'} removed${fail ? `, ${fail} failed` : ''}`, fail ? 'warn' : 'ok');
  // If the active file was inside this folder, clear the association.
  if (_currentFile && (_currentFile === path || _currentFile.startsWith(path + '/'))) {
    setCurrentFile(null);
  }
  _selected = null; _selectedKind = null;
  setStatus(`${_projects.length} project${_projects.length !== 1 ? 's' : ''}`);
  updateButtons();
  setSelbarInfo();
  renderList();
  refreshList().catch(() => {});
}

// ─── One-time localStorage → cloud migration ──────────────────────────────────
async function checkMigration() {
  if (localStorage.getItem('splineGenProjectsMigrated')) return;

  let store = null;
  try { store = JSON.parse(localStorage.getItem('splineGenPresets') || 'null'); } catch { /* ignore */ }

  // No old data — just mark as done
  if (!store || !Object.keys(store).length) {
    localStorage.setItem('splineGenProjectsMigrated', '1');
    return;
  }

  const names  = Object.keys(store);
  const plural = names.length !== 1;
  if (!(await confirmDialog(
    `Found ${names.length} local project${plural ? 's' : ''} saved in this browser:\n` +
    `  ${names.join(', ')}\n\n` +
    `Migrate ${plural ? 'them' : 'it'} to the cloud now?`
  ))) {
    localStorage.setItem('splineGenProjectsMigrated', '1');
    return;
  }

  if (!_API_URL) {
    setMsg('No API URL — cannot migrate. Configure BSPLINE_PRESETS_API_URL first.', 'warn');
    localStorage.setItem('splineGenProjectsMigrated', '1');
    return;
  }

  setMsg('Migrating local projects to cloud…');
  let ok = 0, fail = 0;
  for (const [name, snap] of Object.entries(store)) {
    try {
      const r = await editFetch(`${_API_URL}/projects/${encodeURIComponent(name)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snap),
      });
      r.ok ? ok++ : fail++;
    } catch { fail++; }
  }

  localStorage.removeItem('splineGenPresets');
  localStorage.setItem('splineGenProjectsMigrated', '1');
  setMsg(
    `Migration done: ${ok} uploaded${fail ? `, ${fail} failed` : ''}.`,
    ok > 0 ? 'ok' : 'warn'
  );
}

// ─── Tiny helpers ─────────────────────────────────────────────────────────────
function setStatus(text) { if (_statusEl) _statusEl.textContent = text; }

function setMsg(text, type = '') {
  if (!_msgEl) return;
  _msgEl.textContent  = text;
  _msgEl.style.color  = { ok: '#2a7', warn: '#a60', error: '#c00' }[type] || '#666';
  if (type === 'ok') setTimeout(() => { if (_msgEl?.textContent === text) _msgEl.textContent = ''; }, 3000);
}

/** Lightweight non-modal confirmation toast (bottom-right corner). */

async function safeJson(r) { try { return await r.json(); } catch { return {}; } }

/**
 * In-page prompt dialog. Replaces window.prompt() because CEF browsers
 * (Fusion 360's embedded browser) disable native prompt/confirm/alert by
 * default — calling them returns null silently, which made Save / Save
 * As / Rename / New Folder appear to do nothing inside Fusion.
 *
 * Renders a small overlay on top of whatever's already showing, with a
 * title, single text input (pre-filled with `defaultValue`), and OK /
 * Cancel buttons. Resolves to the trimmed value, or null if cancelled.
 * Enter = OK, Esc = cancel. Auto-focuses + selects the input.
 */
function promptForName(title, defaultValue = '', placeholder = '') {
  return whileAskingUser(() => _promptForName(title, defaultValue, placeholder)); // the loading card steps back meanwhile
}
function _promptForName(title, defaultValue, placeholder) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'pm-prompt-overlay';
    overlay.innerHTML = `
      <div class="pm-prompt-dialog" role="dialog" aria-modal="true">
        <div class="pm-prompt-title">${escapeText(title)}</div>
        <input type="text" class="pm-prompt-input" placeholder="${escapeAttr(placeholder)}">
        <div class="pm-prompt-actions">
          <button type="button" class="pm-prompt-btn pm-prompt-cancel">Cancel</button>
          <button type="button" class="pm-prompt-btn pm-prompt-ok">OK</button>
        </div>
      </div>
    `;
    notoEmojify(overlay.querySelector('.pm-prompt-title')); // 'Save into 📁 ...'
    document.body.appendChild(overlay);

    const input    = overlay.querySelector('.pm-prompt-input');
    const okBtn    = overlay.querySelector('.pm-prompt-ok');
    const cancelBtn = overlay.querySelector('.pm-prompt-cancel');
    input.value = defaultValue || '';

    const cleanup = (val) => {
      overlay.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(val);
    };
    const onOk     = () => cleanup(input.value);
    const onCancel = () => cleanup(null);
    const onKey = (e) => {
      if (e.key === 'Enter')  { e.preventDefault(); e.stopPropagation(); onOk(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) onCancel(); });
    overlay.addEventListener('keydown', onKey);

    // Focus + select after the overlay paints
    setTimeout(() => { input.focus(); input.select(); }, 0);
  });
}

/** In-page confirm dialog — same rationale as promptForName. */

function escapeAttr(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
