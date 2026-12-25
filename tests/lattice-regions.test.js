/**
 * Lattice = REGIONS, not tools (Fred 2026-12-25). One Lattice feature with fixed rows Lattice / Rails / Ties / Nodes /
 * Contour; the selected row picks the panels (editor + main app), nothing needs a tool armed; ONE Regenerate rebuilds the
 * lattice's stored kind. Each block below names its audit item.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { savedLatticeBoard, settle, makeMockEditor, loadPalette } from './lattice-pin-scenario.js';
import { initShapeLatticeProperties } from '../bspline-frame-builder/b-spline-gen/html/editor/properties-shape-lattice.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import * as stack from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import * as target from '../bspline-frame-builder/b-spline-gen/html/core/stamp/target.js';
import * as profile from '../bspline-frame-builder/b-spline-gen/html/main/stamp/profile-control.js';
import * as cardMirror from '../bspline-frame-builder/b-spline-gen/html/main/card-mirror.js';
import { typedLayerName } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
afterEach(() => { setPaintScheduler(null); delete window.svgEditor; });

/** A lattice row as the layer lists hold it: the owner's pattern.layers maps kind -> layer id. */
const latticeItem = () => ({ type: 'lattice', key: 'layer:0', group: true,
  ref: { id: '0', pattern: { layers: { rails: '0', ties: '1', nodes: '2', contour: '3' } } } });

describe('item 3: ONE Regenerate rebuilds the kind the lattice is (the bug: # Regenerate filled the board)', () => {
  it('the page has one Lattice panel and one generate button: no box panel, no hourglass tool', () => {
    expect(HTML).toContain('id="editorShapeLatticePanel"');
    expect(HTML).not.toContain('id="editorLatticePanel"');
    expect(HTML).not.toContain('id="latticeGenerate"');
    expect(HTML).not.toContain('id="toolShapeLattice"');
  });
  it('every generate button of the Lattice panel keeps a Shape lattice inside its outline (rails never cross it)', async () => {
    const { editor, owner } = await savedLatticeBoard('shape');
    initShapeLatticeProperties(editor);
    // (before the merge the page also had the box # panel, its own Generate wired by its own module)
    const BOX = '../bspline-frame-builder/b-spline-gen/html/editor/properties-lattice.js';
    if (existsSync(BOX.slice(3))) (await import(/* @vite-ignore */ BOX)).initLatticeProperties(editor);
    const boundary = () => {
      const pts = editor._sketchLayer.children().filter((e) => e._store['data-contour-seg'] != null || /boundary/.test(e._store['data-lattice'] || ''));
      return pts.length;
    };
    const buttons = [...document.querySelectorAll('[id$="Generate"]')].filter((b) => /lattice/i.test(b.id));
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      b.click();
      await settle();
      expect(owner.pattern.extent && owner.pattern.extent.mode).toBe('boundary');
      expect(boundary()).toBeGreaterThan(0); // its outline is still drawn
      const rails = editor._sketchLayer.children().filter((e) => e._store['data-lattice'] === 'rail');
      const xs = rails.flatMap((r) => [Number(r._store.x1), Number(r._store.x2)]);
      // a board fill runs rails to the board's sized region (~edge to edge); a Shape lattice's stay well inside it
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(editor._mW - 1);
    }
  });
});

describe('items 2 / 5: the selected row picks the panels, in the editor and the main app card', () => {
  const R = stack.FEATURE_PANEL_REGIONS && stack.FEATURE_PANEL_REGIONS.lattice;
  it('Lattice / Rails / Ties / Nodes / Contour each show their own groups, the Stamp group, then Regenerate (the Lattice row: + its Boundary)', () => {
    const item = latticeItem();
    expect(stack.regionCardPanels(item, null)).toEqual(['drawBranch_stamp', 'latticeBranch_look', 'latticeBranch_contour', 'shapeLatticeGenerate']);
    expect(stack.regionCardPanels(item, '0')).toEqual(['latticeBranch_rails', 'drawBranch_stamp', 'shapeLatticeGenerate']);
    expect(stack.regionCardPanels(item, '1')).toEqual(['latticeBranch_ties', 'drawBranch_stamp', 'shapeLatticeGenerate']);
    expect(stack.regionCardPanels(item, '2')).toEqual(['latticeBranch_nodes', 'drawBranch_stamp', 'shapeLatticeGenerate']);
    expect(stack.regionCardPanels(item, '3')).toEqual(['latticeBranch_contour', 'latticeBranch_outline', 'drawBranch_stamp', 'shapeLatticeGenerate']);
    expect(R.regionOf(item, '3')).toBe('contour');
  });
  it('the main app card goes through the ONE card mirror (main/card-mirror.js), the same one the Bricks use', () => {
    expect(cardMirror.cardMirrorOf('lattice')).toBeTruthy();
    expect(cardMirror.cardMirrorOf('brick')).toBeTruthy();
    // the card shows the editor's own branch (moved in, put back on park), never a copy
    document.body.innerHTML = '<div id="ed"><div id="latticeBranch_rails" class="drawer-branch"></div><div id="drawBranch_stamp"></div>'
      + '<button id="shapeLatticeGenerate"></button></div><div id="card"></div>';
    const moved = cardMirror.mountCardMirror({ type: 'lattice', key: 'layer:0', sub: '0', item: latticeItem() }, document.getElementById('card'));
    expect(moved).toEqual(['latticeBranch_rails', 'drawBranch_stamp', 'shapeLatticeGenerate']);
    expect(document.getElementById('card').contains(document.getElementById('latticeBranch_rails'))).toBe(true);
    cardMirror.parkCardMirrors();
    expect(document.getElementById('ed').contains(document.getElementById('latticeBranch_rails'))).toBe(true);
  });
  it('the editor hides every other region\'s branches (one CSS rule per region-owned branch)', () => {
    const css = stack.scopeStyleText();
    expect(css).toContain('#editorDrawerContent[data-ed-region^="lattice:"]:not([data-ed-region="lattice:rails"]) #latticeBranch_rails');
    expect(css).toContain(':not([data-ed-region="lattice:contour"]) #latticeBranch_outline');
    // a region row shows its own groups first, its Stamp after (the Lattice row: the Stamp first)
    expect(css).toContain('#editorDrawerContent[data-ed-region="lattice:rails"] #drawDrawerTree { order: 1; }');
    expect(css).not.toContain('[data-ed-region="lattice:lattice"] #drawDrawerTree');
  });
  it('no panel colours in the main app card: its mirrored branches are plain there', () => {
    const css = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    expect(css).toMatch(/\.card-mirror\.drawer-branch\.section-themed-card\s*\{[^}]*background: rgba\(0, 0, 0, 0\.02\)/);
    expect(css).toMatch(/\.card-mirror\.drawer-branch \[data-lattice-section\]\s*\{[^}]*background: transparent/);
  });
});

describe('item 6: the Lattice row\'s Stamp acts on the whole lattice; a region can keep its own', () => {
  const layers = () => [
    { id: '0', name: 'Rails', depth: 0.1, profile: 'flat', pattern: { layers: { rails: '0', ties: '1', nodes: '2' } } },
    { id: '1', name: 'Ties', depth: 0.1, profile: 'flat', patternOwner: '0' },
    { id: '2', name: 'Nodes', depth: 0.3, profile: 'flat', patternOwner: '0', stampOwn: true }, // set apart by "Own setting"
  ];
  it('a write from the Lattice row reaches every layer that follows the lattice, not one set apart', () => {
    const L = layers();
    const group = target.latticeStampGroup(L, L[1]);
    expect(group.members.map((l) => l.id)).toEqual(['0', '1', '2']);
    expect(target.stampFollowsLattice(L[1], group)).toBe(true); // a saved lattice (no stampOwn): follows, nothing written
    expect(target.stampFollowsLattice(L[2], group)).toBe(false);
    target.latticeStampTarget(group, L[0], 'lattice').set('depth', 0.2);
    expect(L.map((l) => l.depth)).toEqual([0.2, 0.2, 0.3]);
  });
  it('"Own setting" keeps a region apart; "Same as lattice" copies the lattice\'s values back in', () => {
    const L = layers();
    const group = target.latticeStampGroup(L, L[1]);
    target.setLatticeStampOwn(group, L[1], true);
    target.latticeStampTarget(group, L[1], 'region').set('depth', 0.05);
    expect(L.map((l) => l.depth)).toEqual([0.1, 0.05, 0.3]);
    target.setLatticeStampOwn(group, L[2], false);
    expect(L[2].depth).toBe(0.1);
    expect(L[2].stampOwn).toBe(false);
  });
  it('the Stamp block carries its scope words and the Same / Own pair', () => {
    expect(HTML).toContain('id="stampLatticeFollow"');
    expect(HTML).toMatch(/data-value="same"[^>]*>Same as lattice</);
    expect(HTML).toMatch(/data-value="own"[^>]*>Own setting</);
  });
});

describe('item 1: + Add Lattice is ready to use', () => {
  it('makes a generated, stamped lattice in one undo step, named by lattices (no duplicate "Lattice 1")', async () => {
    loadPalette();
    setPaintScheduler((cb) => cb());
    const ed = makeMockEditor();
    ed._layers = [{ id: '0', name: 'Rails', visible: true, pattern: { layers: { rails: '0' } } }]; // a lattice already on the board
    // the real editor's undo shape (editor.js pushState / _snapshotState): a step on the stack, the last one remembered
    ed._undoStack = [];
    ed._snapshotState = () => ({ layers: JSON.stringify(ed._layers.map((l) => l.id)) });
    ed.pushState = function () { const s = this._snapshotState(); this._undoStack.push(s); this._lastPushedState = s; };
    window.svgEditor = ed;
    const key = await stack.FEATURE_TYPES.lattice.add();
    await settle();
    const owner = ed._layers.find((l) => l !== ed._layers[0] && l.pattern && l.pattern.layers);
    expect(owner).toBeTruthy();
    expect(key).toBe(`layer:${owner.id}`);
    const rails = ed._sketchLayer.children().filter((e) => e._store['data-lattice'] === 'rail');
    expect(rails.length).toBeGreaterThan(0);
    const kindLayers = Object.values(owner.pattern.layers).map((id) => ed._layers.find((l) => String(l.id) === String(id)));
    expect(kindLayers.every((l) => l && l.carve === true)).toBe(true);
    expect(ed._undoStack.length).toBe(1);
    expect(ed._undoStack[0].layers).toBe(JSON.stringify(ed._layers.map((l) => l.id))); // the step holds the whole lattice
  });
  it('the next lattice name counts the lattices already there, whatever their layers are called', () => {
    expect(typedLayerName([{ name: 'Rails' }, { name: 'Ties' }], 'Lattice', 1)).toBe('Lattice 2');
  });
});

describe('item 9: one control per value -- Tool Profile is a segmented row, not a native select', () => {
  it('a tap on a profile sets the bound select and fires its change', () => {
    document.body.innerHTML = '<div class="cad-nested-input"><select id="stampProfile"></select></div>';
    let changed = 0;
    document.getElementById('stampProfile').addEventListener('change', () => changed++);
    profile.initProfileControl({ bindNumberSlider: () => () => {}, registerModule: (m) => m });
    const group = document.getElementById(profile.PROFILE_SEGMENTS_ID);
    expect(group).toBeTruthy();
    const buttons = [...group.querySelectorAll('button[data-value]')];
    expect(buttons.length).toBeGreaterThan(1);
    buttons[1].click();
    expect(document.getElementById('stampProfile').value).toBe(buttons[1].dataset.value);
    expect(changed).toBe(1);
    expect(buttons[1].classList.contains('active')).toBe(true);
  });
});

describe('items 4 / 10 / 11: every choice writes on change; plain words', () => {
  it('Ties anchor is a segmented pair that writes the pattern and rebuilds at once (no "next Generate")', async () => {
    const { editor, owner } = await savedLatticeBoard('shape');
    initShapeLatticeProperties(editor);
    const rails = document.querySelector('#shapeLatticeTiesAnchorGroup button[data-value="rails"]');
    expect(rails).toBeTruthy();
    rails.click();
    await settle();
    expect(owner.pattern.ties.anchor).toBe('rails');
    expect(HTML).not.toMatch(/next Generate/i);
  });
  it('plain words in the Lattice panel', () => {
    expect(HTML).toContain('Reset hand edits');
    expect(HTML).not.toContain('Unprotect all');
    expect(HTML).not.toContain('use Circle');
    expect(HTML).toContain('id="shapeLatticeTiesNote"'); // the ties shortfall: an inline note, not a status hint
    expect(HTML).toContain('id="shapeLatticeRailsAnchorWhy"'); // a greyed anchor says why, inline
  });
});
