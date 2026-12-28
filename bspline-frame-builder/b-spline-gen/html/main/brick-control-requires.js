/**
 * main/brick-control-requires.js -- which Brick controls only work while ANOTHER control is in some
 * state (audit, agreed with 88 for tools/brick-matrix). Pure data -- one import, library.js's declared FRAME_PRESETS (which
 * presets declare which corner; DOM-free): main/brick-panel.js greys
 * each id in `controls` out (disabled, title = why) while `requires` is unmet, and the control-matrix
 * test (Node, no DOM) reads the SAME declaration instead of keeping its own copy.
 * `satisfied` forms: { gt: n } / { lt: n } on a number input's value, { active: bool } on a button's .active class,
 * { checked: bool } on a checkbox. `requires: { engineOption: name }` (turn 199) = the brick engine
 * honours that generateBricks option (core/bricks/engine.js ENGINE_OPTIONS, passed in as
 * ctx.engineOptions); `hides: true` = hidden, not greyed, while unmet (a control that would do nothing).
 * `requires: { fact: name }` (audit v2 N5) = a fact about the board the panel supplies as ctx.facts[name]
 * (a missing fact counts as met, like a missing control). `within: [containerId]` greys every button /
 * input INSIDE those containers too (their buttons are rendered from data, ids not listed here).
 * `requires: { anyOf: [requires, ...] }` (item 9) = met while ANY member is met; each member names its own control
 * (looked up by id: ctx.elementOf, else the document); a member whose control is missing is left out, none left = met.
 * A control under several rules is greyed while ANY of them is unmet.
 * `note: id` (bricks audit, owner 2026-12-28; brick polish item 7's rule: an inert control says why ON its row -- a touch user
 * never sees a tooltip) = an inline note on the control's row that shows `why` while the rule is unmet, hidden while met.
 */
import { FRAME_PRESETS, BRICK_SETS, BRICK_PATTERNS } from '../core/bricks/library.js';
import { lookModeOf } from '../core/bricks/palette.js';

/** A frame lay with no contour to follow (the frame's outline can't carry bands): the toast's words, and the
 *  sidebar Frame bands row's reason while it is greyed (item 63). No template is the board rectangle (item 66). */
export const FRAME_NEEDS_A_FRAME = "This frame's outline can't carry brick bands -- pick another frame template.";

/** Item 74b (Fred: grey + explain): a corner choice that would re-lay the identical frame -- no square corner on this
 *  outline is long enough for its cut at this brick size (measured: T18 at 1.25 in, Butt / Block / Lapped). Live again
 *  when the size allows; the mitre is never greyed. The fact is the engine's (frameCornerEffect), not a clamp. */
export const CORNER_NOT_LONG_ENOUGH = 'No square corner here is long enough at this brick size';
export const cornerFact = (style) => `cornerTakes_${style}`;
/** The frame presets that declare corner `style` (their first band's -- a preset's bands share one corner) */
const presetsCornered = (style) => Object.keys(FRAME_PRESETS).filter((id) => FRAME_PRESETS[id][0] && FRAME_PRESETS[id][0].cornerStyle === style);
/** T86 item 16e (74b's grey + explain): a fan centre other than the Needle on a frame with no corner fan would re-lay the
 *  identical frame. The fact is the engine's (frameHasFan). */
export const FAN_CENTRE_NO_FAN = 'This frame has no fan corner at this brick size';
export const FAN_FACT = 'frameHasFan';
/** Bricks audit 2 (2026-12-28, measured on 3 boards: on the Arch preset a White rocks pick laid the very same heightmap as Red
 *  brick, its button never lit): a set that lays a Brick frame by writing its PATTERN onto the frame's bands
 *  (editor-brick-tool.js frameModeOfSet 'pattern': White rocks -> fieldstone bands) has nothing to write on a preset with no
 *  bands -- the Arch's rings and hood are courses of the frame's own brick set. 74b / 16e's grey + explain; the fact is the
 *  panel's (the Frame's bands, editor-brick-tool.js frameBandsOf). Detection only: no setting changes. */
export const FRAME_NO_BANDS_FOR_STONES = 'These stones lay the frame\'s bands -- this frame preset has none (the Arch\'s rings are brick courses)';
export const FRAME_BANDS_FACT = 'frameHasBands';
/** The sets frameModeOfSet calls 'pattern' (read from the same declarations: not a bond set, no frameBands: 'set', a
 *  band-capable layout) -- tests/brick-control-requires.test.js holds the two to the same list */
export const FRAME_PATTERN_SET_IDS = Object.freeze(BRICK_SETS
  .filter((s) => s.layout !== 'bond' && s.frameBands !== 'set' && !!(BRICK_PATTERNS[s.layout] && BRICK_PATTERNS[s.layout].bandCapable)).map((s) => s.id));
/** Bricks audit bug 3 (2026-12-28): whether a stroke of the Brush's profile lays rustic lengths -- the engine's own answer
 *  (editor-brick-tool.js strokeLaysRustic); the Strokes layer's Rustic row greys and says so while it does not. Fred
 *  2026-12-28 ("Make it work"): a Striped stroke does (lay 3); a Continuous one is one band with no joints: it does not. */
export const STROKE_RUSTIC_FACT = 'strokeLaysRustic';
export const STROKE_RUSTIC_INERT = 'A Continuous stroke is one unbroken band -- no joints, so no brick lengths to vary. Striped strokes lay uneven lengths'; // (the naming, owner 2026-12-28: Rustic -> Uneven lengths)
/** Fred 2026-12-28 ("Make it work"): a stroke drawn from now on lays its Rustic (editor-brick-tool.js STROKE_LAY_RULES
 *  rustic 'uneven', lay 3), one drawn before keeps its lay -- so with such a stroke picked the row greys and says so
 *  (detection only: its value is kept, never rewritten). */
export const PICKED_STROKE_RUSTIC_FACT = 'pickedStrokeLaysRustic';
export const PICKED_STROKE_RUSTIC_OLD = 'This stroke was drawn before strokes laid uneven lengths: it keeps its lay. Draw it again to vary its lengths';

// Audit v2 N5: the main sidebar's BRICK controls (quick settings + 3D) -- they act on laid Wall/Frame bricks. (The joint
// depth + Recessed / Flush left them 2026-10-11: per element in the editor's Size & joint section, like the joint width.)
/** The crumble is on: the wall's (Crumble > 0) or the frame's ("Crumble frame too") -- what Clumping and the top bias shape. */
const CRUMBLE_ON = Object.freeze({ anyOf: Object.freeze([
  Object.freeze({ control: 'brickSuppression', satisfied: Object.freeze({ gt: 0 }) }),
  Object.freeze({ control: 'brickSuppressFrame', satisfied: Object.freeze({ checked: true }) })]) });
const SIDEBAR_BRICK_CONTROLS = ['brickBtnReliefRaised', 'brickBtnReliefCarved', 'brickBtnTopOrganic', 'brickBtnTopFlat', 'brickBtnTopSmooth',
  'brickTopRound', 'brickTopRoundSlider', 'brickWearIn', 'brickWearInSlider',
  'brickSurfaceWear', 'brickSurfaceWearSlider', 'brickReliefHeight', 'brickReliefHeightSlider'];

/** RETIRED ROWS A SAVED BOARD STILL USES (owner 2026-12-28, the Overall % precedent): gone from new boards, shown only while
 *  the board holds a value the row sets -- a saved board keeps it, lays / carves / looks as before, and can set it back (at
 *  the new-board value the row goes again). Nothing rewrites a loaded board. The facts come from the settings
 *  (keptRowFacts); their `hides` rules are in BRICK_CONTROL_REQUIRES below, applied by main/brick-panel.js syncKeptRows. */
export const KEPT_FACT = Object.freeze({
  heightGrey: 'keepsHeightGrey', // the 2D look's Height grey (a new board's 2D preview is always Colour)
  crumble: 'keepsCrumble', // Missing bricks > 0, or the frame crumbles: Missing bricks, Clumping, Crumble top bias
  frameCrumble: 'keepsFrameCrumble', // "Crumble frame too" on: its row (the switch + the frame's Missing bricks)
  softness: 'keepsSoftness', // Soften outline > 0 (the Bricks card's row; main/layer-stack.js BRICK_ROWS.soften reads it)
  wallLift: 'keepsWallLift', // the Wall's own Lift not 0
  edge: 'keepsEdge', // an element's own Edge rounding (a new board's are all null: each set's own shoulder)
});
export function keptRowFacts(settings) {
  const s = settings || {};
  return {
    [KEPT_FACT.heightGrey]: lookModeOf(s) === 'height',
    [KEPT_FACT.crumble]: Number(s.suppression) > 0 || s.suppressFrame === true,
    [KEPT_FACT.frameCrumble]: s.suppressFrame === true,
    [KEPT_FACT.softness]: Number(s.softness) > 0,
    [KEPT_FACT.wallLift]: (Number((s.elementLevelIn || {}).wall) || 0) !== 0,
    [KEPT_FACT.edge]: Object.values(s.edgeByElement || {}).some((v) => v !== null && v !== '' && Number.isFinite(Number(v))),
  };
}
const KEPT_RULES = [
  { controls: ['brickLookModeRow'], requires: { fact: KEPT_FACT.heightGrey }, hides: true,
    why: 'The 2D look retired (owner 2026-12-28): a new board\'s 2D preview is in colour; shown only on a saved Height grey board' },
  { controls: ['brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow'], requires: { fact: KEPT_FACT.crumble }, hides: true,
    why: 'Missing bricks retired (owner 2026-12-28): shown only on a saved board whose bricks crumble' },
  { controls: ['brickFrameCrumbleRow'], requires: { fact: KEPT_FACT.frameCrumble }, hides: true,
    why: '"Crumble frame too" retired (owner 2026-12-28): shown only on a saved board whose frame crumbles' },
  { controls: ['brickLevelRow_wall'], requires: { fact: KEPT_FACT.wallLift }, hides: true,
    why: 'The Wall\'s Lift retired (owner 2026-12-28: Height does it): shown only on a saved board whose Wall lift is not 0' },
  { controls: ['brickEdgeTaperRow'], requires: { fact: KEPT_FACT.edge }, hides: true,
    why: 'Edge rounding retired (owner 2026-12-28: invisible on screen): shown only on a saved board with its own' },
];

export const BRICK_CONTROL_REQUIRES = [
  // item 9: Clumping also shapes the frame's crumble ("Crumble frame too")
  { controls: ['brickClumping', 'brickClumpingSlider'], requires: CRUMBLE_ON,
    why: 'Clumping only shapes which bricks the crumble removes -- no effect at Missing bricks 0 with the frame crumble off' },
  // the regroup (owner 2026-12-28; audit 2: top bias at Crumble 0 changed 0 cells while Clumping was greyed): the same rule
  { controls: ['brickTopBias', 'brickTopBiasSlider'], requires: CRUMBLE_ON,
    why: 'Crumble top bias only says where the crumble starts -- no effect at Missing bricks 0 with the frame crumble off' },
  // the regroup (audit 2: Grout Edge changed 0 cells in 3D and stayed live with no grout colour): the paint inset shows only
  // over a grout colour (2D, the drape, the SVG) -- greyed while the grout colour is None
  { controls: ['brickGroutEdge'], requires: { control: 'brickGroutColorNone', satisfied: { active: false } },
    why: 'Edge insets the painted brick faces over a grout colour (2D / print only) -- pick a grout colour first' },
  { controls: ['brickFrameSuppression', 'brickFrameSuppressionSlider'], requires: { control: 'brickSuppressFrame', satisfied: { checked: true } },
    why: 'The frame crumbles only with "Crumble frame too" on' },
  // (Joint depth's rule left with the Recessed / Flush pair, owner 2026-12-28: the depth is the one joint setting, 0 = flush)
  { controls: ['brickLargeStonesRow'], requires: { engineOption: 'largeStones' }, hides: true,
    why: 'Large stones needs the fieldstone engine option (seat B, T86 item 17) -- hidden until the engine reads it' },
  { controls: ['brickRusticRow_wall', 'brickRusticRow_brush', 'brickRusticRow_frame'], requires: { engineOption: 'rustic' }, hides: true,
    why: 'Rustic coursing is laid by the engine (seat B, T86 item 22) -- hidden until it reads it' },
  { controls: ['brickTool_area', 'brickWallAreaRow'], requires: { engineOption: 'wallRegion' }, hides: true,
    why: 'Painting wall areas needs the engine\'s strokes-to-region op (seat B, T86 item 18) -- hidden until it exists' },
  { controls: ['brickWallRotationRow'], requires: { engineOption: 'rotationDeg' }, hides: true,
    why: 'Pattern rotation is laid by the engine (seat B, T86 item 29) -- hidden until it reads rotationDeg' },
  { controls: ['brickFrameBandsNoteRow'], requires: { engineOption: 'bandFit' }, hides: true,
    why: 'The band-fit note comes from the engine\'s fit rule (seat B, T86 item 28) -- hidden until it exists' },
  { controls: ['brickTool_groutCut'], requires: { engineOption: 'groutCut' }, hides: true,
    why: 'The Grout cut tool cuts joints with the engine\'s bricksGroutCut (seat B, T86 item 10) -- hidden until it exists' },
  // (brick regions, Fred 2026-12-25: the quick card's board-wide rows are General's; the regroup, 2026-12-28: in three hosts, + the
  // Finish and Over-features-below pairs)
  { controls: SIDEBAR_BRICK_CONTROLS, within: ['brickSurfaceStyleToggle', 'brickFinishToggle', 'brickCoverToggle'],
    requires: { fact: 'bricksLaid' },
    why: 'No bricks on this board yet -- lay a Wall, a Frame or a Brush stroke in the editor\'s Brick tab first' },
  // F35 item 63: the sidebar's Frame bands pick lays the frame along its contour -- none for an outline that can't carry one
  // (brick regions, Fred 2026-12-25: the quick Frame bands row left; the rule is on the Frame panel's preset chips, the same
  // control in the main app's card and the editor)
  { controls: [], within: ['brickFramePresetList'], requires: { fact: 'frameContour' }, why: FRAME_NEEDS_A_FRAME },
  // item 74b: one rule per cutting corner style (core/bricks CORNER_CUT_STYLES)
  // Fred 2026-10-11 (a preset bundles its corner; the Corners row is retired): the rule moved onto the preset chips --
  // every preset whose declared corner is that style, in the Frame tab and the sidebar's Frame bands row
  ...['butt', 'block', 'lapped'].map((style) => ({ controls: presetsCornered(style).flatMap((id) => [`brickFramePreset_${id}`, `brickQuick_frameBands_${id}`]),
    requires: { fact: cornerFact(style) }, why: CORNER_NOT_LONG_ENOUGH })),
  // T86 item 16e: Eye / Stone act on a frame's corner fans only (the Needle is never greyed)
  // (bricks audit bug 5: by design -- the reason now shows on the row too)
  { controls: ['brickFrameFanCentre_eye', 'brickFrameFanCentre_stone'], requires: { fact: FAN_FACT }, why: FAN_CENTRE_NO_FAN, note: 'brickFrameFanCentreNote' },
  // bricks audit 2: White rocks on a band-less frame preset (the Arch) -- its Set row button (brickSet_<id>, renderSetRow)
  { controls: FRAME_PATTERN_SET_IDS.map((id) => `brickSet_${id}`), requires: { fact: FRAME_BANDS_FACT }, why: FRAME_NO_BANDS_FOR_STONES },
  // bricks audit bug 3: the Strokes layer's Rustic (the Wall's own row is laid by its running bonds: no rule)
  { controls: ['brickRustic_brush', 'brickRusticSlider_brush'], requires: { fact: STROKE_RUSTIC_FACT }, why: STROKE_RUSTIC_INERT, note: 'brickRusticNote_brush' },
  // + a picked stroke drawn before strokes laid Rustic (its lay keeps the old rule)
  { controls: ['brickRustic_brush', 'brickRusticSlider_brush'], requires: { fact: PICKED_STROKE_RUSTIC_FACT }, why: PICKED_STROKE_RUSTIC_OLD, note: 'brickRusticNote_brush' },
  ...KEPT_RULES, // last: a control's own greying rule (Clumping's crumble, above) is the one the brick matrix finds first
];

/** Is `requires` met, given the DOM node of its control? (null control = met: never grey on a missing node) */
export function requirementMet(requires, controlEl, ctx = {}) {
  if (requires.anyOf) {
    const elementOf = ctx.elementOf || ((id) => (typeof document !== 'undefined' ? document.getElementById(id) : null));
    // a member whose control is missing is left out (it can't make the rule met); none left = met, like a missing control
    const live = requires.anyOf.map((r) => ({ r, el: r.control ? elementOf(r.control) : null })).filter((m) => !m.r.control || m.el);
    return !live.length || live.some((m) => requirementMet(m.r, m.el, ctx));
  }
  if (requires.engineOption) return (ctx.engineOptions || []).includes(requires.engineOption);
  if (requires.fact) return !ctx.facts || ctx.facts[requires.fact] !== false;
  if (!controlEl) return true;
  const s = requires.satisfied || {};
  if ('gt' in s) return Number(controlEl.value) > s.gt;
  if ('lt' in s) return Number(controlEl.value) < s.lt;
  if ('active' in s) return controlEl.classList.contains('active') === s.active;
  if ('checked' in s) return !!controlEl.checked === s.checked;
  return true;
}

/** A control greyed by an unmet rule outside the brick panel (a card row's `requires`, main/layer-stack.js; the editor's Texture
 *  slider, main/stamp/surface-follow.js): disabled, its title = `why` -- or back, its own title (its help) restored. */
export function greyWithWhy(x, off, why) {
  x.disabled = !!off;
  if (off) { if (!('titleBeforeInert' in x.dataset)) x.dataset.titleBeforeInert = x.title || ''; x.title = why || ''; }
  else if ('titleBeforeInert' in x.dataset) { x.title = x.dataset.titleBeforeInert; delete x.dataset.titleBeforeInert; }
}
