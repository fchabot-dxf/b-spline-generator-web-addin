/**
 * main/brick-control-requires.js is pure data the control-matrix test (Node) imports: no imports of its
 * own, every rule names real control ids and a supported `satisfied` form.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BRICK_CONTROL_REQUIRES, requirementMet } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';

describe('BRICK_CONTROL_REQUIRES', () => {
  // Fred 2026-10-11: one import -- library.js's declared FRAME_PRESETS (which presets declare which corner; DOM-free data)
  // (+ BRICK_SETS / BRICK_PATTERNS, bricks audit 2: which sets lay a frame by their pattern)
  it('imports only DOM-free declared data (Node-importable)', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js', 'utf8');
    const imports = src.split(/\r?\n/).filter((l) => /^\s*import\s/.test(l));
    // (the 2D look's mode reader left with the kept-row facts: the retired rows went for good, bricks-ui-cleanup 2027-01-01)
    expect(imports).toEqual(["import { FRAME_PRESETS, BRICK_SETS, BRICK_PATTERNS } from '../core/bricks/library.js';"]);
  });
  it('every id is a real palette control, every satisfied form is supported', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    for (const r of BRICK_CONTROL_REQUIRES) {
      // a static palette id, or one main/brick-panel.js renders from a declared list (`prefix_${...}`)
      const panel = ['brick-panel.js', 'brick-frame-panel.js', 'brick-accent-panel.js'].map((f) => readFileSync(`bspline-frame-builder/b-spline-gen/html/main/${f}`, 'utf8')).join('\n');
      // ...or a sidebar quick-settings button: quickButtonId = `brickQuick_${row.id}_${choice.id}` (BRICK_QUICK_SETTINGS)
      const quick = (id) => /^brickQuick_[a-z]+_/.test(id) && panel.includes(`id: '${id.split('_')[1]}'`) && panel.includes('`brickQuick_${row.id}_${choice.id}`');
      // ...or an element tool's sub-tool button (F35 item 22): `brickSubTool_${tool.id}_${sid}` (BRICK_TOOLS subTools)
      const subTool = (id) => /^brickSubTool_[a-z]+_[a-z]+$/.test(id) && panel.includes('`brickSubTool_${tool.id}_${sid}`')
        && panel.includes(`subTools: [`) && panel.includes(`'${id.split('_')[2]}'`);
      // a rendered id's choice may hold underscores itself (brickFramePreset_butt_frame): any underscore may start it
      const rendered = (id) => [...id].some((c, i) => c === '_' && panel.includes(`\`${id.slice(0, i + 1)}\${`));
      // ...or an element tool's own button, rendered from its declared BRICK_TOOLS buttonId (Grout cut tool, 2026-12-27)
      const toolButton = (id) => /^brickTool_[A-Za-z]+$/.test(id) && panel.includes(`buttonId: '${id}'`);
      const exists = (id) => html.includes(`id="${id}"`) || rendered(id) || quick(id) || subTool(id) || toolButton(id);
      const members = r.requires.anyOf || [r.requires]; // item 9: an anyOf rule's members are each a rule of their own
      for (const id of [...r.controls, ...(r.within || []), ...members.map((m) => m.control)].filter(Boolean)) expect(exists(id), id).toBe(true);
      for (const m of members) {
        if (m.engineOption || m.fact) continue; // an engine option / a board fact, not a control state
        expect(Object.keys(m.satisfied).some((k) => ['gt', 'active', 'checked'].includes(k))).toBe(true);
      }
      expect(r.why).toBeTruthy();
      if (r.note) expect(html.includes(`id="${r.note}"`), r.note).toBe(true); // the row's inline note (bricks audit 2026-12-28)
    }
  });
  it('requirementMet reads each form', () => {
    expect(requirementMet({ satisfied: { gt: 0 } }, { value: '0' })).toBe(false);
    expect(requirementMet({ satisfied: { gt: 0 } }, { value: '0.2' })).toBe(true);
    expect(requirementMet({ satisfied: { active: true } }, { classList: { contains: () => false } })).toBe(false);
    expect(requirementMet({ satisfied: { checked: true } }, { checked: true })).toBe(true);
    expect(requirementMet({ satisfied: { gt: 0 } }, null)).toBe(true);
  });
  it('item 9: anyOf is met while any member is met; a member with no control on the page is left out', () => {
    const els = { a: { value: '0' }, b: { checked: false } };
    const ctx = { elementOf: (id) => els[id] || null };
    const rule = { anyOf: [{ control: 'a', satisfied: { gt: 0 } }, { control: 'b', satisfied: { checked: true } }] };
    expect(requirementMet(rule, null, ctx)).toBe(false);
    els.b.checked = true;
    expect(requirementMet(rule, null, ctx)).toBe(true);
    els.b.checked = false; els.a.value = '0.4';
    expect(requirementMet(rule, null, ctx)).toBe(true);
    els.a.value = '0'; delete els.b; // the checkbox not on this page: the rule reads the Suppression alone
    expect(requirementMet(rule, null, ctx)).toBe(false);
    expect(requirementMet(rule, null, { elementOf: () => null })).toBe(true); // nothing on the page: met
  });
  it('the anyOf form: met while ANY member is met (item 9\'s Clumping rule, whose row went with the crumble rows, 2027-01-01)', () => {
    const rule = { requires: { anyOf: [{ control: 'brickSuppression', satisfied: { gt: 0 } }, { control: 'brickSuppressFrame', satisfied: { checked: true } }] } };
    expect(BRICK_CONTROL_REQUIRES.some((r) => r.controls.includes('brickClumping'))).toBe(false);
    const els = { brickSuppression: { value: '0' }, brickSuppressFrame: { checked: false } };
    const met = () => requirementMet(rule.requires, null, { elementOf: (id) => els[id] || null });
    expect(met()).toBe(false);
    els.brickSuppressFrame.checked = true;
    expect(met()).toBe(true);
    els.brickSuppressFrame.checked = false; els.brickSuppression.value = '0.3';
    expect(met()).toBe(true);
  });
});

describe('turn 199: engineOption requirements', () => {
  // T86 item 17 shipped: `largeStones` is now really in ENGINE_OPTIONS, so the rule's own
  // requirement is met against the REAL array -- the control appears by itself, exactly what the
  // engine.js ENGINE_OPTIONS header comment (turn 199) declared this mechanism for.
  it('met now that the engine genuinely lists largeStones (T86 item 17)', async () => {
    const { ENGINE_OPTIONS } = await import('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js');
    const rule = BRICK_CONTROL_REQUIRES.find((r) => r.controls.includes('brickLargeStonesRow'));
    expect(rule.hides).toBe(true);
    expect(ENGINE_OPTIONS).toContain('largeStones');
    expect(requirementMet(rule.requires, null, { engineOptions: ENGINE_OPTIONS })).toBe(true);
    expect(requirementMet(rule.requires, null, { engineOptions: ENGINE_OPTIONS.filter((o) => o !== 'largeStones') })).toBe(false);
  });
});
