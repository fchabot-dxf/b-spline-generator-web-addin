/**
 * main/brick-accent-panel.js -- the Brick panel's ACCENT controls (split out of brick-panel.js, 2027-01-01, code unchanged): the
 * accent presets, their options, lift and ridge angle, the pattern builder and the user patterns, the per-element accents and
 * their tap mode, and the stripe styles of old striped strokes. Its module variables are written only here.
 *
 * It imports brick-panel.js and brick-panel.js imports it: neither may read the other while LOADING, only inside functions
 * (tests/brick-frame-panel.test.js loads each file first). A setting still has one writer, commitBrickSetting.
 */
import { P } from '../core/state.js';
import {
  BRICK_STRIPE_STYLES, DEFAULT_STRIPE_STYLE_PICKS, wallPatternIconSvg, accentIconSvg, syncAccentHighlight, wallBrickPolygons,
  syncRunAccentHighlight, accentLiftOf,
} from '../editor/editor-brick-tool.js';
import {
  ACCENT_PRESETS, ACCENT_CUSTOM, DEFAULT_ACCENT, toggleAccentClick, ACCENT_LEVEL_RANGE, ACCENT_TILE, ACCENT_TILE_LIMITS, ACCENT_TILE_UNITS,
  PATTERN_BUILDER_SCOPE, makeTile, tileOf, userPatternFrom, accentOfUserPattern, accentLayInput, BOND_CUSTOM, isCustomBondTile, blankBond,
  pieceOfCells, bondTogglePiece, bondJoin, bondSplit, bondShift, wallPatternOfBase, accentPresetsForPattern, accentPresetById,
  accentOptionValues, accentPanelFor,
} from '../editor/brick-accents.js';
import { commitEdit } from '../editor/editor-commit.js';
import { ENGINE_OPTIONS } from '../core/bricks/index.js';
import { BRICK_PATTERNS, brickSetById, TOP_PROFILES, ridgeAngleOf } from '../core/bricks/library.js';
import { getEditorTab } from './editor-tabs.js';
import { UI_LABELS } from '../core/frame-labels.js';
import { mountIconGrid } from './icon-select.js';
import { BRICK_SETTING_ATTR } from './easy-mode.js';
import { renderFrameBandPatternList, syncFrameBandPatternButtons } from './brick-frame-panel.js';
import {
  _switchRegionAt, setEditorMode, notifyChange, syncSetPicker, _typeFollowsPick, _tileCopy, commitBrickSetting, _patternLabel,
  renderWallPatternList, syncWallPatternButtons, paramChipLine,
} from './brick-panel.js';

/** F35 item 15: RAISED ACCENTS on the Wall (editor/brick-accents.js). 3D-only like Level: a change re-tags
 *  the 2D highlight and re-masks, never re-lays. The picker = None + ACCENT_PRESETS as engine-drawn icons
 *  (icons only, the name as tooltip); Custom = the "Click bricks" toggle, which arms the canvas mode. */
export const _accent = () => ({ ...DEFAULT_ACCENT, ...(P.brickSettings.accent || {}) });
export const accentChoicesForPattern = (patternId) => [
  { id: 'none', label: 'None' },
  ...accentPresetsForPattern(patternId || (P && P.brickSettings && P.brickSettings.pattern)),
];
const ACCENT_CHOICES = [{ id: 'none', label: 'None' }, ...ACCENT_PRESETS];
/** The Wall grid's choices: the pattern's own (0b04ee2), PLUS the board's saved preset when the pattern no longer offers
 *  it (advisor 2026-10-14: a saved Stretcher Course bands still lays -- accentPresetById -- so the grid shows it, active,
 *  instead of a chip with no name). Custom / tile / none are not presets: never appended. */
export const wallAccentChoices = (patternId, presetId) => {
  const own = accentChoicesForPattern(patternId);
  const saved = typeof presetId === 'string' && !own.some((c) => c.id === presetId) ? accentPresetById(presetId) : null;
  return saved ? [...own, saved] : own;
};
export let _accentClickArmed = false;

export function renderAccentList(container) {
  if (!container) return;
  container.innerHTML = '';
  const pattern = (P && P.brickSettings && P.brickSettings.pattern) || 'stretcher';
  const choices = wallAccentChoices(pattern, _accent().preset);

  for (const choice of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (_accent().preset === choice.id ? ' active' : '');
    btn.id = `brickAccent_${choice.id}`;
    btn.title = choice.label;
    btn.setAttribute('aria-label', choice.label);
    btn.style.cssText = 'padding:2px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = accentIconSvg(choice.id, 30, { sunk: _accentSunk(), bond: pattern }) || choice.label; // item 32: sunk drawn lower (the one Accent lift's sign)
    if (btn.firstElementChild) btn.firstElementChild.style.cssText = 'width:100%; height:auto; display:block;'; // scales to its grid cell
    btn.addEventListener('click', () => setAccentPreset(choice.id));
    container.appendChild(btn);
  }
  // Fred: one chip + its name, tap opens the grid (main/icon-select.js -- the one picker system)
  mountIconGrid(container, { label: 'Accent', ids: { wrap: 'brickWallAccentTriggerWrap', chip: 'brickWallAccentTrigger', name: 'brickWallAccentTriggerName' } });
}

export function syncAccentControls() {
  const a = _accent();
  const pattern = (P && P.brickSettings && P.brickSettings.pattern) || 'stretcher';
  const choices = wallAccentChoices(pattern, a.preset);
  for (const choice of choices) document.getElementById(`brickAccent_${choice.id}`)?.classList.toggle('active', a.preset === choice.id);
  // brick-turned-units: a turned panel's Ridge angle (accent.params[presetId].ridgeAngle), after the builder, shown for a panel
  // only (settings-overlap: the Wall's own Accent lift row is gone -- the one Accent lift is General's, syncAccentLiftRow)
  const row = document.getElementById('brickPatternBuilder') || document.getElementById('brickAccentOptionsRow');
  const panel = accentPanelFor(a);
  let ridge = document.getElementById('brickAccentRidgeRow');
  if (!ridge && row && panel && panel.profile === 'turned') {
    ridge = ridgeAngleRow('brickAccentRidge', panel.ridgeAngle, (v) => setAccentRidgeAngle(v), TOP_PROFILES.turned.ridgeAngle.label);
    ridge.id = 'brickAccentRidgeRow';
    ridge.setAttribute(BRICK_SETTING_ATTR, 'accent.params');
    row.after(ridge);
  }
  if (ridge) {
    ridge.style.display = panel && panel.profile === 'turned' ? '' : 'none';
    if (panel) syncRidgeAngleRow('brickAccentRidge', panel.ridgeAngle);
  }
  renderAccentOptions(); // the active preset's declared options (Wall presets 2026-12-28)
  // the builder: open while editing; its tile's saved pattern (if any) active in the Wall grid
  document.getElementById('brickAccentCustomOpen')?.classList.toggle('active', _builder.open || a.preset === ACCENT_TILE.id);
  for (const u of _userPatterns()) document.getElementById(_userPatternButtonId(u))?.classList.toggle('active', a.preset === ACCENT_TILE.id && a.tile && a.tile.userId === u.id);
}

/** item 31b / 31e: what the Wall accent adds to the LAY (brick-accents.js accentLayInput: the engine cuts of a tile at
 *  1/2 or 1/4, a custom bond), as a key. An edit that changes it re-lays the wall (the pieces themselves change), not
 *  just its heights -- `before` = the key captured before the edit (settings and canvas agree then: undo restores both). */
const _cutsKey = () => JSON.stringify(accentLayInput(P.brickSettings.accent, ENGINE_OPTIONS));
function _accentChanged(commit, before = null) {
  if (before !== null && before !== _cutsKey()) commit = 'generate';
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor) { syncAccentHighlight(editor, P.brickSettings.accent, P.brickSettings.seed); syncRunAccentHighlight(editor, P.brickSettings); }
  syncAccentControls();
  syncAccentLiftRow(); // settings-overlap: the one Accent lift shows while any accent is on
  commitBrickSetting(commit);
}

export function setAccentPreset(id, commit = 'surface') {
  // any declared preset -- the general ones AND each pattern's own (PATTERN_ACCENT_PRESETS: audit bug 1, a Fieldstone tile
  // was refused here and the tap did nothing); accentPresetById reads both tables; + a turned panel (brick-turned-units)
  if (id !== 'none' && id !== ACCENT_CUSTOM.id && !accentPresetById(id) && !accentPanelFor({ preset: id })) return;
  if (id !== ACCENT_CUSTOM.id) _disarmAccentClick();
  if (_builder.open) { _builder.open = false; renderPatternBuilder(); } // a preset pick ends the builder's live tile
  const before = _cutsKey();
  P.brickSettings.accent = { ..._accent(), preset: id };
  _accentChanged(commit, before);
}

/** brick-turned-units: a turned panel preset's Ridge angle (the Diamond dogtooth panel, the Diamond band) -- kept per preset
 *  in accent.params[presetId].ridgeAngle, as the declared options are (brick-accents.js accentPanelFor merges it over the
 *  preset's). It is in the lay input, so the wall re-lays (_cutsKey). */
export function setAccentRidgeAngle(deg, commit = 'surface') {
  const v = Number(deg), a = _accent();
  if (!Number.isFinite(v) || !accentPanelFor(a)) return;
  const before = _cutsKey(), params = a.params || {};
  P.brickSettings.accent = { ...a, params: { ...params, [a.preset]: { ...(params[a.preset] || {}), ridgeAngle: v } } };
  _accentChanged(commit, before);
}

/** brick-turned-units: a turned top's "Ridge angle" row -- the ONE builder for the panel accent's and each Dogtooth band's
 *  (library.js TOP_PROFILES.turned.ridgeAngle: range, step, title): its label over the cad-slider pair (range + number,
 *  ids <id>Slider / <id>), the value committed on release / change. */
export function ridgeAngleRow(id, value, onCommit, label) {
  const R = TOP_PROFILES.turned.ridgeAngle;
  const wrap = document.createElement('div');
  wrap.title = R.title;
  const lab = document.createElement('label');
  lab.className = 'cad-label'; lab.htmlFor = id; lab.textContent = label;
  const pair = document.createElement('div');
  pair.className = 'cad-slider-row'; pair.style.marginBottom = '12px';
  const range = { min: String(R.min), max: String(R.max), step: String(R.step), value: String(ridgeAngleOf(value)) };
  const slider = Object.assign(document.createElement('input'), { type: 'range', id: `${id}Slider`, className: 'cad-slider', ...range });
  slider.setAttribute('aria-label', label);
  const box = document.createElement('div');
  box.className = 'cad-stepper'; box.style.width = '75px';
  const number = Object.assign(document.createElement('input'), { type: 'number', id, ...range });
  number.setAttribute('aria-label', label);
  box.appendChild(number);
  pair.append(slider, box);
  wrap.append(lab, pair);
  slider.addEventListener('input', () => { number.value = slider.value; });
  slider.addEventListener('change', () => onCommit(Number(slider.value)));
  number.addEventListener('change', () => { slider.value = number.value; onCommit(Number(number.value)); });
  return wrap;
}
function syncRidgeAngleRow(id, value) {
  const v = String(ridgeAngleOf(value));
  for (const el of [document.getElementById(id), document.getElementById(`${id}Slider`)]) if (el && document.activeElement !== el) el.value = v;
}

/** item 32: the accent icons draw sunk while the board's ONE Accent lift sinks (settings-overlap: an accent's own level retired). */
const _accentSunk = () => accentLiftOf(P.brickSettings).liftIn < 0;

/* ------------------------------------------------------------------------------------------------------------
 * F35 item 31 step 2, the PATTERN BUILDER (Fred: "love it"; scope ['wall']): a sub-panel under the Accent row,
 * closed at rest. A TILE of courses x bricks on a BASE bond (31c), its cells raised / sunk (the signed level, 32),
 * at a UNIT of a brick (31b: 1/2, 1/4 hidden until the engine's 'accentCuts'). While open, the wall's accent IS
 * the builder's tile (a live preview, 2D highlight + 3D). Save -> a pattern of its own in the Wall pattern grid
 * (bond + tile + unit + level; with the project + in this browser). 31e: base 'Custom' (hidden until the engine's
 * 'customBond') edits the BOND too -- drag across cells to join them into one brick, tap a joint to split, offset each
 * course; the tile then carries its own bond (brick-accents.js BOND_CUSTOM).
 * ---------------------------------------------------------------------------------------------------------- */
const USER_PATTERNS_KEY = 'bspline.brick.userPatterns';
/** The bases a tile can be drawn on: the COURSED bonds (a tile is courses x bricks). */
const BUILDER_BASES = () => [...Object.keys(BRICK_PATTERNS).filter((id) => ['course', 'course-alternating'].includes(BRICK_PATTERNS[id].kind)),
  ...(_engineHas({ engineOption: 'customBond' }) ? [BOND_CUSTOM] : [])]; // 31e: 'Custom' = a blank grid, its own bond
export const _builder = { open: false, tile: null, name: '' };
const _browserPatterns = () => { try { return JSON.parse(localStorage.getItem(USER_PATTERNS_KEY) || '[]') || []; } catch { return []; } };
/** Every saved pattern offered: the board's own + the browser's (the board's copy wins by id). */
export function _userPatterns() {
  const own = Array.isArray(P.brickSettings.userPatterns) ? P.brickSettings.userPatterns : [];
  const ids = new Set(own.map((u) => u.id));
  return [...own, ..._browserPatterns().filter((u) => u && u.id && !ids.has(u.id))];
}
export const _userPatternButtonId = (u) => `brickUserPattern_${String(u.id).replace(/^user:/, '')}`;
const _staggerOf = (base) => { const d = BRICK_PATTERNS[base]; return d && Number(d.staggerFrac) > 0 ? Number(d.staggerFrac) : (d && d.kind === 'course-alternating' ? 0.25 : 0); };
const _engineHas = (req) => !req || (ENGINE_OPTIONS || []).includes(req.engineOption);

export function openPatternBuilder() {
  if (!PATTERN_BUILDER_SCOPE.includes('wall')) return;
  const a = _accent();
  const base = BUILDER_BASES().includes(P.brickSettings.pattern) ? P.brickSettings.pattern : 'stretcher';
  _builder.tile = a.preset === ACCENT_TILE.id && a.tile ? _tileCopy(a.tile.rows, a.tile.cols, a.tile) : makeTile(ACCENT_TILE_LIMITS.rows, ACCENT_TILE_LIMITS.cols, null, { base });
  _builder.tile.base = _builder.tile.base || base;
  _builder.open = true;
  _builder.name = '';
  _disarmAccentClick();
  _applyBuilderTile('surface');
  renderPatternBuilder();
}
export function closePatternBuilder() {
  _builder.open = false;
  renderPatternBuilder();
  syncAccentControls();
}
export const patternBuilderState = () => (_builder.open ? { tile: _tileCopy(_builder.tile.rows, _builder.tile.cols, _builder.tile), name: _builder.name } : null);

/** The live preview: the wall's accent = the builder's tile; a base change re-lays the wall on that bond. */
function _applyBuilderTile(commit = 'surface') {
  const t = _builder.tile;
  const before = _cutsKey();
  P.brickSettings.accent = { ..._accent(), preset: ACCENT_TILE.id, tile: { rows: t.rows, cols: t.cols, cells: t.cells.map((r) => r.slice()), unit: t.unit, base: t.base,
    ...(isCustomBondTile(t) ? { bond: { courses: t.bond.courses.map((c) => ({ ...c, pieces: c.pieces.slice() })) } } : {}) } };
  const pattern = wallPatternOfBase(t.base); // 31e: a custom bond lays on the stretcher course grid
  if (P.brickSettings.pattern !== pattern) { P.brickSettings.pattern = pattern; _typeFollowsPick('wall'); syncWallPatternButtons(); commit = 'generate'; }
  _accentChanged(commit, before);
}
export function builderToggleCell(row, col) {
  if (!_builder.open || !_builder.tile.cells[row] || _builder.tile.cells[row][col] === undefined) return;
  if (isCustomBondTile(_builder.tile)) _builder.tile = bondTogglePiece(_builder.tile, row, col); // 31e: the whole piece
  else _builder.tile.cells[row][col] = !_builder.tile.cells[row][col];
  _applyBuilderTile();
  renderPatternBuilder();
}
/** 31e, the bond edits on a Custom base (one commit each = one undo step; the wall re-lays at once). */
const _bondEdit = (next) => {
  if (!_builder.open || !isCustomBondTile(_builder.tile)) return;
  const tile = next(_builder.tile);
  if (tile === _builder.tile) return; // nothing to join / split
  _builder.tile = tile;
  _applyBuilderTile();
  renderPatternBuilder();
};
/** Drag across cells `a`..`b` of a course: one brick. */
export const builderJoin = (row, a, b) => _bondEdit((t) => (t.bond.courses[row] ? bondJoin(t, row, a, b) : t));
/** Tap the joint before cell `col`: split the brick there. */
export const builderSplit = (row, col) => _bondEdit((t) => (t.bond.courses[row] ? bondSplit(t, row, col) : t));
/** Offset a course by `delta` cells (+ = right). */
export const builderShift = (row, delta) => _bondEdit((t) => (t.bond.courses[row] ? bondShift(t, row, delta) : t));
export function builderResize(rows, cols) {
  if (!_builder.open) return;
  _builder.tile = _tileCopy(rows, cols, _builder.tile);
  _applyBuilderTile();
  renderPatternBuilder();
}
export function builderSetBase(base) {
  if (!_builder.open || !BUILDER_BASES().includes(base)) return;
  _builder.tile.base = base;
  // 31e: Custom starts from a blank grid (every cell its own piece); a built-in base drops the custom bond
  if (base === BOND_CUSTOM) _builder.tile.bond = blankBond(_builder.tile.rows, _builder.tile.cols);
  else delete _builder.tile.bond;
  _applyBuilderTile('generate');
  renderPatternBuilder();
}
export function builderSetUnit(unit) {
  const u = ACCENT_TILE_UNITS.find((x) => x.id === unit);
  if (!_builder.open || !u || !_engineHas(u.requires)) return;
  _builder.tile.unit = unit;
  _applyBuilderTile();
  renderPatternBuilder();
}
/** Start from a built-in preset: its tile (tileOf), copied into the builder -- the preset itself stays. */
export function builderStartFrom(presetId) {
  const preset = ACCENT_PRESETS.find((x) => x.id === presetId);
  const t = preset && tileOf(preset);
  if (!_builder.open || !t) return;
  _builder.tile = _tileCopy(t.rows, t.cols, t, { base: _builder.tile.base, unit: _builder.tile.unit, bond: _builder.tile.bond });
  _applyBuilderTile();
  renderPatternBuilder();
}
/** Save: a pattern of its own (with the project + in this browser), shown in the Wall pattern grid. */
export function builderSave(name) {
  if (!_builder.open) return null;
  const before = _cutsKey();
  const u = userPatternFrom(name || _builder.name || 'My pattern', _builder.tile, accentLiftOf(P.brickSettings).liftIn); // (its level: a record)
  const keep = (list) => [...list.filter((x) => x && x.id !== u.id), u];
  P.brickSettings.userPatterns = keep(Array.isArray(P.brickSettings.userPatterns) ? P.brickSettings.userPatterns : []);
  try { localStorage.setItem(USER_PATTERNS_KEY, JSON.stringify(keep(_browserPatterns()))); } catch { /* private mode: the project still has it */ }
  P.brickSettings.accent = { ...accentOfUserPattern(u), clicks: _accent().clicks || [] };
  _builder.open = false;
  renderWallPatternList(document.getElementById('brickPatternList'));
  renderPatternBuilder();
  _accentChanged('surface', before);
  return u;
}
/** A saved pattern picked in the Wall grid: bond + its accent tile + level at once. */
export function applyUserPattern(id) {
  const u = _userPatterns().find((x) => x.id === id);
  if (!u) return;
  _disarmAccentClick();
  P.brickSettings.accent = { ...accentOfUserPattern(u), clicks: _accent().clicks || [] };
  P.brickSettings.pattern = wallPatternOfBase(P.brickSettings.accent.tile.base); // 31e: a custom bond on the stretcher grid
  _typeFollowsPick('wall'); // brick type everywhere: a type the bond cannot lay moves to its first
  const list = document.getElementById('brickPatternList');
  if (list) list.style.display = 'none';
  syncWallPatternButtons();
  syncSetPicker();
  _accentChanged('generate');
}

/** 31e: press on a cell, move across its course, release: a drag over 2+ cells JOINS them into one brick, a press and
 *  release on one cell raises its brick. Pointer capture is released so a touch drag reaches the cells it crosses. */
let _drag = null;
function _dragJoin(cell, row, col) {
  cell.addEventListener('pointerdown', (e) => {
    try { if (e.pointerId != null && cell.releasePointerCapture) cell.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    _drag = { row, from: col, to: col };
    const done = () => {
      window.removeEventListener('pointerup', done);
      const d = _drag; _drag = null;
      if (!d) return;
      if (d.to === d.from) builderToggleCell(d.row, d.from); else builderJoin(d.row, Math.min(d.from, d.to), Math.max(d.from, d.to));
    };
    window.addEventListener('pointerup', done);
  });
  cell.addEventListener('pointerenter', () => { if (_drag && _drag.row === row) _drag.to = col; });
}

export function renderPatternBuilder() {
  const box = document.getElementById('brickPatternBuilder');
  if (!box) return;
  box.style.display = _builder.open ? '' : 'none';
  if (!_builder.open) { box.innerHTML = ''; return; }
  const t = _builder.tile;
  const L = ACCENT_TILE_LIMITS;
  box.innerHTML = '';
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const label = (text) => el('div', 'font-size:11px; font-weight:600; opacity:0.7; margin:6px 0 3px;', text);
  // base pattern (31c): the coursed bonds as engine-drawn icons
  box.appendChild(label('Base pattern'));
  const bases = el('div', 'display:flex; gap:4px; flex-wrap:wrap;');
  for (const id of BUILDER_BASES()) {
    const b = el('button', 'padding:2px; min-width:0; height:auto; line-height:0;');
    b.type = 'button'; b.className = 'cad-btn' + (id === t.base ? ' active' : ''); b.id = `brickBuilderBase_${id}`;
    if (id === BOND_CUSTOM) {
      b.style.cssText = 'padding:2px 6px; min-width:0; font-size:11px;';
      b.textContent = 'Custom'; b.title = 'Custom bond: start from a blank grid -- drag across cells to join them into one brick, tap a joint to split it';
    } else { b.title = _patternLabel(id); b.innerHTML = wallPatternIconSvg(id) || _patternLabel(id); }
    b.addEventListener('click', () => builderSetBase(id));
    bases.appendChild(b);
  }
  box.appendChild(bases);
  // unit (31b): 1 | 1/2 | 1/4 -- the fractions hidden until the engine cuts bricks for them
  box.appendChild(label('Unit (of a brick)'));
  const units = el('div', 'display:flex; gap:4px;');
  for (const u of ACCENT_TILE_UNITS) {
    const b = el('button', 'flex:1; min-width:0; padding-left:0; padding-right:0;', u.label); // 31b: three fit the panel (measured: 3 x 75 px overflowed 162)
    b.type = 'button'; b.className = 'cad-btn' + (u.id === t.unit ? ' active' : ''); b.title = u.title;
    b.id = `brickBuilderUnit_${{ 1: 'whole', 0.5: 'half', 0.25: 'quarter' }[u.id]}`;
    if (!_engineHas(u.requires)) b.style.display = 'none';
    b.addEventListener('click', () => builderSetUnit(u.id));
    units.appendChild(b);
  }
  box.appendChild(units);
  // size: courses x bricks, 2..8 each
  const size = el('div', 'display:flex; flex-wrap:wrap; gap:6px 10px; margin:6px 0;');
  const unit = t.unit || 1, custom = isCustomBondTile(t), cut = unit < 1 || custom; // 31b: at 1/2 or 1/4 a column is that fraction of a brick
  for (const [key, text, val] of [['rows', 'Courses', t.rows], ['cols', cut ? 'Cells' : 'Bricks', t.cols]]) {
    const w = el('div', 'display:flex; align-items:center; gap:4px; font-size:11px;', '');
    w.appendChild(el('span', '', text));
    for (const [d, sym] of [[-1, '-'], [1, '+']]) {
      const b = el('button', 'width:22px; min-width:0; padding:0;', sym);
      b.type = 'button'; b.className = 'cad-btn'; b.id = `brickBuilder_${key}_${d > 0 ? 'more' : 'less'}`;
      b.disabled = (d < 0 && val <= L.min) || (d > 0 && val >= L.max);
      b.addEventListener('click', () => (key === 'rows' ? builderResize(t.rows + d, t.cols) : builderResize(t.rows, t.cols + d)));
      if (d < 0) w.appendChild(b);
      else { w.appendChild(el('span', 'width:14px; text-align:center;', String(val))); w.appendChild(b); }
    }
    size.appendChild(w);
  }
  box.appendChild(size);
  // the tile: row 0 = the BOTTOM course; caps at ~16 cells across and zooms (the cell width shrinks to fit), scrolling
  // beyond. At 1 a cell is a brick, staggered per the base (accentGrid's half-bond rule); at 1/2 or 1/4 a cell is that
  // fraction of a brick on the engine's own grid (accentCuts: columns from the wall's left edge, no stagger), drawn
  // that fraction of a brick wide
  const OFFSET_COL = 30; // 31e: the course offsets' column (2 x 12 px buttons), reserved so the cells shrink instead
  const avail = custom ? Math.max(60, (box.clientWidth || 200) - 18 - OFFSET_COL) : Math.max(120, (box.clientWidth || 200) - 18);
  const stagger = cut ? 0 : _staggerOf(t.base), gap = custom ? 4 : 2; // 31e: a joint wide enough to tap
  const cw = Math.max(9, Math.min(30 * unit, avail / (Math.min(t.cols, L.maxCellsAcross) + stagger) - gap)); // the stagger's half brick too
  const ch = Math.max(8, Math.round(Math.min(30, (cw + gap) / unit) * 0.45)); // a course is as high as a whole brick reads
  const grid = el('div', `position:relative; height:${t.rows * (ch + gap)}px; width:${(t.cols + stagger) * (cw + gap) + (custom ? OFFSET_COL : 0)}px; margin:4px 0 8px;`);
  grid.id = 'brickBuilderTile';
  const wrap = el('div', 'overflow-x:auto;');
  const fill = (on) => (on ? 'background:#8e2f1c; box-shadow:1px 1px 0 #2b1a14;' : 'background:#d07a5c; opacity:0.85;');
  for (let r = 0; r < t.rows; r++) {
    const shift = (r % 2) * stagger * (cw + gap);
    const top = (t.rows - 1 - r) * (ch + gap);
    const pieceOf = custom ? pieceOfCells(t.bond.courses[r], t.cols) : null;
    for (let i = 0; i < t.cols; i++) {
      const on = t.cells[r][i];
      const c = el('button', `position:absolute; left:${shift + i * (cw + gap)}px; top:${top}px; width:${cw}px; height:${ch}px; padding:0; min-width:0; border:0; border-radius:2px; cursor:pointer; `
        + fill(on));
      c.type = 'button'; c.id = `brickBuilderCell_${r}_${i}`; c.title = `course ${r + 1}, ${cut ? 'cell' : 'brick'} ${i + 1}`;
      if (custom) _dragJoin(c, r, i);
      else c.addEventListener('click', () => builderToggleCell(r, i));
      grid.appendChild(c);
      // 31e: inside a piece the gap before a cell is a JOINT handle drawn in the piece's colour (the piece reads as one
      // brick); tapping it splits the brick there. Between pieces the gap stays open (a real joint).
      if (custom && i > 0 && pieceOf[i] === pieceOf[i - 1]) {
        const j = el('button', `position:absolute; left:${shift + i * (cw + gap) - gap - 1}px; top:${top}px; width:${gap + 2}px; height:${ch}px; padding:0; min-width:0; border:0; cursor:col-resize; z-index:1; ` + fill(on));
        j.type = 'button'; j.id = `brickBuilderJoint_${r}_${i}`; j.title = 'Split the brick here';
        j.addEventListener('click', () => builderSplit(r, i));
        grid.appendChild(j);
      }
    }
    if (custom) { // 31e: offset this course by one cell
      for (const [d, sym, side] of [[-1, '‹', 'left'], [1, '›', 'right']]) {
        const o = el('button', `position:absolute; left:${t.cols * (cw + gap) + 4 + (d > 0 ? 14 : 0)}px; top:${top}px; width:12px; height:${ch}px; padding:0; min-width:0; font-size:10px; line-height:${ch}px;`, sym);
        o.type = 'button'; o.className = 'cad-btn'; o.id = `brickBuilderOffset_${r}_${side}`; o.title = `Offset course ${r + 1} ${side}`;
        o.addEventListener('click', () => builderShift(r, d));
        grid.appendChild(o);
      }
    }
  }
  wrap.appendChild(grid);
  box.appendChild(wrap);
  if (custom) box.appendChild(el('div', 'font-size:11px; opacity:0.7; margin:-4px 0 6px;', 'Tap a brick to raise it · drag across cells to join · tap a joint to split · ‹ › offset a course'));
  // start from a built-in preset (its tile; the preset itself stays)
  const from = el('select', 'width:100%; font-size:11px; margin-bottom:6px;');
  from.id = 'brickBuilderStartFrom';
  const opt = (text, value) => { const o = document.createElement('option'); o.textContent = text; o.value = value; return o; };
  from.appendChild(opt('Start from a preset…', ''));
  for (const preset of ACCENT_PRESETS) { const tt = tileOf(preset); if (tt) from.appendChild(opt(`${preset.label} (${tt.rows}x${tt.cols})`, preset.id)); }
  from.addEventListener('change', () => builderStartFrom(from.value));
  box.appendChild(from);
  // name + save / close
  // the name on its own line, Save + Close sharing the next (measured: in one row the name field was 8 px wide)
  const row = el('div', 'display:flex; flex-wrap:wrap; gap:4px;');
  const name = el('input', 'flex:1 1 100%; min-width:0; font-size:11px;');
  name.id = 'brickBuilderName'; name.placeholder = 'Name'; name.value = _builder.name;
  name.addEventListener('input', () => { _builder.name = name.value; });
  const save = el('button', 'flex:1; min-width:0;', 'Save'); save.type = 'button'; save.className = 'cad-btn cad-btn-primary'; save.id = 'brickBuilderSave';
  save.addEventListener('click', () => builderSave(name.value));
  const close = el('button', 'flex:1; min-width:0;', 'Close'); close.type = 'button'; close.className = 'cad-btn'; close.id = 'brickBuilderClose';
  close.addEventListener('click', () => closePatternBuilder());
  row.append(name, save, close);
  box.appendChild(row);
}

/** Custom: arm (or disarm) the canvas click mode. Each click toggles the brick under it -- stored as a
 *  POINT (brick-accents.js toggleAccentClick), so it follows a re-lay to whichever brick lies there. */
export function toggleAccentClickMode(target = { kind: 'wall' }) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  const same = _accentClickArmed && JSON.stringify(_accentClickTarget) === JSON.stringify(target);
  if (_accentClickArmed) _disarmAccentClick();
  if (same) return;
  _accentClickArmed = true;
  _accentClickTarget = target;
  const acc = ELEMENT_ACCENTS[target.kind];
  editor._brickAccentClick = (pt) => {
    if (target.kind === 'wall' && _switchRegionAt(editor, pt)) return; // a tap on another region's brick picks that region
    const a = acc.get(target);
    acc.set(target, { ...a, preset: ACCENT_CUSTOM.id, clicks: toggleAccentClick(a.clicks || [], pt, acc.bricks(editor, target)) });
    _accentChanged('surface');
  };
  const before = _cutsKey(); // Click bricks over a CUT tile: the wall goes back to whole bricks
  acc.set(target, { ...acc.get(target), preset: ACCENT_CUSTOM.id });
  setEditorMode(editor, 'brickAccentClick');
  _accentChanged('surface', before);
}

/* Per-element ACCENTS (advisor: Frame bands + Brush strokes, like the Wall): where each element's accent lives and
 * which bricks Click bricks hits, declared once. The Wall's keeps its own row + the builder; a band / the Brush get
 * the periodic presets + Click bricks (no Custom: PATTERN_BUILDER_SCOPE). */
const _runPolys = (editor, sel) => [...(editor?._sketchLayer?.node?.querySelectorAll?.(sel) || [])].map((n) => ({
  polygon: (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => { const [x, y] = p.split(',').map(Number); return { x, y }; }) }));
const ELEMENT_ACCENTS = {
  wall: { get: () => _accent(), set: (t, a) => { P.brickSettings.accent = a; }, bricks: (editor) => wallBrickPolygons(editor) },
  frameBand: {
    get: (t) => ({ ...DEFAULT_ACCENT, ...((P.brickSettings.frameBandAccents || [])[t.band] || {}) }),
    set: (t, a) => { const list = [...(P.brickSettings.frameBandAccents || [])]; list[t.band] = a; P.brickSettings.frameBandAccents = list; },
    bricks: (editor, t) => _runPolys(editor, `[data-brick-gen="1"][data-brick="frame"][data-brick-band="${t.band}"]`),
  },
  brush: {
    get: () => ({ ...DEFAULT_ACCENT, ...(P.brickSettings.brushAccent || {}) }),
    set: (t, a) => { P.brickSettings.brushAccent = a; },
    bricks: (editor) => _runPolys(editor, '[data-brick-gen="1"][data-brick="brush"]'),
  },
};
export let _accentClickTarget = { kind: 'wall' };
const _targetKey = (t) => (t.kind === 'frameBand' ? `band${t.band}` : t.kind);

/** An element's accent preset (Frame band i, the Brush): the same rules as the Wall's. (Its height: the board's ONE Accent
 *  lift, settings-overlap -- an accent's own levelIn is retired, never written.) */
export function setElementAccent(target, patch, commit = 'surface') {
  const acc = ELEMENT_ACCENTS[target.kind];
  if (!acc) return;
  const { levelIn: _retired, ...own } = patch;
  const next = { ...acc.get(target), ...own };
  if (patch.preset && patch.preset !== ACCENT_CUSTOM.id && _accentClickArmed && _targetKey(_accentClickTarget) === _targetKey(target)) _disarmAccentClick();
  acc.set(target, next);
  renderElementAccentRows();
  _accentChanged(commit);
}

/** One Accent row (None + the presets as engine icons, the name as tooltip; Click bricks) for a non-Wall element, ids
 *  prefixed per element: brickAccent_<key>_<preset>, brickAccentClick_<key>. (Its level box, brickAccentLevel_<key>, is gone:
 *  settings-overlap, Fred 2026-12-29 "un seul accent lift pour tout" -- General's Accent lift lifts every accent.) */
/** Brick polish item 10 (the Brush's row read "Accent [None] None Click"): `labelled: false` = the row under its own
 *  'Accent relief' section title (the Brush) -- no "Accent" word, the None tile drawn like the Wall's (the plain wall
 *  icon), the chip + its name on one line like the Pattern row; a band's row keeps its "Accent" word (beside its pattern). */
export function renderAccentRowFor(container, target, iconPx, { labelled = true } = {}) {
  const key = _targetKey(target);
  const a = ELEMENT_ACCENTS[target.kind].get(target);
  const row = document.createElement('div');
  row.className = 'brick-element-accent';
  row.dataset.accentFor = key;
  row.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:2px 0 6px;';
  if (labelled) {
    const label = document.createElement('span');
    label.textContent = 'Accent';
    label.style.cssText = 'font-size:11px; font-weight:600; opacity:0.75; width:44px; flex:0 0 auto;';
    row.appendChild(label);
  }

  const popover = document.createElement('div'); // the accent buttons: the picker's grid (Click and the level stay in the row)
  popover.id = `brickAccentPopover_${key}`;
  row.appendChild(popover);
  for (const c of ACCENT_CHOICES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (a.preset === c.id ? ' active' : '');
    btn.id = `brickAccent_${key}_${c.id}`;
    btn.title = c.label;
    btn.setAttribute('aria-label', c.label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = c.id === 'none' && labelled ? '<span style="font-size:11px; line-height:16px; padding:0 3px;">None</span>' : (accentIconSvg(c.id, iconPx, { sunk: _accentSunk() }) || c.label);
    btn.addEventListener('click', () => setElementAccent(target, { preset: c.id }));
    popover.appendChild(btn);
  }
  const wrap = mountIconGrid(popover, { label: 'Accent', ids: { wrap: `brickAccentTriggerWrap_${key}`, chip: `brickAccentTrigger_${key}`, name: `brickAccentTriggerName_${key}` } });
  if (!labelled && wrap) wrap.style.flex = '1 1 100%'; // the chip + its name: one line, as the Pattern row
  wrap?.setAttribute(BRICK_SETTING_ATTR, accentSettingPath(target, 'preset')); // Easy's "N changed" (BRICK_SETTING_OF)

  const click = document.createElement('button');
  click.type = 'button';
  click.className = 'cad-btn' + (a.preset === ACCENT_CUSTOM.id && _accentClickArmed && _targetKey(_accentClickTarget) === key ? ' active' : '');
  click.id = `brickAccentClick_${key}`;
  click.textContent = UI_LABELS.pickAccentBricks; // brick polish item 9/10: a finger picks too; owner 2026-12-28: 'Pick accent bricks'
  click.title = 'Pick accent bricks of this element on the canvas to raise / sink them';
  click.style.cssText = 'font-size:11px; padding:0 6px; min-width:0;';
  click.addEventListener('click', () => toggleAccentClickMode(target));
  row.appendChild(click);
  container.appendChild(row);
}
/** A non-Wall element's accent field as a BRICK_SETTING_ATTR path (ELEMENT_ACCENTS' stores): an absent band entry reads
 *  DEFAULT_ACCENT's, as ELEMENT_ACCENTS.frameBand.get does. */
function accentSettingPath(target, field) {
  if (target.kind === 'brush') return `brushAccent.${field}`;
  if (target.kind === 'frameBand') return `frameBandAccents.${target.band}.${field}|=${JSON.stringify(DEFAULT_ACCENT[field])}`;
  return `accent.${field}`;
}
/** Re-render every non-Wall element's Accent row (the Frame bands' + the Brush's). */
export function renderElementAccentRows() {
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  const brush = document.getElementById('brickBrushAccentRow');
  if (brush) { brush.innerHTML = ''; renderAccentRowFor(brush, { kind: 'brush' }, 22, { labelled: false }); }
}

export function _disarmAccentClick() {
  if (!_accentClickArmed) return;
  _accentClickArmed = false;
  _accentClickTarget = { kind: 'wall' };
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor && editor._currentMode === 'brickAccentClick') setEditorMode(editor, 'select');
  syncAccentControls();
}

/** Audit C6: the Stripe panel in the Brick tab -- its A/B/C slots pick a brick STYLE (thumbnails from
 *  BRICK_STRIPE_STYLES), Artwork's colour swatches/presets/reset are hidden. Elsewhere it is untouched. */
const STRIPE_SLOTS = ['A', 'B', 'C'];
const _thumbOf = (style) => { const set = brickSetById(style.setId); return set && set.samples && set.samples[0] ? set.samples[0].image : ''; };

export function renderStripeBrickStyles(container) {
  if (!container) return;
  container.innerHTML = '';
  STRIPE_SLOTS.forEach((slot, i) => {
    const row = document.createElement('div');
    row.id = `stripeBrickSlot_${slot}`;
    row.style.cssText = 'display:flex; align-items:center; gap:4px;';
    const tag = document.createElement('span');
    tag.textContent = slot;
    tag.style.cssText = 'width:12px; font-weight:600;';
    row.appendChild(tag);
    for (const style of BRICK_STRIPE_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `stripeBrickStyle_${slot}_${style.id}`;
      btn.title = style.label;
      btn.className = 'stripe-brick-style-btn';
      btn.style.cssText = 'flex:1; height:30px; padding:2px; border:1px solid #ccc; border-radius:3px; background:#fff; cursor:pointer; position:relative;';
      const img = document.createElement('img');
      img.src = _thumbOf(style);
      img.alt = style.label;
      img.style.cssText = 'width:100%; height:100%; object-fit:cover; display:block;'
        + (style.profile === 'continuous' ? ' filter:blur(0.6px) saturate(0.85);' : '');
      btn.appendChild(img);
      if (style.profile === 'continuous') {
        const band = document.createElement('span'); // "one band": no joints
        band.textContent = '=';
        band.style.cssText = 'position:absolute; right:2px; bottom:0; font-size:10px; font-weight:700; color:#fff; text-shadow:0 0 2px #000;';
        btn.appendChild(band);
      }
      btn.addEventListener('click', () => setStripeStyle(i, style.id));
      row.appendChild(btn);
    }
    container.appendChild(row);
  });
}

export function syncStripeBrickStyles() {
  const picks = P.brickSettings.stripeStyles || DEFAULT_STRIPE_STYLE_PICKS;
  const useC = !!document.getElementById('stripeThree')?.checked;
  STRIPE_SLOTS.forEach((slot, i) => {
    const row = document.getElementById(`stripeBrickSlot_${slot}`);
    if (row) row.style.display = i < 2 || useC ? 'flex' : 'none';
    for (const style of BRICK_STRIPE_STYLES) {
      const btn = document.getElementById(`stripeBrickStyle_${slot}_${style.id}`);
      if (!btn) continue;
      const on = (picks[i] || DEFAULT_STRIPE_STYLE_PICKS[i]) === style.id;
      btn.classList.toggle('active', on);
      btn.style.outline = on ? '2px solid #0078d4' : 'none';
    }
  });
}

export function syncStripePanelContext() {
  const brick = getEditorTab() === 'brick';
  const show = (id, on, display = '') => { const el = document.getElementById(id); if (el) el.style.display = on ? display : 'none'; };
  show('stripeColorPresets', !brick, 'flex');
  show('stripeColorSwatches', !brick, 'flex');
  show('stripeColorsReset', !brick);
  show('stripeBrickStyles', brick, 'flex');
  const label = document.getElementById('stripeColoursLabel');
  if (label) label.textContent = brick ? 'Brick styles' : 'Colours';
  const hint = document.getElementById('stripeTargetHint');
  if (hint) {
    if (hint.dataset.artworkText == null) hint.dataset.artworkText = hint.textContent;
    hint.textContent = brick ? 'Tap a brush stroke to split it into runs; each run takes brick style A / B (/ C), in order. Tap it again to re-stripe.' : hint.dataset.artworkText;
  }
  if (brick) syncStripeBrickStyles();
}

/** Audit C6: pick slot `slot`'s (0 = A) brick style. Brush strokes only (never pending the Wall/Frame);
 *  re-commits so every striped run shows the new pick at once (regenerateOwnedBrickElements on commit). */
export function setStripeStyle(slot, styleId) {
  if (!BRICK_STRIPE_STYLES.some((s) => s.id === styleId)) return;
  const picks = [...(P.brickSettings.stripeStyles || DEFAULT_STRIPE_STYLE_PICKS)];
  picks[slot] = styleId;
  P.brickSettings.stripeStyles = picks;
  syncStripeBrickStyles();
  notifyChange();
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor) { editor._brickSettings = P.brickSettings; commitEdit(editor); }
}

/** frame-accent-lift (Fred 2026-12-29, "these should be considered accents, and adjustable") -> settings-overlap (Fred
 *  2026-12-29, "un seul accent lift pour tout"): the board's ONE ACCENT LIFT -- how far every accent stands above its plain
 *  bricks (brickSettings.accentLiftIn, inches, + raises, - sinks): the frame's accent pieces (raised or recessed, all by the same signed lift,
 *  core/bricks/band-motif.js liftAccents), a raised panel's units, the Wall's / a band's / the strokes' accent bricks. A
 *  board-wide value, so its row is General's (Feature · Bricks, under the Height). In the laid key: a change re-lays the frame
 *  and re-masks. Typing is never clamped (the stepper's buttons stop at ACCENT_LEVEL_RANGE). */
export function setAccentLift(liftIn, commit = 'generate') {
  const v = Number(liftIn);
  if (liftIn === '' || liftIn == null || !Number.isFinite(v)) return;
  P.brickSettings.accentLiftIn = v;
  syncAccentLiftRow();
  commitBrickSetting(commit);
}
let _shownSunk = null; // the raised / sunk drawing the accent icons were last drawn with (syncAccentLiftRow redraws them on a sign change)
/** The Accent lift row: ALWAYS shown on the Brick tab's General (accent-lift-only, Fred 2027-01-01: "remove the toggle then
 *  only keep the accent lift slider" -- with no Raised / Flush / Recessed pick left, nothing else would ever bring it up; it
 *  hid while the board laid no accent before). The box shows the board's own value, else the step its relief rule lays today
 *  (accentLiftOf), so an untouched row reads where the accents stand and writes nothing. */
export function syncAccentLiftRow() {
  if (typeof document === 'undefined') return;
  // the accent icons follow the lift's sign (raised <-> sunk) whether or not this page has the row (an editor panel without it)
  const sunk = _accentSunk();
  if (_shownSunk !== null && sunk !== _shownSunk) { _shownSunk = sunk; renderAccentList(document.getElementById('brickAccentList')); renderElementAccentRows(); }
  _shownSunk = sunk;
  const row = document.getElementById('brickAccentLiftRow');
  if (!row) return;
  row.style.display = '';
  const box = document.getElementById('brickAccentLift'), slider = document.getElementById('brickAccentLiftSlider');
  const shown = String(+accentLiftOf(P.brickSettings).liftIn.toFixed(6)); // the board's own value, else the rule's step (0.2 x Height)
  if (box) {
    box.min = String(ACCENT_LEVEL_RANGE.min); box.max = String(ACCENT_LEVEL_RANGE.max); box.step = String(ACCENT_LEVEL_RANGE.step);
    if (document.activeElement !== box) box.value = shown;
  }
  if (slider) {
    slider.min = String(ACCENT_LEVEL_RANGE.min); slider.max = String(ACCENT_LEVEL_RANGE.max);
    if (document.activeElement !== slider) slider.value = shown;
  }
}

/** Wall presets (Fred 2026-12-28): the active Wall accent preset's declared OPTIONS (brick-accents.js `options`, e.g. the
 *  Zigzag band's height) as chip lines in #brickAccentOptionsRow -- hidden for a preset with none. */
export function renderAccentOptions() {
  const row = document.getElementById('brickAccentOptionsRow');
  if (!row) return;
  row.innerHTML = '';
  const a = _accent();
  const preset = typeof a.preset === 'string' ? accentPresetById(a.preset) : null;
  const options = Object.entries((preset && preset.options) || {}).filter(([, p]) => p && Array.isArray(p.options));
  row.style.display = options.length ? '' : 'none';
  const current = accentOptionValues(a, preset);
  for (const [key, p] of options) row.appendChild(paramChipLine('brickAccentOption', key, p, current[key], (v) => setAccentOption(key, v)));
}
/** Pick a declared option of the active Wall accent preset (kept per preset in accent.params) -- a re-mask, like the level;
 *  a re-lay when the lay reads it (a panel preset's: _cutsKey). */
export function setAccentOption(key, value, commit = 'surface') {
  const a = _accent();
  const preset = typeof a.preset === 'string' ? accentPresetById(a.preset) : null;
  const decl = preset && preset.options && preset.options[key];
  if (!decl || !decl.options.includes(value)) return;
  const params = a.params || {};
  const before = _cutsKey(); // diamond-band: an option the lay reads (a panel preset's) re-lays the wall
  P.brickSettings.accent = { ...a, params: { ...params, [preset.id]: { ...(params[preset.id] || {}), [key]: value } } };
  _accentChanged(commit, before);
}
