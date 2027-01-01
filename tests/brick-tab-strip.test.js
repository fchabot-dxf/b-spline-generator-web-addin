/**
 * F35 item 43 (Fred: "a tab system would work best instead of a left toolbar"; OK on mockup v2): the Brick tools are a
 * TAB STRIP at the top of the Brick panel -- General first, then one tab per BRICK_TOOLS `tab` in its order; Stripe
 * has no tab (Brush > Stripe). The left rail no longer shows for Brick. Each shared row block's scope is declared
 * (BRICK_ROW_SCOPES). Markup checks read the REAL palette.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { brickTabs, BRICK_GENERAL_TAB, BRICK_ROW_SCOPES, BRICK_SUB_TOOLS, regionToolsOf } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { EDITOR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { TOOL_BAR_TOOLS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
// the <body> only, without its scripts (markup checks; the head's web fonts would be fetched)
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const doc = new DOMParser().parseFromString(`<!doctype html><html>${BODY}</html>`, 'text/html');
const $ = (id) => doc.getElementById(id);

describe('item 43: the Brick tab strip', () => {
  // phase 4: the strip is the TOOL row; General is a branch of the drawer tree (its header keeps brickTab_general)
  it('declared tools: Brick stroke, Grout cut, Scissors (Wall / Frame are regions) -- no General, no Stripe tab; each keeps its tool button id', () => {
    // brick regions (Fred 2026-12-25): Wall / Frame are regions (layer rows), not tool buttons; the Raised brush merged into Brush
    // Fred 2026-12-27 ("I want a grout cut and a brick stroke as separate tools"): the Brush is the Brick stroke, + Grout cut
    // Fred 2026-12-28 ("start editor tools"): + the regions' canvas tools (each shown while a region offering it is selected)
    // Fred 2026-12-28: + Remove (every region)
    expect(brickTabs().map((t) => t.label)).toEqual(['Select', 'Brick stroke', 'Grout cut', 'Scissors', 'Area', 'Heights', 'Pick accent bricks', 'Blocks', 'Remove']);
    expect(brickTabs().filter((t) => t.regionTool).map((t) => t.buttonId)).toEqual(['brickTool_select', 'brickTool_area', 'brickTool_heights', 'brickTool_pick', 'brickTool_blocks', 'brickTool_remove']);
    expect(brickTabs().find((t) => t.id === 'groutCut').buttonId).toBe('brickTool_groutCut');
    expect(brickTabs().some((t) => t.id === BRICK_GENERAL_TAB.id)).toBe(false);
    expect(brickTabs().find((t) => t.id === 'brush').buttonId).toBe('brickTool_brush');
    for (const gone of ['wall', 'frame', 'raisedBrush']) expect(brickTabs().some((t) => t.id === gone), gone).toBe(false);
    expect(brickTabs().some((t) => t.id === 'stripe')).toBe(false);
    expect(BRICK_SUB_TOOLS.stripe).toBeUndefined(); // Fred 2026-12-27: "Stripe is stupid" -- no Stripe sub-tool either
  });

  it('one line in the top bar: the stroke tools + one region\'s tools at most 8 (Vector\'s 11 fit the 390 px row); the strip CSS kept', () => {
    // (the strip was the panel's head, two rows of three; since 2026-12-23 it is the top bar's tools row, one line)
    // Fred 2026-12-28: the Wall's 8 with Remove (3 stroke tools + 5) -- one line at 390 px (.evidence/remove-brick-tool 390 toolbar shot)
    const strokeTools = brickTabs().filter((t) => !t.regionTool).length;
    for (const region of ['wall', 'frame']) expect(strokeTools + regionToolsOf(region).length, region).toBeLessThanOrEqual(8);
    const css = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    expect(css).toMatch(/\.ui-tab-strip--icons\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(56px/);
  });

  // the editor redesign step 2 (owner 2026-12-23, "every tool goes in the top bar"): the strip is the top bar's Brick tools;
  // the panel's pinned block keeps Generate
  it('the strip sits in the top bar\'s tools row; Generate stays first in the Brick panel\'s pinned block', () => {
    const strip = $('editorToolbarBrick');
    expect(strip.parentElement.id).toBe('editorToolBarTools');
    expect(TOOL_BAR_TOOLS.brick.host).toBe('editorToolbarBrick');
    const block = $('editorBrickPanel').querySelector('.sticky-actions');
    expect(block.parentElement.firstElementChild).toBe(block);
    expect(block.querySelector('#editorToolbarBrick')).toBeNull();
    expect(block.firstElementChild.id).toBe('brickGenerate');
  });

  it('the left rail no longer holds a Brick toolbar (nor a Photo one: the Photo tab left with the photo, Fred 2026-11-23)', () => {
    const rail = doc.querySelector('aside.editor-sidebar');
    expect(rail.querySelector('#editorToolbarBrick')).toBeNull();
    expect(rail.querySelector('#editorToolbarPhoto')).toBeNull();
    expect(EDITOR_TABS.find((t) => t.id === 'brick').toolbarId).toBeUndefined(); // (its tools: the top bar's, TOOL_BAR_TOOLS)
    expect(EDITOR_TABS.find((t) => t.id === 'photo')).toBeUndefined();
  });

  it('every block of the shared rows has a declared scope, and every declared one exists', () => {
    for (const id of Object.keys(BRICK_ROW_SCOPES)) expect($(id), id).not.toBeNull();
    const blocks = [...$('brickSharedLayout').children];
    expect(blocks.length).toBeGreaterThan(0);
    // Brick-tab v2: a row is declared by its scope or by the Brick-tab section that holds it
    const sectionRows = new Set(Object.values(BRICK_TAB_SECTIONS).flatMap((t) => t.sections.flatMap((s) => s.rows)));
    for (const b of blocks) expect(BRICK_ROW_SCOPES[b.id] || sectionRows.has(b.id), b.id || b.outerHTML.slice(0, 60)).toBeTruthy();
    // every shared row is an element row (General's rows are its sections': the size and the joint since general-size 2027-01-01)
    expect(new Set(Object.values(BRICK_ROW_SCOPES))).toEqual(new Set(['element']));
  });

  it('no Stripe section any more (Fred 2026-12-27): its sub-tool row went with it', () => {
    expect($('brickStripeSection')).toBeNull();
    expect($('brickSubTools_stripe')).toBeNull();
  });
});
