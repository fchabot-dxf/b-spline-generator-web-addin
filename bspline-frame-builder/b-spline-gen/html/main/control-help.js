/**
 * main/control-help.js -- WHAT A VALUE IS MEASURED FROM (Fred 2026-11-30: "i think we should add tooltips for some of the
 * sliders, for example explaining relative to what they are"). DISPLAY ONLY: nothing here reads or writes a setting.
 *
 * ONE declared table for the palette's own controls (CONTROL_HELP: the control's id -> one short sentence: what it is
 * measured from and which way is up), and ONE mechanism that attaches a sentence to a label and its controls
 * (attachControlHelp). The controls a module BUILDS from its own declared table carry the sentence there, as a `help` field
 * on the row, and that module calls the same attachControlHelp: main/layer-stack.js FEATURE_CARD_ROWS, main/height-panel.js
 * HEIGHT_CONTROLS / HEIGHT_TOOL_CONTROLS, main/stl-panel.js STL_CONTROLS.
 *   desktop  the sentence is the `title` of the label AND of its slider + number box (the app's tooltip: hover either);
 *   touch    hover does not exist: a small '?' after the label toggles the sentence inline under it. One open at a time;
 *            a tap anywhere else (or Esc) closes it. On a coarse pointer the '?' reaches the touch floor (styles/editor.css
 *            --touch-target-min). In the editor's context bar (#editorToolBar, one line) the sentence opens just under the '?'.
 * Each sentence was read off the engine code that uses the value (the inventory: tests/control-help.test.js).
 */

/** The palette's controls: the number box's id (its `<id>Slider` twin, when there is one, gets the same title). */
export const CONTROL_HELP = Object.freeze({
  // ── Stock ──
  carveZ: 'The stock\'s thickness: from its bottom (z 0) up to its top. Heights in z are measured from that bottom.',
  // ── Thicken (the Thicken line's settings) ──
  thickenOffset: 'How thick the body is: the back sits this far in from the top surface, measured along it (Back = Shell).',
  flatBaseDropIn: 'Back = Flat or Rim: the flat bottom sits this far below the stock bottom (z 0). 0 = at the stock bottom.',
  rimWidthIn: 'Back = Rim: how wide the solid band is, measured in from the frame outline (the board edge without a frame).',
  thickenYellowOffset: 'A spot thinner than the Thickness by more than this shows yellow in the thickness check (display only).',
  // ── Wood frame (sidebar + the editor's Frame tab) ──
  frameThickness: 'How wide each frame bar is, seen from above (from its outer edge in) -- a width, not a height.',
  editorFrameThickness: 'How wide each frame bar is, seen from above (from its outer edge in) -- a width, not a height.',
  frameBottomZ: 'The z of the frame bars\' bottom, from z 0 (the stock bottom); negative = below it. The bars rise to the panel.',
  frameTrimOffset: 'The gap from the board\'s edge in to the frame\'s outer edge, seen from above.',
  framePanelLip: 'The panel is cut this far OUTSIDE the frame outline (a flush-trim allowance); 0 = on the outline.',
  // ── Terrain shape / texture ──
  surfaceHeightIn: 'Where the flat board\'s top sits: inches up from the stock bottom (z 0). The texture starts from here.',
  symOffsetX: 'Moves the mirror line off the map\'s centre by this fraction of its width: + = right, 0 = the centre.',
  symOffsetY: 'Moves the mirror line off the map\'s centre by this fraction of its height: + = up, 0 = the centre.',
  textureStrength: 'Multiplies the texture\'s bumps on the surface: 1 = as designed, 0 = none. A factor, not inches.',
  // ── Flatten band ──
  bandHeightIn: 'The flat strip\'s height: inches up from the stock bottom (z 0), like Surface height.',
  bandWidthIn: 'The flat strip\'s full width, centred on the frame outline (half inside it, half outside).',
  bandInnerFeatherIn: 'Inside the outline: how far past the flat strip\'s edge it blends back into the terrain.',
  bandStrength: 'How hard the border presses the surface toward its flat height: 1 = fully flat, lower lets some of the carving show through.',
  bandOuterFeatherIn: 'Outside the outline: how far past the flat strip\'s edge it blends back into the terrain.',
  // ── Sculpt ──
  sculptTopHardness: 'Height per pixel you drag (in), added to the top surface under the brush: drag up raises, down lowers.',
  sculptBotHardness: 'Height per pixel you drag (in), added to the back (the underside) under the brush: up raises it.',
  // ── Bricks (3D + the editor's Brick tab) ──
  brickReliefHeight: 'How high the bricks stand above the surface; on a new board their joints too (Carved: how deep they cut in).',
  brickGroutDepth: 'How far the joints sit below the brick tops (older boards: below the surface). 0 = flush, for a painted finish.',
  brickTopRound: 'How far each brick\'s top rounds down at its edges, in inches. Not changed by the Height.',
  brickWearIn: 'How deep the worn texture on each brick\'s top goes, in inches (0 = a clean top). Not changed by the Height. Shown only on a saved board that set its own: moving the Wear sets it too.',
  brickLevel_wall: 'Added to this element\'s brick tops, over the Height: + stands proud of the other bricks, - sits lower.',
  brickLevel_frame: 'Added to this element\'s brick tops, over the Height: + stands proud of the other bricks, - sits lower.',
  brickAccentLift: 'How far every accent (frame, corners, Raised pattern, band, stroke) stands above its plain bricks: + raises, - sinks.',
  brickRaisedLevel: 'Added to the stroke\'s brick tops, over the Height: + proud of the other bricks, - sunk, 0 = a plain stroke (3D only).',
  brickFrameOffsetDistance: 'How far in from the frame\'s outer edge the first band starts, seen from above (0 = at the edge).',
  // ── Vector stamp (the selected layer's settings: the Draw tab, an open Vector / Lattice card) ──
  stampHeight: 'Added onto the surface under the shape, point by point (it follows the terrain): Raised up, Carved down.',
  stampSurfaceFlat: '0 % follows the surface under it; 100 % = a level plane at that surface\'s average height, plus its height and Z offset.',
  stampSurfaceTexture: '0 % follows only the terrain\'s shape; 100 % follows its texture too (filter grain, Anatomy / Plant).',
  stampEdgeFilletRadius: 'Rounds the shape\'s edge over this many inches (never more than its Height); 0 = a sharp edge.',
  stampTx: 'Moves the whole layer\'s art this far from where it was drawn: + = to the right.',
  stampTy: 'Moves the whole layer\'s art this far from where it was drawn: + = down the drawing.',
});

/** The '?' button's attribute (its value: the help's key) and the one open note's id. */
export const HELP_ATTR = 'data-control-help';
export const HELP_NOTE_ID = 'controlHelpNote';
const HOST_CLASS = 'has-control-help';
/** Where a note opens as a small pop-up under its '?' instead of inline (a one-line strip). */
const POP_HOSTS = '#editorToolBar';

const _text = new WeakMap(); // '?' button -> its sentence
let _open = null; // { btn, note } -- one at a time
let _listening = false;

/** The label of a control: a label[for] it, the label wrapping it, or the label just before it or before one of its
 *  three nearest wrappers (the palette's label + .cad-slider-row / .cad-stepper rows). null = none found. */
export function labelFor(control) {
  if (!control) return null;
  const doc = control.ownerDocument || document;
  if (control.id) for (const l of doc.querySelectorAll('label[for]')) if (l.getAttribute('for') === control.id) return l;
  const wrap = control.closest('label');
  if (wrap) return wrap;
  let e = control;
  for (let i = 0; i < 3 && e; i++, e = e.parentElement) {
    const p = e.previousElementSibling;
    if (p && p.matches('label')) return p;
  }
  return null;
}

function closeHelp() {
  if (!_open) return;
  _open.btn.setAttribute('aria-expanded', 'false');
  _open.note.remove();
  _open = null;
}
/** Close the open sentence (none: nothing). */
export const closeControlHelp = closeHelp;

function openHelp(btn) {
  closeHelp();
  const doc = btn.ownerDocument;
  const note = doc.createElement('span');
  note.id = HELP_NOTE_ID;
  note.className = 'control-help-note';
  note.setAttribute('role', 'note');
  note.textContent = _text.get(btn) || '';
  btn.after(note);
  btn.setAttribute('aria-expanded', 'true');
  if (btn.closest(POP_HOSTS)) { // a one-line strip: a small pop-up under the '?', inside the screen
    const r = btn.getBoundingClientRect();
    const w = Math.min(240, (doc.defaultView ? doc.defaultView.innerWidth : 390) - 16);
    note.classList.add('control-help-pop');
    Object.assign(note.style, { width: `${w}px`, top: `${Math.round(r.bottom + 4)}px`,
      left: `${Math.round(Math.max(8, Math.min(r.left, (doc.defaultView ? doc.defaultView.innerWidth : 390) - w - 8)))}px` });
  }
  _open = { btn, note };
}

function listen(doc) {
  if (_listening) return;
  _listening = true;
  // a tap / click anywhere but the open '?' or its sentence closes it (capture: before the tap's own handlers)
  doc.addEventListener('pointerdown', (e) => {
    if (_open && !_open.btn.contains(e.target) && !_open.note.contains(e.target)) closeHelp();
  }, true);
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHelp(); });
}

/** The label's own words (its text nodes and spans, never the '?' or an open sentence). */
const labelWords = (label) => [...label.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && n.tagName === 'SPAN' && !n.classList.contains('control-help-note')))
  .map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();

/**
 * THE one mechanism: `text` becomes the title of `label` and of each of `controls`, and a '?' after the label's words toggles
 * it inline. Idempotent (a second call updates the sentence). A control whose title another sync has set aside
 * (main/brick-panel.js syncControlRequires: data-own-title while it shows a reason) gets the sentence as that own title.
 * `key` names the help (the table id). Returns the '?' button (null: no label).
 */
export function attachControlHelp(label, controls, text, key) {
  if (!label || !text) return null;
  const doc = label.ownerDocument || document;
  listen(doc);
  label.title = text;
  for (const c of controls || []) {
    if (!c) continue;
    if (c.hasAttribute('data-own-title')) c.setAttribute('data-own-title', text); else c.title = text;
  }
  let btn = [...label.children].find((n) => n.hasAttribute(HELP_ATTR));
  if (!btn) {
    btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'control-help-btn';
    btn.setAttribute(HELP_ATTR, key || '');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', HELP_NOTE_ID);
    btn.addEventListener('click', (e) => {
      e.preventDefault(); // never the label's own activation (focusing its control)
      e.stopPropagation();
      if (_open && _open.btn === btn) closeHelp(); else openHelp(btn);
    });
    // a label that WRAPS its control (the Frame tab's Thickness): the '?' right after the words, before the control
    const holder = [...label.children].find((n) => (controls || []).some((c) => c && n.contains(c)));
    label.insertBefore(btn, holder || null);
    label.classList.add(HOST_CLASS);
  }
  btn.setAttribute('aria-label', `What ${labelWords(label) || 'this'} is measured from`);
  btn.title = text;
  _text.set(btn, text);
  if (_open && _open.btn === btn) _open.note.textContent = text;
  return btn;
}

/** The palette's controls (CONTROL_HELP): each found control, its slider twin and its label. Returns how many it attached.
 *  Run once the panels are built (main/main.js); a control not in this page (another page, a retired row) is skipped. */
export function mountControlHelp(doc = document) {
  let n = 0;
  for (const [id, text] of Object.entries(CONTROL_HELP)) {
    const c = doc.getElementById(id);
    if (!c) continue;
    if (attachControlHelp(labelFor(c), [c, doc.getElementById(`${id}Slider`)], text, id)) n++;
  }
  return n;
}
