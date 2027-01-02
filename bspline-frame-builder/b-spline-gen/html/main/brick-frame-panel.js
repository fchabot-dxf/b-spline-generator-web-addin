/**
 * main/brick-frame-panel.js -- the Brick panel's FRAME controls (split out of brick-panel.js, 2027-01-01, code unchanged): the
 * frame presets and their options, the corners (quoins), the ornaments, the bottom edge and sills, the band styles / rows, the
 * fan centre, the window surround and the frame offset.
 *
 * It imports brick-panel.js and brick-panel.js imports it. That works because neither reads the other while LOADING, only inside
 * functions: keep it so (a top-level const here must not use a brick-panel.js name, nor the reverse; tests/brick-frame-panel.test.js).
 * A setting still has one writer, commitBrickSetting.
 */
import { P } from '../core/state.js';
import {
  wallPatternIconSvg, isRockFrame, brickSizeOf, groutWidthOf, jointDepthOf, writeBoardLook, BOARD_LOOKS, windowSurroundOf, SURROUND_NONE,
  SURROUND_FOLLOW, SURROUND_CORNER_LIST, frameBandsOf, frameCornerIconSvg, framePresetIconSvg, FRAME_FAN_CENTRES, frameFanCentreOf,
  fanCentreIconSvg, frameOptionFitFor, frameBandRowsShown, frameBottomEdgeOf, frameArchOf, frameSillsOf, frameSillSizeOf, frameSillRangeFor,
  SILL_SIZE_DEFAULT, quoinIconSvg, frameQuoinRisksFor, frameQuoinRiskCtx, frameQuoinOf, frameLaidStackDepthFor, frameQuoinBoardFor,
  frameCornerStonesFor, frameQuoinStoneInFor, presetHasOrnament, motifHasOrnament, frameOrnamentStyleOf, frameOrnamentNotesFor,
  frameOrnamentRolesFor,
} from '../editor/editor-brick-tool.js';
import { ORNAMENT_PROFILES, ORNAMENT_RELIEFS, ORNAMENT_AXIS_LABELS, ORNAMENT_MOTIFS, isFillMotif, ornamentIconSvg } from '../core/bricks/ornaments.js';
import {
  ORNAMENT_FAMILIES, ORNAMENT_ROLES, ORNAMENT_FILL_PARAMS, ORNAMENT_NONE, ORNAMENT_FROM_PRESET, ornamentFamilyMotifs, ornamentPickOf,
} from '../core/bricks/ornament-families.js';
import {
  QUOIN_TYPES, QUOIN_PARAMS, QUOIN_PARAM_GROUPS, QUOIN_CUSTOM, QUOIN_GENERATED, QUOIN_LEGACY_WRAP, quoinParamsOf, quoinPickId, quoinRowShown,
  generateGoodQuoin,
} from '../core/bricks/quoin-types.js';
import { getFrameRecord } from '../core/frame-record.js';
import {
  FRAME_PRESETS, QUOIN_VARIANT_OF, BRICK_PATTERNS, FRAME_PICKER, framePickOf, framePickPreset, TOP_PROFILES, BAND_MOTIFS, patternDefaultsOf,
} from '../core/bricks/library.js';
import { paletteOf } from '../core/bricks/palette.js';
import { framePresetsForTemplate, FITS_FRAME_LABEL } from '../core/bricks/frame-families.js';
import { paintBrickRowIcons, syncBrickSectionVisibility } from './brick-tab-sections.js';
import { FRAME_LABELS, UI_LABELS } from '../core/frame-labels.js';
import { mountIconSelect, refreshIconSelect, mountIconGrid, isIconGrid } from './icon-select.js';
import { attachNumberSteppers } from './stepper-steps.js';
import { uiIconSvg } from '../core/icons.js';
import { BRICK_SETTING_ATTR } from './easy-mode.js';
import {
  syncSetPicker, _typeFollowsPick, syncRusticRows, commitBrickSetting, bandsReducedText, _bandsReduced, requestLay, WALL_PATTERN_LIST,
  syncQuickSettings, LEGACY_FRAME_OFFSET, resolveFrameGeom,
} from './brick-panel.js';
import {
  _accent, _accentClickArmed, ridgeAngleRow, _accentClickTarget, renderAccentRowFor, _disarmAccentClick, syncAccentLiftRow,
} from './brick-accent-panel.js';

/** Brick frame redo (Fred 2026-12-26, "Build it"): the picker is library.js FRAME_PICKER -- None + the looks, one chip each
 *  (`brickFramePreset_<entry id>`), the entry LOOKED UP from the one saved key (frameBandPreset, framePickOf). A board on an
 *  id no option names (a preset from before the redo) gets one more chip, "Older preset: <name>" with its own tile
 *  (`brickFramePreset_<its id>`), shown only while it is the board's -- it lays exactly as before; every other old id is
 *  hidden. The frame's family SUGGESTS (an entry fits when any of its options does), never hides. A pick of an entry lands
 *  on its option nearest the current one (framePickPreset: a shared axis such as Bands carries over). */
const FRAME_OLDER_LABEL = 'Older preset';
/** The chip name of the board's preset: its entry ("Plain"), "<entry> · custom" once its bands are edited (Edit bands:
 *  a band's own style or courses -- derived, never saved), an older preset's "Older preset: <its name>". */
export function framePresetChipName(settings = P.brickSettings) {
  const id = settings && settings.frameBandPreset;
  const { entry, legacy } = framePickOf(id);
  if (!entry) return legacy ? `${FRAME_OLDER_LABEL}: ${FRAME_PRESET_LABELS[id] || id}` : '';
  const edited = (settings.frameBandPatterns || []).some(Boolean) || (settings.frameBandRows || []).some((v) => Number(v) > 0);
  return edited && !isRockFrame(settings) ? `${entry.label} · custom` : entry.label;
}
export function renderFramePresetList(container) {
  if (!container) return;
  container.innerHTML = '';
  const tplId = P.frame && P.frame.templateId;
  const active = P.brickSettings.frameBandPreset;
  const { entry: activeEntry, option: activeOption, legacy } = framePickOf(active);
  // Fred 2026-10-14 ("suggest, don't hide"): an entry fits the frame's family when any of its options does
  const fitsOf = new Map(framePresetsForTemplate(tplId, FRAME_PRESET_LIST).map((p) => [p.id, p.fits]));
  const chip = (id, label, presetForIcon, fits, isActive, onPick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (fits ? ' fits-frame' : '') + (isActive ? ' active' : '');
    btn.id = `brickFramePreset_${id}`;
    btn.dataset.name = label;
    const title = fits ? `${label} · ${FITS_FRAME_LABEL}` : label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = framePresetIconSvg(presetForIcon, 30) || label;
    btn.addEventListener('click', onPick);
    container.appendChild(btn);
  };
  const heading = (text, id) => {
    const h = document.createElement('div');
    h.id = id;
    h.className = 'brick-preset-group';
    h.textContent = text;
    h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;';
    container.appendChild(h);
  };
  const entryFits = (entry) => entry.id !== 'none' && entry.options.some((o) => fitsOf.get(o.preset) === true); // null = no family: nothing suggested
  // Fred 2026-10-14 ("suggest, don't hide"): the frame family's entries first under "Fits this frame", the rest under "Other
  // presets" -- every entry listed; None (the off switch, no suggestion) leads
  const fitting = FRAME_PICKER.filter(entryFits);
  const ordered = [...FRAME_PICKER.filter((e) => e.id === 'none'), ...fitting, ...FRAME_PICKER.filter((e) => e.id !== 'none' && !fitting.includes(e))];
  ordered.forEach((entry, i) => {
    const isActive = entry === activeEntry;
    // the tile: the board's own option on its entry, else the option a pick lands on
    const presetForIcon = isActive ? active : framePickPreset(entry.id, activeOption || {});
    const fits = entryFits(entry);
    if (fitting.length && fits && fitting[0] === entry) heading(FITS_FRAME_LABEL[0].toUpperCase() + FITS_FRAME_LABEL.slice(1), 'brickFramePresetGroup_fits');
    if (fitting.length && !fits && entry.id !== 'none' && i > 0 && entryFits(ordered[i - 1])) heading('Other presets', 'brickFramePresetGroup_other');
    chip(entry.id, entry.label, presetForIcon, fits, isActive, () => {
      const id = framePickPreset(entry.id, (framePickOf(P.brickSettings.frameBandPreset).option) || {});
      if (id !== 'none') requestLay('frame'); // F35 item 63: a pick LAYS the frame
      setFrameBandPreset(id);
    });
  });
  if (legacy) chip(active, `${FRAME_OLDER_LABEL}: ${FRAME_PRESET_LABELS[active] || active}`, active, false, true, () => { requestLay('frame'); setFrameBandPreset(active); });
  // Fred: one chip + its name, tap opens the grid (main/icon-select.js -- the one picker system); closed until tapped
  mountIconGrid(container, { label: `${FRAME_LABELS.brick} preset`, nameOf: () => framePresetChipName(),
    ids: { wrap: 'brickFramePresetTriggerWrap', chip: 'brickFramePresetTrigger', name: 'brickFramePresetTriggerName' } });
  renderFrameOptions(document.getElementById('brickFrameOptionsList'));
}

/** The board's frame geometry for a detection read (the options' fit), or null before the editor exists. */
function _frameGeomNow() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  try { return editor ? { editor, geom: resolveFrameGeom(editor) } : null; } catch (_) { return null; }
}
/** Detection only (Fred: a preset's band count lays or the card says why; the arch lays or says why): what option preset
 *  `id` lays on THIS board -- null when there is no frame to read. Nothing is clamped or disabled for real: a pick of an
 *  option that does not fit still lays what fits (the Frame note says the same after the lay). */
function _optionFit(id) {
  const now = _frameGeomNow();
  if (!now || !now.geom) return null;
  try { return frameOptionFitFor(now.editor, P.brickSettings, now.geom, id); } catch (_) { return null; }
}
export const FRAME_ARCH_UNFIT_NOTE = 'The arch does not fit inside this frame at this brick size (smaller bricks or a larger board).';
export const FRAME_ARCH_NO_JAMBS_NOTE = 'Arch head needs straight vertical sides (jambs) for its springers to stand on: this frame has none.';
/** The reason an option will not lay as declared here, or '' (it lays). */
export function frameOptionReason(fit) {
  if (!fit) return '';
  if (fit.archFit === 'archTooNarrow') return FRAME_ARCH_UNFIT_NOTE;
  if (fit.archFit === 'archNoJambs') return FRAME_ARCH_NO_JAMBS_NOTE;
  if (fit.kept < fit.requested) return `Lays ${fit.kept} of ${fit.requested} bands here: the board is too narrow for all of them at this brick size.`;
  return '';
}
/** The active entry's OPTIONS, one segmented row per declared axis (library.js FRAME_PICKER axes; the app's .relief-toggle,
 *  as the Set and Grout rows), each button `brickFrameOption_<axis>_<value>`. A button whose option would not lay as
 *  declared on this board is marked (class unfit, its reason as the tooltip and in the note under the rows) -- detection
 *  only, it stays pickable. Re-rendered on a preset pick, a new frame and a frame lay (the fit follows the board). */
export function renderFrameOptions(container) {
  if (!container) return;
  container.innerHTML = '';
  const { entry, option } = framePickOf(P.brickSettings.frameBandPreset);
  const row = document.getElementById('brickFrameOptionsRow');
  const reasons = new Set();
  // bricks-ui-cleanup item 5: the last frame lay's band-fit note, said here only (BRICK_LAY_WARNINGS 'bandsReduced'); it
  // stands in for the detection's "Lays N of M bands" of the picked option (one sentence, not two). Only while it is this
  // stack's (a pick re-renders before its lay: the previous stack's note would be stale)
  const laidFit = _bandsReduced && _bandsReduced.requested === frameBandsOf(P.brickSettings).length ? bandsReducedText(_bandsReduced) : '';
  const bandsShort = (fit) => !!(fit && !fit.archFit && fit.kept < fit.requested);
  if (laidFit) reasons.add(laidFit);
  // a tile with no axes (None, a look, Arch) has no rows, but still says why it will not lay as declared (the arch)
  if (entry && !entry.axes.length) { const fit = _optionFit(P.brickSettings.frameBandPreset), r = frameOptionReason(fit); if (r && !(laidFit && bandsShort(fit))) reasons.add(r); }
  const ornaments = presetHasOrnament(P.brickSettings.frameBandPreset);
  // an older preset (a saved board's id no picker entry names: no rows) still shows the note when its lay was reduced
  const show = !!((entry && (entry.axes.length || ornaments)) || reasons.size);
  if (row) row.style.display = show ? '' : 'none';
  if (!show) return;
  for (const axis of (entry ? entry.axes : [])) {
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = axis.label;
    label.style.cssText = 'font-weight:600; opacity:0.75; margin-bottom:4px;';
    const group = document.createElement('div');
    group.className = 'relief-toggle';
    group.id = `brickFrameOptionGroup_${axis.key}`;
    group.style.marginBottom = '8px';
    axis.values.forEach((value, k) => {
      const id = framePickPreset(entry.id, { ...option, [axis.key]: value });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relief-toggle-btn' + (option[axis.key] === value ? ' active' : '');
      btn.id = `brickFrameOption_${axis.key}_${value}`;
      btn.textContent = axis.labels[k];
      btn.style.minHeight = '28px';
      // audit N10: a button carries its name as the tooltip -- the frame this option lays (+ why it will not lay as declared)
      const name = FRAME_PRESET_LABELS[id] || axis.labels[k];
      btn.title = name;
      const fit = _optionFit(id), reason = frameOptionReason(fit);
      if (reason) { btn.classList.add('unfit'); btn.style.opacity = '0.55'; btn.title = `${name}: ${reason}`; btn.dataset.unfit = reason; if ((option[axis.key] === value || axis.values.length === 1) && !(laidFit && bandsShort(fit))) reasons.add(reason); }
      btn.addEventListener('click', () => {
        if (id !== 'none') requestLay('frame');
        setFrameBandPreset(id);
      });
      group.appendChild(btn);
    });
    container.append(label, group);
  }
  if (ornaments) renderFrameOrnamentRows(container, reasons);
  const note = document.createElement('div');
  note.id = 'brickFrameOptionsNote';
  note.style.cssText = 'font-size:11px; background:#fff4e5; border-radius:4px; padding:6px 8px; margin-bottom:8px;';
  note.textContent = [...reasons].join(' ');
  note.style.display = reasons.size ? '' : 'none';
  container.appendChild(note);
  paintBrickRowIcons(document);
}

/** Ornamental tiles (Fred 2026-12-28, core/bricks/ornaments.js): an ornament frame's two STYLE rows under its options --
 *  Profile (Rounded / Beveled) and Relief (Raised / Incised), each brickSettings.frameOrnamentProfile / frameOrnamentRelief
 *  (absent = the preset band's own, else each motif's own: a saved board never moves). The active button is the override,
 *  else the preset's declared style. The laid ornaments' min-size notes (DETECTION ONLY) join the options note (`reasons`). */
export const FRAME_ORNAMENT_ROWS = Object.freeze([
  Object.freeze({ key: 'profile', setting: 'frameOrnamentProfile', label: 'Ornament profile', values: ORNAMENT_PROFILES }),
  Object.freeze({ key: 'relief', setting: 'frameOrnamentRelief', label: 'Ornament relief', values: ORNAMENT_RELIEFS }),
]);
/** The style an ornament row shows active: the override, else the style most of the preset's ornament bands declare (a band
 *  declaring none: the motifs' default, Rounded / Raised). */
function frameOrnamentShown(key) {
  const own = frameOrnamentStyleOf(P.brickSettings)[key];
  if (own) return own;
  const field = key === 'profile' ? 'ornamentProfile' : 'ornamentRelief', fallback = key === 'profile' ? 'rounded' : 'raised';
  const votes = {};
  for (const b of FRAME_PRESETS[P.brickSettings.frameBandPreset] || []) if (motifHasOrnament(b.motif)) votes[b[field] || fallback] = (votes[b[field] || fallback] || 0) + 1;
  return Object.keys(votes).sort((a, c) => votes[c] - votes[a])[0] || fallback;
}
/** One ornament style picked: the frame lays again (one undo step, as every Frame card pick). */
export function setFrameOrnamentStyle(key, value, commit = 'generate') {
  const row = FRAME_ORNAMENT_ROWS.find((r) => r.key === key);
  if (!row || !row.values.includes(value)) return;
  P.brickSettings[row.setting] = value;
  requestLay('frame');
  renderFrameOptions(document.getElementById('brickFrameOptionsList'));
  commitBrickSetting(commit);
}
function renderFrameOrnamentRows(container, reasons) {
  for (const row of FRAME_ORNAMENT_ROWS) {
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = row.label;
    label.style.cssText = 'font-weight:600; opacity:0.75; margin-bottom:4px;';
    const group = document.createElement('div');
    group.className = 'relief-toggle';
    group.id = `brickFrameOrnament_${row.key}`;
    group.style.marginBottom = '8px';
    const shown = frameOrnamentShown(row.key);
    for (const v of row.values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relief-toggle-btn' + (shown === v ? ' active' : '');
      btn.id = `brickFrameOrnament_${row.key}_${v}`;
      btn.textContent = ORNAMENT_AXIS_LABELS[row.key][v];
      btn.title = `${row.label}: ${ORNAMENT_AXIS_LABELS[row.key][v]}`;
      btn.style.minHeight = '28px';
      btn.addEventListener('click', () => setFrameOrnamentStyle(row.key, v));
      group.appendChild(btn);
    }
    container.append(label, group);
  }
  const now = _frameGeomNow();
  for (const n of frameOrnamentNotesFor(now && now.editor)) reasons.add(n);
}

/** The quoin system (Fred 2026-12-28, core/bricks/quoin-types.js; quoin-mock-evidence/quoin_corners_ui.png): the Frame card's
 *  CORNERS picker -- what stands at each corner of any brick frame (the frames lay bands only). One saved key,
 *  brickSettings.frameQuoin (editor-brick-tool.js frameQuoinOf). Tiles (main/icon-select.js mountIconGrid, the one picker
 *  system): None, the named types (QUOIN_TYPES, each icon laid by the engine), Custom (the parameter rows, generated from
 *  QUOIN_PARAMS) and Generate (a seeded draw that STORES its parameters: a saved board never draws again; it draws again until
 *  quoinRisks has no note -- Generate hands out good results). A named type shows its `named` rows (Corner size, Stones at curve ends); Custom and a generated
 *  pick show every row that does something for the bundle. Combinations that may break the rules are said in the note under
 *  the rows (DETECTION ONLY, frameQuoinRisksFor): Custom still reaches every one. The row is HIDDEN, not greyed, when the frame
 *  has no corner that takes a stone (editor-brick-tool.js frameQuoinSlotsFor via frameQuoinBoardFor: the engine's own corner count). */
// (a `hidden` type is no tile: ornament-families' Rosette -- its motif is the Ornaments' Blocks pick; a saved pick still lays)
export const QUOIN_TILES = Object.freeze([...Object.keys(QUOIN_TYPES).filter((id) => !QUOIN_TYPES[id].hidden), QUOIN_CUSTOM, 'generate']);
const QUOIN_TILE_LABEL = Object.freeze({ [QUOIN_CUSTOM]: 'Custom', generate: 'Generate' });
const quoinTileLabel = (id) => (QUOIN_TYPES[id] ? QUOIN_TYPES[id].label : QUOIN_TILE_LABEL[id]);
/** The Corners chip's name: the type's label, "Custom", "Generated" (with its seed). */
export function quoinChipName(settings = P.brickSettings) {
  const pick = settings && settings.frameQuoin, id = quoinPickId(pick);
  if (id === QUOIN_GENERATED) return `Generated #${pick.seed}`;
  return quoinTileLabel(id) || 'None';
}
/** The Corners pick, set: requests the frame lay and commits (one undo step, as every Frame card pick). */
export function setFrameQuoin(pick, commit = 'generate') {
  // accent-lift-only (Fred 2027-01-01): a pick stores no relief -- every stone is an accent (quoin-types.js QUOIN_RELIEF, which
  // quoinParamsOf adds to each bundle it resolves; a Custom / Generate pick spreads one)
  const { relief: _accent, ...stored } = pick && typeof pick === 'object' ? pick : {};
  P.brickSettings.frameQuoin = pick == null || pick === 'none' ? null : typeof pick === 'object' ? stored : pick;
  requestLay('frame');
  syncFrameQuoinRow();
  syncFrameOrnamentsRow(); // (the Blocks line: a Corners pick lays corner stones)
  commitBrickSetting(commit);
}
/** The Generate button / tile: a new seeded draw, kept only once quoinRisks has no note on this frame (or the cleanest of
 *  the draws tried), stored whole -- every parameter, its seed -- so the board never draws again. */
export function generateFrameQuoin(seed = Math.floor(Math.random() * 1e9), commit = 'generate') {
  // corners-form-audit: judged as this frame's corners lay it (an arch's springer slot: the look on the stone it lays)
  const board = frameQuoinBoardNow(), springerOnly = board && board.slots.length && !board.slots.includes('frame_corner');
  const q = generateGoodQuoin(seed, { ...frameQuoinRiskCtx(P.brickSettings), ...(springerOnly ? { slot: board.slots[0], stoneIn: board.stoneIn || 0 } : {}) });
  setFrameQuoin({ ...quoinParamsOf(q), type: QUOIN_GENERATED, seed: q.seed }, commit);
}
/** One parameter edited: a named type keeps its id with its own value ({ type, size }); Custom or a generated pick becomes
 *  Custom with every parameter stored. */
export function setFrameQuoinParam(key, value, commit = 'generate') {
  const pick = P.brickSettings.frameQuoin, id = quoinPickId(pick), cur = quoinParamsOf(pick);
  if (!cur || !QUOIN_PARAMS[key]) return;
  if (QUOIN_TYPES[id]) { setFrameQuoin({ ...(typeof pick === 'object' ? pick : {}), type: id, [key]: value }, commit); return; }
  setFrameQuoin({ ...cur, type: QUOIN_CUSTOM, [key]: value }, commit);
}
function renderFrameQuoinList(container) {
  if (!container) return;
  container.innerHTML = '';
  const active = quoinPickId(P.brickSettings.frameQuoin);
  for (const id of QUOIN_TILES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = id === active || (id === 'generate' && active === QUOIN_GENERATED);
    btn.className = 'cad-btn brick-accent-icon' + (isActive ? ' active' : '');
    btn.id = `brickFrameQuoin_${id}`;
    const label = quoinTileLabel(id), term = QUOIN_TYPES[id] ? QUOIN_TYPES[id].term : id === 'generate' ? 'a new seeded quoin each tap' : 'set every parameter';
    btn.dataset.name = label;
    btn.title = `${label} · ${term}`;
    btn.setAttribute('aria-label', label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0; color:#333;';
    btn.innerHTML = QUOIN_TYPES[id] ? (quoinIconSvg(id, 30) || label) : (uiIconSvg(id === 'generate' ? 'quoin-generate' : 'quoin-custom') || label);
    btn.addEventListener('click', () => {
      if (id === 'generate') { generateFrameQuoin(); return; }
      if (id === QUOIN_CUSTOM) { setFrameQuoin({ ...(quoinParamsOf(P.brickSettings.frameQuoin) || quoinParamsOf('plain')), type: QUOIN_CUSTOM }); return; }
      setFrameQuoin(id === 'none' ? null : id);
    });
    container.appendChild(btn);
  }
  mountIconGrid(container, { label: 'Corners', nameOf: () => quoinChipName(),
    ids: { wrap: 'brickFrameQuoinTriggerWrap', chip: 'brickFrameQuoinTrigger', name: 'brickFrameQuoinTriggerName' } });
}
/** The rows under the Corners chip (QUOIN_PARAMS: number -> a stepper, enum -> a segmented row or an icon grid, under their
 *  QUOIN_PARAM_GROUPS heading), the risk note and the Generate button. corners-form-audit (Fred 2026-12-31, "the quoin form is
 *  a mess, settings dont change anything"): a row shows only where it can act (quoin-types.js quoinRowShown: the bundle reads
 *  it, a corner slot of THIS frame reads it and the frame has something for it -- `board`, editor-brick-tool.js
 *  frameQuoinBoardFor; null = not read, every row as before); a stepper and a two-choice segmented row (QUOIN_ROW_INLINE_MAX)
 *  sit on ONE line, label left (as Joint depth); a longer one keeps its label above (three choices inline clipped their
 *  words in the 270 px desktop column: "Alternat", "Recesse" -- .evidence/corners-form-audit). `board` = { slots, curveEnds,
 *  stoneIn, cornersLaid } (frameQuoinBoardNow), or null. */
const QUOIN_ROW_INLINE_MAX = 2;
const QUOIN_ROW_GAP = 'margin-bottom:6px;';
function quoinRowLine(label, control) {
  const line = document.createElement('div');
  line.className = 'cad-slider-row quoin-param-row';
  line.style.cssText = `justify-content:space-between; gap:8px; ${QUOIN_ROW_GAP}`;
  label.style.margin = '0';
  label.style.flex = '0 1 auto';
  line.append(label, control);
  return line;
}
function renderFrameQuoinParams(container, board = null) {
  if (!container) return;
  container.innerHTML = '';
  const pick = P.brickSettings.frameQuoin, id = quoinPickId(pick), q = quoinParamsOf(pick);
  // a named type: its `named` rows (Corner size, Stones at curve ends); Custom / generated: every Custom row; then the one
  // filter (quoinRowShown): the rows that can act for this bundle on this frame
  const keys = !q ? [] : Object.keys(QUOIN_PARAMS).filter((k) => (QUOIN_TYPES[id] ? QUOIN_PARAMS[k].named : QUOIN_PARAMS[k].custom !== false) && quoinRowShown(k, q, board));
  let group = null;
  for (const key of keys) {
    const d = QUOIN_PARAMS[key];
    if (d.group && d.group !== group && QUOIN_PARAM_GROUPS[d.group]) {
      group = d.group;
      const head = document.createElement('div');
      head.className = 'quoin-param-group';
      head.id = `brickFrameQuoinGroup_${group}`;
      head.textContent = QUOIN_PARAM_GROUPS[group].label;
      head.style.cssText = 'font-size:10px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase; opacity:0.55; margin:8px 0 4px; border-bottom:1px solid rgba(0,0,0,0.1); padding-bottom:2px;';
      container.appendChild(head);
    }
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = d.label;
    label.style.cssText = 'font-size:11px; opacity:0.8; margin-bottom:3px;';
    if (d.title) label.title = d.title;
    if (d.kind === 'enum' && d.icon) {
      // an icon grid (main/icon-select.js mountIconGrid): the ornament motifs, each icon from its own field -- its chip on the
      // label's line
      const grid = document.createElement('div');
      grid.id = `brickFrameQuoinParam_${key}`;
      grid.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px;';
      const shown = Object.hasOwn(d, 'valueOf') ? d.valueOf(q) : q[key]; // (declared: every object inherits a valueOf)
      let group = null;
      d.values.forEach((v, k) => {
        // `groupOf` (declared, stone-fills 2026-12-31): a heading where the group changes (the motifs, then the Fills) --
        // mountIconGrid spans a non-option child across the row
        const g = d.groupOf ? d.groupOf(v) : null;
        if (g && g !== group) {
          const h = document.createElement('div');
          h.className = 'brick-preset-group';
          h.id = `brickFrameQuoinParam_${key}Group_${g.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
          h.textContent = g;
          h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;';
          grid.appendChild(h);
        }
        group = g;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cad-btn brick-accent-icon' + (shown === v ? ' active' : '');
        b.id = `brickFrameQuoinParam_${key}_${v}`;
        b.dataset.name = d.labels[k];
        b.title = `${d.label}: ${d.labels[k]}`;
        b.setAttribute('aria-label', d.labels[k]);
        b.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
        b.innerHTML = d.icon(v, 30) || d.labels[k];
        b.addEventListener('click', () => setFrameQuoinParam(key, v));
        grid.appendChild(b);
      });
      const holder = document.createElement('div');
      holder.style.cssText = 'flex:1 1 auto; min-width:0; display:flex; justify-content:flex-end;';
      holder.appendChild(grid);
      container.appendChild(quoinRowLine(label, holder));
      mountIconGrid(grid, { label: d.label, ids: { wrap: `brickFrameQuoinParam_${key}TriggerWrap`, chip: `brickFrameQuoinParam_${key}Trigger`, name: `brickFrameQuoinParam_${key}TriggerName` } });
    } else if (d.kind === 'enum' && d.grid) {
      // bricks-ui-cleanup item 9 (2027-01-01): a long choice declared `grid` (Face: nine words) is the tile picker
      // (main/icon-select.js mountIconSelect, PICKER_TILE) -- as one segmented row its words overlapped at 390 px. Its chip on
      // the label's line; each tile keeps the button id the row had (brickFrameQuoinParam_<key>_<value>)
      const select = document.createElement('select');
      select.id = `brickFrameQuoinParam_${key}`;
      select.setAttribute('aria-label', d.label);
      const shown = Object.hasOwn(d, 'valueOf') ? d.valueOf(q) : q[key]; // (declared: every object inherits a valueOf)
      for (const v of (d.valuesOf ? d.valuesOf(q) : d.values)) {
        const o = document.createElement('option');
        o.value = v; o.textContent = d.labels[d.values.indexOf(v)]; o.selected = shown === v;
        select.appendChild(o);
      }
      select.addEventListener('change', () => setFrameQuoinParam(key, select.value));
      const holder = document.createElement('div');
      holder.style.cssText = 'flex:1 1 auto; min-width:0; display:flex; justify-content:flex-end;';
      holder.appendChild(select);
      container.appendChild(quoinRowLine(label, holder));
      mountIconSelect(select, { iconFor: () => null, label: d.label, optionId: (v) => `brickFrameQuoinParam_${key}_${v}` });
    } else if (d.kind === 'enum') {
      const seg = document.createElement('div');
      seg.className = 'relief-toggle';
      seg.id = `brickFrameQuoinParam_${key}`;
      const shown = Object.hasOwn(d, 'valueOf') ? d.valueOf(q) : q[key]; // (declared: every object inherits a valueOf)
      // `valuesOf` (declared): the values this bundle offers (Fleur cross: Beveled only)
      const values = d.valuesOf ? d.valuesOf(q) : d.values;
      values.forEach((v) => {
        const k = d.values.indexOf(v);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'relief-toggle-btn' + (shown === v ? ' active' : '');
        b.id = `brickFrameQuoinParam_${key}_${v}`;
        b.textContent = d.labels[k];
        b.title = `${d.label}: ${d.labels[k]}`;
        b.style.cssText = 'min-height:28px; padding:2px 4px; white-space:nowrap;';
        b.addEventListener('click', () => setFrameQuoinParam(key, v));
        seg.appendChild(b);
      });
      if (values.length <= QUOIN_ROW_INLINE_MAX) {
        seg.style.cssText = 'flex:0 1 auto; min-width:0; width:62%;';
        container.appendChild(quoinRowLine(label, seg));
      } else {
        seg.style.cssText = `flex-wrap:wrap; ${QUOIN_ROW_GAP}`;
        container.append(label, seg);
      }
    } else if (d.control === 'slider') {
      // quoin-layout (Fred 2026-12-30, "add it as a slider"): the cad-slider pair (range + value box, as the Accent lift's and
      // the Ridge angle's), over the type's own range when it declares one (QUOIN_TYPES[id].ranges), else the parameter's. A
      // saved value outside it (an older Long & short at 2) is shown as it is -- the box reads it, the slider sits at its end
      // stop -- and changes only when the user moves one of them (never clamped on load: AGENTS.md rule 3)
      const R = (QUOIN_TYPES[id] && QUOIN_TYPES[id].ranges && QUOIN_TYPES[id].ranges[key]) || d;
      const { pair } = sliderPairRow({ label, id: `brickFrameQuoinParam_${key}`, range: R, value: q[key], title: d.title,
        placeholder: key === 'size' && !(q.size > 0) ? '1.1 in' : d.placeholder, emptyIsNull: !!d.placeholder, sliderRest: d.placeholder,
        onSet: (v) => setFrameQuoinParam(key, v) });
      pair.style.cssText = QUOIN_ROW_GAP; // (corners-form-audit's row spacing)
      container.append(label, pair);
    } else {
      // a stepper on the label's line (as Joint depth: the compact cad-stepper; attachNumberSteppers adds its - / +)
      const box = document.createElement('div');
      box.className = 'cad-stepper cad-stepper-wide';
      const input = document.createElement('input');
      input.type = 'number';
      input.id = `brickFrameQuoinParam_${key}`;
      Object.assign(input, { min: String(d.min), max: String(d.max), step: String(d.step) });
      input.style.minHeight = '28px';
      input.value = q[key] > 0 || (d.kind === 'int' && q[key] === 0) ? String(q[key]) : '';
      if (key === 'size' && !(q.size > 0)) input.placeholder = 'older: 1.1 in';
      if (d.title) input.title = d.title;
      input.setAttribute('aria-label', d.label);
      label.htmlFor = input.id;
      input.addEventListener('change', () => {
        const v = Number(input.value);
        if (Number.isFinite(v) && (v > 0 || (d.kind === 'int' && v === 0))) setFrameQuoinParam(key, d.kind === 'int' ? Math.round(v) : v);
      });
      box.appendChild(input);
      container.appendChild(quoinRowLine(label, box));
    }
  }
  // the corner notes read the stack this board LAYS (a narrow board's fit rule may drop bands, and the stone shrinks with it)
  let laidStackIn = null;
  if (q) { const now = _frameGeomNow(); try { laidStackIn = now && now.geom ? frameLaidStackDepthFor(now.editor, P.brickSettings, now.geom) : null; } catch (_) { laidStackIn = null; } }
  const risks = q ? frameQuoinRisksFor(P.brickSettings, laidStackIn, board) : [];
  const note = document.createElement('div');
  note.id = 'brickFrameQuoinNote';
  note.style.cssText = 'font-size:11px; background:#fff4e5; border-radius:4px; padding:6px 8px; margin:4px 0 8px;';
  note.textContent = risks.join(' ');
  note.style.display = risks.length ? '' : 'none';
  container.appendChild(note);
  const gen = document.createElement('button');
  gen.type = 'button';
  gen.id = 'brickFrameQuoinGenerate';
  gen.className = 'cad-btn';
  gen.textContent = 'Generate new quoin';
  gen.title = 'A new seeded quoin (its parameters are kept with the board)';
  gen.style.cssText = 'width:100%; min-height:32px; margin-bottom:12px;';
  gen.addEventListener('click', () => generateFrameQuoin());
  container.appendChild(gen);
  attachNumberSteppers(document, container);
}
/** What this frame's corners are, for the Corners card (DETECTION ONLY, never a guard): the QUOIN_SLOTS its corners stand and
 *  whether it has a curve end (frameQuoinBoardFor), the stone an arch's springer slot lays (frameQuoinStoneInFor: read off the drawn pieces), the corner
 *  stones the bands lay for the pick (frameCornerStonesFor). null with no frame geometry to read. */
function frameQuoinBoardNow() {
  const now = _frameGeomNow();
  if (!now || !now.geom) return null;
  try {
    const board = frameQuoinBoardFor(now.editor, P.brickSettings, now.geom);
    if (board === null) return null;
    const { slots } = board, q = frameQuoinOf(P.brickSettings);
    const cornersLaid = q && slots.includes('frame_corner') && !slots.includes('springer') ? frameCornerStonesFor(now.editor, P.brickSettings, now.geom, q) : null;
    return { ...board, stoneIn: slots.includes('springer') ? frameQuoinStoneInFor(now.editor) : 0, ...(Number.isFinite(cornersLaid) ? { cornersLaid } : {}) };
  } catch (_) { return null; }
}
/** ONE slider row builder (quoin-layout's Corners sliders, ornament-families' Fill rows): a cad-slider + its value box over
 *  `range` ({ min, max, step }), `label` pointed at the box. `value` shown as it is (never clamped); null / absent = an empty
 *  box showing `placeholder`, the slider resting at `sliderRest` (a number) else the range's min. A range from 0 shows a 0.
 *  `onSet(v)` on a moved slider / a typed value; an emptied box calls `onSet(null)` when `emptyIsNull`. Touch: 28 px. */
function sliderPairRow({ label, id, range: R, value, title = '', placeholder = '', emptyIsNull = false, sliderRest = null, onSet }) {
  const range = { min: String(R.min), max: String(R.max), step: String(R.step) };
  const zeroOk = R.min === 0, has = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && (Number(v) > 0 || (zeroOk && Number(v) === 0));
  const shown = has(value) ? String(value) : '';
  const pair = document.createElement('div');
  pair.className = 'cad-slider-row'; pair.style.marginBottom = '8px';
  const slider = Object.assign(document.createElement('input'), { type: 'range', id: `${id}Slider`, className: 'cad-slider', ...range });
  slider.value = shown || String(sliderRest != null && Number.isFinite(Number(sliderRest)) ? sliderRest : R.min);
  slider.style.minHeight = '28px';
  slider.setAttribute('aria-label', label.textContent);
  const box = document.createElement('div');
  box.className = 'cad-stepper'; box.style.width = '75px';
  const number = Object.assign(document.createElement('input'), { type: 'number', id, ...range });
  number.value = shown;
  if (placeholder && !shown) number.placeholder = placeholder;
  number.style.minHeight = '28px';
  number.setAttribute('aria-label', label.textContent);
  if (title) { number.title = title; slider.title = title; }
  // one rule (Fred 2027-01-01, images/77.png: the Corner size "x" stuck out past the stepper's + at a wide sidebar): a
  // slider row's unit lives in its LABEL ('Corner size (x bands)', 'Fill scale (x)', 'Fill border (in)'), never in a span
  // beside the stepper -- the declared `suffix` stays the unit's data and the label must name it (slider-unit-in-label test)
  box.append(number);
  pair.append(slider, box);
  label.htmlFor = number.id;
  slider.addEventListener('input', () => { number.value = slider.value; });
  slider.addEventListener('change', () => onSet(Number(slider.value)));
  number.addEventListener('change', () => {
    // emptied: back to the parameter's own default (null: Fill border auto) when it declares one
    if (number.value === '' && emptyIsNull) { onSet(null); return; }
    const v = Number(number.value); if (Number.isFinite(v) && has(v)) { slider.value = number.value; onSet(v); }
  });
  return { pair, slider, number };
}

/** ornament-families (Fred 2026-12-31, the approved mockup .evidence/ornament-families/approved-mockup.png; core/bricks/
 *  ornament-families.js): the Frame card's ORNAMENTS -- one line per stone family (ORNAMENT_FAMILIES, in order), shown only
 *  when the frame lays a piece of that family (hidden, never greyed: detection). Each line: its name and what it covers with
 *  the laid count (ORNAMENT_ROLES' words, the roles present), ONE motif / fill picker (main/icon-select.js mountIconGrid:
 *  None -- Bands: From preset first -- then the Motifs and the Fills under their headings) and, for a fill, its Fill scale
 *  and Fill border (ORNAMENT_FILL_PARAMS). One saved key, brickSettings.frameOrnaments (editor-brick-tool.js frameOrnamentsOf). */
export function setFrameOrnament(key, pick, commit = 'generate') {
  const own = { ...(P.brickSettings.frameOrnaments && typeof P.brickSettings.frameOrnaments === 'object' ? P.brickSettings.frameOrnaments : {}) };
  if (pick == null) delete own[key]; else own[key] = pick;
  P.brickSettings.frameOrnaments = Object.keys(own).length ? own : null;
  requestLay('frame');
  syncFrameOrnamentsRow();
  commitBrickSetting(commit);
}
/** A picker tile's pick for family `key`: None (Bands: no motif at all; a stone family: no pick), From preset (no pick), or a
 *  motif / fill (its Fill scale and border kept from the line's pick). */
function pickFrameOrnamentMotif(key, motif) {
  const cur = (P.brickSettings.frameOrnaments || {})[key] || {};
  const fam = ORNAMENT_FAMILIES.find((f) => f.key === key);
  if (motif === ORNAMENT_FROM_PRESET || (motif === ORNAMENT_NONE && !fam.fromPreset)) { setFrameOrnament(key, null); return; }
  const { motif: _was, ...keep } = cur; // eslint-disable-line no-unused-vars
  setFrameOrnament(key, { ...keep, motif });
}
/** One Fill row moved: the line's pick keeps its motif, the value set (null: the default -- 1, the auto border). */
function setFrameOrnamentFill(key, param, v) {
  const cur = (P.brickSettings.frameOrnaments || {})[key];
  if (!cur || !cur.motif) return;
  const next = { ...cur };
  if (v == null) delete next[param]; else next[param] = v;
  setFrameOrnament(key, next);
}
/** The roles the frame lays, { role: n } -- off the drawn pieces (editor-brick-tool.js frameOrnamentRolesFor); with no frame
 *  piece drawn yet, the roles the settings would lay (counts unknown: 0): the preset's bands and arch, the Corners pick. */
export function frameOrnamentRolesNow(settings = P.brickSettings) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null; // (the drawn pieces: no frame geometry needed)
  let roles = null;
  try { roles = editor ? frameOrnamentRolesFor(editor) : null; } catch (_) { roles = null; }
  if (roles) return { roles, laid: true };
  const bands = frameBandsOf(settings).length > 0, arch = !!frameArchOf(settings);
  const guess = {};
  if (bands) guess.bandPiece = 0;
  if (arch) Object.assign(guess, { archCourse: 0, springer: 0, keystone: 0 });
  if ((bands || arch) && frameQuoinOf(settings)) guess.cornerStone = 0;
  return { roles: guess, laid: false };
}
/** A line's hint: the words of the roles present, in table order, and the laid count ("corner stones, springers (8)"). */
function frameOrnamentHint(key, roles, laid) {
  const words = [...new Set(Object.keys(ORNAMENT_ROLES).filter((r) => ORNAMENT_ROLES[r].family === key && Object.hasOwn(roles, r)).map((r) => UI_LABELS[ORNAMENT_ROLES[r].wordKey]))];
  const n = Object.entries(roles).filter(([r]) => ORNAMENT_ROLES[r].family === key).reduce((a, [, c]) => a + c, 0);
  return `${words.join(', ')}${laid ? ` (${n})` : ''}`;
}
/** A line's card, built once (its picker's tiles carry big icons: a pick re-syncs the card, never rebuilds the grid). */
function frameOrnamentCard(fam) {
  const key = fam.key;
  const card = document.createElement('div');
  card.id = `brickOrnFamily_${key}`;
  card.className = 'brick-ornament-line';
  card.style.cssText = 'border:1px solid #dde1e6; border-radius:6px; padding:8px; margin-bottom:8px; background:#f8f9fb;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex; justify-content:space-between; align-items:baseline; gap:4px 8px; flex-wrap:wrap; margin-bottom:4px;';
  const name = document.createElement('span');
  name.style.cssText = 'font-weight:600; font-size:13px;';
  name.textContent = UI_LABELS[fam.labelKey];
  const hint = document.createElement('span');
  hint.id = `brickOrnFamily_${key}Hint`;
  hint.style.cssText = 'font-size:11px; opacity:0.7; text-align:right;';
  head.append(name, hint);
  card.appendChild(head);
  // the picker's tiles: None (Bands: From preset, then None), the motifs, the fills -- under their headings
  const grid = document.createElement('div');
  grid.id = `brickOrnFamily_${key}Grid`;
  grid.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; margin-bottom:4px;';
  const heading = (text, gid) => { const h = document.createElement('div'); h.className = 'brick-preset-group'; h.id = `brickOrnFamily_${key}Group_${gid}`; h.textContent = text; h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;'; grid.appendChild(h); };
  const tile = (v, text, svg) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cad-btn brick-accent-icon';
    b.id = `brickOrnFamily_${key}_${v}`;
    b.dataset.value = v;
    b.dataset.name = text;
    b.title = `${UI_LABELS[fam.labelKey]}: ${text}`;
    b.setAttribute('aria-label', text);
    b.style.cssText = 'padding:1px; min-width:28px; min-height:28px; height:auto; line-height:0; color:#555;';
    b.innerHTML = svg || `<span style="font-size:11px; line-height:1.2; padding:0 4px;">${text}</span>`;
    b.addEventListener('click', () => pickFrameOrnamentMotif(key, v));
    grid.appendChild(b);
  };
  if (fam.fromPreset) tile(ORNAMENT_FROM_PRESET, UI_LABELS.ornamentFromPreset, null);
  tile(ORNAMENT_NONE, UI_LABELS.ornamentNone, null);
  const ids = ornamentFamilyMotifs(key), motifs = ids.filter((id) => !isFillMotif(id)), fills = ids.filter(isFillMotif);
  if (motifs.length) { heading(UI_LABELS.ornamentGroupMotifs, 'motifs'); for (const id of motifs) tile(id, ORNAMENT_MOTIFS[id].label, ornamentIconSvg(id, 30)); }
  if (fills.length) { heading(UI_LABELS.ornamentGroupFills, 'fills'); for (const id of fills) tile(id, ORNAMENT_MOTIFS[id].label, ornamentIconSvg(id, 30)); }
  card.appendChild(grid);
  const fill = document.createElement('div');
  fill.id = `brickOrnFamily_${key}Fill`;
  card.appendChild(fill);
  return card;
}
/** A line synced to the board: its hint, the active tile (the chip follows: mountIconGrid), a fill's two rows. */
function syncFrameOrnamentLine(card, fam, roles, laid) {
  const key = fam.key, pick = ornamentPickOf(P.brickSettings.frameOrnaments, key);
  const chosen = pick ? pick.motif : fam.fromPreset ? ORNAMENT_FROM_PRESET : ORNAMENT_NONE;
  card.querySelector(`#brickOrnFamily_${key}Hint`).textContent = frameOrnamentHint(key, roles, laid);
  const grid = card.querySelector(`#brickOrnFamily_${key}Grid`);
  for (const b of grid.querySelectorAll('button[data-value]')) b.classList.toggle('active', b.dataset.value === chosen);
  mountIconGrid(grid, { label: UI_LABELS[fam.labelKey], ids: { wrap: `brickOrnFamily_${key}TriggerWrap`, chip: `brickOrnFamily_${key}Trigger`, name: `brickOrnFamily_${key}TriggerName` } });
  // a fill's two rows (stone-fills' Fill scale / Fill border, per family now)
  const fill = card.querySelector(`#brickOrnFamily_${key}Fill`);
  fill.innerHTML = '';
  if (!pick || !isFillMotif(pick.motif)) return;
  for (const param of ['scale', 'border']) {
    const d = ORNAMENT_FILL_PARAMS[param];
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = UI_LABELS[d.labelKey];
    label.title = UI_LABELS[d.titleKey];
    label.style.cssText = 'font-weight:600; opacity:0.75; margin:4px 0;';
    const cap = param[0].toUpperCase() + param.slice(1);
    const { pair } = sliderPairRow({ label, id: `brickOrnFamily_${key}${cap}`, range: d, value: pick[param], title: UI_LABELS[d.titleKey],
      placeholder: d.placeholder, emptyIsNull: true, sliderRest: d.placeholder, onSet: (v) => setFrameOrnamentFill(key, param, v) });
    fill.append(label, pair);
  }
  attachNumberSteppers(document, fill);
}
/** Shows the Ornaments section while the frame lays a piece of any family, one line per family it lays (frameOrnamentRolesNow). */
export function syncFrameOrnamentsRow() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameOrnamentsRow') : null;
  const list = row && document.getElementById('brickFrameOrnamentsList');
  if (!row || !list) return;
  const { roles, laid } = frameOrnamentRolesNow();
  const shown = ORNAMENT_FAMILIES.filter((f) => Object.keys(roles).some((r) => ORNAMENT_ROLES[r] && ORNAMENT_ROLES[r].family === f.key));
  row.style.display = shown.length ? '' : 'none';
  // each shown family's card, in the table's order (kept across syncs); a family the frame no longer lays: its card goes
  for (const c of [...list.children]) if (!shown.some((f) => c.id === `brickOrnFamily_${f.key}`)) c.remove();
  for (const fam of shown) {
    const card = [...list.children].find((c) => c.id === `brickOrnFamily_${fam.key}`) || frameOrnamentCard(fam);
    list.appendChild(card); // (in order: an existing card moves to its place)
    syncFrameOrnamentLine(card, fam, roles, laid);
  }
}
/** Shows the Corners row while the frame has a corner that takes a stone (hidden, not greyed -- detection, never a guard: a
 *  board holding a pick on a frame with no corner keeps it, laid as no stone), and renders its tiles and rows. */
export function syncFrameQuoinRow() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameQuoinRow') : null;
  if (!row) return;
  const board = frameQuoinBoardNow();
  // no frame geometry to read (the editor not up yet): shown while the preset lays any band
  const takes = board ? board.slots.length > 0 : (FRAME_PRESETS[P.brickSettings.frameBandPreset] || []).length > 0;
  row.style.display = takes ? '' : 'none';
  if (!takes) return;
  renderFrameQuoinList(document.getElementById('brickFrameQuoinList'));
  renderFrameQuoinParams(document.getElementById('brickFrameQuoinParams'), board);
}

/** Fred 2026-12-27 ("In frame I'd want option to remove bottom edge of frame for a portal look"; Brick frame only): the
 *  Brick frame's Bottom edge -- off = the band ring open at the board's bottom edge, the side bands down to it and the wall
 *  reaching it (brickSettings.frameBottomEdge; editor-brick-tool.js frameBottomEdgeOf, core/bricks contour-bands.js
 *  openBottom). Shown while the preset lays bands or an arch (Fred 2026-12-27, "open the arch too": the arch's rings run
 *  down both sides to the edge, no sill -- arch-surround.js layArch opts.openBottom); None hides it. */
export function setFrameBottomEdge(on, commit = 'generate') {
  P.brickSettings.frameBottomEdge = !!on;
  syncFrameBottomEdge();
  commitBrickSetting(commit);
}
function syncFrameBottomEdge() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameBottomEdgeRow') : null;
  if (!row) return;
  row.style.display = frameBandsOf(P.brickSettings).length || frameArchOf(P.brickSettings) ? '' : 'none';
  const on = frameBottomEdgeOf(P.brickSettings);
  // Fred 2026-12-27 ("Add sills as checkbox to portal") -> bricks-ui-cleanup item 13: the ONE Sill size (0 = no sill)
  // shows while the bottom edge is off
  const sills = document.getElementById('brickFrameSillsRow');
  if (sills) sills.style.display = on ? 'none' : '';
  syncFrameSillSizeRow(!on);
  for (const [id, active] of [['brickFrameBottomEdge_on', on], ['brickFrameBottomEdge_off', !on]]) {
    const btn = document.getElementById(id);
    if (btn) { btn.classList.toggle('active', active); btn.setAttribute('aria-pressed', String(active)); }
  }
}

/** sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that") -> bricks-ui-cleanup item 13
 *  (2027-01-01, the owner's "one setting, one place"): the ONE Sill size row, 0 = no sill (the Sills box merged in) -- shown
 *  while the bottom edge is off (`shown`); the slider's ends = editor-brick-tool.js frameSillRangeFor (0 .. the laid band
 *  stack); the boxes show 0 with no sill, else the board's size (or the default). Writes nothing (bindSlider writes
 *  brickSettings.frameSillSizeIn and, declared with it, frameSills = size > 0: the lay reads the two as before). */
function syncFrameSillSizeRow(shown) {
  const row = document.getElementById('brickFrameSillSizeRow');
  if (!row) return;
  row.style.display = shown ? '' : 'none';
  if (!shown) return;
  let laidStackIn = null;
  const now = _frameGeomNow();
  try { laidStackIn = now && now.geom ? frameLaidStackDepthFor(now.editor, P.brickSettings, now.geom) : null; } catch (_) { laidStackIn = null; }
  const range = frameSillRangeFor(P.brickSettings, laidStackIn);
  const value = frameSillsOf(P.brickSettings) ? String(frameSillSizeOf(P.brickSettings) || SILL_SIZE_DEFAULT) : '0';
  for (const id of ['brickFrameSillSizeSlider', 'brickFrameSillSize']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.min = String(range.min); el.max = String(range.max); el.step = String(range.step);
    if (document.activeElement !== el) el.value = value;
  }
}

/** F35 item 23: the frame's rock state -- every band of the current preset fieldstone (rock), or back to the
 *  preset's own patterns (the Set row does that, through selectSet). */
export function setFrameRock(rock, commit = 'generate') {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || [];
  P.brickSettings.frameBandPatterns = rock ? bands.map(() => 'fieldstone') : [];
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  syncFrameFanCentreRow();
  syncSetPicker();
  commitBrickSetting(commit);
}

/** F35 item 46: a course pattern picked on band `i`. The pattern implies the set, both ways, in one place: Fieldstone
 *  makes the whole frame rock (setFrameRock; its set is DERIVED, editor-brick-tool.js elementSetId -> the rock set),
 *  and a course pattern on a rock frame leaves rock first -- every band back to the preset's own, then band `i` --
 *  so the frame's own brick set (setIds.frame, never overwritten while rock; else the default Red Brick) is back. */
export function setFrameBandPattern(i, patternId, commit = 'generate') {
  if (isRockFrame(P.brickSettings)) P.brickSettings.frameBandPatterns = [];
  if (!P.brickSettings.frameBandPatterns) P.brickSettings.frameBandPatterns = [];
  P.brickSettings.frameBandPatterns[i] = patternId;
  syncFrameBandPatternButtons();
  syncFramePresetButtons(); // brick frame redo: the chip's name reads '<preset> - custom'
  syncFrameFanCentreRow();
  syncSetPicker();
  commitBrickSetting(commit);
}

/** What a new Frame band PRESET drops, declared once (Fred, item 33: "a pick is dropped on a preset change"):
 *  the corner pick (the preset starts on its OWN corner) and, F35 item 58 follow-up, the per-band accents (and
 *  with them their levels) -- they are stored by band NUMBER, so an old pick would land on the new preset's band.
 *  A pattern change on one band keeps that band's accent (setFrameBandPattern does not read this). */
// Brick frame redo (Fred 2026-12-26): + the bands' own style and courses (Edit bands) -- a "monk" on band 1 no longer lands on
// whatever preset is picked next (BRICK-FRAME-SPEC.md 4.8). A new pick only: a loaded board keeps every value it saved.
// ornamental tiles: a new preset lays its own ornament style (the Beveled preset is Beveled) -- the user's override goes with the pick
// Fred 2026-12-31 ("these presets are only the geometric layout of bricks"): a preset PICK resets only the band LAYOUT fields.
export const FRAME_PRESET_LAYOUT_RESETS = Object.freeze({ frameBandPatterns: () => [], frameBandRows: () => [], frameBandRidgeAngle: () => [] });
/** What a NEW BRICK BOARD starts without (layNewBrickBoard): the layout resets + the corner, accents and ornament picks. A preset pick
 *  no longer drops the latter (FRAME_PRESET_LAYOUT_RESETS only); accents stay keyed by band number, an absent band is just unused. */
export const FRAME_PRESET_DROPS = Object.freeze({ frameCorner: () => null, frameBandAccents: () => [], ...FRAME_PRESET_LAYOUT_RESETS,
  frameOrnamentProfile: () => null, frameOrnamentRelief: () => null });
/** What a preset pick must NOT move (Fred 2026-12-31): the element's EFFECTIVE value is written into the board's own override
 *  field BEFORE the switch, so the preset's own defaults (patternDefaultsOf) no longer show through. One row per value: the
 *  override map, and how to read the effective value under the current preset. Colours: see _frozenFrameColours. */
export const FRAME_PRESET_KEEPS = Object.freeze([
  // (per element: nothing now -- general-size moved the size / joint to the board's one (FRAME_PRESET_KEEPS_BOARD below), and
  // bricks-ui-cleanup 2027-01-01 dropped edgeByElement: freezing it gave a new board its own Edge rounding on every pick and
  // brought the retired row back; the edge is the set's own shoulder, as on a new board)
]);
/** general-size: the board's ONE size / joint a preset pick must not move either -- on a board with no Wall their default is
 *  the Brick frame preset's own (editor-brick-tool.js boardLookElement), so an untouched one the pick would change is written as
 *  the board's value (BOARD_LOOKS key) before the switch. */
export const FRAME_PRESET_KEEPS_BOARD = Object.freeze([
  { look: 'size', read: (s) => brickSizeOf(s) },
  { look: 'groutWidth', read: (s) => groutWidthOf(s) },
  { look: 'groutDepth', read: (s) => jointDepthOf(s) },
]);
/** The colour roles either preset brings its own colours for (FRAME_PRESET_DEFAULTS), frozen at their effective value. */
function _frozenFrameColours(toId) {
  const roles = new Set([...Object.keys(patternDefaultsOf('frame', P.brickSettings.frameBandPreset).colours || {}), ...Object.keys(patternDefaultsOf('frame', toId).colours || {})]);
  if (!roles.size) return null;
  const pal = paletteOf(P.brickSettings, 'frame');
  const own = { ...((P.brickSettings.colourByElement || {}).frame || {}) };
  for (const r of roles) if (!own[r]) own[r] = pal[r];
  return own;
}
function _freezeFrameLook(toId) {
  const s = P.brickSettings, frozen = FRAME_PRESET_KEEPS.map((k) => [k.map, k.read(s)]), colours = _frozenFrameColours(toId);
  for (const [map, v] of frozen) s[map] = { ...(s[map] || {}), frame: (s[map] || {}).frame ?? v };
  for (const k of FRAME_PRESET_KEEPS_BOARD) {
    const key = BOARD_LOOKS[k.look].key, was = k.read(s); // (a user pick, never a load)
    if (s[key] == null && k.read({ ...s, frameBandPreset: toId }) !== was) writeBoardLook(s, k.look, was);
  }
  if (colours) s.colourByElement = { ...(s.colourByElement || {}), frame: colours };
}

export function setFrameBandPreset(presetId, commit = 'generate') {
  const wasRock = isRockFrame(P.brickSettings);
  _freezeFrameLook(presetId); // size / joint / colours stay as they looked (FRAME_PRESET_KEEPS)
  P.brickSettings.frameBandPreset = presetId;
  for (const [key, fresh] of Object.entries(FRAME_PRESET_LAYOUT_RESETS)) P.brickSettings[key] = fresh();
  // Fred 2026-12-31: the Corners pick (frameQuoin, frameCorner) and a preset's defaultQuoin no longer move on a pick
  // an older board's L wrap (MIGRATIONS 'quoin-picker') belongs to the lay it saved: a new frame pick lays its stone as a new
  // board does (Fred 2026-12-28, option B: one stone over every band) -- this pick only, a load keeps it
  const q = P.brickSettings.frameQuoin;
  if (q && typeof q === 'object' && q.wrap === QUOIN_LEGACY_WRAP) { const { wrap: _legacy, ...rest } = q; P.brickSettings.frameQuoin = rest; }
  if (_accentClickArmed && _accentClickTarget.kind === 'frameBand') _disarmAccentClick(); // its band's pick is gone
  // a rock frame stays rock with another band count: every band of the new preset fieldstone
  if (wasRock) P.brickSettings.frameBandPatterns = (FRAME_PRESETS[presetId] || []).map(() => 'fieldstone');
  _typeFollowsPick('frame'); // brick type everywhere: a type this preset cannot lay its look with moves to its first
  syncFramePresetButtons();
  syncSetPicker(); // the Brick type row follows the preset (its types; None hides it)
  // F35 item 8: a different preset can have a different BAND COUNT, so the per-band pattern
  // picker is fully re-rendered here (not just re-synced) every time the preset changes.
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  commitBrickSetting(commit);
}

export function syncFramePresetButtons() {
  // the picker's chips are its entries (+ an older preset's own): a preset change re-renders them and the options
  const container = typeof document !== 'undefined' ? document.getElementById('brickFramePresetList') : null;
  const want = framePickOf(P.brickSettings.frameBandPreset);
  const chipId = want.entry ? want.entry.id : P.brickSettings.frameBandPreset;
  if (container && (!document.getElementById(`brickFramePreset_${chipId}`) || container.dataset.preset !== P.brickSettings.frameBandPreset)) {
    container.dataset.preset = P.brickSettings.frameBandPreset;
    renderFramePresetList(container);
  } else if (container) {
    for (const b of container.querySelectorAll('[id^="brickFramePreset_"]')) b.classList.toggle('active', b.id === `brickFramePreset_${chipId}`);
    if (isIconGrid(container)) mountIconGrid(container); // a mounted grid refreshes its chip: the name follows an edit (custom)
  }
  syncFrameQuoinRow(); // the quoin system (Fred 2026-12-28): the Corners row follows the frame
  syncFrameOrnamentsRow(); // ornament-families (Fred 2026-12-31): the Ornaments lines follow the frame
  syncFrameBottomEdge(); // Fred 2026-12-27 (portal look)
  syncAccentLiftRow(); // settings-overlap: shown only while the board lays an accent (the frame's among them)
  syncFrameFanCentreRow();
  syncRusticRows(); // Uneven lengths (the board's one since general-size)
  syncQuickSettings();
  syncBrickSectionVisibility(); // bricks-ui-cleanup item 7: on None the Brick frame block shows its picker only
}

/* Item 33's CORNERS row (renderFrameCornerList / setFrameCorner, the brickFrameCorner_* chips) is RETIRED (Fred
 * 2026-10-11: a preset bundles its corner -- the corner is the preset chip's own, library.js QUOIN_VARIANT_OF). */
/** The fan-centre row shows for a brick frame with bands (a rock frame is one fieldstone ring: no corner joints). */
function syncFrameFanCentreRow() {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || [];
  syncFrameFanCentreButtons(bands.length > 0 && !isRockFrame(P.brickSettings));
}
/** T86 item 16e: the Frame element's FAN CENTRE row -- one engine-drawn fan per FRAME_FAN_CENTRES entry (the name + what
 *  it does as the tooltip). The active one = frameFanCentreOf (the element's pick, else the Needle). */
export function renderFrameFanCentreList(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const centre of FRAME_FAN_CENTRES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon'; // the small icon button (as the Accent row)
    btn.id = `brickFrameFanCentre_${centre.id}`;
    btn.title = centre.title;
    btn.setAttribute('aria-label', centre.label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = fanCentreIconSvg(centre.id, 30) || centre.label;
    btn.addEventListener('click', () => setFrameFanCentre(centre.id));
    container.appendChild(btn);
  }
  syncFrameFanCentreRow();
}
/** Shown for a brick frame with bands (syncFrameFanCentreRow). */
function syncFrameFanCentreButtons(show) {
  for (const id of ['brickFrameFanCentreLabel', 'brickFrameFanCentreList']) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  }
  const active = frameFanCentreOf(P.brickSettings);
  for (const centre of FRAME_FAN_CENTRES) {
    document.getElementById(`brickFrameFanCentre_${centre.id}`)?.classList.toggle('active', centre.id === active);
  }
}
/** T86 item 16e: pick how the Frame's corner fans end -- re-lays at once (one undo step, like a corner pick). */
export function setFrameFanCentre(centreId, commit = 'generate') {
  if (!FRAME_FAN_CENTRES.some((c) => c.id === centreId)) return;
  P.brickSettings.frameFanCentre = centreId;
  syncFrameFanCentreRow();
  commitBrickSetting(commit);
}

/** Item 9: the Window surround rows -- the Frame's own preset list (its empty 'none' preset = no surround) and icons,
 *  then the corners (SURROUND_CORNER_LIST, the Frame's own corner icons). Shown while the frame's inset window is on,
 *  else the hint. */
const SURROUND_CHOICES = () => FRAME_PRESET_LIST;
function _iconButton(id, label, title, svg, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cad-btn brick-accent-icon'; // the same small icon button as the Frame's preset / corner rows
  btn.id = id;
  btn.title = title;
  btn.setAttribute('aria-label', label);
  btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
  btn.innerHTML = svg || label;
  btn.addEventListener('click', onClick);
  return btn;
}
export function renderWindowSurround() {
  const presets = document.getElementById('brickSurroundPresetList');
  const corners = document.getElementById('brickSurroundCornerList');
  if (presets) {
    presets.innerHTML = '';
    // Fred 2026-10-10: "Same as frame" first -- the surround lays the Frame's own bands + corner (SURROUND_FOLLOW)
    presets.appendChild(_iconButton(`brickSurroundPreset_${SURROUND_FOLLOW}`, 'Same as frame', "Same as frame: the window's surround lays the Frame's own bands and corner",
      '<span style="font-size:11px; line-height:30px; padding:0 6px;">Same as frame</span>', () => setWindowSurround({ preset: SURROUND_FOLLOW })));
    for (const c of SURROUND_CHOICES()) {
      presets.appendChild(_iconButton(`brickSurroundPreset_${c.id}`, c.label, c.id === SURROUND_NONE ? 'No surround' : c.label, framePresetIconSvg(c.id, 30),
        () => setWindowSurround({ preset: c.id })));
    }
  }
  if (corners) {
    corners.innerHTML = '';
    for (const c of SURROUND_CORNER_LIST) {
      corners.appendChild(_iconButton(`brickSurroundCorner_${c.id}`, c.label, c.title, frameCornerIconSvg(c.id, 30),
        () => setWindowSurround({ corner: c.id })));
    }
  }
  syncWindowSurround();
}
export function syncWindowSurround() {
  const on = !!(getFrameRecord().insetWindow && getFrameRecord().insetWindow.enabled);
  const show = (id, v) => { const el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; };
  show('brickSurroundHint', !on);
  show('brickSurroundRows', on);
  const w = windowSurroundOf(P.brickSettings);
  show('brickSurroundCornerLabel', w.preset !== SURROUND_NONE);
  show('brickSurroundCornerList', w.preset !== SURROUND_NONE);
  document.getElementById(`brickSurroundPreset_${SURROUND_FOLLOW}`)?.classList.toggle('active', !!w.follows);
  for (const c of SURROUND_CHOICES()) document.getElementById(`brickSurroundPreset_${c.id}`)?.classList.toggle('active', !w.follows && c.id === w.preset);
  for (const c of SURROUND_CORNER_LIST) document.getElementById(`brickSurroundCorner_${c.id}`)?.classList.toggle('active', c.id === w.corner);
}
/** Item 9: a surround pick (`patch`: preset and/or corner) -- re-lays at once, one undo step. */
export function setWindowSurround(patch, commit = 'generate') {
  // "Same as frame" stores just that; any other pick stores an explicit preset + corner (a corner picked while following
  // keeps the frame's preset it was showing, now its own)
  const cur = windowSurroundOf(P.brickSettings);
  P.brickSettings.windowSurround = patch.preset === SURROUND_FOLLOW ? { preset: SURROUND_FOLLOW } : { preset: cur.preset, corner: cur.corner, ...patch };
  syncWindowSurround();
  commitBrickSetting(commit);
}

/** F35 item 8: the per-band pattern picker -- one row per band in the CURRENT frameBandPreset, each
 *  offering every BRICK_PATTERNS key (the same table/labels the Wall picker above reads). 'tile2d'
 *  entries (herringbone/basketweave) are disabled here -- bricks must never stretch around a curve,
 *  and tile2d-on-a-curve is still an open design (library.js's own BRICK_PATTERNS header names it
 *  that way; `bricksContourBands`, T86 item 2, only ever handles 'course'/'course-alternating' kinds).
 *  Fully re-rendered (not just re-synced) whenever the band PRESET changes, since a different preset
 *  can have a different band COUNT. */
export function renderFrameBandPatternList(container) {
  if (!container) return;
  container.innerHTML = '';
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || FRAME_PRESETS.single_soldier;
  // Audit K2: a preset with no bands (None) has no band rows -- its heading goes too.
  const show = bands.length > 0;
  const heading = document.getElementById('brickFrameBandPatternLabel');
  if (heading) heading.style.display = show ? '' : 'none';
  container.style.display = show ? '' : 'none';
  // F35 item 46 (Fred: "these can't be changed back after clicking"): a band row ALWAYS lists every pattern a band can
  // lay, whatever the frame's set -- item 23 listed only Fieldstone on a rock frame, and the user was trapped there.
  // What a pick does to the set is setFrameBandPattern's rule below.
  // A band the last lay dropped to fit the board (bandsReduced.kept) is HIDDEN -- its pattern row and its accent block (Fred
  // 2026-10-10: "unused band should just be hidden"; it was greyed, F35 item 35). The Frame note still says "Bands reduced
  // to fit the board: N of M laid"; the band comes back when a lay fits it again (this list re-renders on every lay's note).
  // Not the preset chips' rule ("grey + explain", a corner that cuts nothing here): that one stays.
  const keptBands = _bandsReduced ? _bandsReduced.kept : bands.length;
  const overrides = P.brickSettings.frameBandPatterns || [];
  bands.forEach((band, i) => {
    if (i >= keptBands) return;
    const active = overrides[i] || band.pattern || 'stretcher';
    const row = document.createElement('div');
    // flex-wrap (brick frame redo): the courses stepper drops under the pattern on a narrow card, never off its edge
    row.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin-bottom:4px; align-items:center;';
    const label = document.createElement('span');
    label.textContent = `Band ${i + 1}`;
    label.style.cssText = 'font-size:11px; font-weight:600; opacity:0.75; width:44px; flex:0 0 auto;';
    row.appendChild(label);

    const sel = document.createElement('select');
    sel.id = `brickFrameBandPatternSelect_${i}`;
    for (const pattern of WALL_PATTERN_LIST) {
      const def = BRICK_PATTERNS[pattern.id];
      if (!bandCanLay(def)) continue;
      const opt = document.createElement('option');
      opt.value = pattern.id;
      opt.textContent = pattern.label;
      sel.appendChild(opt);
    }
    sel.value = active;
    sel.setAttribute(BRICK_SETTING_ATTR, `frameBandPatterns.${i}`); // Easy's "N changed" (BRICK_SETTING_OF)
    sel.addEventListener('change', () => {
      const def = BRICK_PATTERNS[sel.value];
      if (def && def.bandCapable) {
        setFrameRock(true);
      } else {
        setFrameBandPattern(i, sel.value);
      }
    });
    row.appendChild(sel);

    const wrap = mountIconSelect(sel, {
      label: `Band ${i + 1}`,
      iconFor: (v) => wallPatternIconSvg(v, 22),
      optionId: (v) => `brickFrameBandPattern_${i}_${v}`,
      pickSame: true, // PICKER_TILE's size (the advisor: the frame bands get the bigger tiles too)
    });
    if (wrap) {
      const trigger = wrap.querySelector('.icon-select-button');
      if (trigger) trigger.classList.add('active');
    }
    // Brick frame redo (Fred 2026-12-26, Edit bands): the band's COURSES (brickSettings.frameBandRows[i]) -- a whole
    // number, its own laid count until changed (editor-brick-tool.js frameBandRowsShown). An area band (fieldstone) has none.
    if (!(BRICK_PATTERNS[active] && BRICK_PATTERNS[active].bandCapable)) {
      const rows = document.createElement('input');
      rows.type = 'number'; rows.id = `brickFrameBandRows_${i}`; rows.min = '1'; rows.step = '1';
      rows.title = `Band ${i + 1}: courses`; rows.setAttribute('aria-label', `Band ${i + 1} courses`);
      rows.value = String(frameBandRowsShown(P.brickSettings, i) || 1);
      rows.style.cssText = 'width:44px; min-height:28px;';
      rows.addEventListener('change', () => setFrameBandRows(i, rows.value));
      rows.setAttribute(BRICK_SETTING_ATTR, `frameBandRows.${i}`);
      const box = document.createElement('div');
      box.className = 'cad-stepper';
      box.style.cssText = 'flex:0 0 auto; width:96px;';
      box.appendChild(rows);
      row.appendChild(box);
    }

    container.appendChild(row);
    // brick-turned-units: a turned band (BAND_MOTIFS dogtooth) -- its Ridge angle (frameBandRidgeAngle[i])
    if (band.motif && BAND_MOTIFS[band.motif] && BAND_MOTIFS[band.motif].top === 'turned') {
      const own = Array.isArray(P.brickSettings.frameBandRidgeAngle) ? P.brickSettings.frameBandRidgeAngle[i] : null;
      const ridge = ridgeAngleRow(`brickFrameBandRidge_${i}`, own, (v) => setFrameBandRidgeAngle(i, v), `Band ${i + 1}: ${TOP_PROFILES.turned.ridgeAngle.label.toLowerCase()}`);
      ridge.setAttribute(BRICK_SETTING_ATTR, `frameBandRidgeAngle.${i}`);
      container.appendChild(ridge);
    }
    renderAccentRowFor(container, { kind: 'frameBand', band: i }, 16); // per-band accent (advisor)
  });
  if (typeof document !== 'undefined') attachNumberSteppers(document, container); // the courses' [-] [+] (main/stepper-steps.js, the one stepper)
}

/** Brick frame redo (Fred 2026-12-26, Edit bands): band `i`'s courses -- a whole number >= 1 written to frameBandRows[i]
 *  (the chip then reads "<preset> · custom"); a new preset pick drops them (FRAME_PRESET_DROPS). One re-lay, one undo step. */
export function setFrameBandRows(i, value, commit = 'generate') {
  const v = Math.round(Number(value));
  if (!(v >= 1)) { syncFrameBandPatternButtons(); return; }
  if (!Array.isArray(P.brickSettings.frameBandRows)) P.brickSettings.frameBandRows = [];
  P.brickSettings.frameBandRows[i] = v;
  syncFramePresetButtons();
  commitBrickSetting(commit);
}

/** brick-turned-units: band `i`'s ridge angle (a turned band) -- frameBandRidgeAngle[i] (editor-brick-tool.js frameBandsOf);
 *  a new preset pick drops it (FRAME_PRESET_DROPS). One re-lay, one undo step. */
export function setFrameBandRidgeAngle(i, deg, commit = 'generate') {
  const v = Number(deg);
  if (!Number.isFinite(v)) return;
  if (!Array.isArray(P.brickSettings.frameBandRidgeAngle)) P.brickSettings.frameBandRidgeAngle = [];
  P.brickSettings.frameBandRidgeAngle[i] = v;
  commitBrickSetting(commit);
}

/** What a Frame BAND can lay: a course pattern (a run of bricks along the band) or an entry declaring `bandCapable`
 *  (fieldstone). Tiles, the sheet's 2D weaves and 'none' are Wall-only, so a band row does not list them. */
export const bandCanLay = (def) => !!def && (def.kind === 'course' || def.kind === 'course-alternating' || !!def.bandCapable);

export function syncFrameBandPatternButtons() {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || FRAME_PRESETS.single_soldier;
  const overrides = P.brickSettings.frameBandPatterns || [];
  bands.forEach((band, i) => {
    const active = overrides[i] || band.pattern || 'stretcher';
    const sel = document.getElementById(`brickFrameBandPatternSelect_${i}`);
    if (sel) {
      if (sel.value !== active) sel.value = active;
      refreshIconSelect(sel);
    }
    for (const pattern of WALL_PATTERN_LIST) {
      document.getElementById(`brickFrameBandPattern_${i}_${pattern.id}`)?.classList.toggle('active', pattern.id === active);
    }
  });
}

/** F35 item 4 (advisor) + item 10 follow-up: a Frame band-preset picker above the band list, read
 *  directly from library.js's own declared FRAME_PRESETS keys (same WALL_PATTERN_LABELS/
 *  WALL_PATTERN_LIST precedent below) -- a hand-maintained parallel list here had already drifted
 *  once (only showing 3 of the now-8 declared presets after more landed on main), the exact
 *  "a reusable concept deserves one declared source, not a second copy that rots" lesson this
 *  project already applies elsewhere. A preset without its own label here just shows its own key. */
const FRAME_PRESET_LABELS = {
  none: 'None',
  single_soldier: 'Soldier',
  soldier_stretcher: 'Soldier + Stretcher',
  three_band: 'Soldier / Stretcher / Soldier',
  // Fred 2026-10-11: a preset bundles its corner -- the corner variants are presets again ("<look> · <corner>"); the
  // quoin variants of QUOIN_VARIANT_OF are named from their base below
  butt_frame: 'Soldier · butt',
  quoin_corners: 'Soldier · quoin',
  double_course: 'Soldier x2 · lapped',
  header_band: 'Header',
  mixed_bands: 'Header / Flemish / Soldier',
  // frame motifs phase 1 (library.js BAND_MOTIFS; recommended size FRAME_PRESET_SIZES)
  dentil_corbel: 'Dentil + corbel table',
  recessed_panel: 'Recessed panel',
  zigzag_band: 'Zigzag band',
  diaper_lattice: 'Diaper lattice',
  soldier_string: 'Soldier string course',
  dentil_cornice: 'Dentil cornice',
  arch_keystone: 'Arch + keystone',
  arch_head: 'Arch head',
  arch_alt: 'Alternating arch',
  arch_gauged: 'Gauged arch',
  arch_banded: 'Banded arch',
  arch_stepped: 'Stepped arch',
  arch_bead: 'Bead arch',
  greek_key_mosaic: 'Greek key mosaic',
  craftsman_apron: 'Craftsman apron',
  double_soldier: 'Double soldier',
  english_frame: 'English bond frame',
  stepped_fret: 'Stepped fret apron',
  tudor_frieze: 'Tudor diamond frieze',
  corbelled_cornice: 'Corbelled cornice',
  flemish_architrave: 'Flemish architrave',
  chicago_dentil: 'Chicago dentil apron',
  crenellated_battlement: 'Crenellated battlement',
  art_deco_stepped: 'Art Deco stepped',
  florentine_architrave: 'Florentine architrave',
  venetian_dentil: 'Venetian dentil',
  slim_runner: 'Slim runner',
  checker_tile_runner: 'Checker tile runner',
  twin_runner: 'Twin thin runner',
  half_running_bond: 'Half bricks · running bond',
  half_stack_bond: 'Half bricks · stack bond',
  third_stepped_bond: 'Third bricks · stepped bond',
  half_slim_third: 'Half bricks + slim thirds',
  short_alternating: 'Short bricks · alternating',
  half_soldier_course: 'Half-brick soldiers',
};
// brick frame redo (Fred 2026-12-26): a picker option's own name, read off its entry and axes (library.js FRAME_PICKER) --
// "Plain · 2 bands · Soldier", "Quoin · 3 bands"; an option on an older id keeps that id's name above
const _optionWord = (axis, v) => (axis.key === 'bands' ? `${v} band${v > 1 ? 's' : ''}` : axis.labels[axis.values.indexOf(v)]);
for (const entry of FRAME_PICKER) for (const o of entry.options) {
  if (!FRAME_PRESET_LABELS[o.preset]) FRAME_PRESET_LABELS[o.preset] = [entry.label, ...entry.axes.map((a) => _optionWord(a, o[a.key]))].join(' · ');
}
for (const id of QUOIN_VARIANT_OF) if (!FRAME_PRESET_LABELS[`${id}_quoin`]) FRAME_PRESET_LABELS[`${id}_quoin`] = `${FRAME_PRESET_LABELS[id] || id} · quoin`;
const FRAME_PRESET_LIST = Object.keys(FRAME_PRESETS).map((id) => ({ id, label: FRAME_PRESET_LABELS[id] || id }));
/** Fred 2026-10-10 (item 66's removal reversed for the distance; his shot: the outer bricks spiky right at the board edge):
 *  the Frame section's "Offset from frame" -- the bands' distance in from the frame's outer edge, the input's range. It
 *  writes the key frameBandContour already reads (frameOffset), only when changed: a board that never sets it lays at 0. */
export const FRAME_OFFSET_RANGE = Object.freeze({ min: -0.5, max: 1, step: 0.0625 }); // Fred 2026-12-26: a negative starts the first band OUT past the edge
export function setFrameOffset(distance, commit = 'generate') {
  const d = Number(distance);
  if (!Number.isFinite(d)) { syncFrameOffsetControl(); return; }
  const cur = P.brickSettings.frameOffset || LEGACY_FRAME_OFFSET;
  P.brickSettings.frameOffset = { on: cur.on !== false, distance: d }; // a legacy OFF board keeps its OFF
  syncFrameOffsetControl();
  commitBrickSetting(commit);
}
export function syncFrameOffsetControl() {
  const el = document.getElementById('brickFrameOffsetDistance');
  if (!el) return;
  const R = FRAME_OFFSET_RANGE;
  el.min = R.min; el.max = R.max; el.step = R.step;
  if (document.activeElement !== el) el.value = (P.brickSettings.frameOffset || LEGACY_FRAME_OFFSET).distance || 0;
}
